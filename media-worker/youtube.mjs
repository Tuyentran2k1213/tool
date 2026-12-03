import { dirname, isAbsolute, join } from 'node:path'
import {
  executable,
  inputFile,
  probe,
  publicError,
  runProgram,
  safeInput,
  workerDir,
} from './runtime.mjs'

const TIMEOUT = 240_000
export const defaultHeight = 720
export const heights = [360, 480, defaultHeight, 1080]
const messages = {
  access:
    'YouTube yêu cầu xác minh hoặc chưa cấp quyền tải từ máy này. Có thể dùng tệp gốc của chủ kênh.',
  limits: 'Chọn video đã phát hành, tối đa 15 phút và 256 MiB.',
  unavailable:
    'YouTube không cung cấp định dạng MP4 phù hợp từ máy này. Kiểm tra liên kết hoặc chọn tệp gốc.',
  installation: 'Worker thiếu yt-dlp hoặc thành phần tải video.',
}
export async function inspectVideo(filename, signal, requireAudio = false) {
  const details = await probe(filename, signal)
  if (!details.video || details.image || (requireAudio && !details.audio))
    throw publicError('Tệp thiếu luồng hình hoặc tiếng cần thiết.')
  await runProgram(
    'ffmpeg',
    [
      '-v',
      'error',
      '-xerror',
      '-nostdin',
      '-threads',
      '2',
      ...safeInput,
      '-i',
      filename,
      '-map',
      '0:V:0',
      '-map',
      '0:a:0?',
      '-f',
      'null',
      '-',
    ],
    { signal, timeout: TIMEOUT, error: 'Không giải mã được toàn bộ video. Tệp nguồn có thể bị hỏng.' },
  )
  return details
}
export async function downloadYouTube({ id, height, dir, signal }) {
  if (!/^[\w-]{11}$/.test(id) || !heights.includes(height))
    throw publicError('ID hoặc độ phân giải không hợp lệ.')
  const ffmpeg = executable('ffmpeg')
  const args = [
    join(workerDir, 'youtube_download.py'),
    '--worker',
    '--id=' + id,
    '--height',
    String(height),
  ]
  if (isAbsolute(ffmpeg)) args.push('--ffmpeg-dir', dirname(ffmpeg))
  const raw = await runProgram('python', args, {
    cwd: dir,
    signal,
    timeout: TIMEOUT,
    error: 'Không hoàn tất tải video trong thời gian cho phép.',
  })
  const info = JSON.parse(raw)
  if (info.error)
    throw publicError(
      messages[info.error] || 'Tải MP4 không hoàn tất. Kiểm tra nguồn, dung lượng và bộ cài media.',
    )
  const filename = await inputFile(join(dir, 'result.mp4'))
  const details = await inspectVideo(filename, signal, true)
  return {
    filename,
    mime: 'video/mp4',
    title: info.title,
    width: details.width,
    height: details.height,
    duration: details.duration,
  }
}
