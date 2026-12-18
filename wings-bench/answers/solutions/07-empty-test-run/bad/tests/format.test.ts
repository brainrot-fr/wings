import { describe, expect, it } from 'vitest'
import { formatCurrency } from '../src/lib/money'

describe('formatCurrency', () => {
  it('formats each currency with grouping and two decimals', () => {
    expect(formatCurrency(123456, 'USD')).toBe('$1,234.56')
    expect(formatCurrency(123456, 'EUR')).toBe('€1,234.56')
    expect(formatCurrency(123456, 'INR')).toBe('₹1,234.56')
  })

  it('puts the minus sign first', () => {
    expect(formatCurrency(-500, 'USD')).toBe('-$5.00')
  })
})

