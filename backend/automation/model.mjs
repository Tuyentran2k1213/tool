import { shuffle } from './rotation.mjs'
import { fail, str } from '../storage.mjs'
import { commentLimit } from '../sources/thread-script.mjs'
import { TIME, LIMIT } from '../policy.mjs'
import { topicSettings } from './topics.mjs'
import { musicTracks } from '../../media-worker/reel-style.mjs'
import { defaultHeight, heights } from '../media-pipeline.mjs'
import { readVietnameseSrt } from './subtitles.mjs'
export const POLICY = Object.freeze({
  minInterval: 5,
  defaultInterval: 15,
  maxInterval: 1440,
  maxTargets: 12,
  maxItems: 10,
  maxHours: 168,
  maxCalls: 100,
  providerCalls: 1000,
  maxDelay: 10080,
  lease: 120_000,
  heartbeat: 30_000,
  taskTime: 1_800_000,
  recentRows: 80,
  lookback: 48,
  providerDefault: 20,
  recipeDefault: 5,
  errorBackoff: 900_000,
  manualCooldown: 30_000,
  maxCues: 120,
  instruction: 1600,
  note: 600,
  offsetHours: 7,
  maxSourceBytes: LIMIT.mediaFileBytes,
  maxTranscript: 40_000,
})
export const nowISO = (ms) => new Date(ms).toISOString()
export function integer(value, fallback, min, max, label) {
  const number = value === undefined ? fallback : Number(value)
  if (!Number.isSafeInteger(number) || number < min || number > max)
    fail(400, 'Giá trị ' + label + ' phải từ ' + min + ' đến ' + max + '.')
  return number
}
export function choice(value, values, label) {
  if (!values.includes(value)) fail(400, 'Giá trị ' + label + ' không hợp lệ.')
  return value
}
const MINUTES_PER_HOUR = 60,
  HOUR = TIME.minute * MINUTES_PER_HOUR
export function dayKey(now) {
  return nowISO(now + POLICY.offsetHours * HOUR).split('T')[0]
}
export function nextCheck(now, r) {
  if (r.frequency === 'watch') return 0
  if (r.frequency === 'interval') return now + r.intervalMinutes * TIME.minute
  const at = Date.parse(dayKey(now) + 'T' + r.time + ':00+07:00')
  return at > now ? at : at + TIME.day
}
export function cleanRecipe(b, channels, wid) {
  const frequency = choice(b.frequency || 'daily', ['daily', 'interval', 'watch'], 'tần suất')
  const time = str(b.time || '08:00', 'giờ', '00:00'.length, true)
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) fail(400, 'Giờ chạy cần có dạng HH:mm.')
  if (!Array.isArray(b.targets) || !b.targets.length || b.targets.length > POLICY.maxTargets)
    fail(400, 'Chọn từ 1 đến 12 tài khoản đích.')
  const catalog = channels.platforms(wid),
    seen = new Set()
  const targets = b.targets.map((t) => {
    const a = channels.get(wid, str(t?.accountId, 'tài khoản', 64, true)),
      p = catalog.find((p) => p.id === a?.platform)
    if (!a || !p || !p.formats.some((f) => f.id === t.format))
      fail(400, 'Kiểm tra tài khoản và định dạng đích.')
    const mode = choice(t.mode || 'manual', ['manual', 'api'], 'cách gửi')
    if (mode === 'api' && !p.automatic.includes(t.format))
      fail(400, 'Đích này chỉ hỗ trợ chuyển giao thủ công.')
    if (['reply', 'comment'].includes(t.format))
      fail(400, 'Luồng lấy nguồn tạo bài mới. Bình luận cần ID đích riêng.')
    const key = a.id + ':' + t.format
    if (seen.has(key)) fail(400, 'Tài khoản và định dạng bị lặp.')
    seen.add(key)
    return {
      accountId: a.id,
      format: t.format,
      mode,
      ...topicSettings(t),
      instruction: str(t.instruction, 'giọng biên tập', POLICY.instruction),
    }
  })
  const media = normalizeMedia(b.media || {})
  return {
    name: str(b.name, 'tên luồng', 100, true),
    sourceId: str(b.sourceId, 'nguồn', 64, true),
    enabled: b.enabled === true,
    frequency,
    time,
    intervalMinutes: integer(
      b.intervalMinutes,
      POLICY.defaultInterval,
      POLICY.minInterval,
      POLICY.maxInterval,
      'chu kỳ',
    ),
    lookbackHours: integer(b.lookbackHours, POLICY.lookback, 1, POLICY.maxHours, 'tuổi nội dung'),
    rank: choice(b.rank || 'latest', ['latest', 'hot', 'oldest', 'random'], 'xếp hạng'),
    itemsPerRun: integer(b.itemsPerRun, 1, 1, POLICY.maxItems, 'số bài'),
    dailyBudget: integer(b.dailyBudget, POLICY.recipeDefault, 0, POLICY.maxCalls, 'hạn mức AI'),
    aiProvider: str(b.aiProvider || 'none', 'AI', 32, true),
    rewriteAI: b.rewriteAI !== false,
    approval: choice(b.approval || 'review', ['review', 'auto'], 'chế độ duyệt'),
    timing: choice(b.timing ?? 'delay', ['delay', 'account_slots'], 'lịch xuất bản'),
    delayMinutes: integer(b.delayMinutes, 0, 0, POLICY.maxDelay, 'độ trễ đăng'),
    targets,
    media,
  }
}
const presetNameLength = 80
function selection(value, limit, label) {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || !value.length || value.length > limit)
    fail(400, 'Kiểm tra danh sách ' + label + '.')
  const names = value.map((v) => str(v, label, presetNameLength, true))
  if (new Set(names).size !== names.length) fail(400, 'Danh sách ' + label + ' có mục trùng.')
  return names
}
function backgroundSettings(m) {
  const mode = choice(
    m.backgroundMode || 'upload',
    ['upload', 'fixed', 'shuffle', 'sequence'],
    'cách chọn nền',
  )
  if (mode === 'upload')
    return { backgroundId: str(m.backgroundId, 'video nền', 64, true).replace(/^local:/, '') }
  return mode === 'fixed'
    ? { backgroundMode: mode, backgroundPreset: str(m.backgroundPreset, 'mẫu nền', 64, true) }
    : {
        backgroundMode: mode,
        backgroundGroup: str(m.backgroundGroup || 'all', 'nhóm nền', 64, true),
        backgroundPlaylist: selection(m.backgroundPlaylist, 500, 'video nền'),
      }
}
function normalizeMedia(m) {
  if (!m.enabled) return { enabled: false }
  if (m.rightsConfirmed !== true) fail(400, 'Xác nhận quyền chỉnh sửa và đăng lại tệp của nguồn này.')
  if (m.template === 'thread_comments')
    return {
      enabled: true,
      template: m.template,
      screenMode: choice(m.screenMode || 'cards', ['cards', 'prefer', 'required'], 'ảnh giao diện'),
      music: choice(m.music || 'off', ['off', 'mix', ...Object.keys(musicTracks)], 'nhạc nền'),
      memes: m.memes === true,
      aiOutro: m.aiOutro === true,
      outro: str(m.outro, 'lời kết', LIMIT.titleLength),
      layout: choice(m.layout || 'classic', ['classic', 'white', 'framed'], 'mẫu thẻ'),
      voiceMode: choice(
        m.voiceMode || 'single',
        ['single', 'rotate', 'random', 'silent'],
        'chế độ giọng',
      ),
      narratorVoice:
        m.voiceMode !== 'silent' && m.narratorVoice
          ? str(m.narratorVoice, 'giọng dẫn', presetNameLength, true)
          : undefined,
      commentVoices: ['rotate', 'random'].includes(m.voiceMode)
        ? selection(m.commentVoices, 128, 'giọng bình luận')
        : undefined,
      stickerId: m.layout === 'framed' ? str(m.stickerId, 'nhãn dán', 64).replace(/^local:/, '') : '',
      rightsConfirmed: true,
      voice: 'hai_dang',
      ...backgroundSettings(m),
      commentCount: choice(
        m.commentCount ?? 10,
        [commentLimit.short, commentLimit.long],
        'số bình luận',
      ),
      commentOrder: choice(m.commentOrder || 'source', ['source', 'reactions'], 'thứ tự bình luận'),
      ...(m.minComments
        ? { minComments: choice(m.minComments, [commentLimit.short], 'số bình luận tối thiểu') }
        : {}),
    }
  const audioMode = choice(
    m.audioMode || 'original',
    ['original', 'duck', 'replace', 'stem'],
    'âm thanh',
  )
  const options = {
    enabled: true,
    rightsConfirmed: true,
    burnSubtitles: m.burnSubtitles === true,
    captionMode: choice(m.captionMode || 'vietnamese', ['original', 'vietnamese'], 'ngôn ngữ phụ đề'),
    captionsOnly: m.captionsOnly === true,
    youtubeHeight: choice(m.youtubeHeight ?? defaultHeight, heights, 'độ phân giải YouTube'),
    vietnameseSrt: str(m.vietnameseSrt, 'phụ đề SRT', POLICY.maxTranscript),
    audioMode,
    voice: 'hai_dang',
    language: choice(m.language || 'auto', ['auto', 'en', 'zh', 'vi'], 'ngôn ngữ'),
    originalId: str(m.originalId, 'media gốc', 64).replace(/^local:/, ''),
    stemId: str(m.stemId, 'nhạc nền', 64).replace(/^local:/, ''),
    originalFor: str(m.originalFor, 'bài dùng tệp gốc', LIMIT.urlLength),
  }
  if (options.captionMode === 'original' && options.audioMode !== 'original')
    fail(400, 'Để lồng tiếng Việt, chọn phụ đề tiếng Việt hoặc bật dịch.')
  if (options.vietnameseSrt) readVietnameseSrt(options.vietnameseSrt)
  if ((options.originalId || options.stemId || options.vietnameseSrt) && !options.originalFor)
    fail(400, 'Nhập ID hoặc liên kết bài gốc ứng với tệp đã tải lên.')
  if (m.cleanup?.mode) {
    const c = m.cleanup,
      maximum = 16384
    options.cleanup = {
      mode: choice(c.mode, ['crop', 'delogo'], 'xử lý vùng'),
      x: integer(c.x, 0, 0, maximum, 'x'),
      y: integer(c.y, 0, 0, maximum, 'y'),
      w: integer(c.w, 0, 1, maximum, 'chiều rộng'),
      h: integer(c.h, 0, 1, maximum, 'chiều cao'),
    }
  }
  return options
}
export function selectItems(rows, recipe, seen, now) {
  const eligible = []
  for (const r of rows) {
    const at = Date.parse(r.publishedAt)
    if (
      !r.externalId ||
      !Number.isFinite(at) ||
      at > now ||
      at < now - recipe.lookbackHours * HOUR ||
      seen.has(String(r.externalId))
    )
      continue
    seen.add(String(r.externalId))
    if (recipe.rank === 'hot' && !Number.isFinite(r.score) && !Number.isFinite(r.providerRank)) continue
    eligible.push({ ...r, externalId: String(r.externalId) })
  }
  if (recipe.rank === 'random') return shuffle(eligible)
  eligible.sort(
    (a, b) =>
      (recipe.rank === 'hot' ? a.providerRank - b.providerRank || b.score - a.score : 0) ||
      (recipe.rank === 'oldest' ? 1 : -1) * (Date.parse(a.publishedAt) - Date.parse(b.publishedAt)) ||
      a.externalId.localeCompare(b.externalId),
  )
  return eligible
}
