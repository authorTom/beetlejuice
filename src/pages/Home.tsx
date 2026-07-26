// The landing page: pick what you want to talk about.
//
// With exactly one project the choice is not a choice, so it is skipped
// entirely — a single-project instance should open straight onto its board.

import { Link, Navigate } from 'react-router-dom'
import { FolderOpen } from 'lucide-react'
import { useApp } from '../components/AppProvider'
import { EmptyState, Layout } from '../components/Layout'

export function Home() {
  const { settings, projects } = useApp()

  if (projects.length === 1) return <Navigate to={`/p/${projects[0].slug}`} replace />

  return (
    <Layout>
      <main className="page">
        <div className="hero">
          <h1>{settings.siteTitle}</h1>
          <p className="lead">{settings.tagline}</p>
        </div>

        {projects.length === 0 ? (
          <EmptyState icon={FolderOpen} title="Nothing to report on yet">
            No projects have been set up. If this is your instance, sign in and add one.
          </EmptyState>
        ) : (
          <>
            <h2 style={{ marginBottom: '0.9rem' }}>Which one?</h2>
            <div className="project-grid">
              {projects.map((project) => (
                <Link
                  key={project.id}
                  to={`/p/${project.slug}`}
                  className="project-card"
                  style={{ '--project-colour': project.colour } as React.CSSProperties}
                >
                  {project.emoji && <span className="project-emoji">{project.emoji}</span>}
                  <h3>{project.name}</h3>
                  {project.description && <p className="dim">{project.description}</p>}
                  <div className="dim" style={{ marginTop: 'auto', paddingTop: '0.5rem' }}>
                    {project.totalCount === 0
                      ? 'Be the first to say something'
                      : `${project.openCount} open · ${project.totalCount} total`}
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </main>
    </Layout>
  )
}
