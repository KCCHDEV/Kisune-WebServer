import type { PropsWithChildren } from '@kitajs/html'
import Layout from './Layout'
import Logo from './Logo'
import { isAdmin, listings, type User } from '../lib/db'
import { agents } from '../lib/agents'

type Props = PropsWithChildren<{ title: string; path: string; user: User; actions?: JSX.Element }>

const menu = [
  { href: '/admin', label: 'ภาพรวม', icon: '📊' },
  { href: '/admin/listings', label: 'ประกาศ', icon: '🏞️', badge: true },
  { href: '/admin/agents', label: 'นายหน้า', icon: '🧑‍💼', agents: true },
  { href: '/admin/reviews', label: 'รีวิว', icon: '⭐' },
  { href: '/admin/import', label: 'นำเข้าประกาศ', icon: '📥' },
  { href: '/admin/inquiries', label: 'ข้อความติดต่อ', icon: '💬' },
  { href: '/admin/posts', label: 'ข่าวสาร / บทความ', icon: '📰' },
  { href: '/admin/pages', label: 'หน้าเพจ', icon: '📄' },
  { href: '/admin/media', label: 'คลังสื่อ', icon: '🖼️' },
  { href: '/admin/users', label: 'ผู้ใช้', icon: '👥', admin: true },
  { href: '/admin/settings', label: 'ตั้งค่าเว็บ', icon: '⚙️', admin: true },
  { href: '/admin/logs', label: 'บันทึกการทำงาน', icon: '🧾', admin: true },
]

// htmx ไม่ swap response 4xx/5xx → แสดงข้อความจากเซิร์ฟเวอร์ให้ทีมงานเห็น (ลงทะเบียนครั้งเดียวแม้เปลี่ยนหน้าด้วย hx-boost)
const errorScript = `
if (!window.__adminErr) {
  window.__adminErr = true
  document.addEventListener('htmx:responseError', function (e) {
    var t = e.detail.xhr.responseText || ''
    alert(t.length < 300 && t.indexOf('<') < 0 ? t : 'เกิดข้อผิดพลาด (' + e.detail.xhr.status + ')')
  })
}
`

/** โครงหน้าหลังบ้าน: เมนูด้านซ้าย + หัวข้อ + เนื้อหา */
export default function AdminLayout({ title, path, user, actions, children }: Props) {
  const pending = listings.moderationCounts().pending
  const pendingAgents = agents.counts().pending
  const safeActions = actions ?? '' // JSX ที่ render แล้ว (escape ไปแล้ว)
  return (
    <Layout title={`${title} · หลังบ้าน`} user={user} bare noindex>
      <div class="admin">
        <aside class="admin-side">
          <a href="/admin" class="brand">
            <Logo />
            <span class="brand-name">หลังบ้าน</span>
          </a>
          <nav class="admin-menu">
            {menu
              .filter((m) => !m.admin || isAdmin(user))
              .map((m) => (
                <a href={m.href} class={(m.href === '/admin' ? path === m.href : path.startsWith(m.href)) ? 'active' : ''}>
                  <span aria-hidden="true" safe>{m.icon}</span>
                  <span safe>{m.label}</span>
                  {m.badge && pending ? <span class="count" safe>{String(pending)}</span> : ''}
                  {'agents' in m && pendingAgents ? <span class="count" safe>{String(pendingAgents)}</span> : ''}
                </a>
              ))}
          </nav>
          <div class="admin-me small">
            <strong safe>{user.name}</strong>
            <span class="muted">{user.role === 'admin' ? 'ผู้ดูแลระบบ' : 'บรรณาธิการ'}</span>
            <a href="/">← กลับหน้าเว็บ</a>
            <button class="linkish" hx-post="/logout" type="button">ออกจากระบบ</button>
            <button class="linkish" type="button" onclick="toggleTheme()">สลับธีม</button>
          </div>
        </aside>
        <main class="admin-main">
          <header class="admin-head">
            <h1 safe>{title}</h1>
            {safeActions}
          </header>
          {children}
        </main>
      </div>
      <script>{errorScript}</script>
    </Layout>
  )
}
