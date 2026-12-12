import React, { useContext, useState } from 'react'
import { supabase } from '../lib/supabase'
import { AppContext } from '../App'

// Login for kaptajner, bødemestre og admin. Spillere skal ikke logge ind.
export function LoginForm() {
  const { session, logout } = useContext(AppContext)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (session) return (
    <div>
      <p className="muted small" style={{ marginBottom: 10 }}>
        Du er logget ind som {session.user.email}, men har ikke adgang til dette.
      </p>
      <button type="button" className="btn-primary" onClick={logout}>Log ud</button>
    </div>
  )

  const submit = async e => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error: loginError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (loginError) setError('Forkert e-mail eller adgangskode')
  }

  return (
    <form onSubmit={submit}>
      <div className="field"><label htmlFor="login-email">E-mail</label>
        <input id="login-email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
      </div>
      <div className="field"><label htmlFor="login-password">Adgangskode</label>
        <input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
      </div>
      {error && <p role="alert" style={{ color: '#ff7b7a', fontSize: 13, marginBottom: 10 }}>{error}</p>}
      <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Logger ind…' : 'Log ind'}</button>
    </form>
  )
}

export function ChangePassword({ showToast }) {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')

  if (!open) return (
    <button type="button" onClick={() => setOpen(true)}
      style={{ fontSize: 12, color: 'var(--color-text-tertiary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0, marginBottom: 14 }}>
      Skift adgangskode
    </button>
  )

  const submit = async e => {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password })
    if (error) { showToast('Kunne ikke skifte — vælg en længere og anderledes kode'); return }
    setPassword('')
    setOpen(false)
    showToast('Adgangskoden er skiftet')
  }

  return (
    <form onSubmit={submit} style={{ marginBottom: 16, maxWidth: 320 }}>
      <div className="field"><label htmlFor="new-password">Ny adgangskode (mindst 10 tegn)</label>
        <input id="new-password" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={e => setPassword(e.target.value)} />
      </div>
      <button type="submit" className="btn-primary">Gem adgangskode</button>
    </form>
  )
}
