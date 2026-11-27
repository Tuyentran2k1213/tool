import { vi } from './i18n/vi.mjs'
import { LIMIT, CRYPTO } from './policy.mjs'
import { DatabaseSync } from 'node:sqlite'
import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
  scryptSync,
  timingSafeEqual,
  scrypt,
} from 'node:crypto'
import { promisify } from 'node:util'
const derive = promisify(scrypt)
export const digest = (value) => createHash('sha256').update(value).digest('hex')
export const equal = (a, b) =>
  timingSafeEqual(Buffer.from(digest(a), 'hex'), Buffer.from(digest(b), 'hex'))
export const id = () => randomBytes(16).toString('hex')
export const token = () => randomBytes(32).toString('base64url')
export function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}
export function str(value, label, max, required = false) {
  if (value == null && !required) return ''
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
    fail(400, vi.checkField + label + '.')
  return value.trim()
}
export function record(value) {
  if (value === undefined) return {}
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 64)
    fail(400, vi.invalidConfig)
  for (const k of Object.keys(value))
    if (!/^[a-zA-Z][\w.-]{0,63}$/.test(k) || ['constructor', 'prototype', 'toString'].includes(k))
      fail(400, vi.invalidKey)
  return value
}
export function webUrl(value) {
  if (!value) return ''
  let url
  try {
    url = new URL(str(value, 'URL', LIMIT.urlLength, true))
  } catch {
    fail(400, vi.invalidUrl)
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    fail(400, vi.badUrlScheme)
  return url.href
}
export function tx(db, fn) {
  if (db.isTransaction) {
    const point = 'nested_' + id()
    db.exec('SAVEPOINT ' + point)
    try {
      const result = fn()
      db.exec('RELEASE ' + point)
      return result
    } catch (e) {
      db.exec('ROLLBACK TO ' + point)
      db.exec('RELEASE ' + point)
      throw e
    }
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = fn()
    db.exec('COMMIT')
    return value
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
export function openStore(filename, secret) {
  if (typeof secret !== 'string' || secret.length < 32 || secret.includes('replace-with-a-long'))
    throw Error(vi.initSecretRequired)
  const db = new DatabaseSync(filename)
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS metadata(k TEXT PRIMARY KEY,v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY,name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS members(workspace_id TEXT REFERENCES workspaces,user_id TEXT REFERENCES users,role TEXT NOT NULL,PRIMARY KEY(workspace_id,user_id));
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users,workspace_id TEXT REFERENCES workspaces,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY,workspace_id TEXT REFERENCES workspaces,email TEXT NOT NULL,role TEXT NOT NULL,expires INTEGER NOT NULL, UNIQUE(workspace_id,email));
    CREATE TABLE IF NOT EXISTS configs(workspace_id TEXT,platform TEXT,encrypted TEXT NOT NULL,PRIMARY KEY(workspace_id,platform));
    CREATE TABLE IF NOT EXISTS platform_defaults(workspace_id TEXT,platform TEXT,style TEXT NOT NULL,PRIMARY KEY(workspace_id,platform));
    CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces,name TEXT NOT NULL,platform TEXT NOT NULL,style TEXT NOT NULL,url TEXT NOT NULL,settings TEXT NOT NULL,encrypted TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS accounts_group ON accounts(workspace_id);
    CREATE TABLE IF NOT EXISTS styles(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,name TEXT NOT NULL,body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,scheduled_at TEXT,created_at TEXT NOT NULL,source_url TEXT NOT NULL,targets TEXT NOT NULL,series_id TEXT);
    CREATE INDEX IF NOT EXISTS posts_group ON posts(workspace_id,scheduled_at);
    CREATE TABLE IF NOT EXISTS requests(workspace_id TEXT,key TEXT,result TEXT NOT NULL,PRIMARY KEY(workspace_id,key));
    CREATE TABLE IF NOT EXISTS custom_platforms(id TEXT,workspace_id TEXT,name TEXT NOT NULL,formats TEXT NOT NULL,PRIMARY KEY(workspace_id,id));`)
  db.prepare("INSERT OR IGNORE INTO metadata VALUES('salt',?)").run(
    randomBytes(CRYPTO.saltBytes).toString('hex'),
  )
  const key = scryptSync(secret, db.prepare("SELECT v FROM metadata WHERE k='salt'").get().v, 32)
  const check = createHash('sha256').update(key).digest('hex')
  db.prepare("INSERT OR IGNORE INTO metadata VALUES('key-check',?)").run(check)
  if (!equal(check, db.prepare("SELECT v FROM metadata WHERE k='key-check'").get().v)) {
    db.close()
    throw Error(vi.wrongSecret)
  }
  function seal(obj, scope) {
    const iv = randomBytes(CRYPTO.gcmIvBytes),
      cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(Buffer.from(scope))
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()])
    return [iv, cipher.getAuthTag(), ciphertext].map((x) => x.toString('base64')).join('.')
  }
  function unseal(value, scope) {
    const [iv, tag, data] = value.split('.').map((x) => Buffer.from(x, 'base64'))
    const cipher = createDecipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(Buffer.from(scope))
    cipher.setAuthTag(tag)
    return JSON.parse(Buffer.concat([cipher.update(data), cipher.final()]).toString('utf8'))
  }
  return { db, seal, unseal }
}
export async function passwordHash(password) {
  if (
    typeof password !== 'string' ||
    password.length < LIMIT.minPasswordLength ||
    password.length > LIMIT.passwordLength
  )
    fail(400, vi.passwordLength)
  const salt = randomBytes(16).toString('hex')
  return salt + '.' + (await derive(password, salt, 32)).toString('hex')
}
export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > LIMIT.passwordLength) return false
  const [salt, hash] = stored.split('.')
  return timingSafeEqual(await derive(password, salt, 32), Buffer.from(hash, 'hex'))
}
