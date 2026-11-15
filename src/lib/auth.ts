/**
 * ระบบบัญชี Yurachi Studio — สมัคร/เข้าสู่ระบบ/โปรไฟล์ ด้วย bun:sqlite
 * รหัสผ่านเก็บด้วย scrypt + salt · session เป็น token สุ่มใน cookie httpOnly (เก็บเฉพาะ hash ในฐานข้อมูล)
 * ไฟล์ฐานข้อมูล: .data/auth.sqlite (เปลี่ยนด้วย AUTH_DB_PATH)
 */
import { Database } from 'bun:sqlite'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { projectFile } from '@core/files'

export interface UserProfile {
  id: string
  email: string
  name: string
  bio: string
  website: string
  createdAt: string
}
type UserRow = UserProfile & { passwordHash: string }

export const SESSION_COOKIE = 'yurachi_session'
export const SESSION_SECONDS = 60 * 60 * 24 * 7

export class AuthError extends Error {
  constructor(message: string, public status = 400) {
    super(message)
  }
}

let database: Database | undefined
function db() {
  if (database) return database
  const file = process.env.AUTH_DB_PATH || join(projectFile('.data'), 'auth.sqlite')
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  database = new Database(file, { create: true })
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL, passwordHash TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '', createdAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      tokenHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expiresAt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expiresAt);
    CREATE TABLE IF NOT EXISTS auth_limits (
      key TEXT PRIMARY KEY, hits INTEGER NOT NULL, resetsAt INTEGER NOT NULL
    );
  `)
  return database
}

const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    )
  })
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const publicProfile = (row: UserRow): UserProfile => ({
  id: row.id, email: row.email, name: row.name, bio: row.bio, website: row.website, createdAt: row.createdAt,
})

function validName(value: unknown) {
  const name = text(value)
  if (name.length < 2 || name.length > 50 || /\p{Cc}/u.test(name)) throw new AuthError('ชื่อที่แสดงต้องมี 2–50 ตัวอักษร')
  return name
}

function credentials(input: Record<string, unknown>) {
  const email = text(input.email).toLowerCase()
  const password = typeof input.password === 'string' ? input.password : ''
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AuthError('กรุณากรอกอีเมลที่ถูกต้อง')
  if (!password || password.length > 128) throw new AuthError('กรุณากรอกรหัสผ่านไม่เกิน 128 ตัวอักษร')
  return { email, password }
}

/** UPSERT ทำให้ตัวนับ atomic แม้หลาย process */
export function limitAuth(key: string, limit: number, windowMs = 15 * 60 * 1000) {
  const now = Date.now()
  db().query('DELETE FROM auth_limits WHERE resetsAt <= ?').run(now)
  const row = db()
    .query(
      `INSERT INTO auth_limits (key, hits, resetsAt) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET hits = auth_limits.hits + 1 RETURNING hits`,
    )
    .get(digest(key), now + windowMs) as { hits: number }
  if (row.hits > limit) throw new AuthError(`ลองหลายครั้งเกินไป กรุณารอ ${Math.ceil(windowMs / 60000)} นาทีแล้วลองใหม่`, 429)
}

export async function register(input: Record<string, unknown>) {
  const { email, password } = credentials(input)
  const name = validName(input.name)
  if (password.length < 8) throw new AuthError('รหัสผ่านต้องมี 8–128 ตัวอักษร')
  if (password !== input.confirmPassword) throw new AuthError('รหัสผ่านทั้งสองช่องไม่ตรงกัน')
  limitAuth(`register-email:${email}`, 5)
  const taken = () => db().query('SELECT id FROM users WHERE email = ?').get(email)
  if (taken()) throw new AuthError('อีเมลนี้ถูกใช้แล้ว กรุณาเข้าสู่ระบบ', 409)
  const salt = randomBytes(16).toString('hex')
  const passwordHash = `${salt}:${(await derive(password, salt)).toString('hex')}`
  const user: UserProfile = { id: randomUUID(), email, name, bio: '', website: '', createdAt: new Date().toISOString() }
  try {
    db()
      .query('INSERT INTO users (id, email, name, passwordHash, createdAt) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, email, name, passwordHash, user.createdAt)
  } catch (error) {
    if (taken()) throw new AuthError('อีเมลนี้ถูกใช้แล้ว กรุณาเข้าสู่ระบบ', 409)
    throw error
  }
  return user
}

export async function login(input: Record<string, unknown>) {
  const { email, password } = credentials(input)
  limitAuth(`login-email:${email}`, 10)
  const row = db().query('SELECT * FROM users WHERE email = ?').get(email) as UserRow | null
  // อีเมลที่ไม่มีในระบบก็ยังรัน scrypt เพื่อให้เวลาตรวจใกล้เคียงกัน
  const [salt, hash] = row?.passwordHash.split(':') ?? ['0'.repeat(32), '0'.repeat(128)]
  const actual = await derive(password, salt)
  if (!timingSafeEqual(actual, Buffer.from(hash, 'hex')) || !row) throw new AuthError('อีเมลหรือรหัสผ่านไม่ถูกต้อง', 401)
  return publicProfile(row)
}

/* ---------------------------------------------------------------- cookie */

function readCookie(request: Request, name: string) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return undefined
}

const cookieHeader = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`

/** สร้าง session ใหม่ แล้วคืนค่า Set-Cookie header */
export function createSession(userId: string, request: Request) {
  const token = randomBytes(32).toString('hex')
  const old = readCookie(request, SESSION_COOKIE)
  if (old) db().query('DELETE FROM sessions WHERE tokenHash = ?').run(digest(old))
  db().query('DELETE FROM sessions WHERE expiresAt <= ?').run(Date.now())
  db()
    .query('INSERT INTO sessions (tokenHash, userId, expiresAt) VALUES (?, ?, ?)')
    .run(digest(token), userId, Date.now() + SESSION_SECONDS * 1000)
  return cookieHeader(token, SESSION_SECONDS)
}

export function getCurrentUser(request: Request): UserProfile | null {
  const token = readCookie(request, SESSION_COOKIE)
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null
  const row = db()
    .query(
      `SELECT users.* FROM sessions JOIN users ON users.id = sessions.userId
       WHERE sessions.tokenHash = ? AND sessions.expiresAt > ?`,
    )
    .get(digest(token), Date.now()) as UserRow | null
  return row ? publicProfile(row) : null
}

/** ลบ session แล้วคืน Set-Cookie header ที่ล้าง cookie */
export function logout(request: Request) {
  const token = readCookie(request, SESSION_COOKIE)
  if (token) db().query('DELETE FROM sessions WHERE tokenHash = ?').run(digest(token))
  return cookieHeader('', 0)
}

export function getUserDisplayName(userId: string): string {
  const row = db().query('SELECT name FROM users WHERE id = ?').get(userId) as { name: string } | null
  return row?.name || 'ผู้ใช้'
}

export function updateProfile(userId: string, input: Record<string, unknown>): UserProfile {
  const name = validName(input.name)
  const bio = text(input.bio)
  const website = text(input.website)
  if (bio.length > 500) throw new AuthError('ข้อความแนะนำตัวต้องไม่เกิน 500 ตัวอักษร')
  if (website.length > 200) throw new AuthError('ลิงก์เว็บไซต์ต้องไม่เกิน 200 ตัวอักษร')
  if (website) {
    try {
      const url = new URL(website)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error()
    } catch {
      throw new AuthError('กรุณากรอกลิงก์เว็บไซต์ที่เริ่มต้นด้วย https:// หรือ http://')
    }
  }
  const row = db()
    .query('UPDATE users SET name = ?, bio = ?, website = ? WHERE id = ? RETURNING *')
    .get(name, bio, website, userId) as UserRow | null
  if (!row) throw new AuthError('กรุณาเข้าสู่ระบบอีกครั้ง', 401)
  return publicProfile(row)
}

/** บัญชีที่อยู่ใน ADMIN_EMAILS (คั่นด้วย ,) ลบความคิดเห็นของผู้อื่นได้ */
export function isAdmin(user: UserProfile | null) {
  const emails = (process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  return !!user && emails.includes(user.email.toLowerCase())
}

/* ------------------------------------------------------------ http helpers */

/** ตรวจ origin / content-type / ขนาด แล้วคืน body (Elysia parse JSON ให้แล้ว) */
export function checkAuthRequest(request: Request, body: unknown, maxBytes = 16_384): Record<string, unknown> {
  const origin = request.headers.get('origin')
  const url = new URL(request.url)
  const expected = process.env.APP_URL
    ? new URL(process.env.APP_URL).origin
    : new URL(`${url.protocol}//${request.headers.get('host') || url.host}`).origin
  if ((origin && origin !== expected) || request.headers.get('sec-fetch-site') === 'cross-site')
    throw new AuthError('ไม่อนุญาตคำขอจากเว็บไซต์อื่น', 403)
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    throw new AuthError('รูปแบบคำขอไม่ถูกต้อง', 415)
  if (Number(request.headers.get('content-length') ?? 0) > maxBytes) throw new AuthError('ข้อมูลมีขนาดใหญ่เกินไป', 413)
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AuthError('ข้อมูลไม่ถูกต้อง')
  return body as Record<string, unknown>
}

export const authResponse = (body: unknown, status = 200, cookie?: string) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) } })

export function authFailure(error: unknown) {
  if (error instanceof AuthError) return authResponse({ error: error.message }, error.status)
  console.error('Authentication request failed', error)
  return authResponse({ error: 'ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง' }, 500)
}
