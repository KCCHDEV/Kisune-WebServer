export const fieldClass =
  'ef-input'
export const primaryClass =
  'ef-btn ef-btn-primary w-full'

export default function StudioAuthForm({ mode }: { mode: 'login' | 'register' }) {
  const registering = mode === 'register'
  return (
    <section class="ef-cut mx-auto mt-12 max-w-md border border-hair bg-panel p-6 sm:mt-16 sm:p-9">
      <p class="mb-3 font-mono text-[11px] tracking-[0.2em] text-violet">{registering ? 'CREATE ACCOUNT' : 'WELCOME BACK'}</p>
      <h1 class="text-3xl font-semibold tracking-tight">{registering ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</h1>
      <p class="mt-3 text-sm leading-7 text-dim">
        {registering ? 'สร้างบัญชีของคุณเพื่อเริ่มต้นใช้งาน Yurachi Studio' : 'ยินดีต้อนรับกลับมา เข้าสู่ระบบเพื่อจัดการโปรไฟล์ของคุณ'}
      </p>
      <form data-auth-form={mode} class="mt-7 space-y-5" aria-busy="false">
        <fieldset class="space-y-5 disabled:opacity-70">
          {registering && (
            <div>
              <label for="name" class="mb-2 block text-sm">ชื่อที่แสดง</label>
              <input id="name" name="name" autocomplete="nickname" required minlength="2" maxlength="50" class={fieldClass} placeholder="ชื่อของคุณ" />
            </div>
          )}
          <div>
            <label for="email" class="mb-2 block text-sm">อีเมล</label>
            <input id="email" name="email" type="email" autocomplete="email" required maxlength="254" class={fieldClass} placeholder="you@example.com" />
          </div>
          <div>
            <div class="mb-2 flex items-center justify-between">
              <label for="password" class="text-sm">รหัสผ่าน</label>
              <button type="button" data-toggle-password aria-pressed="false" class="text-xs text-dim hover:text-text">แสดงรหัสผ่าน</button>
            </div>
            <input
              id="password" name="password" type="password" data-password
              autocomplete={registering ? 'new-password' : 'current-password'}
              required minlength={registering ? '8' : '1'} maxlength="128"
              aria-describedby={registering ? 'password-hint' : undefined} class={fieldClass}
            />
            {registering && <p id="password-hint" class="mt-2 text-xs text-faint">ใช้รหัสผ่าน 8–128 ตัวอักษร</p>}
          </div>
          {registering && (
            <div>
              <label for="confirm-password" class="mb-2 block text-sm">ยืนยันรหัสผ่าน</label>
              <input id="confirm-password" name="confirmPassword" type="password" data-password autocomplete="new-password" required minlength="8" maxlength="128" class={fieldClass} />
            </div>
          )}
        </fieldset>
        <p role="alert" data-error hidden class="rounded-xl border border-pink/25 bg-pink/5 px-4 py-3 text-sm text-pink"></p>
        <button data-submit class={primaryClass}>{registering ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}</button>
      </form>
      <p class="mt-6 text-center text-sm text-dim">
        {registering ? 'มีบัญชีแล้ว? ' : 'ยังไม่มีบัญชี? '}
        <a href={registering ? '/login' : '/register'} class="text-pink hover:underline">{registering ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}</a>
      </p>
    </section>
  )
}
