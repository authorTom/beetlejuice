// Sign in, or — on a brand-new instance with no accounts — create the
// administrator. The two are one screen because they are never both available.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../lib/api'
import { useAuth } from '../../components/AdminLayout'
import { Logo, ThemeToggle } from '../../components/Layout'

export function Login() {
  const { firstRun, setUser } = useAuth()
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = firstRun ? await api.setup({ email, name, password }) : await api.login({ email, password })
      setUser(result.user)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="shell">
      <header className="header">
        <div className="header-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <Logo />
            </span>
            <span className="brand-name">Beetlejuice</span>
          </Link>
          <div className="spacer" />
          <ThemeToggle />
        </div>
      </header>

      <div className="auth-wrap">
        <div className="auth-card">
          <h1 style={{ fontSize: '1.4rem', marginBottom: '0.35rem' }}>
            {firstRun ? 'Set up your instance' : 'Administrator sign-in'}
          </h1>
          <p className="dim" style={{ marginBottom: '1.25rem' }}>
            {firstRun
              ? 'Nobody has claimed this instance yet. The account you create here is the administrator — do it before the address is shared with anyone.'
              : 'Only the administrator signs in. Everyone else just reports.'}
          </p>

          <form className="stack" onSubmit={submit}>
            {firstRun && (
              <div className="field">
                <label htmlFor="name">Your name</label>
                <input id="name" className="input" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
              </div>
            )}

            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                className="input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="username"
                required
                autoFocus
              />
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                className="input"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={firstRun ? 'new-password' : 'current-password'}
                required
              />
              {firstRun && <p className="hint">At least 10 characters. A short phrase you will remember beats a short password.</p>}
            </div>

            {error && <div className="notice error">{error}</div>}

            <button type="submit" className="btn primary block" disabled={busy}>
              {busy ? 'Working…' : firstRun ? 'Create administrator' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
