import { navLinks } from '../lib/studio'
import type { UserProfile } from '../lib/auth'

/** แถบเมนูบน: โลโก้ + เมนูหลัก (เลขกำกับ) + บัญชี + ปุ่ม Motion + ปุ่มเมนูมือถือ */
export default function StudioTopBar({ user }: { user?: UserProfile | null }) {
  return (
    <header class="ef-header">
      <div class="ef-wrap ef-header-inner">
        <a class="ef-logo" href="/#top" aria-label="Yurachi Studio หน้าแรก">
          <span class="ef-logo-mark" aria-hidden="true">
            <svg viewBox="0 0 44 44" fill="none"><g class="spin"><path d="M22 2 42 22 22 42 2 22Z" stroke="#ffe500" stroke-width="1.5" stroke-dasharray="6 4" /></g></svg>
            <img src="/images/yurachi-logo-small.webp" alt="" width="26" height="26" />
          </span>
          <span class="ef-logo-text">Yurachi Studio<small>KCCHDEV · Web · AI · Hosting</small></span>
        </a>
        <nav class="ef-nav" id="primary-nav" aria-label="เมนูหลัก">
          <ul class="ef-nav-list">
            {navLinks.map((link, i) => (
              <li>
                <a href={link.href} data-nav={link.href.replace('/#', '')}>
                  <span aria-hidden="true" safe>{String(i + 1).padStart(2, '0')}</span>
                  <b class="font-semibold" safe>{link.label}</b>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div class="ef-tools">
          {user ? (
            <a class="ef-tool is-user" href="/profile">
              <span class="led" aria-hidden="true"></span>
              <span class="name" safe>{user.name}</span>
            </a>
          ) : (
            <a class="ef-tool" href="/login" aria-label="เข้าสู่ระบบ">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="5" r="3" /><path d="M2 15c.8-3.2 3.2-5 6-5s5.2 1.8 6 5" /></svg>
              <span class="label">เข้าสู่ระบบ</span>
            </a>
          )}
          <button class="ef-tool" type="button" id="ef-motion-btn" aria-pressed="true">
            <span class="led" aria-hidden="true"></span>
            <span class="label">Motion</span>
            <span class="sr-only"> เอฟเฟกต์เคลื่อนไหว</span>
          </button>
          <button class="ef-tool ef-menu-btn" type="button" id="ef-menu-btn" aria-expanded="false" aria-controls="primary-nav" aria-label="เปิดเมนู">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 5h16M2 10h16M7 15h11" /></svg>
          </button>
        </div>
      </div>
    </header>
  )
}
