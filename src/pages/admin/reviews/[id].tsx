// POST /admin/reviews/:id { action: hide | show } · DELETE /admin/reviews/:id
import { defineRoute, t } from '@core/route'
import { reviews } from '../../../lib/agents'
import type { User } from '../../../lib/db'
import { audit } from '../../../lib/cms'
import { ReviewRow } from './index'

const params = t.Object({ id: t.Numeric() })

export const POST = defineRoute({
  params,
  body: t.Object({ action: t.Union([t.Literal('hide'), t.Literal('show')]) }),
  handler: ({ params, body, user, set }) => {
    if (!reviews.setHidden(params.id, body.action === 'hide')) {
      set.status = 404
      return 'ไม่พบรีวิว'
    }
    audit.log((user as User).id, body.action === 'hide' ? 'ซ่อนรีวิว' : 'แสดงรีวิว', `review:${params.id}`)
    const row = reviews.adminList('all', 1, 100000).items.find((r) => r.id === params.id)!
    return <ReviewRow r={row} />
  },
})

export const DELETE = defineRoute({
  params,
  handler: ({ params, user, set }) => {
    if (!reviews.remove(params.id)) {
      set.status = 404
      return 'ไม่พบรีวิว'
    }
    audit.log((user as User).id, 'ลบรีวิว', `review:${params.id}`)
    return ''
  },
})
