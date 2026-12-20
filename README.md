# Beetlejuice

**A self-hosted bug reporting and feature request board, written for the people
using your software rather than the people building it.**

They open a link, pick a project, and answer two plain-English questions. No
account, no sign-up, no jargon. You get one log of everything across every
project, with statuses to move things through and replies that land back on the
reporter's page.

Everything lives in a single SQLite file inside a Docker volume you control. No
third-party account, no per-response pricing, no data leaving your server.

![A project board with two large buttons to report a problem or suggest an idea, above a list of reports with vote counts](docs/screenshots/board.png)

| Pick a project | The report form |
| --- | --- |
| ![A landing page listing three projects, each with its icon, description and count of open reports](docs/screenshots/home.png) | ![A form asking what is wrong, what happened, and for a screenshot](docs/screenshots/form.png) |
| **Your log of everything** | **Triage one report** |
| ![An admin log with counters across the top and one row per report](docs/screenshots/admin-log.png) | ![A report showing status controls, a reply box and the reporter's browser details](docs/screenshots/admin-triage.png) |

## Why it exists

Most bug trackers are built for developers. Point a non-technical user at one
and the reporting stops: they are asked to pick a label, choose a severity,
name a component, and decide whether what they found is a "bug" or a "feature
request" — and someone unsure of the answer usually reports nothing at all.

So the vocabulary here avoids all of it. The two buttons say **"Something is
not working"** and **"I have an idea"**. The form asks *"What happened?"* and
*"What did you expect to happen?"*. Browser, operating system, screen size and
originating page are collected quietly in the background, so nobody is ever
asked what a user-agent string is.

Every word a reporter reads lives in [`src/lib/labels.ts`](src/lib/labels.ts),
so the tone is yours to change.

## What it does

**For the person reporting**

- **Two buttons, not a form.** "Something is not working" and "I have an idea" —
  the words people actually use.
- **No account, ever.** Name and email are optional; a report can be completely
  anonymous.
- **Screenshots by paste.** `Ctrl+V` / `⌘V` drops a screenshot straight in, so a
  Snipping Tool capture never has to be saved to disk first.
- **Duplicate catching.** As they type a title, anything similar already on the
  board appears underneath with a vote button: *"Is it one of these?"*
- **Voting.** A "me too" on an existing report tells you far more than a second
  copy of it.
- **A reference number** on the thank-you screen, and a page they can return to
  that shows the current status and any reply you have written.

**For you**

- **One log across every project**, filterable by project, status and type, with
  a search that understands `#42` as a reference number.
- **Five statuses** — New, Planned, In progress, Done, Not planned — each shown
  to reporters with a plain-English explanation of what it means.
- **Public replies and private notes** on the same report. The reply appears on
  the reporter's page; the note never leaves the admin view.
- **Pin** a report to the top of a board, **hide** one from it, or **move** it to
  a different project.
- **Projects you control** — add, rename, recolour, archive or delete, each with
  its own board, and each able to accept problems, ideas, or both.
- **Browser details on every report**, so a vague description still arrives with
  the browser, operating system, screen size and originating page.
- **CSV and JSON export** of the whole log.
- **Spam resistance** — a honeypot field, per-minute and per-day rate limits, and
  an origin check on every write.
- **Light and dark**, following the system theme or pinned, throughout.
- **Built for phones first** — most bug reports are written on one.

![The same board in dark mode](docs/screenshots/board-dark.png)

## Run it

### With Docker (recommended)

```bash
curl -O https://raw.githubusercontent.com/authorTom/beetlejuice/main/compose.yaml
docker compose up -d
```

Open **<http://localhost:8080/admin>** and create the administrator account. Do
this before you share the address with anyone: on an empty instance the first
person to register becomes the administrator.

Then add a project from the **Projects** tab, and the board is live at
`http://localhost:8080/`.

To change the port, upload limit or rate limits, copy
[`.env.example`](.env.example) to `.env` beside `compose.yaml` and edit it.

Updating:

```bash
docker compose pull && docker compose up -d
```

### From source

Needs Node 24 or newer — the server uses the built-in `node:sqlite`.

```bash
npm install
npm run dev      # API on :8080, Vite on :5173 — open http://localhost:5173
```

For a production build served by the Node process alone:

```bash
npm run build && npm start   # http://localhost:8080
```

## Configuration

All optional; the defaults suit a small instance. See
[`.env.example`](.env.example) for the annotated version.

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

Everything else — site title, tagline, thank-you message, whether the board is
public, whether voting is on, whether names are shown, whether an email is
required — is edited in the **Settings** tab, not in environment variables.

> **Seeing "Cross-origin request refused" behind a reverse proxy?** Every write
> must arrive with an `Origin` matching the `Host`. A proxy configured without
> `proxy_set_header Host $host` breaks that match. Either fix the proxy, or name
> the real origin in `BEETLEJUICE_ALLOWED_ORIGINS`.

## How it's built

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

One process serves the API and the built bundle. All state — the database and
uploaded screenshots — lives under `/data`, so backing up that one directory
backs up everything.

## Security

- Passwords are hashed with **scrypt** — memory-hard, and no native dependency.
- Sessions are **opaque random tokens** stored server-side in an httpOnly,
  SameSite=Lax cookie, so signing out genuinely revokes access.
- Every state-changing request carries an **origin check** on top of the cookie.
- Uploads accept **images only**, are stored under random filenames, and are
  served with `Content-Security-Policy: default-src 'none'; sandbox`.
- Voter and submitter identifiers are **salted and hashed** with a per-instance
  secret, so the database holds no raw IP addresses.
- The container runs as the **non-root `node` user**.
- Reporter email addresses **never** appear in a public API response.

Locked out of the administrator account? On the host holding the data:

```bash
docker compose exec beetlejuice node server/set-password.mjs you@example.com 'a new passphrase'
```

## Backing up

Everything is in the `beetlejuice-data` volume: `beetlejuice.db` and an
`uploads/` directory.

```bash
docker run --rm -v beetlejuice-data:/data -v "$PWD:/backup" alpine \
  tar czf /backup/beetlejuice-$(date +%F).tar.gz -C /data .
```

Restore by extracting the archive back into the volume with the container
stopped.

## Licence

MIT — see [LICENSE](LICENSE).
