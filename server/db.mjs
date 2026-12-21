// SQLite storage. Uses Node's built-in `node:sqlite` (stable from Node 24), so
// there is no native module to compile and the runtime image needs no build
// toolchain. Everything lives in a single file inside BEETLEJUICE_DATA_DIR,
// which is a Docker volume in production.

import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import path from 'node:path'

export const DATA_DIR = process.env.BEETLEJUICE_DATA_DIR || path.join(process.cwd(), 'data')
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')

mkdirSync(DATA_DIR, { recursive: true })
mkdirSync(UPLOAD_DIR, { recursive: true })

export const db = new DatabaseSync(path.join(DATA_DIR, 'beetlejuice.db'))

// busy_timeout comes first: switching journal modes needs a lock on the file,
// and without a timeout that fails outright if anything still holds it — which
// happens routinely when `node --watch` starts the new process before the old
// one has exited, and on a container restart after an unclean shutdown.
db.exec('PRAGMA busy_timeout = 5000')
// WAL lets readers browse the board while a writer is recording a new report.
db.exec('PRAGMA journal_mode = WAL')
db.exec('PRAGMA foreign_keys = ON')

// --- Schema -----------------------------------------------------------------
// Migrations are ordered SQL strings; PRAGMA user_version records how many have
// been applied. Append new ones to the end, never edit an existing entry.
//
// reports.votes and the votes table are unused: voting was removed from the
// app. They stay because dropping them would need a migration that destroys
// data on existing instances, for no gain.
const MIGRATIONS = [
  `
  -- Administrators. There is usually exactly one, but the table allows more so
  -- a project can be handed over without sharing a password.
  CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL
  );

  CREATE TABLE sessions (
    token      TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX idx_sessions_user ON sessions(user_id);

  -- One row per thing people can report against: usually a GitHub repo, but
  -- nothing here requires that.
  CREATE TABLE projects (
    id           TEXT PRIMARY KEY,
    slug         TEXT NOT NULL UNIQUE,
    name         TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    repo_url     TEXT NOT NULL DEFAULT '',
    colour       TEXT NOT NULL DEFAULT '#6366f1',
    emoji        TEXT NOT NULL DEFAULT '',
    accepts_bugs INTEGER NOT NULL DEFAULT 1,
    accepts_ideas INTEGER NOT NULL DEFAULT 1,
    archived     INTEGER NOT NULL DEFAULT 0,
    position     INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );

  -- A bug report or a feature request. "ref" is the short number people quote
  -- back at you (#42); "id" is the opaque key used everywhere internally.
  CREATE TABLE reports (
    id             TEXT PRIMARY KEY,
    ref            INTEGER NOT NULL UNIQUE,
    project_id     TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    kind           TEXT NOT NULL,                       -- 'bug' | 'idea'
    title          TEXT NOT NULL,
    body           TEXT NOT NULL DEFAULT '',
    expected       TEXT NOT NULL DEFAULT '',            -- bugs: what should have happened
    status         TEXT NOT NULL DEFAULT 'new',
    pinned         INTEGER NOT NULL DEFAULT 0,
    hidden         INTEGER NOT NULL DEFAULT 0,          -- spam or private; off the public board
    votes          INTEGER NOT NULL DEFAULT 0,          -- denormalised count of the votes table
    reporter_name  TEXT NOT NULL DEFAULT '',
    reporter_email TEXT NOT NULL DEFAULT '',
    manage_token   TEXT NOT NULL,                       -- lets a submitter find their report again
    client_info    TEXT NOT NULL DEFAULT '{}',          -- browser and screen size, captured for them
    submitter_hash TEXT NOT NULL DEFAULT '',            -- salted; groups a spammer's reports together
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
  );
  CREATE INDEX idx_reports_project ON reports(project_id, status);
  CREATE INDEX idx_reports_created ON reports(created_at);

  -- One row per person per report. "voter" is a random id kept in the voter's
  -- browser, hashed with a server-side secret before storage, so the table
  -- cannot be used to track anyone across instances.
  CREATE TABLE votes (
    report_id  TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
    voter      TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (report_id, voter)
  );

  -- The log. Every status change and every reply lands here, so a report reads
  -- as a history rather than a single mutable row.
  CREATE TABLE events (
    id          TEXT PRIMARY KEY,
    report_id   TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
    type        TEXT NOT NULL,                      -- 'created' | 'status' | 'reply' | 'note'
    body        TEXT NOT NULL DEFAULT '',
    from_status TEXT NOT NULL DEFAULT '',
    to_status   TEXT NOT NULL DEFAULT '',
    visibility  TEXT NOT NULL DEFAULT 'public',     -- 'public' | 'private'
    author      TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL
  );
  CREATE INDEX idx_events_report ON events(report_id, created_at);

  -- Screenshots. A picture from a non-technical reporter is worth more than
  -- any amount of prose, so the submit form asks for one on every bug.
  CREATE TABLE attachments (
    id          TEXT PRIMARY KEY,
    report_id   TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
    filename    TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime        TEXT NOT NULL,
    size        INTEGER NOT NULL,
    created_at  TEXT NOT NULL
  );
  CREATE INDEX idx_attachments_report ON attachments(report_id);

  -- Instance settings, edited from the admin UI. Values are JSON.
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
]

function migrate() {
  const applied = db.prepare('PRAGMA user_version').get().user_version
  for (let i = applied; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN')
    try {
      db.exec(MIGRATIONS[i])
      db.exec(`PRAGMA user_version = ${i + 1}`)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw new Error(`Migration ${i + 1} failed: ${err.message}`, { cause: err })
    }
  }
}
migrate()

// --- Helpers ----------------------------------------------------------------

/** URL-safe random identifier. 16 bytes is well past collision concerns here. */
export function newId() {
  return randomBytes(16).toString('base64url')
}

export function now() {
  return new Date().toISOString()
}

/**
 * Runs `fn` inside a transaction, rolling back if it throws. node:sqlite has no
 * transaction wrapper of its own and several writes here span multiple tables.
 */
export function transaction(fn) {
  db.exec('BEGIN')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}
