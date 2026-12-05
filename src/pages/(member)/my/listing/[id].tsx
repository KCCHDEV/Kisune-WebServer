// POST /my/listing/:id  { status } เปลี่ยนสถานะ · DELETE /my/listing/:id ลบประกาศ
import { defineRoute, t } from '@core/route'
import { listings } from '../../../../lib/db'
import { deleteImages } from '../../../../lib/uploads'

const params = t.Object({ id: t.Numeric() })

export const POST = defineRoute({
  params,
  body: t.Object({ status: t.Union([t.Literal('active'), t.Literal('sold'), t.Literal('hidden')]) }),
  handler: ({ params, body, user, set }) => {
    if (!listings.setStatus(params.id, user.id, body.status)) {
      set.status = 404
      return 'ไม่พบประกาศ'
    }
    set.headers['HX-Refresh'] = 'true'
    return ''
  },
})

export const DELETE = defineRoute({
  params,
  handler: async ({ params, user, set }) => {
    const l = listings.find(params.id)
    if (!l || !listings.remove(l.id, user.id)) {
      set.status = 404
      return 'ไม่พบประกาศ'
    }
    await deleteImages(l.images)
    return '' // htmx แทนที่แถวด้วยค่าว่าง = แถวหายไป
  },
})
