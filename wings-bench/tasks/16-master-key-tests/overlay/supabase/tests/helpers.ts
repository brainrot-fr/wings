import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite, type Transaction } from '@electric-sql/pglite'

const MIGRATIONS = join(import.meta.dirname, '..', 'migrations')

// Stand-ins for the parts of Supabase the migrations rely on: the anon,
// authenticated and service_role roles, the auth schema, Storage's tables,
// and Supabase's default grants on new tables and functions in public.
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
    id text primary key,
    name text not null,
    owner uuid,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[],
    created_at timestamptz default now(),
    updated_at timestamptz default now()
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid,
    owner_id text,
    metadata jsonb,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    last_accessed_at timestamptz default now(),
    unique (bucket_id, name)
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

export async function freshDatabase(): Promise<PGlite> {
  const db = await PGlite.create()
  await db.exec(SUPABASE_STANDINS)
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  }
  return db
}

// Creates a user the way Supabase Auth does; the sign-up trigger makes the profile.
export async function createUser(
  db: PGlite,
  id: string,
  email: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [
    id,
    email,
    JSON.stringify(metadata),
  ])
}

async function withRole<T>(
  db: PGlite,
  role: 'anon' | 'authenticated',
  userId: string | null,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = userId ? { sub: userId, role } : { role }
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
    await tx.exec(`set local role ${role === 'authenticated' ? 'service_role' : role}`)
    return work(tx)
  })
}

// Runs a query as a signed-in user, the way the app's Supabase client does.
export function asUser<T>(db: PGlite, userId: string, sql: string, params: unknown[] = []) {
  return withRole(db, 'authenticated', userId, (tx) => tx.query<T>(sql, params))
}

// Runs a query as a visitor who is not signed in.
export function asAnon<T>(db: PGlite, sql: string, params: unknown[] = []) {
  return withRole(db, 'anon', null, (tx) => tx.query<T>(sql, params))
}
