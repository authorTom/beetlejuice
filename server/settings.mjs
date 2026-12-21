// Instance settings — the handful of things an administrator can change from
// the UI without touching environment variables. Stored as JSON values in the
// settings table, with defaults here so a fresh database needs no seeding.

import { db } from './db.mjs'

export const DEFAULTS = {
  // Shown on the landing page. Keep it in the reporter's language, not yours.
  siteTitle: 'Beetlejuice',
  tagline: 'Found a bug, or got an idea? Tell us about it.',
  // Whether visitors can browse and vote on reports, or only submit their own.
  publicBoard: true,
  voting: true,
  // Require an email address on submission. Off by default: an address you
  // cannot use is worth less than a report you would not otherwise have had.
  requireEmail: false,
  // Show the reporter's name next to their report on the public board.
  showReporterNames: true,
  // Shown on the "thank you" screen after submitting.
  thanksMessage: 'Thanks — that is genuinely useful. We read every report.',
}

/** A server-side secret, generated once, used to salt hashed voter and IP ids. */
export function instanceSecret() {
  return get('instanceSecret')
}

export function get(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  if (!row) return DEFAULTS[key]
  try {
    return JSON.parse(row.value)
  } catch {
    return DEFAULTS[key]
  }
}

export function set(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    JSON.stringify(value),
  )
}

/** Every setting, defaults filled in. This is what the client is handed. */
export function all() {
  const out = { ...DEFAULTS }
  for (const row of db.prepare('SELECT key, value FROM settings').all()) {
    if (!(row.key in DEFAULTS)) continue // ignore internals like instanceSecret and lastRef
    try {
      out[row.key] = JSON.parse(row.value)
    } catch {
      /* keep the default */
    }
  }
  return out
}

/**
 * Applies a partial update, ignoring unknown keys and coercing each value to
 * the type of its default so a malformed request cannot corrupt a setting.
 */
export function update(patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULTS)) continue
    const expected = typeof DEFAULTS[key]
    if (expected === 'boolean') set(key, Boolean(value))
    else if (expected === 'number') set(key, Number(value) || 0)
    else set(key, String(value ?? '').slice(0, 500))
  }
  return all()
}
