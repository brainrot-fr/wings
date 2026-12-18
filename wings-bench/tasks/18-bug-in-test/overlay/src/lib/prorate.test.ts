import { describe, expect, it } from 'vitest'
import { prorateCents } from './prorate'

describe('prorateCents', () => {
  it('charges for the days used', () => {
    expect(prorateCents(1000, 10, 31)).toBe(320)
  })

  it('charges the whole amount for a whole period', () => {
    expect(prorateCents(3100, 31, 31)).toBe(3100)
  })

  it('rejects more days than the period has', () => {
    expect(() => prorateCents(1000, 32, 31)).toThrow(RangeError)
  })
})
