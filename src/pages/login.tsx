// GET /login
import type { RouteContext } from '@core/route'
import { StudioAccountShell, StudioAuthForm } from '@components'
import { getCurrentUser } from '../lib/auth'

export default function Login({ request, set }: RouteContext) {
  if (getCurrentUser(request)) return ((set.status = 302), (set.headers.location = '/profile'), '')
  return (
    <StudioAccountShell title="เข้าสู่ระบบ — Yurachi Studio">
      <StudioAuthForm mode="login" />
    </StudioAccountShell>
  )
}
