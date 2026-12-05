// /admin/reviews — ดูแลรีวิว: ซ่อน (ไม่นับคะแนน) / แสดง / ลบ
import { defineRoute, t } from '@core/route'
import { AdminLayout, Pagination, Stars } from '@components'
import { reviews, type AdminReview } from '../../../lib/agents'
import type { User } from '../../../lib/db'
import { formatDate } from '../../../lib/thai'
import { num } from '../../../lib/query'

export function ReviewRow({ r }: { r: AdminReview }) {
  return (
    <tr id={`rv-${r.id}`} class={r.hidden ? 'row-banned' : ''}>
      <td>
        <strong safe>{r.reviewer}</strong>
        <div class="small muted" safe>{formatDate(r.created_at, true)}</div>
        <Stars value={r.rating} />
      </td>
      <td>
        <div class="prewrap" safe>{r.comment || '(ไม่มีข้อความ)'}</div>
        {r.reply ? <div class="small muted prewrap" safe>{`ตอบกลับ: ${r.reply}`}</div> : ''}
      </td>
      <td>
        <a href={`/agents/${r.agent_id}`} safe>{r.agent_name}</a>
        {r.hidden ? <div class="small"><span class="status status-hidden">ซ่อนอยู่</span></div> : ''}
      </td>
      <td class="actions">
        <button class="btn btn-sm btn-outline" hx-post={`/admin/reviews/${r.id}`} hx-vals={JSON.stringify({ action: r.hidden ? 'show' : 'hide' })} hx-target={`#rv-${r.id}`} hx-swap="outerHTML" type="button">
          {r.hidden ? 'แสดง' : 'ซ่อน'}
        </button>
        <button class="btn btn-sm btn-ghost" hx-delete={`/admin/reviews/${r.id}`} hx-confirm="ลบรีวิวนี้ถาวร?" hx-target={`#rv-${r.id}`} hx-swap="outerHTML" type="button">ลบ</button>
      </td>
    </tr>
  )
}

export const GET = defineRoute({
  query: t.Object({ filter: t.Optional(t.String()), page: t.Optional(t.String()) }),
  handler: ({ query, user }) => {
    const filter = query.filter === 'hidden' || query.filter === 'visible' ? query.filter : 'all'
    const res = reviews.adminList(filter, num(query.page) ?? 1)
    const tab = (f: string, label: string) => (
      <a href={f === 'all' ? '/admin/reviews' : `/admin/reviews?filter=${f}`} class={f === filter ? 'active' : ''} safe>{label}</a>
    )
    return (
      <AdminLayout title={`รีวิว (${res.total})`} path="/admin/reviews" user={user as User}>
        <nav class="tabs">
          {tab('all', 'ทั้งหมด')}
          {tab('visible', 'แสดงอยู่')}
          {tab('hidden', 'ซ่อนอยู่')}
        </nav>
        <div class="table-wrap">
          <table class="table admin-table">
            <thead><tr><th>ผู้รีวิว</th><th>รีวิว</th><th>นายหน้า</th><th></th></tr></thead>
            <tbody>{res.items.map((r) => <ReviewRow r={r} />)}</tbody>
          </table>
          {res.items.length ? '' : <p class="muted center">ยังไม่มีรีวิว</p>}
        </div>
        <Pagination page={res.page} pages={res.pages} base="/admin/reviews" params={{ filter: filter === 'all' ? undefined : filter }} />
      </AdminLayout>
    )
  },
})
