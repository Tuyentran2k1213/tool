import { fail, str } from '../storage.mjs'
import { numericId } from '../providers/transport.mjs'
import { commentLimit, selectComments } from '../sources/thread-script.mjs'
import { hasRankedThreads, threadsFeed } from '../sources/ranked-threads.mjs'
import { nextCheck, POLICY } from './model.mjs'
import { dailyStyle } from '../../media-worker/reel-style.mjs'

export const dailyPostTime = (now) => nextCheck(now, { frequency: 'daily', time: '19:00' })
export function installDailyThreads(wid, input, repo, channels, db) {
  const source = repo.describe(repo.source(wid, input.sourceId)),
    page = channels.get(wid, str(input.accountId, 'Page', 64, true))
  if (!hasRankedThreads(source))
    fail(400, 'Chọn feed Threads có lượt tim hoặc cấu hình infominerKey cho từ khóa / @hồ sơ Threads.')
  if (page?.platform !== 'facebook_page') fail(400, 'Chọn Facebook Page trong workspace này.')
  const existing = db
    .prepare(
      "SELECT id FROM auto_recipes WHERE wid=? AND sourceId=? AND json_extract(spec,'$.media.minComments')=? AND json_extract(spec,'$.targets[0].accountId')=? AND json_array_length(spec,'$.targets')=1",
    )
    .get(wid, source.id, commentLimit.short, page.id)
  if (existing) return { id: existing.id, existing: true }
  const mode =
    numericId.test(page.config.pageId || '') && page.secretKeys.includes('accessToken')
      ? 'api'
      : 'manual'
  return repo.saveRecipe(wid, {
    name: ('Threads hằng ngày · ' + page.name + ' · ' + source.name).slice(0, 100),
    sourceId: source.id,
    enabled: input.runMode !== 'once',
    frequency: 'daily',
    time: input.time ?? '08:00',
    lookbackHours: 24,
    rank: input.rank ?? 'hot',
    itemsPerRun: 1,
    approval: 'review',
    aiProvider: input.useAgent === true ? 'agent' : 'none',
    rewriteAI: input.useAgent === true,
    dailyBudget: input.useAgent === true ? POLICY.recipeDefault : 0,
    targets: [{ accountId: page.id, format: 'reel', mode }],
    media: {
      screenMode: input.style?.screenMode ?? dailyStyle.screenMode,
      music: input.style?.music ?? dailyStyle.music,
      memes: input.style?.memes ?? dailyStyle.memes,
      aiOutro: input.useAgent === true && input.style?.aiOutro === true,
      outro: input.style?.outro ?? dailyStyle.outro,
      enabled: true,
      template: 'thread_comments',
      layout: 'white',
      narratorVoice: input.style?.narratorVoice,
      voiceMode: input.style?.voiceMode ?? 'rotate',
      commentVoices: input.style?.commentVoices,
      commentCount: input.style?.commentCount ?? commentLimit.long,
      minComments: commentLimit.short,
      commentOrder: 'reactions',
      backgroundMode: input.style?.backgroundMode ?? 'shuffle',
      backgroundGroup: input.style?.backgroundGroup ?? 'parkour',
      backgroundPreset: input.style?.backgroundPreset,
      backgroundPlaylist: input.style?.backgroundPlaylist,
      rightsConfirmed: true,
    },
  })
}
export async function qualifyingThreads(rows, spec, source, readReplies) {
  const maxRemotePosts = 3
  const sample = source.type === threadsFeed ? rows : rows.slice(0, maxRemotePosts)
  for (const row of sample) {
    const topic = row.body || row.title
    if (!topic?.trim()) continue
    const replies = row.rankedReplies ?? (await readReplies(row.url))
    const chosen = selectComments(topic, replies, spec.media.commentCount, 'reactions', 1)
    if (chosen.length >= spec.media.minComments) return [{ ...row, rankedReplies: chosen }]
  }
  return []
}
