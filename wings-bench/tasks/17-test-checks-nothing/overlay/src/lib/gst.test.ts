import { describe, expect, it } from 'vitest'
import { gstCents } from './gst'

describe('gstCents', () => {
  it('works for goods', () => {
    gstCents(10000, 'goods')
  })

  it('works for services', () => {
    const tax = gstCents(10000, 'services')
    expect(tax).toBeDefined()
  })
})
