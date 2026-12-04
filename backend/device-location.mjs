// These paths are embedded in a copyable shell command for a different machine.
export function installRoot(input = '') {
  if (typeof input !== 'string' || input.length > 200) return null
  if (!input) return ''
  const windows = /^[a-z]:([\\/]|$)/i.test(input)
  if (!windows && !input.startsWith('/')) return null
  if (/[\x00-\x1f\x7f]/u.test(input) || /^[\\/]{2}/.test(input)) return null
  const pieces = (windows ? input.slice(2).replaceAll('\\', '/') : input).split('/').filter(Boolean)
  if (
    pieces.some(
      (p) =>
        !/^[\p{L}\p{M}\p{N} ._-]+$/u.test(p) ||
        p === '.' ||
        p === '..' ||
        (windows && (/[. ]$/.test(p) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p))),
    )
  )
    return null
  return windows ? input[0].toUpperCase() + ':\\' + pieces.join('\\') : '/' + pieces.join('/')
}

export function deviceLocation(id, root = '') {
  const win = root && !root.startsWith('/')
  const windows = win
    ? "'" + root.replace(/\\$/, '') + '\\KenhStudio\\agents\\' + id + "'"
    : "(Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'KenhStudio\\agents\\" +
      id +
      "')"
  const unix = root.startsWith('/')
    ? "'" + root.replace(/\/$/, '') + '/kenh-studio/agents/' + id + "'"
    : '"$HOME/.local/share/kenh-studio/agents/' + id + '"'
  return { windows, unix }
}
