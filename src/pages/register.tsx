// /register
import { defineRoute, t, type RouteContext } from '@core/route'
import { Layout, Card, Button } from '@components'
import { allow, clientIp, currentUser, hashPassword, login, promoteIfAdminEmail } from '../lib/auth'
import { users } from '../lib/db'
import { settings } from '../lib/cms'

export default function Register(ctx: RouteContext) {
  if (currentUser(ctx)) return ctx.redirect('/my')
  const open = settings.bool('allow_register')
  return (
    <Layout title="สมัครสมาชิก" path="/register">
      <div class="auth-box">
        <Card title="สมัครสมาชิกฟรี">
          {open ? (
            <form class="form form-stack" hx-post="/register" hx-target="#reg-error">
              <input name="name" placeholder="ชื่อ-นามสกุล" required maxlength="80" autocomplete="name" />
              <input name="email" type="email" placeholder="อีเมล" required autocomplete="email" />
              <input name="phone" type="tel" placeholder="เบอร์โทร (แสดงให้ผู้ซื้อติดต่อ)" required maxlength="30" autocomplete="tel" />
              <input name="password" type="password" placeholder="รหัสผ่าน (อย่างน้อย 8 ตัว)" required minlength="8" maxlength="100" autocomplete="new-password" />
              <Button type="submit">สมัครสมาชิก</Button>
            </form>
          ) : (
            <p class="muted">ขณะนี้ปิดรับสมัครสมาชิกใหม่ชั่วคราว</p>
          )}
          <div id="reg-error" class="error"></div>
          <p class="muted small">มีบัญชีแล้ว? <a href="/login">เข้าสู่ระบบ</a></p>
        </Card>
      </div>
    </Layout>
  )
}

export const POST = defineRoute({
  body: t.Object({
    name: t.String({ minLength: 1, maxLength: 80, error: 'กรอกชื่อ' }),
    email: t.String({ format: 'email', maxLength: 200, error: 'อีเมลไม่ถูกต้อง' }),
    phone: t.String({ minLength: 8, maxLength: 30, pattern: '^[0-9+()\\-\\s]+$', error: 'เบอร์โทรไม่ถูกต้อง' }),
    password: t.String({ minLength: 8, maxLength: 100, error: 'รหัสผ่านอย่างน้อย 8 ตัวอักษร' }),
  }),
  handler: async (ctx) => {
    if (!settings.bool('allow_register')) return 'ขณะนี้ปิดรับสมัครสมาชิกใหม่'
    if (!allow(`register:${clientIp(ctx as never)}`, 10, 3600)) {
      ctx.set.status = 429
      return 'สมัครบ่อยเกินไป กรุณาลองใหม่ภายหลัง'
    }
    const { name, email, phone, password } = ctx.body
    if (users.byEmail(email.trim())) return 'อีเมลนี้ถูกใช้แล้ว'
    const user = users.create({ name: name.trim(), email: email.trim(), phone: phone.trim(), passwordHash: await hashPassword(password) })
    promoteIfAdminEmail(user)
    login(ctx, user.id)
    ctx.set.headers['HX-Redirect'] = '/my'
    return ''
  },
})
