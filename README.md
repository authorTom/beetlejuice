# Beetlejuice

**A self-hosted board for collecting bug reports and ideas from the people who use your software.**

Colleagues open a link, pick a project and answer a couple of plain-English questions. No account and no jargon. You get one log across every project, with statuses to move things through and replies that show on the reporter's page.

![A project board with two large buttons to report a problem or suggest an idea, above a list of reports](docs/screenshots/board.png)

| **Pick a project** | **Report a problem** |
| --- | --- |
| ![A landing page listing three projects, each with an icon, a description and a count of open reports](docs/screenshots/home.png) | ![A form asking what is wrong and what happened, with a similar existing report suggested and a screenshot attached](docs/screenshots/form.png) |
| **The log** | **Triage one report** |
| ![The admin log with counters across the top and one row per report](docs/screenshots/admin-log.png) | ![One report with status controls, a public reply, a private note and the reporter's browser details](docs/screenshots/admin-triage.png) |

## Why it exists

Most trackers are built for developers. Ask someone outside software to pick a label, a severity and a component, and they usually report nothing. Here the buttons say "Something is not working" and "I have an idea", and the browser details are collected for them. Every word a reporter sees is in [`src/lib/labels.ts`](src/lib/labels.ts), so the tone is yours to change.

## What it does

- **No accounts for reporters.** Name and email are optional.
- **Screenshots by paste.** `Ctrl+V` or `⌘V` drops one straight into the form.
- **Duplicate suggestions.** Similar reports appear as a title is typed.
- **A page to come back to.** Each report gets a reference number and a page showing its status and your replies.
- **One log for you.** Filter by project, status and type, and search by text or `#42`.
- **Replies and private notes.** Replies show on the report page. Notes stay in the admin view.
- **Pin, hide or move** a report, and **export** the log as CSV or JSON.
- **Spam resistance.** A honeypot field, rate limits and an origin check on every write.
- **Light and dark themes**, and a layout that works on a phone.

## Run it

### With Docker (recommended)

```bash
curl -O https://raw.githubusercontent.com/authorTom/beetlejuice/main/compose.yaml
docker compose up -d
```

Open <http://localhost:8080/admin> and create the administrator account straight away, because the first person to register on an empty instance becomes the administrator. Then add a project in the **Projects** tab and share <http://localhost:8080/>.

To update, run `docker compose pull && docker compose up -d`.

### From source

Needs Node 24 or newer.

```bash
npm install
npm run dev                  # open http://localhost:5173
npm run build && npm start   # production, on http://localhost:8080
```

## Configuration

All optional. Copy [`.env.example`](.env.example) to `.env` beside `compose.yaml` to change them.

| Variable | Default | What it does |
| --- | --- | --- |
| `BEETLEJUICE_PORT` | `8080` | Host port (Compose only) |
| `BEETLEJUICE_DATA_DIR` | `/data` | Where the database and uploads are kept |
| `BEETLEJUICE_MAX_UPLOAD_MB` | `10` | Largest screenshot, in MB (three per report) |
| `BEETLEJUICE_SUBMIT_LIMIT` | `5` | Reports per IP address per minute |
| `BEETLEJUICE_DAILY_SUBMIT_LIMIT` | `30` | Reports per IP address per day |
| `BEETLEJUICE_RATE_LIMIT` | `240` | Read requests per IP address per minute |
| `BEETLEJUICE_SESSION_TTL_DAYS` | `30` | How long an administrator stays signed in |
| `BEETLEJUICE_SECURE_COOKIES` | `false` | Always mark cookies Secure, for use behind a TLS proxy |
| `BEETLEJUICE_TRUST_PROXY` | `true` | Trust `X-Forwarded-*` headers from a reverse proxy |
| `BEETLEJUICE_ALLOWED_ORIGINS` | none | Extra origins allowed to write, for a proxy that rewrites `Host` |

The site title, tagline, thank-you message, whether the board is public, whether names are shown and whether an email is required are all set in the **Settings** tab.

If forms fail with "Cross-origin request refused" behind a reverse proxy, the proxy is rewriting `Host`. Add `proxy_set_header Host $host`, or list the real origin in `BEETLEJUICE_ALLOWED_ORIGINS`.

## How it's built

```
server/        Express API on Node's built-in SQLite, no build step
  routes/      public.mjs (anonymous), auth.mjs, admin.mjs (signed in)
src/           React and TypeScript, plain CSS
  lib/labels.ts  Every word a reporter reads
```

One Node process serves the API and the built front end. Everything it stores is under `/data`, so that directory is all you need to back up.

## Security

- Passwords are hashed with scrypt. Sessions are server-side tokens in an httpOnly cookie, so signing out really ends them.
- Every write is checked against the request's origin.
- Uploads must be images, get random filenames, and are served with a locked-down Content Security Policy.
- IP addresses are stored only as salted hashes, and reporters' email addresses never appear in a public response.
- The container runs as a non-root user.

Locked out? Reset the password from the host:

```bash
docker compose exec beetlejuice node server/set-password.mjs you@example.com 'a new passphrase'
```

## Backing up

The `beetlejuice-data` volume holds `beetlejuice.db` and an `uploads/` folder.

```bash
docker run --rm -v beetlejuice-data:/data -v "$PWD:/backup" alpine \
  tar czf /backup/beetlejuice-$(date +%F).tar.gz -C /data .
```

To restore, stop the container and extract the archive back into the volume.

## Licence

MIT. See [LICENSE](LICENSE).
