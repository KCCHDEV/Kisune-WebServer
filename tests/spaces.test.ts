// Projects และ GPTs: CRUD, ย้ายแชทเข้า/ออก, คำสั่ง + ไฟล์ความรู้ถูกส่งใน system prompt, ลบแล้วแชทยังอยู่
import { afterAll, describe, expect, it } from 'bun:test'
import { createApp } from '../core/app'

const { app } = await createApp()
const call = async (method: string, path: string, body?: unknown) => {
  const res = await app.handle(new Request(`http://localhost${path}`, {
    method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
  }))
  return { status: res.status, json: (await res.json().catch(() => null)) as any }
}

let got: any
const mock = Bun.serve({
  port: 0,
  async fetch(r) {
    got = await r.json()
    return new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } })
  },
})
afterAll(() => mock.stop())

describe('Projects และ GPTs', () => {
  it('สร้าง/แก้/ลิสต์ และตรวจข้อมูลเข้า', async () => {
    expect((await call('POST', '/api/spaces', { kind: 'folder', name: 'x' })).status).toBe(422)
    expect((await call('POST', '/api/spaces', { kind: 'project', name: '' })).status).toBe(422)
    const p = (await call('POST', '/api/spaces', { kind: 'project', name: 'งานวิจัย', instructions: 'ตอบเป็นภาษาทางการ' })).json
    expect(p).toMatchObject({ kind: 'project', name: 'งานวิจัย', instructions: 'ตอบเป็นภาษาทางการ', files: [], starters: [] })
    const g = (await call('PUT', `/api/spaces/${p.id}`, { files: [{ name: 'notes.txt', text: 'รหัสโครงการ ABC-42' }] })).json
    expect(g.files).toEqual([{ name: 'notes.txt', text: 'รหัสโครงการ ABC-42' }])
    expect(g.name).toBe('งานวิจัย') // ฟิลด์ที่ไม่ส่งไม่ถูกล้าง
    expect((await call('PUT', '/api/spaces/nope', { name: 'x' })).status).toBe(404)
    expect((await call('GET', '/api/spaces')).json.map((s: any) => s.id)).toContain(p.id)
  })

  it('แชทใน project: คำสั่ง + ไฟล์ความรู้อยู่ใน system prompt · ลบ project แล้วแชทยังอยู่', async () => {
    process.env.OMNIROUTER_API_KEY = 'k'
    process.env.OMNIROUTER_BASE_URL = `http://localhost:${mock.port}/v1`
    const p = (await call('POST', '/api/spaces', { kind: 'project', name: 'โปรเจกต์ A', instructions: 'ใช้หน่วยเมตริก', files: [{ name: 'spec.md', text: 'ความยาว 12 เมตร' }] })).json
    const c = (await call('POST', '/api/chats', { title: 'คุย', space: p.id })).json
    expect(c.space).toBe(p.id)
    expect((await call('POST', '/api/chats', { title: 'ผี', space: 'ไม่มีจริง' })).json.space).toBeNull()

    await call('POST', '/api/chat', { model: 'm', space: p.id, messages: [{ role: 'user', content: 'ยาวเท่าไร' }] })
    const sys = got.messages[0].content
    expect(sys).toContain('โปรเจกต์ A')
    expect(sys).toContain('ใช้หน่วยเมตริก')
    expect(sys).toContain('--- ไฟล์: spec.md ---\nความยาว 12 เมตร')

    await call('POST', '/api/chat', { model: 'm', messages: [{ role: 'user', content: 'hi' }] })
    expect(got.messages[0].content).not.toContain('โปรเจกต์ A') // แชทนอก project ไม่ได้คำสั่งของ project
    expect(got.messages[0].content).toContain('คุณคือ "เนย"') // ตัวตนเริ่มต้นของผู้ช่วย

    expect((await call('PUT', `/api/chats/${c.id}`, { space: null })).json.space).toBeNull()
    await call('PUT', `/api/chats/${c.id}`, { space: p.id })
    expect((await call('DELETE', `/api/spaces/${p.id}`)).json).toEqual({ ok: true })
    const after = (await call('GET', `/api/chats/${c.id}`)).json
    expect(after.title).toBe('คุย')
    expect(after.space).toBeNull()
  })

  it('GPT: ใช้ชื่อ + คำสั่งเป็นตัวตน และไฟล์ใหญ่ถูกตัด', async () => {
    const big = 'ก'.repeat(250_000)
    const g = (await call('POST', '/api/spaces', { kind: 'gpt', name: 'ครูคณิต', description: 'สอนเลขแบบทีละขั้น', instructions: 'อธิบายทีละขั้น', starters: ['สอนเศษส่วน'], files: [{ name: 'big.txt', text: big }] })).json
    expect(g.starters).toEqual(['สอนเศษส่วน'])
    await call('POST', '/api/chat', { model: 'm', space: g.id, messages: [{ role: 'user', content: 'hi' }] })
    const sys = got.messages[0].content
    expect(sys).toContain('คุณคือ "ครูคณิต" — สอนเลขแบบทีละขั้น')
    expect(sys).toContain('อธิบายทีละขั้น')
    expect(sys).toContain('[…ตัดส่วนที่เหลือ]')
    expect(sys.length).toBeLessThan(210_000)
  })

  it('คิดนานขึ้น: effort → reasoning_effort, ไม่ส่งก็ไม่ใส่', async () => {
    await call('POST', '/api/chat', { model: 'm', effort: 'high', messages: [{ role: 'user', content: 'hi' }] })
    expect(got.reasoning_effort).toBe('high')
    await call('POST', '/api/chat', { model: 'm', messages: [{ role: 'user', content: 'hi' }] })
    expect(got.reasoning_effort).toBeUndefined()
    expect((await call('POST', '/api/chat', { model: 'm', effort: 'max', messages: [{ role: 'user', content: 'hi' }] })).status).toBe(422)
  })
})
