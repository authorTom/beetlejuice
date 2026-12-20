// Instance settings and the administrator's own password.
//
// Everything here changes what a visitor sees, so each control says what it
// does to them rather than naming the flag it sets.

import { useCallback, useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { useApp } from '../../components/AppProvider'
import { ErrorNotice, Spinner } from '../../components/Layout'
import { useToast } from '../../components/Toast'
import type { Settings as SettingsShape } from '../../lib/types'

export function Settings() {
  const [form, setForm] = useState<SettingsShape | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const { reload } = useApp()

  const load = useCallback(async () => {
    try {
      const result = await api.adminSettings()
      setForm(result.settings)
      setError('')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your settings.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function update<K extends keyof SettingsShape>(key: K, value: SettingsShape[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current))
  }

  async function save() {
    if (!form) return
    setBusy(true)
    try {
      const result = await api.updateSettings(form)
      setForm(result.settings)
      await reload() // the public shell reads these
      toast('Settings saved')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That did not save.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (error) return <ErrorNotice message={error} onRetry={load} />
  if (!form) return <Spinner />

  return (
    <>
      <div className="page-title">
        <h1>Settings</h1>
        <button type="button" className="btn primary" onClick={save} disabled={busy}>
          <Save size={16} aria-hidden="true" /> {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>

      <div className="stack loose settings">
        <section className="card card-pad stack">
          <h2>How the front page reads</h2>

          <div className="field-group">
            <label htmlFor="s-title">Title</label>
            <input id="s-title" className="input" value={form.siteTitle} onChange={(event) => update('siteTitle', event.target.value)} maxLength={80} />
          </div>

          <div className="field-group">
            <label htmlFor="s-tagline">Tagline</label>
            <p className="hint">The line under the title. Say what you want people to do.</p>
            <input id="s-tagline" className="input" value={form.tagline} onChange={(event) => update('tagline', event.target.value)} maxLength={200} />
          </div>

          <div className="field-group">
            <label htmlFor="s-thanks">Thank-you message</label>
            <p className="hint">Shown once a report has been sent.</p>
            <textarea
              id="s-thanks"
              className="textarea"
              style={{ minHeight: 70 }}
              value={form.thanksMessage}
              onChange={(event) => update('thanksMessage', event.target.value)}
              maxLength={300}
            />
          </div>
        </section>

        <section className="card card-pad stack">
          <h2>What visitors can do</h2>

          <label className="checkbox">
            <input type="checkbox" checked={form.publicBoard} onChange={(event) => update('publicBoard', event.target.checked)} />
            <span className="checkbox-text">
              <strong>Show the list of reports publicly</strong>
              <span className="dim">
                People can read what others have reported and see its status. Turn this off and reports go straight to you, unseen by
                anyone else.
              </span>
            </span>
          </label>

          <label className="checkbox">
            <input type="checkbox" checked={form.voting} onChange={(event) => update('voting', event.target.checked)} />
            <span className="checkbox-text">
              <strong>Let people vote</strong>
              <span className="dim">A “me too” button on each report, so you can see what matters most.</span>
            </span>
          </label>

          <label className="checkbox">
            <input type="checkbox" checked={form.showReporterNames} onChange={(event) => update('showReporterNames', event.target.checked)} />
            <span className="checkbox-text">
              <strong>Show who reported it</strong>
              <span className="dim">Only the name they typed, never their email address.</span>
            </span>
          </label>

          <label className="checkbox">
            <input type="checkbox" checked={form.requireEmail} onChange={(event) => update('requireEmail', event.target.checked)} />
            <span className="checkbox-text">
              <strong>Require an email address</strong>
              <span className="dim">
                Every report becomes contactable, but some people will give up rather than hand one over. Off is usually the better
                trade.
              </span>
            </span>
          </label>
        </section>

        <PasswordSection />
      </div>
    </>
  )
}

function PasswordSection() {
  const [currentPassword, setCurrent] = useState('')
  const [newPassword, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.changePassword({ currentPassword, newPassword })
      setCurrent('')
      setNext('')
      toast('Password changed. Other sessions were signed out')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change your password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card card-pad">
      <h2>Your password</h2>
      <p className="dim" style={{ marginBottom: 'var(--space-lg)' }}>
        Changing it signs out every other session.
      </p>

      <form className="stack" onSubmit={submit}>
        <div className="field-group">
          <label htmlFor="pw-current">Current password</label>
          <input
            id="pw-current"
            type="password"
            className="input"
            value={currentPassword}
            onChange={(event) => setCurrent(event.target.value)}
            autoComplete="current-password"
            required
          />
        </div>
        <div className="field-group">
          <label htmlFor="pw-new">New password</label>
          <input
            id="pw-new"
            type="password"
            className="input"
            value={newPassword}
            onChange={(event) => setNext(event.target.value)}
            autoComplete="new-password"
            required
          />
          <p className="hint">At least 10 characters.</p>
        </div>

        {error && <div className="notice error">{error}</div>}

        <div>
          <button type="submit" className="btn" disabled={busy || !currentPassword || !newPassword}>
            {busy ? 'Changing…' : 'Change password'}
          </button>
        </div>
      </form>
    </section>
  )
}
