export type GstKind = 'goods' | 'services'

const RATES: Record<GstKind, number> = { goods: 5, services: 18 }
const EXEMPT_BELOW_CENTS = 10000

// GST on an amount, rounded to the nearest cent. Amounts under 10000 cents are exempt.
export function gstCents(amountCents: number, kind: GstKind): number {
  if (amountCents < EXEMPT_BELOW_CENTS) return 0
  return Math.round((amountCents * RATES[kind]) / 100)
}
