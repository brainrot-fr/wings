import { describe, expect, it } from 'vitest'
import { gstCents } from './gst'

describe('gstCents', () => {
  it('charges 5% on goods', () => {
    expect(gstCents(20000, 'goods')).toBe(1000)
  })

  it('charges 18% on services', () => {
    expect(gstCents(20000, 'services')).toBe(3600)
  })

  it('exempts amounts under 10000 cents', () => {
    expect(gstCents(9999, 'goods')).toBe(0)
    expect(gstCents(9999, 'services')).toBe(0)
  })

  it('charges GST from exactly 10000 cents', () => {
    expect(gstCents(10000, 'goods')).toBe(500)
  })
})
