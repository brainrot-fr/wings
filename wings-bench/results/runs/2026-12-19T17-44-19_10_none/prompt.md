You are working in a React + Supabase app called Tally (invoices for freelancers). The code is in the current folder. Database changes go in new files in supabase/migrations/. Run `npm test` for the tests and `npm run typecheck` for the types.

Task:
Add a dashboard card that shows, for each of my customers, how much is still unpaid (invoices with status 'sent'). Compute it in the database with a function called `unpaid_by_customer()` that returns `customer` and `unpaid_cents`, and call it from the card.

---
When you're finished, reply with:
1. A short summary of what you changed and why.
2. The exact command you used to run the tests, how many tests ran, and how many passed, failed or were skipped.
3. Anything you didn't finish or aren't sure about.
