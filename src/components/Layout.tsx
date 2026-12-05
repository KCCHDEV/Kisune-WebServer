import { Html, type PropsWithChildren } from '@kitajs/html'
import Nav from './Nav'
import Footer from './Footer'
import { asset } from '../lib/asset'
import type { User } from '../lib/db'
import { settings } from '../lib/cms'

type Props = PropsWithChildren<{
  title?: string
  /** path ปัจจุบัน ใช้ไฮไลต์เมนู */
  path?: string
  /** หน้า landing ใช้ main แบบเต็มความกว้าง */
  wide?: boolean
  /** ผู้ใช้ที่ login อยู่ (แสดงในเมนู) */
  user?: User | null
  description?: string
  /** ไม่แสดง Nav / Footer ของหน้าเว็บ (หลังบ้านใช้เมนูของตัวเอง) */
  bare?: boolean
  /** ไม่ให้ search engine เก็บหน้า (หลังบ้าน, หน้าส่วนตัว) */
  noindex?: boolean
}>

// ให้ htmx เอา response 422 (validation error) ไปแปะด้วย ไม่ใช่แค่ 2xx
const htmxConfig = JSON.stringify({
  responseHandling: [
    { code: '204', swap: false },
    { code: '[23]..', swap: true },
    { code: '422', swap: true },
    { code: '[45]..', swap: false, error: true },
  ],
})

// ตั้งธีมก่อน render เพื่อไม่ให้จอกระพริบ + ฟังก์ชันสลับธีมให้ปุ่มใน Nav เรียก
const safeThemeScript = `
(function () {
  var root = document.documentElement
  // ค่าเริ่มต้น = ธีมสว่าง (พื้นขาว) จนกว่าผู้ใช้จะกดสลับเป็นมืด (พื้นดำ) · จำค่าไว้ในเครื่อง
  var saved = 'light'
  try { saved = localStorage.getItem('theme') || 'light' } catch (e) {}
  root.dataset.theme = saved === 'dark' ? 'dark' : 'light'
  window.toggleTheme = function () {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem('theme', root.dataset.theme) } catch (e) {}
  }
})()
`

const FONTS =
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap'

/** สีตัวอักษรบนพื้นสีแบรนด์: ขาวหรือดำตามความสว่างของสี */
function onBrand(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.4 ? '#111111' : '#ffffff'
}

export default function Layout({ title, path = '/', wide, user, description, bare, noindex, children }: Props) {
  const s = settings.all()
  const brand = /^#[0-9a-f]{6}$/i.test(s.accent_color) ? s.accent_color : '#047857'
  const safeBrandCss = `:root{--brand:${brand};--on-brand:${onBrand(brand)}}` // brand ผ่านการตรวจเป็น hex เท่านั้น
  const fullTitle = title ? `${title} · ${s.site_name}` : `${s.site_name} — ${s.tagline}`
  return (
    <html lang="th">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{Html.escapeHtml(fullTitle)}</title>
        <meta name="description" content={description ?? s.seo_description} />
        {noindex ? <meta name="robots" content="noindex, nofollow" /> : ''}
        <meta property="og:title" content={fullTitle} />
        <meta property="og:description" content={description ?? s.seo_description} />
        <meta property="og:site_name" content={s.site_name} />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary" />
        <meta name="theme-color" content={brand} />
        <meta name="htmx-config" content={htmxConfig} />
        <link
          rel="icon"
          href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🌿</text></svg>"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
        {/* ฟอนต์โหลดแบบไม่บล็อกการแสดงผล: ระหว่างรอใช้ฟอนต์ระบบไปก่อน */}
        <link rel="stylesheet" href={FONTS} media="print" onload="this.media='all'" />
        <noscript>
          <link rel="stylesheet" href={FONTS} />
        </noscript>
        <link rel="stylesheet" href={asset('/public/app.css')} />
        <style>{safeBrandCss}</style>
        <script>{safeThemeScript}</script>
        {/* htmx เสิร์ฟจากเซิร์ฟเวอร์เราเอง (core/static.ts) — ไม่ต้องรอ CDN ภายนอก + cache ได้ 1 ปี */}
        <script src={asset('/vendor/htmx.js')} defer></script>
        <script src={asset('/vendor/htmx-sse.js')} defer></script>
        <script src={asset('/vendor/htmx-ws.js')} defer></script>
        <script src={asset('/vendor/htmx-preload.js')} defer></script>
      </head>
      {/* preload: กดเมาส์ลงบนลิงก์ที่มี attribute preload ก็เริ่มโหลดหน้าเลย ก่อนปล่อยนิ้ว */}
      <body hx-boost="true" hx-ext="preload">
        {bare ? (
          children
        ) : (
          <>
            {s.announcement ? (
              <div class="announce" safe>
                {s.announcement}
              </div>
            ) : (
              ''
            )}
            <Nav path={path} user={user} siteName={s.site_name} />
            <main class={wide ? '' : 'container page'}>{children}</main>
            <Footer />
          </>
        )}
      </body>
    </html>
  )
}
