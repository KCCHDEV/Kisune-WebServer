# DESIGN.md — Endfield Welcome (fan concept)

สรุปดีไซน์จาก [`endfield-welcome.html`](endfield-welcome.html) (หน้า standalone ไฟล์เดียว ~72 KB) เพื่อใช้เป็นแบบอ้างอิงตอนต่อยอด
แนวคิด: เทอร์มินัลภาคสนามสไตล์ Arknights: Endfield — เหลี่ยมคม, เหลือง/ดำ, HUD, scanline · เป็น fan concept ไม่เกี่ยวกับ Gryphline/Hypergryph

> ไฟล์ต้นฉบับโหลดฟอนต์จาก Google Fonts — ถ้าจะเอาเข้าโปรเจกต์นี้ (ซึ่งมีเทส "ไม่พึ่งของนอก") ให้ใช้ `@fontsource/chakra-petch` และ `@fontsource/jetbrains-mono` เสิร์ฟเองแทน

## 1. Design tokens

### สี (raw)
| token | ค่า | ใช้ |
|---|---|---|
| `--ef-yellow` | `#ffe500` | signal yellow: ปุ่มหลัก, เส้น, ไฮไลต์บนพื้นดำ |
| `--ef-orange` | `#ff5a1f` | alert / rarity (contrast 6.7:1 บนดำ) |
| `--ef-black` | `#0b0b0c` | พื้นหลังหลัก |
| `--ef-graphite` | `#141518` | พื้นยก (raised) |
| `--ef-steel` | `#24262b` | เส้นขอบบนพื้นมืด |
| `--ef-gray` | `#8a8c90` | ข้อความรองบนพื้นมืด (5.9:1) |
| `--ef-gray-ink` | `#55575c` | ข้อความรองบนพื้นสว่าง (6.1:1) |
| `--ef-paper` | `#ededea` | พื้นสว่างแบบเมนูเกม |
| `--ef-white` / `--ef-ink` | `#fff` / `#191919` | ตัวอักษร |

### Semantic (เปลี่ยนตาม context)
`--bg --bg-raised --fg --fg-muted --border --border-strong --accent --on-accent --focus`

สามบริบท สลับด้วย class บน section:
- **dark** (ค่าเริ่มต้น): พื้นดำ, accent เหลือง, ข้อความบนปุ่ม = ink
- **`.ctx-light`**: พื้น paper, accent = ink, ข้อความบนปุ่ม = ขาว, focus ring = ink
- **`.ctx-yellow`**: พื้นเหลือง, ข้อความ ink, accent = ink, ข้อความบนปุ่ม = เหลือง

### ตัวอักษร
- Display: **Chakra Petch** 400–700 (หัวข้อ, ปุ่ม, nav) — `line-height: 1.05`, uppercase + letter-spacing กว้างในโลโก้/nav
- Mono: **JetBrains Mono** 400/600/700 — ป้าย, ตัวเลข, label (`.mono`: uppercase, `letter-spacing: .12em`)
- Body: system-ui stack
- สเกล (ratio ~1.25): xs `.635` · sm `.793` · md `.952` · lg `1` · xl `1.111` · 2xl `1.269` · 3xl `1.904` rem

### อื่นๆ
- Spacing: `--space-1 .793rem` · `--space-2 .952rem` · `--space-3 2.221rem`
- รอยตัดมุม: `--cut: 12px` (clip-path ตัดมุมเฉียง)
- Motion: instant 200ms · fast 300ms · normal 400ms · easing `cubic-bezier(.2,.7,.1,1)`
- Layout: `.container` max 1280px, padding ข้าง `~1.43rem` · header สูง 60px (sticky), `scroll-padding-top` เผื่อ header

## 2. โครงหน้า (ลำดับ section)

| # | section | id | บริบท | เนื้อหา |
|---|---|---|---|---|
| – | Boot sequence | `#boot` | dark, fixed ทับทั้งหน้า | โลโก้ + log 5 บรรทัด + progress bar + "Press any key to skip" |
| – | Header | – | dark โปร่ง blur | โลโก้หมุนได้, nav เลขนำหน้า 01–05, ปุ่ม Motion, ปุ่มเมนู (มือถือ) |
| 01 | Hero | `#top` | dark | WebGL terrain + eyebrow พิมพ์ทีละตัว + H1 3 บรรทัด + CTA 2 ปุ่ม + สถิติ 3 ช่อง + HUD วงแหวน + พิกัด X/Y/ALT |
| – | Ticker | `#ticker` | dark | แถบข่าววิ่ง "LIVE" มีปุ่ม Pause |
| 02 | Archive | `#latest` | light | หัวข้อ + chip กรอง (All/Updates/Guides/Events/Lore) + การ์ด grid |
| 03 | Onboarding | `#start` | dark | สายพานลำเลียง SVG + 3 ขั้นตอน (node หมุน + meter) |
| 04 | Operators | `#operators` | dark | แถบการ์ดตัวละครเลื่อนแนวนอน (5 ใบ, เงา SVG, ดาว 4–6) |
| 05 | Signup | `#signup` | yellow | ฟอร์มอีเมลรับ briefing รายสัปดาห์ + ลายขีดบน/ล่าง |
| – | Footer | – | dark | "All systems online" + disclaimer fan-made + ลิงก์ |

หัวข้อแต่ละ section ใช้ `.section-head`: kicker (เลขสองหลัก + ชื่อ) + `h2` + ลิงก์ "View all →"
พื้นหลังมีคำใหญ่เป็นตัวหนังสือโครง (`.bg-word`: ARCHIVE, A.I.C.)

## 3. Component

- **Button** `.btn` — สูง ≥52px; ตอน hover มีแถบสีไหลจากซ้าย (`::before` translateX) และลูกศรขยับ 5px
  - `.btn-primary`: พื้น accent, ตัดมุมเฉียงด้วย clip-path (มุมซ้ายล่าง/ขวาบน), จุด `.corner` เล็กมุมขวาล่าง, ตอน focus เอา clip-path ออกเพื่อให้เห็นกรอบ
  - `.btn-secondary`: โปร่ง ขอบ `--border-strong`
  - สถานะ: `:disabled`/`aria-disabled` (เทา steel), `aria-busy="true"` (cursor progress + `.spinner`)
- **Tool button** `.tool-btn` — ปุ่มเล็กขอบ steel มีไฟ LED 7px (เหลือง = เปิด, เทา = `aria-pressed="false"`)
- **Chip** `.chip` — ปุ่มกรอง `aria-pressed` + ตัวเลขนับ `.n`; มี `aria-live` แจ้งผลการกรอง
- **Card** (`.card-grid li`) — เอียงตามเมาส์ (`pointermove` → transform), รีเซ็ตตอน `pointerleave`
- **HUD** — วงแหวน SVG หลายชั้นหมุนคนละความเร็ว, การ์ดลอย 3 ใบ (Sector, Signal, Anomaly — ใบสุดท้ายเป็นสี alert)
- **Meter** `.meter` — แท่งความคืบหน้า ควบคุมด้วย CSS var `--v` (0–1)
- **Field** — label + input + helper + ข้อความ error (ไอคอนสามเหลี่ยม) + ข้อความสำเร็จ (`role="status"`)
- **Overlays** — scanlines, noise (เลื่อนทีละ step), reticle เป้าเล็งตามเมาส์ (`mix-blend-mode: difference`)

## 4. Motion และ interaction

- Boot: ไล่ log + bar + เลข `000%` แล้วหายไป; กดปุ่มใดก็ได้/คลิกเพื่อข้าม (`finishBoot`)
- Hero: eyebrow พิมพ์ทีละตัว, H1 โผล่ทีละบรรทัด, `glitch` บนคำ "Talos-II", ตัวเลขนับขึ้น (`data-count`, ease-out cubic), ค่า Signal/พิกัดเปลี่ยนสด
- หัวข้อ `data-scramble` สลับตัวอักษรก่อนเข้าที่เมื่อเลื่อนมาถึง; `.reveal` / `.fade-up d1–d4` เข้าด้วย IntersectionObserver
- Terrain: WebGL shader (`makeTerrain`) ตอบสนองเมาส์, หยุดวาดเมื่อ canvas พ้นจอ, มีตัวย่อในอีกจุด (`miniCanvas`), มี `.hero-fallback` เป็นกริดเส้นเมื่อไม่มี WebGL
- สายพาน: `animateMotion` กล่องเหลือง/ส้มวิ่ง 5 วินาทีวนไม่รู้จบ
- เส้นไฮไลต์เหลืองวิ่งผ่านขอบล่าง header (`sweep`)
- **Motion toggle**: ปุ่ม "Motion" ปิดเอฟเฟกต์ทั้งหมด (ตั้ง class ที่ root); เริ่มต้นปิดเองถ้า `prefers-reduced-motion: reduce`
- Ticker: หยุดได้ด้วยปุ่ม Pause
- มือถือ (< 900px): nav เป็นเมนูเลื่อนลง (`clip-path` inset) เปิด/ปิดด้วย `aria-expanded`, Esc ปิด, กดลิงก์แล้วปิดเอง; ป้าย "Motion" ซ่อนเหลือแค่ไอคอน

## 5. Accessibility (ที่ต้นฉบับทำไว้ — คงไว้เวลาต่อยอด)

- คู่สีผ่าน contrast (ระบุอัตราไว้ในคอมเมนต์ token); ปุ่ม/ลิงก์ nav สูง ≥ 44px
- `:focus-visible` outline 2px ตาม `--focus` ของแต่ละ context
- ของตกแต่งทั้งหมด `aria-hidden` (boot, overlays, HUD, สายพาน, ticker track) และมีข้อความ `.sr` ทดแทน (ticker, ดาวของ Operator)
- ฟอร์ม: `novalidate` + ตรวจเอง, `aria-describedby` ชี้ help/error, สถานะส่งผ่าน `aria-live="polite"`
- `<main id="main" tabindex="-1">`, ใช้ `aria-labelledby` ทุก section, `aria-current="page"` บน nav

## 6. ข้อควรรู้ก่อนต่อยอด

- ข้อความ/ตัวเลข/ข่าว/ชื่อ Operator ทั้งหมดเป็น placeholder (Guides 48, Operators 23, ฯลฯ) ต้องเปลี่ยนเป็นข้อมูลจริง
- ฟอร์ม signup ยังไม่ส่งไปไหน (ไม่มี endpoint) — ถ้าต่อกับโปรเจกต์นี้ให้ทำเป็น `src/api/...` พร้อม schema ตรวจอีเมล
- CSS/JS อยู่ inline ในไฟล์เดียว ถ้าย้ายเข้า Kitsune v2 ให้แยกเป็น `src/styles/` + `public/js/` และทำหน้าเป็น `src/pages/*.tsx`
- ทุกสีควรผ่าน CSS variables เดิม ห้ามฮาร์ดโค้ดเพิ่ม เพื่อให้สลับ context (dark/light/yellow) ได้ต่อไป
- ต้องคงปุ่ม Motion และการรองรับ `prefers-reduced-motion` ไว้เสมอ
