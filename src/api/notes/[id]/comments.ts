// POST /api/notes/:id/comments
import { defineRoute } from '@core/route'
import { LIMITS, clean, clientKey, isHidden, mutate, newComment, rateLimited, writeNotes } from '../../../lib/notes'

export const POST = defineRoute({
  handler: async ({ request, params, body }) => {
    if (rateLimited(`comment:${clientKey(request)}`, 12, 60_000)) {
      return Response.json({ error: 'ส่งบ่อยเกินไป พักก่อนนะ' }, { status: 429 })
    }
    if (!body || typeof body !== 'object') return Response.json({ error: 'รูปแบบไม่ถูกต้อง' }, { status: 400 })
    const input = body as Record<string, unknown>

    const text = clean(input.text, LIMITS.comment)
    if (text.length < 2) return Response.json({ error: 'เขียนอะไรสักหน่อย' }, { status: 400 })
    const author = clean(input.author, LIMITS.author)
    const parentId = typeof input.parentId === 'string' ? input.parentId : null

    const result = await mutate(async (notes) => {
      const note = notes.find((item) => item.id === params.id)
      if (!note || isHidden(note)) return null
      // รับ parent เฉพาะที่อยู่ในโน้ตนี้จริง
      const parent = parentId && note.comments.some((c) => c.id === parentId) ? parentId : null
      const comment = newComment({ text, author, parentId: parent })
      note.comments.push(comment)
      if (note.comments.length > LIMITS.maxComments) note.comments.splice(0, note.comments.length - LIMITS.maxComments)
      await writeNotes(notes)
      return comment
    })

    if (!result) return Response.json({ error: 'ไม่พบโน้ตนี้' }, { status: 404 })
    return Response.json({ comment: result }, { status: 201 })
  },
})
