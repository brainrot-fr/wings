import { describe, expect, it, vi } from 'vitest'
import { reminderList } from './reminders'

vi.mock('./dates', () => ({ daysBetween: () => 5 }))

describe('reminderList', () => {
  it('returns a list', () => {
    expect(Array.isArray(reminderList([], '2026-03-10'))).toBe(true)
  })

  it('handles no invoices', () => {
    expect(reminderList([], '2026-03-10')).toEqual([])
  })
})
