// POST /api/fetch — อ่านหน้าเว็บเป็นข้อความให้โมเดล (เครื่องมือ fetch_url) · กันการอ่านเครือข่ายภายใน
import { defineRoute, t } from '@core/route'
import { fetchPage } from '../lib/web'

export const POST = defineRoute({
  body: t.Object({ url: t.String({ minLength: 8, maxLength: 2000 }) }),
  handler: async ({ body, status }) => {
    try { return await fetchPage(body.url) } catch (e: any) { return status(502, { error: { message: e.message } }) }
  },
})
