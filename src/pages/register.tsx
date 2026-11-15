// GET /register
import type { RouteContext } from '@core/route'
import { StudioAccountShell, StudioAuthForm } from '@components'
import { getCurrentUser } from '../lib/auth'

export default function Register({ request, set }: RouteContext) {
  if (getCurrentUser(request)) return ((set.status = 302), (set.headers.location = '/profile'), '')
  return (
    <StudioAccountShell title="สมัครสมาชิก — Yurachi Studio">
      <StudioAuthForm mode="register" />
    </StudioAccountShell>
  )
}
