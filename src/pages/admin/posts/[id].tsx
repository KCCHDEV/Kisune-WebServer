// /admin/posts/:id — แก้ไข / ลบ บทความ
import { defineRoute, t } from '@core/route'
import { AdminLayout, Card } from '@components'
import type { User } from '../../../lib/db'
import { audit, posts } from '../../../lib/cms'
import { isDuplicate, parsePost, postBody } from '../../../lib/content-form'
import { PostForm, resolveCover } from './_form'
import NotFound from '../../_404'

const params = t.Object({ id: t.Numeric() })

export const GET = defineRoute({
  params,
  handler: ({ params, user, set }) => {
    const post = posts.find(params.id)
    if (!post) {
      set.status = 404
      return <NotFound />
    }
    return (
      <AdminLayout title="แก้ไขบทความ" path="/admin/posts" user={user as User}>
        <Card>
          <PostForm post={post} />
        </Card>
      </AdminLayout>
    )
  },
})

export const POST = defineRoute({
  params,
  body: postBody,
  handler: async ({ params, body, user, set }) => {
    const u = user as User
    const post = posts.find(params.id)
    if (!post) {
      set.status = 404
      return <div class="alert alert-error">ไม่พบบทความ</div>
    }
    const parsed = parsePost(body)
    if ('error' in parsed) {
      set.status = 422
      return <div class="alert alert-error" safe>{parsed.error}</div>
    }
    const cover = await resolveCover(body.cover, body.cover_file, u.id)
    try {
      posts.update(post.id, { ...parsed.input, cover })
    } catch (e) {
      if (!isDuplicate(e)) throw e
      set.status = 422
      return <div class="alert alert-error">slug นี้มีอยู่แล้ว</div>
    }
    audit.log(u.id, parsed.input.published && !post.published ? 'เผยแพร่บทความ' : 'แก้ไขบทความ', `post:${post.id}`, parsed.input.title)
    // รูปปกเปลี่ยน → โหลดฟอร์มใหม่ให้เห็นรูปล่าสุด
    if (cover !== post.cover) {
      set.headers['HX-Refresh'] = 'true'
      return ''
    }
    return <div class="alert alert-ok">บันทึกแล้ว</div>
  },
})

export const DELETE = defineRoute({
  params,
  handler: ({ params, user, set }) => {
    const post = posts.find(params.id)
    if (!post || !posts.remove(post.id)) {
      set.status = 404
      return 'ไม่พบบทความ'
    }
    audit.log((user as User).id, 'ลบบทความ', `post:${post.id}`, post.title)
    return ''
  },
})
