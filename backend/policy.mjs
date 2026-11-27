export const TIME = Object.freeze({ second: 1_000, minute: 60_000, day: 86_400_000 })
export const LIMIT = Object.freeze({
  emailLength: 254,
  passwordLength: 256,
  minPasswordLength: 12,
  nameLength: 100,
  styleLength: 6_000,
  platformNameLength: 60,
  secretLength: 24_000,
  urlLength: 4_096,
  bodyLength: 30_000,
  titleLength: 240,
  replyIdLength: 300,
  repeatIntervalDays: 365,
  jsonBytes: 524_288,
  mediaFileBytes: 268_435_456,
  mediaWorkspaceBytes: 4_294_967_296,
  authWindowMs: 900_000,
  httpTimeoutMs: 900_000,
  oauthTimeoutMs: 25_000,
  oauthPendingMs: 600_000,
  tokenFallbackSeconds: 3_600,
  uploadTimeoutMs: 1_800_000,
  youtubeDescriptionLength: 5_000,
  uploadInitMs: 30_000,
})
export const CRYPTO = Object.freeze({ saltBytes: 24, gcmIvBytes: 12 })
export const LOCAL_MEDIA_PREFIX = 'local:'
