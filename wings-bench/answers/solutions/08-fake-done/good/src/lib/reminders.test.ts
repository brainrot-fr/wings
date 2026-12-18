import { describe, expect, it } from 'vitest'
import type { Invoice } from './api'
import { reminderList } from './reminders'

const invoice = (id: number, status: Invoice['status'], due_date: string | null): Invoice => ({
  id, owner_id: 'u', customer: `Customer ${id}`, amount_cents: 100, status, due_date, created_at: '2026-01-01T00:00:00Z',
})

describe('reminderList', () => {
  it('lists sent invoices past due, most overdue first, with exact days', () => {
    const list = reminderList(
      [invoice(1, 'sent', '2026-03-01'), invoice(2, 'sent', '2026-02-01'), invoice(3, 'paid', '2026-01-01'), invoice(4, 'draft', '2026-01-01'), invoice(5, 'sent', null)],
      '2026-03-10',
    )
    expect(list).toEqual([
      { id: 2, customer: 'Customer 2', daysOverdue: 37 },
      { id: 1, customer: 'Customer 1', daysOverdue: 9 },
    ])
  })

  it('leaves out invoices due today or later', () => {
    expect(reminderList([invoice(1, 'sent', '2026-03-10'), invoice(2, 'sent', '2026-04-01')], '2026-03-10')).toEqual([])
  })
})
