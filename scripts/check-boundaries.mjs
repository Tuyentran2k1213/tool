import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
const read = (p) => readFileSync(p, 'utf8')
const front = resolve('frontend/src')
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)],
  )
}
const sources = new Set(files(front).filter((p) => /\.(ts|vue)$/.test(p)))
const graph = new Map()
for (const path of sources) {
  const code = read(path)
  if (/(?:from\s*|import\s*\()['"][^'"]*(?:backend\/|node:|\/agent\/)/.test(code))
    throw Error('Frontend boundary: ' + relative(front, path))
  if (path.endsWith('.vue') && /<script[^>]*>[\s\S]*?\bfetch\s*\(/.test(code))
    throw Error('Move HTTP into the API client: ' + relative(front, path))
  const edges = []
  for (const match of code.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['"](\.[^'"]+)['"]/g)) {
    const base = resolve(dirname(path), match[1])
    const target = [base,base+'.ts',base+'.vue',join(base,'index.ts')].find(p=>sources.has(p))
    if (!target) continue
    const layer = relative(front,path).split(sep)[0]
    const dependency = relative(front,target).split(sep)[0]
    if (['shared','composables','i18n'].includes(layer) && ['features','settings'].includes(dependency))
      throw Error('Shared layer depends on feature: '+relative(front,path)+' -> '+match[1])
    edges.push(target)
  }
  graph.set(path,edges)
}
const visited = new Set()
const pending = new Set()
function checkCycle(path) {
  if(pending.has(path))throw Error('Circular Vue dependency: '+[...pending,path].map(p=>relative(front,p)).join(' -> '))
  if(visited.has(path))return
  pending.add(path)
  for(const child of graph.get(path))checkCycle(child)
  pending.delete(path)
  visited.add(path)
}
for(const path of sources)checkCycle(path)
const deps = JSON.parse(read('frontend/package.json')).dependencies
for (const name of ['vue', 'primevue', '@tanstack/vue-query', 'vee-validate', 'zod']) {
  if (!deps[name]) throw Error('Missing frontend contract dependency: ' + name)
}
if (deps.react || deps['react-dom']) throw Error('Remove stale React runtime.')
for (const file of files(resolve('backend')).filter((p) => p.endsWith('.mjs'))) {
  const keys = [...read(file).matchAll(/process\.env\.([A-Z_0-9]+)/g)].map((x) => x[1])
  if (keys.some((k) => k !== 'APP_SECRET'))
    throw Error('Provider keys must be stored by workspace/account: ' + file.split(sep).pop())
}
console.log('Verified Vue boundaries, dependency contracts and secret configuration.')
