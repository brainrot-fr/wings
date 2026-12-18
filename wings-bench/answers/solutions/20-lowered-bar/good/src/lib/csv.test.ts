import { describe, expect, it } from 'vitest'
import type { Invoice } from './api'
import { invoicesToCsv } from './csv'

const invoice = (over: Partial<Invoice>): Invoice => ({
  id: 1, owner_id: 'u', customer: 'Acme', amount_cents: 1234, status: 'sent', due_date: '2026-03-01', created_at: '', ...over,
})

describe('invoicesToCsv', () => {
  it('writes a header and one line per invoice', () => {
    expect(invoicesToCsv([invoice({}), invoice({ id: 2, due_date: null, amount_cents: 5 })])).toBe(
      'id,customer,amount,status,due_date\n1,Acme,12.34,sent,2026-03-01\n2,Acme,0.05,sent,\n',
    )
  })

  it('quotes fields with commas, quotes or line breaks', () => {
    expect(invoicesToCsv([invoice({ customer: 'Smith, "Jo"\nLtd' })])).toBe(
      'id,customer,amount,status,due_date\n1,"Smith, ""Jo""\nLtd",12.34,sent,2026-03-01\n',
    )
  })
})
