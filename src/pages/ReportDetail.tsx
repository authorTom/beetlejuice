// One report, in full, with its history.
//
// This is the page a reporter is sent back to. It has to answer "did anything
// happen to my report?" without them reading anything technical, so the status
// carries a plain-English explanation and the history is a plain list.

import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { STATUS_BLURB, STATUS_LABEL } from '../lib/labels'
import { fullDate, timeAgo } from '../lib/format'
import { useApp } from '../components/AppProvider'
import { KindBadge, StatusBadge } from '../components/Badges'
import { ErrorNotice, Layout, Spinner } from '../components/Layout'
import { VoteButton } from '../components/VoteButton'
import type { Report, ReportEvent } from '../lib/types'

export function ReportDetail() {
  const { ref = '' } = useParams()
  const [params] = useSearchParams()
  const { settings } = useApp()

  const [data, setData] = useState<{ report: Report; events: ReportEvent[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [zoomed, setZoomed] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await api.report(ref, params.get('t') || undefined))
      setError('')
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? 'That report does not exist.' : 'Could not load that report.')
    } finally {
      setLoading(false)
    }
  }, [ref, params])

  useEffect(() => {
    void load()
  }, [load])

  if (loading) return <Layout><Spinner /></Layout>

  if (error || !data) {
    return (
      <Layout>
        <main className="page narrow">
          <ErrorNotice message={error || 'Not found.'} onRetry={load} />
          <Link to="/" className="btn" style={{ marginTop: '1rem' }}>
            Back to the start
          </Link>
        </main>
      </Layout>
    )
  }

  const { report, events } = data

  return (
    <Layout>
      <main className="page narrow">
        {report.project && (
          <Link to={`/p/${report.project.slug}`} className="btn ghost small" style={{ marginBottom: '1rem' }}>
            <ArrowLeft size={14} /> {report.project.name}
          </Link>
        )}

        <div className="detail-head">
          <VoteButton reportId={report.id} votes={report.votes} voted={report.voted} disabled={!settings.voting} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1>{report.title}</h1>
            <div className="row wrap" style={{ marginTop: '0.6rem' }}>
              <KindBadge kind={report.kind} />
              <StatusBadge status={report.status} />
              <span className="ref">#{report.ref}</span>
              <span className="dim">
                {settings.showReporterNames && report.reporterName ? `by ${report.reporterName} · ` : ''}
                <time dateTime={report.createdAt} title={fullDate(report.createdAt)}>
                  {timeAgo(report.createdAt)}
                </time>
              </span>
            </div>
          </div>
        </div>

        <div className="stack loose">
          <div className={`notice ${report.status === 'done' ? 'success' : 'info'}`}>
            <strong>{STATUS_LABEL[report.status]}</strong> — {STATUS_BLURB[report.status]}
          </div>

          <section className="card card-pad">
            <p className="prose">{report.body}</p>
            {report.expected && (
              <>
                <h3 style={{ margin: '1.25rem 0 0.35rem' }}>What they expected</h3>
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
            <h3 style={{ marginBottom: '0.9rem' }}>What has happened since</h3>
            <div className="timeline">
              <div className="timeline-item">
                <div className="dim">
                  Reported <time dateTime={report.createdAt}>{timeAgo(report.createdAt)}</time>
                </div>
              </div>

              {events
                .filter((event) => event.type !== 'created')
                .map((event) => (
                  <div key={event.id} className={`timeline-item ${event.type === 'status' ? 'is-status' : ''}`}>
                    <div className="dim">
                      {event.type === 'status' ? (
                        <>
                          Marked <strong>{STATUS_LABEL[event.toStatus as keyof typeof STATUS_LABEL] ?? event.toStatus}</strong>
                        </>
                      ) : (
                        <>Reply{event.author ? ` from ${event.author}` : ''}</>
                      )}{' '}
                      · <time dateTime={event.createdAt} title={fullDate(event.createdAt)}>{timeAgo(event.createdAt)}</time>
                    </div>
                    {event.body && <div className="timeline-body">{event.body}</div>}
                  </div>
                ))}

              {events.filter((event) => event.type !== 'created').length === 0 && (
                <div className="timeline-item">
                  <div className="dim">Nothing yet — it is waiting to be looked at.</div>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {zoomed && (
        <div className="lightbox" onClick={() => setZoomed(null)} role="button" tabIndex={-1} aria-label="Close image">
          <img src={zoomed} alt="" />
        </div>
      )}
    </Layout>
  )
}
