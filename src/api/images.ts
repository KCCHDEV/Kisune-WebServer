// POST /api/images — ค้นรูปประกอบคำตอบให้โมเดล (เครื่องมือ image_search)
import { defineRoute, t } from '@core/route'
import { images } from '../lib/web'

export const POST = defineRoute({
  body: t.Object({ query: t.String({ minLength: 1, maxLength: 300 }) }),
  handler: async ({ body, status }) => {
    try { return { results: await images(body.query) } } catch (e: any) { return status(502, { error: { message: e.message } }) }
  },
})
