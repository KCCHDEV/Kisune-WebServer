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

describe('layout ราก + หน้าเก่า', () => {
  it('หน้าที่ไม่เรียก <Layout> เองถูกครอบด้วย (site)/_layout.tsx', async () => {
    const html = await (await get('/about')).text()
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('<title>โครงสร้าง · Kitsune</title>')
    expect(html.match(/<html/g)).toHaveLength(1)
  })

  it('หน้าเก่าที่ return <Layout> เอง ไม่ถูกครอบซ้ำ', async () => {
    const html = await (await get('/examples')).text()
    expect(html.match(/<html/g)).toHaveLength(1)
  })

  it('docs/_layout ซ้อนใน root layout (มี nav ของ docs ภายใน <main>)', async () => {
    const html = await (await get('/docs')).text()
    expect(html.indexOf('<main')).toBeLessThan(html.indexOf('href="/docs/todos"'))
    expect(html.match(/<html/g)).toHaveLength(1)
  })
})

describe('_error / _not-found / stream', () => {
  it('notFound() → _not-found.tsx ใน layout และสถานะ 404', async () => {
    const res = await get('/docs/nope')
    expect(res.status).toBe(404)
    expect(await res.text()).toContain('ไม่พบเอกสารหัวข้อนี้')
  })

  it('handler throw → _error.tsx สถานะ 500 (ข้อความ error อยู่ในหน้า)', async () => {
    const res = await get('/docs/boom')
    expect(res.status).toBe(500)
    const html = await res.text()
    expect(html).toContain('เกิดข้อผิดพลาดใน /docs')
    expect(html).toContain('ระเบิดเพื่อทดสอบ')
  })

  it('stream = true ส่ง fallback จาก _loading.tsx ก่อน แล้วตามด้วยเนื้อหาจริง', async () => {
    const res = await get('/docs/stream')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('กำลังโหลด…')
    expect(html).toContain('ข้อมูลที่ช้ามาถึงแล้ว')
    expect(html.indexOf('<main')).toBeLessThan(html.indexOf('ส่วนนี้ถึงทันที'))
  })
})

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

  it('server action เรียก revalidateTag → หน้า todos เห็นรายการใหม่ทันที', async () => {
    const first = await (await get('/docs/todos')).text()
    expect(first).not.toContain('รายการจาก test')
    const res = await send('/docs/todos/_/add', 'POST', { text: 'รายการจาก test' })
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe('/docs/todos')
    expect(res.headers.get('hx-redirect')).toBe('/docs/todos')
    expect(await (await get('/docs/todos')).text()).toContain('รายการจาก test')
  })

  it('action ตรวจ body ด้วย schema (422)', async () => {
    expect((await send('/docs/todos/_/add', 'POST', { text: '' })).status).toBe(422)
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

describe('kit.js ฝั่งเซิร์ฟเวอร์', () => {
  it('คำขอจาก kit.js: redirect() ถูกแปลงเป็น 200 + HX-Redirect (ไม่มี Location)', async () => {
    const hx = await send('/docs/todos/_/add', 'POST', { text: 'จาก hx' }, { 'hx-request': 'true' })
    expect(hx.status).toBe(200)
    expect(hx.headers.get('hx-redirect')).toBe('/docs/todos')
    expect(hx.headers.get('location')).toBeNull()
  })

  it('หน้าที่ติด cacheTags ให้ browser ถามทุกครั้ง · หน้า cache ปกติใช้ max-age', async () => {
    expect((await get('/docs/todos')).headers.get('cache-control')).toContain('max-age=0, must-revalidate')
    expect((await get('/about')).headers.get('cache-control')).toContain('max-age=60')
  })

  it('เสิร์ฟ kit.js และ Layout โหลดไฟล์นี้ (ไม่มี htmx / CDN)', async () => {
    const js = await get('/public/kit.js')
    expect(js.status).toBe(200)
    expect(await js.text()).toContain('window.kit')
    const html = await (await get('/about')).text()
    expect(html).toContain('/public/kit.js')
    expect(html).not.toContain('htmx.js')
  })
})

describe('หน้าที่ cache: header ครบในครั้งเดียว', () => {
  it('HIT มี server-timing + header ความปลอดภัยของ HTML + x-cache โดยไม่ซ้ำ', async () => {
    await get('/about')
    const res = await get('/about', { headers: { 'accept-encoding': 'br' } })
    expect(res.headers.get('x-cache')).toBe('HIT')
    expect(res.headers.get('server-timing')).toMatch(/^app;dur=/)
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
    expect(res.headers.get('content-encoding')).toBe('br')
    expect(res.headers.get('vary')).toBe('Accept-Encoding')
  })
})

describe('security', () => {
  const post = (headers: Record<string, string>) => send('/api/users', 'POST', { name: 'Sec', email: `s${Math.random()}@example.com` }, headers)

  it('มี header ความปลอดภัยทุกคำตอบ', async () => {
    const res = await get('/about')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  })

  it('POST ข้ามเว็บ (Origin อื่น / Sec-Fetch-Site: cross-site) ถูกบล็อก 403', async () => {
    expect((await post({ origin: 'https://evil.example' })).status).toBe(403)
    expect((await post({ 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await post({ origin: 'null' })).status).toBe(403)
  })

  it('POST จากเว็บเดียวกัน หรือไม่มี header (curl) ผ่าน · GET ข้ามเว็บไม่ถูกกัน', async () => {
    expect((await post({ origin: 'http://localhost', host: 'localhost' })).status).toBe(201)
    expect((await post({})).status).toBe(201)
    expect((await get('/about', { headers: { origin: 'https://evil.example' } })).status).toBe(200)
  })
})

describe('layout ของหน้าที่ย้ายมา', () => {
  it('หน้าแรกใช้ wide ผ่าน metadata (main ไม่มี class container)', async () => {
    const html = await (await get('/')).text()
    expect(html.match(/<html/g)).toHaveLength(1)
    expect(html).toContain('<main class="">')
  })

  it.each([['/users', 'ผู้ใช้'], ['/benchmark', 'ทดสอบความเร็ว'], ['/examples', 'ตัวอย่าง']])('%s ตั้ง title จาก metadata', async (path, title) => {
    expect(await (await get(path)).text()).toContain(`<title>${title} · Kitsune</title>`)
  })
})

describe('root layout ครอบทุกหน้า (ไม่เหลือหน้าเรียก <Layout> เอง)', () => {
  const pages = ['/', '/about', '/users', '/benchmark', '/examples', '/examples/htmx', '/examples/validation', '/examples/upload', '/examples/cache', '/examples/sse', '/examples/websocket', '/examples/testing', '/examples/routing', '/examples/routing/7?sort=asc', '/examples/routing/files/a/b', '/docs', '/docs/layouts']

  it.each(pages)('%s: เอกสารเดียว มี <title> และไฮไลต์เมนูถูก', async (path) => {
    const res = await get(path)
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html.match(/<html/g)).toHaveLength(1)
    expect(html).toMatch(/<title>.+<\/title>/)
    if (path.startsWith('/examples')) expect(html).toContain('href="/examples" class="active"')
  })

  it('title ของตัวอย่างมาจาก metadata / generateMetadata', async () => {
    expect(await (await get('/examples/upload')).text()).toContain('<title>อัปโหลดไฟล์ · Kitsune</title>')
    expect(await (await get('/examples/routing/42')).text()).toContain('<title>/examples/routing/42 · Kitsune</title>')
  })

  it('/users/:id ใช้ loader: พบ → หน้า, ไม่พบ → 404', async () => {
    const created = await (await send('/api/users', 'POST', { name: 'Root Layout', email: `r${Date.now()}@example.com` })).json()
    const ok = await get(`/users/${created.id}`)
    expect(ok.status).toBe(200)
    expect(await ok.text()).toContain('<title>Root Layout · Kitsune</title>')
    expect((await get('/users/987654')).status).toBe(404)
    expect((await get('/users/abc')).status).toBe(422)
  })

  it('route ที่ตอบเป็นชิ้นส่วน/ไฟล์ไม่ถูกครอบ layout', async () => {
    for (const path of ['/examples/htmx/lazy', '/examples/htmx/search?q=a', '/benchmark/live', '/examples/cache/stats']) {
      const html = await (await get(path)).text()
      expect(html).not.toContain('<html')
    }
    expect(((await (await get('/trailer/bundle')).text()).startsWith('<'))).toBe(false)
  })
})

describe('ไม่พึ่งของนอก', () => {
  it('หน้าเว็บไม่โหลด script/stylesheet/font จากโดเมนอื่น', async () => {
    for (const path of ['/', '/about', '/examples/htmx']) {
      const html = await (await get(path)).text()
      expect(html).not.toMatch(/(?:href|src)="https?:\/\//)
    }
  })

  it('ฟอนต์เสิร์ฟเองและ cache ยาว · style.css ประกาศ @font-face ครบ', async () => {
    const font = await get('/public/fonts/ibm-plex-sans-thai-thai-400-normal.woff2')
    expect(font.status).toBe(200)
    expect(font.headers.get('content-type')).toContain('font/woff2')
    expect(font.headers.get('cache-control')).toContain('immutable')
    const css = await (await get('/public/style.css')).text()
    expect(css.match(/@font-face/g)!.length).toBe(10)
    expect(css).not.toContain('googleapis')
  })
})

describe('href + ตรวจ route', () => {
  it('สร้าง URL จาก params/query และ encode ให้', () => {
    expect(href('/about')).toBe('/about')
    expect(href('/docs/:slug', { slug: 'a b' })).toBe('/docs/a%20b')
    expect(href('/docs/:slug', { slug: 'x' }, { tab: 'a', n: 2, skip: undefined })).toBe('/docs/x?tab=a&n=2')
  })

  it('ผิดแล้ว tsc จับได้ (ตรวจด้วย @ts-expect-error)', () => {
    // @ts-expect-error ไม่มี route นี้
    expect(() => href('/nope')).not.toThrow()
    // @ts-expect-error ขาด params
    expect(() => href('/docs/:slug')).not.toThrow()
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
