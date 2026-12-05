// POST /admin/preview — แปลง Markdown เป็น HTML ให้ช่องตัวอย่างใน MarkdownEditor
import { defineRoute, t } from '@core/route'
import { markdown } from '../../lib/markdown'

export const POST = defineRoute({
  body: t.Object({ body: t.String({ maxLength: 50000 }) }),
  handler: ({ body, set }) => {
    set.headers['content-type'] = 'text/html; charset=utf-8'
    return markdown(body.body) || '<p class="muted">ตัวอย่างจะแสดงที่นี่</p>'
  },
})
