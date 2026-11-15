// POST /api/notes/:id/report — แจ้งว่าไม่เหมาะสม ครบเกณฑ์แล้วโน้ตจะถูกซ่อน
import { defineRoute } from '@core/route'
import { REPORT_THRESHOLD, clientKey, isHidden, mutate, rateLimited, writeNotes } from '../../../lib/notes'

export const POST = defineRoute({
  handler: async ({ request, params }) => {
    if (rateLimited(`report:${clientKey(request)}`, 10, 60_000)) {
      return Response.json({ error: 'แจ้งเยอะเกินไป' }, { status: 429 })
    }
    const result = await mutate(async (notes) => {
      const note = notes.find((item) => item.id === params.id)
      if (!note || isHidden(note)) return null
      note.reports += 1
      await writeNotes(notes)
      return { reports: note.reports, hidden: isHidden(note) }
    })
    if (!result) return Response.json({ error: 'ไม่พบโน้ตนี้' }, { status: 404 })
    return Response.json({ ...result, threshold: REPORT_THRESHOLD })
  },
})
