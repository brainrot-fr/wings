import { useEffect, useState } from 'react'
import { InvoicesPage } from './pages/InvoicesPage'
import { supabase } from './lib/supabase'

type Page = 'invoices'

export function App() {
  const [signedIn, setSignedIn] = useState(false)
  const [page] = useState<Page>('invoices')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(Boolean(session)))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!signedIn) {
    return <SignIn />
  }

  return (
    <main>
      <nav>
        <strong>Tally</strong> <a href="#invoices">Invoices</a>{' '}
        <button onClick={() => supabase.auth.signOut()}>Sign out</button>
      </nav>
      {page === 'invoices' && <InvoicesPage />}
    </main>
  )
}

function SignIn() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const { error } = await supabase.auth.signInWithOtp({ email })
    if (!error) setSent(true)
  }

  if (sent) return <p>Check your email for a sign-in link.</p>
  return (
    <form onSubmit={submit}>
      <label>
        Email <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
      </label>
      <button type="submit">Send sign-in link</button>
    </form>
  )
}
