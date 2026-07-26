// Thin fetch wrapper. Every call is same-origin and carries the session cookie,
// so there is no token plumbing here — just error normalisation, so that every
// caller can rely on a thrown Error with a message worth showing someone.

import type {
  AdminReportItem,
  AdminUser,
  Bootstrap,
  Overview,
  Project,
  Report,
  ReportEvent,
  Settings,
  Status,
} from './types'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      credentials: 'same-origin',
      ...options,
      headers: {
        // FormData sets its own multipart boundary; setting Content-Type here
        // would overwrite it and the upload would arrive unparseable.
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...options.headers,
      },
    })
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0)
  }

  if (res.status === 204) return undefined as T

  const text = await res.text()
  let data: unknown
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    throw new ApiError('The server sent something unexpected.', res.status)
  }

  if (!res.ok) {
    const message = (data as { error?: string })?.error || 'Something went wrong.'
    throw new ApiError(message, res.status)
  }
  return data as T
}

const get = <T,>(path: string) => request<T>(path)
const post = <T,>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {}) })
const patch = <T,>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) })
const del = <T,>(path: string) => request<T>(path, { method: 'DELETE' })

export const api = {
  // --- Public ---------------------------------------------------------------
  bootstrap: () => get<Bootstrap>('/api/public/bootstrap'),

  board: (slug: string, params: Record<string, string> = {}) =>
    get<{ project: Project; reports: Report[] }>(`/api/public/projects/${encodeURIComponent(slug)}?${new URLSearchParams(params)}`),

  report: (ref: number | string, token?: string) =>
    get<{ report: Report; events: ReportEvent[] }>(
      `/api/public/reports/${encodeURIComponent(String(ref))}${token ? `?t=${encodeURIComponent(token)}` : ''}`,
    ),

  similar: (slug: string, q: string) =>
    get<{ reports: Report[] }>(`/api/public/similar?project=${encodeURIComponent(slug)}&q=${encodeURIComponent(q)}`),

  submit: (form: FormData) => post<{ ok: boolean; ref: number; token: string }>('/api/public/reports', form),

  vote: (id: string) => post<{ voted: boolean; votes: number }>(`/api/public/reports/${id}/vote`),

  // --- Auth -----------------------------------------------------------------
  authState: () => get<{ firstRun: boolean; user: AdminUser | null }>('/api/auth/state'),
  setup: (body: { email: string; name: string; password: string }) => post<{ user: AdminUser }>('/api/auth/setup', body),
  login: (body: { email: string; password: string }) => post<{ user: AdminUser }>('/api/auth/login', body),
  logout: () => post<{ ok: boolean }>('/api/auth/logout'),
  changePassword: (body: { currentPassword: string; newPassword: string }) => post<{ ok: boolean }>('/api/auth/password', body),

  // --- Admin ----------------------------------------------------------------
  overview: () => get<Overview>('/api/admin/overview'),

  adminReports: (params: Record<string, string> = {}) =>
    get<{ reports: AdminReportItem[] }>(`/api/admin/reports?${new URLSearchParams(params)}`),

  adminReport: (id: string) => get<{ report: AdminReportItem; events: ReportEvent[] }>(`/api/admin/reports/${id}`),

  updateReport: (id: string, body: Partial<{ status: Status; statusNote: string; pinned: boolean; hidden: boolean; title: string; projectId: string; kind: string }>) =>
    patch<{ report: AdminReportItem }>(`/api/admin/reports/${id}`, body),

  addEvent: (id: string, body: { body: string; visibility: 'public' | 'private' }) =>
    post<{ event: ReportEvent }>(`/api/admin/reports/${id}/events`, body),

  deleteReport: (id: string) => del<{ ok: boolean }>(`/api/admin/reports/${id}`),

  adminProjects: () => get<{ projects: Project[] }>('/api/admin/projects'),
  createProject: (body: Partial<Project>) => post<{ project: Project }>('/api/admin/projects', body),
  updateProject: (id: string, body: Partial<Project>) => patch<{ project: Project }>(`/api/admin/projects/${id}`, body),
  deleteProject: (id: string) => del<{ ok: boolean }>(`/api/admin/projects/${id}`),

  adminSettings: () => get<{ settings: Settings }>('/api/admin/settings'),
  updateSettings: (body: Partial<Settings>) => patch<{ settings: Settings }>('/api/admin/settings', body),
}
