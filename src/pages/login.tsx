// /login
import { defineRoute, t } from '@core/route'
import { Layout, Card, Button } from '@components'
import { allow, clientIp, currentUser, login, promoteIfAdminEmail, verifyPassword } from '../lib/auth'
import { users } from '../lib/db'
import { safeNext } from '../lib/query'

export const GET = defineRoute({
  query: t.Object({ next: t.Optional(t.String()) }),
  handler: (ctx) => {
    const user = currentUser(ctx)
    if (user) return ctx.redirect(safeNext(ctx.query.next))
    const next = safeNext(ctx.query.next, '')
    return (
      <Layout title="เข้าสู่ระบบ" path="/login">
        <div class="auth-box">
          <Card title="เข้าสู่ระบบ">
            <form class="form form-stack" hx-post="/login" hx-target="#login-error">
              <input type="hidden" name="next" value={next} />
              <input name="email" type="email" placeholder="อีเมล" required autocomplete="email" />
              <input name="password" type="password" placeholder="รหัสผ่าน" required autocomplete="current-password" />
              <Button type="submit">เข้าสู่ระบบ</Button>
            </form>
            <div id="login-error" class="error"></div>
            <p class="muted small">ยังไม่มีบัญชี? <a href="/register">สมัครสมาชิกฟรี</a></p>
          </Card>
        </div>
      </Layout>
    )
  },
})

export const POST = defineRoute({
  body: t.Object({ email: t.String({ maxLength: 200 }), password: t.String({ maxLength: 200 }), next: t.Optional(t.String()) }),
  handler: async (ctx) => {
    const { email, password, next } = ctx.body
    // กันเดารหัสผ่าน: 10 ครั้ง / 10 นาที ต่อ IP
    if (!allow(`login:${clientIp(ctx as never)}`, 10, 600)) {
      ctx.set.status = 429
      return 'ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่'
    }
    const user = users.byEmail(email.trim())
    // ตรวจรหัสผ่านเสมอ (แม้ไม่พบอีเมล) เพื่อไม่ให้เดาได้จากเวลาตอบ
    const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH)
    if (!user || !ok) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
    if (user.banned) return 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลเว็บ'

    promoteIfAdminEmail(user)
    login(ctx, user.id)
    ctx.set.headers['HX-Redirect'] = safeNext(next)
    return ''
  },
})

const DUMMY_HASH = await Bun.password.hash('not-a-real-password')
