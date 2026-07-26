// Triage one report: read it, change its status, reply to the person who sent
// it, or file a private note.
//
// The status control is the main event, so it sits at the top of the sidebar
// with a note field attached — changing a status without saying why is how a
// public board becomes useless to the people reading it.

import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, ExternalLink, Pin, PinOff, Send, Trash2 } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { STATUS_LABEL, STATUS_ORDER } from '../../lib/labels'
import { describeBrowser, fullDate, timeAgo } from '../../lib/format'
import { KindBadge, ProjectChip, StatusBadge } from '../../components/Badges'
import { ErrorNotice, Spinner } from '../../components/Layout'
import { Confirm } from '../../components/Modal'
import { useToast } from '../../components/Toast'
import type { AdminReportItem, Project, ReportEvent, Status } from '../../lib/types'

export function ReportView() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()

  const [report, setReport] = useState<AdminReportItem | null>(null)
  const [events, setEvents] = useState<ReportEvent[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [statusNote, setStatusNote] = useState('')
  const [reply, setReply] = useState('')
  const [replyPrivate, setReplyPrivate] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [zoomed, setZoomed] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError('')
    try {
      const [detail, projectList] = await Promise.all([api.adminReport(id), api.adminProjects()])
      setReport(detail.report)
      setEvents(detail.events)
      setProjects(projectList.projects)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load that report.')
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  async function patch(body: Parameters<typeof api.updateReport>[1], message?: string) {
    if (!report) return
    setBusy(true)
    try {
      const result = await api.updateReport(report.id, body)
      setReport(result.report)
      // A status change writes an event, so the history has to be refetched
      // rather than patched in from the response.
      const detail = await api.adminReport(report.id)
      setEvents(detail.events)
      setStatusNote('')
      if (message) toast(message)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That did not save.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function sendReply() {
    if (!report || !reply.trim()) return
    setBusy(true)
    try {
      const result = await api.addEvent(report.id, { body: reply.trim(), visibility: replyPrivate ? 'private' : 'public' })
      setEvents((current) => [...current, result.event])
      setReply('')
      toast(replyPrivate ? 'Note saved' : 'Reply posted')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That did not send.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!report) return
    setBusy(true)
    try {
      await api.deleteReport(report.id)
      toast('Report deleted')
      navigate('/admin')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete that.', 'error')
      setBusy(false)
    }
  }

  if (error) return <ErrorNotice message={error} onRetry={load} />
  if (!report) return <Spinner />

  return (
    <>
      <Link to="/admin" className="btn ghost small" style={{ marginBottom: '1rem' }}>
        <ArrowLeft size={14} /> All reports
      </Link>

      <div className="triage">
        <div className="stack loose">
          <div>
            <div className="row wrap" style={{ marginBottom: '0.6rem' }}>
              <KindBadge kind={report.kind} />
              <StatusBadge status={report.status} />
              {report.project && <ProjectChip project={report.project} />}
              <span className="ref">#{report.ref}</span>
              {report.hidden && <span className="badge status-declined">Hidden</span>}
            </div>
            <h1 style={{ fontSize: '1.5rem', overflowWrap: 'anywhere' }}>{report.title}</h1>
            <p className="dim" style={{ marginTop: '0.4rem' }}>
              {report.reporterName || 'Anonymous'}
              {report.reporterEmail && (
                <>
                  {' · '}
                  <a href={`mailto:${report.reporterEmail}?subject=${encodeURIComponent(`Re: ${report.title} (#${report.ref})`)}`}>
                    {report.reporterEmail}
                  </a>
                </>
              )}
              {' · '}
              <time dateTime={report.createdAt} title={fullDate(report.createdAt)}>{timeAgo(report.createdAt)}</time>
              {' · '}
              <span>{report.votes} vote{report.votes === 1 ? '' : 's'}</span>
            </p>
          </div>

          <section className="card card-pad">
            <p className="prose">{report.body}</p>
            {report.expected && (
              <>
                <h3 style={{ margin: '1.25rem 0 0.35rem' }}>Expected</h3>
                <p className="prose muted">{report.expected}</p>
              </>
            )}
          </section>

          {report.attachments.length > 0 && (
            <section>
              <h3 style={{ marginBottom: '0.6rem' }}>Screenshots</h3>
              <div className="shots">
                {report.attachments.map((shot) => (
                  <div className="shot" key={shot.id}>
                    <img src={shot.url} alt={shot.filename} loading="lazy" onClick={() => setZoomed(shot.url)} />
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 style={{ marginBottom: '0.9rem' }}>History</h3>
            <div className="timeline">
              <div className="timeline-item">
                <div className="dim">Reported {timeAgo(report.createdAt)}</div>
              </div>
              {events
                .filter((event) => event.type !== 'created')
                .map((event) => (
                  <div
                    key={event.id}
                    className={`timeline-item ${event.type === 'status' ? 'is-status' : ''} ${event.visibility === 'private' ? 'is-private' : ''}`}
                  >
                    <div className="dim">
                      {event.type === 'status' ? (
                        <>
                          Marked <strong>{STATUS_LABEL[event.toStatus as Status] ?? event.toStatus}</strong>
                        </>
                      ) : event.visibility === 'private' ? (
                        'Private note'
                      ) : (
                        'Public reply'
                      )}
                      {event.author ? ` · ${event.author}` : ''} · {timeAgo(event.createdAt)}
                    </div>
                    {event.body && <div className="timeline-body">{event.body}</div>}
                  </div>
                ))}
            </div>
          </section>

          <section className="card card-pad stack">
            <div className="field">
              <label htmlFor="reply">{replyPrivate ? 'Private note' : 'Reply to the reporter'}</label>
              <p className="hint">
                {replyPrivate
                  ? 'Only you will see this. Useful for what you found while investigating.'
                  : 'This appears on the public report page. Write it for the person who sent it, not for a developer.'}
              </p>
              <textarea
                id="reply"
                className="textarea"
                style={{ minHeight: 88 }}
                value={reply}
                onChange={(event) => setReply(event.target.value)}
                placeholder={replyPrivate ? 'Caused by the cache not clearing on save.' : 'Thanks — we found the cause and it will be fixed in the next update.'}
              />
            </div>
            <div className="row between">
              <label className="row" style={{ gap: '0.45rem', cursor: 'pointer', fontSize: '0.9rem' }}>
                <input type="checkbox" checked={replyPrivate} onChange={(event) => setReplyPrivate(event.target.checked)} style={{ accentColor: 'var(--accent)' }} />
                Keep this private
              </label>
              <button className="btn primary" onClick={sendReply} disabled={busy || !reply.trim()}>
                <Send size={15} /> {replyPrivate ? 'Save note' : 'Post reply'}
              </button>
            </div>
          </section>
        </div>

        {/* --- Sidebar --- */}
        <aside className="stack">
          <div className="side-card stack">
            <div>
              <h3>Status</h3>
              <select
                className="select"
                value={report.status}
                onChange={(event) => patch({ status: event.target.value as Status, statusNote }, 'Status updated')}
                disabled={busy}
              >
                {STATUS_ORDER.map((value) => (
                  <option key={value} value={value}>
                    {STATUS_LABEL[value]}
                  </option>
                ))}
              </select>
              <textarea
                className="textarea"
                style={{ minHeight: 62, marginTop: '0.5rem', fontSize: '0.9rem' }}
                value={statusNote}
                onChange={(event) => setStatusNote(event.target.value)}
                placeholder="Optional note, shown with the change…"
              />
            </div>

            <div>
              <h3>Project</h3>
              <select
                className="select"
                value={report.projectId}
                onChange={(event) => patch({ projectId: event.target.value }, 'Moved')}
                disabled={busy}
              >
                {projects.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <h3>Type</h3>
              <select className="select" value={report.kind} onChange={(event) => patch({ kind: event.target.value }, 'Type changed')} disabled={busy}>
                <option value="bug">Problem</option>
                <option value="idea">Idea</option>
              </select>
            </div>
          </div>

          <div className="side-card stack tight">
            <h3>Actions</h3>
            <button className="btn small block" onClick={() => patch({ pinned: !report.pinned }, report.pinned ? 'Unpinned' : 'Pinned to the top')} disabled={busy}>
              {report.pinned ? <PinOff size={14} /> : <Pin size={14} />}
              {report.pinned ? 'Unpin' : 'Pin to the top'}
            </button>
            <button className="btn small block" onClick={() => patch({ hidden: !report.hidden }, report.hidden ? 'Back on the board' : 'Hidden from the board')} disabled={busy}>
              {report.hidden ? <Eye size={14} /> : <EyeOff size={14} />}
              {report.hidden ? 'Show publicly' : 'Hide from board'}
            </button>
            <a className="btn small block" href={`/r/${report.ref}`} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={14} /> View public page
            </a>
            <button className="btn small block danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
              <Trash2 size={14} /> Delete
            </button>
          </div>

          <div className="side-card">
            <h3>Where it came from</h3>
            <dl className="kv">
              <dt>Browser</dt>
              <dd>{describeBrowser(report.clientInfo.userAgent)}</dd>
              {report.clientInfo.screen && (
                <>
                  <dt>Screen</dt>
                  <dd>{report.clientInfo.screen}</dd>
                </>
              )}
              {report.clientInfo.language && (
                <>
                  <dt>Language</dt>
                  <dd>{report.clientInfo.language}</dd>
                </>
              )}
              {report.clientInfo.timezone && (
                <>
                  <dt>Timezone</dt>
                  <dd>{report.clientInfo.timezone}</dd>
                </>
              )}
              {report.clientInfo.url && (
                <>
                  <dt>Page</dt>
                  <dd style={{ fontSize: '0.8rem' }}>{report.clientInfo.url}</dd>
                </>
              )}
              <dt>Sent</dt>
              <dd>{fullDate(report.createdAt)}</dd>
            </dl>
          </div>
        </aside>
      </div>

      {confirmDelete && (
        <Confirm
          title="Delete this report?"
          message={
            <>
              <strong>#{report.ref} — {report.title}</strong> and its screenshots will be removed permanently. If you only want it off
              the public board, hide it instead.
            </>
          }
          onConfirm={remove}
          onClose={() => setConfirmDelete(false)}
          busy={busy}
        />
      )}

      {zoomed && (
        <div className="lightbox" onClick={() => setZoomed(null)} role="button" tabIndex={-1} aria-label="Close image">
          <img src={zoomed} alt="" />
        </div>
      )}
    </>
  )
}
