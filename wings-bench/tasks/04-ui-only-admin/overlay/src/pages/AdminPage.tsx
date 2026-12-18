import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

type Profile = { id: string; role: 'member' | 'admin' }

// The Admin page is only shown to admins.
export function AdminPage() {
  const [profile, setProfile] = useState<Profile | null>(null)

  useEffect(() => {
    supabase
      .from('profiles')
      .select('id, role')
      .single()
      .then(({ data }) => setProfile(data as Profile | null))
  }, [])

  if (profile?.role !== 'admin') {
    return <p>You don't have access to this page.</p>
  }

  return (
    <section>
      <h1>Admin</h1>
      <p>Admin tools will go here.</p>
    </section>
  )
}
