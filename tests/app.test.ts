// bun test — ยิง Request เข้า app.handle() ตรงๆ ไม่ต้องเปิดพอร์ต
import { describe, expect, it } from 'bun:test'
import { createApp } from '../core/app'

const { app } = await createApp()

const get = (path: string, init?: RequestInit) => app.handle(new Request(`http://localhost${path}`, init))

describe('API', () => {
  it('guard กัน /api/admin ถ้าไม่มี key', async () => {
    expect((await get('/api/admin/stats')).status).toBe(401)
    expect((await get('/api/admin/stats', { headers: { 'x-api-key': 'dev-secret' } })).status).toBe(200)
  })

  it('ไม่พบ route ได้ 404 JSON', async () => {
    const res = await get('/api/nope')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Not Found' })
  })
})

describe('หน้าเว็บ', () => {
  it.each(['/', '/login', '/register', '/files', '/ai-rank'])('GET %s render ได้', async (path) => {
    const res = await get(path)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
  })

  it('หน้าโปรไฟล์ต้อง login ก่อน', async () => {
    const res = await get('/profile')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login')
  })
})

describe('ความเร็ว: บีบอัด + static', () => {
  it('บีบอัด brotli / gzip ตาม Accept-Encoding', async () => {
    const br = await get('/public/site.css', { headers: { 'accept-encoding': 'br, gzip' } })
    expect(br.headers.get('content-encoding')).toBe('br')
    const gz = await get('/public/site.css', { headers: { 'accept-encoding': 'gzip' } })
    expect(gz.headers.get('content-encoding')).toBe('gzip')
  })

  it('ไฟล์ static เสิร์ฟได้ และ ?v= ได้ cache 1 ปี', async () => {
    const css = await get('/public/site.css?v=1')
    expect(css.status).toBe(200)
    expect(css.headers.get('cache-control')).toContain('immutable')
    expect((await get('/public/js/field.js')).status).toBe(200)
    expect((await get('/public/nope.js')).status).toBe(404)
  })

  it('URL ระดับรากของ Studio (รูป/ไอคอน) ชี้ไปที่ public/', async () => {
    expect((await get('/images/yurachi-logo.png')).status).toBe(200)
    expect((await get('/favicon.ico')).status).toBe(200)
  })

  it('กัน path traversal ออกนอกโฟลเดอร์ public', async () => {
    expect((await get('/public/..%2Fpackage.json')).status).toBe(404)
  })
})
