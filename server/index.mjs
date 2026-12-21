// Beetlejuice server.
//
// One Node process serves the API and, in production, the built React bundle
// from ./dist. In development Vite serves the bundle on :5173 and proxies /api
// here, so this file behaves identically in both modes apart from the static
// handler finding nothing to serve.

import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { attachUser, purgeExpiredSessions, requireAdmin, countUsers } from './auth.mjs'
import { authRouter } from './routes/auth.mjs'
import { publicRouter } from './routes/public.mjs'
import { adminRouter } from './routes/admin.mjs'
import { DATA_DIR, UPLOAD_DIR, db } from './db.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST_DIR = path.join(__dirname, '..', 'dist')
const PORT = Number(process.env.PORT || 8080)
const HOST = process.env.HOST || '0.0.0.0'

const app = express()

// Behind a reverse proxy, trust X-Forwarded-* so req.ip (rate limiting) and
// req.secure (cookie Secure flag) reflect the real client connection.
if (process.env.BEETLEJUICE_TRUST_PROXY !== 'false') app.set('trust proxy', 1)
app.disable('x-powered-by')

app.use(express.json({ limit: '1mb' }))

// Minimal cookie parsing — the app sets exactly two cookies, so a dependency
// for this would be more code than the parser.
app.use((req, _res, next) => {
  const header = req.headers.cookie
  req.cookies = {}
  if (header) {
    for (const part of header.split(';')) {
      const eq = part.indexOf('=')
      if (eq < 0) continue
      const key = part.slice(0, eq).trim()
      if (!key) continue
      // The browser sends every cookie for the host, including ones set by
      // other apps on it. One that is not valid percent-encoding would make
      // decodeURIComponent throw and fail every request, so keep it raw.
      const raw = part.slice(eq + 1).trim()
      try {
        req.cookies[key] = decodeURIComponent(raw)
      } catch {
        req.cookies[key] = raw
      }
    }
  }
  next()
})

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  next()
})

app.use(attachUser)

// Origins that may write even though they do not match the Host header. Needed
// when something in front rewrites Host — a reverse proxy configured without
// `proxy_set_header Host $host`, for instance. Comma-separated, full origins:
//   BEETLEJUICE_ALLOWED_ORIGINS=https://feedback.example.com,http://192.168.1.10:8080
const ALLOWED_ORIGINS = new Set(
  (process.env.BEETLEJUICE_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim().replace(/\/$/, ''))
    .filter(Boolean),
)

// A same-origin JSON API guarded by a SameSite=Lax cookie is already closed to
// cross-site form posts, but not to a `fetch` from a page that has somehow been
// allowed to run here. Requiring the browser-set Origin to match is a cheap
// second lock on every state-changing request.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const origin = req.get('origin')
  if (!origin) return next() // non-browser clients (curl, scripts) send none
  let host
  try {
    host = new URL(origin).host
  } catch {
    return res.status(403).json({ error: 'Bad origin.' })
  }
  if (host === req.get('host') || ALLOWED_ORIGINS.has(origin.replace(/\/$/, ''))) return next()
  return res.status(403).json({ error: 'Cross-origin request refused.' })
})

// Public and unauthenticated, so it says only that the server is up. The data
// directory is printed in the startup log instead.
app.get('/api/health', (_req, res) => res.json({ ok: true }))
app.use('/api/auth', authRouter)
app.use('/api/public', publicRouter)
app.use('/api/admin', requireAdmin, adminRouter)

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }))

// --- Uploaded screenshots ---------------------------------------------------

// Served by the app rather than a separate file server so that the data volume
// stays the only thing to back up. Only the extensions the uploader accepts are
// stored, but the headers assume otherwise: a restrictive CSP and no sniffing
// mean even a mislabelled file cannot execute in the page's origin.
app.use(
  '/uploads',
  express.static(UPLOAD_DIR, {
    index: false,
    dotfiles: 'deny',
    maxAge: '30d',
    immutable: true,
    setHeaders(res) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
      res.setHeader('X-Content-Type-Options', 'nosniff')
    },
  }),
)

// --- Static bundle ----------------------------------------------------------

if (existsSync(DIST_DIR)) {
  app.use(
    express.static(DIST_DIR, {
      index: false,
      setHeaders(res, filePath) {
        // Vite fingerprints everything under /assets, so those can be cached
        // forever; index.html must never be, or upgrades never reach anyone.
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        } else {
          res.setHeader('Cache-Control', 'no-cache')
        }
      },
    }),
  )

  // SPA fallback: every non-API route renders the app and the client router
  // decides what to show.
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(path.join(DIST_DIR, 'index.html'))
  })
} else {
  app.get('*', (_req, res) =>
    res
      .status(404)
      .type('text/plain')
      .send('No production build found. Run "npm run dev" for the dev server, or "npm run build".'),
  )
}

// eslint-disable-next-line no-unused-vars -- Express identifies error handlers by arity.
app.use((err, _req, res, _next) => {
  // Routes throw `Object.assign(new Error(msg), { status: 400 })` for input the
  // reporter can fix; anything without a status is a genuine fault and its
  // detail stays in the log rather than going out in the response.
  if (err?.status && err.status < 500) return res.status(err.status).json({ error: err.message })
  console.error('[beetlejuice]', err)
  res.status(500).json({ error: 'Something went wrong.' })
})

function housekeeping() {
  purgeExpiredSessions()
}
housekeeping()
setInterval(housekeeping, 6 * 3600_000).unref()

const server = app.listen(PORT, HOST, () => {
  console.log(`Beetlejuice listening on http://localhost:${PORT}  (data: ${DATA_DIR})`)

  // Worth saying out loud at boot: an operator who sees the first-run notice
  // knows to go and claim the administrator account before anyone else does.
  if (countUsers() === 0) {
    console.log('  First run: no administrator yet. Open /admin and create the account before exposing this port.')
  } else {
    const projects = db.prepare('SELECT COUNT(*) AS n FROM projects WHERE archived = 0').get().n
    const reports = db.prepare('SELECT COUNT(*) AS n FROM reports WHERE hidden = 0').get().n
    console.log(`  ${projects} project(s), ${reports} report(s).`)
    if (projects === 0) console.log('  No projects yet — add one at /admin/projects so people have something to report against.')
  }
})

// Compose sends SIGTERM on `down` and on an image upgrade. Closing the server
// lets in-flight requests finish instead of having their connection cut.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => {
      db.close()
      process.exit(0)
    })
  })
}
