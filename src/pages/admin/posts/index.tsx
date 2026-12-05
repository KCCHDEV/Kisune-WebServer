// /admin/posts — ข่าวสาร / บทความทั้งหมด (รวมฉบับร่าง)
import { AdminLayout } from '@components'
import type { User } from '../../../lib/db'
import { posts } from '../../../lib/cms'
import { formatDate } from '../../../lib/thai'

export default function AdminPosts({ user }: { user: User }) {
  const list = posts.all()
  return (
    <AdminLayout title="ข่าวสาร / บทความ" path="/admin/posts" user={user} actions={<a class="btn btn-primary" href="/admin/posts/new">+ เขียนบทความ</a>}>
      <div class="table-wrap">
        <table class="table admin-table">
          <thead>
            <tr>
              <th>หัวข้อ</th>
              <th>หมวด</th>
              <th>สถานะ</th>
              <th>อ่าน</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <tr id={`po-${p.id}`}>
                <td>
                  <a href={`/admin/posts/${p.id}`} safe>{p.title}</a>
                  <div class="small muted" safe>{`${p.author_name ?? '-'} · ${formatDate(p.published_at ?? p.created_at)}`}</div>
                </td>
                <td class="small" safe>{p.category}</td>
                <td>
                  <span class={`status ${p.published ? '' : 'status-hidden'}`}>{p.published ? 'เผยแพร่' : 'ฉบับร่าง'}</span>
                </td>
                <td class="num" safe>{p.views.toLocaleString('en-US')}</td>
                <td class="actions">
                  <a class="btn btn-sm btn-outline" href={`/admin/posts/${p.id}`}>แก้ไข</a>
                  <button class="btn btn-sm btn-ghost" hx-delete={`/admin/posts/${p.id}`} hx-confirm="ลบบทความนี้?" hx-target={`#po-${p.id}`} hx-swap="outerHTML" type="button">
                    ลบ
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length ? '' : <p class="muted center">ยังไม่มีบทความ</p>}
      </div>
    </AdminLayout>
  )
}
