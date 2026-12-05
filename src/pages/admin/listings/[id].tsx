// POST /admin/listings/:id { action, reason? } · DELETE /admin/listings/:id
import { defineRoute, t } from '@core/route'
import { listings, type User } from '../../../lib/db'
import { audit } from '../../../lib/cms'
import { deleteImages } from '../../../lib/uploads'
import { AdminListingRow } from './index'

const params = t.Object({ id: t.Numeric() })

const LABEL = { approve: 'อนุมัติประกาศ', reject: 'ไม่อนุมัติประกาศ', feature: 'ตั้งเป็นประกาศแนะนำ', unfeature: 'เลิกแนะนำประกาศ' } as const

export const POST = defineRoute({
  params,
  body: t.Object({
    action: t.Union([t.Literal('approve'), t.Literal('reject'), t.Literal('feature'), t.Literal('unfeature')]),
    reason: t.Optional(t.String({ maxLength: 300 })),
  }),
  handler: ({ params, body, user, set }) => {
    const l = listings.find(params.id)
    if (!l) {
      set.status = 404
      return 'ไม่พบประกาศ'
    }
    const reason = (body.reason ?? '').trim()
    if (body.action === 'approve') listings.moderate(l.id, 'approved')
    if (body.action === 'reject') listings.moderate(l.id, 'rejected', reason)
    if (body.action === 'feature') listings.setFeatured(l.id, true)
    if (body.action === 'unfeature') listings.setFeatured(l.id, false)
    audit.log((user as User).id, LABEL[body.action], `listing:${l.id}`, body.action === 'reject' && reason ? `${l.title} — ${reason}` : l.title)
    return <AdminListingRow l={listings.find(l.id)!} />
  },
})

export const DELETE = defineRoute({
  params,
  handler: async ({ params, user, set }) => {
    const l = listings.find(params.id)
    if (!l || !listings.adminRemove(l.id)) {
      set.status = 404
      return 'ไม่พบประกาศ'
    }
    await deleteImages(l.images)
    audit.log((user as User).id, 'ลบประกาศ', `listing:${l.id}`, l.title)
    return ''
  },
})
