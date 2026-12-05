// PUT /api/spaces/:id — แก้ชื่อ/คำสั่ง/ไฟล์ · DELETE — ลบ (แชทในนั้นไม่ถูกลบ ย้ายกลับไปประวัติปกติ)
import { defineRoute, t } from '@core/route'
import { deleteSpace, updateSpace } from '../../lib/store'
import { spaceFields } from '../../lib/space-schema'

const params = t.Object({ id: t.String({ maxLength: 64 }) })
const notFound = { error: { message: 'ไม่พบโปรเจกต์/GPT นี้' } }

export const PUT = defineRoute({
  params,
  body: t.Object({ name: t.Optional(t.String({ minLength: 1, maxLength: 80 })), ...spaceFields }),
  handler: ({ params, body, status }) => updateSpace(params.id, body) ?? status(404, notFound),
})

export const DELETE = defineRoute({
  params,
  handler: ({ params, status }) => (deleteSpace(params.id) ? { ok: true } : status(404, notFound)),
})
