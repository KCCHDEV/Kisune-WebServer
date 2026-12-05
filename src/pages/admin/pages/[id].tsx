// /admin/pages/:id — แก้ไข / ลบ หน้าเพจ
import { defineRoute, t } from '@core/route'
import { AdminLayout, Card } from '@components'
import type { User } from '../../../lib/db'
import { audit, pages } from '../../../lib/cms'
import { isDuplicate, pageBody, parsePage } from '../../../lib/content-form'
import { PageForm } from './_form'
import NotFound from '../../_404'

const params = t.Object({ id: t.Numeric() })

export const GET = defineRoute({
  params,
  handler: ({ params, user, set }) => {
    const page = pages.find(params.id)
    if (!page) {
      set.status = 404
      return <NotFound />
    }
    return (
      <AdminLayout title={`แก้ไขหน้า: ${page.title}`} path="/admin/pages" user={user as User}>
        <Card>
          <PageForm page={page} />
        </Card>
      </AdminLayout>
    )
  },
})

export const POST = defineRoute({
  params,
  body: pageBody,
  handler: ({ params, body, user, set }) => {
    const page = pages.find(params.id)
    if (!page) {
      set.status = 404
      return <div class="alert alert-error">ไม่พบหน้า</div>
    }
    const parsed = parsePage(body)
    if ('error' in parsed) {
      set.status = 422
      return <div class="alert alert-error" safe>{parsed.error}</div>
    }
    try {
      pages.update(page.id, parsed.input)
    } catch (e) {
      if (!isDuplicate(e)) throw e
      set.status = 422
      return <div class="alert alert-error">slug นี้มีอยู่แล้ว</div>
    }
    audit.log((user as User).id, 'แก้ไขหน้าเพจ', `page:${page.id}`, parsed.input.title)
    return <div class="alert alert-ok">บันทึกแล้ว</div>
  },
})

export const DELETE = defineRoute({
  params,
  handler: ({ params, user, set }) => {
    const page = pages.find(params.id)
    if (!page || !pages.remove(page.id)) {
      set.status = 404
      return 'ไม่พบหน้า'
    }
    audit.log((user as User).id, 'ลบหน้าเพจ', `page:${page.id}`, page.title)
    return ''
  },
})
