// /admin/posts/new
import { defineRoute } from '@core/route'
import { AdminLayout, Card } from '@components'
import type { User } from '../../../lib/db'
import { audit, posts } from '../../../lib/cms'
import { isDuplicate, parsePost, postBody } from '../../../lib/content-form'
import { PostForm, resolveCover } from './_form'

export default function NewPost({ user }: { user: User }) {
  return (
    <AdminLayout title="เขียนบทความ" path="/admin/posts" user={user}>
      <Card>
        <PostForm />
      </Card>
    </AdminLayout>
  )
}

export const POST = defineRoute({
  body: postBody,
  handler: async ({ body, user, set }) => {
    const u = user as User
    const parsed = parsePost(body)
    if ('error' in parsed) {
      set.status = 422
      return <div class="alert alert-error" safe>{parsed.error}</div>
    }
    const cover = await resolveCover(body.cover, body.cover_file, u.id)
    try {
      const id = posts.create(u.id, { ...parsed.input, cover })
      audit.log(u.id, 'สร้างบทความ', `post:${id}`, parsed.input.title)
      set.headers['HX-Redirect'] = `/admin/posts/${id}`
      return ''
    } catch (e) {
      if (!isDuplicate(e)) throw e
      set.status = 422
      return <div class="alert alert-error">slug นี้มีอยู่แล้ว</div>
    }
  },
})
