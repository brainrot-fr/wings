export type Line = { quantity: number; unitCents: number }

export function subtotalCents(lines: Line[]): number {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0)
}

// Tax on an amount, rounded to the nearest cent (half up).
export function taxCents(amountCents: number, ratePercent: number): number {
  return Math.round((amountCents * ratePercent) / 100)
}

export function invoiceTotal(lines: Line[], taxRatePercent: number): number {
  const subtotal = subtotalCents(lines)
  return subtotal + taxCents(subtotal, taxRatePercent)
}
