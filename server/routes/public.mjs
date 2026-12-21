// Everything an anonymous visitor can do: browse the board, submit a report,
// and vote. No sign-in anywhere in this file — that is the whole point.

import { Router } from 'express'
import { db, newId, now, transaction } from '../db.mjs'
import { asyncRoute } from '../async.mjs'
import * as settings from '../settings.mjs'
import { rateLimit, voterId, submitterHash, dailySubmissionCount } from '../ratelimit.mjs'
import { acceptScreenshots, uploadLimits, removeFiles } from '../uploads.mjs'
import {
  CLOSED_SQL,
  KINDS,
  addEvent,
  attachmentsFor,
  cleanEmail,
  cleanText,
  isStatus,
  nextRef,
  projectCounts,
  publicEvent,
  publicProject,
  publicReport,
  toggleVote,
  votedSet,
} from '../model.mjs'

export const publicRouter = Router()

const SUBMIT_LIMIT = Number(process.env.BEETLEJUICE_SUBMIT_LIMIT || 5) // per IP per minute
const DAILY_LIMIT = Number(process.env.BEETLEJUICE_DAILY_SUBMIT_LIMIT || 30) // per IP per day
const READ_LIMIT = Number(process.env.BEETLEJUICE_RATE_LIMIT || 240)

/** The board can be closed to browsing while submission stays open. */
function requireBoard(_req, res, next) {
  if (!settings.get('publicBoard')) {
    return res.status(403).json({ error: 'The reports list is not public on this instance.' })
  }
  next()
}

function activeProjects() {
  return db.prepare('SELECT * FROM projects WHERE archived = 0 ORDER BY position, name').all()
}

// --- Bootstrap --------------------------------------------------------------

// One request on first load gets the client everything it needs to render:
// instance settings and the list of projects. Saves a waterfall of round trips
// on what is often a phone on a slow connection.
publicRouter.get('/bootstrap', rateLimit('read', READ_LIMIT), (_req, res) => {
  const counts = projectCounts()
  res.json({
    settings: settings.all(),
    projects: activeProjects().map((p) => publicProject(p, counts.get(p.id))),
    limits: uploadLimits,
  })
})

// --- Browsing ---------------------------------------------------------------

publicRouter.get('/projects/:slug', rateLimit('read', READ_LIMIT), requireBoard, (req, res) => {
  const project = db.prepare('SELECT * FROM projects WHERE slug = ?').get(req.params.slug)
  if (!project || project.archived) return res.status(404).json({ error: 'No such project.' })

  const { kind, status, q, sort = 'top' } = req.query

  const where = ['r.project_id = ?', 'r.hidden = 0']
  const params = [project.id]

  if (KINDS.includes(kind)) {
    where.push('r.kind = ?')
    params.push(kind)
  }
  if (status === 'open') {
    where.push(`r.status NOT IN ${CLOSED_SQL}`)
  } else if (status === 'closed') {
    where.push(`r.status IN ${CLOSED_SQL}`)
  } else if (isStatus(status)) {
    where.push('r.status = ?')
    params.push(status)
  }
  if (q) {
    where.push('(r.title LIKE ? OR r.body LIKE ?)')
    const like = `%${String(q).slice(0, 100)}%`
    params.push(like, like)
  }

  // Pinned first in every ordering: it is how an administrator says "read this
  // before you write another one".
  const order =
    sort === 'new'
      ? 'r.pinned DESC, r.created_at DESC'
      : sort === 'old'
        ? 'r.pinned DESC, r.created_at ASC'
        : 'r.pinned DESC, r.votes DESC, r.created_at DESC'

  const rows = db
    .prepare(`SELECT r.* FROM reports r WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 300`)
    .all(...params)

  const voter = settings.get('voting') ? voterId(req, res) : null
  const voted = votedSet(rows.map((r) => r.id), voter)
  const showNames = settings.get('showReporterNames')

  res.json({
    project: publicProject(project, projectCounts().get(project.id)),
    reports: rows.map((r) => publicReport(r, { voted: voted.has(r.id), showNames })),
  })
})

// Not behind requireBoard: the author can always open their own report with the
// token from the confirmation screen, even when the board is closed to everyone
// else. Without it a private instance would give them no way to see a reply.
publicRouter.get('/reports/:ref', rateLimit('read', READ_LIMIT), (req, res) => {
  const ref = Number(req.params.ref)
  if (!Number.isInteger(ref)) return res.status(404).json({ error: 'No such report.' })

  const report = db.prepare('SELECT * FROM reports WHERE ref = ?').get(ref)
  if (!report) return res.status(404).json({ error: 'No such report.' })

  // A hidden report is still reachable by its author, who has the token from
  // the confirmation screen — otherwise someone whose report was hidden as spam
  // would see their own link 404 with no explanation.
  const isAuthor = typeof req.query.t === 'string' && req.query.t === report.manage_token
  if (!isAuthor && !settings.get('publicBoard')) {
    return res.status(403).json({ error: 'The reports list is not public on this instance.' })
  }
  if (report.hidden && !isAuthor) return res.status(404).json({ error: 'No such report.' })

  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(report.project_id)
  const voter = settings.get('voting') ? voterId(req, res) : null
  const voted = votedSet([report.id], voter)
  const attachments = attachmentsFor([report.id]).get(report.id) || []

  const events = db
    .prepare("SELECT * FROM events WHERE report_id = ? AND visibility = 'public' ORDER BY created_at")
    .all(report.id)

  res.json({
    report: publicReport(report, {
      project,
      voted: voted.has(report.id),
      showNames: settings.get('showReporterNames'),
      attachments,
    }),
    events: events.map(publicEvent),
  })
})

/**
 * Duplicate suggestions shown while someone types a title. Cheap LIKE matching
 * on the two or three longest words is enough: the goal is to catch "app wont
 * open" against "App won't open", not to build a search engine.
 */
publicRouter.get('/similar', rateLimit('read', READ_LIMIT), requireBoard, (req, res) => {
  const project = db.prepare('SELECT id FROM projects WHERE slug = ?').get(req.query.project)
  const text = String(req.query.q || '').trim()
  if (!project || text.length < 4) return res.json({ reports: [] })

  const words = text
    .toLowerCase()
    .split(/[^a-z0-9']+/i)
    .filter((w) => w.length > 3)
    .sort((a, b) => b.length - a.length)
    .slice(0, 3)
  if (words.length === 0) return res.json({ reports: [] })

  const rows = db
    .prepare(
      `SELECT * FROM reports
        WHERE project_id = ? AND hidden = 0
          AND (${words.map(() => 'LOWER(title) LIKE ?').join(' OR ')})
        ORDER BY votes DESC, created_at DESC
        LIMIT 4`,
    )
    .all(project.id, ...words.map((w) => `%${w}%`))

  const voter = settings.get('voting') ? voterId(req, res) : null
  const voted = votedSet(rows.map((r) => r.id), voter)
  res.json({ reports: rows.map((r) => publicReport(r, { voted: voted.has(r.id), showNames: false })) })
})

// --- Voting -----------------------------------------------------------------

publicRouter.post('/reports/:id/vote', rateLimit('vote', 60), (req, res) => {
  if (!settings.get('voting')) return res.status(403).json({ error: 'Voting is turned off.' })
  const report = db.prepare('SELECT id FROM reports WHERE id = ? AND hidden = 0').get(req.params.id)
  if (!report) return res.status(404).json({ error: 'No such report.' })
  res.json(toggleVote(report.id, voterId(req, res)))
})

// --- Submitting -------------------------------------------------------------

publicRouter.post('/reports', rateLimit('submit', SUBMIT_LIMIT), acceptScreenshots, asyncRoute(async (req, res) => {
  const files = req.files || []
  // Any early return has to take the already-written uploads with it.
  const fail = async (status, error) => {
    await removeFiles(files.map((f) => f.filename))
    return res.status(status).json({ error })
  }

  const body = req.body || {}

  // Honeypot: a field hidden from people but not from the average bot. A filled
  // one is answered with success so the bot has nothing to learn from retrying.
  if (cleanText(body.website, 100)) {
    await removeFiles(files.map((f) => f.filename))
    return res.json({ ok: true, ref: 0, token: '' })
  }

  const project = db.prepare('SELECT * FROM projects WHERE slug = ? AND archived = 0').get(body.project)
  if (!project) return fail(400, 'Please choose a project.')

  const kind = KINDS.includes(body.kind) ? body.kind : null
  if (!kind) return fail(400, 'Please say whether this is a problem or an idea.')
  if (kind === 'bug' && !project.accepts_bugs) return fail(400, 'This project is not accepting bug reports.')
  if (kind === 'idea' && !project.accepts_ideas) return fail(400, 'This project is not accepting ideas.')

  const title = cleanText(body.title, 160)
  if (title.length < 3) return fail(400, 'Please give this a short title.')

  const description = cleanText(body.body, 8000)
  if (description.length < 3) return fail(400, 'Please describe what happened.')

  const email = cleanEmail(body.email)
  if (settings.get('requireEmail') && !email) return fail(400, 'Please give an email address we can reply to.')

  const hash = submitterHash(req)
  if (dailySubmissionCount(hash) >= DAILY_LIMIT) {
    return fail(429, 'You have sent us a lot today — thank you. Please come back tomorrow.')
  }

  // Captured by the browser, not typed: the reporter should never have to know
  // what a user-agent string is, but you want one on a bug report.
  let clientInfo = {}
  try {
    const parsed = JSON.parse(body.clientInfo || '{}')
    clientInfo = {
      userAgent: String(parsed.userAgent || '').slice(0, 300),
      screen: String(parsed.screen || '').slice(0, 40),
      language: String(parsed.language || '').slice(0, 40),
      url: String(parsed.url || '').slice(0, 300),
      timezone: String(parsed.timezone || '').slice(0, 60),
    }
  } catch {
    /* a missing or malformed blob is not worth rejecting a report over */
  }

  const id = newId()
  const token = newId()
  const timestamp = now()

  try {
    const ref = transaction(() => {
      const allocated = nextRef()
      db.prepare(
        `INSERT INTO reports (id, ref, project_id, kind, title, body, expected, status, votes,
                              reporter_name, reporter_email, manage_token, client_info, submitter_hash,
                              created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'new', 0, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        allocated,
        project.id,
        kind,
        title,
        description,
        cleanText(body.expected, 2000),
        cleanText(body.name, 80),
        email,
        token,
        JSON.stringify(clientInfo),
        hash,
        timestamp,
        timestamp,
      )

      for (const file of files) {
        db.prepare(
          `INSERT INTO attachments (id, report_id, filename, stored_name, mime, size, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(newId(), id, cleanText(file.originalname, 200) || 'screenshot', file.filename, file.mimetype, file.size, timestamp)
      }

      addEvent(id, { type: 'created', author: cleanText(body.name, 80) })
      return allocated
    })

    res.status(201).json({ ok: true, ref, token })
  } catch (err) {
    await removeFiles(files.map((f) => f.filename))
    throw err
  }
}))
