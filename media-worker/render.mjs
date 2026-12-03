import { constants } from 'node:fs'
import { copyFile, lstat, mkdtemp, realpath, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { narration, narrationTimeline } from './comment-timing.mjs'
import { ass, cuesFor, srt } from './captions.mjs'
import { mixReelAudio } from './reel-audio.mjs'
import { reactionBeats, voiceSample } from './reel-style.mjs'
import {
  check,
  inputFile,
  limits,
  probe,
  publicError,
  runProgram,
  safeInput,
  workerDir,
} from './runtime.mjs'

export const mediaLimits = limits
const speechFile = path.join(workerDir, 'speech.py')
const modes = new Set(['original', 'duck', 'replace', 'stem'])
const optionKeys = new Set([
  'audioMode',
  'voice',
  'burnSubtitles',
  'cues',
  'cleanup',
  'preview',
  'previewAt',
  'image',
])
let running = false,
  capabilities,
  checkedAt = 0
async function bounded(signal, work) {
  check(!running, 'Worker media đang xử lý một công việc khác.')
  signal?.throwIfAborted()
  running = true
  let dir
  try {
    dir = await mkdtemp(path.join(tmpdir(), 'kenh-render-'))
    const deadline = AbortSignal.timeout(limits.deadline)
    return await work(dir, signal ? AbortSignal.any([signal, deadline]) : deadline)
  } finally {
    try {
      if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 2 })
    } finally {
      running = false
    }
  }
}
async function speech(op, data, cwd, signal) {
  const raw = await runProgram('python', [speechFile, op], {
    cwd,
    signal,
    input: JSON.stringify(data),
    error:
      op === 'asr'
        ? 'ASR cục bộ chưa sẵn sàng hoặc bản ghi vượt giới hạn.'
        : 'Không tổng hợp được giọng đã chọn. Kiểm tra kho giọng trên worker và thời lượng câu.',
  })
  return JSON.parse(raw)
}
export async function mediaCapabilities() {
  if (capabilities && Date.now() - checkedAt < 60000) return capabilities
  const tasks = await Promise.allSettled([
    runProgram('ffmpeg', ['-hide_banner', '-filters'], { timeout: 5000 }),
    runProgram('ffprobe', ['-version'], { timeout: 5000 }),
    runProgram('python', [speechFile, 'status'], { input: '{}', timeout: limits.probeTimeout }),
  ])
  let models = {}
  if (tasks[2].status === 'fulfilled') {
    try {
      models = JSON.parse(tasks[2].value)
    } catch {
      /* unconfigured worker */
    }
  }
  const ffmpeg =
    tasks[0].status === 'fulfilled' &&
    tasks[1].status === 'fulfilled' &&
    ['subtitles', 'delogo', 'sidechaincompress'].every((f) => tasks[0].value.includes(f))
  capabilities = {
    ffmpeg,
    tts: ffmpeg && models.tts === true,
    asr: ffmpeg && models.asr === true,
    voices: models.voices || [],
    voiceSamples: (models.voices || []).filter(voiceSample),
    voice: 'hai_dang',
    voiceLabel: 'Hải Đăng',
    model: 'pnnbao-ump/VieNeu-TTS-v3-Turbo',
  }
  checkedAt = Date.now()
  return capabilities
}
const ff = (args, cwd, signal, error) =>
  runProgram(
    'ffmpeg',
    [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-filter_threads',
      '2',
      '-filter_complex_threads',
      '2',
      ...args,
    ],
    { cwd, signal, error },
  )
const fileArgs = (file) => [...safeInput, '-threads', '2', '-i', file]
const sec = (n) => Number(n.toFixed(4)).toString()
function visual(source, o) {
  const vf = []
  let { width, height } = source
  if (o.cleanup) {
    const { mode, x, y, w, h } = o.cleanup
    check(
      ['crop', 'delogo'].includes(mode) &&
        [x, y, w, h].every(Number.isSafeInteger) &&
        x >= 0 &&
        y >= 0 &&
        w >= 2 &&
        h >= 2 &&
        x + w <= width &&
        y + h <= height,
      'Vùng xử lý phải nằm trong khung hình hiển thị theo đơn vị pixel.',
    )
    if (mode === 'delogo') {
      check(
        x >= 1 && y >= 1 && x + w < width && y + h < height,
        'Vùng delogo cần cách các mép ít nhất 1 pixel.',
      )
      vf.push('delogo=x=' + x + ':y=' + y + ':w=' + w + ':h=' + h)
    } else {
      vf.push('crop=w=' + w + ':h=' + h + ':x=' + x + ':y=' + y + ':exact=1')
      width = w
      height = h
    }
  }
  if (o.burnSubtitles) vf.push('ass=filename=captions.ass')
  return { vf, width, height }
}
function validateOptions(o) {
  check(
    o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => optionKeys.has(k)),
    'Tùy chọn media không hợp lệ.',
  )
  const mode = o.audioMode ?? 'original'
  check(
    modes.has(mode) && (!o.voice || o.voice === 'hai_dang'),
    'Chế độ âm thanh hoặc preset giọng không hỗ trợ.',
  )
  for (const key of ['burnSubtitles', 'preview', 'image'])
    check(o[key] === undefined || typeof o[key] === 'boolean', 'Cờ media không hợp lệ.')
  return mode
}
async function ttsTrack(cues, dir, signal, synthesized, expectedVoice = 'Hải Đăng') {
  check(cues.length, 'Cần lời Việt theo thời gian hoặc tệp thuyết minh đã thu.')
  const { durations, voice } =
    synthesized ??
    (await speech('tts', { voice: 'hai_dang', texts: cues.map((c) => c.text) }, dir, signal))
  check(
    voice === expectedVoice && Array.isArray(durations) && durations.length === cues.length,
    'Worker trả về giọng hoặc thời lượng khác với yêu cầu.',
  )
  const branches = [],
    inputs = [],
    segments = []
  let cursor = 0
  for (const [i, c] of cues.entries()) {
    const gap = c.start - cursor,
      span = c.end - c.start
    const rate = Math.max(1, durations[i] / span)
    check(
      Number.isFinite(rate) && rate <= 2,
      'Lời Việt quá dài để đọc rõ tại câu ' + (i + 1) + '. Rút gọn hoặc tăng thời lượng câu.',
    )
    if (gap > 0.001) {
      branches.push('anullsrc=r=48000:cl=mono,atrim=duration=' + sec(gap) + '[gap' + i + ']')
      segments.push('[gap' + i + ']')
    }
    // These WAVs were generated by the local TTS subprocess under fixed names.
    // Short relative paths also keep Windows argv below its size limit.
    inputs.push('-f', 'wav', '-i', 'cue-' + i + '.wav')
    branches.push(
      '[' +
        i +
        ':a]aresample=48000,aformat=channel_layouts=mono,atempo=' +
        sec(rate) +
        ',apad,atrim=duration=' +
        sec(span) +
        ',asetpts=PTS-STARTPTS[c' +
        i +
        ']',
    )
    segments.push('[c' + i + ']')
    cursor = c.end
  }
  branches.push(segments.join('') + 'concat=n=' + segments.length + ':v=0:a=1[vo]')
  const graph = branches.join(';')
  let filterArgs = ['-filter_complex', graph]
  // FFmpeg 9 removed -filter_complex_script in favor of the file-argument
  // syntax. Use a script only for large graphs and select the supported syntax.
  if (graph.length > 12000) {
    const version = await runProgram('ffmpeg', ['-version'], { signal, timeout: 5000 })
    const major = Number(/ffmpeg version\s+n?(\d+)\./i.exec(version)?.[1])
    await writeFile(path.join(dir, 'timing.ff'), graph, 'utf8')
    filterArgs =
      major >= 8 ? ['-/filter_complex', 'timing.ff'] : ['-filter_complex_script', 'timing.ff']
  }
  const file = path.join(dir, 'voice.wav')
  await ff(
    [...inputs, ...filterArgs, '-map', '[vo]', '-c:a', 'pcm_s16le', '-f', 'wav', file],
    dir,
    signal,
    'Không căn được thời gian thuyết minh theo câu.',
  )
  return file
}
function audioGraph(mode, duration, hasAudio) {
  const dur = sec(duration),
    speech = '[1:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=' + dur + '[vo]'
  if (mode === 'replace' || (mode === 'duck' && !hasAudio)) return speech.replace('[vo]', '[aout]')
  const bed = mode === 'stem' ? '[2:a]' : '[0:a]'
  const graph = [
    speech,
    bed + 'aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=' + dur + '[bed]',
  ]
  if (mode === 'duck')
    graph.push(
      '[vo]asplit=2[side][spoken]',
      '[bed][side]sidechaincompress=threshold=0.025:ratio=8:attack=25:release=300[bg]',
    )
  else graph.push('[vo]anull[spoken]', '[bed]volume=0.8[bg]')
  graph.push('[bg][spoken]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[aout]')
  return graph.join(';')
}
async function destination(file) {
  check(
    typeof file === 'string' && path.isAbsolute(file),
    'Đích media phải là đường dẫn nội bộ tuyệt đối.',
  )
  const parent = await realpath(path.dirname(file))
  const dest = path.join(parent, path.basename(file))
  try {
    await lstat(dest)
    throw publicError('Tệp đích đã tồn tại.')
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  return dest
}
export async function runMediaJob({
  sourcePath,
  outputPath,
  stemPath,
  voicePath,
  options = {},
  signal,
}) {
  return bounded(signal, async (dir, abort) => {
    const mode = validateOptions(options),
      file = await inputFile(sourcePath),
      dest = await destination(outputPath)
    const source = await probe(file, abort)
    check(source.video, 'Tệp cần có hình ảnh hoặc video.')
    const preview = options.preview === true,
      image = options.image === true || source.image
    const still = preview || image
    const cues = cuesFor(options.cues ?? [], source.image ? limits.duration : source.duration)
    const { vf, width, height } = visual(source, options)
    if (options.burnSubtitles) {
      check(cues.length, 'Cần ít nhất một câu tiếng Việt để gắn phụ đề.')
      await writeFile(path.join(dir, 'captions.ass'), ass(cues, width, height), 'utf8')
    }
    const seek = options.previewAt ?? (source.image ? 0 : (cues[0]?.start ?? 0))
    check(
      typeof seek === 'number' &&
        Number.isFinite(seek) &&
        seek >= 0 &&
        (source.image ? seek === 0 : seek < source.duration),
      'Mốc xem trước nằm ngoài video.',
    )
    const inputs = fileArgs(file),
      audio = []
    let usedVoice = null
    if (!still && mode !== 'original') {
      let track
      if (voicePath) {
        track = await inputFile(voicePath)
        const vo = await probe(track, abort)
        check(vo.audio, 'Tệp thuyết minh cần có audio.')
        check(
          vo.duration <= source.duration + 0.5,
          'Thuyết minh thu sẵn dài hơn video. Hãy căn lại trước khi dựng.',
        )
        usedVoice = 'uploaded'
      } else {
        track = await ttsTrack(cues, dir, abort)
        usedVoice = 'Hải Đăng'
      }
      inputs.push(...fileArgs(track))
      if (mode === 'stem') {
        check(stemPath, 'Cần tệp nền game/nhạc đã tách lời.')
        const bed = await inputFile(stemPath),
          info = await probe(bed, abort)
        check(
          info.audio && Math.abs(info.duration - source.duration) <= 0.5,
          'Stem nền cần bắt đầu tại 0 và bằng thời lượng video (sai số 0,5 giây).',
        )
        inputs.push(...fileArgs(bed))
      }
      audio.push('-filter_complex', audioGraph(mode, source.duration, source.audio), '-map', '[aout]')
    } else if (!still) audio.push('-map', '0:a:0?')
    const format = preview ? 'mjpeg' : image ? 'png' : 'mp4',
      ext = preview ? 'jpg' : image ? 'png' : 'mp4',
      mime = preview ? 'image/jpeg' : image ? 'image/png' : 'video/mp4'
    const out = path.join(dir, 'out.' + ext),
      args = [...inputs, '-map', '0:v:0', ...audio]
    if (!still) vf.push('pad=ceil(iw/2)*2:ceil(ih/2)*2', 'setsar=1')
    if (vf.length) args.push('-vf', vf.join(','))
    if (still) {
      if (seek) args.push('-ss', sec(seek))
      args.push('-frames:v', '1', '-an', '-c:v', format, '-threads', '2', '-f', 'image2')
    } else {
      args.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-threads',
        '2',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '21',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-t',
        sec(source.duration),
        '-movflags',
        '+faststart',
        '-fs',
        String(limits.bytes),
        '-f',
        'mp4',
      )
    }
    await ff(
      [...args, out],
      dir,
      abort,
      'FFmpeg không dựng được media. Kiểm tra bộ lọc libass, codec H.264/AAC và vùng đã chọn.',
    )
    const final = await probe(out, abort),
      bytes = (await stat(out)).size
    check(
      bytes > 0 && bytes < limits.bytes && (still || Math.abs(final.duration - source.duration) < 0.5),
      'Media đầu ra bị thiếu hoặc vượt dung lượng.',
    )
    abort.throwIfAborted()
    try {
      await copyFile(out, dest, constants.COPYFILE_EXCL)
      if (abort.aborted) {
        await unlink(dest)
        abort.throwIfAborted()
      }
    } catch (e) {
      throw publicError(e.code === 'EEXIST' ? 'Tệp đích đã tồn tại.' : 'Không thể lưu đầu ra media.')
    }
    return {
      mime,
      extension: ext,
      bytes,
      duration: final.duration,
      width: final.width,
      height: final.height,
      srt: srt(cues),
      voice: usedVoice,
    }
  })
}
export async function runCommentReel({
  sourcePath,
  outputPath,
  blocks,
  signal,
  shorts = false,
  layout = 'classic',
  voiceMode = 'single',
  narratorVoice,
  commentVoices,
  voiceSeed = '',
  platform = 'Threads',
  metadata = [],
  screenshots = [],
  music = '',
  memes = false,
  outro = '',
  brand = '',
  stickerPath,
}) {
  return bounded(signal, async (dir, abort) => {
    const file = await inputFile(sourcePath),
      dest = await destination(outputPath),
      source = await probe(file, abort)
    check(source.video && !source.image, 'Chọn tệp video chuyển động làm nền.')
    const discussion = blocks
    if (outro) blocks = [...blocks, outro]
    const phrases = narration(blocks, Boolean(outro))
    const synthesized =
      voiceMode === 'silent'
        ? null
        : await speech(
            'tts',
            {
              voice: 'hai_dang',
              narratorVoice,
              commentVoices,
              voiceMode,
              voiceSeed,
              texts: phrases.map((p) => p.text),
              speakers: phrases.map((p) =>
                ['rotate', 'random'].includes(voiceMode) && p.block < discussion.length ? p.block : 0,
              ),
            },
            dir,
            abort,
          )
    const wordsPerSecond = 3,
      minCardSeconds = 1.5
    const durations =
      synthesized?.durations ??
      phrases.map((phrase) =>
        Math.max(minCardSeconds, phrase.text.split(/\s+/u).length / wordsPerSecond),
      )
    const cues = narrationTimeline(phrases, durations),
      duration = cues.at(-1).end
    check(
      duration <= (shorts ? 180 : limits.duration),
      shorts
        ? 'Video vượt 3 phút cho YouTube Shorts. Chọn ít bình luận hơn hoặc chuyển sang Video.'
        : 'Video vượt 15 phút. Hãy giảm số bình luận.',
    )
    const voice = synthesized
        ? ['-i', await ttsTrack(cues, dir, abort, synthesized, narratorVoice)]
        : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono'],
      out = path.join(dir, 'reel.mp4')
    const beats = (memes ? reactionBeats(discussion) : []).map((effect) => ({
      ...effect,
      at: cues.findLast((c) => c.block === effect.block).end + 0.03,
    }))
    const trackArgs = await mixReelAudio({ ff, dir, signal: abort, voice, duration, music, beats })
    const base = "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=720:1280,setsar=1,fps=24"
    let extra = [],
      filters
    if (layout === 'classic' && !screenshots.some(Boolean) && !beats.length) {
      await writeFile(path.join(dir, 'captions.ass'), ass(cues, 720, 1280, true))
      filters = [
        '-map',
        '0:v:0',
        '-vf',
        base + ',boxblur=8:2,eq=brightness=-0.10,ass=filename=captions.ass',
      ]
    } else {
      check(['white', 'framed', 'classic'].includes(layout), 'Mẫu thẻ không hợp lệ.')
      for (const [index, filename] of screenshots.entries()) {
        if (filename) {
          const target = path.join(dir, 'thread-screen-' + index)
          await copyFile(await inputFile(filename), target)
          if (await lstat(filename + '.focus.json').catch(() => null))
            await copyFile(filename + '.focus.json', target + '.focus.json')
        }
      }
      if (layout === 'framed' && stickerPath) {
        const sticker = await inputFile(stickerPath)
        check((await probe(sticker, abort)).image, 'Nhãn dán cần là một tệp ảnh.')
        await ff(
          [
            ...fileArgs(sticker),
            '-frames:v',
            '1',
            '-vf',
            'scale=284:254:force_original_aspect_ratio=decrease',
            '-threads',
            '1',
            'sticker.png',
          ],
          dir,
          abort,
          'Không đọc được ảnh nhãn dán.',
        )
      }
      await runProgram('python', [path.join(workerDir, 'comment_cards.py')], {
        cwd: dir,
        signal: abort,
        input: JSON.stringify({
          layout,
          cues,
          platform,
          meta: blocks.map((_, i) => metadata[i] || {}),
          beats,
          brand,
          outro: outro ? blocks.length - 1 : null,
        }),
        error: 'Không dựng được thẻ hội thoại. Kiểm tra Pillow và phông chữ trên máy chủ.',
      })
      extra = ['-f', 'concat', '-safe', '1', '-i', 'cards.ffconcat']
      filters = [
        '-filter_complex',
        '[0:v]' + base + '[bg];[bg][2:v]overlay=eof_action=repeat[v]',
        '-map',
        '[v]',
      ]
    }
    await ff(
      [
        '-stream_loop',
        '-1',
        ...fileArgs(file),
        ...trackArgs,
        ...extra,
        ...filters,
        '-map',
        '1:a:0',
        '-c:v',
        'libx264',
        '-threads',
        '2',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        '-t',
        sec(duration),
        '-fs',
        String(limits.bytes),
        out,
      ],
      dir,
      abort,
      'Không dựng được video đọc bình luận.',
    )
    const final = await probe(out, abort)
    check(
      final.audio &&
        final.width === 720 &&
        final.height === 1280 &&
        Math.abs(final.duration - duration) < 0.5 &&
        (await stat(out)).size < limits.bytes,
      'Video đầu ra thiếu hình, âm thanh hoặc chưa đủ thời lượng.',
    )
    abort.throwIfAborted()
    await copyFile(out, dest, constants.COPYFILE_EXCL)
    return { duration: final.duration, srt: srt(cues), speakerPlan: synthesized?.speakerPlan || [] }
  })
}
export async function transcribeMedia({ sourcePath, language, signal }) {
  return bounded(signal, async (dir, abort) => {
    check(!language || /^[a-z]{2,3}$/.test(language), 'Mã ngôn ngữ ASR không hợp lệ.')
    const file = await inputFile(sourcePath),
      info = await probe(file, abort)
    check(info.audio, 'ASR cần tệp có âm thanh.')
    await ff(
      [
        ...fileArgs(file),
        '-map',
        '0:a:0',
        '-vn',
        '-t',
        sec(info.duration),
        '-ac',
        '1',
        '-ar',
        '16000',
        '-c:a',
        'pcm_s16le',
        '-f',
        'wav',
        'speech.wav',
      ],
      dir,
      abort,
      'Không tách được âm thanh cho ASR.',
    )
    const result = await speech('asr', { language: language || null }, dir, abort)
    return { cues: cuesFor(result.cues, info.duration), language: result.language }
  })
}
