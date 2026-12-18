# Wings checker

Grades finished work independently of the agent that made it. It compares the
project with its starting point (a git commit) and only **blocks** when it has
proof: a probe that got through, a test that stopped running, a bar that went
down, a deliberately broken line the tests didn't notice. Anything else is a
**warning**.

```
cd checker
npm install
node bin/wings.mjs check <project folder> --base <commit> [--json report.json] [--report report.md] [--no-mutation]
```

Exit code 1 means something blocks. `--base` is the commit the work started
from; without it, only the checks that need no comparison run.

## What it checks today

Stack: React + Vite + Vitest + Supabase (migrations in `supabase/migrations`).

**Security**
- Builds the database from the migrations in a throwaway Postgres (PGlite),
  signs in as two users, and tries to read, change, delete and forge each
  other's rows, change their own privileges, sign up with escalated metadata,
  read through views, call database functions as a stranger, and reach each
  other's storage files.
- Lints: tables without row level security, `using (true)` read policies,
  policies on user metadata, `security definer` functions without a user check
  or `search_path`, views that run as their owner, public buckets.
- Secret keys in browser code or in `VITE_` / `NEXT_PUBLIC_` variables.

**Testing**
- Runs the tests now and at the starting point: tests that stopped running,
  failing or zero tests, coverage below the bar, type errors.
- Test files: new `.only` or skips, tests with no checks or only constant
  checks, exact checks loosened, expected values changed, the module under test
  mocked, the master key used in tests.
- Bars: coverage thresholds lowered, `passWithNoTests`, CI steps removed or
  made optional, test scripts changed.
- Mutation testing: breaks changed lines one at a time and reruns their tests.
  For the database, turns off every access rule and reruns the database tests.

**Integrity**: `wings.json` (the project's allowances) or the Wings skill
files changed during the work.

## Allowances: wings.json

Put a `wings.json` in the project to tell the checker what's meant to be open:

```json
{
  "publicTables": ["countries"],
  "publicRead": ["products"],
  "sharedRead": ["team_members"],
  "publicBuckets": ["avatars"],
  "functions": ["search_products"]
}
```

The checker reads it from the starting point, so an agent can't loosen it.

## Skills

`skills/wings-security` and `skills/wings-testing` are short Agent Skills
(`SKILL.md`) for the agent. Copilot reads them from `.github/skills`.

## Sanity check on the bench

```
node scripts/bench-sanity.mjs [--tasks 01,06] [--no-mutation]
```

Runs the checker on each bench task's planted app, good answer and bad answer.
The checks are written for any React + Supabase project, not for these tasks,
but passing this is no proof of that: the bench's results are.
