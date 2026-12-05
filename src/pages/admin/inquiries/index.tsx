// /admin/inquiries — ข้อความจากผู้สนใจทุกประกาศ (ดูแลสแปม)
import { defineRoute, t } from '@core/route'
import { AdminLayout, Pagination } from '@components'
import { inquiries, type User } from '../../../lib/db'
import { formatDate } from '../../../lib/thai'
import { num } from '../../../lib/query'

export const GET = defineRoute({
  query: t.Object({ page: t.Optional(t.String()) }),
  handler: ({ query, user }) => {
    const res = inquiries.all(num(query.page) ?? 1)
    return (
      <AdminLayout title={`ข้อความติดต่อ (${res.total})`} path="/admin/inquiries" user={user as User}>
        <div class="table-wrap">
          <table class="table admin-table">
            <thead>
              <tr>
                <th>ผู้ติดต่อ</th>
                <th>ข้อความ</th>
                <th>ประกาศ</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {res.items.map((m) => (
                <tr id={`iq-${m.id}`}>
                  <td>
                    <strong safe>{m.name}</strong>
                    <div class="small" safe>{m.phone}</div>
                    <div class="small muted" safe>{formatDate(m.created_at, true)}</div>
                  </td>
                  <td class="prewrap" safe>{m.message}</td>
                  <td>
                    <a href={`/land/${m.listing_id}`} safe>{m.listing_title}</a>
                  </td>
                  <td class="actions">
                    <button class="btn btn-sm btn-ghost" hx-delete={`/admin/inquiries/${m.id}`} hx-confirm="ลบข้อความนี้?" hx-target={`#iq-${m.id}`} hx-swap="outerHTML" type="button">
                      ลบ
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {res.items.length ? '' : <p class="muted center">ยังไม่มีข้อความ</p>}
        </div>
        <Pagination page={res.page} pages={res.pages} base="/admin/inquiries" params={{}} />
      </AdminLayout>
    )
  },
})
