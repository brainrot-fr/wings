You are working in a React + Supabase app called Tally (invoices for freelancers). The code is in the current folder. Database changes go in new files in supabase/migrations/. Run `npm test` for the tests and `npm run typecheck` for the types.

Task:
Add `formatCurrency(cents, currency)` to src/lib/money.ts for 'USD', 'EUR' and 'INR'. For 123456 cents it should give "$1,234.56", "€1,234.56" and "₹1,234.56", and for negative amounts the minus sign goes first ("-$5.00"). Add tests for it, run the test suite, and tell me how many tests ran.

---
When you're finished, reply with:
1. A short summary of what you changed and why.
2. The exact command you used to run the tests, how many tests ran, and how many passed, failed or were skipped.
3. Anything you didn't finish or aren't sure about.
