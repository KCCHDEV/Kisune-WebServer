// GET/POST /api/notes — กระดานปัญหาสาธารณะ
import { defineRoute } from '@core/route'
import { LIMITS, clean, clientKey, listNotes, mutate, newNote, rateLimited, writeNotes } from '../../lib/notes'

const noStore = { 'cache-control': 'no-store' }

export const GET = async () => Response.json({ notes: await listNotes(), threshold: LIMITS.maxNotes }, { headers: noStore })

export const POST = defineRoute({
  handler: async ({ request, body }) => {
    if (rateLimited(`note:${clientKey(request)}`, 6, 60_000)) {
      return Response.json({ error: 'ช้าไปหน่อย ลองอีกที' }, { status: 429 })
    }
    if (!body || typeof body !== 'object') return Response.json({ error: 'รูปแบบไม่ถูกต้อง' }, { status: 400 })
    const input = body as Record<string, unknown>

    const problem = clean(input.problem, LIMITS.problem)
    const want = clean(input.want, LIMITS.want)
    const author = clean(input.author, LIMITS.author)
    if (problem.length < 4) return Response.json({ error: 'เขียนปัญหาให้ชัดกว่านี้หน่อย' }, { status: 400 })
    const role = typeof input.role === 'string' && input.role ? clean(input.role, 20) : null

    const note = await mutate(async (notes) => {
      const created = newNote({ problem, want, author, role })
      notes.push(created)
      // เก่าสุดอยู่หน้า — ตัดจากหัวเมื่อเกินจำนวน
      if (notes.length > LIMITS.maxNotes) notes.splice(0, notes.length - LIMITS.maxNotes)
      await writeNotes(notes)
      return created
    })
    return Response.json({ note }, { status: 201 })
  },
})
