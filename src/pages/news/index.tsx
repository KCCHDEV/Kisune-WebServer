// /news — ข่าวสาร / บทความ
import { defineRoute, t } from '@core/route'
import { Layout, PageHeader, PostCard, Pagination, Card } from '@components'
import { currentUser } from '../../lib/auth'
import { POST_CATEGORIES, posts } from '../../lib/cms'
import { num, oneOf } from '../../lib/query'

export const GET = defineRoute({
  query: t.Object({ page: t.Optional(t.String()), category: t.Optional(t.String()) }),
  handler: (ctx) => {
    const category = oneOf(POST_CATEGORIES, ctx.query.category)
    const res = posts.published(num(ctx.query.page) ?? 1, 9, category)
    return (
      <Layout title={category ?? 'ข่าวสาร / บทความ'} path="/news" user={currentUser(ctx)}>
        <PageHeader eyebrow="ข่าวสาร / บทความ" title={category ?? 'ความรู้และข่าวสารเรื่องที่ดิน'} />
        <nav class="tabs">
          <a href="/news" class={category ? '' : 'active'}>ทั้งหมด</a>
          {POST_CATEGORIES.map((c) => (
            <a href={`/news?category=${encodeURIComponent(c)}`} class={c === category ? 'active' : ''}>
              {c}
            </a>
          ))}
        </nav>
        {res.items.length ? (
          <div class="pgrid">{res.items.map((p) => <PostCard post={p} />)}</div>
        ) : (
          <Card>
            <p class="muted">ยังไม่มีบทความ</p>
          </Card>
        )}
        <Pagination page={res.page} pages={res.pages} base="/news" params={{ category }} />
      </Layout>
    )
  },
})
