import type { Run } from '../automation/model'
export type Rule = {
  recipeId: string
  reviewerId: string
  topic: string
  keywords: string[]
  times: string[]
  maxHours: number
  active: boolean
  rev: number
}
export type Draft = Run & {
  reviewerId: string
  topic: string
  rev: number
  plannedAt: number | null
  publishedAt: string
  reason: 'ready' | 'waiting' | 'expired' | 'duplicate'
}
export type PlanState = {
  rules: Rule[]
  agenda: { at: number; day: string; recipeId: string; topic: string; title: string; status: string }[]
  recipes: { id: string; name: string }[]
  drafts: Draft[]
  history: { id: string; topic: string; title: string; plannedAt: number; postId: string }[]
}
export const stamp = (at: number | string) =>
  new Date(at).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
export const ticket = (d: Draft) => ({ id: d.id, at: d.plannedAt, rev: d.rev, updatedAt: d.updatedAt })
