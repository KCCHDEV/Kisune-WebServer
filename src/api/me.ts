// GET/POST/DELETE /api/me — ตัวอย่าง ctx.session (ข้อมูลอยู่ใน SQLite, cookie เก็บแค่ id ที่เซ็นลายเซ็น)
import { defineRoute, t, type RouteContext } from '@core/route'

export const GET = ({ session }: RouteContext) => ({ user: session.get<string>('user') ?? null })

export const POST = defineRoute({
  body: t.Object({ name: t.String({ minLength: 1, maxLength: 30 }) }),
  handler: ({ body, session }) => {
    session.set('user', body.name.trim())
    session.regenerate() // เปลี่ยน id หลัง login
    return { user: body.name.trim() }
  },
})

export const DELETE = ({ session }: RouteContext) => {
  session.destroy()
  return { user: null }
}
