// The landing page: pick what you want to talk about.
//
// With exactly one project the choice is not a choice, so it is skipped
// entirely — a single-project instance should open straight onto its board.

import { Link, Navigate } from 'react-router-dom'
import { ChevronRight, FolderOpen } from 'lucide-react'
import { useApp } from '../components/AppProvider'
import { EmptyState, Layout } from '../components/Layout'

export function Home() {
  const { settings, projects } = useApp()

  if (projects.length === 1) return <Navigate to={`/p/${projects[0].slug}`} replace />

  return (
    <Layout
      head={
        <>
          <h1>{settings.siteTitle}</h1>
          <p className="lead">{settings.tagline}</p>
        </>
      }
    >
      <main className="page">
        {projects.length === 0 ? (
          <div className="lift card">
            <EmptyState icon={FolderOpen} title="Nothing to report on yet">
              No projects have been set up. If this is your instance, sign in and add one.
            </EmptyState>
          </div>
        ) : (
          <section className="lift card directory" aria-labelledby="which-one">
            <div className="directory-head">
              <h2 id="which-one">Which one?</h2>
            </div>
            <ul className="project-list">
              {projects.map((project) => (
                <li key={project.id}>
                  <Link
                    to={`/p/${project.slug}`}
                    className="project-link"
                    style={{ '--project-colour': project.colour } as React.CSSProperties}
                  >
                    <span className="project-tile" aria-hidden="true">
                      {project.emoji || project.name.charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <h3 className="project-name">{project.name}</h3>
                      {project.description && <span className="project-desc">{project.description}</span>}
                    </div>
                    <span className="project-count">
                      {project.totalCount === 0
                        ? 'Be the first to say something'
                        : `${project.openCount} open, ${project.totalCount} total`}
                    </span>
                    <ChevronRight className="project-go" size={20} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </Layout>
  )
}
