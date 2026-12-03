import path from 'node:path'
import { musicFile } from './reel-style.mjs'
import { workerDir } from './runtime.mjs'
export async function mixReelAudio({ ff, dir, signal, voice, duration, music, beats }) {
  const file = musicFile(music)
  if (!file && !beats.length) return voice
  const inputs = [...voice],
    filters = [],
    layers = ['[voice]']
  if (file) {
    inputs.push('-stream_loop', '-1', '-i', file)
    filters.push(
      '[0:a]asplit=2[voice][trigger]',
      '[1:a]volume=0.34[bed]',
      '[bed][trigger]sidechaincompress=threshold=0.025:ratio=6:attack=20:release=360[music]',
    )
    layers.push('[music]')
  } else filters.push('[0:a]anull[voice]')
  for (const [i, beat] of beats.entries()) {
    const index = i + (file ? 2 : 1),
      label = 'fx' + i
    inputs.push('-i', path.join(workerDir, 'music', beat.type + '.mp3'))
    filters.push(
      '[' + index + ':a]volume=0.3,adelay=' + Math.round(beat.at * 1000) + ':all=1[' + label + ']',
    )
    layers.push('[' + label + ']')
  }
  filters.push(
    layers.join('') +
      'amix=inputs=' +
      layers.length +
      ':duration=first:normalize=0,alimiter=limit=0.93:latency=1[out]',
  )
  const mixed = path.join(dir, 'reel-mix.wav')
  await ff(
    [
      ...inputs,
      '-filter_complex',
      filters.join(';'),
      '-map',
      '[out]',
      '-t',
      duration.toFixed(3),
      '-ar',
      '44100',
      '-ac',
      '2',
      mixed,
    ],
    dir,
    signal,
    'Không phối được nhạc, giọng và hiệu ứng.',
  )
  return ['-i', mixed]
}
