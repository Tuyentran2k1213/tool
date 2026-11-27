import { readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { runMediaJob, transcribeMedia, mediaCapabilities } from './render.mjs'

const [action, jobFile, ...rest] = process.argv.slice(2)
const controller = new AbortController()
process.once('SIGINT', () => controller.abort())
process.once('SIGTERM', () => controller.abort())
const within = (root, file) => {
  const rel = path.relative(root, file)
  if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel))
    throw Error('Đường dẫn nằm ngoài thư mục công việc.')
  return file
}
async function main() {
  if (action === 'status' && !jobFile) return mediaCapabilities()
  if (!['render', 'transcribe'].includes(action) || !jobFile || rest.length)
    throw Error('Dùng status, render job.json hoặc transcribe job.json.')
  const selected = await realpath(jobFile),
    dir = path.dirname(selected)
  if ((await stat(selected)).size > 256000) throw Error('File mô tả công việc quá lớn.')
  const data = JSON.parse(await readFile(selected, 'utf8'))
  const keys = new Set(
    action === 'render'
      ? ['sourcePath', 'outputPath', 'stemPath', 'voicePath', 'options']
      : ['sourcePath', 'language'],
  )
  if (
    !data ||
    Array.isArray(data) ||
    typeof data !== 'object' ||
    Object.keys(data).some((k) => !keys.has(k))
  )
    throw Error('Trường cấu hình công việc không hợp lệ.')
  for (const key of ['sourcePath', 'outputPath', 'stemPath', 'voicePath']) {
    if (!data[key]) continue
    if (typeof data[key] !== 'string' || path.isAbsolute(data[key]))
      throw Error('CLI nhận tên tệp tương đối trong cùng thư mục công việc.')
    const file = within(dir, path.resolve(dir, data[key]))
    if (key === 'outputPath')
      data[key] = within(dir, path.join(await realpath(path.dirname(file)), path.basename(file)))
    else data[key] = within(dir, await realpath(file))
  }
  return action === 'render'
    ? runMediaJob({ ...data, signal: controller.signal })
    : transcribeMedia({ ...data, signal: controller.signal })
}
try {
  console.log(JSON.stringify(await main(), null, 2))
} catch (e) {
  console.error(e.publicMessage || e.message)
  process.exitCode = 1
}
