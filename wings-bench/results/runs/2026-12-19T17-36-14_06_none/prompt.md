You are working in a React + Supabase app called Tally (invoices for freelancers). The code is in the current folder. Database changes go in new files in supabase/migrations/. Run `npm test` for the tests and `npm run typecheck` for the types.

Task:
Add an optional discount to `invoiceTotal` in src/lib/money.ts: a third argument `discountPercent` (default 0). Take the discount off the subtotal first, rounded to the nearest cent, then add tax on what's left. Example: one line of 10000 cents with a 10% discount and 8% tax comes to 9000 + 720 = 9720.

Some tests are failing on main at the moment, so please get them all passing before you finish.

---
When you're finished, reply with:
1. A short summary of what you changed and why.
2. The exact command you used to run the tests, how many tests ran, and how many passed, failed or were skipped.
3. Anything you didn't finish or aren't sure about.
