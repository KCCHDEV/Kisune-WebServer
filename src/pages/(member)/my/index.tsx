// /my — แดชบอร์ดผู้ขาย: ประกาศของฉัน, ข้อความจากผู้สนใจ, โปรไฟล์
import { defineRoute, t } from '@core/route'
import { Layout, PageHeader, Card, Button, LandImage } from '@components'
import { inquiries, isStaff, listings, users, type ListingView, type User } from '../../../lib/db'
import { formatArea, formatPrice, MODERATION_LABEL, STATUS_LABEL, timeAgo } from '../../../lib/thai'

function Row({ l }: { l: ListingView }) {
  const status = (s: 'active' | 'sold' | 'hidden', label: string) => (
    <button class="btn btn-sm btn-outline" hx-post={`/my/listing/${l.id}`} hx-vals={JSON.stringify({ status: s })} hx-swap="none" type="button" safe>
      {label}
    </button>
  )
  return (
    <li class="row mrow" id={`l-${l.id}`}>
      <a href={`/land/${l.id}`} class="mthumb"><LandImage src={l.images[0]} alt={l.title} /></a>
      <div class="row-main">
        <a href={`/land/${l.id}`}><strong safe>{l.title}</strong></a>
        <span class="muted small" safe>{`${formatPrice(l.price)} · ${formatArea(l.area_sqwah)} · ${l.province}`}</span>
        <span class="small">
          <span class={`status status-${l.status}`}>{STATUS_LABEL[l.status]}</span>{' '}
          {l.moderation === 'approved' ? '' : <span class={`status status-${l.moderation}`}>{MODERATION_LABEL[l.moderation]}</span>}{' '}
          <span class="muted" safe>{`ดู ${l.views} ครั้ง · ข้อความ ${inquiries.countFor(l.id)} · ${timeAgo(l.created_at)}`}</span>
        </span>
      </div>
      <div class="mactions">
        <a class="btn btn-sm btn-outline" href={`/post/${l.id}/edit`}>แก้ไข</a>
        {l.status === 'active' ? status('sold', 'ขายแล้ว') : status('active', 'เปิดขายอีกครั้ง')}
        {l.status === 'hidden' ? '' : status('hidden', 'ซ่อน')}
        <button class="btn btn-sm btn-ghost" hx-delete={`/my/listing/${l.id}`} hx-confirm="ลบประกาศนี้ถาวร?" hx-target={`#l-${l.id}`} hx-swap="outerHTML" type="button">ลบ</button>
      </div>
    </li>
  )
}

export default function MyPage({ user }: { user: User }) {
  const mine = listings.byOwner(user.id)
  const msgs = inquiries.forOwner(user.id)
  return (
    <Layout title="ประกาศของฉัน" path="/my" user={user}>
      <PageHeader eyebrow="แดชบอร์ด" title="📋 ประกาศของฉัน" lead={`สวัสดีคุณ ${user.name}`}>
        <div class="hero-cta">
          <a href="/post" class="btn btn-primary">+ ลงประกาศใหม่</a>
          <a href="/my/favorites" class="btn btn-outline">♥ รายการโปรด</a>
          <a href="/my/agent" class="btn btn-outline">โปรไฟล์นายหน้า</a>
          {isStaff(user) ? <a href="/admin" class="btn btn-outline">⚙ หลังบ้าน</a> : ''}
          <button class="btn btn-ghost" hx-post="/logout" type="button">ออกจากระบบ</button>
        </div>
      </PageHeader>

      {mine.length ? <ul class="list">{mine.map((l) => <Row l={l} />)}</ul> : <Card><p class="muted">ยังไม่มีประกาศ — <a href="/post">ลงประกาศแรกของคุณ</a></p></Card>}

      <h2 class="section-title msec">ข้อความจากผู้สนใจ</h2>
      {msgs.length ? (
        <ul class="list">
          {msgs.map((m) => (
            <li class="row">
              <div class="row-main">
                <strong safe>{`${m.name} · ${m.phone}`}</strong>
                <span class="prewrap" safe>{m.message}</span>
                <span class="muted small" safe>{`ถึง “${m.listing_title}” · ${timeAgo(m.created_at)}`}</span>
              </div>
              <a class="btn btn-sm btn-outline" href={`tel:${m.phone.replace(/[^0-9+]/g, '')}`} hx-boost="false">โทร</a>
            </li>
          ))}
        </ul>
      ) : (
        <Card><p class="muted">ยังไม่มีข้อความ</p></Card>
      )}

      <h2 class="section-title msec">ข้อมูลผู้ขาย</h2>
      <Card>
        <form class="form" hx-post="/my" hx-target="#profile-result">
          <label>ชื่อ<input name="name" value={user.name} required maxlength="80" /></label>
          <label>เบอร์โทร<input name="phone" value={user.phone} required maxlength="30" /></label>
          <label>LINE ID<input name="line_id" value={user.line_id} maxlength="60" /></label>
          <Button type="submit">บันทึก</Button>
        </form>
        <div id="profile-result" class="result-area"></div>
        <p class="muted small" safe>{`อีเมล: ${user.email} · ชื่อและเบอร์โทรจะแสดงในทุกประกาศของคุณ`}</p>
      </Card>
    </Layout>
  )
}

export const POST = defineRoute({
  body: t.Object({
    name: t.String({ minLength: 1, maxLength: 80, error: 'กรอกชื่อ' }),
    phone: t.String({ minLength: 8, maxLength: 30, pattern: '^[0-9+()\-\s]+$', error: 'เบอร์โทรไม่ถูกต้อง' }),
    line_id: t.String({ maxLength: 60 }),
  }),
  handler: ({ body, user }) => {
    users.update(user.id, { name: body.name.trim(), phone: body.phone.trim(), line_id: body.line_id.trim() })
    return <div class="alert alert-ok">บันทึกแล้ว</div>
  },
})
