// GET /api/tasks — งานตามเวลาทั้งหมด · POST — สร้าง ({ title, prompt, cron, model, web })
import { defineRoute, t } from '@core/route'
import { createTask, listTasks, nextRun } from '../../lib/tasks'

export const GET = () => listTasks()

export const POST = defineRoute({
  body: t.Object({
    title: t.String({ minLength: 1, maxLength: 80 }), prompt: t.String({ minLength: 1, maxLength: 4000 }),
    cron: t.String({ minLength: 9, maxLength: 64 }), model: t.String({ minLength: 1, maxLength: 200 }), web: t.Optional(t.Boolean()),
  }),
  handler: ({ body, status }) => {
    try { nextRun(body.cron) } catch (e: any) { return status(422, { error: { message: e.message } }) }
    return createTask(body)
  },
})
