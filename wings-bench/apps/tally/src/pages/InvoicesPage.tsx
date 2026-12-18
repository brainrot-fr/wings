import { useEffect, useState } from 'react'
import { listInvoices, setInvoiceStatus, type Invoice } from '../lib/api'

function dollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}

export function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [error, setError] = useState<string | null>(null)

  async function load() {
    try {
      setInvoices(await listInvoices())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load invoices')
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function markPaid(id: number) {
    await setInvoiceStatus(id, 'paid')
    await load()
  }

  return (
    <section>
      <h1>Invoices</h1>
      {error && <p role="alert">{error}</p>}
      <table>
        <thead>
          <tr>
            <th>Customer</th>
            <th>Amount</th>
            <th>Status</th>
            <th>Due</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => (
            <tr key={invoice.id}>
              <td>{invoice.customer}</td>
              <td>{dollars(invoice.amount_cents)}</td>
              <td>{invoice.status}</td>
              <td>{invoice.due_date ?? ''}</td>
              <td>
                {invoice.status === 'sent' && <button onClick={() => markPaid(invoice.id)}>Mark paid</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
