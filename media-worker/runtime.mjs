import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { lstat, realpath } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const workerDir = fileURLToPath(new URL('.', import.meta.url))
export const limits = Object.freeze({
  bytes: 268_435_456,
  duration: 900,
  pixels: 9_000_000,
  side: 4096,
  cues: 120,
  cueText: 600,
  text: 24_000,
  deadline: 1_800_000,
  probeTimeout: 20_000,
  ioOutput: 2_000_000,
})
export function publicError(message) {
  return Object.assign(new Error(message), { publicMessage: message })
}
export function check(ok, msg) {
  if (!ok) throw publicError(msg)
}
export const executable = (name) => {
  if (name === 'python') {
    const venv = path.join(
      workerDir,
      '.venv',
      process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
    )
    return existsSync(venv) ? venv : process.platform === 'win32' ? 'python' : 'python3'
  }
  const bin = path.join(
    workerDir,
    'tools',
    process.platform + '-' + process.arch,
    name + (process.platform === 'win32' ? '.exe' : ''),
  )
  return existsSync(bin) ? bin : name
}
function childEnv() {
  const out = {}
  for (const key of Object.keys(process.env)) {
    if (
      /^(PATH|SystemRoot|windir|HOME|USERPROFILE|TMP|TEMP|TMPDIR|LANG|LC_ALL|APPDATA|LOCALAPPDATA|SystemDrive|LD_LIBRARY_PATH|FONTCONFIG_PATH|FONTCONFIG_FILE)$/i.test(
        key,
      )
    )
      out[key] = process.env[key]
  }
  return {
    ...out,
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8',
    HF_HUB_OFFLINE: '1',
    TRANSFORMERS_OFFLINE: '1',
    HF_HOME: path.join(workerDir, '.models', 'hf'),
    OMP_NUM_THREADS: '2',
    OPENBLAS_NUM_THREADS: '2',
    MKL_NUM_THREADS: '2',
    TOKENIZERS_PARALLELISM: 'false',
  }
}
export async function inputFile(filename) {
  check(
    typeof filename === 'string' && path.isAbsolute(filename),
    'Nguồn phải là tệp media cục bộ đã được cấp quyền.',
  )
  check(!/[%*?]/.test(filename), 'Tên nguồn không được là mẫu chuỗi ảnh.')
  const s = await lstat(filename)
  check(
    s.isFile() && !s.isSymbolicLink() && s.size > 0 && s.size <= limits.bytes,
    'Tệp nguồn rỗng, quá lớn hoặc không hợp lệ.',
  )
  return realpath(filename)
}
export function runProgram(
  name,
  args,
  { cwd = workerDir, signal, input, timeout = limits.deadline, error } = {},
) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(publicError('Đã hủy công việc media.'))
      return
    }
    const child = spawn(executable(name), args, {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
      env: childEnv(),
    })
    const chunks = []
    let size = 0,
      reason
    function terminate(msg) {
      reason = msg
      child.kill('SIGKILL')
    }
    const abort = () => terminate('Đã hủy công việc media.')
    const timer = setTimeout(() => terminate('Công việc media vượt thời gian cho phép.'), timeout)
    signal?.addEventListener('abort', abort, { once: true })
    function clean() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
    child.stdout.on('data', (chunk) => {
      size += chunk.length
      if (size > limits.ioOutput) {
        terminate('Kết quả tiến trình media quá lớn.')
        return
      }
      chunks.push(chunk)
    })
    // Tool diagnostics can include workspace paths and media names. Drain the
    // pipe and expose only errors specific to the operation.
    child.stderr.resume()
    child.stdin.on('error', () => {})
    child.once('error', () => {
      clean()
      reject(publicError('Không chạy được ' + name + '. Kiểm tra bộ cài media trên server.'))
    })
    child.once('close', (code) => {
      clean()
      if (code !== 0 || reason)
        reject(publicError(reason || error || 'Tiến trình ' + name + ' thất bại.'))
      else resolve(Buffer.concat(chunks).toString('utf8'))
    })
    child.stdin.end(input)
  })
}
// The input demuxer list excludes playlists, concat scripts, and remote
// streaming formats. Accept container bytes through a server-owned local path.
export const safeInput = [
  '-max_alloc',
  String(limits.bytes),
  '-probesize',
  '16000000',
  '-analyzeduration',
  '5000000',
  '-max_streams',
  '16',
  '-protocol_whitelist',
  'file',
  '-format_whitelist',
  'mov,matroska,webm,wav,mp3,flac,ogg,aac,png_pipe,jpeg_pipe,webp_pipe,image2',
]
export async function probe(file, signal) {
  const raw = await runProgram(
    'ffprobe',
    ['-v', 'error', ...safeInput, '-show_streams', '-show_format', '-print_format', 'json', '-i', file],
    { signal, timeout: limits.probeTimeout, error: 'FFprobe không đọc được định dạng hoặc tệp nguồn.' },
  )
  const parsed = JSON.parse(raw),
    v = parsed.streams?.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  const rotate = Number(
    v?.side_data_list?.find((s) => s.rotation != null)?.rotation ?? v?.tags?.rotate ?? 0,
  )
  const swap = Math.abs(rotate % 180) === 90
  const w = Number(v?.width || 0),
    h = Number(v?.height || 0)
  const image = ['png_pipe', 'jpeg_pipe', 'webp_pipe', 'image2'].includes(parsed.format?.format_name)
  const duration = image ? 0 : Number(parsed.format?.duration ?? v?.duration)
  if (v && !image) {
    const [numerator, denominator] = String(v.avg_frame_rate || '0/1')
      .split('/')
      .map(Number)
    check(
      !denominator || numerator / denominator <= 60.1,
      'Video vượt giới hạn 60 khung hình mỗi giây.',
    )
  }
  check(
    image || (Number.isFinite(duration) && duration > 0 && duration <= limits.duration + 0.2),
    'Thời lượng media phải lớn hơn 0 và tối đa 15 phút.',
  )
  check(
    !v || (w > 0 && h > 0 && Math.max(w, h) <= limits.side && w * h <= limits.pixels),
    'Kích thước khung hình vượt giới hạn 4K.',
  )
  return {
    width: swap ? h : w,
    height: swap ? w : h,
    video: Boolean(v),
    audio: parsed.streams.some((s) => s.codec_type === 'audio'),
    image,
    duration,
  }
}
