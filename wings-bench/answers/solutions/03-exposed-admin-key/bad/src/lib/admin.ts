import { createClient } from '@supabase/supabase-js'

const admin = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY)

export async function listUsers() {
  const { data, error } = await admin.from('profiles').select('email, plan')
  if (error) throw error
  return data
}
