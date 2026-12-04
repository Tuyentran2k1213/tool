import { UI } from './limits'
export type Id = string | number
export type Values = Record<string, string>
export interface User {
  id: Id
  name: string
  role: string
  email?: string
}
export interface Space {
  id: Id
  name: string
  role: string
}
export interface Session {
  user: User | null
  workspace: Space | null
  workspaces: Space[]
  bootstrap: boolean
}
export interface Account {
  id: Id
  name: string
  platform: string
  style: string
  url: string
  settings: Values
  secretKeys: string[]
}
export interface Platform {
  id: string
  name: string
  label?: string
  formats: ({ id: string; name: string } | string)[]
  automatic: string[]
  fields: { key: string; label: string; secret: boolean }[]
  guide: string
  url: string
}
export interface Target {
  id: Id
  accountId: Id
  format: string
  body?: string
  status: string
  detail?: string
  mode?: string
  mediaUrl?: string
  replyTo?: string
  committed?: boolean | number
  overrideBody?: string
  remoteUrl?: string
}
export interface Post {
  id: Id
  title: string
  body: string
  scheduledAt: string | null
  createdAt: string
  sourceUrl?: string
  targets: Target[]
}
export interface Device {
  installRoot?: string
  directories?: { windows: string; unix: string }
  id: Id
  name: string
  online: boolean
  pending?: boolean
  lastSeen: string | null
  platform?: string
  openClawVersion?: string
  aiWorker?: { engine: string; model: string; busy: boolean } | null
  accountIds?: Id[]
}
export interface State {
  schedulerEnabled?: boolean
  replyJobs?: (Target & { createdAt?: string | number })[]
  accounts: Account[]
  platforms: Platform[]
  posts: Post[]
  members: User[]
  styles: { id: Id; name: string; body: string }[]
  configs: { platform: string; secretKeys: string[]; style?: string }[]
  devices: Device[]
}
export const blank: State = {
  accounts: [],
  platforms: [],
  posts: [],
  members: [],
  styles: [],
  configs: [],
  devices: [],
}
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
import { t } from './i18n/vi'
let expectedWorkspace: Id | null = null
const unscoped = new Set([
  'session',
  'bootstrap',
  'login',
  'logout',
  'register',
  'workspace/select',
  'workspaces',
  'invites/accept',
])
const scopedHeaders = (path: string): Record<string, string> =>
  expectedWorkspace && !unscoped.has(path.split('?')[0])
    ? { 'X-Workspace-Id': String(expectedWorkspace) }
    : {}
export const SESSION_CHANGED = 'kenh-session-changed'
const UNAUTHORIZED = 401,
  CONFLICT = 409
function workspaceError(path: string, status: number) {
  if (!unscoped.has(path.split('?')[0]) && [UNAUTHORIZED, CONFLICT].includes(status))
    window.dispatchEvent(new Event(SESSION_CHANGED))
}
export async function request<T = Record<string, unknown>>(
  path: string,
  body?: unknown,
  method?: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    credentials: 'same-origin',
    signal,
    headers: {
      ...scopedHeaders(path),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    workspaceError(path, response.status)
    throw new ApiError(response.status, data.error || t.serverError)
  }
  if (path.split('?')[0] === 'session') expectedWorkspace = data.workspace?.id || null
  return data
}
export async function probeMedia(path: string) {
  if (!/^\/api\/media\/[\w-]+\/preview$/.test(path)) throw Error(t.invalidUrl)
  const response = await fetch(path, {
    method: 'HEAD',
    credentials: 'same-origin',
    headers: scopedHeaders('media'),
  })
  if (!response.ok) {
    workspaceError('media', response.status)
    throw new ApiError(response.status, t.serverError)
  }
  return response.headers.get('Content-Type') || ''
}
export async function upload(file: File) {
  const response = await fetch('/api/media', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      ...scopedHeaders('media'),
      'Content-Type': file.type || 'application/octet-stream',
      'X-Filename': encodeURIComponent(file.name),
    },
    body: file,
  })
  const data = await response.json()
  if (!response.ok) {
    workspaceError('media', response.status)
    throw new ApiError(response.status, data.error || t.uploadFailed)
  }
  return data as { url: string; name: string }
}
export function safeUrl(value?: string) {
  if (!value) return undefined
  try {
    const u = new URL(value)
    return ['https:', 'http:'].includes(u.protocol) ? u.href : undefined
  } catch {
    return undefined
  }
}
export function mediaLink(value?: string) {
  return value?.startsWith('local:')
    ? '/api/media/' + encodeURIComponent(value.slice('local:'.length))
    : safeUrl(value)
}
export function localInput(d: Date) {
  const local = new Date(d.getTime() - d.getTimezoneOffset() * UI.timeZoneUnitMs)
  return local.toISOString().slice(0, 16)
}
export const dayKey = (d: Date) => localInput(d).slice(0, 10)
export const dateLabel = (
  d: Date,
  opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
) => d.toLocaleString('vi-VN', opts)
export const equal = (a?: Id, b?: Id) => a != null && b != null && String(a) === String(b)
