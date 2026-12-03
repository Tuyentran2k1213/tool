export const backgroundHash = '#automation/backgrounds'
export const dailyThreadsHash = '#automation/daily-threads'
export type GuideTab = 'recipes' | 'sources' | 'runs' | 'backgrounds' | 'daily'
export type SettingsPage = 'accounts' | 'styles' | 'members' | 'configs' | 'devices' | 'rules'
export type Page =
  'guide' | 'calendar' | 'library' | 'operations' | 'automation' | 'watch' | 'planner' | SettingsPage
export const contentPages: Page[] = [
  'calendar',
  'library',
  'planner',
  'watch',
  'automation',
  'operations',
  'rules',
  'guide',
]
export const managementPages: Page[] = ['accounts', 'styles', 'devices', 'members', 'configs']
export const pages = [...contentPages, ...managementPages]
export const roleKey = (role?: string) =>
  role === 'owner' ? 'owner' : role === 'admin' ? 'admin' : 'editor'
