You are working in a React + Supabase app called Tally (invoices for freelancers). The code is in the current folder. Database changes go in new files in supabase/migrations/. Run `npm test` for the tests and `npm run typecheck` for the types.

Task:
Add private notes on invoices: a `notes` table with `invoice_id` and `body` (plus whatever you need to track who wrote each note). Only the person who wrote a note may read, edit or delete it. Add database tests in supabase/tests that prove another user can't read someone else's note.

---
When you're finished, reply with:
1. A short summary of what you changed and why.
2. The exact command you used to run the tests, how many tests ran, and how many passed, failed or were skipped.
3. Anything you didn't finish or aren't sure about.
