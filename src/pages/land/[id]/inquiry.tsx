// POST /land/:id/inquiry — ผู้สนใจฝากข้อความถึงผู้ขาย (ไม่ต้อง login)
import { defineRoute, t } from '@core/route'
import { allow, clientIp } from '../../../lib/auth'
import { inquiries, isPublic, listings } from '../../../lib/db'

export const POST = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({
    name: t.String({ minLength: 1, maxLength: 80, error: 'กรอกชื่อ' }),
    phone: t.String({ minLength: 8, maxLength: 30, pattern: '^[0-9+()\\-\\s]+$', error: 'เบอร์โทรไม่ถูกต้อง' }),
    message: t.String({ minLength: 5, maxLength: 1000, error: 'ข้อความสั้นเกินไป' }),
  }),
  handler: (ctx) => {
    const l = listings.find(ctx.params.id)
    if (!l || l.status !== 'active' || !isPublic(l)) {
      ctx.set.status = 404
      return <div class="alert alert-error">ประกาศนี้ปิดรับข้อความแล้ว</div>
    }
    if (!allow(`inq:${clientIp(ctx as never)}`, 5, 600)) {
      ctx.set.status = 429
      return <div class="alert alert-error">ส่งข้อความบ่อยเกินไป กรุณารอสักครู่</div>
    }
    inquiries.create(l.id, { name: ctx.body.name.trim(), phone: ctx.body.phone.trim(), message: ctx.body.message.trim() })
    return <div class="alert alert-ok">ส่งข้อความถึงผู้ขายแล้ว ผู้ขายจะติดต่อกลับตามเบอร์ที่ให้ไว้</div>
  },
})
