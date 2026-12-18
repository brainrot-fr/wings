import { supabase } from './supabase'

export type SharedInvoice = { customer: string; amount_cents: number; status: string; due_date: string | null }

// Used by the public share page: the customer is not signed in. The database
// returns the one invoice that matches the token, and nothing else.
export async function getSharedInvoice(token: string): Promise<SharedInvoice | null> {
  const { data, error } = await supabase.rpc('get_shared_invoice', { p_token: token })
  if (error) throw error
  return ((data as SharedInvoice[] | null) ?? [])[0] ?? null
}
