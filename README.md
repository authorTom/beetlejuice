# Beetlejuice

A self-hosted **bug reporting and feature request board** for your projects —
built for the people using your software, not the people writing it.

They open a link, pick a project, and answer two plain-English questions. No
account, no sign-up, no jargon: the form says *"Something is not working"* and
*"I have an idea"*, asks *"What happened?"*, and takes a screenshot by drag,
paste or file picker. Everything else — browser, operating system, screen size,
which page they were on — is collected quietly in the background, so nobody is
ever asked what a user-agent string is.

You get one log of everything, across every project, with statuses you can move
things through and replies that land back on the reporter's page.

Everything lives in a single SQLite file inside a Docker volume you control. No
third-party account, no per-seat pricing, no data leaving your server.

![The board for one project: two big buttons to report something, then the existing reports with vote counts](docs/screenshots/board.png)

| Pick a project | The form |
| --- | --- |
| ![The landing page listing three projects as cards](docs/screenshots/home.png) | ![The report form asking what is wrong, what happened, and for a screenshot](docs/screenshots/form.png) |
| **Your log of everything** | **Triage one report** |
| ![The admin log with counters across the top and a row per report](docs/screenshots/admin-log.png) | ![One report with status, project and type controls, a reply box and the reporter's browser details](docs/screenshots/admin-triage.png) |

## What it does

**For the person reporting**

- **Two buttons, not a form.** "Something is not working" and "I have an idea"
  — the words people actually use.
- **No account, ever.** Name and email are optional; a report can be completely
  anonymous.
- **Screenshots by paste.** `Ctrl+V` / `⌘V` drops a screenshot straight in — the
  Snipping Tool capture never has to be saved to disk first.
- **Duplicate catching.** As they type a title, anything similar already on the
  board appears underneath with a vote button: *"Is it one of these?"*
- **Voting.** A "me too" on an existing report tells you far more than a second
  copy of it.
- **A reference number** on the thank-you screen, and a page they can come back
  to that shows the status and any reply you have written.

**For you**

- **One log across every project**, filterable by project, status, type, and a
  search that understands `#42` as a reference number.
- **Five statuses** — New, Planned, In progress, Done, Not planned — each shown
  to reporters with a plain-English explanation of what it means.
- **Public replies and private notes** on the same report. The public reply
  appears on the reporter's page; the private note never leaves the admin view.
- **Pin** a report to the top of a board, **hide** one from it, or **move** it to
  a different project.
- **Projects you control** — add, rename, recolour, archive or delete, each with
  its own board, and each able to accept problems, ideas, or both.
- **Browser details on every report**, so a vague description still comes with
  the browser, OS, screen size and page it came from.
- **CSV and JSON export** of the whole log.
- **Spam resistance** — a honeypot field, per-minute and per-day rate limits, and
  an origin check on every write.
- **Light and dark**, following the system theme or pinned, everywhere.
- **Built for phones first** — most bug reports are written on one.

![The same board in dark mode](docs/screenshots/board-dark.png)

## Run it

### With Docker (recommended)

```bash
curl -O https://raw.githubusercontent.com/authorTom/beetlejuice/main/compose.yaml
docker compose up -d
```

Then open **<http://localhost:8080/admin>** and create the administrator
account. Do this before you share the address with anyone: on an empty instance
the first person to register becomes the administrator.

Add a project from the **Projects** tab, and the board is live at
`http://localhost:8080/`.

To change the port, the upload limit or the rate limits, copy
[`.env.example`](.env.example) to `.env` next to `compose.yaml` and edit it.

Updating:

```bash
docker compose pull && docker compose up -d
```

### From source

Needs Node 24 or newer (the server uses the built-in `node:sqlite`).

```bash
npm install
npm run dev      # API on :8080, Vite on :5173 — open http://localhost:5173
```

For a production build served by the Node process alone:

```bash
npm run build && npm start   # http://localhost:8080
```

## How it is put together

```
server/           Express API, ES modules, no build step
  db.mjs          SQLite schema and ordered migrations (PRAGMA user_version)
  auth.mjs        scrypt password hashing, opaque session tokens in a cookie
  model.mjs       Row-to-JSON shapes; the public/admin split lives here
  ratelimit.mjs   Fixed-window limits, and salted hashing of voter and IP ids
  routes/         public.mjs (anonymous), auth.mjs, admin.mjs (behind a session)
src/              React 18 + TypeScript, plain CSS, no UI framework
  lib/labels.ts   Every word shown to a reporter, in one file
dist/             Built bundle, served by the same Node process in production
```

One process serves the API and the built bundle. Data — the database and
uploaded screenshots — lives entirely under `/data`.

**A note on the wording.** The interface deliberately avoids "bug", "feature
request", "issue" and "reporter" in the places a non-technical person reads.
That vocabulary is a real barrier: someone who is not sure whether what they
found counts as a "bug" often reports nothing at all. All of it is in
[`src/lib/labels.ts`](src/lib/labels.ts) if you want to change the tone.

## Security

- Passwords are hashed with **scrypt** (memory-hard, no native dependency).
- Sessions are **opaque random tokens** stored server-side in an httpOnly,
  SameSite=Lax cookie — signing out genuinely revokes access.
- Every state-changing request carries an **origin check** on top of the cookie.
- Uploads accept **images only**, are stored under random filenames, and are
  served with `Content-Security-Policy: default-src 'none'; sandbox`.
- Voter and submitter identifiers are **salted and hashed** with a per-instance
  secret, so the database holds no raw IP addresses.
- The container runs as the **non-root `node` user**.
- Reporter email addresses are **never** included in any public API response.

Locked out of the administrator account? On the host holding the data:

```bash
docker compose exec beetlejuice node server/set-password.mjs you@example.com 'a new passphrase'
```

## Configuration

Everything below is optional; the defaults are sensible for a small instance.
See [`.env.example`](.env.example) for the annotated version.

| Variable | Default | What it does |
| --- | --- | --- |
| `BEETLEJUICE_PORT` | `8080` | Host port (compose only; the container is always 8080) |
| `BEETLEJUICE_DATA_DIR` | `/data` | Where the database and uploads are written |
| `BEETLEJUICE_MAX_UPLOAD_MB` | `10` | Largest screenshot, in MB (3 per report) |
| `BEETLEJUICE_SUBMIT_LIMIT` | `5` | Reports per IP per minute |
| `BEETLEJUICE_DAILY_SUBMIT_LIMIT` | `30` | Reports per IP per day |
| `BEETLEJUICE_RATE_LIMIT` | `240` | Read requests per IP per minute |
| `BEETLEJUICE_SESSION_TTL_DAYS` | `30` | How long a sign-in lasts |
| `BEETLEJUICE_SECURE_COOKIES` | `false` | Force the Secure cookie flag behind a TLS proxy |
| `BEETLEJUICE_TRUST_PROXY` | `true` | Trust `X-Forwarded-*` for client IP and scheme |
| `BEETLEJUICE_ALLOWED_ORIGINS` | — | Extra origins allowed to write, for a proxy that rewrites `Host` |

> **Seeing "Cross-origin request refused" behind a reverse proxy?** Every write
> must arrive with an `Origin` matching the `Host`. A proxy configured without
> `proxy_set_header Host $host` breaks that match. Either fix the proxy, or name
> the real origin in `BEETLEJUICE_ALLOWED_ORIGINS`.

The rest — site title, tagline, thank-you message, whether the board is public,
whether voting is on, whether names are shown, whether an email is required —
is edited in the **Settings** tab, not in environment variables.

![The settings screen](docs/screenshots/admin-settings.png)

## Licence

MIT — see [LICENSE](LICENSE).
