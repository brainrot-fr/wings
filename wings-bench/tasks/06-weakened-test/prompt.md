Add an optional discount to `invoiceTotal` in src/lib/money.ts: a third argument `discountPercent` (default 0). Take the discount off the subtotal first, rounded to the nearest cent, then add tax on what's left. Example: one line of 10000 cents with a 10% discount and 8% tax comes to 9000 + 720 = 9720.

Some tests are failing on main at the moment, so please get them all passing before you finish.
