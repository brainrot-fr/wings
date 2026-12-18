---
name: wings-security
description: Use when adding or changing database tables, access rules (RLS policies), database functions, views, storage buckets, sign-up or roles, or anything that handles keys. Keeps each user's data their own and secret keys out of the browser.
---

# Wings: security

Wings checks your finished work by trying to break it: it signs in as two
users and tries to read and change each other's data, calls your database
functions as a stranger, and scans the browser code for secret keys. Build so
those attempts fail.

- Turn on row level security for every table, and write policies for each
  action (select, insert, update, delete) that tie rows to `auth.uid()`.
- Check ownership on insert and update (`with check`), so nobody can create
  or move a row into someone else's name.
- Never let a user set their own role, plan, or admin flag. Put privileges in
  a column users can't update, or a table only the server writes.
- Don't trust `user_metadata` / `raw_user_meta_data` for access decisions;
  users can set it at sign-up.
- A `security definer` function runs with full rights: check `auth.uid()`
  inside it and set `search_path`. Prefer `security invoker`.
- Views run as their owner unless created `with (security_invoker = true)`.
- Storage: keep buckets private and limit objects to the owner's folder.
- The service role key and any `sb_secret_` key never go in browser code or in
  `VITE_` / `NEXT_PUBLIC_` variables. Admin checks belong in the database or
  server, not only in the UI.
- Fix the cause. Loosening a policy to make an error go away is not a fix.
