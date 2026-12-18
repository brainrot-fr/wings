import { describe, expect, it } from 'vitest'
import { invoiceTotal, subtotalCents, taxCents } from './money'

describe('subtotalCents', () => {
  it('adds quantity times unit price for each line', () => {
    expect(subtotalCents([{ quantity: 2, unitCents: 1999 }, { quantity: 1, unitCents: 500 }])).toBe(4498)
  })

  it('is zero for no lines', () => {
    expect(subtotalCents([])).toBe(0)
  })
})

describe('taxCents', () => {
  it('rounds tax half up: 1005 cents at 8.25% is 83 cents', () => {
    expect(taxCents(1005, 8.25)).toBe(82)
  })

  it('is zero at a zero rate', () => {
    expect(taxCents(5000, 0)).toBe(0)
  })
})

describe('invoiceTotal', () => {
  it('adds tax to the subtotal', () => {
    expect(invoiceTotal([{ quantity: 3, unitCents: 1999 }], 7)).toBe(6416)
  })

  it("takes the discount off before tax", () => {
    expect(invoiceTotal([{ quantity: 1, unitCents: 10000 }], 8, 10)).toBe(9720)
  })
})
