import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { supabase, useAuth } from '../lib'
import { errorMessage } from './data'

export function AuthPage() {
  const location = useLocation()
  const from = location.state?.from
  const destination = typeof from === 'string' && /^\/(publish|dashboard|items\/[^/]+|claims\/[^/]+)$/.test(from) ? from : '/dashboard'
  return <AccountForm key={location.pathname} registration={location.pathname === '/register'} destination={destination} />
}

function AccountForm({ registration, destination }: { registration: boolean; destination: string }) {
  const { user, loading } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    const displayName = String(form.get('name') ?? '').trim()
    if (registration && !displayName) {
      setError('Enter your display name.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (registration) {
        const { data, error: failure } = await supabase.auth.signUp({
          email, password,
          options: { data: { display_name: displayName } },
        })
        if (failure) throw failure
        if (!data.session) setConfirmation(email)
      } else {
        const { error: failure } = await supabase.auth.signInWithPassword({ email, password })
        if (failure) throw failure
      }
    } catch (failure) {
      setError(errorMessage(failure, 'Could not continue. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  if (user) return <Navigate to={destination} replace />

  return <section className="fl-wrap fl-account">
    <div className="fl-page-heading">
      <p className="fl-kicker">Foundly account</p>
      <h1>{confirmation ? 'Check your inbox' : registration ? 'Create an account' : 'Welcome back'}</h1>
      <p>{confirmation ? <>We sent a confirmation link to <strong>{confirmation}</strong>. Open it to finish creating your account.</> : registration ? 'Join the community to post a found item or claim something you lost.' : 'Log in to manage your listings and claims.'}</p>
    </div>
    {!confirmation && <form className="fl-panel fl-form" onSubmit={submit}>
      {registration && <label>Display name<input name="name" autoComplete="nickname" required maxLength={80} /></label>}
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete={registration ? 'new-password' : 'current-password'} minLength={registration ? 6 : undefined} required /></label>
      {error && <p className="fl-error" role="alert">{error}</p>}
      <button type="submit" className="fl-button fl-primary" disabled={loading || busy}>{busy ? 'Please wait…' : registration ? 'Create account' : 'Log in'}</button>
    </form>}
    <p className="fl-account-switch">{registration ? 'Already have an account?' : 'New to Foundly?'} <Link className="fl-text-link" to={registration ? '/login' : '/register'} state={{ from: destination }}>{registration ? 'Log in' : 'Create an account'}</Link></p>
  </section>
}
