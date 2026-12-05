import Logo from './Logo'
import { isStaff, type User } from '../lib/db'

const links = [
  { href: '/', label: 'หน้าแรก' },
  { href: '/land', label: 'ค้นหาที่ดิน' },
  { href: '/agents', label: 'นายหน้า' },
  { href: '/news', label: 'ข่าวสาร / บทความ' },
]

export default function Nav({ path, user, siteName }: { path: string; user?: User | null; siteName: string }) {
  return (
    <header class="nav">
      <div class="container nav-inner">
        <a href="/" class="brand">
          <Logo />
          <span class="brand-name" safe>
            {siteName}
          </span>
        </a>
        <nav class="nav-links" preload>
          {links.map((l) => (
            <a href={l.href} class={l.href === path || (l.href !== '/' && path.startsWith(l.href)) ? 'active' : ''} safe>
              {l.label}
            </a>
          ))}
        </nav>
        <div class="nav-actions">
          <button class="icon-btn" type="button" onclick="toggleTheme()" aria-label="สลับธีมสว่าง/มืด" title="สลับธีม">
            <svg class="i-sun" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
            <svg class="i-moon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
            </svg>
          </button>
          {isStaff(user) ? <a href="/admin" class="btn btn-outline">หลังบ้าน</a> : ''}
          {user ? (
            <a href="/my" class="btn btn-outline" safe>
              {user.name.split(' ')[0]!}
            </a>
          ) : (
            <a href="/login" class="btn btn-outline">เข้าสู่ระบบ</a>
          )}
          <a href="/post" class="btn btn-primary">ลงประกาศฟรี</a>
        </div>
      </div>
    </header>
  )
}
