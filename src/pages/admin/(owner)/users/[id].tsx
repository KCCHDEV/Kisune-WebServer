// POST /admin/users/:id { role } หรือ { banned: '1' | '0' }
import { defineRoute, t } from '@core/route'
import { ROLES, users, type Role, type User } from '../../../../lib/db'
import { audit } from '../../../../lib/cms'
import { ROLE_LABEL, UserRow } from './index'

export const POST = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({ role: t.Optional(t.String()), banned: t.Optional(t.Union([t.Literal('0'), t.Literal('1')])) }),
  handler: ({ params, body, user, set }) => {
    const me = user as User
    const target = users.find(params.id)
    if (!target) {
      set.status = 404
      return 'ไม่พบผู้ใช้'
    }
    // กันล็อกตัวเองออกจากระบบ
    if (target.id === me.id) {
      set.status = 400
      return 'แก้สิทธิ์ของตัวเองไม่ได้'
    }
    if (body.role) {
      const role = ROLES.find((r) => r === body.role) as Role | undefined
      if (!role) {
        set.status = 422
        return 'สิทธิ์ไม่ถูกต้อง'
      }
      users.setRole(target.id, role)
      audit.log(me.id, 'เปลี่ยนสิทธิ์ผู้ใช้', `user:${target.id}`, `${target.email} → ${ROLE_LABEL[role]}`)
    }
    if (body.banned) {
      users.setBanned(target.id, body.banned === '1')
      audit.log(me.id, body.banned === '1' ? 'ระงับบัญชี' : 'ยกเลิกระงับบัญชี', `user:${target.id}`, target.email)
    }
    const row = users.list(target.email, 1, 1).items.find((u) => u.id === target.id)!
    return <UserRow u={row} me={me} />
  },
})
