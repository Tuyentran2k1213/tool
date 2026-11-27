import { equal, type State, type Account, type Target } from '../../api'
export interface Destination {
  accountId: string
  enabled: boolean
  format: string
  mode: 'manual' | 'api'
  override: string
  mediaUrl: string
  replyTo: string
}
export function formatOptions(state: State, platform: string) {
  return (state.platforms.find((p) => p.id === platform)?.formats || []).map((f) =>
    typeof f === 'string' ? { id: f, name: f } : f,
  )
}
export function editTarget(state: State, a: Account, old?: Target, postBody = ''): Destination {
  const first = formatOptions(state, a.platform)[0]?.id || 'text'
  return {
    accountId: String(a.id),
    enabled: !!old,
    format: old?.format || first,
    mode: old?.mode === 'api' ? 'api' : 'manual',
    override: old?.overrideBody ?? (old?.body && old.body !== postBody ? old.body : ''),
    mediaUrl: old?.mediaUrl || '',
    replyTo: old?.replyTo || '',
  }
}
export function buildTargets(state: State, targets: Destination[], commonMedia: string) {
  return targets
    .filter((x) => x.enabled)
    .map((x) => ({
      accountId: state.accounts.find((a) => equal(a.id, x.accountId))!.id,
      format: x.format,
      mode: x.mode,
      body: x.override.trim(),
      mediaUrl: x.mediaUrl || commonMedia,
      replyTo: x.replyTo.trim(),
    }))
}
export function renderPreview(
  state: State,
  account: Account,
  title: string,
  body: string,
  override: string,
) {
  if (override) return override
  const key = account.style || state.configs.find((c) => c.platform === account.platform)?.style || ''
  const template = state.styles.find((s) => equal(s.id, key))?.body || key
  if (!template) return body
  const values: Record<string, string> = {
    title,
    body,
    account: account.name,
    platform: account.platform,
  }
  const rendered = template.replace(/\{(title|body|account|platform)\}/g, (_, v) => values[v])
  return template.includes('{body}') ? rendered : [body, rendered].filter(Boolean).join('\n\n')
}
