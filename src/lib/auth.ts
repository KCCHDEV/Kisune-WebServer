/** สมัคร / เข้าสู่ระบบ ด้วย cookie `session` ที่เซ็นลายเซ็นแล้ว (ตั้งค่าใน core/app.ts) เก็บแค่ id ผู้ใช้ */
import type { RouteContext } from '@core/route'
import { cache } from '@core/cache'
import { users, type User } from './db'

/** ผู้ใช้ที่ login อยู่ · บัญชีที่ถูกระงับถือว่าไม่ได้ login */
export function currentUser({ cookie }: Pick<RouteContext, 'cookie'>): User | null {
  const id = Number(cookie.session?.value)
  const user = Number.isInteger(id) && id > 0 ? users.find(id) : null
  return user && !user.banned ? user : null
}

/** ADMIN_EMAILS=a@x.com,b@y.com → บัญชีเหล่านี้เป็น admin อัตโนมัติตอนสมัคร/login (ใช้ตั้ง admin คนแรก) */
export function promoteIfAdminEmail(user: User) {
  const list = (process.env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  if (user.role !== 'admin' && list.includes(user.email)) users.setRole(user.id, 'admin')
}

export function login({ cookie }: Pick<RouteContext, 'cookie'>, userId: number) {
  cookie.session!.set({
    value: String(userId),
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 14,
    secure: process.env.NODE_ENV === 'production' && process.env.INSECURE_COOKIE !== '1',
  })
}

export const hashPassword = (pw: string) => Bun.password.hash(pw)
export const verifyPassword = (pw: string, hash: string) => Bun.password.verify(pw, hash)

/** จำกัดจำนวนครั้งต่อช่วงเวลา (เช่น กันเดารหัสผ่าน / สแปมฟอร์ม) · คืน true ถ้ายังทำได้ */
export function allow(key: string, max: number, seconds: number): boolean {
  const n = cache.incr(`rl:${key}`)
  if (n === 1) cache.expire(`rl:${key}`, seconds)
  return n <= max
}

/** IP ของผู้ใช้ (หลัง reverse proxy ให้ส่ง x-forwarded-for) */
export const clientIp = (ctx: { request: Request; server?: { requestIP(r: Request): { address: string } | null } | null }) =>
  ctx.request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || ctx.server?.requestIP(ctx.request)?.address || 'unknown'
