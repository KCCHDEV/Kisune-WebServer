// GET /api/chats?q=&archived=1 — รายการแชท (ค้นหาได้) · POST — สร้างแชทใหม่ · DELETE — ลบทั้งหมด
import { defineRoute, t } from '@core/route'
import { createChat, deleteAllChats, listChats } from '../../lib/store'

export const GET = defineRoute({
  query: t.Object({ q: t.Optional(t.String({ maxLength: 200 })), archived: t.Optional(t.String()) }),
  handler: ({ query }) => listChats(query.q ?? '', query.archived === '1'),
})

export const POST = defineRoute({
  body: t.Object({ title: t.Optional(t.String({ maxLength: 200 })), messages: t.Optional(t.Array(t.Any())), space: t.Optional(t.String({ maxLength: 64 })) }),
  handler: ({ body }) => createChat(body),
})

export const DELETE = () => (deleteAllChats(), { ok: true })
