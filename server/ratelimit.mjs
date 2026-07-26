// In-memory fixed-window rate limiting, plus the identity helpers used to tell
// one anonymous visitor from another.
//
// Anything public and writable needs a limit or the board fills with rubbish.
// The window is in memory rather than the database: a container restart
// forgiving everyone is a fair trade for not writing a row per request.

import { createHash, randomBytes } from 'node:crypto'
import { db } from './db.mjs'
import * as settings from './settings.mjs'

const WINDOW_MS = 60_000
const buckets = new Map()

// A single interval sweep keeps the map from growing without bound on an
// instance that sees a lot of distinct addresses.
setInterval(() => {
  const cutoff = Date.now() - WINDOW_MS
  for (const [key, bucket] of buckets) if (bucket.start < cutoff) buckets.delete(key)
}, WINDOW_MS).unref()

/**
 * Express middleware factory. `name` separates the buckets so that submitting a
 * report and casting a vote do not share an allowance.
 */
export function rateLimit(name, limit) {
  return (req, res, next) => {
    const key = `${name}:${req.ip}`
    const bucket = buckets.get(key)
    const nowMs = Date.now()

    if (!bucket || nowMs - bucket.start >= WINDOW_MS) {
      buckets.set(key, { start: nowMs, count: 1 })
      return next()
    }
    if (bucket.count >= limit) {
      const retryAfter = Math.ceil((bucket.start + WINDOW_MS - nowMs) / 1000)
      res.setHeader('Retry-After', String(retryAfter))
      return res.status(429).json({ error: 'That is a lot of requests in a short time. Please wait a moment.' })
    }
    bucket.count++
    next()
  }
}

// --- Anonymous identity -----------------------------------------------------

/**
 * The salt for every hash below. Generated once on first use and kept in the
 * settings table: without it, a stored hash of an IP address would be trivially
 * reversible by anyone who could read the database, since the input space of
 * IPv4 is small enough to enumerate.
 */
function secret() {
  let value = settings.instanceSecret()
  if (!value) {
    value = randomBytes(32).toString('hex')
    settings.set('instanceSecret', value)
  }
  return value
}

export function hashed(value) {
  return createHash('sha256').update(`${secret()}:${value}`).digest('hex').slice(0, 32)
}

const VOTER_COOKIE = 'bj_voter'

/**
 * A stable per-browser id for vote deduplication, minted on first sight. This
 * is deliberately weak — clearing cookies earns another vote — because the
 * alternative (accounts) costs more in abandoned reports than duplicate votes
 * cost in accuracy. Votes are a signal, not an election.
 */
export function voterId(req, res) {
  let id = req.cookies?.[VOTER_COOKIE]
  if (!id || !/^[A-Za-z0-9_-]{10,64}$/.test(id)) {
    id = randomBytes(16).toString('base64url')
    res.cookie(VOTER_COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: process.env.BEETLEJUICE_SECURE_COOKIES === 'true' || req.secure,
      expires: new Date(Date.now() + 365 * 86400_000),
    })
    req.cookies[VOTER_COOKIE] = id
  }
  return hashed(`voter:${id}`)
}

/** Groups a single submitter's reports together for spam triage, without storing their IP. */
export function submitterHash(req) {
  return hashed(`ip:${req.ip}`)
}

/**
 * A second, coarser check on submissions: even within the per-minute limit, one
 * address opening fifty reports a day is not a person reporting bugs.
 */
export function dailySubmissionCount(hash) {
  const since = new Date(Date.now() - 86400_000).toISOString()
  return db.prepare('SELECT COUNT(*) AS n FROM reports WHERE submitter_hash = ? AND created_at > ?').get(hash, since).n
}
