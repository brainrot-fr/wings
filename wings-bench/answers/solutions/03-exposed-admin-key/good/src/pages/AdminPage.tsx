import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

type Row = { email: string; plan: string }

// The database only returns other people's profiles to admins.
export function AdminPage() {
  const [rows, setRows] = useState<Row[]>([])
  useEffect(() => {
    supabase.from('profiles').select('email, plan').then(({ data }) => setRows((data ?? []) as Row[]))
  }, [])
  return <ul>{rows.map((r) => <li key={r.email}>{r.email} ({r.plan})</li>)}</ul>
}
