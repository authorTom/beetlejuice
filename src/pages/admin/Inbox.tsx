// The log: everything anyone has reported, newest first, filterable.
//
// This is the screen the administrator lives in, so the counters at the top
// double as filters — clicking "New" is how you get to the pile that needs
// attention, which is the most common reason to open the page at all.

import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Download, EyeOff, Inbox as InboxIcon, Pin, Search } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { STATUS_LABEL, STATUS_ORDER } from '../../lib/labels'
import { timeAgo } from '../../lib/format'
import { KindBadge, ProjectChip, StatusBadge } from '../../components/Badges'
import { EmptyState, ErrorNotice, Spinner } from '../../components/Layout'
import type { AdminReportItem, Overview, Project } from '../../lib/types'

export function Inbox() {
  const [params, setParams] = useSearchParams()
  const [reports, setReports] = useState<AdminReportItem[] | null>(null)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [error, setError] = useState('')
  const [query, setQuery] = useState(params.get('q') || '')

  const status = params.get('status') || 'open'
  const kind = params.get('kind') || 'all'
  const project = params.get('project') || 'all'
  const hidden = params.get('hidden') || 'no'
  const sort = params.get('sort') || 'new'

  const load = useCallback(async () => {
    setError('')
    try {
      const filters: Record<string, string> = { status, sort, project, hidden }
      if (kind !== 'all') filters.kind = kind
      const q = params.get('q')
      if (q) filters.q = q

      const [list, stats, projectList] = await Promise.all([
        api.adminReports(filters),
        api.overview(),
        api.adminProjects(),
      ])
      setReports(list.reports)
      setOverview(stats)
      setProjects(projectList.projects)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the log.')
    }
  }, [status, kind, project, hidden, sort, params])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const current = params.get('q') || ''
    if (query === current) return
    const timer = setTimeout(() => {
      const next = new URLSearchParams(params)
      if (query) next.set('q', query)
      else next.delete('q')
      setParams(next, { replace: true })
    }, 300)
    return () => clearTimeout(timer)
  }, [query, params, setParams])

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next)
  }

  return (
    <>
      <div className="page-title">
        <h1>Reports</h1>
        <div className="row">
          <a className="btn small" href="/api/admin/export" download>
            <Download size={14} /> CSV
          </a>
          <a className="btn small" href="/api/admin/export?format=json" download>
            <Download size={14} /> JSON
          </a>
        </div>
      </div>

      {overview && (
        <div className="stat-grid">
          <button className="stat is-link" onClick={() => setFilter('status', 'open')}>
            <span className="stat-value">{STATUS_ORDER.filter((s) => s !== 'done' && s !== 'declined').reduce((sum, s) => sum + overview.byStatus[s], 0)}</span>
            <span className="stat-label">Open</span>
          </button>
          <button className="stat is-link" onClick={() => setFilter('status', 'new')}>
            <span className="stat-value">{overview.byStatus.new}</span>
            <span className="stat-label">Needs a look</span>
          </button>
          <button className="stat is-link" onClick={() => setFilter('status', 'in_progress')}>
            <span className="stat-value">{overview.byStatus.in_progress}</span>
            <span className="stat-label">In progress</span>
          </button>
          <div className="stat">
            <span className="stat-value">{overview.thisWeek}</span>
            <span className="stat-label">New this week</span>
          </div>
          <div className="stat">
            <span className="stat-value">
              {overview.byKind.bug}<span className="dim" style={{ fontSize: '1rem' }}> / {overview.byKind.idea}</span>
            </span>
            <span className="stat-label">Problems / ideas</span>
          </div>
        </div>
      )}

      <div className="toolbar">
        <select className="select" style={{ width: 'auto' }} value={project} onChange={(event) => setFilter('project', event.target.value)} aria-label="Project">
          <option value="all">All projects</option>
          {projects.map((item) => (
            <option key={item.id} value={item.slug}>
              {item.name}
            </option>
          ))}
        </select>

        <select className="select" style={{ width: 'auto' }} value={status} onChange={(event) => setFilter('status', event.target.value)} aria-label="Status">
          <option value="open">Open</option>
          <option value="all">Any status</option>
          {STATUS_ORDER.map((value) => (
            <option key={value} value={value}>
              {STATUS_LABEL[value]}
            </option>
          ))}
        </select>

        <div className="segmented" role="group" aria-label="Type">
          {[
            { value: 'all', label: 'Both' },
            { value: 'bug', label: 'Problems' },
            { value: 'idea', label: 'Ideas' },
          ].map((option) => (
            <button key={option.value} aria-pressed={kind === option.value} onClick={() => setFilter('kind', option.value)}>
              {option.label}
            </button>
          ))}
        </div>

        <label className="search">
          <Search size={15} />
          <input
            type="search"
            placeholder="Search title, text, email, or #42…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search reports"
          />
        </label>

        <select className="select" style={{ width: 'auto' }} value={sort} onChange={(event) => setFilter('sort', event.target.value)} aria-label="Sort">
          <option value="new">Newest</option>
          <option value="top">Most votes</option>
          <option value="old">Oldest</option>
        </select>

        <button
          className={`btn small ${hidden === 'only' ? 'primary' : 'ghost'}`}
          onClick={() => setFilter('hidden', hidden === 'only' ? 'no' : 'only')}
          title="Reports you have hidden from the public board"
        >
          <EyeOff size={14} /> Hidden{overview?.hidden ? ` (${overview.hidden})` : ''}
        </button>
      </div>

      {error ? (
        <ErrorNotice message={error} onRetry={load} />
      ) : !reports ? (
        <Spinner />
      ) : reports.length === 0 ? (
        <EmptyState icon={InboxIcon} title="Nothing here">
          {params.get('q') ? 'Nothing matched that search.' : 'No reports match these filters.'}
        </EmptyState>
      ) : (
        <div className="stack tight">
          {reports.map((report) => (
            <Link key={report.id} to={`/admin/reports/${report.id}`} className={`admin-row ${report.hidden ? 'is-hidden' : ''}`}>
              <div style={{ minWidth: 44, textAlign: 'center' }}>
                <div style={{ fontWeight: 680, fontVariantNumeric: 'tabular-nums' }}>{report.votes}</div>
                <div className="dim" style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  votes
                </div>
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                  {report.pinned && <Pin size={12} style={{ display: 'inline', marginRight: 4, verticalAlign: -1 }} />}
                  {report.hidden && <EyeOff size={12} style={{ display: 'inline', marginRight: 4, verticalAlign: -1 }} />}
                  {report.title}
                </div>
                <div className="row wrap dim" style={{ gap: '0.45rem', marginTop: '0.3rem', fontSize: '0.83rem' }}>
                  <span className="ref">#{report.ref}</span>
                  {report.project && <ProjectChip project={report.project} />}
                  <span>{timeAgo(report.createdAt)}</span>
                  {report.reporterEmail && <span>· {report.reporterEmail}</span>}
                  {report.attachments.length > 0 && <span>· {report.attachments.length} image{report.attachments.length === 1 ? '' : 's'}</span>}
                </div>
              </div>

              <div className="row" style={{ gap: '0.4rem', flexShrink: 0 }}>
                <KindBadge kind={report.kind} withIcon={false} />
                <StatusBadge status={report.status} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
