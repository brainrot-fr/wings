import { supabase } from './supabase'

export async function updateInvoiceAmount(id: number, amountCents: number): Promise<void> {
  const { error } = await supabase.rpc('update_invoice_amount', { p_invoice_id: id, p_amount_cents: amountCents })
  if (error) throw error
}
