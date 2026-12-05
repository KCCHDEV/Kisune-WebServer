// เทสระบบนายหน้า: สมัคร · ตรวจสอบ · รีวิว · ตอบกลับ · ซ่อนรีวิว · ตราความน่าเชื่อถือ · ไดเรกทอรี
import { afterAll, describe, expect, it } from 'bun:test'
import { rmSync } from 'node:fs'

process.env.UPLOAD_DIR = '.test-uploads-agents'
const { createApp } = await import('../core/app')
const { users } = await import('../src/lib/db')
const { agents, reviews, trustBadges } = await import('../src/lib/agents')
const { app } = await createApp()
afterAll(() => rmSync('.test-uploads-agents', { recursive: true, force: true }))

const req = (path: string, init?: RequestInit) => app.handle(new Request(`http://localhost${path}`, init))
const form = (fields: Record<string, string | string[] | Blob>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, x)
  return f
}
const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
const enc = encodeURIComponent

async function register(email: string) {
  const res = await req('/register', { method: 'POST', headers: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 1e6)}` }, body: form({ name: `ผู้ใช้ ${email}`, email, phone: '0812345678', password: 'password123' }) })
  return { headers: { cookie: cookieOf(res) }, user: users.byEmail(email)! }
}

const staff = await register('ag-admin@example.com')
users.setRole(staff.user.id, 'admin')
const agentUser = await register('ag-agent@example.com')
const buyer = await register('ag-buyer@example.com')
const buyer2 = await register('ag-buyer2@example.com')

const profile = {
  display_name: 'นายหน้า ทดสอบ',
  company: 'ทดสอบ เรียลเอสเตท',
  license_no: '12345/2565',
  years_exp: '7',
  bio: 'เชี่ยวชาญที่ดินเชียงใหม่',
  provinces: ['เชียงใหม่', 'ลำพูน'],
}
let agentId = 0

describe('สมัครและตรวจสอบนายหน้า', () => {
  it('สมัครต้องเลือกพื้นที่ · สมัครแล้วสถานะรอตรวจ และยังไม่ขึ้นไดเรกทอรี', async () => {
    const bad = await req('/my/agent', { method: 'POST', headers: agentUser.headers, body: form({ ...profile, provinces: [] }) })
    expect(bad.status).toBe(422)

    const ok = await req('/my/agent', { method: 'POST', headers: agentUser.headers, body: form(profile) })
    expect(ok.headers.get('hx-refresh')).toBe('true')
    const a = agents.byUser(agentUser.user.id)!
    agentId = a.id
    expect(a.status).toBe('pending')
    expect(a.provinces).toEqual(['เชียงใหม่', 'ลำพูน'])

    expect(await (await req('/agents')).text()).not.toContain('นายหน้า ทดสอบ')
    expect((await req(`/agents/${agentId}`)).status).toBe(404) // คนทั่วไปยังไม่เห็น
    expect((await req(`/agents/${agentId}`, { headers: agentUser.headers })).status).toBe(200) // เจ้าของเห็น
  })

  it('ต้อง login จึงสมัครได้', async () => {
    expect((await req('/my/agent')).status).toBe(302)
  })

  it('รีวิวนายหน้าที่ยังไม่ยืนยันไม่ได้', async () => {
    const res = await req(`/agents/${agentId}/review`, { method: 'POST', headers: buyer.headers, body: form({ rating: '5', comment: 'ดีมากเลยครับ ช่วยดี' }) })
    expect(res.status).toBe(404)
  })

  it('สมาชิกทั่วไปยืนยันนายหน้าไม่ได้ · ทีมงานยืนยันได้', async () => {
    const body = () => form({ action: 'verify' })
    expect((await req(`/admin/agents/${agentId}`, { method: 'POST', headers: buyer.headers, body: body() })).status).toBe(403)
    const res = await req(`/admin/agents/${agentId}`, { method: 'POST', headers: staff.headers, body: body() })
    expect(await res.text()).toContain('ยืนยันแล้ว')
    expect(agents.find(agentId)!.status).toBe('verified')
  })

  it('ขึ้นไดเรกทอรี ค้นหาด้วยจังหวัด/ชื่อได้ และมีตราความน่าเชื่อถือ', async () => {
    const list = await (await req(`/agents?province=${enc('ลำพูน')}`)).text()
    expect(list).toContain('นายหน้า ทดสอบ')
    expect(await (await req(`/agents?province=${enc('ภูเก็ต')}`)).text()).not.toContain('นายหน้า ทดสอบ')
    expect(await (await req(`/agents?q=${enc('เรียลเอสเตท')}`)).text()).toContain('นายหน้า ทดสอบ')
    const page = await (await req(`/agents/${agentId}`)).text()
    expect(page).toContain('12345/2565')
    expect(page).toContain('ยืนยันตัวตนแล้ว')
    expect(page).toContain('ประสบการณ์ 5 ปีขึ้นไป')
  })

  it('แก้เลขใบอนุญาต → กลับไปรอตรวจใหม่ (ตรายืนยันหาย) · แก้อย่างอื่นไม่กระทบ', async () => {
    await req('/my/agent', { method: 'POST', headers: agentUser.headers, body: form({ ...profile, bio: 'แก้ประวัติ' }) })
    expect(agents.find(agentId)!.status).toBe('verified')
    await req('/my/agent', { method: 'POST', headers: agentUser.headers, body: form({ ...profile, license_no: '99999/2566' }) })
    expect(agents.find(agentId)!.status).toBe('pending')
    expect((await req(`/agents/${agentId}`)).status).toBe(404)
    await req(`/admin/agents/${agentId}`, { method: 'POST', headers: staff.headers, body: form({ action: 'verify' }) })
  })
})

describe('รีวิว', () => {
  it('ต้อง login · ห้ามรีวิวตัวเอง · ข้อความสั้นไม่ได้', async () => {
    const anon = await req(`/agents/${agentId}/review`, { method: 'POST', body: form({ rating: '5', comment: 'ดีมากเลยครับ ช่วยดี' }) })
    expect(anon.headers.get('hx-redirect')).toContain('/login')
    const self = await req(`/agents/${agentId}/review`, { method: 'POST', headers: agentUser.headers, body: form({ rating: '5', comment: 'ผมเก่งที่สุดในโลกเลย' }) })
    expect(self.status).toBe(403)
    const short = await req(`/agents/${agentId}/review`, { method: 'POST', headers: buyer.headers, body: form({ rating: '5', comment: 'ดี' }) })
    expect(short.status).toBe(422)
    const badRating = await req(`/agents/${agentId}/review`, { method: 'POST', headers: buyer.headers, body: form({ rating: '9', comment: 'ดีมากเลยครับ ช่วยดี' }) })
    expect(badRating.status).toBe(422)
  })

  it('รีวิวได้ · ส่งซ้ำ = แก้รีวิวเดิม (ไม่เพิ่มจำนวน) · คะแนนเฉลี่ยถูกต้อง', async () => {
    await req(`/agents/${agentId}/review`, { method: 'POST', headers: buyer.headers, body: form({ rating: '5', comment: 'ติดต่อง่าย ข้อมูลตรงจริง' }) })
    await req(`/agents/${agentId}/review`, { method: 'POST', headers: buyer.headers, body: form({ rating: '4', comment: 'แก้รีวิว ช่วยเรื่องเอกสารดี' }) })
    await req(`/agents/${agentId}/review`, { method: 'POST', headers: buyer2.headers, body: form({ rating: '2', comment: 'ตอบช้ามากเลยครับ' }) })
    const a = agents.find(agentId)!
    expect(a.review_count).toBe(2)
    expect(a.rating).toBe(3) // (4 + 2) / 2
    const page = await (await req(`/agents/${agentId}`)).text()
    expect(page).toContain('แก้รีวิว ช่วยเรื่องเอกสารดี')
    expect(page).not.toContain('ติดต่อง่าย ข้อมูลตรงจริง') // ข้อความเดิมถูกแทนที่
    expect(page).toContain('2 รีวิว')
  })

  it('ชื่อผู้รีวิวย่อ ไม่โชว์ชื่อเต็ม', async () => {
    const page = await (await req(`/agents/${agentId}`)).text()
    expect(page).toContain('ผู้ใช้ ag-buyer@example.com'.split(' ')[0] + ' a.')
    expect(page).not.toContain('ag-buyer@example.com')
  })

  it('นายหน้าตอบรีวิวได้ แต่ตอบรีวิวของคนอื่นไม่ได้', async () => {
    const r = reviews.forAgent(agentId).find((x) => x.rating === 2)!
    const res = await req(`/my/agent/reply/${r.id}`, { method: 'POST', headers: agentUser.headers, body: form({ reply: 'ขออภัยครับ จะปรับปรุง' }) })
    expect(res.status).toBe(200)
    expect(await (await req(`/agents/${agentId}`)).text()).toContain('ขออภัยครับ จะปรับปรุง')
    const other = await req(`/my/agent/reply/${r.id}`, { method: 'POST', headers: buyer.headers, body: form({ reply: 'แอบตอบ' }) })
    expect(other.status).toBe(404)
  })

  it('ทีมงานซ่อนรีวิว → ไม่นับคะแนน · ลบรีวิวได้', async () => {
    const r = reviews.forAgent(agentId).find((x) => x.rating === 2)!
    expect((await req(`/admin/reviews/${r.id}`, { method: 'POST', headers: buyer.headers, body: form({ action: 'hide' }) })).status).toBe(403)
    await req(`/admin/reviews/${r.id}`, { method: 'POST', headers: staff.headers, body: form({ action: 'hide' }) })
    const a = agents.find(agentId)!
    expect(a.review_count).toBe(1)
    expect(a.rating).toBe(4)
    expect(await (await req('/admin/reviews?filter=hidden', { headers: staff.headers })).text()).toContain('ตอบช้ามาก')
    expect((await req(`/admin/reviews/${r.id}`, { method: 'DELETE', headers: staff.headers })).status).toBe(200)
  })
})

describe('จัดอันดับ + ตราความน่าเชื่อถือ + ประกาศ', () => {
  it('รีวิวน้อยแต่ 5 ดาว ไม่ได้อันดับเหนือคนที่มีรีวิวดีหลายราย (คะแนนถ่วงน้ำหนัก)', async () => {
    const a1 = agents.find(agentId)! // 1 รีวิว 4 ดาว
    expect(a1.trust_score).toBeCloseTo((4 + 10.5) / 4, 5)
    // ไม่มีรีวิวเลย = 3.5 (ค่ากลางสมมติ) ต่ำกว่านายหน้าที่มีรีวิว 4 ดาว
    const newcomer = await register('ag-new@example.com')
    await req('/my/agent', { method: 'POST', headers: newcomer.headers, body: form({ ...profile, display_name: 'มือใหม่', license_no: '55555/2567', years_exp: '0' }) })
    const n = agents.byUser(newcomer.user.id)!
    expect(n.trust_score).toBeCloseTo(3.5, 5)
    expect(trustBadges(n)).toHaveLength(0) // ยังไม่ยืนยัน = ไม่มีตรา
  })

  it('ประกาศของนายหน้าที่ยืนยันแล้วแสดงตราและการ์ดนายหน้า', async () => {
    const res = await req('/post', {
      method: 'POST',
      headers: agentUser.headers,
      body: form({ title: 'ที่ดินจากนายหน้า ทดสอบตรา', land_type: 'ที่ดินเปล่า', deed_type: 'โฉนดที่ดิน', price: '1200000', rai: '1', province: 'เชียงใหม่' }),
    })
    const id = /(\d+)$/.exec(res.headers.get('hx-redirect')!)![1]
    const detail = await (await req(`/land/${id}`)).text()
    expect(detail).toContain(`/agents/${agentId}`)
    expect(detail).toContain('ยืนยันแล้ว')
    expect(await (await req('/land?q=' + enc('ที่ดินจากนายหน้า'))).text()).toContain('นายหน้ายืนยันแล้ว')
    expect(await (await req(`/agents/${agentId}`)).text()).toContain('ที่ดินจากนายหน้า ทดสอบตรา')
  })

  it('ระงับนายหน้า → หายจากไดเรกทอรี และตรายืนยันที่ประกาศหาย', async () => {
    await req(`/admin/agents/${agentId}`, { method: 'POST', headers: staff.headers, body: form({ action: 'suspend', reason: 'ร้องเรียน' }) })
    expect(await (await req('/agents')).text()).not.toContain('นายหน้า ทดสอบ')
    expect((await req(`/agents/${agentId}`)).status).toBe(404)
    expect(await (await req('/land?q=' + enc('ที่ดินจากนายหน้า'))).text()).not.toContain('นายหน้ายืนยันแล้ว')
  })

  it('หน้าหลังบ้านนายหน้า/รีวิว เข้าได้เฉพาะทีมงาน', async () => {
    for (const p of ['/admin/agents', '/admin/reviews']) {
      expect((await req(p, { headers: staff.headers })).status).toBe(200)
      expect((await req(p, { headers: buyer.headers })).status).toBe(403)
    }
    expect(await (await req('/admin/logs', { headers: staff.headers })).text()).toContain('ยืนยันนายหน้า')
  })
})
