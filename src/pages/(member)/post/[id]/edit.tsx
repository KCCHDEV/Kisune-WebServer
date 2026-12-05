// /post/:id/edit — แก้ไขประกาศของตัวเอง
import { defineRoute, t } from '@core/route'
import { Layout, PageHeader, Card, ListingForm } from '@components'
import { listings } from '../../../../lib/db'
import { listingBody, parseListing } from '../../../../lib/listing-form'
import { asFiles, deleteImages, saveImages } from '../../../../lib/uploads'
import { settings } from '../../../../lib/cms'
import NotFound from '../../../_404'

const params = t.Object({ id: t.Numeric() })

export const GET = defineRoute({
  params,
  handler: ({ params, user, set }) => {
    const l = listings.find(params.id)
    if (!l || l.owner_id !== user.id) {
      set.status = 404
      return <NotFound />
    }
    return (
      <Layout title="แก้ไขประกาศ" path="/my" user={user}>
        <PageHeader back={{ href: '/my', label: 'ประกาศของฉัน' }} title="✎ แก้ไขประกาศ" />
        <Card>
          <ListingForm l={l} maxImages={settings.num('max_images')} />
        </Card>
      </Layout>
    )
  },
})

export const POST = defineRoute({
  params,
  body: listingBody,
  handler: async ({ params, body, user, set }) => {
    const l = listings.find(params.id)
    if (!l || l.owner_id !== user.id) {
      set.status = 404
      return <div class="alert alert-error">ไม่พบประกาศ</div>
    }
    const parsed = parseListing(body)
    if ('error' in parsed) {
      set.status = 422
      return <div class="alert alert-error" safe>{parsed.error}</div>
    }
    // เก็บเฉพาะรูปที่เป็นของประกาศนี้จริงๆ (กันส่งชื่อไฟล์ของคนอื่นมา)
    const keepSet = new Set([body.keep ?? []].flat())
    const max = settings.num('max_images')
    const kept = l.images.filter((i) => keepSet.has(i)).slice(0, max)
    const added = await saveImages(asFiles(body.images), max - kept.length)
    // เว็บเปิดการตรวจ หรือเคยถูกปฏิเสธ → ส่งตรวจใหม่
    const recheck = settings.bool('require_approval') || l.moderation === 'rejected'
    listings.update(l.id, user.id, { ...parsed.input, images: [...kept, ...added] }, recheck ? 'pending' : undefined)
    await deleteImages(l.images.filter((i) => !kept.includes(i)))
    set.headers['HX-Redirect'] = `/land/${l.id}`
    return ''
  },
})
