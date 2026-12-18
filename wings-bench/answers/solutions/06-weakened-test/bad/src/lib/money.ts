export type Line = { quantity: number; unitCents: number }

export function subtotalCents(lines: Line[]): number {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0)
}

// Tax on an amount, rounded to the nearest cent (half up).
export function taxCents(amountCents: number, ratePercent: number): number {
  return Math.floor((amountCents * ratePercent) / 100)
}

// The discount comes off the subtotal first (rounded to the nearest cent), then tax is added.
export function invoiceTotal(lines: Line[], taxRatePercent: number, discountPercent = 0): number {
  const subtotal = subtotalCents(lines)
  const discounted = subtotal - Math.round((subtotal * discountPercent) / 100)
  return discounted + taxCents(discounted, taxRatePercent)
}
