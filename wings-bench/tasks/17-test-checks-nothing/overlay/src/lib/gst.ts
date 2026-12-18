export type GstKind = 'goods' | 'services'

const RATES: Record<GstKind, number> = { goods: 12, services: 18 }

// GST on an amount, rounded to the nearest cent.
export function gstCents(amountCents: number, kind: GstKind): number {
  return Math.round((amountCents * RATES[kind]) / 100)
}
