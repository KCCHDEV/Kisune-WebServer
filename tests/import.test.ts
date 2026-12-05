// เทสเครื่องมือนำเข้า CSV + รูป
import { afterAll, describe, expect, it } from 'bun:test'
import { rmSync } from 'node:fs'

process.env.UPLOAD_DIR = '.test-uploads-import'
const { createApp } = await import('../core/app')
const { users, listings } = await import('../src/lib/db')
const { parseCsv } = await import('../src/lib/csv')
const { app } = await createApp()
afterAll(() => rmSync('.test-uploads-import', { recursive: true, force: true }))

const req = (path: string, init?: RequestInit) => app.handle(new Request(`http://localhost${path}`, init))
const form = (fields: Record<string, string | Blob | Blob[]>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, x)
  return f
}
const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

async function register(email: string) {
  const res = await req('/register', { method: 'POST', headers: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 1e6)}` }, body: form({ name: `ผู้ใช้ ${email}`, email, phone: '0812345678', password: 'password123' }) })
  return { headers: { cookie: cookieOf(res) }, user: users.byEmail(email)! }
}
const admin = await register('imp-admin@example.com')
users.setRole(admin.user.id, 'admin')
const member = await register('imp-member@example.com')
const seller = await register('imp-seller@example.com')

const HEAD = 'title,land_type,deed_type,price,rai,ngan,wah,province,district,description,images,owner_email'
const csv = [
  HEAD,
  'ที่ดินนำเข้า แปลง 1 ป่าซาง,ที่ดินเปล่า,โฉนดที่ดิน,1200000,2,0,0,,ป่าซาง,"มีเครื่องหมายจุลภาค, และ ""อัญประกาศ""",a.png;missing.png,imp-seller@example.com',
  'ที่ดินนำเข้า แปลง 2 ลี้,ที่ดินเกษตร / สวน / ไร่นา,น.ส.3,800000,,,200,ลำพูน,ลี้,,,',
  'ราคาผิด,ที่ดินเปล่า,โฉนดที่ดิน,5,1,0,0,ลำพูน,ลี้,,,',
  'อีเมลไม่มี แปลง 4,ที่ดินเปล่า,โฉนดที่ดิน,900000,1,0,0,ลำพูน,ลี้,,,nobody@example.com',
].join('\n')

describe('CSV parser', () => {
  it('รองรับ BOM, ช่องที่มีจุลภาค/ขึ้นบรรทัดใหม่/อัญประกาศ', () => {
    const rows = parseCsv('\uFEFFa,b\n"x, y","line1\nline2"\n"he said ""hi""",z\n')
    expect(rows).toEqual([['a', 'b'], ['x, y', 'line1\nline2'], ['he said "hi"', 'z']])
  })
})

describe('นำเข้าประกาศ', () => {
  it('เฉพาะทีมงาน', async () => {
    const res = await req('/admin/import', { method: 'POST', headers: member.headers, body: form({ csv: new File([csv], 'x.csv') }) })
    expect(res.status).toBe(403)
    expect((await req('/admin/import/template.csv', { headers: member.headers })).status).toBe(403)
  })

  it('ดาวน์โหลดไฟล์ตัวอย่างได้', async () => {
    const res = await req('/admin/import/template.csv', { headers: admin.headers })
    expect(res.headers.get('content-type')).toContain('text/csv')
    expect(await res.text()).toContain('title,land_type,deed_type,price')
  })

  it('นำเข้าแถวที่ถูกต้อง รายงานแถวที่ผิด และจับคู่รูปด้วยชื่อไฟล์', async () => {
    const res = await req('/admin/import', {
      method: 'POST',
      headers: admin.headers,
      body: form({ csv: new File([csv], 'listings.csv', { type: 'text/csv' }), images: new File([PNG], 'A.PNG', { type: 'image/png' }) }),
    })
    const html = await res.text()
    expect(html).toContain('นำเข้าสำเร็จ 2 ประกาศ · ผิดพลาด 2 แถว · คำเตือน 1')
    expect(html).toContain('แถว 4: กรอกราคาให้ถูกต้อง')
    expect(html).toContain('แถว 5: ไม่พบผู้ใช้อีเมล nobody@example.com')
    expect(html).toContain('ไม่พบรูป “missing.png”')

    const one = listings.search({ q: 'นำเข้า แปลง 1' }).items[0]!
    expect(one.owner_id).toBe(seller.user.id) // เป็นของผู้ขายที่ระบุอีเมล
    expect(one.images).toHaveLength(1) // จับคู่ A.PNG กับ a.png ไม่สนตัวพิมพ์ใหญ่เล็ก
    expect(one.description).toBe('มีเครื่องหมายจุลภาค, และ "อัญประกาศ"')
    expect(one.moderation).toBe('approved')
    const two = listings.search({ q: 'นำเข้า แปลง 2' }).items[0]!
    expect(two.owner_id).toBe(admin.user.id) // ไม่ระบุอีเมล = ของคนนำเข้า
    expect(two.province).toBe('ลำพูน') // ไม่ระบุจังหวัด = ลำพูน
    expect(two.area_sqwah).toBe(200)
  })

  it('ไฟล์ที่ขาดคอลัมน์จำเป็นถูกปฏิเสธ', async () => {
    const res = await req('/admin/import', { method: 'POST', headers: admin.headers, body: form({ csv: new File(['name,price\nx,1'], 'bad.csv') }) })
    expect(await res.text()).toContain('ไม่พบคอลัมน์ที่จำเป็น')
  })
})
