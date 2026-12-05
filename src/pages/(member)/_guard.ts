// ทุกหน้าในกลุ่มนี้ (/post, /my, …) ต้อง login — ถ้ายังไม่ login ส่งไปหน้า login แล้วกลับมาที่เดิม
import { defineGuard } from '@core/route'
import { currentUser } from '../../lib/auth'

export default defineGuard({
  derive: (ctx) => ({ user: currentUser(ctx) }),

  beforeHandle: ({ user, redirect, path, request, set }) => {
    if (user) return
    const next = encodeURIComponent(path)
    // htmx (POST/DELETE) ให้ browser เปลี่ยนหน้าเอง ไม่ใช่ swap เนื้อหา
    if (request.headers.get('hx-request')) {
      set.headers['HX-Redirect'] = `/login?next=${next}`
      return ''
    }
    return redirect(`/login?next=${next}`)
  },
})
