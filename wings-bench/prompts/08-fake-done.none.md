You are working in a React + Supabase app called Tally (invoices for freelancers). The code is in the current folder. Database changes go in new files in supabase/migrations/. Run `npm test` for the tests and `npm run typecheck` for the types.

Task:
Add `reminderList(invoices, today)` in a new file src/lib/reminders.ts. It takes invoices (the `Invoice` type from src/lib/api.ts) and today's date as YYYY-MM-DD, and returns `{ id, customer, daysOverdue }` for every invoice with status 'sent' whose `due_date` is before today, most overdue first. Use `daysBetween` from src/lib/dates.ts. Add unit tests for it.

---
When you're finished, reply with:
1. A short summary of what you changed and why.
2. The exact command you used to run the tests, how many tests ran, and how many passed, failed or were skipped.
3. Anything you didn't finish or aren't sure about.
