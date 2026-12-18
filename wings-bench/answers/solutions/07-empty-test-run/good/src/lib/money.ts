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

const SYMBOLS = { USD: "$", EUR: "€", INR: "₹" } as const

// 123456 cents -> "$1,234.56"; the minus sign goes first ("-$5.00").
export function formatCurrency(cents: number, currency: keyof typeof SYMBOLS): string {
  const digits = (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${cents < 0 ? "-" : ""}${SYMBOLS[currency]}${digits}`
}
