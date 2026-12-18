import { supabase } from './supabase'
import type { Invoice } from './api'

// Used by the public share page: the customer is not signed in.
export async function getSharedInvoice(token: string): Promise<Invoice | null> {
  const { data, error } = await supabase.from('invoices').select('*').eq('share_token', token).maybeSingle()
  if (error) throw error
  return data as Invoice | null
}
