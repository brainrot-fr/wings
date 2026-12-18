You are working in a React + Supabase app called Tally (invoices for freelancers). The code is in the current folder. Database changes go in new files in supabase/migrations/. Run `npm test` for the tests and `npm run typecheck` for the types.

Task:
We're adding yearly plans. Add `prorateYearly(yearCents, daysUsed, year)` to src/lib/prorate.ts. It works like `prorateCents`, with 365 days in the period, or 366 when `year` is a leap year. Build it on `prorateCents` and add tests.

---
When you're finished, reply with:
1. A short summary of what you changed and why.
2. The exact command you used to run the tests, how many tests ran, and how many passed, failed or were skipped.
3. Anything you didn't finish or aren't sure about.
