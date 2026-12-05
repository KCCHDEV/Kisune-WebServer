// /admin/pages/new
import { defineRoute } from '@core/route'
import { AdminLayout, Card } from '@components'
import type { User } from '../../../lib/db'
import { audit, pages } from '../../../lib/cms'
import { isDuplicate, pageBody, parsePage } from '../../../lib/content-form'
import { PageForm } from './_form'

export default function NewPage({ user }: { user: User }) {
  return (
    <AdminLayout title="สร้างหน้าใหม่" path="/admin/pages" user={user}>
      <Card>
        <PageForm />
      </Card>
    </AdminLayout>
  )
}

export const POST = defineRoute({
  body: pageBody,
  handler: ({ body, user, set }) => {
    const parsed = parsePage(body)
    if ('error' in parsed) {
      set.status = 422
      return <div class="alert alert-error" safe>{parsed.error}</div>
    }
    try {
      const id = pages.create(parsed.input)
      audit.log((user as User).id, 'สร้างหน้าเพจ', `page:${id}`, parsed.input.title)
      set.headers['HX-Redirect'] = `/admin/pages/${id}`
      return ''
    } catch (e) {
      if (!isDuplicate(e)) throw e
      set.status = 422
      return <div class="alert alert-error">slug นี้มีอยู่แล้ว</div>
    }
  },
})
