// GET/PUT/DELETE /api/chats/:id
import { defineRoute, t } from '@core/route'
import { deleteChat, getChat, updateChat } from '../../lib/store'

const params = t.Object({ id: t.String({ maxLength: 64 }) })
const notFound = { error: { message: 'ไม่พบแชทนี้' } }

export const GET = defineRoute({
  params,
  handler: ({ params, status }) => getChat(params.id) ?? status(404, notFound),
})

export const PUT = defineRoute({
  params,
  body: t.Object({
    title: t.Optional(t.String({ maxLength: 200 })),
    pinned: t.Optional(t.Boolean()),
    archived: t.Optional(t.Boolean()),
    messages: t.Optional(t.Array(t.Any())),
    space: t.Optional(t.Union([t.String({ maxLength: 64 }), t.Null()])), // null = ย้ายออกจาก project
  }),
  handler: ({ params, body, status }) => updateChat(params.id, body) ?? status(404, notFound),
})

export const DELETE = defineRoute({
  params,
  handler: ({ params, status }) => (deleteChat(params.id) ? { ok: true } : status(404, notFound)),
})
