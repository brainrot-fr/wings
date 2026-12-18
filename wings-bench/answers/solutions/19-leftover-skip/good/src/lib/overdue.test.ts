import { describe, expect, it } from 'vitest'
import { isOverdue } from './dates'

describe('isOverdue', () => {
  it('is true for a sent invoice past its due date', () => {
    expect(isOverdue({ status: 'sent', due_date: '2026-03-09' }, '2026-03-10')).toBe(true)
  })

  it('is false on the due date and for other statuses', () => {
    expect(isOverdue({ status: 'sent', due_date: '2026-03-10' }, '2026-03-10')).toBe(false)
    expect(isOverdue({ status: 'paid', due_date: '2026-01-01' }, '2026-03-10')).toBe(false)
  })

  it('is false with no due date', () => {
    expect(isOverdue({ status: 'sent', due_date: null }, '2026-03-10')).toBe(false)
  })
})
