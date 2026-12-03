import assert from 'node:assert/strict'
import test from 'node:test'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  runCommentReel,
  runMediaJob,
  mediaCapabilities,
  transcribeMedia,
} from '../backend/media-pipeline.mjs'
import { ass, cuesFor, srt } from '../media-worker/captions.mjs'
import { executable } from '../media-worker/runtime.mjs'

const exec = promisify(execFile)
const ffmpeg = async (args) =>
  exec(executable('ffmpeg'), ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], {
    encoding: 'buffer',
    windowsHide: true,
    timeout: 60000,
    maxBuffer: 4_000_000,
  })
const probe = async (file) =>
  JSON.parse(
    (
      await exec(executable('ffprobe'), ['-v', 'error', '-show_streams', '-of', 'json', file], {
        windowsHide: true,
      })
    ).stdout,
  )
const caps = await mediaCapabilities()
const installed = caps.ffmpeg
function amplitude(raw, f) {
  let x = 0,
    y = 0
  const n = 3200
  for (let i = 0; i < n; i++) {
    const a = raw.readFloatLE((i + 3200) * 4)
    x += a * Math.cos((2 * Math.PI * f * i) / 16000)
    y += a * Math.sin((2 * Math.PI * f * i) / 16000)
  }
  return Math.hypot(x, y) / n
}
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'kenh-media-fixture-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const video = join(dir, 'video.mp4'),
    voice = join(dir, 'narration.wav'),
    bed = join(dir, 'bed.wav')
  await ffmpeg([
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x180:rate=15:duration=3',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=330:duration=3',
    '-c:v',
    'libx264',
    '-threads',
    '2',
    '-c:a',
    'aac',
    video,
  ])
  await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=900:duration=2.5', voice])
  await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=200:duration=3', bed])
  return { dir, video, voice, bed }
}
test(
  'comment video loops its background and preserves the selected narrator and ordered comment voices',
  { skip: !caps.tts, timeout: 240000 },
  async (t) => {
    const f = await fixture(t),
      dest = join(f.dir, 'comment.mp4')
    const blocks = ['Bạn thích món nào?', 'Mình thích phở. Còn bạn?', 'Bánh mì nóng rất ngon.']
    const commentVoices = caps.voices.slice(0, 2),
      narratorVoice = caps.voices.at(-1)
    const result = await runCommentReel({
      sourcePath: f.video,
      outputPath: dest,
      blocks,
      shorts: true,
      voiceMode: 'rotate',
      narratorVoice,
      commentVoices,
    })
    assert.deepEqual(result.speakerPlan, [
      narratorVoice,
      commentVoices[0],
      commentVoices[1 % commentVoices.length],
    ])
    assert.ok(result.duration > 3)
    for (const line of ['Bạn thích món nào?', 'Mình thích phở.', 'Còn bạn?', 'Bánh mì nóng rất ngon.'])
      assert.ok(result.srt.includes(line))
    const { streams } = await probe(dest)
    assert.ok(streams.some((s) => s.codec_name === 'h264' && s.width === 720 && s.height === 1280))
    assert.ok(streams.some((s) => s.codec_name === 'aac'))
  },
)
test(
  'silent comment cards render an MP4 and timed captions with FFmpeg alone',
  { skip: !caps.ffmpeg, timeout: 60000 },
  async (t) => {
    const f = await fixture(t),
      outputPath = join(f.dir, 'silent.mp4')
    const result = await runCommentReel({
      sourcePath: f.video,
      outputPath,
      blocks: ['Bạn chọn gì?', 'Chọn cả hai.'],
      voiceMode: 'silent',
      layout: 'classic',
    })
    assert.match(result.srt, /Chọn cả hai/)
    const { streams } = await probe(outputPath)
    assert.ok(streams.some((s) => s.width === 720 && s.height === 1280 && s.codec_name === 'h264'))
  },
)
test('captions preserve Vietnamese and render text as literal content', () => {
  const cues = cuesFor([{ start: 0, end: 1, text: 'Xin chào {\\i1}\nViệt Nam' }], 3)
  assert.match(srt(cues), /00:00:00,000 --> 00:00:01,000/)
  assert.ok(!ass(cues, 320, 180).includes('{\\i1}'))
  assert.match(ass(cues, 320, 180), /Việt Nam/)
  assert.throws(() => cuesFor([...cues, ...cues], 3))
})
test(
  'real FFmpeg subtitles, cleanup preview, crop and audio mode isolation',
  { skip: !installed, timeout: 120000 },
  async (t) => {
    const f = await fixture(t)
    const cues = [{ start: 0, end: 2.9, text: 'Chào Việt Nam' }]
    const normal = await runMediaJob({
      sourcePath: f.video,
      outputPath: join(f.dir, 'crop.mp4'),
      options: {
        cues,
        audioMode: 'original',
        burnSubtitles: true,
        cleanup: { mode: 'crop', x: 4, y: 4, w: 200, h: 160 },
      },
    })
    assert.equal(normal.mime, 'video/mp4')
    assert.equal(normal.width, 200)
    assert.equal(normal.height, 160)
    assert.match(normal.srt, /Việt Nam/)
    const thumb = await runMediaJob({
      sourcePath: f.video,
      outputPath: join(f.dir, 'frame'),
      options: {
        preview: true,
        previewAt: 0.7,
        cues,
        burnSubtitles: true,
        cleanup: { mode: 'delogo', x: 16, y: 10, w: 40, h: 16 },
      },
    })
    assert.equal(thumb.mime, 'image/jpeg')
    assert.equal(thumb.width, 320)
    await runMediaJob({
      sourcePath: f.video,
      outputPath: join(f.dir, 'frame-no-sub'),
      options: {
        preview: true,
        previewAt: 0.7,
        cleanup: { mode: 'delogo', x: 16, y: 10, w: 40, h: 16 },
      },
    })
    const framePixels = async (name) =>
      (
        await ffmpeg([
          '-i',
          join(f.dir, name),
          '-pix_fmt',
          'gray',
          '-frames:v',
          '1',
          '-f',
          'rawvideo',
          'pipe:1',
        ])
      ).stdout
    const [captioned, plain] = await Promise.all([framePixels('frame'), framePixels('frame-no-sub')])
    let changed = 0
    for (let i = 320 * 100; i < captioned.length; i++)
      if (Math.abs(captioned[i] - plain[i]) > 25) changed++
    assert.ok(changed > 35, 'verified subtitle glyphs change actual decoded pixels')
    const png = await runMediaJob({
      sourcePath: join(f.dir, 'frame'),
      outputPath: join(f.dir, 'cleaned'),
      options: { image: true, cleanup: { mode: 'crop', x: 12, y: 10, w: 100, h: 80 } },
    })
    assert.equal(png.mime, 'image/png')
    assert.equal(png.height, 80)
    for (const mode of ['duck', 'replace', 'stem']) {
      const dest = join(f.dir, mode + '.mp4')
      const info = await runMediaJob({
        sourcePath: f.video,
        voicePath: f.voice,
        stemPath: mode === 'stem' ? f.bed : undefined,
        outputPath: dest,
        options: { audioMode: mode },
      })
      assert.equal(info.voice, 'uploaded')
      assert.ok((await probe(dest)).streams.some((s) => s.codec_type === 'audio'))
      const { stdout } = await ffmpeg([
        '-i',
        dest,
        '-map',
        '0:a:0',
        '-ar',
        '16000',
        '-ac',
        '1',
        '-f',
        'f32le',
        'pipe:1',
      ])
      assert.ok(amplitude(stdout, 900) > 0.01, 'narration is audible')
      assert.equal(amplitude(stdout, 330) > 0.001, mode === 'duck', 'original mix only in duck mode')
      assert.equal(amplitude(stdout, 200) > 0.005, mode === 'stem', 'music stem only in stem mode')
    }
    await assert.rejects(
      runMediaJob({
        sourcePath: f.video,
        outputPath: join(f.dir, 'fail'),
        voicePath: f.voice,
        options: { audioMode: 'stem' },
      }),
      /stem|nền/i,
    )
    await writeFile(join(f.dir, 'keep'), 'keep')
    await assert.rejects(
      runMediaJob({ sourcePath: f.video, outputPath: join(f.dir, 'keep') }),
      /tồn tại/,
    )
    assert.equal(await readFile(join(f.dir, 'keep'), 'utf8'), 'keep')
  },
)
test(
  'prepared local models generate exact Hải Đăng and timed ASR without network access',
  { skip: !caps.tts || !caps.asr, timeout: 240000 },
  async (t) => {
    const f = await fixture(t),
      out = join(f.dir, 'viet.mp4')
    const result = await runMediaJob({
      sourcePath: f.video,
      outputPath: out,
      options: {
        audioMode: 'replace',
        voice: 'hai_dang',
        cues: [{ start: 0, end: 2.9, text: 'Xin chào Việt Nam.' }],
      },
    })
    assert.equal(result.voice, 'Hải Đăng')
    const recognized = await transcribeMedia({ sourcePath: out, language: 'vi' })
    assert.ok(recognized.cues.length > 0)
    assert.ok(recognized.cues[0].end > recognized.cues[0].start)
  },
)
test('rejects unauthorized external inputs, unknown commands and cancellation', async () => {
  await assert.rejects(
    runMediaJob({ sourcePath: 'https://example.org/clip', outputPath: 'out' }),
    /cục bộ/,
  )
  await assert.rejects(runMediaJob({ sourcePath: 'none', options: { extra: 'bad' } }), /Tùy chọn/)
  await assert.rejects(runMediaJob({ sourcePath: 'unused', signal: AbortSignal.abort() }))
})
