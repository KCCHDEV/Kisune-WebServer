// /admin — ภาพรวม
import { AdminLayout, Card } from '@components'
import { inquiries, isAdmin, listings, users, type User } from '../../lib/db'
import { audit, posts } from '../../lib/cms'
import { formatDate, formatPrice } from '../../lib/thai'

export default function Dashboard({ user }: { user: User }) {
  const m = listings.moderationCounts()
  const stats = listings.stats()
  const pending = listings.adminList({ moderation: 'pending', perPage: 5 }).items
  const logs = isAdmin(user) ? audit.list(1, 8).items : []
  const tiles = [
    { label: 'ประกาศที่แสดงอยู่', value: stats.active, href: '/land' },
    { label: 'รอตรวจ', value: m.pending, href: '/admin/listings?moderation=pending', warn: m.pending > 0 },
    { label: 'ประกาศทั้งหมด', value: m.all, href: '/admin/listings' },
    { label: 'ผู้ใช้', value: users.count(), href: '/admin/users' },
    { label: 'ข้อความ 7 วัน', value: inquiries.countSince(7), href: '/admin/inquiries' },
    { label: 'บทความ', value: posts.count(), href: '/admin/posts' },
  ]
  return (
    <AdminLayout title="ภาพรวม" path="/admin" user={user}>
      <div class="tiles">
        {tiles.map((t) => (
          <a class={`tile ${t.warn ? 'tile-warn' : ''}`} href={t.href}>
            <strong safe>{t.value.toLocaleString('en-US')}</strong>
            <span safe>{t.label}</span>
          </a>
        ))}
      </div>

      <Card title="ประกาศรอตรวจล่าสุด">
        {pending.length ? (
          <table class="table">
            <tbody>
              {pending.map((l) => (
                <tr>
                  <td>
                    <a href={`/land/${l.id}`} safe>{l.title}</a>
                    <div class="muted small" safe>{`${l.owner_name} · ${l.province} · ${formatPrice(l.price)}`}</div>
                  </td>
                  <td class="num">
                    <a class="btn btn-sm btn-outline" href={`/admin/listings?q=${l.id}`}>ตรวจ</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p class="muted">ไม่มีประกาศรอตรวจ 🎉</p>
        )}
      </Card>

      {logs.length ? (
        <Card title="การทำงานล่าสุดของทีมงาน">
          <ul class="plain-list small">
            {logs.map((a) => (
              <li>
                <span class="muted" safe>{formatDate(a.created_at, true)}</span> <strong safe>{a.user_name ?? '-'}</strong>{' '}
                <span safe>{a.action}</span> <span class="muted" safe>{a.detail}</span>
              </li>
            ))}
          </ul>
          <a href="/admin/logs">ดูทั้งหมด →</a>
        </Card>
      ) : (
        ''
      )}
    </AdminLayout>
  )
}
