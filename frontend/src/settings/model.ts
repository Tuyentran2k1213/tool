import { z } from 'zod'
import { t } from '../i18n/vi'
import { settingsText as m } from '../i18n/settings'
import { roleKey } from '../shared/view'
import type { Id, Platform, State } from '../api'

export const limit = {
  name: 100,
  platform: 60,
  device: 80,
  body: 6000,
  secret: 24000,
  key: 64,
  days: 365,
} as const
export const required = (max: number) => z.string().trim().min(1, t.required).max(max, m.tooLong)
export const urlField = z
  .string()
  .trim()
  .refine((value) => {
    if (!value) return true
    try {
      const url = new URL(value)
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
    } catch {
      return false
    }
  }, t.invalidUrl)
export const roleLabel = (role?: string) => t[roleKey(role)]
export const oauthPlatforms = new Set(['youtube', 'facebook_page', 'threads', 'x'])
export const reservedPublic = new Set(['oauthSubject', 'oauthExpiresAt', 'paused'])
export const accountOnlyKeys = new Set(['accessToken', 'refreshToken', 'botToken', 'webhookSecret'])
export const reservedKeys = new Set(['__proto__', 'constructor', 'prototype', 'toString'])
export const sensitiveName = /(?:secret|token|password|credential|private.?key|api.?key)/i
export const errorText = (err: unknown) => (err instanceof Error ? err.message : t.serverError)
export type SettingChange = Record<string, string | null>
export type FormValues = Record<string, unknown>
export type FieldMeta = Pick<Platform['fields'][number], 'key' | 'label'>
export interface Extra {
  key: string
  value: string
  rowId: number
}
export interface FieldState {
  secret: boolean
  names: Set<string>
  initial: Record<string, string>
  changes: Record<string, string>
  removed: Set<string>
  extras: Extra[]
  forbidden?: Set<string>
}
export function edits(state: FieldState): SettingChange {
  const output: SettingChange = Object.create(null)
  const max = state.secret ? limit.secret : limit.body
  for (const key of state.names) {
    if (state.removed.has(key)) {
      output[key] = null
      continue
    }
    const value = state.changes[key]
    if (
      value === undefined ||
      (state.secret && !value.trim()) ||
      (!state.secret && value === state.initial[key])
    )
      continue
    if (value.length > max) throw Error(m.tooLong)
    output[key] = value
  }
  for (const row of state.extras) {
    const key = row.key.trim()
    if (!key && !row.value.trim()) continue
    if (!/^[a-zA-Z][\w.-]{0,63}$/.test(key) || reservedKeys.has(key)) throw Error(m.invalidKey)
    if (state.names.has(key) || Object.hasOwn(output, key)) throw Error(m.duplicateKey)
    if (state.forbidden?.has(key)) throw Error(state.secret ? m.accountOnlySecret : m.protectedField)
    if (!state.secret && sensitiveName.test(key)) throw Error(m.publicSecret)
    if (!row.value.trim()) throw Error(m.missingValue)
    if (row.value.length > max) throw Error(m.tooLong)
    output[key] = row.value
  }
  if (Object.keys(output).length > limit.key) throw Error(m.tooManyKeys)
  return output
}
export function formats(state: State): [string, string][] {
  return [
    ...new Map(
      state.platforms.flatMap((p) =>
        p.formats.map((f) => (typeof f === 'string' ? ([f, f] as const) : ([f.id, f.name] as const))),
      ),
    ),
  ]
}
export const asIds = (ids?: Id[]) => (ids || []).map(String)
export const read = (values: FormValues, k: string) => String(values[k] ?? '')
