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
import { KindBadge } from '../components/Badges'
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

  if (loading) return <Layout narrow><Spinner /></Layout>

  if (error || !data) {
    return (
      <Layout narrow>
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
  const history = events.filter((event) => event.type !== 'created')

  const head = (
    <>
      {report.project && (
        <Link to={`/p/${report.project.slug}`} className="btn ghost small back">
          <ArrowLeft size={15} /> {report.project.name}
        </Link>
      )}
      <h1 className="detail-title">{report.title}</h1>
      <p className="byline">
        <KindBadge kind={report.kind} />
        <span className="ref">#{report.ref}</span>
        {settings.showReporterNames && report.reporterName && <span>by {report.reporterName}</span>}
        <time dateTime={report.createdAt} title={fullDate(report.createdAt)}>
          {timeAgo(report.createdAt)}
        </time>
      </p>
    </>
  )

  return (
    <Layout head={head} narrow>
      <main className="page narrow">
        <div className="stack loose">
          <section className={`lift card status-strip ${report.status === 'done' ? 'is-done' : ''}`} aria-label="Status">
            <div>
              <div className="status-strip-name">{STATUS_LABEL[report.status]}</div>
              <p className="status-strip-blurb">{STATUS_BLURB[report.status]}</p>
            </div>
            <VoteButton reportId={report.id} votes={report.votes} voted={report.voted} disabled={!settings.voting} />
          </section>

          <section className="card card-pad">
            <p className="prose">{report.body}</p>
            {report.expected && (
              <>
                <h3 className="prose-label">What they expected</h3>
                <p className="prose muted">{report.expected}</p>
              </>
            )}
          </section>

          {report.attachments.length > 0 && (
            <section>
              <h3 className="section-title">Screenshots</h3>
              <div className="shots">
                {report.attachments.map((shot) => (
                  <button type="button" className="shot" key={shot.id} onClick={() => setZoomed(shot.url)} aria-label={`Enlarge ${shot.filename}`}>
                    <img src={shot.url} alt={shot.filename} loading="lazy" />
                  </button>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className="section-title">What has happened since</h3>
            <div className="timeline">
              <div className="timeline-item">
                <div className="timeline-meta">
                  <span>
                    Reported <time dateTime={report.createdAt}>{timeAgo(report.createdAt)}</time>
                  </span>
                </div>
              </div>

              {history.map((event) => (
                <div key={event.id} className={`timeline-item ${event.type === 'status' ? 'is-status' : ''}`}>
                  <div className="timeline-meta">
                    <span>
                      {event.type === 'status' ? (
                        <>
                          Marked <strong>{STATUS_LABEL[event.toStatus as keyof typeof STATUS_LABEL] ?? event.toStatus}</strong>
                        </>
                      ) : (
                        <>Reply{event.author ? ` from ${event.author}` : ''}</>
                      )}
                    </span>
                    <time dateTime={event.createdAt} title={fullDate(event.createdAt)}>
                      {timeAgo(event.createdAt)}
                    </time>
                  </div>
                  {event.body && <div className="timeline-body">{event.body}</div>}
                </div>
              ))}

              {history.length === 0 && (
                <div className="timeline-item">
                  <div className="timeline-meta">
                    <span>Nothing yet. It is waiting to be looked at.</span>
                  </div>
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
