import { Html } from '@core/jsx'
import type { UserProfile } from '../lib/auth'
import { fieldClass, primaryClass } from './StudioAuthForm'

const since = new Intl.DateTimeFormat('th-TH', { dateStyle: 'long', timeZone: 'Asia/Bangkok' })

export default function StudioProfileForm({ user }: { user: UserProfile }) {
  return (
    <section class="mt-12 rounded-panel border border-hair bg-panel p-6 backdrop-blur-xl sm:p-9">
      <div class="flex flex-wrap items-center gap-5 border-b border-hair pb-7">
        <div aria-hidden="true" class="grid size-16 shrink-0 place-items-center rounded-2xl border border-violet/30 bg-violet/15 text-2xl text-violet" safe>
          {(Array.from(user.name)[0] ?? '').toUpperCase()}
        </div>
        <div class="min-w-0 flex-1">
          <p class="mb-2 font-mono text-[11px] tracking-[0.2em] text-violet">YOUR PROFILE</p>
          <h1 class="break-words text-2xl font-semibold" data-profile-name safe>{user.name}</h1>
          <p class="mt-1 break-all text-sm text-dim" safe>{user.email}</p>
        </div>
        <span class="rounded-full border border-mint/25 bg-mint/10 px-3 py-1 text-xs text-mint">สมาชิก</span>
      </div>
      <p class="mt-6 text-xs text-faint" safe>เป็นสมาชิกตั้งแต่ {since.format(new Date(user.createdAt))}</p>
      <h2 class="mt-6 text-lg font-medium">แก้ไขโปรไฟล์</h2>
      <form data-profile-form class="mt-5 space-y-5" aria-busy="false">
        <fieldset class="space-y-5 disabled:opacity-70">
          <div>
            <label for="profile-name" class="mb-2 block text-sm">ชื่อที่แสดง</label>
            <input id="profile-name" name="name" required minlength="2" maxlength="50" autocomplete="nickname" value={Html.escapeHtml(user.name)} class={fieldClass} />
          </div>
          <div>
            <label for="profile-email" class="mb-2 block text-sm">อีเมล</label>
            <input id="profile-email" type="email" value={Html.escapeHtml(user.email)} readonly aria-describedby="email-hint" class={`${fieldClass} text-dim`} />
            <p id="email-hint" class="mt-2 text-xs text-faint">อีเมลที่ใช้เข้าสู่ระบบ</p>
          </div>
          <div>
            <label for="bio" class="mb-2 block text-sm">แนะนำตัว</label>
            <textarea id="bio" name="bio" rows="4" maxlength="500" class={`${fieldClass} resize-y`} placeholder="เล่าเกี่ยวกับคุณสั้น ๆ" aria-describedby="bio-hint" safe>{user.bio}</textarea>
            <p id="bio-hint" class="mt-2 text-xs text-faint">ไม่เกิน 500 ตัวอักษร</p>
          </div>
          <div>
            <label for="website" class="mb-2 block text-sm">เว็บไซต์ <span class="text-faint">(ไม่บังคับ)</span></label>
            <input id="website" name="website" type="url" autocomplete="url" maxlength="200" value={Html.escapeHtml(user.website)} class={fieldClass} placeholder="https://your-website.com" />
          </div>
        </fieldset>
        <p role="alert" data-error hidden class="rounded-xl border border-pink/25 bg-pink/5 px-4 py-3 text-sm text-pink"></p>
        <p role="status" data-saved hidden class="rounded-xl border border-mint/25 bg-mint/5 px-4 py-3 text-sm text-mint">บันทึกโปรไฟล์เรียบร้อยแล้ว</p>
        <button data-submit class={primaryClass}>บันทึกโปรไฟล์</button>
      </form>
      <div class="mt-7 border-t border-hair pt-6 text-center">
        <button type="button" data-signout class="text-sm text-dim hover:text-pink disabled:opacity-50">ออกจากระบบ</button>
      </div>
    </section>
  )
}
