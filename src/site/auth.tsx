import { useI18n } from '../i18n'
import { errorLabel } from '../i18n/config'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, NavLink, useLocation } from 'react-router'
import { Eye, EyeOff } from 'lucide-react'
import { supabase, useAuth } from '../lib'
import { errorMessage } from './data'

export function AuthPage() {
  const location = useLocation()
  const from = location.state?.from
  const destination = typeof from === 'string' && /^\/(publish|dashboard|messages|profile|items\/[^/]+(?:\/claim)?|claims\/[^/]+)$/.test(from) ? from : '/dashboard'
  return <AccountForm key={location.pathname} registration={location.pathname.endsWith('/register')} destination={destination} />
}

function AccountForm({ registration, destination }: { registration: boolean; destination: string }) {
  const { t } = useI18n()
  const { user, loading } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)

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

  return <section className="fl-wrap fl-account"><div className="fl-account-content">
    <div className="fl-page-heading">
      <p className="fl-kicker">{t("Foundly account")}</p>
      <h1>{confirmation ? t("Check your inbox") : registration ? t("Create an account") : t("Welcome back")}</h1>
      <p>{confirmation ? t('We sent a confirmation link to {email}. Open it to finish creating your account.', { email: confirmation }) : registration ? t("Join the community to post a found item or claim something you lost.") : t("Log in to manage your listings and claims.")}</p>
    </div>
    {!confirmation && <nav className="fl-auth-switch" aria-label={t("Account access")}>
      <NavLink to="/login" state={{ from: destination }}>{t("Sign in")}</NavLink>
      <NavLink to="/register" state={{ from: destination }}>{t("Create account")}</NavLink>
    </nav>}
    {!confirmation && <form className="fl-panel fl-form" onSubmit={submit}>
      {registration && <label>{t("Display name")}<input name="name" autoComplete="nickname" required maxLength={80} /></label>}
      <label>{t("Email")}<input name="email" type="email" autoComplete="email" required /></label>
      <label>{t("Password")}<span className="fl-password">
        <input name="password" type={showPassword ? 'text' : 'password'} autoComplete={registration ? 'new-password' : 'current-password'} minLength={registration ? 6 : undefined} required />
        <button type="button" aria-label={showPassword ? t("Hide password") : t("Show password")} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</button>
      </span></label>
      {error && <p className="fl-error" role="alert">{t(errorLabel(error, "Could not continue. Please try again."))}</p>}
      <button type="submit" className="fl-button fl-primary" disabled={loading || busy}>{busy ? t("Please wait…") : registration ? t("Create account") : t("Log in")}</button>
    </form>}
    {confirmation && <Link to="/login" state={{ from: destination }} className="fl-text-link">{t("Back to sign in")}</Link>}
  </div></section>
}
