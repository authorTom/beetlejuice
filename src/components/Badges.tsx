// Small labels for a report's kind and status, plus the coloured chip that
// says which project something belongs to.

import { Bug, Lightbulb } from 'lucide-react'
import { KIND_LABEL, STATUS_LABEL } from '../lib/labels'
import type { Kind, ProjectRef, Status } from '../lib/types'

export function KindBadge({ kind, withIcon = true }: { kind: Kind; withIcon?: boolean }) {
  const Icon = kind === 'bug' ? Bug : Lightbulb
  return (
    <span className={`badge kind-${kind}`}>
      {withIcon && <Icon size={12} strokeWidth={2.5} />}
      {KIND_LABEL[kind]}
    </span>
  )
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`badge status-${status}`}>
      <span className="dot" />
      {STATUS_LABEL[status]}
    </span>
  )
}

export function ProjectChip({ project }: { project: ProjectRef }) {
  return (
    <span className="project-chip">
      <span className="swatch" style={{ background: project.colour }} />
      {project.emoji ? `${project.emoji} ` : ''}
      {project.name}
    </span>
  )
}
