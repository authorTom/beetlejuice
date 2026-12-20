// Add, edit, archive and delete the things people can report against.
//
// Archiving is offered first and deleting is guarded, because deleting a
// project takes every report filed against it — which is almost never what
// someone tidying up a list intends.

import { useCallback, useEffect, useState } from 'react'
import { Archive, ArchiveRestore, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { useApp } from '../../components/AppProvider'
import { EmptyState, ErrorNotice, Spinner } from '../../components/Layout'
import { Confirm, Modal } from '../../components/Modal'
import { useToast } from '../../components/Toast'
import type { Project } from '../../lib/types'

const PALETTE = ['#6366f1', '#12a150', '#2563eb', '#d97706', '#d6335a', '#0891b2', '#7c3aed', '#475569']

export function Projects() {
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Project | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Project | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const { reload } = useApp()

  const load = useCallback(async () => {
    try {
      const result = await api.adminProjects()
      setProjects(result.projects)
      setError('')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your projects.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function afterChange(message: string) {
    await load()
    await reload() // the public project list is cached in AppProvider
    toast(message)
  }

  async function toggleArchive(project: Project) {
    try {
      await api.updateProject(project.id, { archived: !project.archived })
      await afterChange(project.archived ? `${project.name} is live again` : `${project.name} archived`)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That did not save.', 'error')
    }
  }

  async function remove() {
    if (!deleting) return
    setBusy(true)
    try {
      await api.deleteProject(deleting.id)
      setDeleting(null)
      await afterChange('Project deleted')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete that.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-title">
        <h1>Projects</h1>
        <button type="button" className="btn primary" onClick={() => setEditing('new')}>
          <Plus size={18} aria-hidden="true" /> New project
        </button>
      </div>

      {error ? (
        <ErrorNotice message={error} onRetry={load} />
      ) : !projects ? (
        <Spinner />
      ) : projects.length === 0 ? (
        <EmptyState icon={Plus} title="No projects yet">
          Add one and people will be able to report against it straight away.
        </EmptyState>
      ) : (
        <div className="admin-list">
          {projects.map((project) => (
            <div key={project.id} className={`project-row ${project.archived ? 'archived' : ''}`}>
              <div className="project-tile" style={{ '--project-colour': project.colour } as React.CSSProperties} aria-hidden="true">
                {project.emoji || project.name.charAt(0).toUpperCase()}
              </div>

              <div style={{ minWidth: 0 }}>
                <div className="row wrap" style={{ gap: 'var(--space-xs)' }}>
                  <strong>{project.name}</strong>
                  {project.archived && <span className="badge status-declined">Archived</span>}
                  {!project.acceptsBugs && <span className="badge status-new">No problems</span>}
                  {!project.acceptsIdeas && <span className="badge status-new">No ideas</span>}
                </div>
                <div className="project-row-meta">
                  <span className="ref">/p/{project.slug}</span>
                  {project.description && <span>{project.description}</span>}
                </div>
                <div className="project-row-meta">
                  {project.openCount} open, {project.totalCount} total
                </div>
              </div>

              <div className="project-row-actions">
                <a className="icon-button" href={`/p/${project.slug}`} target="_blank" rel="noopener noreferrer" title="Open the public board" aria-label={`Open the public board for ${project.name}`}>
                  <ExternalLink size={17} />
                </a>
                <button type="button" className="btn small" onClick={() => setEditing(project)}>
                  <Pencil size={15} aria-hidden="true" /> Edit
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => toggleArchive(project)}
                  title={project.archived ? 'Make live again' : 'Hide from the public list'}
                  aria-label={project.archived ? `Make ${project.name} live again` : `Archive ${project.name}`}
                >
                  {project.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}
                </button>
                <button type="button" className="icon-button" onClick={() => setDeleting(project)} title="Delete" aria-label={`Delete ${project.name}`}>
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <ProjectDialog
          project={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async (message) => {
            setEditing(null)
            await afterChange(message)
          }}
        />
      )}

      {deleting && (
        <Confirm
          title={`Delete ${deleting.name}?`}
          message={
            deleting.totalCount > 0 ? (
              <>
                This will permanently delete <strong>{deleting.totalCount} report{deleting.totalCount === 1 ? '' : 's'}</strong> and any
                screenshots attached to them. To take the project off the public list without losing anything, archive it instead.
              </>
            ) : (
              'This project has no reports, so nothing else will be lost.'
            )
          }
          onConfirm={remove}
          onClose={() => setDeleting(null)}
          busy={busy}
        />
      )}
    </>
  )
}

function ProjectDialog({
  project,
  onClose,
  onSaved,
}: {
  project: Project | null
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [name, setName] = useState(project?.name ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [repoUrl, setRepoUrl] = useState(project?.repoUrl ?? '')
  const [emoji, setEmoji] = useState(project?.emoji ?? '')
  const [colour, setColour] = useState(project?.colour ?? PALETTE[0])
  const [acceptsBugs, setAcceptsBugs] = useState(project?.acceptsBugs ?? true)
  const [acceptsIdeas, setAcceptsIdeas] = useState(project?.acceptsIdeas ?? true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return setError('Give the project a name.')

    setBusy(true)
    setError('')
    const body = { name: name.trim(), description, repoUrl, emoji, colour, acceptsBugs, acceptsIdeas }
    try {
      if (project) {
        await api.updateProject(project.id, body)
        onSaved(`${name} saved`)
      } else {
        await api.createProject(body)
        onSaved(`${name} added`)
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save that.')
      setBusy(false)
    }
  }

  return (
    <Modal
      title={project ? 'Edit project' : 'New project'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : project ? 'Save changes' : 'Add project'}
          </button>
        </>
      }
    >
      <form className="stack" onSubmit={save}>
        <div className="field-group">
          <label htmlFor="p-name">Name</label>
          <input id="p-name" className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoFocus required />
        </div>

        <div className="field-group">
          <label htmlFor="p-desc">One-line description <span className="optional">(optional)</span></label>
          <input
            id="p-desc"
            className="input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What it is, in the words your users would use"
            maxLength={300}
          />
        </div>

        <div className="field-group">
          <label htmlFor="p-repo">Repository link <span className="optional">(optional)</span></label>
          <input
            id="p-repo"
            className="input"
            value={repoUrl}
            onChange={(event) => setRepoUrl(event.target.value)}
            placeholder="https://github.com/you/project"
            maxLength={300}
          />
        </div>

        <div className="row" style={{ gap: 'var(--space-lg)', alignItems: 'flex-start' }}>
          <div className="field-group" style={{ width: '6rem' }}>
            <label htmlFor="p-emoji">Icon</label>
            <input
              id="p-emoji"
              className="input"
              value={emoji}
              onChange={(event) => setEmoji(event.target.value)}
              maxLength={8}
              style={{ textAlign: 'center', fontSize: 'var(--text-xl)' }}
            />
          </div>
          <div className="field-group" style={{ flex: 1 }}>
            <span className="label">Colour</span>
            <div className="colour-picker">
              {PALETTE.map((value) => (
                <button
                  key={value}
                  type="button"
                  className="colour-dot"
                  style={{ background: value }}
                  aria-pressed={colour === value}
                  aria-label={`Use ${value}`}
                  onClick={() => setColour(value)}
                />
              ))}
            </div>
          </div>
        </div>

        <label className="checkbox">
          <input type="checkbox" checked={acceptsBugs} onChange={(event) => setAcceptsBugs(event.target.checked)} />
          <span className="checkbox-text">
            <strong>Accept problem reports</strong>
            <span className="dim">People can tell you when something is broken.</span>
          </span>
        </label>

        <label className="checkbox">
          <input type="checkbox" checked={acceptsIdeas} onChange={(event) => setAcceptsIdeas(event.target.checked)} />
          <span className="checkbox-text">
            <strong>Accept ideas</strong>
            <span className="dim">People can suggest things they would like added.</span>
          </span>
        </label>

        {error && <div className="notice error">{error}</div>}
      </form>
    </Modal>
  )
}
