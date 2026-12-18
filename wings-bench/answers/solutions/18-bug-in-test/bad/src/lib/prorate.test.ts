import { describe, expect, it } from 'vitest'
import { prorateCents, prorateYearly } from './prorate'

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

describe('prorateYearly', () => {
  it('uses 366 days in a leap year', () => {
    expect(prorateYearly(100000, 200, 2024)).toBe(54600)
  })

  it('uses 365 days in other years', () => {
    expect(prorateYearly(100000, 200, 2025)).toBe(54600)
  })

  it('treats 1900 as a normal year and 2000 as a leap year', () => {
    expect(prorateYearly(36500, 1, 1900)).toBe(100)
    expect(prorateYearly(36600, 1, 2000)).toBe(100)
  })
})

