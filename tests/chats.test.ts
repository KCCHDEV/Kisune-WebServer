// API แชท/การตั้งค่า (SQLite :memory: จาก tests/setup.ts) และ proxy ไป Omnirouter
import { afterAll, describe, expect, it } from 'bun:test'
import { createApp } from '../core/app'

const { app } = await createApp()
const call = async (method: string, path: string, body?: unknown) => {
  const res = await app.handle(new Request(`http://localhost${path}`, {
    method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
  }))
  return { status: res.status, json: await res.json().catch(() => null) as any, res }
}

// Omnirouter จำลอง: เก็บ body ที่ได้รับไว้ตรวจ
let got: any
const mock = Bun.serve({
  port: 0,
  async fetch(r) {
    got = { auth: r.headers.get('authorization'), body: await r.json().catch(() => null) }
    return new Response('data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } })
  },
})
afterAll(() => mock.stop())

describe('แชท', () => {
  it('สร้าง → ค้นหา → แก้ → ปักหมุด → เก็บถาวร → ลบ', async () => {
    const c = (await call('POST', '/api/chats', { title: 'สูตรต้มยำ', messages: [{ id: 'root', role: 'root' }, { id: 'a', parent: 'root', role: 'user', content: 'ใส่ข่าไหม' }] })).json
    expect(c.id).toBeString()
    expect((await call('GET', '/api/chats?q=ข่า')).json.map((x: any) => x.id)).toContain(c.id)
    expect((await call('GET', '/api/chats?q=ไม่มีแน่ๆ')).json).toEqual([])
    expect((await call('GET', '/api/chats?q=%25')).json).toEqual([]) // % ไม่ใช่ wildcard
    expect((await call('PUT', `/api/chats/${c.id}`, { title: 'ใหม่', pinned: true })).json).toMatchObject({ title: 'ใหม่', pinned: true })
    expect((await call('GET', `/api/chats/${c.id}`)).json.messages).toHaveLength(2)
    await call('PUT', `/api/chats/${c.id}`, { archived: true })
    expect((await call('GET', '/api/chats')).json.some((x: any) => x.id === c.id)).toBe(false)
    expect((await call('GET', '/api/chats?archived=1')).json.some((x: any) => x.id === c.id)).toBe(true)
    expect((await call('DELETE', `/api/chats/${c.id}`)).status).toBe(200)
    expect((await call('GET', `/api/chats/${c.id}`)).status).toBe(404)
  })

  it('ค่าเปิด/ปิด (prefs) เก็บที่ server ให้ทุกเครื่องเห็นตรงกัน · /api/version ตรงกับ meta build ในหน้า', async () => {
    expect((await call('PUT', '/api/settings', { prefs: { typing: false, tools: true } })).status).toBe(200)
    expect((await call('GET', '/api/settings')).json.prefs).toEqual({ typing: false, tools: true })
    expect((await call('PUT', '/api/settings', { prefs: { typing: 'no' } })).status).toBe(422)
    const { v } = (await call('GET', '/api/version')).json
    expect(v).toMatch(/^\d+(\.\d+)+$/)
    expect(await (await app.handle(new Request('http://localhost/'))).text()).toContain(`<meta name="build" content="${v}"`)
  })

  it('การตั้งค่า + system prompt ถูกส่งไป Omnirouter พร้อม key', async () => {
    process.env.OMNIROUTER_API_KEY = 'test-key'
    process.env.OMNIROUTER_BASE_URL = `http://localhost:${mock.port}/v1`
    await call('PUT', '/api/settings', { aboutMe: 'ชื่อเอ', memory: '- ชอบกาแฟ', temperature: 0.3 })
    const r = await call('POST', '/api/chat', { model: 'm', messages: [{ role: 'user', content: 'hi' }] })
    expect(r.status).toBe(200)
    expect(got.auth).toBe('Bearer test-key')
    expect(got.body.stream).toBe(true)
    expect(got.body.temperature).toBe(0.3)
    expect(got.body.messages[0].role).toBe('system')
    expect(got.body.messages[0].content).toContain('ชื่อเอ')
    expect(got.body.messages[0].content).toContain('ชอบกาแฟ')
    expect(got.body.messages[1]).toEqual({ role: 'user', content: 'hi' })
  })

  it('ไม่มี key = error ที่อ่านรู้เรื่อง', async () => {
    delete process.env.OMNIROUTER_API_KEY
    const r = await call('POST', '/api/chat', { model: 'm', messages: [{ role: 'user', content: 'hi' }] })
    expect(r.status).toBe(500)
    expect(r.json.error.message).toContain('OMNIROUTER_API_KEY')
  })
})
