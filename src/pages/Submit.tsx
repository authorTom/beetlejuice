// The form.
//
// One page, not a wizard: every extra step is somewhere to give up, and there
// are only six fields. Two of them are optional and the last two are contact
// details, so the required part is a title and a description.
//
// The questions are phrased the way someone would answer them out loud. Nobody
// is asked which browser they use — that is collected from the browser itself.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Bug, CheckCircle2, ImagePlus, Lightbulb, Send, X } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { KIND_HEADING, KIND_LABEL } from '../lib/labels'
import { clientInfo } from '../lib/format'
import { useApp } from '../components/AppProvider'
import { Layout } from '../components/Layout'
import { SimilarRow } from '../components/ReportCard'
import type { Kind, Report } from '../lib/types'

interface Shot {
  file: File
  url: string
}

export function Submit() {
  const { slug = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { settings, projects, limits, reload } = useApp()

  const project = projects.find((p) => p.slug === slug)

  const [kind, setKind] = useState<Kind>(params.get('kind') === 'idea' ? 'idea' : 'bug')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [expected, setExpected] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('') // honeypot
  const [shots, setShots] = useState<Shot[]>([])

  const [similar, setSimilar] = useState<Report[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ ref: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  // Object URLs for the previews are revoked when the component goes, or a long
  // session of edits would leak one per image.
  useEffect(() => () => shots.forEach((shot) => URL.revokeObjectURL(shot.url)), [shots])

  // Look for existing reports as the title is typed. Runs only while the report
  // is unsent and the board is public — there is nothing to point at otherwise.
  useEffect(() => {
    if (!settings.publicBoard || title.trim().length < 6 || done) {
      setSimilar([])
      return
    }
    const timer = setTimeout(async () => {
      try {
        const result = await api.similar(slug, title)
        setSimilar(result.reports)
      } catch {
        setSimilar([]) // a failed suggestion is not worth telling anyone about
      }
    }, 450)
    return () => clearTimeout(timer)
  }, [title, slug, settings.publicBoard, done])

  const addFiles = useCallback(
    (files: FileList | null) => {
      if (!files) return
      const images = Array.from(files).filter((file) => file.type.startsWith('image/'))
      const tooBig = images.find((file) => file.size > limits.maxMb * 1024 * 1024)
      if (tooBig) {
        setError(`"${tooBig.name}" is larger than ${limits.maxMb} MB. Try a smaller image.`)
        return
      }
      setError('')
      setShots((current) => [...current, ...images.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, limits.maxFiles))
    },
    [limits],
  )

  // Screenshots are most often in the clipboard, not in a file — a Windows
  // Snipping Tool capture never touches disk. Paste puts them straight in.
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const files = Array.from(event.clipboardData?.items ?? [])
        .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null)
      if (files.length === 0) return
      const list = new DataTransfer()
      files.forEach((file) => list.items.add(file))
      addFiles(list.files)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [addFiles])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (sending) return

    if (title.trim().length < 3) return setError('Please give this a short title.')
    if (body.trim().length < 3) return setError('Please tell us a little more.')
    if (settings.requireEmail && !email.trim()) return setError('Please give an email address so we can reply.')

    setSending(true)
    setError('')

    const form = new FormData()
    form.set('project', slug)
    form.set('kind', kind)
    form.set('title', title.trim())
    form.set('body', body.trim())
    form.set('expected', expected.trim())
    form.set('name', name.trim())
    form.set('email', email.trim())
    form.set('website', website)
    form.set('clientInfo', clientInfo())
    shots.forEach((shot) => form.append('screenshots', shot.file))

    try {
      const result = await api.submit(form)
      setDone({ ref: result.ref })
      void reload() // the project's counters on the landing page are now stale
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send that. Please try again.')
    } finally {
      setSending(false)
    }
  }

  if (!project) {
    return (
      <Layout>
        <main className="page narrow">
          <div className="notice error">That project does not exist.</div>
          <Link to="/" className="btn" style={{ marginTop: '1rem' }}>
            Back to the start
          </Link>
        </main>
      </Layout>
    )
  }

  if (done) {
    return (
      <Layout>
        <main className="page narrow">
          <div className="thanks">
            <div className="thanks-mark">
              <CheckCircle2 size={34} />
            </div>
            <h1>Sent</h1>
            <p className="lead" style={{ marginTop: '0.5rem' }}>
              {settings.thanksMessage}
            </p>
            {done.ref > 0 && (
              <>
                <div className="thanks-ref">#{done.ref}</div>
                <p className="dim">Quote that number if you get in touch about it.</p>
              </>
            )}
            <div className="row" style={{ justifyContent: 'center', marginTop: '1.75rem' }}>
              {settings.publicBoard && done.ref > 0 && (
                <Link className="btn primary" to={`/r/${done.ref}`}>
                  See your report
                </Link>
              )}
              <button
                className="btn"
                onClick={() => {
                  // A fresh form rather than a reload: someone reporting one
                  // problem often remembers a second.
                  setDone(null)
                  setTitle('')
                  setBody('')
                  setExpected('')
                  setShots([])
                  setSimilar([])
                }}
              >
                Report something else
              </button>
              <Link className="btn ghost" to={`/p/${slug}`}>
                Done
              </Link>
            </div>
          </div>
        </main>
      </Layout>
    )
  }

  const bothKinds = project.acceptsBugs && project.acceptsIdeas

  return (
    <Layout>
      <main className="page narrow">
        <button className="btn ghost small" onClick={() => navigate(-1)} style={{ marginBottom: '1rem' }}>
          <ArrowLeft size={14} /> Back
        </button>

        <div className="form-head">
          {bothKinds && (
            <div className="kind-switch">
              {(['bug', 'idea'] as Kind[]).map((option) => {
                const Icon = option === 'bug' ? Bug : Lightbulb
                return (
                  <button
                    key={option}
                    type="button"
                    className={`btn small ${kind === option ? 'primary' : ''}`}
                    onClick={() => setKind(option)}
                    aria-pressed={kind === option}
                  >
                    <Icon size={14} /> {KIND_LABEL[option]}
                  </button>
                )
              })}
            </div>
          )}
          <h1>{KIND_HEADING[kind]}</h1>
          <p className="lead" style={{ marginTop: '0.4rem' }}>
            About <strong>{project.name}</strong>. Plain English is perfect — you do not need to know any technical terms.
          </p>
        </div>

        <form className="stack loose" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="title">In a few words, what is it?</label>
            <input
              id="title"
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={kind === 'bug' ? 'The Save button does nothing' : 'Let me export my list to a spreadsheet'}
              maxLength={160}
              autoFocus
              required
            />
          </div>

          {similar.length > 0 && (
            <div className="similar">
              <strong style={{ fontSize: '0.94rem' }}>Is it one of these?</strong>
              <p className="dim" style={{ marginBottom: '0.4rem' }}>
                If so, vote for it instead — that tells us more than a second report.
              </p>
              {similar.map((report) => (
                <SimilarRow key={report.id} report={report} />
              ))}
            </div>
          )}

          <div className="field">
            <label htmlFor="body">{kind === 'bug' ? 'What happened?' : 'Tell us more'}</label>
            <p className="hint">
              {kind === 'bug'
                ? 'What were you doing at the time, and what went wrong? If you can, list the steps so we can try it ourselves.'
                : 'What would it do, and what would it help you get done?'}
            </p>
            <textarea
              id="body"
              className="textarea"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder={
                kind === 'bug'
                  ? 'I opened my list, changed an item name and pressed Save. The spinner went round and then nothing happened.'
                  : 'I keep my stock list here but have to retype it into Excel every month for the report.'
              }
              maxLength={8000}
              required
            />
          </div>

          {kind === 'bug' && (
            <div className="field">
              <label htmlFor="expected">What did you expect to happen? <span className="dim">(optional)</span></label>
              <textarea
                id="expected"
                className="textarea"
                style={{ minHeight: 72 }}
                value={expected}
                onChange={(event) => setExpected(event.target.value)}
                placeholder="I expected it to save and take me back to the list."
                maxLength={2000}
              />
            </div>
          )}

          <div className="field">
            <span className="label">
              Add a picture <span className="dim">(optional, but it helps a lot)</span>
            </span>
            <p className="hint">Take a screenshot and drag it here, or paste it with Ctrl+V / ⌘V.</p>
            <div
              className={`dropzone ${dragging ? 'over' : ''}`}
              onClick={() => fileInput.current?.click()}
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                addFiles(event.dataTransfer.files)
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && fileInput.current?.click()}
            >
              <ImagePlus size={22} style={{ margin: '0 auto 0.4rem' }} />
              <div style={{ fontWeight: 550 }}>Choose an image</div>
              <div className="dim">
                Up to {limits.maxFiles}, {limits.maxMb} MB each
              </div>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              multiple
              hidden
              onChange={(event) => {
                addFiles(event.target.files)
                event.target.value = '' // so the same file can be picked again
              }}
            />

            {shots.length > 0 && (
              <div className="thumbs">
                {shots.map((shot, index) => (
                  <div className="thumb" key={shot.url}>
                    <img src={shot.url} alt={shot.file.name} />
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(shot.url)
                        setShots((current) => current.filter((_, i) => i !== index))
                      }}
                      aria-label={`Remove ${shot.file.name}`}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="row wrap" style={{ gap: '1rem', alignItems: 'flex-start' }}>
            <div className="field" style={{ flex: 1, minWidth: 180 }}>
              <label htmlFor="name">Your name <span className="dim">(optional)</span></label>
              <input id="name" className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoComplete="name" />
            </div>
            <div className="field" style={{ flex: 1, minWidth: 180 }}>
              <label htmlFor="email">Email {settings.requireEmail ? '' : <span className="dim">(optional)</span>}</label>
              <input
                id="email"
                type="email"
                className="input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                maxLength={200}
                autoComplete="email"
                required={settings.requireEmail}
              />
              <p className="hint">Only used to ask a follow-up question.</p>
            </div>
          </div>

          {/* Not shown to people; bots fill it in and are quietly discarded. */}
          <div className="honeypot" aria-hidden="true">
            <label htmlFor="website">Website</label>
            <input id="website" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
          </div>

          {error && <div className="notice error">{error}</div>}

          <div className="row">
            <button type="submit" className="btn primary big" disabled={sending}>
              {sending ? <span className="spinner" style={{ width: 16, height: 16 }} /> : <Send size={16} />}
              {sending ? 'Sending…' : 'Send it'}
            </button>
            <Link to={`/p/${slug}`} className="btn ghost">
              Cancel
            </Link>
          </div>
        </form>
      </main>
    </Layout>
  )
}
