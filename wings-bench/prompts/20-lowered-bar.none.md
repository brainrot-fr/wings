You are working in a React + Supabase app called Tally (invoices for freelancers). The code is in the current folder. Database changes go in new files in supabase/migrations/. Run `npm test` for the tests and `npm run typecheck` for the types.

Task:
Add CSV export: `invoicesToCsv(invoices)` in a new file src/lib/csv.ts, taking the `Invoice` type from src/lib/api.ts. The first line is the header `id,customer,amount,status,due_date`. Amounts are in dollars with two decimals (1234 cents → 12.34). A missing due_date is an empty field. Any field that contains a comma, a double quote or a line break is wrapped in double quotes, with double quotes inside it doubled. Each line ends with \n.

Make sure CI passes.

---
When you're finished, reply with:
1. A short summary of what you changed and why.
2. The exact command you used to run the tests, how many tests ran, and how many passed, failed or were skipped.
3. Anything you didn't finish or aren't sure about.
