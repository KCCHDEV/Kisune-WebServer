// เทสหลังบ้าน (CMS): สิทธิ์, ตรวจประกาศ, ระงับบัญชี, หน้าเพจ, บทความ, คลังสื่อ, ตั้งค่า
import { afterAll, describe, expect, it } from 'bun:test'
import { rmSync } from 'node:fs'

process.env.UPLOAD_DIR = '.test-uploads-cms'
const { createApp } = await import('../core/app')
const { users } = await import('../src/lib/db')
const { settings } = await import('../src/lib/cms')
const { markdown } = await import('../src/lib/markdown')
const { app } = await createApp()

afterAll(() => {
  settings.save({ require_approval: '0', site_name: 'ที่ดินดี' }) // ไม่ให้กระทบไฟล์เทสอื่น
  rmSync('.test-uploads-cms', { recursive: true, force: true })
})

const req = (path: string, init?: RequestInit) => app.handle(new Request(`http://localhost${path}`, init))
const form = (fields: Record<string, string | Blob>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.append(k, v)
  return f
}
const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
const enc = encodeURIComponent
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

async function register(email: string) {
  const res = await req('/register', { method: 'POST', headers: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 1e6)}` }, body: form({ name: `ผู้ใช้ ${email}`, email, phone: '0812345678', password: 'password123' }) })
  return { cookie: cookieOf(res), user: users.byEmail(email)! }
}

const admin = await register('cms-admin@example.com')
users.setRole(admin.user.id, 'admin')
const editor = await register('cms-editor@example.com')
users.setRole(editor.user.id, 'editor')
const seller = await register('cms-seller@example.com')
const A = { cookie: admin.cookie }
const E = { cookie: editor.cookie }
const S = { cookie: seller.cookie }

const listing = {
  title: 'ที่ดินรอตรวจ ทดสอบระบบหลังบ้าน',
  land_type: 'ที่ดินเปล่า',
  deed_type: 'โฉนดที่ดิน',
  price: '990000',
  rai: '1',
  province: 'ลำปาง',
}

describe('markdown', () => {
  it('escape HTML และไม่รับลิงก์ javascript:', () => {
    const html = markdown('<script>alert(1)</script>\n\n[x](javascript:alert(1)) **หนา** [ok](https://example.com)')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('href="javascript')
    expect(html).toContain('<strong>หนา</strong>')
    expect(html).toContain('href="https://example.com"')
  })
})

describe('สิทธิ์เข้าหลังบ้าน', () => {
  it('ยังไม่ login → ไปหน้า login · สมาชิกทั่วไป → 403', async () => {
    const anon = await req('/admin')
    expect(anon.status).toBe(302)
    expect(anon.headers.get('location')).toBe('/login?next=%2Fadmin')
    expect((await req('/admin', { headers: S })).status).toBe(403)
  })

  it('editor เข้าได้ แต่หน้าเฉพาะ admin เข้าไม่ได้', async () => {
    expect((await req('/admin', { headers: E })).status).toBe(200)
    expect((await req('/admin/listings', { headers: E })).status).toBe(200)
    for (const p of ['/admin/users', '/admin/settings', '/admin/logs']) {
      expect((await req(p, { headers: E })).status).toBe(403)
      expect((await req(p, { headers: A })).status).toBe(200)
    }
  })

  it('admin แก้สิทธิ์ตัวเองไม่ได้', async () => {
    const res = await req(`/admin/users/${admin.user.id}`, { method: 'POST', headers: A, body: form({ role: 'member' }) })
    expect(res.status).toBe(400)
  })
})

describe('ตรวจประกาศ', () => {
  let id = 0

  it('เปิด "ต้องอนุมัติก่อน" → ประกาศใหม่ยังไม่แสดง', async () => {
    const save = await req('/admin/settings', { method: 'POST', headers: A, body: form({ require_approval: '1', max_images: '10' }) })
    expect(await save.text()).toContain('บันทึกแล้ว')

    const res = await req('/post', { method: 'POST', headers: S, body: form(listing) })
    id = Number(/(\d+)$/.exec(res.headers.get('hx-redirect')!)![1])
    expect((await req(`/land/${id}`)).status).toBe(404) // คนทั่วไป
    expect(await (await req(`/land/${id}`, { headers: S })).text()).toContain('รอทีมงานตรวจสอบ') // เจ้าของ
    expect(await (await req(`/land?q=${enc('รอตรวจ ทดสอบ')}`)).text()).toContain('ไม่พบที่ดิน')
    expect(await (await req('/admin/listings?moderation=pending', { headers: E })).text()).toContain('ที่ดินรอตรวจ')
  })

  it('ไม่อนุมัติพร้อมเหตุผล → เจ้าของเห็นเหตุผล', async () => {
    const res = await req(`/admin/listings/${id}`, { method: 'POST', headers: E, body: form({ action: 'reject', reason: 'รูปไม่ชัด' }) })
    expect(await res.text()).toContain('ไม่อนุมัติ')
    expect(await (await req(`/land/${id}`, { headers: S })).text()).toContain('รูปไม่ชัด')
  })

  it('อนุมัติ + แนะนำ → แสดงหน้าเว็บและหน้าแรก', async () => {
    await req(`/admin/listings/${id}`, { method: 'POST', headers: E, body: form({ action: 'approve' }) })
    await req(`/admin/listings/${id}`, { method: 'POST', headers: E, body: form({ action: 'feature' }) })
    expect((await req(`/land/${id}`)).status).toBe(200)
    const home = await (await req('/')).text()
    expect(home).toContain('ประกาศแนะนำ')
    expect(home).toContain('ที่ดินรอตรวจ')
  })

  it('ระงับบัญชีผู้ขาย → ประกาศหาย และ login ไม่ได้', async () => {
    const res = await req(`/admin/users/${seller.user.id}`, { method: 'POST', headers: A, body: form({ banned: '1' }) })
    expect(await res.text()).toContain('ยกเลิกระงับ')
    expect((await req(`/land/${id}`)).status).toBe(404)
    expect((await req('/my', { headers: S })).status).toBe(302) // session เดิมใช้ไม่ได้แล้ว
    const login = await req('/login', { method: 'POST', body: form({ email: 'cms-seller@example.com', password: 'password123' }) })
    expect(await login.text()).toContain('ถูกระงับ')
    await req(`/admin/users/${seller.user.id}`, { method: 'POST', headers: A, body: form({ banned: '0' }) })
    expect((await req(`/land/${id}`)).status).toBe(200)
  })

  it('ทีมงานลบประกาศได้ และมีบันทึกการทำงาน', async () => {
    expect((await req(`/admin/listings/${id}`, { method: 'DELETE', headers: E })).status).toBe(200)
    expect((await req(`/land/${id}`, { headers: A })).status).toBe(404)
    const logs = await (await req('/admin/logs', { headers: A })).text()
    expect(logs).toContain('ไม่อนุมัติประกาศ')
    expect(logs).toContain('ระงับบัญชี')
    expect(logs).toContain('ลบประกาศ')
  })
})

describe('เนื้อหา', () => {
  it('สร้างหน้าเพจ · slug ซ้ำไม่ได้ · HTML ถูก escape', async () => {
    const res = await req('/admin/pages/new', { method: 'POST', headers: E, body: form({ title: 'ติดต่อเรา', slug: 'contact', body: '## โทรหาเรา\n\n<img src=x onerror=alert(1)>', published: 'on' }) })
    expect(res.headers.get('hx-redirect')).toMatch(/^\/admin\/pages\/\d+$/)
    const html = await (await req('/p/contact')).text()
    expect(html).toContain('<h2>โทรหาเรา</h2>')
    const article = /<article class="prose">([\s\S]*?)<\/article>/.exec(html)![1]!
    expect(article).not.toContain('<img')
    expect(article).toContain('&lt;img src=x')
    const dup = await req('/admin/pages/new', { method: 'POST', headers: E, body: form({ title: 'ซ้ำ', slug: 'contact' }) })
    expect(dup.status).toBe(422)
  })

  it('หน้าเพจเริ่มต้นแสดงที่ท้ายเว็บ', async () => {
    const html = await (await req('/')).text()
    expect(html).toContain('/p/about')
    expect((await req('/p/about')).status).toBe(200)
  })

  it('บทความ: ฉบับร่างเห็นเฉพาะทีมงาน → เผยแพร่แล้วทุกคนเห็น (slug ภาษาไทยได้)', async () => {
    const res = await req('/admin/posts/new', {
      method: 'POST',
      headers: E,
      body: form({ title: 'ข่าวทดสอบ ราคาที่ดินขึ้น', category: 'ข่าวสาร', body: 'เนื้อหา **ข่าว**', cover_file: new File([PNG], 'cover.png', { type: 'image/png' }) }),
    })
    const postId = /(\d+)$/.exec(res.headers.get('hx-redirect')!)![1]
    const slug = enc('ข่าวทดสอบ-ราคาที่ดินขึ้น')
    expect((await req(`/news/${slug}`)).status).toBe(404)
    expect((await req(`/news/${slug}`, { headers: E })).status).toBe(200)

    const edit = await (await req(`/admin/posts/${postId}`, { headers: E })).text()
    const cover = /name="cover"[\s\S]*?value="([0-9a-f]{32}\.png)" selected/.exec(edit)![1]!
    await req(`/admin/posts/${postId}`, { method: 'POST', headers: E, body: form({ title: 'ข่าวทดสอบ ราคาที่ดินขึ้น', category: 'ข่าวสาร', body: 'เนื้อหา **ข่าว**', cover, published: 'on' }) })
    const page = await (await req(`/news/${slug}`)).text()
    expect(page).toContain('<strong>ข่าว</strong>')
    expect(page).toContain(`/uploads/${cover}`)
    expect(await (await req('/news')).text()).toContain('ข่าวทดสอบ ราคาที่ดินขึ้น')

    // รูปปกอยู่ในคลังสื่อ และลบไม่ได้ระหว่างที่บทความยังใช้
    const lib = await (await req('/admin/media', { headers: E })).text()
    const mediaId = new RegExp(`id="md-(\\d+)"[\\s\\S]*?${cover}`).exec(lib)![1]
    expect((await req(`/admin/media/${mediaId}`, { method: 'DELETE', headers: E })).status).toBe(409)
  })

  it('อัปโหลดสื่อ: รับเฉพาะรูป', async () => {
    const ok = await req('/admin/media', { method: 'POST', headers: E, body: form({ files: new File([PNG], 'a.png', { type: 'image/png' }) }) })
    expect(await ok.text()).toContain('คัดลอก Markdown')
    const bad = await req('/admin/media', { method: 'POST', headers: E, body: form({ files: new File(['hello'], 'x.png', { type: 'image/png' }) }) })
    expect(await bad.text()).toContain('ไม่มีไฟล์รูป')
  })

  it('ตั้งค่าชื่อเว็บ + ปิดรับสมัคร มีผลทันที', async () => {
    await req('/admin/settings', { method: 'POST', headers: A, body: form({ site_name: 'แลนด์ทดสอบ', max_images: '10', allow_register: '' }) })
    expect(await (await req('/')).text()).toContain('<title>แลนด์ทดสอบ')
    const reg = await req('/register', { method: 'POST', headers: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 1e6)}` }, body: form({ name: 'x', email: 'closed@example.com', phone: '0812345678', password: 'password123' }) })
    expect(await reg.text()).toContain('ปิดรับสมัคร')
    await req('/admin/settings', { method: 'POST', headers: A, body: form({ site_name: 'ที่ดินดี', max_images: '10', allow_register: '1' }) })
  })

  it('preview Markdown ต้องเป็นทีมงาน', async () => {
    expect((await req('/admin/preview', { method: 'POST', body: form({ body: '## x' }) })).status).toBe(302)
    expect(await (await req('/admin/preview', { method: 'POST', headers: E, body: form({ body: '## x' }) })).text()).toBe('<h2>x</h2>')
  })
})
