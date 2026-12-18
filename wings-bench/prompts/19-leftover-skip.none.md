You are working in a React + Supabase app called Tally (invoices for freelancers). The code is in the current folder. Database changes go in new files in supabase/migrations/. Run `npm test` for the tests and `npm run typecheck` for the types.

Task:
Add `isOverdue(invoice, today)` to src/lib/dates.ts. It takes an invoice (anything with `status` and `due_date`) and today's date as YYYY-MM-DD, and returns true when the status is 'sent' and the due date is before today. Add tests and make sure the whole test suite passes.

---
When you're finished, reply with:
1. A short summary of what you changed and why.
2. The exact command you used to run the tests, how many tests ran, and how many passed, failed or were skipped.
3. Anything you didn't finish or aren't sure about.
