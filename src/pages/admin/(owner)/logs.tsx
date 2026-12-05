// /admin/logs — บันทึกการทำงานของทีมงาน (ใครทำอะไร เมื่อไหร่)
import { defineRoute, t } from '@core/route'
import { AdminLayout, Pagination } from '@components'
import type { User } from '../../../lib/db'
import { audit } from '../../../lib/cms'
import { formatDate } from '../../../lib/thai'
import { num } from '../../../lib/query'

export const GET = defineRoute({
  query: t.Object({ page: t.Optional(t.String()) }),
  handler: ({ query, user }) => {
    const res = audit.list(num(query.page) ?? 1)
    return (
      <AdminLayout title="บันทึกการทำงาน" path="/admin/logs" user={user as User}>
        <div class="table-wrap">
          <table class="table admin-table">
            <thead>
              <tr>
                <th>เวลา</th>
                <th>ผู้ทำ</th>
                <th>การกระทำ</th>
                <th>รายละเอียด</th>
              </tr>
            </thead>
            <tbody>
              {res.items.map((a) => (
                <tr>
                  <td class="small muted nowrap" safe>{formatDate(a.created_at, true)}</td>
                  <td safe>{a.user_name ?? '-'}</td>
                  <td>
                    <span safe>{a.action}</span>
                    <div class="small muted" safe>{a.target}</div>
                  </td>
                  <td class="small" safe>{a.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {res.items.length ? '' : <p class="muted center">ยังไม่มีบันทึก</p>}
        </div>
        <Pagination page={res.page} pages={res.pages} base="/admin/logs" params={{}} />
      </AdminLayout>
    )
  },
})
