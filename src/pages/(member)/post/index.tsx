// /post — ลงประกาศขายที่ดิน
import { defineRoute } from '@core/route'
import { Layout, PageHeader, Card, ListingForm } from '@components'
import { listings } from '../../../lib/db'
import { listingBody, parseListing } from '../../../lib/listing-form'
import { asFiles, saveImages } from '../../../lib/uploads'
import { audit, settings } from '../../../lib/cms'

export default function PostPage({ user }: { user: never }) {
  return (
    <Layout title="ลงประกาศขายที่ดิน" path="/post" user={user}>
      <PageHeader
        eyebrow="สำหรับผู้ขาย"
        title="📝 ลงประกาศขายที่ดิน"
        lead={`ฟรี ไม่มีค่าธรรมเนียม · ${settings.bool('require_approval') ? 'ประกาศจะแสดงหลังทีมงานตรวจสอบ' : 'ประกาศแสดงทันทีหลังบันทึก'}`}
      />
      <Card>
        <ListingForm maxImages={settings.num('max_images')} />
      </Card>
    </Layout>
  )
}

export const POST = defineRoute({
  body: listingBody,
  handler: async ({ body, user, set }) => {
    const parsed = parseListing(body)
    if ('error' in parsed) {
      set.status = 422
      return <div class="alert alert-error" safe>{parsed.error}</div>
    }
    const images = await saveImages(asFiles(body.images), settings.num('max_images'))
    const id = listings.create(user.id, { ...parsed.input, images }, settings.bool('require_approval') ? 'pending' : 'approved')
    audit.log(user.id, 'ลงประกาศ', `listing:${id}`, parsed.input.title)
    set.headers['HX-Redirect'] = `/land/${id}`
    return ''
  },
})
