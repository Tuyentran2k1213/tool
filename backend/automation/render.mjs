import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fail } from '../storage.mjs'
import { LIMIT } from '../policy.mjs'
import { parseReplies, commentBlocks } from '../sources/thread-script.mjs'
import { translateCues } from './ai.mjs'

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
    if (!url || !['publisher_rss', 'publisher_json', 'douyin_feed'].includes(source.type))
      fail(400, 'Bài thiếu tệp gốc được cấp phép. Gắn tệp với ID bài hoặc dùng feed của chủ kênh.')
    const filename = join(dir, name),
      allowedHosts = [new URL(source.locator).hostname, ...(source.settings.allowedMediaHosts || [])]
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
      const background = media.get(wid, options.backgroundId)
      if (!background) fail(404, 'Video nền đã bị xóa.')
      const replies =
        source.type === 'threads_selection'
          ? parseReplies(source.settings.comments)
          : await ctx.replies(item.externalId)
      const blocks = commentBlocks(item.body, replies, options.commentCount, options.commentOrder)
      const outputPath = join(dir, 'thread.mp4'),
        subtitlePath = join(dir, 'thread.srt')
      const result = await deps.runCommentReel({
        sourcePath: background.filename,
        outputPath,
        blocks,
        signal,
        shorts: ctx.recipe.targets.some((t) => t.format === 'shorts'),
      })
      await writeFile(subtitlePath, result.srt)
      return {
        mediaUrl: await save(outputPath, 'thread.mp4', 'video/mp4'),
        subtitleUrl: await save(subtitlePath, 'thread.srt', 'application/x-subrip'),
        mime: 'video/mp4',
        transcript: blocks.join('\n'),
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
      const transcript = item.cues?.length
        ? { cues: item.cues, language: item.transcriptLanguage || options.language }
        : await deps.transcribeMedia({
            sourcePath: input.filename,
            language: options.language === 'auto' ? undefined : options.language,
            signal,
          })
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
