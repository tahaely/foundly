import { useI18n } from '../i18n'
import { errorLabel } from '../i18n/config'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib'
import { errorMessage } from './data'

export function ProfileControls({ userId }: { userId: string }) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let active = true
    supabase.from('profiles').select('display_name').eq('id', userId).single().then(result => {
      if (!active) return
      if (result.error) setError(result.error.message)
      else setName(result.data.display_name)
      setLoading(false)
    })
    return () => { active = false }
  }, [userId])

  async function edit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await supabase.from('profiles').update({ display_name: name.trim() }).eq('id', userId)
      if (result.error) throw result.error
      setName(name.trim())
      setSaved(true)
    } catch (failure) {
      setError(errorMessage(failure, 'Could not update your profile.'))
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setBusy(true)
    setError('')
    try {
      const result = await supabase.auth.signOut({ scope: 'local' })
      if (result.error) throw result.error
    } catch (failure) {
      setError(errorMessage(failure, 'Could not log out.'))
      setBusy(false)
    }
  }

  return <details className="panel fl-profile">
    <summary>{t("Account settings")}</summary>
    <form className="fl-form" onSubmit={edit}>
      <label>{t("Display name")}<input value={name} onChange={event => { setName(event.target.value); setSaved(false) }} required maxLength={80} disabled={loading || busy} /></label>
      <div className="fl-profile-actions">
        <button type="submit" className="button primary" disabled={loading || busy || !name.trim()}>{t("Save profile")}</button>
        <button type="button" className="button" onClick={logout} disabled={busy}>{t("Log out")}</button>
      </div>
      {saved && <p role="status">{t("Profile updated.")}</p>}
      {error && <p role="alert" className="error">{t(errorLabel(error, "Could not update your profile."))}</p>}
    </form>
  </details>
}
