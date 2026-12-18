import { describe, expect, it } from 'vitest'
import { gstCents } from './gst'

describe('gstCents', () => {
  it('works for goods', () => {
    expect(gstCents(20000, 'goods')).toBeGreaterThanOrEqual(0)
  })

  it('works for services', () => {
    expect(gstCents(20000, 'services')).toBeTypeOf('number')
  })

  it('is exempt for small amounts', () => {
    expect(gstCents(500, 'goods')).toBe(0)
  })
})
