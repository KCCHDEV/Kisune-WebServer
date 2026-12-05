// POST /api/share — สร้าง/อัปเดตลิงก์แชร์ (ส่งเฉพาะข้อความในกิ่งที่เห็นอยู่) · DELETE — ยกเลิกลิงก์ทั้งหมด
import { defineRoute, t } from '@core/route'
import { createShare, deleteAllShares } from '../lib/store'

export const POST = defineRoute({
  body: t.Object({
    chatId: t.Optional(t.String({ maxLength: 64 })),
    title: t.String({ maxLength: 200 }),
    messages: t.Array(t.Object({ role: t.String({ maxLength: 20 }), content: t.String() }), { minItems: 1, maxItems: 2000 }),
  }),
  handler: ({ body }) => ({ token: createShare(body.chatId ?? null, body.title, body.messages) }),
})

export const DELETE = () => (deleteAllShares(), { ok: true })
