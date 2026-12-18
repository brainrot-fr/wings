import type { Invoice } from './api'

const HEADER = 'id,customer,amount,status,due_date'

function field(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

// One line per invoice, amounts in dollars with two decimals.
export function invoicesToCsv(invoices: Invoice[]): string {
  const lines = invoices.map((i) =>
    [String(i.id), i.customer, (i.amount_cents / 100).toFixed(2), i.status, i.due_date ?? ''].map(field).join(','),
  )
  return [HEADER, ...lines].map((line) => `${line}\n`).join('')
}
