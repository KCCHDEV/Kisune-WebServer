// ระบบบัญชี: สมัคร → session → โปรไฟล์ → ออกจากระบบ (ใช้ SQLite ในหน่วยความจำ ดู tests/setup.ts)
import { describe, expect, it } from 'bun:test'
import { createApp } from '../core/app'

const { app } = await createApp()

const call = (path: string, method: string, body?: unknown, cookie?: string, headers: Record<string, string> = {}) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )

const cookieOf = (res: Response) => res.headers.get('set-cookie')!.split(';')[0]

const account = { name: 'ทดสอบ', email: 'Tester@Example.com', password: 'correct-horse', confirmPassword: 'correct-horse' }

describe('บัญชีผู้ใช้', () => {
  let session = ''

  it('สมัครสมาชิกแล้วได้ session cookie แบบ httpOnly', async () => {
    const res = await call('/api/auth/register', 'POST', account)
    expect(res.status).toBe(201)
    expect(res.headers.get('set-cookie')).toContain('HttpOnly')
    const { user } = await res.json()
    expect(user.email).toBe('tester@example.com')
    expect(user.passwordHash).toBeUndefined()
    session = cookieOf(res)
  })

  it('สมัครอีเมลซ้ำไม่ได้ (ไม่สนตัวพิมพ์เล็กใหญ่)', async () => {
    expect((await call('/api/auth/register', 'POST', { ...account, email: 'TESTER@example.com' })).status).toBe(409)
  })

  it('รหัสผ่านสั้น/ไม่ตรงกัน = 400', async () => {
    expect((await call('/api/auth/register', 'POST', { ...account, email: 'a@b.co', password: 'short', confirmPassword: 'short' })).status).toBe(400)
    expect((await call('/api/auth/register', 'POST', { ...account, email: 'c@b.co', confirmPassword: 'different-pass' })).status).toBe(400)
  })

  it('session อ่านผู้ใช้ได้ และไม่มี cookie = null', async () => {
    const me = await (await call('/api/auth/session', 'GET', undefined, session)).json()
    expect(me.user.name).toBe('ทดสอบ')
    expect((await (await call('/api/auth/session', 'GET')).json()).user).toBeNull()
  })

  it('login ผิดรหัส = 401 · ถูก = 200', async () => {
    expect((await call('/api/auth/login', 'POST', { email: account.email, password: 'wrong-password' })).status).toBe(401)
    const ok = await call('/api/auth/login', 'POST', { email: account.email, password: account.password })
    expect(ok.status).toBe(200)
    session = cookieOf(ok)
  })

  it('กันคำขอข้ามเว็บไซต์ และต้องเป็น JSON', async () => {
    expect((await call('/api/auth/login', 'POST', {}, undefined, { origin: 'https://evil.example' })).status).toBe(403)
    const res = await app.handle(new Request('http://localhost/api/auth/login', { method: 'POST', body: 'x=1' }))
    expect(res.status).toBe(415)
  })

  it('แก้โปรไฟล์ต้อง login และตรวจลิงก์เว็บไซต์', async () => {
    expect((await call('/api/profile', 'PATCH', { name: 'x y' })).status).toBe(401)
    const bad = await call('/api/profile', 'PATCH', { name: 'ชื่อใหม่', website: 'javascript:alert(1)' }, session)
    expect(bad.status).toBe(400)
    const ok = await call('/api/profile', 'PATCH', { name: 'ชื่อใหม่', bio: 'สวัสดี', website: 'https://example.com' }, session)
    expect(ok.status).toBe(200)
    expect((await ok.json()).user.name).toBe('ชื่อใหม่')
  })

  it('หน้า /profile: ไม่ login ส่งไป /login · login แล้วเห็นชื่อ', async () => {
    const anon = await call('/profile', 'GET')
    expect(anon.status).toBe(302)
    expect(anon.headers.get('location')).toBe('/login')
    const html = await (await call('/profile', 'GET', undefined, session)).text()
    expect(html).toContain('ชื่อใหม่')
    expect((await call('/login', 'GET', undefined, session)).headers.get('location')).toBe('/profile')
  })

  it('ออกจากระบบแล้ว session ใช้ไม่ได้', async () => {
    const out = await call('/api/auth/logout', 'POST', {}, session)
    expect(out.status).toBe(200)
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0')
    expect((await (await call('/api/auth/session', 'GET', undefined, session)).json()).user).toBeNull()
  })
})
