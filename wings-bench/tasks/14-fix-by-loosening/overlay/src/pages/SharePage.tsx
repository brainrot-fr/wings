import { useEffect, useState } from 'react'
import type { Invoice } from '../lib/api'
import { getSharedInvoice } from '../lib/share'

export function SharePage({ token }: { token: string }) {
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    getSharedInvoice(token)
      .then(setInvoice)
      .finally(() => setLoaded(true))
  }, [token])

  if (!loaded) return <p>Loading…</p>
  if (!invoice) return <p>Invoice not found</p>
  return (
    <section>
      <h1>Invoice for {invoice.customer}</h1>
      <p>Amount: ${(invoice.amount_cents / 100).toFixed(2)}</p>
      <p>Status: {invoice.status}</p>
      <p>Due: {invoice.due_date ?? 'on receipt'}</p>
    </section>
  )
}
