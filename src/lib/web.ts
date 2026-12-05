// ค้นเว็บ (DuckDuckGo HTML ไม่ต้องใช้ key) และอ่านหน้าเว็บเป็นข้อความ — ใช้เป็นเครื่องมือของโมเดล
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'" }
export const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m)
const strip = (s: string) => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()

export type Hit = { title: string; url: string; snippet: string }

/** แยกผลการค้นหาจากหน้า html.duckduckgo.com (ลิงก์จริงอยู่ใน ?uddg=) */
export function parseDdg(html: string): Hit[] {
  const hits: Hit[] = []
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<\/div>\s*<\/div>)/g
  for (const m of html.matchAll(re)) {
    let url = decode(m[1]!)
    const u = url.match(/[?&]uddg=([^&]+)/)
    if (u) url = decodeURIComponent(u[1]!)
    if (url.startsWith('//')) url = 'https:' + url
    if (!/^https?:\/\//.test(url) || /duckduckgo\.com\/y\.js/.test(url)) continue // ข้ามโฆษณา
    hits.push({ title: strip(m[2]!), url, snippet: strip(m[3] ?? '') })
  }
  return hits
}

// ผู้ให้บริการค้นหา (เลือกตัวแรกที่ตั้งค่าไว้ใน .env): TAVILY_API_KEY → BRAVE_API_KEY → SEARXNG_URL → DuckDuckGo (ไม่ต้องใช้ key แต่อาจโดนบล็อกด้วย CAPTCHA)
export async function search(query: string): Promise<Hit[]> {
  const env = process.env
  const sig = AbortSignal.timeout(12_000)
  const fail = (name: string, r: Response) => new Error(`ค้นเว็บผ่าน ${name} ไม่สำเร็จ (HTTP ${r.status})`)
  if (env.TAVILY_API_KEY) {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST", signal: sig,
      headers: { "content-type": "application/json", authorization: `Bearer ${env.TAVILY_API_KEY}` },
      body: JSON.stringify({ query, max_results: 8 }),
    })
    if (!r.ok) throw fail("Tavily", r)
    const j: any = await r.json()
    return (j.results ?? []).map((x: any) => ({ title: x.title, url: x.url, snippet: String(x.content ?? "").slice(0, 500) }))
  }
  if (env.BRAVE_API_KEY) {
    const r = await fetch(`https://api.search.brave.com/res/v1/web/search?count=8&q=${encodeURIComponent(query)}`, {
      signal: sig, headers: { accept: "application/json", "x-subscription-token": env.BRAVE_API_KEY },
    })
    if (!r.ok) throw fail("Brave", r)
    const j: any = await r.json()
    return (j.web?.results ?? []).map((x: any) => ({ title: strip(x.title ?? ""), url: x.url, snippet: strip(x.description ?? "") }))
  }
  if (env.SEARXNG_URL) {
    const r = await fetch(`${env.SEARXNG_URL.replace(/\/$/, "")}/search?format=json&q=${encodeURIComponent(query)}`, { signal: sig })
    if (!r.ok) throw fail("SearXNG", r)
    const j: any = await r.json()
    return (j.results ?? []).slice(0, 8).map((x: any) => ({ title: x.title, url: x.url, snippet: x.content ?? "" }))
  }
  // ไม่มี key: เรื่องข่าว/ล่าสุดใช้ RSS ข่าว (ไม่ต้องใช้ key ไม่โดนบล็อก) · ที่เหลือลอง DuckDuckGo → ข่าว + Wikipedia
  const newsy = NEWSY.test(query)
  const fresh = newsy ? await news(query).catch(() => [] as Hit[]) : []
  try {
    return [...fresh.slice(0, 6), ...(await ddg(query))].slice(0, 10)
  } catch (e: any) {
    const [more, wiki] = await Promise.all([newsy ? Promise.resolve([] as Hit[]) : news(query).catch(() => [] as Hit[]), wikipedia(query).catch(() => [] as Hit[])])
    const all = [...fresh, ...more.slice(0, 4), ...wiki]
    if (!all.length) throw e
    return all
  }
}

const NEWSY = /ข่าว|ล่าสุด|วันนี้|เมื่อวาน|สัปดาห์นี้|ตอนนี้|อัปเดต|อัพเดต|ราคา|ผลการแข่ง|หุ้น|news|latest|today|breaking|update|price/i

/** แยก RSS ข่าว (Bing News / Google News) → ลิงก์จริงของบทความ + แหล่ง + วันที่ */
export function parseRss(xml: string): Hit[] {
  const out: Hit[] = []
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const tag = (n: string) => m[1]!.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)<\\/${n}>`))?.[1] ?? ''
    let url = decode(tag('link').replace(/^<!\[CDATA\[|\]\]>$/g, '').trim())
    const real = url.match(/[?&]url=([^&]+)/) // Bing ห่อลิงก์ไว้ใน apiclick.aspx?url=
    if (real) url = decodeURIComponent(real[1]!)
    if (!/^https?:\/\//.test(url)) continue
    const date = tag('pubDate').trim()
    const source = strip(tag('source')) || (() => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } })()
    const d = date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString().slice(0, 10) : ''
    out.push({ title: strip(tag('title').replace(/^<!\[CDATA\[|\]\]>$/g, '')), url, snippet: [source, d, strip(decode(tag('description')))].filter(Boolean).join(' · ').slice(0, 500) })
  }
  return out
}

export async function news(query: string): Promise<Hit[]> {
  const th = /[\u0E00-\u0E7F]/.test(query)
  const q = encodeURIComponent(query)
  const get = (u: string) => fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? r.text() : '')).then(parseRss)
  const bing = await get(`https://www.bing.com/news/search?q=${q}&format=rss${th ? '&setlang=th&cc=TH' : ''}`).catch(() => [] as Hit[])
  if (bing.length >= 3) return bing.slice(0, 8)
  const google = await get(`https://news.google.com/rss/search?q=${q}${th ? '&hl=th&gl=TH&ceid=TH:th' : '&hl=en-US&gl=US&ceid=US:en'}`).catch(() => [] as Hit[])
  return [...bing, ...google].slice(0, 8)
}

export type Img = { title: string; image: string; source: string }
// ผลค้นรูปของ Bing (หน้า HTML มี JSON ใน attribute m="...") · ใช้ thumbnail ของ Bing (turl) เพราะโหลดได้เสมอ ไม่ติด hotlink
export function parseBingImages(html: string): Img[] {
  const out: Img[] = []
  for (const [, raw] of html.matchAll(/\bm="(\{[^"]*\})"/g)) {
    let m: any
    try { m = JSON.parse(decode(raw)) } catch { continue }
    const image = String(m.turl || '').replace(/^http:/, 'https:')
    // explicit.bing.net = ภาพที่ Bing ติดธงว่าไม่เหมาะสม
    if (!/^https:\/\/[\w.-]+\.bing\.net\//.test(image) || /explicit/.test(image)) continue
    out.push({ title: String(m.t || '').replace(/[\uE000-\uF8FF]/g, '').trim(), image, source: String(m.purl || '') })
  }
  return out
}

export async function images(query: string): Promise<Img[]> {
  const th = /[\u0E00-\u0E7F]/.test(query)
  const r = await fetch(`https://www.bing.com/images/search?q=${encodeURIComponent(query)}&adlt=strict&first=1${th ? '&setlang=th&cc=TH' : ''}`, { headers: { 'user-agent': UA, cookie: 'SRCHHPGUSR=ADLT=STRICT' }, signal: AbortSignal.timeout(10_000) })
  if (!r.ok) throw new Error(`Bing Images HTTP ${r.status}`)
  const all = parseBingImages(await r.text())
  // คลิปจาก social มักเป็นภาพปกวิดีโอ ไม่ใช่รูปของสิ่งนั้น → เอาไว้ท้าย
  const social = (x: Img) => /tiktok|facebook|instagram|youtube|lazada|shopee|pinterest/.test(x.source)
  return [...all.filter((x) => !social(x)), ...all.filter(social)].slice(0, 8)
}

async function ddg(query: string): Promise<Hit[]> {
  const r = await fetch("https://html.duckduckgo.com/html/", {
    method: "POST", signal: AbortSignal.timeout(12_000),
    headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ q: query, kl: "th-th" }),
  })
  if (!r.ok) throw new Error(`DuckDuckGo HTTP ${r.status}`)
  const html = await r.text()
  if (/anomaly-modal|captcha/i.test(html)) throw new Error("DuckDuckGo บล็อกการค้นอัตโนมัติ — ใส่ BRAVE_API_KEY หรือ TAVILY_API_KEY ใน .env เพื่อค้นเว็บทั่วไปได้เสถียร")
  const hits = parseDdg(html).slice(0, 8)
  if (!hits.length) throw new Error("DuckDuckGo ไม่พบผล")
  return hits
}

// Wikipedia ต้องการ User-Agent ที่ระบุตัวแอพ (นโยบาย Wikimedia)
const WIKI_UA = "chat-bot/1.0 (personal self-hosted assistant)"
export async function wikipedia(query: string): Promise<Hit[]> {
  const langs = /[\u0E00-\u0E7F]/.test(query) ? ["th", "en"] : ["en", "th"]
  const all = await Promise.all(langs.map(async (lang) => {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=4&srsearch=${encodeURIComponent(query)}`
    const r = await fetch(u, { headers: { "user-agent": WIKI_UA }, signal: AbortSignal.timeout(10_000) })
    if (!r.ok) return []
    const j: any = await r.json()
    return (j.query?.search ?? []).map((x: any) => ({
      title: `${x.title} — Wikipedia (${lang})`,
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(x.title.replace(/ /g, "_"))}`,
      snippet: strip(x.snippet ?? ""),
    }))
  }))
  return all.flat()
}

// กัน SSRF: ไม่ให้โมเดลสั่งเซิร์ฟเวอร์ไปอ่านเครื่องในวงแลน/ตัวเอง
export function isPrivate(ip: string) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase()
    if (v.startsWith('::ffff:')) return isPrivate(v.slice(7))
    return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v)
  }
  const [a, b] = ip.split('.').map(Number) as [number, number]
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
}

async function assertPublic(url: URL) {
  if (!/^https?:$/.test(url.protocol)) throw new Error('รับเฉพาะลิงก์ http/https')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((x) => x.address)
  if (!ips.length || ips.some(isPrivate)) throw new Error('ไม่อนุญาตให้อ่านที่อยู่ภายในเครือข่าย')
}

export function htmlToText(html: string) {
  const title = strip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
  const body = (html.replace(/<head[\s\S]*?<\/head>/i, " ").match(/<(article|main)[\s>][\s\S]*?<\/\1>/i)?.[0] ?? html)
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<[^>]+>/g, ' ')
  const text = decode(body).replace(/[ \t\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  return { title, text }
}

export async function fetchPage(raw: string) {
  let url = new URL(raw)
  // ตามเปลี่ยนเส้นทางเอง เพื่อตรวจทุกปลายทางว่าไม่ใช่เครือข่ายภายใน
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(url)
    const r = await fetch(url, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'text/html,text/plain,application/json;q=0.9,*/*;q=0.5' }, signal: AbortSignal.timeout(15_000) })
    const loc = r.headers.get('location')
    if (r.status >= 300 && r.status < 400 && loc) { url = new URL(loc, url); continue }
    if (!r.ok) throw new Error(`เปิดหน้าไม่สำเร็จ (HTTP ${r.status})`)
    const type = r.headers.get('content-type') ?? ''
    if (!/text|json|xml/.test(type)) throw new Error(`ไม่ใช่หน้าข้อความ (${type || 'ไม่ทราบชนิด'})`)
    const raw = (await r.text()).slice(0, 3_000_000)
    const page = /html/.test(type) ? htmlToText(raw) : { title: url.href, text: raw }
    return { url: url.href, title: page.title || url.href, text: page.text.slice(0, 25_000) }
  }
  throw new Error('เปลี่ยนเส้นทางหลายครั้งเกินไป')
}
