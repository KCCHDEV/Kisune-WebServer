// DELETE /admin/inquiries/:id
import { defineRoute, t } from '@core/route'
import { inquiries, type User } from '../../../lib/db'
import { audit } from '../../../lib/cms'

export const DELETE = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  handler: ({ params, user, set }) => {
    if (!inquiries.remove(params.id)) {
      set.status = 404
      return 'ไม่พบข้อความ'
    }
    audit.log((user as User).id, 'ลบข้อความติดต่อ', `inquiry:${params.id}`)
    return ''
  },
})
