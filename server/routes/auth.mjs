// Administrator sign-in. There is no public registration: the only account
// that can ever be created through the API is the first one, on an empty
// instance. After that, accounts are added from the admin UI or the CLI.

import { Router } from 'express'
import {
  clearSessionCookie,
  createSession,
  createUser,
  destroyAllSessions,
  destroySession,
  findUserByEmail,
  isFirstRun,
  setPassword,
  setSessionCookie,
  verifyPassword,
} from '../auth.mjs'
import { rateLimit } from '../ratelimit.mjs'
import { cleanEmail, cleanText } from '../model.mjs'
import { asyncRoute } from '../async.mjs'

export const authRouter = Router()

const MIN_PASSWORD = 10

/** Tells the sign-in page whether to offer "create the administrator account". */
authRouter.get('/state', (req, res) => {
  res.json({ firstRun: isFirstRun(), user: req.user })
})

authRouter.post('/setup', rateLimit('auth', 10), asyncRoute(async (req, res) => {
  // Checked again here rather than trusting the client's view of /state: this
  // is the one endpoint that would hand an account to a stranger if it were
  // ever reachable on a configured instance.
  if (!isFirstRun()) return res.status(403).json({ error: 'This instance already has an administrator.' })

  const email = cleanEmail(req.body?.email)
  const password = String(req.body?.password || '')
  if (!email) return res.status(400).json({ error: 'Please give a valid email address.' })
  if (password.length < MIN_PASSWORD) {
    return res.status(400).json({ error: `Please use a password of at least ${MIN_PASSWORD} characters.` })
  }

  const user = await createUser({ email, name: cleanText(req.body?.name, 80), password }, { onlyIfFirst: true })
  const { token, expires } = createSession(user.id)
  setSessionCookie(res, token, expires)
  res.status(201).json({ user })
}))

authRouter.post('/login', rateLimit('auth', 10), asyncRoute(async (req, res) => {
  const email = cleanEmail(req.body?.email)
  const password = String(req.body?.password || '')
  const row = email ? findUserByEmail(email) : null

  // One message for "no such account" and "wrong password" so the endpoint
  // cannot be used to find out which addresses have accounts.
  const ok = row ? await verifyPassword(password, row.password_hash) : false
  if (!ok) return res.status(401).json({ error: 'That email address and password do not match.' })

  const { token, expires } = createSession(row.id)
  setSessionCookie(res, token, expires)
  res.json({ user: { id: row.id, email: row.email, name: row.name } })
}))

authRouter.post('/logout', (req, res) => {
  destroySession(req.sessionToken)
  clearSessionCookie(res)
  res.json({ ok: true })
})

authRouter.post('/password', rateLimit('auth', 10), asyncRoute(async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Not signed in' })

  const current = String(req.body?.currentPassword || '')
  const next = String(req.body?.newPassword || '')
  const row = findUserByEmail(req.user.email)
  if (!(await verifyPassword(current, row.password_hash))) {
    return res.status(403).json({ error: 'Your current password is not right.' })
  }
  if (next.length < MIN_PASSWORD) {
    return res.status(400).json({ error: `Please use a password of at least ${MIN_PASSWORD} characters.` })
  }

  await setPassword(req.user.id, next)
  // Every other session belonged to whoever knew the old password. Changing it
  // should end their access, not just add a new way in.
  destroyAllSessions(req.user.id, { except: req.sessionToken })
  res.json({ ok: true })
}))
