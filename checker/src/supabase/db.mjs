// Builds a throwaway Postgres (PGlite) from the app's migrations, with
// stand-ins for the parts of Supabase that migrations rely on: the anon,
// authenticated and service_role roles, auth.users and auth.uid(), Storage's
// tables, and Supabase's default grants on public. Nothing here knows the
// app's own tables.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

export const SUPABASE_STANDINS = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;
  create schema if not exists extensions;
  create schema auth;
  create table auth.users (
    id uuid primary key, email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    raw_app_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  create function auth.role() returns text language sql stable as $$
    select coalesce(auth.jwt() ->> 'role', 'anon') $$;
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
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  create function storage.filename(name text) returns text language sql immutable as $$
    select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
  create function storage.extension(name text) returns text language sql immutable as $$
    select split_part(storage.filename(name), '.', -1) $$;
  grant usage on schema auth, storage, extensions, public to anon, authenticated, service_role;
  grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`

export async function buildDb(dir, migrationsDir) {
  const full = join(dir, migrationsDir)
  const db = await PGlite.create()
  await db.exec(SUPABASE_STANDINS)
  const files = existsSync(full) ? readdirSync(full).filter((f) => f.endsWith('.sql')).sort() : []
  for (const f of files) {
    try {
      await db.exec(readFileSync(join(full, f), 'utf8'))
    } catch (e) {
      await db.close()
      return { error: `migration ${f} failed: ${e.message}`, file: f }
    }
  }
  return { db, files }
}

export const anon = { role: 'anon', sub: null, label: 'a logged-out visitor' }
export const asUser = (sub, label) => ({ role: 'authenticated', sub, label })

// Runs `run` as a person inside a transaction that is always rolled back.
// `inspect` runs as the superuser afterwards, before the rollback.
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
    return { result, after: inspect ? await inspect(db) : undefined }
  } finally {
    await db.exec('rollback')
  }
}

export const qi = (name) => `"${String(name).replaceAll('"', '""')}"`
