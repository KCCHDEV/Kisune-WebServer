// AI Rank: อันดับโมเดล · ให้ดาว · ความคิดเห็น (SQLite ในหน่วยความจำ ดู tests/setup.ts)
import { describe, expect, it } from 'bun:test'
import { createApp } from '../core/app'

const { app } = await createApp()

const call = (path: string, method: string, body?: unknown, cookie?: string) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )

describe('AI Rank', () => {
  let session = ''

  it('อันดับโมเดลเปิดดูได้โดยไม่ต้อง login และเรียงตาม BenchLM', async () => {
    const { models } = await (await call('/api/ai-rank', 'GET')).json()
    expect(models.length).toBeGreaterThan(50)
    expect(models[0].sourceRank).toBe(1)
    expect(models[0].myRating).toBeNull()
  })

  it('ให้ดาวต้อง login', async () => {
    expect((await call('/api/ai-rank', 'POST', { modelId: 'gpt-4-1', score: 5 })).status).toBe(401)
    const reg = await call('/api/auth/register', 'POST', { name: 'นักรีวิว', email: 'rank@example.com', password: 'rank-pass-123', confirmPassword: 'rank-pass-123' })
    session = reg.headers.get('set-cookie')!.split(';')[0]
  })

  it('ให้ดาว 1–5 และแก้คะแนนได้ (หนึ่งบัญชีหนึ่งเสียง)', async () => {
    expect((await call('/api/ai-rank', 'POST', { modelId: 'gpt-4-1', score: 6 }, session)).status).toBe(400)
    expect((await call('/api/ai-rank', 'POST', { modelId: 'nope', score: 3 }, session)).status).toBe(404)
    await call('/api/ai-rank', 'POST', { modelId: 'gpt-4-1', score: 5 }, session)
    const { models } = await (await call('/api/ai-rank', 'POST', { modelId: 'gpt-4-1', score: 3 }, session)).json()
    const model = models.find((m: { id: string }) => m.id === 'gpt-4-1')
    expect(model.votes).toBe(1)
    expect(model.average).toBe(3)
    expect(model.myRating).toBe(3)
  })

  it('ความคิดเห็น: เพิ่ม · แบ่งหน้า · ลบได้เฉพาะของตัวเอง', async () => {
    expect((await call('/api/ai-rank/gpt-4-1/comments', 'POST', { text: 'ดีมาก' })).status).toBe(401)
    for (let i = 0; i < 3; i++) {
      const res = await call('/api/ai-rank/gpt-4-1/comments', 'POST', { text: `ความคิดเห็น <b>${i}</b>` }, session)
      expect(res.status).toBe(201)
    }
    const list = await (await call('/api/ai-rank/gpt-4-1/comments', 'GET', undefined, session)).json()
    expect(list.total).toBe(3)
    expect(list.comments[0].canDelete).toBe(true)
    expect(list.nextBefore).toBeNull()
    // คนอื่น (ไม่ login) ลบไม่ได้
    expect((await call('/api/ai-rank/gpt-4-1/comments', 'DELETE', { commentId: list.comments[0].id })).status).toBe(401)
    const del = await call('/api/ai-rank/gpt-4-1/comments', 'DELETE', { commentId: list.comments[0].id }, session)
    expect((await del.json()).total).toBe(2)
  })
})
