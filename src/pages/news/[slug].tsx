// /news/:slug — อ่านบทความ (ฉบับร่างเห็นเฉพาะทีมงาน)
import type { RouteContext } from '@core/route'
import { Layout, PostCard } from '@components'
import { allow, clientIp, currentUser } from '../../lib/auth'
import { isStaff } from '../../lib/db'
import { posts } from '../../lib/cms'
import { markdown, plainText } from '../../lib/markdown'
import { formatDate } from '../../lib/thai'
import NotFound from '../_404'

export default function NewsPost(ctx: RouteContext) {
  const user = currentUser(ctx)
  const post = posts.bySlug(decodeURIComponent(ctx.params.slug ?? ''))
  if (!post || (!post.published && !isStaff(user))) {
    ctx.set.status = 404
    return <NotFound />
  }
  if (post.published && allow(`post-view:${post.id}:${clientIp(ctx as never)}`, 1, 600)) posts.view(post.id)
  const safeBody = markdown(post.body) // escape HTML ทั้งหมดก่อนแปลง (ดู src/lib/markdown.ts)
  const more = posts.latest(4).filter((p) => p.id !== post.id).slice(0, 3)

  return (
    <Layout title={post.title} path="/news" user={user} description={post.excerpt || plainText(post.body)}>
      <article class="post">
        <p>
          <a href="/news">← ข่าวสาร / บทความ</a>
        </p>
        {post.published ? '' : <div class="alert alert-warn">ฉบับร่าง — ยังไม่เผยแพร่ (เห็นเฉพาะทีมงาน)</div>}
        <p class="eyebrow" safe>{post.category}</p>
        <h1 class="detail-title" safe>{post.title}</h1>
        <p class="muted small" safe>
          {[formatDate(post.published_at ?? post.created_at), post.author_name, `อ่าน ${post.views.toLocaleString('en-US')} ครั้ง`].filter(Boolean).join(' · ')}
        </p>
        {post.cover ? <img class="post-cover" src={`/uploads/${post.cover}`} alt={post.title} /> : ''}
        {isStaff(user) ? (
          <p>
            <a class="btn btn-sm btn-outline" href={`/admin/posts/${post.id}`}>✎ แก้ไขบทความ</a>
          </p>
        ) : (
          ''
        )}
        <div class="prose">{safeBody}</div>
      </article>
      {more.length ? (
        <section class="section">
          <div class="section-head">
            <h2 class="section-title">บทความอื่น</h2>
          </div>
          <div class="pgrid">{more.map((p) => <PostCard post={p} />)}</div>
        </section>
      ) : (
        ''
      )}
    </Layout>
  )
}
