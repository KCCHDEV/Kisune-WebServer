// ผู้ใช้ / ตั้งค่าเว็บ / บันทึกการทำงาน — เฉพาะ admin (editor เข้าไม่ได้)
import { defineGuard } from '@core/route'
import { isAdmin } from '../../../lib/db'

export default defineGuard({
  beforeHandle: ({ user, set }) => {
    if (isAdmin(user)) return
    set.status = 403
    return 'เฉพาะผู้ดูแลระบบ (admin)'
  },
})
