#!/usr/bin/env node
// Regression guard for the development proxy.
//
// In production one process serves the UI and the API on a single origin, so
// the API's Origin-vs-Host check is trivially satisfied. In development Vite
// serves the UI on :5173 and forwards /api to the Node server on another port,
// and it is easy to break that check without noticing — setting `changeOrigin`
// on the proxy rewrites the forwarded Host while the browser's Origin stays
// :5173, and every write in development starts failing with "Cross-origin
// request refused" while production stays perfectly healthy.
//
// This starts both halves on their own ports and posts through the proxy
// exactly as a browser would, so that mismatch fails CI instead of the reader.
//
//   npm run check

import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const API_PORT = 8091
const WEB_PORT = 5191
const WEB_ORIGIN = `http://localhost:${WEB_PORT}`

const dataDir = await mkdtemp(path.join(tmpdir(), 'beetlejuice-check-'))
const children = []

function start(command, args, env) {
  const child = spawn(command, args, {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  return child
}

async function waitFor(url, label) {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`${label} did not start within 15s`)
}

async function cleanup() {
  for (const child of children) child.kill('SIGTERM')
  await rm(dataDir, { recursive: true, force: true })
}

let failures = 0
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : ` -> ${detail}`}`)
  if (!ok) failures++
}

try {
  start('node', ['server/index.mjs'], { PORT: String(API_PORT), BEETLEJUICE_DATA_DIR: dataDir })
  start('npx', ['vite', '--port', String(WEB_PORT), '--strictPort'], {
    BEETLEJUICE_API_TARGET: `http://localhost:${API_PORT}`,
  })

  await waitFor(`http://localhost:${API_PORT}/api/health`, 'API')
  await waitFor(`${WEB_ORIGIN}/api/health`, 'Vite proxy')

  // A read through the proxy. Never blocked, but proves the proxy is wired up
  // before the write below is allowed to mean anything.
  const read = await fetch(`${WEB_ORIGIN}/api/auth/state`)
  check('reads pass through the dev proxy', read.ok, `HTTP ${read.status}`)

  // The write that regressed. The Origin header is what a browser on :5173
  // sends; if the proxy rewrites Host, the API answers 403 here.
  const write = await fetch(`${WEB_ORIGIN}/api/auth/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: WEB_ORIGIN },
    body: JSON.stringify({ email: 'check@example.com', name: 'Check', password: 'a check passphrase' }),
  })
  const body = await write.json().catch(() => ({}))
  check('writes pass through the dev proxy', write.status === 201, `HTTP ${write.status} ${body.error || ''}`)

  // The guard still has to refuse a genuine cross-site write, or the fix above
  // would have been "turn the check off".
  const evil = await fetch(`${WEB_ORIGIN}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ email: 'check@example.com', password: 'a check passphrase' }),
  })
  check('a genuine cross-origin write is still refused', evil.status === 403, `HTTP ${evil.status}`)
} catch (err) {
  console.error(`FAIL  ${err.message}`)
  failures++
} finally {
  await cleanup()
}

console.log(failures === 0 ? '\nDev proxy is healthy.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
