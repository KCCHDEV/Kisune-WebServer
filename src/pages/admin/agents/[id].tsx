// POST /admin/agents/:id { action: verify | reject | suspend, reason? }
import { defineRoute, t } from '@core/route'
import { agents } from '../../../lib/agents'
import type { User } from '../../../lib/db'
import { audit } from '../../../lib/cms'
import { AdminAgentRow } from './index'

const LABEL = { verify: 'ยืนยันนายหน้า', reject: 'ไม่ผ่านการตรวจสอบนายหน้า', suspend: 'ระงับนายหน้า' } as const
const STATUS = { verify: 'verified', reject: 'rejected', suspend: 'suspended' } as const

export const POST = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({
    action: t.Union([t.Literal('verify'), t.Literal('reject'), t.Literal('suspend')]),
    reason: t.Optional(t.String({ maxLength: 300 })),
  }),
  handler: ({ params, body, user, set }) => {
    const a = agents.find(params.id)
    if (!a) {
      set.status = 404
      return 'ไม่พบนายหน้า'
    }
    const reason = (body.reason ?? '').trim()
    if (body.action === 'verify' && !a.license_no) {
      set.status = 422
      return 'ยังไม่มีเลขใบอนุญาต ยืนยันไม่ได้'
    }
    agents.setStatus(a.id, STATUS[body.action], reason)
    audit.log((user as User).id, LABEL[body.action], `agent:${a.id}`, reason ? `${a.display_name} — ${reason}` : a.display_name)
    return <AdminAgentRow a={agents.find(a.id)!} />
  },
})
