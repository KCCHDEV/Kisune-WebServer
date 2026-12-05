// PUT /api/tasks/:id — แก้/เปิด-ปิด · POST — รันเดี๋ยวนี้ · DELETE — ลบ (แชทผลลัพธ์ยังอยู่)
import { defineRoute, t } from '@core/route'
import { deleteTask, getTask, nextRun, runTask, updateTask } from '../../lib/tasks'

const params = t.Object({ id: t.String({ maxLength: 64 }) })
const notFound = { error: { message: 'ไม่พบงานนี้' } }

export const PUT = defineRoute({
  params,
  body: t.Object({
    title: t.Optional(t.String({ minLength: 1, maxLength: 80 })), prompt: t.Optional(t.String({ minLength: 1, maxLength: 4000 })),
    cron: t.Optional(t.String({ minLength: 9, maxLength: 64 })), model: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
    web: t.Optional(t.Boolean()), enabled: t.Optional(t.Boolean()),
  }),
  handler: ({ params, body, status }) => {
    if (body.cron) try { nextRun(body.cron) } catch (e: any) { return status(422, { error: { message: e.message } }) }
    return updateTask(params.id, body) ?? status(404, notFound)
  },
})

export const POST = defineRoute({
  params,
  handler: async ({ params, status }) => (getTask(params.id) ? await runTask(params.id) : status(404, notFound)),
})

export const DELETE = defineRoute({
  params,
  handler: ({ params, status }) => (deleteTask(params.id).changes ? { ok: true } : status(404, notFound)),
})
