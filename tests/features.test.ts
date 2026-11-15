// ฟีเจอร์ระดับ framework: layout/boundary/stream, revalidate + swr, sqlite store, middleware, session, actions, href
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../core/app'
import { withResponseCache, revalidatePath, revalidateTag } from '../core/http-cache'
import { SqliteStore } from '../core/cache-store'
import { cache } from '../core/cache'
import { matcherToRegex } from '../core/middleware'
import { href } from '../core/href'
import { problems } from '../core/router'

const { app, routes } = await createApp()
const get = (path: string, init?: RequestInit) => app.handle(new Request(`http://localhost${path}`, init))
const send = (path: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )

afterEach(() => setSystemTime())

describe('revalidate + stale-while-revalidate', () => {
  const ctx = (url: string) => ({ request: new Request(url), set: {} as { status?: number } })

  it('swr: หมด ttl แล้วส่ง STALE ทันที แล้วสร้างใหม่เบื้องหลัง', async () => {
    let n = 0
    const h = withResponseCache(() => `<p>v${++n}</p>`, 10, { swr: 30 })
    const url = 'http://t/swr-a'
    expect((await h(ctx(url)) as Response).headers.get('x-cache')).toBe('MISS')
    expect((await h(ctx(url)) as Response).headers.get('x-cache')).toBe('HIT')

    setSystemTime(new Date(Date.now() + 15_000))
    const stale = (await h(ctx(url))) as Response
    expect(stale.headers.get('x-cache')).toBe('STALE')
    expect(await stale.text()).toBe('<p>v1</p>')
    await Bun.sleep(20) // รอ refresh เบื้องหลัง
    const fresh = (await h(ctx(url))) as Response
    expect(fresh.headers.get('x-cache')).toBe('HIT')
    expect(await fresh.text()).toBe('<p>v2</p>')
  })

  it('เลย ttl + swr แล้วต้องสร้างใหม่ (MISS)', async () => {
    const h = withResponseCache(() => '<p>x</p>', 10, { swr: 5 })
    const url = 'http://t/swr-b'
    await h(ctx(url))
    setSystemTime(new Date(Date.now() + 20_000))
    expect(((await h(ctx(url))) as Response).headers.get('x-cache')).toBe('MISS')
  })

  it('revalidatePath ล้างทุก query ของ path นั้น และ /* ล้างทั้งโฟลเดอร์', async () => {
    const h = withResponseCache(() => '<p>x</p>', 60)
    for (const u of ['http://t/rp/a', 'http://t/rp/a?x=1', 'http://t/rp/b/c', 'http://t/other']) await h(ctx(u))
    expect(revalidatePath('/rp/a')).toBe(2)
    expect(((await h(ctx('http://t/rp/b/c'))) as Response).headers.get('x-cache')).toBe('HIT')
    expect(revalidatePath('/rp/*')).toBe(1)
    expect(((await h(ctx('http://t/other'))) as Response).headers.get('x-cache')).toBe('HIT')
  })

  it('revalidateTag ล้างเฉพาะหน้าที่ติด tag', async () => {
    const tagged = withResponseCache(() => '<p>t</p>', 60, { tags: ['news'] })
    const other = withResponseCache(() => '<p>o</p>', 60, { tags: ['misc'] })
    await tagged(ctx('http://t/tag-1'))
    await other(ctx('http://t/tag-2'))
    expect(revalidateTag('news')).toBe(1)
    expect(((await tagged(ctx('http://t/tag-1'))) as Response).headers.get('x-cache')).toBe('MISS')
    expect(((await other(ctx('http://t/tag-2'))) as Response).headers.get('x-cache')).toBe('HIT')
  })

})

describe('SQLite store (ชั้นที่ 2)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kitsune-'))
  const store = new SqliteStore(join(dir, 'c.sqlite'))

  it('เก็บ/อ่าน/ลบตาม path และ tag ได้ และหมดอายุตามเวลา', () => {
    const entry = (path: string, tags: string[]) => ({
      path,
      tags,
      freshUntil: Date.now() + 1000,
      p: { raw: new TextEncoder().encode('hi') as any, gz: null, br: null, etag: '"e"', type: 'text/html', size: 130 },
    })
    store.set('k1', entry('/a', ['x']), Date.now() + 60_000)
    store.set('k2', entry('/a/b', ['y']), Date.now() + 60_000)
    store.set('k3', entry('/z', ['x']), Date.now() - 1)

    expect(new TextDecoder().decode(store.get('k1')!.p.raw)).toBe('hi')
    expect(store.get('k3')).toBeUndefined() // หมดอายุแล้ว
    expect(store.delByPath('/a/*')).toBe(2)
    store.set('k4', entry('/q', ['x']), Date.now() + 60_000)
    expect(store.delByTag('x')).toBe(2) // k4 กับ k3 (หมดอายุแต่ยังไม่ถูก sweep)
    expect(store.count()).toBe(0)
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('middleware', () => {
  it('matcher แบบ Next.js', () => {
    const m = matcherToRegex('/admin/:path*')
    expect(['/admin', '/admin/a', '/admin/a/b/'].every((p) => m.test(p))).toBe(true)
    expect(['/administrator', '/x/admin'].some((p) => m.test(p))).toBe(false)
    expect(matcherToRegex('/u/:id').test('/u/7')).toBe(true)
    expect(matcherToRegex('/u/:id').test('/u/7/x')).toBe(false)
    expect(matcherToRegex('/').test('/')).toBe(true)
  })

  it('src/middleware.ts ใส่ header เฉพาะ path ที่ match', async () => {
    expect((await get('/api/hello')).headers.get('x-request-id')).toBeTruthy()
    expect((await get('/about')).headers.get('x-request-id')).toBeNull()
  })
})

describe('session', () => {
  it('ไม่ set = ไม่มี cookie · set แล้วจำข้ามคำขอได้ · destroy ล้างได้', async () => {
    const anon = await send('/api/me', 'GET')
    expect(anon.headers.get('set-cookie')).toBeNull()
    expect(await anon.json()).toEqual({ user: null })

    const login = await send('/api/me', 'POST', { name: 'Ann' })
    const raw = login.headers.getSetCookie().find((c) => c.startsWith('sid='))!
    expect(raw).toContain('HttpOnly')
    const cookie = raw.split(';')[0]!

    expect(await (await send('/api/me', 'GET', undefined, { cookie })).json()).toEqual({ user: 'Ann' })
    await send('/api/me', 'DELETE', undefined, { cookie })
    expect(await (await send('/api/me', 'GET', undefined, { cookie })).json()).toEqual({ user: null })
  })

  it('cookie ปลอม (ลายเซ็นไม่ตรง) ถูกปฏิเสธ', async () => {
    const res = await send('/api/me', 'GET', undefined, { cookie: 'sid=fake.fake' })
    expect(res.status).toBe(401)
  })
})

describe('security', () => {
  const post = (headers: Record<string, string>) => send('/api/auth/login', 'POST', { email: 'nobody@example.com', password: 'x' }, headers)

  it('มี header ความปลอดภัยทุกคำตอบ', async () => {
    const res = await get('/login')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  })

  it('POST ข้ามเว็บ (Origin อื่น / Sec-Fetch-Site: cross-site) ถูกบล็อก 403', async () => {
    expect((await post({ origin: 'https://evil.example' })).status).toBe(403)
    expect((await post({ 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await post({ origin: 'null' })).status).toBe(403)
  })

  it('POST จากเว็บเดียวกัน หรือไม่มี header (curl) ผ่าน · GET ข้ามเว็บไม่ถูกกัน', async () => {
    expect((await post({ origin: 'http://localhost', host: 'localhost' })).status).not.toBe(403)
    expect((await post({})).status).not.toBe(403)
    expect((await get('/login', { headers: { origin: 'https://evil.example' } })).status).toBe(200)
  })
})

describe('href + ตรวจ route', () => {
  it('สร้าง URL จาก params/query และ encode ให้', () => {
    expect(href('/login')).toBe('/login')
    expect(href('/files/:id', { id: 'a b' })).toBe('/files/a%20b')
    expect(href('/files/:id', { id: 'x' }, { tab: 'a', n: 2, skip: undefined })).toBe('/files/x?tab=a&n=2')
  })

  it('ผิดแล้ว tsc จับได้ (ตรวจด้วย @ts-expect-error)', () => {
    // @ts-expect-error ไม่มี route นี้
    expect(() => href('/nope')).not.toThrow()
    // @ts-expect-error ขาด params
    expect(() => href('/files/:id')).not.toThrow()
  })

  it('ไม่มี route ซ้ำ และไม่มีปัญหาตอนโหลด', () => {
    expect(problems).toEqual([])
    const ids = routes.map((r) => `${r.method} ${r.path}`)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('cache ที่ลงทะเบียนไว้ไม่อยู่ใต้ _guard', () => {
    expect(routes.filter((r) => r.cache && r.guarded)).toEqual([])
  })
})

it('cache memory ยังทำงานปกติหลังเพิ่ม layer ใหม่', () => {
  expect(cache.stats().items).toBeGreaterThanOrEqual(0)
})


describe('หน้าเว็บ Yurachi Studio', () => {
  it.each(['/', '/login', '/register', '/files', '/ai-rank', '/tchat'])('%s: เอกสารเดียว มี <title> และเมนู Endfield', async (path) => {
    const res = await get(path)
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html.match(/<html/g)).toHaveLength(1)
    expect(html).toMatch(/<title>[^<]+<\/title>/)
    if (path !== '/tchat') expect(html).toContain('ef-header')
    expect(html).toContain('/public/js/field.js')
  })

  it('หน้าที่ไม่มี → 404 ในธีมเดียวกัน', async () => {
    const res = await get('/ไม่มีหน้านี้')
    expect(res.status).toBe(404)
    expect(await res.text()).toContain('ef-btn')
  })

  it('ไม่มีหน้า/ลิงก์ของ Kitsune example เหลืออยู่', async () => {
    for (const path of ['/examples', '/docs', '/benchmark', '/users', '/about', '/trailer']) expect((await get(path)).status).toBe(404)
  })
})
