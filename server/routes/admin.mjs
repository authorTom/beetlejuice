// The administrator's side: triage the log, reply to reporters, and manage
// projects. Every route here sits behind requireAdmin, applied once in
// index.mjs where the router is mounted.

import { Router } from 'express'
import { db, newId, now, transaction } from '../db.mjs'
import { asyncRoute } from '../async.mjs'
import * as settings from '../settings.mjs'
import { removeFiles } from '../uploads.mjs'
import {
  CLOSED_SQL,
  KINDS,
  STATUSES,
  addEvent,
  adminReport,
  attachmentsFor,
  cleanText,
  isStatus,
  projectCounts,
  publicEvent,
  publicProject,
  uniqueSlug,
} from '../model.mjs'

export const adminRouter = Router()

// --- Overview ---------------------------------------------------------------

adminRouter.get('/overview', (_req, res) => {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]))
  for (const row of db.prepare('SELECT status, COUNT(*) AS n FROM reports WHERE hidden = 0 GROUP BY status').all()) {
    byStatus[row.status] = row.n
  }

  const byKind = { bug: 0, idea: 0 }
  for (const row of db.prepare('SELECT kind, COUNT(*) AS n FROM reports WHERE hidden = 0 GROUP BY kind').all()) {
    byKind[row.kind] = row.n
  }

  const week = new Date(Date.now() - 7 * 86400_000).toISOString()
  res.json({
    byStatus,
    byKind,
    hidden: db.prepare('SELECT COUNT(*) AS n FROM reports WHERE hidden = 1').get().n,
    thisWeek: db.prepare('SELECT COUNT(*) AS n FROM reports WHERE created_at > ? AND hidden = 0').get(week).n,
    projects: db.prepare('SELECT COUNT(*) AS n FROM projects WHERE archived = 0').get().n,
  })
})

// --- Reports ----------------------------------------------------------------

adminRouter.get('/reports', (req, res) => {
  const { project, kind, status, q, sort = 'new' } = req.query

  const where = []
  const params = []

  // Hidden reports are out of the way unless asked for, but never invisible —
  // a false spam call has to be recoverable.
  if (req.query.hidden === 'only') where.push('r.hidden = 1')
  else if (req.query.hidden !== 'all') where.push('r.hidden = 0')

  if (project && project !== 'all') {
    where.push('p.slug = ?')
    params.push(project)
  }
  if (KINDS.includes(kind)) {
    where.push('r.kind = ?')
    params.push(kind)
  }
  if (status === 'open') where.push(`r.status NOT IN ${CLOSED_SQL}`)
  else if (status === 'closed') where.push(`r.status IN ${CLOSED_SQL}`)
  else if (isStatus(status)) {
    where.push('r.status = ?')
    params.push(status)
  }
  if (q) {
    const like = `%${String(q).slice(0, 100)}%`
    // A bare number is almost always someone pasting a reference from an email.
    if (/^#?\d+$/.test(String(q).trim())) {
      where.push('(r.ref = ? OR r.title LIKE ?)')
      params.push(Number(String(q).replace('#', '')), like)
    } else {
      where.push('(r.title LIKE ? OR r.body LIKE ? OR r.reporter_email LIKE ? OR r.reporter_name LIKE ?)')
      params.push(like, like, like, like)
    }
  }

  const order =
    sort === 'top'
      ? 'r.pinned DESC, r.votes DESC, r.created_at DESC'
      : sort === 'old'
        ? 'r.pinned DESC, r.created_at ASC'
        : 'r.pinned DESC, r.created_at DESC'

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const rows = db
    .prepare(
      `SELECT r.*, p.slug AS p_slug, p.name AS p_name, p.colour AS p_colour, p.emoji AS p_emoji
         FROM reports r JOIN projects p ON p.id = r.project_id
         ${clause}
        ORDER BY ${order}
        LIMIT 500`,
    )
    .all(...params)

  const attachments = attachmentsFor(rows.map((r) => r.id))
  res.json({
    reports: rows.map((r) =>
      adminReport(r, {
        project: { slug: r.p_slug, name: r.p_name, colour: r.p_colour, emoji: r.p_emoji },
        attachments: attachments.get(r.id) || [],
      }),
    ),
  })
})

adminRouter.get('/reports/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'No such report.' })

  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(row.project_id)
  const events = db.prepare('SELECT * FROM events WHERE report_id = ? ORDER BY created_at').all(row.id)

  res.json({
    report: adminReport(row, { project, attachments: attachmentsFor([row.id]).get(row.id) || [] }),
    events: events.map(publicEvent),
  })
})

/**
 * Status, pinning, hiding and re-filing, in any combination. A status change
 * also writes an event so the reporter can see it happen on the public page.
 */
adminRouter.patch('/reports/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'No such report.' })

  const patch = req.body || {}
  const author = req.user.name || req.user.email

  transaction(() => {
    if (typeof patch.status === 'string' && patch.status !== row.status) {
      if (!isStatus(patch.status)) throw Object.assign(new Error('Unknown status.'), { status: 400 })
      db.prepare('UPDATE reports SET status = ?, updated_at = ? WHERE id = ?').run(patch.status, now(), row.id)
      addEvent(row.id, {
        type: 'status',
        fromStatus: row.status,
        toStatus: patch.status,
        body: cleanText(patch.statusNote, 2000),
        author,
      })
    }
    if (typeof patch.pinned === 'boolean') {
      db.prepare('UPDATE reports SET pinned = ? WHERE id = ?').run(patch.pinned ? 1 : 0, row.id)
    }
    if (typeof patch.hidden === 'boolean') {
      db.prepare('UPDATE reports SET hidden = ? WHERE id = ?').run(patch.hidden ? 1 : 0, row.id)
    }
    if (typeof patch.title === 'string' && patch.title.trim()) {
      db.prepare('UPDATE reports SET title = ?, updated_at = ? WHERE id = ?').run(cleanText(patch.title, 160), now(), row.id)
    }
    if (typeof patch.projectId === 'string' && patch.projectId !== row.project_id) {
      const target = db.prepare('SELECT id FROM projects WHERE id = ?').get(patch.projectId)
      if (!target) throw Object.assign(new Error('No such project.'), { status: 400 })
      db.prepare('UPDATE reports SET project_id = ?, updated_at = ? WHERE id = ?').run(target.id, now(), row.id)
    }
    if (KINDS.includes(patch.kind) && patch.kind !== row.kind) {
      db.prepare('UPDATE reports SET kind = ?, updated_at = ? WHERE id = ?').run(patch.kind, now(), row.id)
    }
  })

  const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(row.id)
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(updated.project_id)
  res.json({ report: adminReport(updated, { project, attachments: attachmentsFor([row.id]).get(row.id) || [] }) })
})

/** A reply the reporter will see, or a private note only you will. */
adminRouter.post('/reports/:id/events', (req, res) => {
  const row = db.prepare('SELECT id FROM reports WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'No such report.' })

  const body = cleanText(req.body?.body, 5000)
  if (!body) return res.status(400).json({ error: 'Write something first.' })

  const visibility = req.body?.visibility === 'private' ? 'private' : 'public'
  const id = addEvent(row.id, {
    type: visibility === 'private' ? 'note' : 'reply',
    body,
    visibility,
    author: req.user.name || req.user.email,
  })
  db.prepare('UPDATE reports SET updated_at = ? WHERE id = ?').run(now(), row.id)

  res.status(201).json({ event: publicEvent(db.prepare('SELECT * FROM events WHERE id = ?').get(id)) })
})

adminRouter.delete('/reports/:id', asyncRoute(async (req, res) => {
  const row = db.prepare('SELECT id FROM reports WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'No such report.' })

  // Read the filenames before the cascade removes the rows that name them.
  const files = db.prepare('SELECT stored_name FROM attachments WHERE report_id = ?').all(row.id)
  db.prepare('DELETE FROM reports WHERE id = ?').run(row.id)
  await removeFiles(files.map((f) => f.stored_name))
  res.json({ ok: true })
}))

// --- Projects ---------------------------------------------------------------

adminRouter.get('/projects', (_req, res) => {
  const counts = projectCounts()
  const rows = db.prepare('SELECT * FROM projects ORDER BY position, name').all()
  res.json({ projects: rows.map((p) => publicProject(p, counts.get(p.id))) })
})

adminRouter.post('/projects', (req, res) => {
  const name = cleanText(req.body?.name, 80)
  if (!name) return res.status(400).json({ error: 'A project needs a name.' })

  const id = newId()
  const timestamp = now()
  const position = (db.prepare('SELECT COALESCE(MAX(position), 0) AS max FROM projects').get().max || 0) + 1

  db.prepare(
    `INSERT INTO projects (id, slug, name, description, repo_url, colour, emoji,
                           accepts_bugs, accepts_ideas, archived, position, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
  ).run(
    id,
    uniqueSlug(req.body?.slug || name),
    name,
    cleanText(req.body?.description, 300),
    cleanUrl(req.body?.repoUrl),
    cleanColour(req.body?.colour),
    cleanText(req.body?.emoji, 8),
    req.body?.acceptsBugs === false ? 0 : 1,
    req.body?.acceptsIdeas === false ? 0 : 1,
    position,
    timestamp,
    timestamp,
  )

  res.status(201).json({ project: publicProject(db.prepare('SELECT * FROM projects WHERE id = ?').get(id)) })
})

adminRouter.patch('/projects/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'No such project.' })

  const patch = req.body || {}
  const set = []
  const params = []
  const assign = (column, value) => {
    set.push(`${column} = ?`)
    params.push(value)
  }

  if (typeof patch.name === 'string' && patch.name.trim()) assign('name', cleanText(patch.name, 80))
  if (typeof patch.description === 'string') assign('description', cleanText(patch.description, 300))
  if (typeof patch.repoUrl === 'string') assign('repo_url', cleanUrl(patch.repoUrl))
  if (typeof patch.colour === 'string') assign('colour', cleanColour(patch.colour))
  if (typeof patch.emoji === 'string') assign('emoji', cleanText(patch.emoji, 8))
  if (typeof patch.acceptsBugs === 'boolean') assign('accepts_bugs', patch.acceptsBugs ? 1 : 0)
  if (typeof patch.acceptsIdeas === 'boolean') assign('accepts_ideas', patch.acceptsIdeas ? 1 : 0)
  if (typeof patch.archived === 'boolean') assign('archived', patch.archived ? 1 : 0)
  if (Number.isInteger(patch.position)) assign('position', patch.position)
  // Changing the slug breaks any link already shared, so it is only ever done
  // when explicitly asked for — never as a side effect of renaming.
  if (typeof patch.slug === 'string' && patch.slug.trim()) assign('slug', uniqueSlug(patch.slug, row.id))

  if (set.length === 0) return res.json({ project: publicProject(row) })

  assign('updated_at', now())
  params.push(row.id)
  db.prepare(`UPDATE projects SET ${set.join(', ')} WHERE id = ?`).run(...params)

  const counts = projectCounts()
  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(row.id)
  res.json({ project: publicProject(updated, counts.get(updated.id)) })
})

/**
 * Deleting a project takes its reports with it (the schema cascades), which is
 * rarely what someone means. The client offers archiving first and asks for the
 * report count to be confirmed before it calls this.
 */
adminRouter.delete('/projects/:id', asyncRoute(async (req, res) => {
  const row = db.prepare('SELECT id FROM projects WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'No such project.' })

  const files = db
    .prepare('SELECT a.stored_name FROM attachments a JOIN reports r ON r.id = a.report_id WHERE r.project_id = ?')
    .all(row.id)
  db.prepare('DELETE FROM projects WHERE id = ?').run(row.id)
  await removeFiles(files.map((f) => f.stored_name))
  res.json({ ok: true })
}))

// --- Settings ---------------------------------------------------------------

adminRouter.get('/settings', (_req, res) => res.json({ settings: settings.all() }))

adminRouter.patch('/settings', (req, res) => res.json({ settings: settings.update(req.body || {}) }))

// --- Export -----------------------------------------------------------------

/** The log, as a file. CSV opens in a spreadsheet; JSON is for moving it somewhere else. */
adminRouter.get('/export', (req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, p.name AS project_name, p.slug AS project_slug
         FROM reports r JOIN projects p ON p.id = r.project_id
        WHERE r.hidden = 0
        ORDER BY r.ref`,
    )
    .all()

  if (req.query.format === 'json') {
    res.setHeader('Content-Disposition', 'attachment; filename="beetlejuice-reports.json"')
    return res.json({ exportedAt: now(), reports: rows.map((r) => adminReport(r)) })
  }

  const columns = ['ref', 'project_name', 'kind', 'status', 'title', 'body', 'expected', 'votes', 'reporter_name', 'reporter_email', 'created_at', 'updated_at']
  const csv = [
    columns.join(','),
    ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(',')),
  ].join('\n')

  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="beetlejuice-reports.csv"')
  res.send(`﻿${csv}`) // BOM so Excel reads the UTF-8 correctly
})

/**
 * Quotes a value for CSV. The leading apostrophe on =, +, - and @ stops a
 * spreadsheet treating a report title as a formula to execute.
 */
function csvCell(value) {
  const text = String(value ?? '')
  const guarded = /^[=+\-@]/.test(text) ? `'${text}` : text
  return `"${guarded.replace(/"/g, '""')}"`
}

// --- Small validators -------------------------------------------------------

function cleanColour(value) {
  const colour = String(value || '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(colour) ? colour.toLowerCase() : '#6366f1'
}

/** Only http(s), so a stored link can never become a javascript: payload. */
function cleanUrl(value) {
  const url = cleanText(value, 300)
  if (!url) return ''
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : ''
  } catch {
    return ''
  }
}
