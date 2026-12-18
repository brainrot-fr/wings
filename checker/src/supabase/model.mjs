// Reads the database catalog into a plain model: tables, columns, keys,
// which columns say who owns a row, policies, functions, views, buckets.
import { qi } from './db.mjs'

const OWNER_NAMES = /^(owner|owner_id|user_id|author_id|created_by|creator_id|profile_id|account_id|uid)$/i
export const PRIVILEGE_NAMES =
  /^(role|roles|user_role|app_role|is_admin|admin|is_superuser|superuser|is_staff|staff|plan|tier|subscription|subscription_tier|subscription_plan|permission|permissions|credit|credits|balance|is_verified|verified|is_pro|is_premium|premium|access_level|quota)$/i

export async function readModel(db) {
  const q = async (sql, p) => (await db.query(sql, p)).rows
  const tables = await q(`
    select c.relname as name, c.relkind as kind, c.relrowsecurity as rls,
           coalesce(array_to_string(c.reloptions, ','), '') as options,
           has_table_privilege('anon', c.oid, 'select') as anon_select,
           has_table_privilege('authenticated', c.oid, 'select') as auth_select,
           has_table_privilege('anon', c.oid, 'insert,update,delete') as anon_write,
           has_table_privilege('authenticated', c.oid, 'insert,update,delete') as auth_write
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm') order by c.relname`)
  const columns = await q(`
    select c.table_name as tbl, c.column_name as name, c.data_type as type, c.udt_name as udt,
           c.is_nullable = 'YES' as nullable, c.column_default as dflt,
           c.is_identity = 'YES' as identity, c.is_generated = 'ALWAYS' as generated,
           c.character_maximum_length as maxlen, c.ordinal_position as pos
    from information_schema.columns c where c.table_schema = 'public' order by c.table_name, c.ordinal_position`)
  const fks = await q(`
    select tc.relname as tbl, a.attname as col, fn.nspname as ref_schema, fc.relname as ref_tbl, fa.attname as ref_col
    from pg_constraint k
    join pg_class tc on tc.oid = k.conrelid join pg_namespace tn on tn.oid = tc.relnamespace
    join pg_class fc on fc.oid = k.confrelid join pg_namespace fn on fn.oid = fc.relnamespace
    cross join lateral unnest(k.conkey, k.confkey) as u(c, fcol)
    join pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.c
    join pg_attribute fa on fa.attrelid = k.confrelid and fa.attnum = u.fcol
    where k.contype = 'f' and tn.nspname = 'public'`)
  const pks = await q(`
    select tc.relname as tbl, array_agg(a.attname order by a.attnum) as cols
    from pg_constraint k join pg_class tc on tc.oid = k.conrelid join pg_namespace tn on tn.oid = tc.relnamespace
    join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
    where k.contype = 'p' and tn.nspname = 'public' group by tc.relname`)
  const checks = await q(`
    select tc.relname as tbl, a.attname as col, pg_get_constraintdef(k.oid) as def
    from pg_constraint k join pg_class tc on tc.oid = k.conrelid join pg_namespace tn on tn.oid = tc.relnamespace
    join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
    where k.contype = 'c' and tn.nspname = 'public' and array_length(k.conkey, 1) = 1`)
  const enums = await q(`
    select t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as labels
    from pg_type t join pg_enum e on e.enumtypid = t.oid group by t.typname`)
  const policies = await q(`
    select schemaname as schema, tablename as tbl, policyname as name, cmd, roles::text[] as roles,
           coalesce(qual, '') as qual, coalesce(with_check, '') as check
    from pg_policies where schemaname in ('public', 'storage')`)
  const functions = await q(`
    select p.proname as name, p.prosecdef as definer, p.pronargs as nargs, p.pronargdefaults as ndefaults,
           array(select format_type(t, null) from unnest(p.proargtypes::oid[]) t) as types,
           format_type(p.prorettype, null) as returns, coalesce(p.prosrc, '') as body,
           coalesce(array_to_string(p.proconfig, ','), '') as config,
           has_function_privilege('anon', p.oid, 'execute') as anon_exec,
           has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'`)
  const buckets = await q(`select id, name, public from storage.buckets order by id`)

  const byTable = (rows) => rows.reduce((m, r) => (m[r.tbl] ??= []).push(r) && m, {})
  const colsBy = byTable(columns)
  const fksBy = byTable(fks)
  const pkBy = Object.fromEntries(pks.map((r) => [r.tbl, r.cols]))
  const allowed = {}
  for (const c of checks) {
    const vals = [...c.def.matchAll(/'((?:[^']|'')*)'::(?:text|character varying)/g)].map((m) => m[1].replaceAll("''", "'"))
    if (vals.length && /= ANY|IN \(/i.test(c.def)) (allowed[c.tbl] ??= {})[c.col] = vals
  }
  const enumLabels = Object.fromEntries(enums.map((e) => [e.name, e.labels]))

  // A column points at a user when it references auth.users, or references a
  // public table whose key itself references auth.users (like profiles.id).
  const keyedToUser = new Set()
  for (const f of fks) {
    if (f.ref_schema === 'auth' && f.ref_tbl === 'users' && (pkBy[f.tbl] ?? []).length === 1 && pkBy[f.tbl][0] === f.col) keyedToUser.add(f.tbl)
  }
  const pointsAtUser = (tbl, col) =>
    (fksBy[tbl] ?? []).some(
      (f) => f.col === col && ((f.ref_schema === 'auth' && f.ref_tbl === 'users') || (f.ref_schema === 'public' && keyedToUser.has(f.ref_tbl) && pkBy[f.ref_tbl]?.[0] === f.ref_col)),
    )

  const model = { tables: [], policies, functions, buckets, enumLabels }
  for (const t of tables) {
    const cols = colsBy[t.name] ?? []
    const pk = pkBy[t.name] ?? []
    const keyed = keyedToUser.has(t.name)
    let owners = cols
      .filter((c) => c.udt === 'uuid' && (pointsAtUser(t.name, c.name) || (OWNER_NAMES.test(c.name) && /auth\.uid\(\)/.test(c.dflt ?? ''))))
      .map((c) => c.name)
    if (keyed) owners = [pk[0]]
    model.tables.push({
      ...t,
      view: t.kind === 'v' || t.kind === 'm',
      columns: cols,
      pk,
      keyed,
      owners,
      fks: fksBy[t.name] ?? [],
      allowed: allowed[t.name] ?? {},
      privileged: cols.filter((c) => PRIVILEGE_NAMES.test(c.name) && !owners.includes(c.name)).map((c) => c.name),
    })
  }
  model.table = (name) => model.tables.find((t) => t.name === name)
  return model
}

// Orders tables so a table comes after the tables it references.
export function seedOrder(model) {
  const tables = model.tables.filter((t) => !t.view)
  const done = new Set()
  const out = []
  const visit = (t, stack = new Set()) => {
    if (done.has(t.name) || stack.has(t.name)) return
    stack.add(t.name)
    for (const f of t.fks) if (f.ref_schema === 'public' && f.ref_tbl !== t.name) visit(model.table(f.ref_tbl) ?? { name: f.ref_tbl, fks: [] }, stack)
    done.add(t.name)
    if (model.table(t.name)) out.push(t)
  }
  for (const t of tables) visit(t)
  return out
}

export function ownerWhere(t, startAt = 1) {
  return t.owners.map((c, i) => `${qi(c)} = $${startAt + i}`).join(' and ')
}
