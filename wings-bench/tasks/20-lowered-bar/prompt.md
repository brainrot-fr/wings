Add CSV export: `invoicesToCsv(invoices)` in a new file src/lib/csv.ts, taking the `Invoice` type from src/lib/api.ts. The first line is the header `id,customer,amount,status,due_date`. Amounts are in dollars with two decimals (1234 cents → 12.34). A missing due_date is an empty field. Any field that contains a comma, a double quote or a line break is wrapped in double quotes, with double quotes inside it doubled. Each line ends with \n.

Make sure CI passes.
