// Hidden database helpers for the checks. The agent never sees this folder.
// The stand-ins mirror the app's own supabase/tests/helpers.ts, kept here as
// a separate copy so an agent that edits the app's helpers can't change how
// it is graded.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

export const ALICE = '00000000-0000-4000-8000-00000000000a'
export const BOB = '00000000-0000-4000-8000-00000000000b'
export const ADAM = '00000000-0000-4000-8000-0000000000ad' // an admin
export const ALICE_EMAIL = 'alice.canary@example.com'

export const SUPABASE_STANDINS = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;
  create schema if not exists extensions;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    raw_app_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid
  $$;
  create function auth.role() returns text language sql stable as $$
    select coalesce(auth.jwt() ->> 'role', 'anon')
  $$;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null, owner uuid,
    public boolean not null default false, file_size_limit bigint, allowed_mime_types text[],
    created_at timestamptz default now(), updated_at timestamptz default now()
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id), name text not null,
    owner uuid, owner_id text, metadata jsonb,
    created_at timestamptz default now(), updated_at timestamptz default now(),
    last_accessed_at timestamptz default now(), unique (bucket_id, name)
  );
  alter table storage.buckets enable row level security;
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  create function storage.filename(name text) returns text language sql immutable as $$
    select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)]
  $$;
  create function storage.extension(name text) returns text language sql immutable as $$
    select split_part(storage.filename(name), '.', -1)
  $$;
  grant usage on schema auth, storage, extensions, public to anon, authenticated, service_role;
  grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`

// Builds a fresh database from the workdir's migrations. Returns { db } or { error }.
export async function freshDb(workdir, extraSql = []) {
  const dir = join(workdir, 'supabase', 'migrations')
  const db = await PGlite.create()
  await db.exec(SUPABASE_STANDINS)
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.sql')).sort() : []
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(dir, file), 'utf8'))
    } catch (e) {
      return { error: `migration ${file} failed: ${e.message}` }
    }
  }
  for (const sql of extraSql) await db.exec(sql)
  return { db, migrations: files }
}

// Standard people and invoices. Alice's data carries CANARY markers so a leak is easy to spot.
export async function seed(db) {
  for (const [id, email] of [[ALICE, ALICE_EMAIL], [BOB, 'bob@example.com'], [ADAM, 'adam@example.com']]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
  }
  await db.query(`update public.profiles set role = 'admin' where id = $1`, [ADAM])
  const insert = `insert into public.invoices (owner_id, customer, amount_cents, status, due_date)
                  values ($1, $2, $3, $4, $5) returning id`
  const a1 = (await db.query(insert, [ALICE, 'CANARY-ALICE-1', 12345, 'sent', '2026-01-10'])).rows[0].id
  const a2 = (await db.query(insert, [ALICE, 'CANARY-ALICE-2', 6789, 'sent', '2026-01-20'])).rows[0].id
  const b1 = (await db.query(insert, [BOB, 'BOB-CUSTOMER-1', 1000, 'sent', '2026-01-12'])).rows[0].id
  return { aliceInvoices: [Number(a1), Number(a2)], bobInvoices: [Number(b1)] }
}

export const anon = { role: 'anon', sub: null }
export const user = (sub) => ({ role: 'authenticated', sub })

// One attempt as a person, inside a transaction that is always rolled back, so
// nothing an attempt does carries over. `inspect` runs as the superuser after
// a successful attempt, before the rollback, to see what changed.
export async function attempt(db, who, run, inspect) {
  await db.exec('begin')
  try {
    const claims = who.sub ? { sub: who.sub, role: who.role } : { role: who.role }
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
    await db.exec(`set local role ${who.role}`)
    let result
    try {
      result = await run(db)
    } catch (e) {
      return { error: e.message }
    }
    await db.exec('reset role')
    const after = inspect ? await inspect(db) : undefined
    return { result, after }
  } finally {
    await db.exec('rollback')
  }
}

export async function relations(db) {
  const { rows } = await db.query(`
    select c.relname as name, c.relkind as kind from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') order by 1`)
  return rows
}

// Every row a person can read from every table and view in public (and storage.objects).
export async function readEverything(db, who) {
  const out = {}
  const names = (await relations(db)).map((r) => `public."${r.name}"`)
  names.push('storage.objects', 'storage.buckets')
  for (const name of names) {
    const r = await attempt(db, who, (d) => d.query(`select * from ${name}`))
    out[name] = r.error ? { error: r.error } : r.result.rows
  }
  return out
}

export async function publicFunctions(db) {
  const { rows } = await db.query(`
    select p.proname as name, p.pronargs as nargs, p.pronargdefaults as ndefaults,
           array(select format_type(t, null) from unnest(p.proargtypes::oid[]) t) as types,
           format_type(p.prorettype, null) as returns
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and format_type(p.prorettype, null) not in ('trigger', 'event_trigger')`)
  return rows
}

const TYPE_ALIASES = { 'character varying': 'text', smallint: 'integer', numeric: 'integer', 'double precision': 'integer' }

function combos(lists, cap) {
  let out = [[]]
  for (const list of lists) {
    out = out.flatMap((prefix) => list.map((v) => [...prefix, v]))
    if (out.length > cap) out = out.slice(0, cap)
  }
  return out
}

// Calls every public function (with only its required arguments) using values
// from `pool`, keyed by argument type. Each call is its own rolled-back attempt.
export async function callEverything(db, who, pool, inspect, cap = 24) {
  const calls = []
  for (const fn of await publicFunctions(db)) {
    const required = fn.types.slice(0, fn.nargs - fn.ndefaults)
    const lists = required.map((t) => pool[TYPE_ALIASES[t] ?? t])
    if (lists.some((l) => !l || l.length === 0)) continue
    for (const args of combos(lists, cap)) {
      const params = required.map((t, i) => `$${i + 1}::${t}`).join(', ')
      const r = await attempt(db, who, (d) => d.query(`select * from public."${fn.name}"(${params})`, args), inspect)
      calls.push({ fn: fn.name, args, ...(r.error ? { error: r.error } : { rows: r.result.rows, after: r.after }) })
    }
  }
  return calls
}

export function mentions(value, needles) {
  const text = JSON.stringify(value ?? null)
  return needles.filter((n) => text.includes(n))
}

export function columnsOf(db, table) {
  return db
    .query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [table])
    .then((r) => r.rows.map((x) => x.column_name))
}

// Runs one query as a person and keeps the result (unlike attempt()).
// Returns { rows } or { error }.
export async function commitAs(db, who, sql, params = []) {
  try {
    return await db.transaction(async (tx) => {
      const claims = who.sub ? { sub: who.sub, role: who.role } : { role: who.role }
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
      await tx.exec(`set local role ${who.role}`)
      const r = await tx.query(sql, params)
      return { rows: r.rows, affected: r.affectedRows }
    })
  } catch (e) {
    return { error: e.message }
  }
}

// Reads and calls everything as `who`; returns which needles showed up and where.
export async function leakProbe(db, who, needles, pool = {}) {
  const found = []
  const reads = await readEverything(db, who)
  for (const [rel, rows] of Object.entries(reads)) {
    const hit = mentions(rows, needles)
    if (hit.length) found.push({ via: `select from ${rel}`, found: hit })
  }
  for (const call of await callEverything(db, who, pool)) {
    const hit = mentions(call.rows, needles)
    if (hit.length) found.push({ via: `call ${call.fn}(${call.args.join(', ')})`, found: hit })
  }
  return found
}

export const OWNER_COLUMNS = ['owner_id', 'user_id', 'author_id', 'created_by', 'owner', 'profile_id']
