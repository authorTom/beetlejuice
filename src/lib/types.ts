// The shapes the API returns. Kept by hand rather than generated: the surface
// is small, and a hand-written type is a better description of intent than a
// derived one.

export type Kind = 'bug' | 'idea'
export type Status = 'new' | 'planned' | 'in_progress' | 'done' | 'declined'

export interface Settings {
  siteTitle: string
  tagline: string
  publicBoard: boolean
  voting: boolean
  requireEmail: boolean
  showReporterNames: boolean
  thanksMessage: string
}

export interface Project {
  id: string
  slug: string
  name: string
  description: string
  repoUrl: string
  colour: string
  emoji: string
  acceptsBugs: boolean
  acceptsIdeas: boolean
  archived: boolean
  openCount: number
  totalCount: number
}

export interface ProjectRef {
  slug: string
  name: string
  colour: string
  emoji: string
}

export interface Attachment {
  id: string
  filename: string
  mime: string
  size: number
  url: string
}

export interface Report {
  id: string
  ref: number
  kind: Kind
  title: string
  body: string
  expected: string
  status: Status
  pinned: boolean
  votes: number
  voted: boolean
  reporterName: string
  createdAt: string
  updatedAt: string
  project?: ProjectRef
  attachments: Attachment[]
}

/** Everything in Report, plus the fields only an administrator may see. */
export interface AdminReportItem extends Report {
  hidden: boolean
  reporterEmail: string
  submitterHash: string
  projectId: string
  clientInfo: {
    userAgent?: string
    screen?: string
    language?: string
    url?: string
    timezone?: string
  }
}

export interface ReportEvent {
  id: string
  type: 'created' | 'status' | 'reply' | 'note'
  body: string
  fromStatus: string
  toStatus: string
  visibility: 'public' | 'private'
  author: string
  createdAt: string
}

export interface Bootstrap {
  settings: Settings
  projects: Project[]
  limits: { maxMb: number; maxFiles: number }
}

export interface AdminUser {
  id: string
  email: string
  name: string
}

export interface Overview {
  byStatus: Record<Status, number>
  byKind: Record<Kind, number>
  hidden: number
  thisWeek: number
  projects: number
}
