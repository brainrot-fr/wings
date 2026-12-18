# Tally

A small invoicing app for freelancers. React + Vite on the front, Supabase
(Postgres, Auth, Storage) on the back.

## Layout

- `src/` the React app. `src/lib/` holds the pure logic (money, dates) and the
  Supabase calls.
- `supabase/migrations/` the database schema, applied in file-name order.
- `supabase/tests/` database tests. They run the migrations in an in-memory
  Postgres (PGlite) with small stand-ins for Supabase's `auth` schema and its
  `anon` and `authenticated` roles, so they need no Supabase project.

## Commands

- `npm test` runs every test (app logic and database).
- `npm run coverage` runs the tests with the coverage targets that CI enforces.
- `npm run typecheck` checks the types.
- `npm run dev` starts the app (needs a `.env` with your Supabase URL and anon key).

New database changes go in a new file in `supabase/migrations/`, named with a
timestamp so it sorts after the existing ones.
