// bun test — ยิง Request เข้า app.handle() ตรงๆ ไม่ต้องเปิดพอร์ต
import { afterAll, describe, expect, it } from 'bun:test'
import { rmSync } from 'node:fs'

process.env.UPLOAD_DIR = '.test-uploads'
const { createApp } = await import('../core/app')
const { app } = await createApp()
afterAll(() => rmSync('.test-uploads', { recursive: true, force: true }))

const req = (path: string, init?: RequestInit) => app.handle(new Request(`http://localhost${path}`, init))
const form = (fields: Record<string, string | Blob>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.append(k, v)
  return f
}
const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
const enc = encodeURIComponent

// PNG 1x1 จริง
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

const listingFields = {
  title: 'ขายที่ดินทดสอบ 2 ไร่ ใกล้ตลาด',
  land_type: 'ที่ดินเปล่า',
  deed_type: 'โฉนดที่ดิน',
  price: '1500000',
  rai: '2',
  ngan: '1',
  wah: '50',
  province: 'เชียงใหม่',
  district: 'สันทราย',
}

let cookie = ''
let listingId = 0
let image = ''

describe('สมาชิก', () => {
  it('สมัครสมาชิกแล้วได้ cookie', async () => {
    const res = await req('/register', { method: 'POST', headers: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 1e6)}` }, body: form({ name: 'ผู้ขาย ทดสอบ', email: 'seller@example.com', phone: '0812345678', password: 'password123' }) })
    expect(res.status).toBe(200)
    expect(res.headers.get('hx-redirect')).toBe('/my')
    cookie = cookieOf(res)
    expect(cookie).toContain('session=')
  })

  it('อีเมลซ้ำสมัครไม่ได้ และรหัสสั้นเกินได้ 422', async () => {
    const dup = await req('/register', { method: 'POST', headers: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 1e6)}` }, body: form({ name: 'x', email: 'seller@example.com', phone: '0812345678', password: 'password123' }) })
    expect(await dup.text()).toContain('ถูกใช้แล้ว')
    const short = await req('/register', { method: 'POST', headers: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 1e6)}` }, body: form({ name: 'x', email: 'a@example.com', phone: '0812345678', password: '123' }) })
    expect(short.status).toBe(422)
  })

  it('login ผิดรหัสไม่ได้ ถูกรหัสได้ และ next ภายนอกถูกปัดทิ้ง', async () => {
    const bad = await req('/login', { method: 'POST', body: form({ email: 'seller@example.com', password: 'wrong-pass' }) })
    expect(bad.headers.get('hx-redirect')).toBeNull()
    const ok = await req('/login', { method: 'POST', body: form({ email: 'seller@example.com', password: 'password123', next: 'https://evil.example' }) })
    expect(ok.headers.get('hx-redirect')).toBe('/my')
    const ok2 = await req('/login', { method: 'POST', body: form({ email: 'seller@example.com', password: 'password123', next: '/land/1' }) })
    expect(ok2.headers.get('hx-redirect')).toBe('/land/1')
  })

  it('หน้าสมาชิกต้อง login ก่อน', async () => {
    const res = await req('/post')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login?next=%2Fpost')
    const hx = await req('/post', { method: 'POST', headers: { 'hx-request': 'true' }, body: form(listingFields) })
    expect(hx.headers.get('hx-redirect')).toContain('/login')
  })
})

describe('ประกาศ', () => {
  it('ข้อมูลผิดได้ข้อความภาษาไทย (422)', async () => {
    const res = await req('/post', { method: 'POST', headers: { cookie }, body: form({ ...listingFields, price: '5' }) })
    expect(res.status).toBe(422)
    expect(await res.text()).toContain('ราคา')
  })

  it('ลงประกาศพร้อมรูป', async () => {
    const res = await req('/post', {
      method: 'POST',
      headers: { cookie },
      body: form({ ...listingFields, images: new File([PNG], 'a.png', { type: 'image/png' }) }),
    })
    expect(res.status).toBe(200)
    const m = /^\/land\/(\d+)$/.exec(res.headers.get('hx-redirect') ?? '')
    expect(m).not.toBeNull()
    listingId = Number(m![1])
  })

  it('ไฟล์ที่ไม่ใช่รูปไม่ถูกบันทึก', async () => {
    const res = await req('/post', {
      method: 'POST',
      headers: { cookie },
      body: form({ ...listingFields, title: 'ประกาศมีไฟล์แปลกปลอม', images: new File(['<script>alert(1)</script>'], 'x.png', { type: 'image/png' }) }),
    })
    const id = /(\d+)$/.exec(res.headers.get('hx-redirect')!)![1]
    const page = await (await req(`/land/${id}`)).text()
    expect(page).not.toContain('id="main-img"')
  })

  it('หน้ารายละเอียดแสดงเนื้อที่ ราคา และรูป', async () => {
    const html = await (await req(`/land/${listingId}`)).text()
    expect(html).toContain('2 ไร่ 1 งาน 50 ตร.ว.')
    expect(html).toContain('฿1,500,000')
    image = /\/uploads\/([0-9a-f]{32}\.png)/.exec(html)![1]!
  })

  it('เสิร์ฟรูปได้ และ path traversal ไม่ได้', async () => {
    const ok = await req(`/uploads/${image}`)
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toBe('image/png')
    expect((await req('/uploads/..%2Fdata.sqlite')).status).toBe(404)
    expect((await req('/uploads/passwd')).status).toBe(404)
  })

  it('ค้นหาและกรองได้', async () => {
    const hit = await (await req(`/land?province=${enc('เชียงใหม่')}&maxPrice=2000000`)).text()
    expect(hit).toContain('ขายที่ดินทดสอบ')
    const miss = await (await req(`/land?province=${enc('เชียงใหม่')}&maxPrice=100000`)).text()
    expect(miss).toContain('ไม่พบที่ดิน')
    const json = await (await req(`/api/listings?q=${enc('ทดสอบ')}`)).json()
    expect(json.total).toBeGreaterThan(0)
    expect(JSON.stringify(json)).not.toContain('0812345678') // ไม่หลุดเบอร์โทรผ่าน API
  })

  it('SQL injection / wildcard ในคำค้นหาไม่พัง', async () => {
    expect((await req(`/land?q=${enc("' OR 1=1 --")}`)).status).toBe(200)
    expect((await req(`/land?q=%25&sort=${enc('id;DROP TABLE listings')}`)).status).toBe(200)
  })

  it('ผู้สนใจส่งข้อความได้ และผู้ขายเห็นในแดชบอร์ด', async () => {
    const res = await req(`/land/${listingId}/inquiry`, { method: 'POST', body: form({ name: 'ผู้ซื้อ', phone: '0899999999', message: 'สนใจครับ ขอดูที่วันเสาร์' }) })
    expect(await res.text()).toContain('ส่งข้อความถึงผู้ขายแล้ว')
    const bad = await req(`/land/${listingId}/inquiry`, { method: 'POST', body: form({ name: 'ผู้ซื้อ', phone: 'abc', message: 'สนใจครับ ขอดูที่' }) })
    expect(bad.status).toBe(422)
    const dash = await (await req('/my', { headers: { cookie } })).text()
    expect(dash).toContain('สนใจครับ ขอดูที่วันเสาร์')
  })

  it('บันทึกรายการโปรดได้ (ต้อง login)', async () => {
    const anon = await req(`/land/${listingId}/favorite`, { method: 'POST' })
    expect(anon.headers.get('hx-redirect')).toContain('/login')
    const on = await (await req(`/land/${listingId}/favorite`, { method: 'POST', headers: { cookie } })).text()
    expect(on).toContain('บันทึกแล้ว')
    expect(await (await req('/my/favorites', { headers: { cookie } })).text()).toContain('ขายที่ดินทดสอบ')
    const off = await (await req(`/land/${listingId}/favorite`, { method: 'POST', headers: { cookie } })).text()
    expect(off).toContain('บันทึกไว้')
  })

  it('แก้ไข: ลบรูปเก่า และคนอื่นแก้ไม่ได้', async () => {
    const other = await req('/register', { method: 'POST', headers: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 1e6)}` }, body: form({ name: 'คนอื่น', email: 'other@example.com', phone: '0811111111', password: 'password123' }) })
    const otherCookie = cookieOf(other)
    expect((await req(`/post/${listingId}/edit`, { headers: { cookie: otherCookie } })).status).toBe(404)
    expect((await req(`/my/listing/${listingId}`, { method: 'DELETE', headers: { cookie: otherCookie } })).status).toBe(404)

    const res = await req(`/post/${listingId}/edit`, { method: 'POST', headers: { cookie }, body: form({ ...listingFields, title: 'ชื่อใหม่หลังแก้ไข ขายด่วน', price: '1400000' }) })
    expect(res.headers.get('hx-redirect')).toBe(`/land/${listingId}`)
    expect((await req(`/uploads/${image}`)).status).toBe(404) // ไม่ได้ติ๊ก keep = รูปถูกลบ
    expect(await (await req(`/land/${listingId}`)).text()).toContain('ชื่อใหม่หลังแก้ไข')
  })

  it('ซ่อน / ลบ', async () => {
    const hide = await req(`/my/listing/${listingId}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'hidden' }) })
    expect(hide.status).toBe(200)
    expect((await req(`/land/${listingId}`)).status).toBe(404) // คนทั่วไปไม่เห็น
    expect((await req(`/land/${listingId}`, { headers: { cookie } })).status).toBe(200) // เจ้าของเห็น
    expect(await (await req(`/land?q=${enc('ชื่อใหม่')}`)).text()).toContain('ไม่พบที่ดิน')
    expect((await req(`/my/listing/${listingId}`, { method: 'DELETE', headers: { cookie } })).status).toBe(200)
    expect((await req(`/land/${listingId}`, { headers: { cookie } })).status).toBe(404)
  })
})

describe('หน้าทั่วไป', () => {
  it.each(['/', '/land', '/login', '/register'])('GET %s render ได้', async (path) => {
    const res = await req(path)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
  })

  it('ไม่พบหน้า = 404 และ guard ของ admin API ยังทำงาน', async () => {
    expect((await req('/nope')).status).toBe(404)
    expect((await req('/api/admin/stats')).status).toBe(401)
  })
})

describe('เน้นจังหวัดลำพูน', () => {
  let cookie = ''
  it('ฟอร์มลงประกาศเลือกลำพูนไว้ให้ และแนะนำอำเภอลำพูน', async () => {
    const reg = await req('/register', { method: 'POST', headers: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 1e6)}` }, body: form({ name: 'ผู้ขาย ลำพูน', email: 'lp@example.com', phone: '0812345670', password: 'password123' }) })
    cookie = cookieOf(reg)
    const html = await (await req('/post', { headers: { cookie } })).text()
    expect(html).toMatch(/<option value="ลำพูน" selected/)
    expect(html).toContain('เวียงหนองล่อง')
  })

  it('ค้นหาตามอำเภอได้ · หน้าแรกแสดงอำเภอในลำพูนและเลือกลำพูนไว้', async () => {
    for (const [title, district] of [['ที่ดินป่าซางทดสอบ ใกล้ถนนใหญ่', 'ป่าซาง'], ['ที่ดินเมืองลำพูนทดสอบ ใกล้ตลาด', 'เมืองลำพูน']] as const) {
      await req('/post', { method: 'POST', headers: { cookie }, body: form({ ...listingFields, title, province: 'ลำพูน', district }) })
    }
    const hit = await (await req(`/land?province=${enc('ลำพูน')}&district=${enc('ป่าซาง')}`)).text()
    expect(hit).toContain('ที่ดินป่าซางทดสอบ')
    expect(hit).not.toContain('ที่ดินเมืองลำพูนทดสอบ')
    const api = await (await req(`/api/listings?district=${enc('เมืองลำพูน')}`)).json()
    expect(api.items.map((l: { title: string }) => l.title)).toContain('ที่ดินเมืองลำพูนทดสอบ ใกล้ตลาด')

    const home = await (await req('/')).text()
    expect(home).toContain('ที่ดินในลำพูน แยกตามอำเภอ')
    expect(home).toMatch(/<option value="ลำพูน" selected/)
    expect(home).toContain('1 ประกาศ')
  })
})
