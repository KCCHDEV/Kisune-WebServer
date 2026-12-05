// POST /logout — ลบ cookie แล้วกลับหน้าแรก
import type { RouteContext } from '@core/route'

export const POST = ({ cookie, set }: RouteContext) => {
  cookie.session?.remove()
  set.headers['HX-Redirect'] = '/'
  return ''
}
