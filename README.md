# 💬 Chat — แชทบอทส่วนตัวผ่าน Omnirouter

```bash
bun install
# ใส่ key ใน .env:  OMNIROUTER_API_KEY=...   (เปลี่ยนปลายทางได้ด้วย OMNIROUTER_BASE_URL, ค่าเริ่มต้น https://omnirouter.li/v1)
bun dev          # หรือ bun start
```

เปิด http://localhost:3000 แล้วกด "ติดตั้งแอพ" ใน Chrome/Edge (Safari: Add to Dock / Add to Home Screen)

- ไม่มี login → เปิดเฉพาะเครื่องนี้ (127.0.0.1) · ใช้จากมือถือในวงแลน: `HOST=0.0.0.0 bun start` (ใครในวงแลนก็ใช้ key ของคุณได้)
- ข้อมูลแชท/การตั้งค่าอยู่ใน `data.sqlite` (สำรองไฟล์นี้ไฟล์เดียวพอ) · ส่งออก/นำเข้า JSON ได้ในการตั้งค่า
- ฟีเจอร์: สตรีมคำตอบ, หยุด, ตอบใหม่/แก้ข้อความแบบแตกกิ่ง (‹ 1/2 ›), ทำต่อเมื่อคำตอบถูกตัด, แสดงความคิด (reasoning),
  Markdown + ตาราง + ไฮไลต์โค้ด + สูตร KaTeX, แนบรูป/PDF/Word/PowerPoint/ไฟล์ข้อความ (ลาก-วาง/วางจากคลิปบอร์ด), สร้างรูป,
  เครื่องมือ 🌐: ค้นเว็บ อ่านหน้าเว็บ รัน Python (numpy/pandas/matplotlib, อ่านไฟล์แนบที่ /mnt/data, แสดงกราฟ) และ JavaScript — โมเดลเรียกเองแบบ function calling, โค้ดรันใน Worker ที่ปิดการเข้าถึง API ของแอพ, Canvas แก้เอกสาร/โค้ดร่วมกับ AI + ดูผล HTML,
  ลิงก์แชร์แบบอ่านอย่างเดียว 🔗 (/s/:token),
  ตั้งชื่อแชทอัตโนมัติ, ค้นหา/เปลี่ยนชื่อ/ปักหมุด/เก็บถาวร/ลบ/ส่งออกแชท, แชทชั่วคราว, custom instructions, ความจำ ("จำไว้ว่า…"),
  ธีมมืด/สว่าง, ลิงก์ตรง /c/:id, ใช้บนมือถือได้, เปิดออฟไลน์ดูแชทเก่าได้ (service worker)
- ค้นเว็บ: ไม่ใส่ key ก็ใช้ได้ (DuckDuckGo → ถ้าโดนบล็อกใช้ Wikipedia) · อยากได้ผลเว็บทั่วไปที่เสถียร ใส่ BRAVE_API_KEY หรือ TAVILY_API_KEY (หรือ SEARXNG_URL) ใน .env
- คีย์ลัด: Ctrl/⌘+Shift+O แชทใหม่ · Ctrl/⌘+K ค้นหา · Ctrl/⌘+Shift+; คัดลอกคำตอบล่าสุด · Esc หยุด · / ไปช่องพิมพ์

---

# 🦊 Kitsune

> ว่องไว แสนกล ครบในตัวเดียว

Bun + JSX + `hx-*` — backend และ frontend อยู่ในโปรเจกต์เดียว · **เขียนเองทั้งหมด** ทั้งฝั่งเซิร์ฟเวอร์ (router, validation, cookie, WebSocket, JSX, เอกสาร API) และ JavaScript ฝั่ง browser (`public/kit.js`) — **ไม่มี dependency ฝั่งรันจริงเลยสักตัว** (ฟอนต์ก็เสิร์ฟเองจาก `public/fonts` ไม่พึ่ง Google Fonts/CDN)

## สร้างโปรเจกต์ใหม่ (แบบ create-next-app)

```bash
bun create KCCHDEV/Kisune-WebServer my-app   # คัดลอก → เลือกฟีเจอร์ → bun install
cd my-app && bun dev                          # เปิด http://localhost:3000
```

ระหว่างสร้างจะถามชุดเริ่มต้น (เปล่า / แอพมีสมาชิก / CMS / ทุกอย่าง / ตัวอย่าง) และฟีเจอร์ที่ต้องการ — เลือกใหม่ภายหลังได้ด้วย `bun run setup`

ทางเลือกอื่น:
- ข้ามคำถาม: `bun run create ../my-app --preset cms --yes` (ดูทุกตัวเลือก: `--help` เช่น `--no-install`, `--no-git`, `--features auth,cms`)
- โฟลเดอร์ในเครื่อง: `bun create /path/to/kitsune my-app`
- แพ็กเกจ npm `create-kitsune` (`bun run pack:create` → `dist/create-kitsune/`) เผยแพร่ด้วย `npm publish` ซึ่งเป็นการกระทำของเจ้าของแพ็กเกจเอง


## เลือกว่าจะเอาอะไร (`bun run setup`)

สร้างแล้วเลือกใหม่/เพิ่มทีหลังได้เสมอ:

```bash
bun run setup          # โต้ตอบ: เลือกชุดเริ่มต้น แล้วติ๊กฟีเจอร์ที่ต้องการ
```

| ชุด | ได้อะไร |
| --- | --- |
| `blank` | เฉพาะ framework — ไม่มีหน้าตัวอย่าง หน้าแรกเปล่า |
| `app` | ระบบสมาชิก (สมัคร/login/บัญชี/JWT) + หลังบ้านจัดการผู้ใช้ |
| `cms` | สมาชิก + หลังบ้าน + **CMS** (markdown, ร่าง/เผยแพร่, RSS) + คลังไฟล์ + ฟอร์มติดต่อ |
| `full` | ทุกอย่าง + หน้าตัวอย่าง |
| `examples` | แบบเดิม: ตัวอย่างและ demo ทั้งหมด |

ไม่อยากกดเลือก: `bun run setup --preset cms --yes` · เลือกเอง: `--features auth,cms` · ดูแผนก่อนไม่แก้อะไร: `--dry-run` · ดูทั้งหมด: `--list`
ลงเพิ่มทีหลังได้เสมอ: `bun run setup --add uploads` (ไม่แตะไฟล์ที่คุณแก้ไว้) · ไม่เอาตัวอย่าง = ลบ demo ออกจริง (แสดงรายการและถามยืนยันก่อน)
รายละเอียดและวิธีทำฟีเจอร์ของคุณเอง: [features/README.md](features/README.md)

## เริ่มใช้งาน

```bash
bun install
bun dev          # โหมดพัฒนา (auto-reload)
bun start        # โหมด production
bun run start:cluster  # production ทุก CPU core (Linux)
bun test         # รันเทส (tests/)
bun run bench    # ยิงโหลดใส่เซิร์ฟเวอร์ที่เปิดอยู่ (scripts/bench.ts)
bun run check    # ตรวจ route (ซ้ำ/ผิดรูป/cache ใต้ guard) + type + XSS
```

เปิด http://localhost:3000

| หน้า | มีอะไร |
| --- | --- |
| `/` | Landing page + วัดความเร็วสดจากเซิร์ฟเวอร์ |
| `/examples` | ตัวอย่างทั้งหมด (routing, validation, htmx, SSE, WebSocket, upload, auth, testing) แต่ละหน้าแสดงโค้ดของตัวเอง |
| `/benchmark` | ทดสอบความเร็ว: in-process, HTTP load test จาก browser (p50/p95/p99 + histogram), คำสั่ง CLI |
| `/openapi` | เอกสาร API อัตโนมัติจาก schema ของ `src/api` (HTML ล้วน) · `/openapi/json` = OpenAPI 3 |

## โครงสร้าง

```
index.tsx              จุดเริ่มต้น — รันไฟล์นี้ไฟล์เดียว
core/                  ระบบ loader (ปกติไม่ต้องแก้)
  server.ts            HTTP framework บน Bun.serve: App, router (trie), body parser, response mapper, WebSocket, SSE
  schema.ts            t.Object/String/Numeric/... + validate() + JSON Schema (แทน TypeBox)
  jsx/                 JSX runtime + <Suspense> streaming (แทน Kita HTML)
  cookie.ts            cookie + ลายเซ็น HMAC · session.ts · security.ts · middleware.ts
  openapi.ts           เอกสาร API อัตโนมัติ (/openapi)
  app.ts               createApp(): plugin, error handler, Server-Timing (ใช้ทั้งเซิร์ฟเวอร์และเทส)
  router.ts            file-based router (loader, layout, actions → App)
  components.ts        components loader
  route.ts             defineRoute / defineGuard / defineSocket
  dev.ts               auto-reload เมื่อเพิ่ม/ลบไฟล์
  logger.ts            console: banner, ตาราง route, request log
  cache.ts             in-memory cache แบบ Redis (LRU + TTL, จำกัด 128 MB)
  http-cache.ts        cache ทั้ง response + บีบอัด brotli/gzip + ETag
  static.ts            เสิร์ฟ /public (kit.js, style.css, ...) จากหน่วยความจำ บีบอัดไว้แล้ว
src/
  api/                 JSON API  → /api/...   (api/bench/* = endpoint สำหรับวัดความเร็ว)
  pages/               หน้าเว็บ JSX + hx-* → /...
    examples/          ตัวอย่างทั้งหมด
    benchmark/         หน้าทดสอบความเร็ว
  components/          components → import { X } from '@components'
  lib/                 db.ts (users + products 10,000 แถว), bench.ts, examples.ts
public/                ไฟล์ static → /public/...  (bench.js = load test ฝั่ง browser)
tests/                 bun test (app.handle ไม่ต้องเปิดพอร์ต)
scripts/bench.ts       load test จาก CLI
```

## Routing ตามชื่อไฟล์

| ไฟล์                              | URL              |
| --------------------------------- | ---------------- |
| `src/pages/index.tsx`             | `/`              |
| `src/pages/about.tsx`             | `/about`         |
| `src/pages/users/[id].tsx`        | `/users/:id`     |
| `src/pages/docs/[...slug].tsx`    | `/docs/*`        |
| `src/pages/(shop)/cart.tsx`       | `/cart` (วงเล็บ = จัดกลุ่ม ไม่ขึ้น URL) |
| `src/api/users/index.ts`          | `/api/users`     |
| `_ชื่ออะไรก็ได้.ts` / `_folder/`    | ไม่เป็น route    |

### ไฟล์ API

```ts
// src/api/products.ts
import { defineRoute, t } from '@core/route'

export const GET = () => [{ id: 1, name: 'RTX 5090' }]

export const POST = defineRoute({
  body: t.Object({ name: t.String() }),
  handler: ({ body }) => ({ created: body.name }), // body มี type ให้เลย
})
```

### ไฟล์หน้าเว็บ

```tsx
// src/pages/contact.tsx
import { Layout, Card, Button } from '@components'

export default function Contact() {          // export default = GET
  return (
    <Layout title="ติดต่อ" path="/contact">
      <Card title="ติดต่อเรา">
        <Button hx-post="/contact" hx-target="#msg">ส่ง</Button>
        <p id="msg"></p>
      </Card>
    </Layout>
  )
}

export const POST = () => <span>ได้รับแล้ว ✅</span>  // kit.js เอาไปแปะใน #msg
```

### Layout, loader, metadata (แบบ Next.js)

```tsx
// src/pages/_layout.tsx — ครอบทุกหน้าใต้โฟลเดอร์นี้ ซ้อนกันได้หลายชั้น (อันนี้คือ layout ราก)
export default defineLayout(({ children, metadata, ctx }) => (
  <Layout title={metadata.title} description={metadata.description} path={ctx.path}>{children}</Layout>
))

// src/pages/docs/[slug].tsx
export const loader = defineLoader((ctx) => topics[ctx.params.slug] ?? notFound())   // ผลอยู่ที่ data
export const generateMetadata = (ctx: PageProps<typeof loader>) => ({ title: ctx.data.title })
export default ({ data }: PageProps<typeof loader>) => <h1 safe>{data.title}</h1>
```

- ใช้กับ GET ของ pages เท่านั้น · `export const layout = false` เพื่อไม่ใช้ layout
- หน้าที่ return เอกสารเต็ม (`<html>`) เองไม่ถูกครอบซ้ำ · ทุกหน้าในโปรเจกต์นี้ใช้ `src/pages/_layout.tsx` แล้ว ตั้ง `<title>` ด้วย `export const metadata = { title }`
- route GET ที่ตอบเป็นชิ้นส่วนให้ kit.js (fragment) หรือไฟล์ (เช่น JS) ต้องใส่ `export const layout = false` ไม่งั้นถูกครอบด้วย layout
- **`_not-found.tsx`** (เรียก `notFound()` → 404) · **`_error.tsx`** (throw → 500) · ตัวใกล้ไฟล์ที่สุดชนะ และถูกครอบด้วย layout
- **Streaming**: `export const stream = true` แล้วใช้ `<Suspense rid={rid} fallback={loading}>` (fallback มาจาก `_loading.tsx`) — ดู `src/pages/docs/stream.tsx`

### Server actions (hx-*)

```tsx
export const actions = {                                  // → POST /docs/todos/_/add
  add: defineRoute({
    body: t.Object({ text: t.String({ minLength: 1 }) }),  // ตรวจเหมือน route ปกติ (422)
    handler: ({ body }) => { save(body.text); revalidateTag('todos'); return redirect('/docs/todos') },
  }),
}
// ในฟอร์ม:  <form method="post" action={actionUrl('/docs/todos', 'add')}>  หรือ  hx-post={actionUrl(...)}
```

`redirect()` ตอบทั้ง `Location` และ `HX-Redirect` · ตัวอย่างเต็ม: `src/pages/docs/todos.tsx`

### Revalidate + stale-while-revalidate

```ts
export const cache = 30                // ttl
export const swr = 60                  // หมด ttl แล้วยังส่งของเก่า (X-Cache: STALE) ได้อีก 60 วินาที ระหว่างสร้างใหม่เบื้องหลัง
export const cacheTags = ['todos']     // หรือ (ctx) => [`post:${ctx.params.id}`]

import { revalidatePath, revalidateTag } from '@core/route'
revalidateTag('todos')                 // ล้างทุกหน้าที่ติด tag
revalidatePath('/docs/todos')          // ล้างหน้านั้นทุก query · '/docs/*' = ทั้งโฟลเดอร์
```

เปิด `CACHE_STORE=sqlite` เพื่อเก็บ response cache ใน SQLite (รอด restart + แชร์ทุก worker ของ `start:cluster`) — ชั้นหน่วยความจำจะอยู่ไม่เกิน `CACHE_L1_SECONDS` (5) เพื่อให้ revalidate ข้าม process มีผลเร็ว

### Middleware ระดับ global

`src/middleware.ts` — `export default defineMiddleware(({ request, path, set }) => …)` + `export const config = { matcher: ['/admin/:path*'] }`
ทำงานก่อน routing (ยังไม่มี cookie/session — ถ้าต้องใช้ให้ใช้ `_guard.ts`) · return `Response` (เช่น `redirect('/x')`) = ตัดจบ

### Session

```ts
session.set('user', { name: 'Ann' })   // สร้าง session + cookie sid (เซ็นลายเซ็น, httpOnly) ตอนเรียกครั้งแรก
session.get<{ name: string }>('user')
session.regenerate()                    // เปลี่ยน id หลัง login
session.destroy()                       // logout
```

ข้อมูลอยู่ใน SQLite (ตาราง `sessions`) · ตัวอย่าง: `src/api/me.ts`

### kit.js — JavaScript ฝั่ง browser (เขียนเอง ~600 บรรทัด)

ใช้ attribute ชุดเดียวกับ htmx จึงอ่านง่ายและย้ายโค้ดมาใช้ได้ตรงๆ:

| attribute | ทำอะไร |
| --- | --- |
| `hx-get/post/put/patch/delete="/url"` | ส่งคำขอแล้วเอา HTML ที่ได้ไปแปะ |
| `hx-trigger` | `click`/`submit`/`change`/`load`/`revealed`/`intersect once`/`every 2s`/`input changed delay:300ms`/`from:`/`throttle:` |
| `hx-target` · `hx-swap` · `hx-select` | `this`/`#id`/`closest x`/`find x`/`next`/`previous`/`body` · `innerHTML`/`outerHTML`/`beforebegin`/`afterbegin`/`beforeend`/`afterend`/`delete`/`none` |
| `hx-swap-oob` ในคำตอบ | แปะหลายจุดพร้อมกัน (`true`, `beforeend:#id`, …) |
| `hx-include` · `hx-vals` · `hx-encoding` | แนบข้อมูลเพิ่ม · multipart สำหรับอัปโหลด |
| `hx-indicator` · `hx-disabled-elt` · `hx-confirm` · `hx-push-url` | class `htmx-request`/`htmx-indicator`, ปิดปุ่มระหว่างส่ง, ถามก่อนทำ |
| `hx-on--after-request="js"` · `hx-on:click="js"` | รันโค้ดเมื่อมี event |
| `hx-boost="true"` | ลิงก์/ฟอร์มเปลี่ยนหน้าแบบไม่โหลดใหม่ + ปุ่มย้อนกลับ (ตั้งที่ `<body>` แล้ว) |
| `hx-ext="preload"` + `preload` | เริ่มโหลดหน้าตอนกดเมาส์ลง |
| `sse-connect` + `sse-swap` | Server-Sent Events |
| `ws-connect` + `<form ws-send>` | WebSocket (ส่งฟอร์มเป็น JSON, ตอบกลับเป็น HTML ที่มี `hx-swap-oob`) |

header ตอบกลับ: `HX-Redirect`, `HX-Refresh`, `HX-Retarget`, `HX-Reswap`, `HX-Trigger`, `HX-Push-Url` · สถานะ 2xx (ยกเว้น 204) และ 422 ถูกนำไปแปะ · event: `htmx:beforeRequest`, `htmx:afterRequest`, `htmx:afterSwap`, `htmx:responseError`, `htmx:wsAfterSend`
เซิร์ฟเวอร์แปลง redirect (3xx + `HX-Redirect`) เป็น 200 ให้เองเมื่อคำขอมาจาก kit.js เพราะ fetch ตาม redirect เองแล้วจะอ่าน header ไม่ได้ · หน้าที่ตั้ง `cacheTags` ส่ง `max-age=0, must-revalidate` ให้ browser ถามทุกครั้ง (ได้ 304 ถ้าไม่เปลี่ยน) เพื่อให้ `revalidateTag` เห็นผลทันที

### Hot reload (dev)

แก้ `public/*.css` → สไตล์เปลี่ยนสดโดยไม่โหลดหน้าใหม่ · แก้ไฟล์อื่นใน `public/` หรือเซิร์ฟเวอร์รีสตาร์ท → browser รีโหลดเอง (SSE ที่ `/__dev/hmr` เปิดเฉพาะตอน dev) · error ตอน dev แสดง stack trace บนหน้าเว็บ

### ความปลอดภัยพื้นฐาน

ทุกคำตอบมี `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` · คำขอ POST/PUT/PATCH/DELETE ที่ browser ส่งมาจากเว็บอื่น (Origin ไม่ตรง หรือ `Sec-Fetch-Site: cross-site`) ถูกตอบ 403 — curl/เทส/server-to-server ที่ไม่มี header นี้ผ่านตามปกติ · หลัง reverse proxy ให้ส่ง `X-Forwarded-Host` หรือตั้ง `ALLOWED_ORIGINS`

### ลิงก์ที่ตรวจชนิด

```ts
import { href } from '@core/href'
href('/docs/:slug', { slug: 'layouts' }, { tab: 'a' })   // '/docs/layouts?tab=a'
href('/docs/:slug')   // ✖ tsc error: ขาด params · href('/nope') ✖ ไม่มี route นี้
```

รายการ path สร้างใหม่ที่ `core/routes.gen.ts` ทุกครั้งที่เซิร์ฟเวอร์เริ่ม (หรือ `bun run check`)

### WebSocket

ไฟล์ไหน `export const WS = defineSocket({ open, message, close })` จะได้ WebSocket ที่ path ของไฟล์นั้น — ดู `src/pages/examples/websocket/socket.ts`

### Guard (เหมือน middleware ของโฟลเดอร์)

สร้าง `_guard.ts` ในโฟลเดอร์ไหน ก็ใช้กับทุก route ในโฟลเดอร์นั้นและโฟลเดอร์ลูก — ดูตัวอย่างที่ `src/api/admin/_guard.ts`

```bash
curl localhost:3000/api/admin/stats -H "x-api-key: dev-secret"
```

## ความเร็ว & Cache

### In-memory cache (แบบ Redis ในตัวแอพ)

```ts
import { cache } from '@core/cache'

cache.set('user:1', user, { ttl: 60 })      // ttl = วินาที
cache.get('user:1')
cache.incr('views')
cache.delPattern('user:*')
const list = await cache.remember('users:all', 30, () => db.query('...').all())
```

- จำกัดหน่วยความจำ **128 MB** เป็นค่าเริ่มต้น (`CACHE_MAX_MB`) เต็มแล้วไล่ตัวที่ไม่ได้ใช้นานที่สุดออก (LRU)
- `remember()` กัน stampede: request ที่ miss พร้อมกันจะรอผลเดียวกัน คำนวณครั้งเดียว
- ดูสถิติได้ที่ `/examples/cache` หรือ `GET /api/cache` · ล้างทั้งหมด `DELETE /api/admin/cache` (ต้องมี x-api-key)

### Cache ทั้งหน้า: บรรทัดเดียว

```ts
// src/pages/about.tsx
export const cache = 300   // วินาที — เฉพาะ GET, เฉพาะสถานะ 200
```

HTML ถูกบีบอัด brotli/gzip ไว้ครั้งเดียว ส่งพร้อม ETag (ได้ 304 ถ้า browser มีอยู่แล้ว) และ `X-Cache: HIT/MISS`
**อย่าใส่กับหน้าที่ขึ้นกับผู้ใช้หรือ cookie** · route ที่ cache จะมี ⚡ ในตาราง route ตอนเปิดเซิร์ฟเวอร์

### อย่างอื่นที่ทำให้เร็ว

- ไฟล์ `/public` (รวม `kit.js`) เสิร์ฟจากหน่วยความจำ บีบอัดแล้ว · URL มี `?v=` จาก `asset()` → browser cache 1 ปี
- ไม่พึ่ง CDN เลย: JavaScript (`kit.js`) และฟอนต์ (`public/fonts`, cache 1 ปี, preload ตัวหลัก) เสิร์ฟจากเซิร์ฟเวอร์เรา
- กดเมาส์ลงบนลิงก์เมนู/การ์ด = เริ่มโหลดหน้าทันที (preload ใน kit.js) ก่อนปล่อยนิ้ว
- SQLite: WAL + `synchronous=NORMAL` + mmap · prepared statement · keyset pagination
- `bun run start:cluster` รันหลาย process บนพอร์ตเดียว (Linux) — แต่ละ process มี cache ของตัวเอง

## ระบบโครงสร้างพื้นฐาน (ทุกตัว opt-in ไม่กระทบความเร็วถ้าไม่เปิด)

| ระบบ | เปิด/ใช้ | ไฟล์ |
| --- | --- | --- |
| **Load balancer + supervisor** | `bun run lb` (ใช้ได้ทุก OS) · `-- --upstreams http://a:3000,http://b:3000` = LB อย่างเดียว | `core/lb.ts`, `scripts/lb.ts` |
| Health check | `/healthz` (ยังมีชีวิต) · `/readyz` (พร้อมไหม: DB ตอบ, ตอนปิดระบบ = 503) | `core/health.ts` |
| Rate limit | `RATE_LIMIT=120/60` (120 ครั้ง/60 วินาที/IP) · หรือ `app.use(rateLimit({...}))` ต่อ path | `core/ratelimit.ts` |
| CORS | `CORS_ORIGINS=https://a.com,https://b.com` (เฉพาะ `/api/`) | `core/cors.ts` |
| JWT (HS256) | `signJwt` / `verifyJwt` / `jwtGuard(secret)` | `core/jwt.ts` |
| Metrics (Prometheus) | `METRICS=1` → `GET /metrics` · เพิ่ม metric เองด้วย `registry.counter(...)` | `core/metrics.ts` |
| Job queue + cron | `jobs.define / enqueue / cron` (SQLite, retry+backoff) · ตัวอย่าง `src/jobs.ts` · ดูคิว `GET /api/admin/jobs` | `core/jobs.ts` |
| Retry / timeout / circuit breaker | `resilientFetch(url, init, { retries, timeoutMs, breaker })` | `core/resilience.ts` |
| Config + secret check | production ที่ยังใช้ `COOKIE_SECRET`/`ADMIN_KEY` ค่าเริ่มต้นจะเตือน (`STRICT_SECRETS=1` = ไม่ยอมเริ่ม) | `core/config.ts` |
| Graceful shutdown | Ctrl+C / SIGTERM → `/readyz` 503 → รอ request ค้าง → ปิด (`SHUTDOWN_TIMEOUT_MS`) | `core/server.ts` |
| Request id / IP / log JSON | `ctx.id`, `ctx.ip` (`TRUST_PROXY=1` หลัง LB) · `LOG_FORMAT=json` | `core/server.ts`, `core/logger.ts` |
| ดูสถานะรวม | `GET /api/admin/system` · `GET /__lb/status` (LB) | `src/api/admin/system.ts` |

**วัดบนเครื่องนี้ (3 worker หลัง LB):** หน้า `/examples/htmx` (render สด + SQLite) 3,100 → 8,800 req/s (×2.8) · LB เพิ่ม 1 hop จึงช้าลงต่อ request สำหรับ endpoint เล็กๆ (28,700 → 14,800 req/s) — คุ้มเมื่อ handler หนักพอ หรือเมื่อรันหลายเครื่อง

## Components

วางไฟล์ `.tsx` (ชื่อ PascalCase, `export default`) ใน `src/components` หรือโฟลเดอร์ย่อย
ระบบจะสร้าง `src/components/index.ts` ให้เอง แล้ว import ได้เลย:

```tsx
import { Layout, Card, Button } from '@components'
```

## ความปลอดภัย (XSS)

JSX คืน string ตรงๆ — ข้อมูลที่มาจาก user ต้องใส่ `safe` เสมอ: `<p safe>{user.name}</p>` (หรือ `escapeHtml(...)`) attribute ถูก escape ให้เองทุกครั้ง
ตรวจทั้งโปรเจกต์ด้วย `bun run xss` (`scripts/xss-scan.ts` ใช้ TypeScript checker: string ธรรมดาที่ไม่อยู่ใน `safe` = error) — รวมอยู่ใน `bun run check`

## Environment

| ตัวแปร     | ค่าเริ่มต้น     |
| ---------- | -------------- |
| `PORT`     | `3000`         |
| `DB_FILE`  | `data.sqlite`  |
| `ADMIN_KEY`| `dev-secret`   |
| `COOKIE_SECRET` | `dev-cookie-secret` (เปลี่ยนใน production!) |
| `CACHE_MAX_MB` | `128` — หน่วยความจำสูงสุดของ in-memory cache |
| `WORKERS` | จำนวน core — ใช้กับ `start:cluster` |
| `CACHE_STORE` | ใส่ `sqlite` เพื่อเก็บ response cache ใน SQLite (`CACHE_DB`, ค่าเริ่มต้น `cache.sqlite`) |
| `CACHE_L1_SECONDS` | `5` — อายุสูงสุดของ cache ในหน่วยความจำเมื่อเปิด `CACHE_STORE` |
| `SESSION_DB` / `SESSION_TTL` | ไฟล์ของตาราง sessions (ค่าเริ่มต้น = `DB_FILE`) / อายุ session วินาที (7 วัน) |
| `ALLOWED_ORIGINS` | origin ของเว็บอื่นที่อนุญาตให้ POST ข้ามเว็บ คั่นด้วย `,` |
| `COMPRESS` | `1` ใน production — บีบอัด gzip หน้าที่ไม่ได้ cache (ใส่ `0` เพื่อปิด) |
| `SERVER_TIMING` | `1` — ใส่ `0` เพื่อไม่ส่ง header Server-Timing (ลด 1 header ต่อ request) |
| `LOG` | `1` — ใส่ `0` เพื่อปิด request log (เร็วขึ้นเล็กน้อยตอนโหลดหนัก) |
| `LOG_STATIC` | `0` — ใส่ `1` เพื่อ log ไฟล์ใน `/public` ด้วย |
| `LOG_BENCH` | `0` — ใส่ `1` เพื่อ log `/api/bench/*` (ระวังรกตอนยิงโหลด) |
| `NO_COLOR` / `FORCE_COLOR` | ปิด / บังคับสีใน console |
