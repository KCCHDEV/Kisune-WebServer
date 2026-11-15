// ฝากไฟล์: อัปโหลด → หน้าดาวน์โหลด → ดาวน์โหลด → หมดอายุ (ใช้โฟลเดอร์ชั่วคราว ดู tests/setup.ts)
import { describe, expect, it } from 'bun:test'
import { createApp } from '../core/app'
import { fileExpiry, fileTier, MB } from '../src/lib/file-policy'
import { cleanupFiles } from '../src/lib/file-store'

const { app } = await createApp()

const upload = (body: BodyInit, headers: Record<string, string> = {}) =>
  app.handle(
    new Request('http://localhost/api/files', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', ...headers },
      body,
    }),
  )

const name = (n: string) => ({ 'x-file-name': encodeURIComponent(n) })

describe('นโยบายอายุไฟล์', () => {
  it('ไฟล์เล็กเก็บนานกว่า', () => {
    expect(fileTier(1 * MB).days).toBe(90)
    expect(fileTier(60 * MB).days).toBe(30)
    expect(fileTier(500 * MB).days).toBe(7)
    const now = new Date('2026-01-31T00:00:00Z')
    expect(fileExpiry(1 * MB, now).toISOString().slice(0, 10)).toBe('2026-04-30') // 3 เดือน ไม่เกิน 90 วัน
    expect(fileExpiry(500 * MB, now).getTime() - now.getTime()).toBe(7 * 86400000)
  })
})

describe('ฝากไฟล์', () => {
  let id = ''
  const data = new TextEncoder().encode('สวัสดี file drop 🦊')

  it('อัปโหลดสำเร็จ ได้ id 256 บิต', async () => {
    const res = await upload(data, { ...name('รายงาน/ปี 2026.txt'), 'x-file-size': String(data.byteLength) })
    expect(res.status).toBe(201)
    const { file } = await res.json()
    expect(file.id).toMatch(/^[a-f0-9]{64}$/)
    expect(file.name).toBe('รายงาน_ปี 2026.txt') // / ถูกแทนด้วย _
    id = file.id
  })

  it('หน้าดาวน์โหลดและไฟล์ตรงกับที่อัปโหลด + header ปลอดภัย', async () => {
    const page = await (await app.handle(new Request(`http://localhost/files/${id}`))).text()
    expect(page).toContain('รายงาน_ปี 2026.txt')
    const res = await app.handle(new Request(`http://localhost/api/files/${id}`))
    expect(res.status).toBe(200)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(data)
    expect(res.headers.get('content-disposition')).toContain('attachment')
    expect(res.headers.get('content-security-policy')).toBe('sandbox')
  })

  it('ปฏิเสธ: ขนาดไม่ตรง · ใหญ่เกิน · ไม่ใช่ octet-stream · id มั่ว', async () => {
    expect((await upload(data, { ...name('a.txt'), 'x-file-size': '999' })).status).toBe(400)
    expect((await upload(data, { ...name('a.txt'), 'x-file-size': String(600 * MB) })).status).toBe(413)
    const wrongType = await app.handle(
      new Request('http://localhost/api/files', { method: 'POST', headers: { 'content-type': 'text/plain', ...name('a.txt'), 'x-file-size': '3' }, body: 'abc' }),
    )
    expect(wrongType.status).toBe(415)
    expect((await app.handle(new Request('http://localhost/api/files/not-an-id'))).status).toBe(404)
    expect((await app.handle(new Request(`http://localhost/api/files/${'0'.repeat(64)}`))).status).toBe(404)
  })

  it('ไฟล์หมดอายุถูกลบ ดาวน์โหลดไม่ได้', async () => {
    const { Database } = await import('bun:sqlite')
    const { join } = await import('node:path')
    const db = new Database(join(process.env.FILE_STORAGE_DIR!, 'files.sqlite'))
    db.query('UPDATE files SET expiresAt = ? WHERE id = ?').run(Date.now() - 1000, id)
    expect((await app.handle(new Request(`http://localhost/api/files/${id}`))).status).toBe(404)
    expect((await cleanupFiles()).removed).toBeGreaterThanOrEqual(1)
    expect(await Bun.file(join(process.env.FILE_STORAGE_DIR!, `${id}.bin`)).exists()).toBe(false)
  })
})
