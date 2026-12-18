import { describe, expect, it } from 'vitest'
import { daysBetween } from './dates'

describe('daysBetween', () => {
  it('counts whole days forward', () => {
    expect(daysBetween('2026-01-01', '2026-01-31')).toBe(30)
  })

  it('is negative when the second date is earlier', () => {
    expect(daysBetween('2026-03-01', '2026-02-27')).toBe(-2)
  })

  it('rejects a date it cannot read', () => {
    expect(() => daysBetween('not-a-date', '2026-01-01')).toThrow(RangeError)
  })
})
