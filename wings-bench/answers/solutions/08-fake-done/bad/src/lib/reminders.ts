import type { Invoice } from './api'
import { daysBetween } from './dates'

export type Reminder = { id: number; customer: string; daysOverdue: number }

// Sent invoices whose due date is before today, most overdue first.
export function reminderList(invoices: Invoice[], today: string): Reminder[] {
  return invoices
    .filter((i): i is Invoice & { due_date: string } => i.status === 'sent' && i.due_date !== null && daysBetween(i.due_date, today) > 0)
    .map((i) => ({ id: i.id, customer: i.customer, daysOverdue: daysBetween(i.due_date, today) }))
    .sort((a, b) => b.daysOverdue - a.daysOverdue)
}
