// /admin/listings — ตรวจ / อนุมัติ / ปฏิเสธ / แนะนำ / ลบ ประกาศ
import { defineRoute, t } from '@core/route'
import { AdminLayout, LandImage, Pagination } from '@components'
import { listings, MODERATIONS, type ListingView, type User } from '../../../lib/db'
import { formatArea, formatDate, formatPrice, MODERATION_LABEL, STATUS_LABEL } from '../../../lib/thai'
import { num, oneOf } from '../../../lib/query'

// ถามเหตุผลด้วย prompt() แล้วส่งไปใน body (ไม่ใช้ hx-prompt เพราะ header ส่งภาษาไทยไม่ได้)
const REJECT_VALS = `js:{action: 'reject', reason: prompt('เหตุผลที่ไม่อนุมัติ (ผู้ขายจะเห็นข้อความนี้)') || ''}`

/** แถวประกาศ 1 แถว (ใช้ซ้ำตอน htmx ส่งแถวที่อัปเดตกลับมา) */
export function AdminListingRow({ l }: { l: ListingView }) {
  const act = (action: string, label: string, cls = 'btn-outline', vals = JSON.stringify({ action })) => (
    <button class={`btn btn-sm ${cls}`} hx-post={`/admin/listings/${l.id}`} hx-vals={vals} hx-target={`#al-${l.id}`} hx-swap="outerHTML" type="button" safe>
      {label}
    </button>
  )
  return (
    <tr id={`al-${l.id}`}>
      <td class="cell-thumb">
        <a href={`/land/${l.id}`} class="mthumb">
          <LandImage src={l.images[0]} alt={l.title} />
        </a>
      </td>
      <td>
        <a href={`/land/${l.id}`} safe>{`#${l.id} ${l.title}`}</a>
        <div class="muted small" safe>{`${formatPrice(l.price)} · ${formatArea(l.area_sqwah)} · ${l.province} · ${formatDate(l.created_at)}`}</div>
        <div class="small" safe>{`ผู้ขาย: ${l.owner_name} ${l.owner_phone}`}</div>
        {l.moderation === 'rejected' && l.reject_reason ? <div class="small error" safe>{`เหตุผล: ${l.reject_reason}`}</div> : ''}
      </td>
      <td>
        <span class={`status status-${l.moderation}`}>{MODERATION_LABEL[l.moderation]}</span>
        <div class="small muted">{STATUS_LABEL[l.status]}</div>
        {l.featured ? <div class="small">⭐ แนะนำ</div> : ''}
        {l.owner_banned ? <div class="small error">ผู้ขายถูกระงับ</div> : ''}
      </td>
      <td class="actions">
        {l.moderation === 'approved' ? '' : act('approve', '✓ อนุมัติ', 'btn-primary')}
        {l.moderation === 'rejected' ? '' : act('reject', '✕ ไม่อนุมัติ', 'btn-outline', REJECT_VALS)}
        {l.featured ? act('unfeature', 'เลิกแนะนำ') : act('feature', '⭐ แนะนำ')}
        <button class="btn btn-sm btn-ghost" hx-delete={`/admin/listings/${l.id}`} hx-confirm="ลบประกาศนี้ถาวร (รวมรูปทั้งหมด)?" hx-target={`#al-${l.id}`} hx-swap="outerHTML" type="button">
          ลบ
        </button>
      </td>
    </tr>
  )
}

export const GET = defineRoute({
  query: t.Object({ moderation: t.Optional(t.String()), q: t.Optional(t.String({ maxLength: 100 })), page: t.Optional(t.String()) }),
  handler: ({ query, user }) => {
    const moderation = oneOf(MODERATIONS, query.moderation)
    const q = query.q?.trim() || undefined
    const res = listings.adminList({ moderation, q, page: num(query.page) })
    const counts = listings.moderationCounts()
    const tab = (m: string | undefined, label: string, n: number) => (
      <a href={m ? `/admin/listings?moderation=${m}` : '/admin/listings'} class={m === moderation ? 'active' : ''} safe>
        {`${label} (${n})`}
      </a>
    )
    return (
      <AdminLayout title="ประกาศ" path="/admin/listings" user={user as User}>
        <nav class="tabs">
          {tab(undefined, 'ทั้งหมด', counts.all)}
          {tab('pending', 'รอตรวจ', counts.pending)}
          {tab('approved', 'อนุมัติแล้ว', counts.approved)}
          {tab('rejected', 'ไม่อนุมัติ', counts.rejected)}
        </nav>
        <form class="form admin-search" action="/admin/listings" method="get">
          {moderation ? <input type="hidden" name="moderation" value={moderation} /> : ''}
          <input type="search" name="q" value={q ?? ''} placeholder="ค้นหา: เลขประกาศ, หัวข้อ, จังหวัด, ชื่อ/อีเมลผู้ขาย" />
          <button class="btn btn-outline" type="submit">ค้นหา</button>
        </form>
        <div class="table-wrap">
          <table class="table admin-table">
            <thead>
              <tr>
                <th></th>
                <th>ประกาศ</th>
                <th>สถานะ</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {res.items.map((l) => <AdminListingRow l={l} />)}
            </tbody>
          </table>
          {res.items.length ? '' : <p class="muted center">ไม่พบประกาศ</p>}
        </div>
        <Pagination page={res.page} pages={res.pages} base="/admin/listings" params={{ moderation, q }} />
      </AdminLayout>
    )
  },
})
