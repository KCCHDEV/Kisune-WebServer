// /p/:slug — หน้าเพจจากหลังบ้าน (เกี่ยวกับเรา, FAQ, เงื่อนไข ...)
import type { RouteContext } from '@core/route'
import { Layout, PageHeader } from '@components'
import { currentUser } from '../../lib/auth'
import { pages } from '../../lib/cms'
import { markdown, plainText } from '../../lib/markdown'
import NotFound from '../_404'

export default function CmsPage(ctx: RouteContext) {
  const page = pages.bySlug(decodeURIComponent(ctx.params.slug ?? ''))
  if (!page) {
    ctx.set.status = 404
    return <NotFound />
  }
  const safeBody = markdown(page.body) // escape HTML ทั้งหมดก่อนแปลง (ดู src/lib/markdown.ts)
  return (
    <Layout title={page.title} path={`/p/${page.slug}`} user={currentUser(ctx)} description={plainText(page.body)}>
      <PageHeader title={page.title} />
      <article class="prose">{safeBody}</article>
    </Layout>
  )
}
