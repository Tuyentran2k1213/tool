import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fail } from '../storage.mjs'
import { LIMIT } from '../policy.mjs'
import { defaultHeight } from '../media-pipeline.mjs'
import { isImport, parsePostLink, platformOf, linkPlatforms } from '../sources/conversation-links.mjs'
import { parseReplies, selectComments } from '../sources/thread-script.mjs'
import { draftReelOutro, translateCues } from './ai.mjs'
import { readVietnameseSrt } from './subtitles.mjs'
import { chooseMusic } from '../../media-worker/reel-style.mjs'

export async function renderMedia({ ai, ctx, item, source, media, deps, created }) {
  const options = ctx.recipe.media
  if (!options.enabled) return { mediaUrl: '', subtitleUrl: '', mime: '' }
  const { wid, signal } = ctx
  const dir = await mkdtemp(join(tmpdir(), 'kenh-render-'))
  async function resolveInput(localId, url, expectedMime, name) {
    if (localId && [item.externalId, item.url].includes(options.originalFor)) {
      const f = media.get(wid, localId)
      if (!f) fail(404, 'Tệp gốc của bài đã bị xóa.')
      return f
    }
    if (name === 'original' && platformOf(source.type) === 'youtube') {
      const { id } = parsePostLink(item.url, 'youtube')
      return deps.downloadYouTube({ id, height: options.youtubeHeight || defaultHeight, dir, signal })
    }
    let allowedHosts
    if (
      name === 'original' &&
      ['facebook_page', 'facebook_link'].includes(source.type) &&
      item.facebookVideoId
    ) {
      const remote = await ctx.facebookVideo(item.facebookVideoId)
      url = remote.url
      allowedHosts = remote.allowedHosts
      expectedMime = 'video/mp4'
    } else {
      if (!url || !['publisher_rss', 'publisher_json', 'douyin_feed'].includes(source.type))
        fail(400, 'Bài thiếu tệp gốc được cấp phép. Gắn tệp với ID bài hoặc dùng feed của chủ kênh.')
      allowedHosts = [new URL(source.locator).hostname, ...(source.settings.allowedMediaHosts || [])]
    }
    const filename = join(dir, name)
    const downloaded = await deps.downloadPublisherMedia({
      url,
      destination: filename,
      expectedMime,
      allowedHosts,
      maxBytes: LIMIT.mediaFileBytes,
      signal,
    })
    return { filename, ...downloaded }
  }
  async function save(path, name, mime) {
    const f = await media.importFile(wid, path, name, mime, ctx.stage)
    created.push(f.id)
    return f.url
  }
  try {
    if (options.template === 'thread_comments') {
      const background = options.backgroundMode
        ? ctx.pickBackground()
        : media.get(wid, options.backgroundId)
      if (!background) fail(404, 'Video nền đã bị xóa.')
      const replies = isImport(source.type)
        ? parseReplies(source.settings.comments)
        : (item.rankedReplies ?? (await ctx.replies(item.externalId)))
      const pid = isImport(source.type)
        ? parsePostLink(source.locator, undefined, true).platform
        : platformOf(source.type)
      const topic = pid === 'youtube' ? item.title : item.body || item.title
      const rows = selectComments(
        topic,
        replies,
        options.commentCount,
        options.commentOrder,
        options.minComments ? 1 : undefined,
      )
      if (rows.length < (options.minComments || 0))
        fail(400, 'Chưa đủ 10 bình luận có lượt tim để dựng Reel.')
      const blocks = [topic, ...rows.map((r) => r.text)]
      const sticker = options.stickerId ? media.get(wid, options.stickerId) : null
      if (options.stickerId && !sticker) fail(404, 'Ảnh nhãn dán đã bị xóa.')
      const outputPath = join(dir, 'thread.mp4'),
        subtitlePath = join(dir, 'thread.srt')
      const outro =
          item.reelOutro ??
          (options.aiOutro && ctx.recipe.aiProvider !== 'none'
            ? await draftReelOutro(ai, ctx, topic, rows)
            : (options.outro ?? '')),
        music = chooseMusic(options.music, ctx.runId)
      const screenRows = [{ url: item.url, text: topic, screenshotUrl: item.screenshotUrl }, ...rows]
      const shouldCapture = pid === 'threads' && ['prefer', 'required'].includes(options.screenMode)
      const screenshots = shouldCapture
        ? await deps.captureThreadScreens({
            rows: screenRows,
            root: item.url,
            dir,
            mode: options.screenMode,
            source,
            download: deps.downloadPublisherMedia,
            signal,
          })
        : []
      const result = await deps.runCommentReel({
        screenshots,
        music,
        memes: options.memes,
        outro,
        brand: ctx.brand,
        sourcePath: background.filename,
        outputPath,
        blocks,
        metadata: [{}, ...rows.map(({ author, score }) => ({ author, score }))],
        platform:
          isImport(source.type) && pid === 'facebook' ? 'Facebook' : linkPlatforms[pid] || 'Threads',
        layout: options.layout,
        voiceMode: options.voiceMode,
        narratorVoice: options.narratorVoice,
        commentVoices: options.commentVoices,
        voiceSeed: ctx.runId,
        stickerPath: sticker?.filename,
        signal,
        shorts: ctx.recipe.targets.some((t) => t.format === 'shorts'),
      })
      await writeFile(subtitlePath, result.srt)
      return {
        mediaUrl: await save(outputPath, 'thread.mp4', 'video/mp4'),
        subtitleUrl: await save(subtitlePath, 'thread.srt', 'application/x-subrip'),
        mime: 'video/mp4',
        transcript: [...blocks, ...(outro ? [outro] : [])].join('\n'),
        reelStyle: {
          outro,
          music,
          screenMode: options.screenMode || 'cards',
          speakerPlan: result.speakerPlan,
          captured: screenshots.filter(Boolean).length,
          total: screenRows.length,
        },
        rankedCommentCount: options.minComments ? rows.length : undefined,
        backgroundCredit: background.credit,
        backgroundLabel: background.label,
      }
    }
    const input = await resolveInput(
      options.originalId,
      item.mediaUrl || item.imageUrl,
      item.mediaMime || '',
      'original',
    )
    const image = input.mime.startsWith('image/')
    if (!image && !input.mime.startsWith('video/')) fail(400, 'Tệp nguồn cần là ảnh hoặc video.')
    if (image && (options.audioMode !== 'original' || options.burnSubtitles))
      fail(400, 'Nguồn là ảnh. Kiểm tra lại tùy chọn âm thanh và phụ đề.')
    let cues = [],
      stemPath
    if (options.burnSubtitles || options.audioMode !== 'original') {
      const supplied =
        options.vietnameseSrt && [item.externalId, item.url].includes(options.originalFor)
          ? { cues: readVietnameseSrt(options.vietnameseSrt), language: 'vi' }
          : null
      if (options.captionsOnly && !supplied && !item.cues?.length)
        fail(400, 'Nguồn thiếu phụ đề có mốc thời gian. Đã tắt AI nhận diện giọng nói.')
      const transcript =
        supplied ||
        (item.cues?.length
          ? { cues: item.cues, language: item.transcriptLanguage || options.language }
          : await deps.transcribeMedia({
              sourcePath: input.filename,
              language: options.language === 'auto' ? undefined : options.language,
              signal,
            }))
      cues = await translateCues(ai, ctx, transcript.cues, transcript.language)
    }
    if (options.audioMode === 'stem')
      stemPath = (await resolveInput(options.stemId, item.stemUrl, '', 'stem')).filename
    const name = image ? 'output.png' : 'output.mp4',
      outputPath = join(dir, name)
    signal.throwIfAborted()
    const result = await deps.runMediaJob({
      sourcePath: input.filename,
      outputPath,
      stemPath,
      options: {
        audioMode: options.audioMode,
        voice: options.voice,
        burnSubtitles: options.burnSubtitles,
        cleanup: options.cleanup,
        cues,
        image,
      },
      signal,
    })
    const mediaUrl = await save(outputPath, name, result.mime)
    let subtitleUrl = ''
    if (result.srt) {
      const p = join(dir, 'vi.srt')
      await writeFile(p, result.srt)
      subtitleUrl = await save(p, 'vi.srt', 'application/x-subrip')
    }
    return { mediaUrl, subtitleUrl, mime: result.mime, transcript: cues.map((c) => c.text).join(' ') }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
