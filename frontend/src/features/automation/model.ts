import type { Id, State, Values } from '../../api'
import { formatName } from '../../i18n/vi'
export type Rank = 'latest' | 'hot' | 'oldest' | 'random'
export type Frequency = 'daily' | 'interval' | 'watch'
export type TargetMode = 'api' | 'manual'
export interface SourceType {
  id: string
  label: string
  locatorLabel?: string
  secretKeys?: string[]
  ranking?: Rank[]
  available?: boolean
  guide?: string
  url?: string
  fields?: { key: string; label: string; secret?: boolean }[]
}
export interface Source {
  id: string
  name: string
  type: string
  locator: string
  settings: Record<string, string | number>
  secretKeys: string[]
  rankedThreads?: boolean
}
export interface Provider {
  id: string
  name: string
  local: boolean
  needsKey: boolean
}
export interface ProviderConfig {
  provider: string
  model: string
  limit: number
  deviceId?: string
  engine?: string
  hasKey: boolean
  usedToday: number
  inputTokens?: number
  outputTokens?: number
}
export interface RecipeTarget {
  accountId: Id
  format: string
  mode: TargetMode
  instruction: string
  keywords?: string
  sourceTags?: string
  outputTags?: string
}
export interface Cleanup {
  mode: 'delogo' | 'crop'
  x: number
  y: number
  w: number
  h: number
}
export interface BackgroundPreset {
  id: string
  group: string
  label: string
  source: string
  author: string
  license: string
  licenseUrl: string
  duration: number
}
export interface ReelStyle {
  backgroundMode?: 'upload' | 'fixed' | 'shuffle' | 'sequence'
  backgroundPreset?: string
  backgroundGroup?: string
  backgroundPlaylist?: string[]
  voiceMode?: 'rotate' | 'single' | 'silent' | 'random'
  narratorVoice?: string
  commentVoices?: string[]
  commentCount?: number
  screenMode?: 'cards' | 'prefer' | 'required'
  music?: string
  memes?: boolean
  aiOutro?: boolean
  outro?: string
}
export interface StyleCatalog {
  defaults: ReelStyle
  endings: string[]
  tracks: Record<string, string>
}
export interface MediaSettings extends ReelStyle {
  template?: 'original' | 'thread_comments'
  layout?: 'white' | 'framed' | 'classic'
  captionMode?: 'vietnamese' | 'original'
  captionsOnly?: boolean
  youtubeHeight?: number
  vietnameseSrt?: string
  stickerId?: string
  minComments?: number
  commentOrder?: 'source' | 'reactions'
  backgroundId?: string
  enabled: boolean
  audioMode: 'original' | 'duck' | 'replace' | 'stem'
  voice: string
  burnSubtitles: boolean
  cleanup?: Cleanup
  language: 'auto' | 'en' | 'zh' | 'vi'
  rightsConfirmed: boolean
  originalId?: string
  stemId?: string
  originalFor?: string
}
export interface Recipe {
  id: string
  name: string
  sourceId: string
  enabled: boolean
  frequency: Frequency
  time: string
  intervalMinutes: number
  lookbackHours: number
  rank: Rank
  itemsPerRun: number
  dailyBudget: number
  aiProvider: string
  rewriteAI?: boolean
  approval: 'review' | 'auto'
  timing?: 'delay' | 'account_slots'
  delayMinutes: number
  targets: RecipeTarget[]
  media: MediaSettings
  nextAt?: string | number
  lastStatus?: string
  lastDetail?: string
}
export interface Output {
  reelStyle?: {
    outro: string
    music: string
    screenMode: string
    captured: number
    total: number
    speakerPlan?: string[]
  }
  rankedCommentCount?: number
  backgroundLabel?: string
  scheduledAt?: string
  postId?: string
  accountId: Id
  format?: string
  body?: string
  text?: string
  title?: string
  mediaUrl?: string
}
export interface Run {
  suggestedAt?: number
  planned?: boolean
  outdated?: boolean
  id: string
  recipeId: string
  title?: string
  status: string
  createdAt: string | number
  updatedAt?: string | number
  sourceUrl?: string
  body?: string
  detail?: string
  error?: string
  aiCalls?: number
  targets?: Output[]
  mediaUrl?: string
  subtitleUrl?: string
  postId?: string
}
export interface Poll {
  id: string
  recipeId: string
  status: string
  detail: string
  createdAt: number | string
  finishedAt?: number | string
}
export interface AutomationState {
  reelStudio?: StyleCatalog
  backgrounds?: BackgroundPreset[]
  polls: Poll[]
  sources: Source[]
  recipes: Recipe[]
  runs: Run[]
  sourceTypes: SourceType[]
  aiProviders: Provider[]
  aiConfigs: ProviderConfig[]
  capabilities: {
    ffmpeg: boolean
    asr: boolean
    tts: boolean
    voices?: string[]
    voiceSamples?: string[]
  }
}
export const emptyAutomation: AutomationState = {
  polls: [],
  sources: [],
  recipes: [],
  runs: [],
  sourceTypes: [],
  aiProviders: [],
  aiConfigs: [],
  capabilities: { ffmpeg: false, asr: false, tts: false },
}
export function getFormats(state: State, platform: string) {
  return (state.platforms.find((p) => p.id === platform)?.formats || [])
    .map((f) => (typeof f === 'string' ? { id: f, name: formatName(f) } : f))
    .filter((f) => !['comment', 'reply'].includes(f.id))
}
export const initialMedia = (): MediaSettings => ({
  enabled: false,
  template: 'original',
  layout: 'white',
  voiceMode: 'rotate',
  commentCount: 10,
  commentOrder: 'source',
  audioMode: 'original',
  voice: 'hai_dang',
  burnSubtitles: false,
  captionMode: 'vietnamese',
  captionsOnly: true,
  youtubeHeight: 720,
  language: 'auto',
  rightsConfirmed: false,
})
export const newRecipe = (sourceId: string): Omit<Recipe, 'id'> => ({
  name: '',
  sourceId,
  enabled: false,
  frequency: 'daily',
  time: '09:00',
  intervalMinutes: 60,
  lookbackHours: 24,
  rank: 'latest',
  itemsPerRun: 1,
  dailyBudget: 5,
  aiProvider: 'none',
  rewriteAI: true,
  approval: 'review',
  timing: 'delay',
  delayMinutes: 10,
  targets: [],
  media: initialMedia(),
})
export const dateOrBlank = (v?: string | number) => (v ? new Date(v).toLocaleString('vi-VN') : '')
export const attrsToValues = (obj: Source['settings']): Values =>
  Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, String(v)]))
