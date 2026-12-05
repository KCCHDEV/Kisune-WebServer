// ทุกหน้าใน /admin/** ต้องเป็นทีมงาน (editor หรือ admin) — หน้าที่เฉพาะ admin อยู่ใน (owner)/ ซึ่งมี guard เพิ่มอีกชั้น
import { defineGuard } from '@core/route'
import { currentUser } from '../../lib/auth'
import { isStaff } from '../../lib/db'

export default defineGuard({
  derive: (ctx) => ({ user: currentUser(ctx) }),

  beforeHandle: ({ user, redirect, path, request, set }) => {
    if (isStaff(user)) return
    if (!user) {
      const next = `/login?next=${encodeURIComponent(path)}`
      if (request.headers.get('hx-request')) {
        set.headers['HX-Redirect'] = next
        return ''
      }
      return redirect(next)
    }
    set.status = 403
    return 'ไม่มีสิทธิ์เข้าถึงหลังบ้าน'
  },
})
