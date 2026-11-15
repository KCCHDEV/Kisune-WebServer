// TChat: ห้อง · สมาชิก · ข้อความ · ไฟล์แนบ (เฉพาะสมาชิกห้อง) · Range
import { describe, expect, it } from 'bun:test'
import { createApp } from '../core/app'
import { sniffMime } from '../src/lib/tchat'

const { app } = await createApp()

const call = (path: string, method: string, body?: unknown, cookie?: string, extra: Record<string, string> = {}) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )

async function signUp(name: string) {
  const res = await call('/api/auth/register', 'POST', { name, email: `${name}@chat.test`, password: 'chat-pass-123', confirmPassword: 'chat-pass-123' })
  return res.headers.get('set-cookie')!.split(';')[0]
}

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137])

describe('ตรวจชนิดไฟล์จาก magic bytes', () => {
  it('รู้จักรูป/วิดีโอ ที่เหลือเป็น octet-stream', () => {
    expect(sniffMime(png)).toBe('image/png')
    expect(sniffMime(new Uint8Array([255, 216, 255, 224]))).toBe('image/jpeg')
    expect(sniffMime(new TextEncoder().encode('<script>alert(1)</script>'))).toBe('application/octet-stream')
  })
})

describe('TChat', () => {
  let alice = '', bob = '', roomId = '', fileId = ''

  it('ต้อง login จึงใช้ได้', async () => {
    expect((await call('/api/tchat', 'GET')).status).toBe(401)
    alice = await signUp('alice')
    bob = await signUp('bob')
  })

  it('สร้างห้องได้ 1 ห้องต่อบัญชี', async () => {
    const res = await call('/api/tchat', 'POST', { name: 'ห้องทดสอบ' }, alice)
    expect(res.status).toBe(201)
    const data = await res.json()
    roomId = data.id
    expect(data.rooms[0]).toMatchObject({ name: 'ห้องทดสอบ', owned: true, joined: 1, members: 1, ownerName: 'alice' })
    expect((await call('/api/tchat', 'POST', { name: 'ห้องที่สอง' }, alice)).status).toBe(409)
    expect((await call('/api/tchat', 'POST', { name: 'x' }, bob)).status).toBe(400)
  })

  it('ไม่ใช่สมาชิกอ่าน/ส่งไม่ได้ จนกว่าจะเข้าร่วม', async () => {
    expect((await call(`/api/tchat/${roomId}`, 'GET', undefined, bob)).status).toBe(403)
    expect((await call(`/api/tchat/${roomId}`, 'POST', { text: 'hi' }, bob)).status).toBe(403)
    expect((await call(`/api/tchat/${roomId}`, 'POST', { action: 'join' }, bob)).status).toBe(201)
    const rooms = (await (await call('/api/tchat', 'GET', undefined, bob)).json()).rooms
    expect(rooms[0]).toMatchObject({ joined: 1, members: 2, owned: false })
  })

  it('ส่งข้อความ · own ตามผู้ส่ง · ข้อความว่างไม่ได้', async () => {
    expect((await call(`/api/tchat/${roomId}`, 'POST', { text: '   ' }, alice)).status).toBe(400)
    await call(`/api/tchat/${roomId}`, 'POST', { text: 'สวัสดี <b>bob</b> https://example.com/a.png' }, alice)
    const asBob = await (await call(`/api/tchat/${roomId}`, 'GET', undefined, bob)).json()
    expect(asBob.messages).toHaveLength(1)
    expect(asBob.messages[0]).toMatchObject({ author: 'alice', own: 0 })
    const asAlice = await (await call(`/api/tchat/${roomId}`, 'GET', undefined, alice)).json()
    expect(asAlice.messages[0].own).toBe(1)
  })

  it('แนบรูป: ตรวจชนิดจากเนื้อไฟล์ · เฉพาะสมาชิกโหลดได้ · รองรับ Range', async () => {
    const up = (cookie: string) =>
      app.handle(
        new Request(`http://localhost/api/tchat/${roomId}/upload`, {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream', cookie, 'x-file-name': 'pic.txt', 'x-file-size': String(png.byteLength) },
          body: png,
        }),
      )
    const carol = await signUp('carol')
    expect((await up(carol)).status).toBe(403) // ไม่ใช่สมาชิก
    const res = await up(alice)
    expect(res.status).toBe(201)
    fileId = (await res.json()).fileId
    expect((await call(`/api/tchat/${roomId}`, 'POST', { text: '', fileId }, bob)).status).toBe(400) // fileId ของคนอื่น
    await call(`/api/tchat/${roomId}`, 'POST', { text: '', fileId }, alice)
    const msgs = (await (await call(`/api/tchat/${roomId}`, 'GET', undefined, bob)).json()).messages
    expect(msgs.at(-1)).toMatchObject({ fileId, mime: 'image/png', fileName: 'pic.txt' })

    const media = await call(`/api/tchat/media/${fileId}`, 'GET', undefined, bob)
    expect(media.status).toBe(200)
    expect(media.headers.get('content-type')).toBe('image/png')
    expect(new Uint8Array(await media.arrayBuffer())).toEqual(png)
    expect((await call(`/api/tchat/media/${fileId}`, 'GET', undefined, carol)).status).toBe(403)
    expect((await call(`/api/tchat/media/${fileId}`, 'GET')).status).toBe(401)

    const part = await call(`/api/tchat/media/${fileId}`, 'GET', undefined, bob, { range: 'bytes=0-7' })
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe(`bytes 0-7/${png.byteLength}`)
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(png.slice(0, 8))
    expect((await call(`/api/tchat/media/${fileId}`, 'GET', undefined, bob, { range: 'bytes=999-' })).status).toBe(416)
  })
})
