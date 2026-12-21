// Shared shapes and rules for projects and reports: what a status may be, what
// the public is allowed to see, and how a row becomes JSON.

import { db, newId, now, transaction } from './db.mjs'
import * as settings from './settings.mjs'

export const KINDS = ['bug', 'idea']

// The status a report moves through. Order matters — it is the order shown in
// the admin filter bar and drives the board's default grouping.
export const STATUSES = ['new', 'planned', 'in_progress', 'done', 'declined']

/** Statuses that mean "nothing more will happen here". Used to fold them away by default. */
export const CLOSED_STATUSES = new Set(['done', 'declined'])

/** The same set as an SQL list, for `status IN ...` and `status NOT IN ...`. */
export const CLOSED_SQL = `(${[...CLOSED_STATUSES].map((s) => `'${s}'`).join(', ')})`

export function isStatus(value) {
  return STATUSES.includes(value)
}

// --- Projects ---------------------------------------------------------------

/**
 * A URL-safe slug. Falls back to a random suffix when the name is entirely
 * non-Latin, so a project called "日本語" still gets a working address.
 */
export function slugify(name) {
  const base = String(name)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // strip the accents NFKD just split off
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return base || `project-${newId().slice(0, 6).toLowerCase()}`
}

/** Appends -2, -3 … until the slug is free. `exceptId` lets a project keep its own slug on edit. */
export function uniqueSlug(name, exceptId = null) {
  const base = slugify(name)
  let candidate = base
  for (let n = 2; ; n++) {
    const clash = db.prepare('SELECT id FROM projects WHERE slug = ?').get(candidate)
    if (!clash || clash.id === exceptId) return candidate
    candidate = `${base}-${n}`
  }
}

export function publicProject(row, counts = {}) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    repoUrl: row.repo_url,
    colour: row.colour,
    emoji: row.emoji,
    acceptsBugs: !!row.accepts_bugs,
    acceptsIdeas: !!row.accepts_ideas,
    archived: !!row.archived,
    openCount: counts.open ?? 0,
    totalCount: counts.total ?? 0,
  }
}

/** Open and total report counts per project, in one query rather than one per row. */
export function projectCounts() {
  const rows = db
    .prepare(
      `SELECT project_id,
              COUNT(*) AS total,
              SUM(CASE WHEN status NOT IN ${CLOSED_SQL} THEN 1 ELSE 0 END) AS open
         FROM reports
        WHERE hidden = 0
        GROUP BY project_id`,
    )
    .all()
  return new Map(rows.map((r) => [r.project_id, { total: r.total, open: r.open }]))
}

// --- Reports ----------------------------------------------------------------

/**
 * The next human-facing reference number. The highest number ever handed out
 * is remembered separately from the reports table, so deleting the newest
 * report cannot give its number to someone else: the old author's link would
 * otherwise open a stranger's report. Call it inside the transaction that
 * inserts the report.
 */
export function nextRef() {
  const highest = db.prepare('SELECT COALESCE(MAX(ref), 0) AS max FROM reports').get().max || 0
  const ref = Math.max(highest, Number(settings.get('lastRef')) || 0) + 1
  settings.set('lastRef', ref)
  return ref
}

/**
 * What anyone browsing the board is allowed to see. Notably absent: the
 * reporter's email address, their submitter hash, and any private note.
 */
export function publicReport(row, { project, voted = false, showNames = true, attachments = [] } = {}) {
  return {
    id: row.id,
    ref: row.ref,
    kind: row.kind,
    title: row.title,
    body: row.body,
    expected: row.expected,
    status: row.status,
    pinned: !!row.pinned,
    votes: row.votes,
    voted,
    reporterName: showNames ? row.reporter_name : '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    project: project ? { slug: project.slug, name: project.name, colour: project.colour, emoji: project.emoji } : undefined,
    attachments: attachments.map(publicAttachment),
  }
}

/** Everything, for the admin views. */
export function adminReport(row, extra = {}) {
  return {
    ...publicReport(row, { ...extra, showNames: true }),
    hidden: !!row.hidden,
    reporterEmail: row.reporter_email,
    submitterHash: row.submitter_hash,
    clientInfo: safeJson(row.client_info),
    projectId: row.project_id,
  }
}

export function publicAttachment(row) {
  return { id: row.id, filename: row.filename, mime: row.mime, size: row.size, url: `/uploads/${row.stored_name}` }
}

export function publicEvent(row) {
  return {
    id: row.id,
    type: row.type,
    body: row.body,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    visibility: row.visibility,
    author: row.author,
    createdAt: row.created_at,
  }
}

function safeJson(value) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}

/** Appends a row to a report's history. Every status change and reply goes through here. */
export function addEvent(reportId, { type, body = '', fromStatus = '', toStatus = '', visibility = 'public', author = '' }) {
  const id = newId()
  db.prepare(
    `INSERT INTO events (id, report_id, type, body, from_status, to_status, visibility, author, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, reportId, type, body, fromStatus, toStatus, visibility, author, now())
  return id
}

export function attachmentsFor(reportIds) {
  if (reportIds.length === 0) return new Map()
  const placeholders = reportIds.map(() => '?').join(',')
  const rows = db.prepare(`SELECT * FROM attachments WHERE report_id IN (${placeholders})`).all(...reportIds)
  const map = new Map()
  for (const row of rows) {
    if (!map.has(row.report_id)) map.set(row.report_id, [])
    map.get(row.report_id).push(row)
  }
  return map
}

/** Which of these reports the given voter has already voted for. */
export function votedSet(reportIds, voter) {
  if (!voter || reportIds.length === 0) return new Set()
  const placeholders = reportIds.map(() => '?').join(',')
  const rows = db
    .prepare(`SELECT report_id FROM votes WHERE voter = ? AND report_id IN (${placeholders})`)
    .all(voter, ...reportIds)
  return new Set(rows.map((r) => r.report_id))
}

/**
 * Adds or removes a vote and keeps reports.votes in step. Both statements run
 * in one transaction so the cached count can never drift from the votes table.
 */
export function toggleVote(reportId, voter) {
  return transaction(() => {
    const existing = db.prepare('SELECT 1 FROM votes WHERE report_id = ? AND voter = ?').get(reportId, voter)
    if (existing) {
      db.prepare('DELETE FROM votes WHERE report_id = ? AND voter = ?').run(reportId, voter)
      db.prepare('UPDATE reports SET votes = MAX(votes - 1, 0) WHERE id = ?').run(reportId)
    } else {
      db.prepare('INSERT INTO votes (report_id, voter, created_at) VALUES (?, ?, ?)').run(reportId, voter, now())
      db.prepare('UPDATE reports SET votes = votes + 1 WHERE id = ?').run(reportId)
    }
    const votes = db.prepare('SELECT votes FROM reports WHERE id = ?').get(reportId)?.votes ?? 0
    return { voted: !existing, votes }
  })
}

// --- Input validation -------------------------------------------------------

export function cleanText(value, max) {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max)
}

/** Deliberately permissive: rejecting a typo'd address helps nobody when the field is optional. */
export function cleanEmail(value) {
  const email = cleanText(value, 200).toLowerCase()
  if (!email) return ''
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : ''
}
