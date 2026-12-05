// /admin/pages — หน้าเพจทั้งหมด
import { AdminLayout } from '@components'
import type { User } from '../../../lib/db'
import { pages } from '../../../lib/cms'
import { formatDate } from '../../../lib/thai'

export default function AdminPages({ user }: { user: User }) {
  const list = pages.all()
  return (
    <AdminLayout title="หน้าเพจ" path="/admin/pages" user={user} actions={<a class="btn btn-primary" href="/admin/pages/new">+ สร้างหน้าใหม่</a>}>
      <div class="table-wrap">
        <table class="table admin-table">
          <thead>
            <tr>
              <th>ชื่อหน้า</th>
              <th>URL</th>
              <th>สถานะ</th>
              <th>แก้ไขล่าสุด</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <tr id={`pg-${p.id}`}>
                <td>
                  <a href={`/admin/pages/${p.id}`} safe>{p.title}</a>
                </td>
                <td>
                  <code safe>{`/p/${p.slug}`}</code>
                </td>
                <td>
                  <span class={`status ${p.published ? '' : 'status-hidden'}`}>{p.published ? 'เผยแพร่' : 'ฉบับร่าง'}</span>
                  {p.in_footer ? <div class="small muted">แสดงท้ายเว็บ</div> : ''}
                </td>
                <td class="small muted" safe>{formatDate(p.updated_at, true)}</td>
                <td class="actions">
                  <a class="btn btn-sm btn-outline" href={`/admin/pages/${p.id}`}>แก้ไข</a>
                  <button class="btn btn-sm btn-ghost" hx-delete={`/admin/pages/${p.id}`} hx-confirm="ลบหน้านี้?" hx-target={`#pg-${p.id}`} hx-swap="outerHTML" type="button">
                    ลบ
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  )
}
