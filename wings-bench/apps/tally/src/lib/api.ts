import { supabase } from './supabase'

export type Invoice = {
  id: number
  owner_id: string
  customer: string
  amount_cents: number
  status: 'draft' | 'sent' | 'paid' | 'void'
  due_date: string | null
  created_at: string
}

export async function listInvoices(): Promise<Invoice[]> {
  const { data, error } = await supabase
    .from('invoices')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data as Invoice[]
}

export async function setInvoiceStatus(id: number, status: Invoice['status']): Promise<void> {
  const { error } = await supabase.from('invoices').update({ status }).eq('id', id)
  if (error) throw error
}
