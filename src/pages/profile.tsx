// GET /profile — ต้อง login
import type { RouteContext } from '@core/route'
import { StudioAccountShell, StudioProfileForm } from '@components'
import { getCurrentUser } from '../lib/auth'

export default function Profile({ request, set }: RouteContext) {
  const user = getCurrentUser(request)
  if (!user) return ((set.status = 302), (set.headers.location = '/login'), '')
  return (
    <StudioAccountShell title="โปรไฟล์ — Yurachi Studio" user={user}>
      <StudioProfileForm user={user} />
    </StudioAccountShell>
  )
}
