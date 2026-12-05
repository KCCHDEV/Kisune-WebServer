// POST /api/search — ค้นเว็บให้โมเดล (เครื่องมือ web_search)
import { defineRoute, t } from '@core/route'
import { search } from '../lib/web'

export const POST = defineRoute({
  body: t.Object({ query: t.String({ minLength: 1, maxLength: 500 }) }),
  handler: async ({ body, status }) => {
    try { return { results: await search(body.query) } } catch (e: any) { return status(502, { error: { message: e.message } }) }
  },
})
