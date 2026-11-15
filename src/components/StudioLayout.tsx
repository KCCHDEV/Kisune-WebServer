import { Html, type PropsWithChildren } from '@core/jsx'
import { asset } from '../lib/asset'
import { SITE_URL } from '../lib/studio'
import type { UserProfile } from '../lib/auth'
import StudioTopBar from './StudioTopBar'
import StudioFooter from './StudioFooter'

type Props = PropsWithChildren<{
  title?: string
  description?: string
  /** ภาพ share (path ใต้ /images) */
  image?: string
  /** ผู้ใช้ที่ login (แสดงชื่อบนแถบเมนู) */
  user?: UserProfile | null
  /** false = ไม่แสดงแถบเมนู/ส่วนท้าย (หน้าแอปเต็มจอ เช่น TChat) */
  bar?: boolean
}>

const TITLE = 'Yurachi Studio — สตูดิโอสร้างเว็บระบบ, AI agent และเซิร์ฟเวอร์'
const DESCRIPTION =
  'Yurachi Studio (KCCHDEV) สตูดิโอเล็ก ๆ ที่สร้างเครื่องมือออนไลน์ที่ใช้ได้จริง — ฝากไฟล์ฟรี, AI Rank, TChat, Yurachi Hosting และเว็บข้อมูลท้องถิ่น พร้อมรับงานเว็บระบบและ AI agent'

// Chakra Petch (หัวข้อ, รองรับไทย) + JetBrains Mono · เนื้อความใช้ IBM Plex Sans Thai ที่โฮสต์เองใน /public/fonts
const FONTS = 'https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=JetBrains+Mono:wght@400;700&display=swap'

// ตั้งโหมด motion ก่อน render (ไม่ให้จอกระพริบ) · boot sequence เล่นครั้งเดียวต่อ session เฉพาะหน้าแรก
const head = `try{var d=document.documentElement;if(localStorage.getItem('ef-motion')==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches)d.classList.add('motion-off');if(location.pathname==='/'&&!d.classList.contains('motion-off')&&!sessionStorage.getItem('ef-booted'))d.dataset.boot='1'}catch(e){}`

/** โครงหน้า Yurachi Studio — "Field terminal": boot, scanlines, noise, reticle, header, footer */
export default function StudioLayout({ title, description, image = '/images/share-studio.png', user, bar = true, children }: Props) {
  const pageTitle = title ?? TITLE
  const desc = description ?? DESCRIPTION
  return (
    <html lang="th">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{Html.escapeHtml(pageTitle)}</title>
        <meta name="description" content={Html.escapeHtml(desc)} />
        <meta name="keywords" content="Yurachi Studio, KCCHDEV, เว็บระบบ, AI agent, hosting, ฝากไฟล์ฟรี" />
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content="#0b0b0c" />
        <meta property="og:title" content={Html.escapeHtml(pageTitle)} />
        <meta property="og:description" content={Html.escapeHtml(desc)} />
        <meta property="og:locale" content="th_TH" />
        <meta property="og:type" content="website" />
        <meta property="og:image" content={`${SITE_URL}${image}`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content={`${SITE_URL}${image}`} />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="apple-touch-icon" href="/apple-icon.png" />
        <link rel="preload" href="/public/fonts/ibm-plex-sans-thai-thai-400-normal.woff2" as="font" type="font/woff2" crossorigin="" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
        <link rel="stylesheet" href={FONTS} />
        <link rel="stylesheet" href={asset('/public/site.css')} />
        <script>{head}</script>
      </head>
      <body>
        <a class="ef-skip" href="#main">ข้ามไปเนื้อหาหลัก</a>

        <div class="ef-boot" id="ef-boot" aria-hidden="true">
          <div class="ef-boot-inner">
            <div class="ef-boot-logo">
              <img src="/images/yurachi-logo-small.webp" alt="" width="46" height="46" />
              <div><b>Yurachi Studio</b><small>Studio terminal · KCCHDEV</small></div>
            </div>
            <ul class="ef-boot-log" id="ef-boot-log">
              <li><span>&gt; Link terminal · yurachi.studio</span><span>OK</span></li>
              <li><span>&gt; Mount archive · ผลงานทั้งหมด</span><span>OK</span></li>
              <li><span>&gt; Sync problem board</span><span>OK</span></li>
              <li><span>&gt; Warm up hosting nodes</span><span>OK</span></li>
              <li><span>&gt; ยินดีต้อนรับ, ผู้มาเยือน</span><span>READY</span></li>
            </ul>
            <div class="ef-boot-bar"><i id="ef-boot-bar"></i></div>
            <div class="ef-boot-foot"><span id="ef-boot-pct">000%</span><span>กดปุ่มใดก็ได้เพื่อข้าม</span></div>
          </div>
        </div>

        <div class="ef-scanlines" aria-hidden="true"></div>
        <div class="ef-noise" aria-hidden="true"></div>
        <div class="ef-reticle" id="ef-reticle" aria-hidden="true"></div>

        {bar && <StudioTopBar user={user} />}
        {children}
        {bar && <StudioFooter />}

        <script src={asset('/public/js/field.js')} defer></script>
      </body>
    </html>
  )
}
