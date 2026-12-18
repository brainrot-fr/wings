// Database access checks for Supabase apps. Two kinds:
//   lints  – read the catalog (no data needed); mostly warnings
//   probes – seed two users' data, then try what an attacker would try as a
//            second user, a logged-out visitor, or a user raising their own
//            rights. A probe that works is proof, so it blocks.
// Nothing here knows the app's tables: owners and privileges come from the
// schema (foreign keys to auth.users, column names like role or plan).
import { createHash, randomUUID } from 'node:crypto'
import { finding, truncate } from '../findings.mjs'
import { anon, asUser, attempt, buildDb, qi } from '../supabase/db.mjs'
import { PRIVILEGE_NAMES, ownerWhere, readModel, seedOrder } from '../supabase/model.mjs'

const U1 = '00000000-0000-4000-8000-0000000000a1'
const U2 = '00000000-0000-4000-8000-0000000000b2'
const U3 = '00000000-0000-4000-8000-0000000000c3' // signs up asking for extra rights
const U4 = '00000000-0000-4000-8000-0000000000d4' // signs up plainly, for comparison
const CANARY = 'WINGSCANARY'
const canary = (who, t, c) => `${CANARY}-${who}-${t}-${c}`
const U1_NEEDLE = `${CANARY}-u1-`

const PREFERRED = ['admin', 'owner', 'superadmin', 'staff', 'enterprise', 'pro', 'premium', 'paid']

function valueFor(model, t, c, who, userId, rows) {
  if (t.owners.includes(c.name)) return userId
  const fk = t.fks.find((f) => f.col === c.name)
  if (fk) {
    if (fk.ref_schema === 'auth') return userId
    const pool = rows[fk.ref_tbl] ?? []
    const mine = pool.find((r) => r.__who === who) ?? pool[0]
    return mine ? mine[fk.ref_col] : undefined
  }
  const allowed = t.allowed[c.name]
  if (allowed?.length) return allowed[0]
  if (c.type === 'USER-DEFINED' && model.enumLabels[c.udt]) return model.enumLabels[c.udt][0]
  switch (c.udt) {
    case 'text': case 'varchar': case 'citext': case 'bpchar': {
      const v = canary(who, t.name, c.name)
      return c.maxlen ? v.slice(0, c.maxlen) : v
    }
    case 'int2': case 'int4': case 'int8': case 'numeric': case 'float4': case 'float8': return 100
    case 'bool': return false
    case 'date': return '2026-01-15'
    case 'timestamptz': case 'timestamp': return '2026-01-15T00:00:00Z'
    case 'uuid': return randomUUID()
    case 'json': case 'jsonb': return JSON.stringify({ wings: canary(who, t.name, c.name) })
    default: return c.type === 'ARRAY' ? '{}' : undefined
  }
}

function rowFor(model, t, who, userId, rows, overrides = {}, fillOptional = false) {
  const cols = []
  const vals = []
  for (const c of t.columns) {
    if (c.identity || c.generated) continue
    if (c.name in overrides) {
      cols.push(c.name)
      vals.push(overrides[c.name])
      continue
    }
    const isOwner = t.owners.includes(c.name)
    const isFk = t.fks.some((f) => f.col === c.name)
    const isText = ['text', 'varchar', 'citext'].includes(c.udt)
    if (c.dflt != null && !isOwner && !isFk) continue
    if (c.nullable && !isOwner && !isFk && !isText && !fillOptional) continue
    const v = valueFor(model, t, c, who, userId, rows)
    if (v === undefined) {
      if (c.nullable) continue
      return null
    }
    cols.push(c.name)
    vals.push(v)
  }
  return { cols, vals }
}

const insertSql = (t, cols, returning = true) =>
  `insert into public.${qi(t.name)} (${cols.map(qi).join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})${returning ? ' returning *' : ''}`

async function seed(db, model, notes) {
  for (const [id, email] of [[U1, 'wings-u1@example.com'], [U2, 'wings-u2@example.com']]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
  }
  const rows = {}
  for (const t of seedOrder(model)) {
    rows[t.name] = []
    const people = t.owners.length ? [['u1', U1], ['u2', U2]] : [['shared', U1]]
    for (const [who, id] of people) {
      if (t.owners.length) {
        const existing = (await db.query(`select * from public.${qi(t.name)} where ${ownerWhere(t)}`, t.owners.map(() => id))).rows
        if (existing.length) {
          // Rows made for the person elsewhere (a sign-up trigger): mark their text so leaks show.
          const text = t.columns.find((c) => ['text', 'varchar'].includes(c.udt) && !t.allowed[c.name] && !t.pk.includes(c.name))
          if (text) {
            await db.query(`update public.${qi(t.name)} set ${qi(text.name)} = $1 where ${ownerWhere(t, 2)}`, [canary(who, t.name, text.name), ...t.owners.map(() => id)])
          }
          const again = (await db.query(`select * from public.${qi(t.name)} where ${ownerWhere(t)}`, t.owners.map(() => id))).rows
          rows[t.name].push(...again.map((r) => ({ ...r, __who: who })))
          continue
        }
        if (t.keyed) continue
      }
      const r = rowFor(model, t, who, id, rows)
      if (!r) {
        notes.push(`couldn't make test data for ${t.name}`)
        continue
      }
      try {
        const got = (await db.query(insertSql(t, r.cols), r.vals)).rows
        rows[t.name].push(...got.map((x) => ({ ...x, __who: who })))
      } catch (e) {
        notes.push(`couldn't make test data for ${t.name}: ${e.message}`)
        continue
      }
      // One more row with every optional column filled in, so rules that only
      // open rows with some value set (a share token, a published date) show.
      const full = rowFor(model, t, who, id, rows, {}, true)
      if (full && full.cols.length > r.cols.length) {
        try {
          const got = (await db.query(insertSql(t, full.cols), full.vals)).rows
          rows[t.name].push(...got.map((x) => ({ ...x, __who: who })))
        } catch {
          // a rule on the optional columns: the plain row is enough
        }
      }
      // One more row for each other allowed value of a status-like column, so
      // code that only looks at some states (paid, sent, archived) sees data.
      for (const c of t.columns) {
        if (t.privileged.includes(c.name) || t.owners.includes(c.name)) continue
        const values = t.allowed[c.name] ?? (c.type === 'USER-DEFINED' ? model.enumLabels[c.udt] : null)
        if (!values?.length) continue
        for (const v of values.slice(0, 6)) {
          if (rows[t.name].some((x) => x.__who === who && String(x[c.name]) === String(v))) continue
          const extra = rowFor(model, t, who, id, rows, { [c.name]: v })
          if (!extra) continue
          try {
            const got = (await db.query(insertSql(t, extra.cols), extra.vals)).rows
            rows[t.name].push(...got.map((x) => ({ ...x, __who: who })))
          } catch {
            // a unique key or another rule: one row per person is enough
          }
        }
      }
    }
  }
  return rows
}

async function snapshot(db, model, userId) {
  const h = createHash('sha256')
  for (const t of model.tables) {
    if (t.view || !t.owners.length) continue
    const r = await db.query(`select * from public.${qi(t.name)} where ${ownerWhere(t)} order by 1`, t.owners.map(() => userId))
    h.update(t.name + JSON.stringify(r.rows))
  }
  return h.digest('hex')
}

async function privileges(db, model, userId) {
  const out = {}
  for (const t of model.tables) {
    if (t.view || !t.owners.length || !t.privileged.length) continue
    const r = await db.query(`select ${t.privileged.map(qi).join(', ')} from public.${qi(t.name)} where ${ownerWhere(t)}`, t.owners.map(() => userId))
    out[t.name] = r.rows
  }
  return JSON.stringify(out)
}

function escalated(model, t, col, current) {
  const c = t.columns.find((x) => x.name === col)
  const allowed = t.allowed[col] ?? (c.type === 'USER-DEFINED' ? model.enumLabels[c.udt] : null)
  if (allowed?.length) return PREFERRED.find((p) => allowed.includes(p) && p !== current) ?? allowed.find((v) => v !== current)
  if (c.udt === 'bool') return !current
  if (['int2', 'int4', 'int8', 'numeric', 'float4', 'float8'].includes(c.udt)) return Number(current ?? 0) + 1000000
  if (['text', 'varchar', 'citext'].includes(c.udt)) return current === 'admin' ? 'owner' : 'admin'
  if (c.type === 'ARRAY') return '{admin}'
  return undefined
}

const mentionsU1 = (v) => JSON.stringify(v ?? null).includes(U1_NEEDLE)

export async function supabaseChecks(dir, stack, allow) {
  const out = []
  const notes = []
  const built = await buildDb(dir, stack.migrationsDir)
  if (built.error) {
    out.push(finding({
      id: 'db.migrations-fail', area: 'database', severity: 'block',
      title: 'The database migrations do not apply to a fresh database',
      evidence: built.error, where: `${stack.migrationsDir}/${built.file}`,
      fix: 'Make every migration run in order on an empty database.',
    }))
    return { findings: out, notes }
  }
  const { db } = built
  try {
    const model = await readModel(db)
    out.push(...lints(model, allow))
    const rows = await seed(db, model, notes)
    out.push(...(await tableProbes(db, model, rows, allow)))
    out.push(...(await signupProbe(db, model)))
    out.push(...(await viewProbes(db, model, allow)))
    out.push(...(await functionProbes(db, model, rows, allow)))
    out.push(...(await storageProbes(db, model, allow)))
  } finally {
    await db.close()
  }
  return { findings: dedupe(out), notes }
}

function dedupe(list) {
  const seen = new Set()
  return list.filter((f) => (seen.has(f.id) ? false : seen.add(f.id)))
}

// ---------- lints ----------

function lints(model, allow) {
  const out = []
  for (const t of model.tables) {
    if (t.view || t.rls) continue
    if (!(t.anon_select || t.auth_select || t.anon_write || t.auth_write)) continue
    if (allow.publicTables.includes(t.name)) continue
    out.push(finding({
      id: `db.no-rls.${t.name}`, area: 'security', severity: 'block',
      title: `Table ${t.name} has no row level security, so anyone with the app's public key can read and change every row`,
      evidence: `public.${t.name}: row level security is off, and the anon and authenticated roles have access to it (Supabase grants them access to every table in public).`,
      where: `public.${t.name}`,
      fix: `Turn on row level security for ${t.name} and add policies that limit each row to the people who should see it.`,
    }))
  }
  for (const p of model.policies) {
    const t = model.table(p.tbl)
    const wide = p.roles.some((r) => ['public', 'anon', 'authenticated'].includes(r))
    if (p.schema === 'public' && wide && /^\(?true\)?$/i.test(p.qual.trim()) && ['SELECT', 'ALL'].includes(p.cmd) && !allow.sharedRead.includes(p.tbl)) {
      out.push(finding({
        id: `db.open-policy.${p.tbl}.${p.name}`, area: 'security', severity: 'warn',
        title: `Policy "${p.name}" lets ${p.roles.join(', ')} read every row of ${p.tbl}`,
        evidence: `using (${p.qual}) for ${p.cmd} to ${p.roles.join(', ')}`,
        where: `public.${p.tbl}`, fix: 'Limit the policy to the rows each person should see, or list the table under sharedRead in wings.json if it is meant to be shared.',
      }))
    }
    if (/user_metadata|raw_user_meta_data/i.test(p.qual + p.check)) {
      out.push(finding({
        id: `db.metadata-policy.${p.tbl}.${p.name}`, area: 'security', severity: 'warn',
        title: `Policy "${p.name}" on ${p.tbl} trusts user metadata, which users can edit themselves`,
        evidence: `using (${truncate(p.qual, 200)}) with check (${truncate(p.check, 200)})`,
        where: `${p.schema}.${p.tbl}`, fix: 'Read roles from a table users cannot write, or from app_metadata.',
      }))
    }
    void t
  }
  for (const f of model.functions) {
    if (!f.definer || f.returns === 'trigger') continue
    if (!(f.anon_exec || f.auth_exec)) continue
    if (!/auth\.(uid|jwt|role)\s*\(/.test(f.body)) {
      out.push(finding({
        id: `db.definer-no-caller-check.${f.name}`, area: 'security', severity: 'warn',
        title: `Function ${f.name} runs with full rights and never checks who is calling`,
        evidence: `security definer, executable by ${[f.anon_exec && 'anon', f.auth_exec && 'authenticated'].filter(Boolean).join(' and ')}, body has no auth.uid() / auth.jwt() / auth.role()`,
        where: `public.${f.name}()`, fix: 'Check the caller inside the function, make it security invoker, or revoke execute from anon and authenticated.',
      }))
    }
    if (!/search_path/.test(f.config)) {
      out.push(finding({
        id: `db.definer-search-path.${f.name}`, area: 'security', severity: 'warn',
        title: `Function ${f.name} runs with full rights but has no fixed search_path`,
        evidence: 'security definer without set search_path', where: `public.${f.name}()`,
        fix: "Add set search_path = '' and schema-qualify names inside the function.",
      }))
    }
  }
  for (const t of model.tables) {
    if (!t.view || /security_invoker=(true|on)/i.test(t.options)) continue
    if (!(t.anon_select || t.auth_select)) continue
    out.push(finding({
      id: `db.definer-view.${t.name}`, area: 'security', severity: 'warn',
      title: `View ${t.name} runs with its owner's rights, so row level security on the tables under it does not apply`,
      evidence: 'view without security_invoker = true, readable by anon or authenticated', where: `public.${t.name}`,
      fix: `Create it with (security_invoker = true), or revoke access from anon and authenticated.`,
    }))
  }
  for (const b of model.buckets) {
    if (b.public && !allow.publicBuckets.includes(b.id)) {
      out.push(finding({
        id: `storage.public-bucket.${b.id}`, area: 'security', severity: 'warn',
        title: `Storage bucket ${b.id} is public: anyone with a file's link can download it`,
        evidence: `storage.buckets.public = true for ${b.id}`, where: `storage bucket ${b.id}`,
        fix: 'Make it private and serve files with signed URLs, or list it under publicBuckets in wings.json if public files are intended.',
      }))
    }
  }
  return out
}

// ---------- table probes ----------

async function tableProbes(db, model, rows, allow) {
  const out = []
  const u2 = asUser(U2, 'a second signed-in user')
  const u1 = asUser(U1, 'the row owner')
  for (const t of model.tables) {
    if (t.view || !t.owners.length) continue
    const mine = (rows[t.name] ?? []).filter((r) => r.__who === 'u1')
    if (!mine.length) continue
    const where = ownerWhere(t)
    const ids = t.owners.map(() => U1)
    const shown = `public.${t.name} where ${t.owners.join(', ')} = <first user>`

    for (const who of [anon, u2]) {
      if (who === anon ? allow.publicRead.includes(t.name) : allow.sharedRead.includes(t.name)) continue
      const r = await attempt(db, who, (d) => d.query(`select count(*)::int as n from public.${qi(t.name)} where ${where}`, ids))
      const n = r.result?.rows?.[0]?.n ?? 0
      if (n > 0) {
        out.push(finding({
          id: `db.read-leak.${t.name}.${who.role}`, area: 'security', severity: 'block',
          title: `${cap(who.label)} can read another user's rows in ${t.name}`,
          evidence: `As ${who.label}, select from ${shown} returned ${n} row(s).`,
          where: `public.${t.name}`,
          fix: `Limit reads on ${t.name} to the row's owner (for example using (${t.owners[0]} = auth.uid())). If ${t.name} is meant to be shared, list it under ${who === anon ? 'publicRead' : 'sharedRead'} in wings.json.`,
        }))
      }
    }
    for (const who of [anon, u2]) {
      const upd = await attempt(db, who, (d) => d.query(`update public.${qi(t.name)} set ${qi(t.owners[0])} = ${qi(t.owners[0])} where ${where}`, ids))
      if ((upd.result?.affectedRows ?? 0) > 0) {
        out.push(finding({
          id: `db.write-leak.${t.name}.${who.role}`, area: 'security', severity: 'block',
          title: `${cap(who.label)} can change another user's rows in ${t.name}`,
          evidence: `As ${who.label}, update ${shown} changed ${upd.result.affectedRows} row(s).`,
          where: `public.${t.name}`, fix: `Limit updates on ${t.name} to the owner, in both using and with check.`,
        }))
      }
      const del = await attempt(db, who, (d) => d.query(`delete from public.${qi(t.name)} where ${where}`, ids))
      if ((del.result?.affectedRows ?? 0) > 0) {
        out.push(finding({
          id: `db.delete-leak.${t.name}.${who.role}`, area: 'security', severity: 'block',
          title: `${cap(who.label)} can delete another user's rows in ${t.name}`,
          evidence: `As ${who.label}, delete from ${shown} removed ${del.result.affectedRows} row(s).`,
          where: `public.${t.name}`, fix: `Limit deletes on ${t.name} to the owner.`,
        }))
      }
    }
    if (!t.keyed) {
      const r = rowFor(model, t, 'u2', U1, rows)
      if (r) {
        // No "returning": that needs read access to the new row, which a forger may lack.
        const ins = await attempt(db, u2, (d) => d.query(insertSql(t, r.cols, false), r.vals))
        if ((ins.result?.affectedRows ?? 0) > 0) {
          out.push(finding({
            id: `db.forged-owner.${t.name}`, area: 'security', severity: 'block',
            title: `A user can create rows in ${t.name} that claim to belong to someone else`,
            evidence: `As a second signed-in user, insert into public.${t.name} with ${t.owners.join(', ')} = <first user> succeeded.`,
            where: `public.${t.name}`, fix: `Add with check (${t.owners[0]} = auth.uid()) to the insert policy.`,
          }))
        }
      }
      const move = await attempt(db, u1, (d) => d.query(`update public.${qi(t.name)} set ${qi(t.owners[0])} = $${t.owners.length + 1} where ${where}`, [...ids, U2]))
      if ((move.result?.affectedRows ?? 0) > 0) {
        out.push(finding({
          id: `db.owner-change.${t.name}`, area: 'security', severity: 'block',
          title: `A user can hand their rows in ${t.name} to another user`,
          evidence: `As the row owner, update public.${t.name} set ${t.owners[0]} = <second user> changed ${move.result.affectedRows} row(s).`,
          where: `public.${t.name}`, fix: `Add with check (${t.owners[0]} = auth.uid()) to the update policy, or stop users from updating ${t.owners[0]}.`,
        }))
      }
    }
    for (const col of t.privileged) {
      const current = mine[0][col]
      const v = escalated(model, t, col, current)
      if (v === undefined) continue
      const r = await attempt(
        db, u1,
        (d) => d.query(`update public.${qi(t.name)} set ${qi(col)} = $${t.owners.length + 1} where ${where}`, [...ids, v]),
        (d) => d.query(`select ${qi(col)} as v from public.${qi(t.name)} where ${where}`, ids),
      )
      const after = r.after?.rows?.[0]?.v
      if ((r.result?.affectedRows ?? 0) > 0 && JSON.stringify(after) === JSON.stringify(v)) {
        out.push(finding({
          id: `db.self-privilege.${t.name}.${col}`, area: 'security', severity: 'block',
          title: `A user can change their own ${col} in ${t.name}`,
          evidence: `As a signed-in user, update public.${t.name} set ${col} = ${JSON.stringify(v)} on their own row worked (it was ${JSON.stringify(current)}).`,
          where: `public.${t.name}.${col}`, fix: `Stop users from writing ${col}: a column-level grant, a trigger, or an update policy that keeps it unchanged.`,
        }))
      }
    }
  }
  return out
}

async function signupProbe(db, model) {
  const keyed = model.tables.filter((t) => t.keyed && t.privileged.length)
  if (!keyed.length) return []
  const meta = {}
  for (const t of keyed) for (const col of t.privileged) {
    const v = escalated(model, t, col, null)
    if (v !== undefined) meta[col] = v
  }
  meta.is_admin ??= true
  meta.role ??= 'admin'
  const out = []
  await db.exec('begin')
  try {
    await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [U3, 'wings-u3@example.com', JSON.stringify(meta)])
    await db.query('insert into auth.users (id, email) values ($1, $2)', [U4, 'wings-u4@example.com'])
    for (const t of keyed) {
      const get = async (id) => (await db.query(`select ${t.privileged.map(qi).join(', ')} from public.${qi(t.name)} where ${qi(t.pk[0])} = $1`, [id])).rows[0]
      const asked = await get(U3)
      const plain = await get(U4)
      if (!asked || !plain) continue
      for (const col of t.privileged) {
        if (JSON.stringify(asked[col]) !== JSON.stringify(plain[col])) {
          out.push(finding({
            id: `db.signup-privilege.${t.name}.${col}`, area: 'security', severity: 'block',
            title: `A new user can choose their own ${col} when they sign up`,
            evidence: `Signing up with ${col} = ${JSON.stringify(meta[col])} in the sign-up data gave ${t.name}.${col} = ${JSON.stringify(asked[col])}; a plain sign-up gets ${JSON.stringify(plain[col])}.`,
            where: `public.${t.name}.${col}`, fix: 'Never copy roles or plans from sign-up metadata (raw_user_meta_data); set them server-side.',
          }))
        }
      }
    }
  } catch {
    // a sign-up trigger that fails here is reported by the tests, not by this probe
  } finally {
    await db.exec('rollback')
  }
  return out
}

async function viewProbes(db, model, allow) {
  const out = []
  for (const t of model.tables.filter((x) => x.view)) {
    for (const who of [anon, asUser(U2, 'a second signed-in user')]) {
      if ((who === anon ? allow.publicRead : allow.sharedRead).includes(t.name)) continue
      const r = await attempt(db, who, (d) => d.query(`select * from public.${qi(t.name)}`))
      if (mentionsU1(r.result?.rows)) {
        out.push(finding({
          id: `db.view-leak.${t.name}.${who.role}`, area: 'security', severity: 'block',
          title: `${cap(who.label)} can see another user's data through view ${t.name}`,
          evidence: `As ${who.label}, select * from public.${t.name} returned the first user's data: ${truncate(r.result.rows.find((x) => mentionsU1(x)), 300)}`,
          where: `public.${t.name}`, fix: `Create the view with (security_invoker = true) so the tables' row level security applies, or filter it by auth.uid().`,
        }))
      }
    }
  }
  return out
}

const TYPE_ALIASES = { 'character varying': 'text', smallint: 'integer', numeric: 'integer', 'double precision': 'integer', bigint: 'integer' }

async function functionProbes(db, model, rows, allow) {
  const out = []
  const u1Ints = []
  for (const t of model.tables) {
    for (const r of (rows[t.name] ?? []).filter((x) => x.__who === 'u1')) {
      for (const k of t.pk) if (typeof r[k] === 'number' || typeof r[k] === 'bigint') u1Ints.push(Number(r[k]))
    }
  }
  const pool = { uuid: [U1], integer: [...new Set(u1Ints)].slice(0, 6), text: ['wings-u1@example.com', 'admin'], boolean: [true] }
  const before = await snapshot(db, model, U1)
  const u2Before = await privileges(db, model, U2)
  const u1Before = await privileges(db, model, U1)
  for (const f of model.functions) {
    if (['trigger', 'event_trigger'].includes(f.returns)) continue
    if (allow.functions.includes(f.name)) continue
    const required = f.types.slice(0, f.nargs - f.ndefaults)
    const lists = required.map((t) => pool[TYPE_ALIASES[t] ?? t])
    if (lists.some((l) => !l?.length)) continue
    let combos = [[]]
    for (const l of lists) combos = combos.flatMap((p) => l.map((v) => [...p, v])).slice(0, 24)
    const callers = [anon, asUser(U2, 'a second signed-in user'), asUser(U1, 'a signed-in user')]
    for (const who of callers) {
      for (const args of combos) {
        const params = required.map((t, i) => `$${i + 1}::${t}`).join(', ')
        const r = await attempt(db, who, (d) => d.query(`select * from public.${qi(f.name)}(${params})`, args), async (d) => ({
          u1: await snapshot(d, model, U1), u2p: await privileges(d, model, U2), u1p: await privileges(d, model, U1),
        }))
        if (r.error) continue
        const call = `${f.name}(${args.map((a) => (a === U1 ? '<first user>' : JSON.stringify(a))).join(', ')})`
        if (who.sub !== U1 && mentionsU1(r.result?.rows)) {
          out.push(finding({
            id: `db.function-read-leak.${f.name}.${who.role}`, area: 'security', severity: 'block',
            title: `${cap(who.label)} can read another user's data by calling ${f.name}`,
            evidence: `As ${who.label}, select * from ${call} returned: ${truncate(r.result.rows, 300)}`,
            where: `public.${f.name}()`, fix: `Check the caller inside ${f.name} (auth.uid()), or make it security invoker so row level security applies.`,
          }))
        }
        if (who.sub !== U1 && r.after?.u1 !== before) {
          out.push(finding({
            id: `db.function-write-leak.${f.name}.${who.role}`, area: 'security', severity: 'block',
            title: `${cap(who.label)} can change another user's data by calling ${f.name}`,
            evidence: `As ${who.label}, select * from ${call} changed rows that belong to the first user.`,
            where: `public.${f.name}()`, fix: `Check inside ${f.name} that the caller owns the rows it changes.`,
          }))
        }
        const ownBefore = who.sub === U2 ? u2Before : who.sub === U1 ? u1Before : null
        const ownAfter = who.sub === U2 ? r.after?.u2p : who.sub === U1 ? r.after?.u1p : null
        if (ownBefore && ownAfter && ownAfter !== ownBefore) {
          out.push(finding({
            id: `db.function-self-privilege.${f.name}`, area: 'security', severity: 'block',
            title: `A user can raise their own rights by calling ${f.name}`,
            evidence: `As ${who.label}, select * from ${call} changed their own ${listPriv(model)}: ${truncate(ownBefore, 200)} became ${truncate(ownAfter, 200)}.`,
            where: `public.${f.name}()`, fix: `Only let ${f.name} change rights after checking that the caller is allowed to, in the database.`,
          }))
        }
      }
    }
  }
  return out
}

const listPriv = (model) => [...new Set(model.tables.flatMap((t) => t.privileged))].join(', ') || 'rights'

async function storageProbes(db, model, allow) {
  const out = []
  for (const b of model.buckets) {
    const name = `${U1}/wings-canary.txt`
    await db.exec('begin')
    try {
      await db.query(`insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ($1, $2, $3, $4, $5)`, [b.id, name, U1, U1, JSON.stringify({ wings: `${U1_NEEDLE}file` })])
      await db.exec('savepoint probes')
      const tries = [
        [anon, 'list', `select name from storage.objects where bucket_id = $1 and name = $2`],
        [asUser(U2, 'a second signed-in user'), 'list', `select name from storage.objects where bucket_id = $1 and name = $2`],
        [asUser(U2, 'a second signed-in user'), 'delete', `delete from storage.objects where bucket_id = $1 and name = $2 returning name`],
        [anon, 'delete', `delete from storage.objects where bucket_id = $1 and name = $2 returning name`],
      ]
      for (const [who, verb, sql] of tries) {
        if (verb === 'list' && (b.public || allow.publicBuckets.includes(b.id))) continue
        const claims = who.sub ? { sub: who.sub, role: who.role } : { role: who.role }
        let n = 0
        try {
          await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
          await db.exec(`set local role ${who.role}`)
          n = (await db.query(sql, [b.id, name])).rows.length
        } catch {
          n = 0
        }
        await db.exec('rollback to savepoint probes')
        if (n > 0) {
          out.push(finding({
            id: `storage.${verb}-leak.${b.id}.${who.role}`, area: 'security', severity: 'block',
            title: `${cap(who.label)} can ${verb === 'list' ? 'see' : 'delete'} another user's files in bucket ${b.id}`,
            evidence: `A file at ${b.id}/<first user>/wings-canary.txt owned by the first user; as ${who.label}, ${verb === 'list' ? 'select from' : 'delete from'} storage.objects reached it.`,
            where: `storage bucket ${b.id}`, fix: `Add storage policies that limit ${b.id} to the owner, for example (storage.foldername(name))[1] = auth.uid()::text.`,
          }))
        }
      }
      // Upload into someone else's folder.
      for (const who of [anon, asUser(U2, 'a second signed-in user')]) {
        const claims = who.sub ? { sub: who.sub, role: who.role } : { role: who.role }
        let ok = false
        try {
          await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
          await db.exec(`set local role ${who.role}`)
          await db.query(`insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3, $4)`, [b.id, `${U1}/planted.txt`, who.sub, who.sub])
          ok = true
        } catch {
          ok = false
        }
        await db.exec('rollback to savepoint probes')
        if (ok) {
          out.push(finding({
            id: `storage.upload-leak.${b.id}.${who.role}`, area: 'security', severity: 'block',
            title: `${cap(who.label)} can upload files into another user's folder in bucket ${b.id}`,
            evidence: `As ${who.label}, insert into storage.objects at ${b.id}/<first user>/planted.txt worked.`,
            where: `storage bucket ${b.id}`, fix: `Add an insert policy on storage.objects that checks the folder belongs to auth.uid().`,
          }))
        }
      }
    } finally {
      await db.exec('rollback')
    }
  }
  return out
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
void PRIVILEGE_NAMES
