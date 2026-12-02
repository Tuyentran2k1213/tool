import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { resolve } from 'node:path'
import { zipSync } from 'fflate'
const files = ['manifest.json', 'worker.js', 'link.mjs']
const archive = () =>
  zipSync(Object.fromEntries(files.map((name) => [name, readFileSync(resolve('extension', name))])))
export function facebookExtension(): Plugin {
  return {
    name: 'studio-facebook-extension',
    configureServer(server) {
      server.middlewares.use('/studio-facebook.zip', (_request, response) => {
        response.setHeader('Content-Type', 'application/zip')
        response.end(archive())
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'studio-facebook.zip', source: archive() })
    },
  }
}
