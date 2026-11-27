import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const cwd = fileURLToPath(new URL('../agent', import.meta.url))
for (const [tool, args] of [
  ['gofmt', ['-l', '.']],
  ['go', ['vet', './...']],
  ['go', ['test', './...']],
]) {
  const result = spawnSync(tool, args, { cwd, encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  if (result.status !== 0 || (tool === 'gofmt' && result.stdout.trim())) process.exit(1)
}
