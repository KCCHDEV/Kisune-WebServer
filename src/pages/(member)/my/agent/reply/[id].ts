// POST /my/agent/reply/:id { reply } — นายหน้าตอบรีวิวของตัวเอง (ส่งข้อความว่าง = ลบคำตอบ)
import { defineRoute, t } from '@core/route'
import { agents, reviews } from '../../../../../lib/agents'
import type { User } from '../../../../../lib/db'

export const POST = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({ reply: t.String({ maxLength: 600 }) }),
  handler: ({ params, body, user, set }) => {
    const a = agents.byUser((user as User).id)
    if (!a || !reviews.reply(params.id, a.id, body.reply.trim())) {
      set.status = 404
      return 'ไม่พบรีวิว'
    }
    set.headers['HX-Refresh'] = 'true'
    return ''
  },
})
