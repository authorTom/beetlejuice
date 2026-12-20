// A project's board: the two things you can do, then everything already said.
//
// The report list is secondary to the buttons above it — someone who arrived to
// report a problem should not have to read a list first — but it is on the same
// page so that they see the duplicates anyway.

import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Bug, Github, Inbox, Lightbulb, Search } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { BOARD_FILTERS, KIND_CTA } from '../lib/labels'
import { useApp } from '../components/AppProvider'
import { EmptyState, ErrorNotice, Layout, Spinner } from '../components/Layout'
import { ReportCard } from '../components/ReportCard'
import type { Project, Report } from '../lib/types'

export function Board() {
  const { slug = '' } = useParams()
  const { settings, projects } = useApp()
  const [params, setParams] = useSearchParams()

  const [data, setData] = useState<{ project: Project; reports: Report[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const status = params.get('status') || 'open'
  const kind = params.get('kind') || 'all'
  const sort = params.get('sort') || 'top'
  const [query, setQuery] = useState(params.get('q') || '')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const filters: Record<string, string> = { status, sort }
      if (kind !== 'all') filters.kind = kind
      const q = params.get('q')
      if (q) filters.q = q
      setData(await api.board(slug, filters))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load this board.')
    } finally {
      setLoading(false)
    }
  }, [slug, status, kind, sort, params])

  useEffect(() => {
    void load()
  }, [load])

  // Debounced search: typing should filter without a request per keystroke.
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
    if (value === 'all' && key === 'kind') next.delete(key)
    else next.set(key, value)
    setParams(next)
  }

  // The project list from bootstrap renders the header instantly, before the
  // board request comes back — so the page never opens on a blank frame.
  const known = projects.find((p) => p.slug === slug)
  const project = data?.project ?? known

  if (error && !project) {
    return (
      <Layout narrow>
        <main className="page narrow">
          <ErrorNotice message={error} onRetry={load} />
          <p style={{ marginTop: '1rem' }}>
            <Link to="/" className="btn ghost">
              <ArrowLeft size={15} /> All projects
            </Link>
          </p>
        </main>
      </Layout>
    )
  }

  if (!project) return <Layout>{loading ? <Spinner /> : null}</Layout>

  const head = (
    <>
      {projects.length > 1 && (
        <Link to="/" className="btn ghost small back">
          <ArrowLeft size={15} /> All projects
        </Link>
      )}
      <div className="board-title">
        {project.emoji && (
          <span className="project-tile on-field" aria-hidden="true">
            {project.emoji}
          </span>
        )}
        <h1>{project.name}</h1>
      </div>
      {project.description && <p className="lead">{project.description}</p>}
      {project.repoUrl && (
        <div className="board-actions">
          <a className="btn small" href={project.repoUrl} target="_blank" rel="noopener noreferrer">
            <Github size={15} /> Source
          </a>
        </div>
      )}
    </>
  )

  return (
    <Layout head={head}>
      <main className="page">
        <div className="lift cta-pair">
          {project.acceptsBugs && <KindButton slug={slug} kind="bug" />}
          {project.acceptsIdeas && <KindButton slug={slug} kind="idea" />}
        </div>

        {!settings.publicBoard ? (
          <div className="after-lift">
            <EmptyState icon={Inbox} title="Reports are not shown publicly here">
                Your report goes straight to the team. You will not see other people’s.
            </EmptyState>
          </div>
        ) : (
          <>
            <div className="toolbar">
              <div className="segmented" role="group" aria-label="Filter by status">
                {BOARD_FILTERS.map((filter) => (
                  <button
                    key={filter.value}
                    type="button"
                    aria-pressed={status === filter.value}
                    onClick={() => setFilter('status', filter.value)}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>

              <div className="segmented" role="group" aria-label="Filter by type">
                {[
                  { value: 'all', label: 'Both' },
                  { value: 'bug', label: 'Problems' },
                  { value: 'idea', label: 'Ideas' },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={kind === option.value}
                    onClick={() => setFilter('kind', option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <label className="search">
                <Search size={17} />
                <input
                  type="search"
                  placeholder="Search…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Search reports"
                />
              </label>

              <select className="select" value={sort} onChange={(event) => setFilter('sort', event.target.value)} aria-label="Sort">
                <option value="top">Most wanted</option>
                <option value="new">Newest</option>
                <option value="old">Oldest</option>
              </select>
            </div>

            {loading && !data ? (
              <Spinner />
            ) : error ? (
              <ErrorNotice message={error} onRetry={load} />
            ) : data && data.reports.length > 0 ? (
              <div className="report-list">
                {data.reports.map((report) => (
                  <ReportCard key={report.id} report={report} voting={settings.voting} showNames={settings.showReporterNames} />
                ))}
              </div>
            ) : (
              <EmptyState icon={Inbox} title={params.get('q') ? 'Nothing matched that' : 'Nothing here yet'}>
                {params.get('q') ? 'Try a different word, or clear the search.' : 'Be the first to report something.'}
              </EmptyState>
            )}
          </>
        )}
      </main>
    </Layout>
  )
}

function KindButton({ slug, kind }: { slug: string; kind: 'bug' | 'idea' }) {
  const Icon = kind === 'bug' ? Bug : Lightbulb
  const copy = KIND_CTA[kind]
  return (
    <Link to={`/p/${slug}/new?kind=${kind}`} className={`cta ${kind}`}>
      <span className="cta-icon">
        <Icon size={24} />
      </span>
      <span>
        <span className="cta-title">{copy.title}</span>
        <span className="cta-blurb">{copy.blurb}</span>
      </span>
      <ArrowRight className="cta-go" size={22} aria-hidden="true" />
    </Link>
  )
}
