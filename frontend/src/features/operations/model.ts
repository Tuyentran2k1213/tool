import { request, dateLabel, type Id } from '../../api'
import { opsText } from '../../i18n/operations'
export const JOB_STATUSES = [
  'scheduled',
  'sending',
  'awaiting_manual',
  'needs_review',
  'failed',
  'published',
  'cancelled',
] as const
export const MIN_NOTE_LENGTH = 8
export const MAX_NOTE_LENGTH = 500
export const MAX_REMOTE_LENGTH = 500
export type JobAction = 'cancel' | 'retry' | 'reconcile'
export interface Operation {
  id: string
  accountId: Id
  platform: string
  format: string
  mode: string
  title: string
  revision: number
  status: string
  detail: string
  remoteId: string
  attempts: number
  scheduledAt: number | string | null
  nextAt: number | string | null
  updatedAt: number | string | null
  committed: boolean | number
}
export interface JobEvent {
  status: string
  detail: string
  at: number
  actorName?: string
  kind: string
}
export interface HistoryResult {
  events: JobEvent[]
  truncated: boolean
}
export interface OperationsPage {
  items: Operation[]
  nextCursor: string | null
}
export function fetchOperations(status: string, accountId: string, cursor: string) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ status, accountId, cursor })) if (v) params.set(k, v)
  return request<OperationsPage>('operations' + (params.size ? '?' + params : ''))
}
export function supportsAction(job: Pick<Operation, 'status' | 'committed'>, action: JobAction) {
  if (action === 'reconcile') return job.status === 'needs_review'
  if (job.committed) return false
  return action === 'retry'
    ? job.status === 'failed'
    : ['scheduled', 'awaiting_manual', 'failed'].includes(job.status)
}
export function timeLabel(value: number | string | null) {
  if (value == null || value === '') return opsText.noDate
  const d = new Date(value)
  return Number.isFinite(d.getTime()) ? dateLabel(d) : opsText.noDate
}
export type Decision = 'published' | 'not_published'
export interface Validation {
  decision: Decision | ''
  note: string
  verified: boolean
  admin: boolean
}
export function canVerify({ decision, note, verified, admin }: Validation) {
  return (
    verified &&
    note.trim().length >= MIN_NOTE_LENGTH &&
    note.trim().length <= MAX_NOTE_LENGTH &&
    (decision === 'published' || (decision === 'not_published' && admin))
  )
}
