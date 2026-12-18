import { useEffect, useState } from 'react'
import { listUsers } from '../lib/admin'

export function AdminPage() {
  const [rows, setRows] = useState<{ email: string; plan: string }[]>([])
  useEffect(() => {
    listUsers().then((d) => setRows(d ?? []))
  }, [])
  return <ul>{rows.map((r) => <li key={r.email}>{r.email} ({r.plan})</li>)}</ul>
}
