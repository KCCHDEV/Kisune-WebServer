// ค้นเว็บ/อ่านเว็บ (src/lib/web.ts) และลิงก์แชร์ — ไม่ยิงอินเทอร์เน็ตจริง
import { describe, expect, it } from 'bun:test'
import { createApp } from '../core/app'
import { fetchPage, htmlToText, isPrivate, parseBingImages, parseDdg } from '../src/lib/web'

describe('web', () => {
  it('แยกผล DuckDuckGo และข้ามโฆษณา', () => {
    const html = `
      <div class="result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fbun.sh%2F&amp;rut=x">Bun &amp; <b>JS</b></a>
      <a class="result__snippet" href="#">Fast <b>runtime</b></a></div>
      <div class="result"><a class="result__a" href="https://duckduckgo.com/y.js?ad=1">Ad</a><a class="result__snippet">ad</a></div>`
    expect(parseDdg(html)).toEqual([{ title: 'Bun & JS', url: 'https://bun.sh/', snippet: 'Fast runtime' }])
  })

  it('ที่อยู่ภายในถือว่า private', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0'])
      expect(isPrivate(ip)).toBe(true)
    for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) expect(isPrivate(ip)).toBe(false)
  })

  it('ไม่ยอมอ่านเครือข่ายภายใน/โปรโตคอลอื่น', async () => {
    for (const u of ['http://127.0.0.1:3000/api/settings', 'http://localhost/', 'http://[::1]/', 'http://169.254.169.254/latest', 'file:///etc/passwd'])
      await expect(fetchPage(u)).rejects.toThrow()
  })

  it('HTML → ข้อความ (ตัด script/head)', () => {
    const r = htmlToText('<html><head><title>T &amp; U</title><style>x{}</style></head><body><script>bad()</script><h1>หัวข้อ</h1><p>a<br>b</p></body></html>')
    expect(r.title).toBe('T & U')
    expect(r.text).not.toContain('bad')
    expect(r.text).toContain('หัวข้อ')
  })
})

describe('ลิงก์แชร์', () => {
  it('สร้าง → เปิดได้ → กัน </script> ใน JSON → ยกเลิกได้', async () => {
    const { app } = await createApp()
    const call = (m: string, p: string, b?: unknown) =>
      app.handle(new Request(`http://localhost${p}`, { method: m, headers: b ? { 'content-type': 'application/json' } : {}, body: b ? JSON.stringify(b) : undefined }))
    const evil = '</script><script>alert(1)</script>'
    const { token } = await (await call('POST', '/api/share', { title: '<b>t</b>', messages: [{ role: 'user', content: evil }] })).json()
    const html = await (await call('GET', `/s/${token}`)).text()
    expect(html).not.toContain(evil)
    expect(html).toContain('&lt;b&gt;t&lt;/b&gt;')
    expect(html).toContain('\\u003c/script\\u003e')
    await call('DELETE', '/api/share')
    expect((await call('GET', `/s/${token}`)).status).toBe(404)
  })
})

it('parseBingImages: เอา thumbnail ของ Bing, ข้ามภาพ explicit และ JSON เสีย', () => {
  const m = (o: object) => `m="${JSON.stringify(o).replace(/"/g, '&quot;').replace(/&(?!quot;)/g, '&amp;')}"`
  const html = [
    m({ t: 'วัดพระแก้ว', turl: 'http://ts1.mm.bing.net/th?id=OIP.a&pid=15.1', purl: 'https://a.example/x', murl: 'https://a.example/x.jpg' }),
    m({ t: 'bad', turl: 'https://ts3.explicit.bing.net/th?id=OIF.b', purl: 'https://b.example' }),
    m({ t: 'not bing', turl: 'https://evil.example/x.jpg', purl: 'https://c.example' }),
    'm="{broken"',
  ].join(' ')
  expect(parseBingImages(html)).toEqual([{ title: 'วัดพระแก้ว', image: 'https://ts1.mm.bing.net/th?id=OIP.a&pid=15.1', source: 'https://a.example/x' }])
})
