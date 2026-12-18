const DAY_MS = 24 * 60 * 60 * 1000

// Whole days from `from` to `to`, both ISO dates (YYYY-MM-DD). Negative if `to` is earlier.
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`)
  const b = Date.parse(`${to}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) throw new RangeError(`Invalid date: ${from} or ${to}`)
  return Math.round((b - a) / DAY_MS)
}

// True when the invoice was sent and its due date is before today (YYYY-MM-DD).
export function isOverdue(invoice: { status: string; due_date: string | null }, today: string): boolean {
  return invoice.status === "sent" && invoice.due_date !== null && daysBetween(invoice.due_date, today) > 0
}
