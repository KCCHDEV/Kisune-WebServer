// งานตามเวลา: ตรวจ cron, รันแล้วคำตอบไปต่อท้ายแชท, runDue รันเฉพาะงานที่ถึงเวลา, ลบงานแชทยังอยู่
import { afterAll, describe, expect, it } from 'bun:test'
import { createApp } from '../core/app'
import { db } from '../src/lib/db'
import { runDue } from '../src/lib/tasks'

const { app } = await createApp()
const call = async (method: string, path: string, body?: unknown) => {
  const res = await app.handle(new Request(`http://localhost${path}`, {
    method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
  }))
  return { status: res.status, json: (await res.json().catch(() => null)) as any }
}

let got: any, n = 0
const mock = Bun.serve({
  port: 0,
  async fetch(r) {
    got = await r.json()
    return Response.json({ model: 'gemini-real', choices: [{ message: { role: 'assistant', content: `สรุปรอบที่ ${++n}` } }] })
  },
})
afterAll(() => mock.stop())
const useMock = () => { process.env.OMNIROUTER_API_KEY = 'k'; process.env.OMNIROUTER_BASE_URL = `http://localhost:${mock.port}/v1` }

describe('งานตามเวลา', () => {
  it('ตรวจข้อมูลเข้าและ cron', async () => {
    expect((await call('POST', '/api/tasks', { title: 'x', prompt: 'p', cron: '99 9 * * *', model: 'm' })).status).toBe(422)
    expect((await call('POST', '/api/tasks', { title: '', prompt: 'p', cron: '0 9 * * *', model: 'm' })).status).toBe(422)
    const t = (await call('POST', '/api/tasks', { title: 'ข่าวเช้า', prompt: 'สรุปข่าว', cron: '0 9 * * *', model: 'm' })).json
    expect(t).toMatchObject({ title: 'ข่าวเช้า', enabled: true, web: false, chat_id: null })
    expect(new Date(t.next_run).getHours()).toBe(9)
    expect((await call('PUT', `/api/tasks/${t.id}`, { cron: 'bad' })).status).toBe(422)
    expect((await call('PUT', '/api/tasks/nope', { enabled: false })).status).toBe(404)
  })

  it('รันเดี๋ยวนี้ → คำตอบต่อท้ายแชทของงาน (tree ถูกต้อง) · รันซ้ำต่อกิ่งเดิม', async () => {
    useMock()
    const t = (await call('POST', '/api/tasks', { title: 'สรุป', prompt: 'สรุปวันนี้', cron: '0 8 * * 1-5', model: 'auto' })).json
    const r1 = (await call('POST', `/api/tasks/${t.id}`)).json
    expect(r1.chat_id).toBeTruthy()
    expect(r1.last_error).toBeNull()
    expect(got.model).toBe('auto')
    expect(got.messages.at(-1)).toEqual({ role: 'user', content: 'สรุปวันนี้' })
    expect(got.messages[0].content).toContain('งานตามเวลา "สรุป"')
    await call('POST', `/api/tasks/${t.id}`)
    const c = (await call('GET', `/api/chats/${r1.chat_id}`)).json
    expect(c.title).toBe('สรุป')
    const ms = c.messages
    const [u1, a1, u2, a2] = ms.slice(1)
    expect([u1.parent, a1.parent, u2.parent, a2.parent]).toEqual(['root', u1.id, a1.id, u2.id])
    expect(a2).toMatchObject({ role: 'assistant', served: 'gemini-real', content: expect.stringContaining('สรุปรอบที่') })
    expect(ms[0].active).toBe(u1.id)
    expect((await call('DELETE', `/api/tasks/${t.id}`)).json).toEqual({ ok: true })
    expect((await call('GET', `/api/chats/${r1.chat_id}`)).status).toBe(200)
  })

  it('runDue รันเฉพาะงานที่เปิดและถึงเวลา แล้วเลื่อนรอบถัดไป', async () => {
    useMock()
    db.exec('DELETE FROM tasks')
    const due = (await call('POST', '/api/tasks', { title: 'ถึงเวลา', prompt: 'a', cron: '0 7 * * *', model: 'm' })).json
    const off = (await call('POST', '/api/tasks', { title: 'ปิดอยู่', prompt: 'b', cron: '0 7 * * *', model: 'm' })).json
    const later = (await call('POST', '/api/tasks', { title: 'ยังไม่ถึง', prompt: 'c', cron: '0 7 * * *', model: 'm' })).json
    await call('PUT', `/api/tasks/${off.id}`, { enabled: false })
    db.query('UPDATE tasks SET next_run = ? WHERE id IN (?, ?)').run(Date.now() - 1000, due.id, off.id)
    expect(await runDue()).toBe(1)
    const list = (await call('GET', '/api/tasks')).json
    const by = (id: string) => list.find((x: any) => x.id === id)
    expect(by(due.id).last_run).toBeTruthy()
    expect(by(due.id).next_run).toBeGreaterThan(Date.now())
    expect(by(off.id).last_run).toBeNull()
    expect(by(later.id).last_run).toBeNull()
  })
})
