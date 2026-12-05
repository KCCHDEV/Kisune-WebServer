// POST /agents/:id/review — ให้คะแนน + รีวิวนายหน้า (ต้อง login · 1 คน 1 รีวิวต่อนายหน้า · ห้ามรีวิวตัวเอง)
import { defineRoute, t } from '@core/route'
import { allow, currentUser } from '../../../lib/auth'
import { agents, reviews } from '../../../lib/agents'

export const POST = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({
    rating: t.Numeric({ minimum: 1, maximum: 5, error: 'เลือกคะแนน 1–5 ดาว' }),
    comment: t.String({ minLength: 10, maxLength: 1000, error: 'เขียนรีวิวอย่างน้อย 10 ตัวอักษร' }),
  }),
  handler: (ctx) => {
    const user = currentUser(ctx)
    if (!user) {
      ctx.set.headers['HX-Redirect'] = `/login?next=/agents/${ctx.params.id}`
      return ''
    }
    const a = agents.find(ctx.params.id)
    if (!a || !agents.isPublic(a)) {
      ctx.set.status = 404
      return <div class="alert alert-error">ไม่พบนายหน้า</div>
    }
    if (a.user_id === user.id) {
      ctx.set.status = 403
      return <div class="alert alert-error">รีวิวตัวเองไม่ได้</div>
    }
    if (!allow(`review:${user.id}`, 5, 3600)) {
      ctx.set.status = 429
      return <div class="alert alert-error">รีวิวบ่อยเกินไป กรุณารอสักครู่</div>
    }
    const rating = Math.round(ctx.body.rating)
    reviews.upsert(a.id, user.id, rating, ctx.body.comment.trim())
    ctx.set.headers['HX-Refresh'] = 'true'
    return ''
  },
})
