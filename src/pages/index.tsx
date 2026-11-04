// GET /   — Landing page
import { CodeBlock, ExampleGrid } from '@components'
import { registry } from '@core/router'

export const cache = 60 // cache ทั้งหน้า 60 วินาที (หน้าแรก)

const heroCode = `
import { defineRoute, t } from '@core/route'

// src/api/hello.ts → GET/POST /api/hello
export const GET = () => 'สวัสดี Kitsune'

export const POST = defineRoute({
  body: t.Object({ name: t.String() }),
  handler: ({ body }) => body, // body มี type ให้เลย
})
`

const reasons = [
  {
    title: 'Bun runtime',
    text: 'ใช้ JavaScriptCore และ HTTP server ที่เขียนด้วย Zig ทำให้สตาร์ทไวและใช้หน่วยความจำน้อย มี TypeScript, test runner และ SQLite มาในตัว',
  },
  {
    title: 'อ่าน body เฉพาะที่ต้องใช้',
    text: 'GET ไม่แตะ body เลย ส่วน query และ header แปลงเป็น object ตอนที่ handler เรียกใช้จริงเท่านั้น',
  },
  {
    title: 'Framework เขียนเองทั้งหมด',
    text: 'router, validation, cookie ที่เซ็นลายเซ็น, WebSocket, JSX และเอกสาร API อยู่ใน core/ ไม่พึ่งไลบรารีภายนอก อ่านทีเดียวเข้าใจทั้งระบบ',
  },
  {
    title: 'Router แบบ radix tree',
    text: 'ค้นหา route ด้วย tree ไม่ใช่วนเทียบ regex ทีละตัว จะมี 10 หรือ 1,000 route ก็เร็วพอๆ กัน',
  },
  {
    title: 'Validation ในตัว',
    text: 'schema จาก t.Object ตรวจข้อมูลก่อนถึง handler และให้ TypeScript type มาด้วยโดยไม่ต้องเขียนซ้ำ',
  },
  {
    title: 'HTML ล้วน ไม่มี virtual DOM',
    text: 'JSX ถูกแปลงเป็น string ตรงๆ แล้ว kit.js ส่งแค่ HTML ชิ้นเล็กๆ ไปมา ไม่ต้องโหลด JavaScript framework ฝั่ง client',
  },
]

const steps = [
  { label: 'ติดตั้ง', code: 'bun install\nbun dev' },
  {
    label: 'src/pages/hello.tsx → /hello',
    code: `import { Layout } from '@components'

export default () => (
  <Layout title="Hello">
    <h1>สวัสดี!</h1>
  </Layout>
)`,
  },
  {
    label: 'src/api/time.ts → /api/time',
    code: `export const GET = () => ({
  now: new Date().toISOString(),
})`,
  },
]

export const metadata = { path: '/', wide: true }

export default function Home() {
  return (
    <>
      <section class="hero">
        <div class="container hero-inner">
          <div class="hero-copy">
            <h1 class="hero-title">เว็บเฟรมเวิร์กบน Bun ที่เขียนเองทั้งหมด</h1>
            <p class="hero-lead">
              เพิ่มไฟล์ใน <code>src/pages</code> หรือ <code>src/api</code> ก็ได้ route ใหม่ มี type ครบ ตรวจข้อมูลให้ก่อนถึง handler
              และตอบเป็น HTML จาก JSX ตอนรันไม่ต้องพึ่งไลบรารีภายนอกเลย ตัวเลขความเร็วด้านล่างวัดสดจากเซิร์ฟเวอร์นี้
            </p>
            <div class="hero-cta">
              <a href="/examples" class="btn btn-primary btn-lg">
                ดูตัวอย่าง
              </a>
              <a href="/benchmark" class="btn btn-outline btn-lg">
                ทดสอบความเร็ว
              </a>
            </div>
            <dl class="facts">
              <div>
                <dt>runtime dependencies</dt>
                <dd>0</dd>
              </div>
              <div>
                <dt>routes</dt>
                <dd safe>{String(new Set(registry.map((r) => r.method + r.path)).size)}</dd>
              </div>
              <div>
                <dt>bun</dt>
                <dd safe>{Bun.version}</dd>
              </div>
            </dl>
          </div>
          <div class="hero-visual">
            <CodeBlock label="src/api/hello.ts" code={heroCode} />
          </div>
        </div>
      </section>

      <section class="container section">
        <div class="section-head">
          <h2 class="section-title">วัดสดจากเซิร์ฟเวอร์นี้</h2>
          <p class="section-sub">
            ยิง request เข้า Kitsune ตรงๆ ใน process (ไม่ผ่าน network) เพื่อดูว่าตัว framework รับได้กี่ครั้งต่อวินาที
          </p>
        </div>
        <div id="live-stats" hx-get="/benchmark/live" hx-trigger="load" hx-swap="outerHTML">
          <div class="stat-row">
            {[1, 2, 3, 4].map(() => (
              <div class="stat skeleton">
                <span class="stat-value">000,000</span>
                <span class="stat-label">กำลังวัด…</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section class="container section">
        <div class="section-head">
          <h2 class="section-title">สิ่งที่ทำให้เร็ว</h2>
          <p class="section-sub">ตั้งแต่ runtime จนถึงสิ่งที่ส่งไปให้ browser</p>
        </div>
        <div class="feature-grid">
          {reasons.map((r) => (
            <div class="feature">
              <h3 safe>{r.title}</h3>
              <p class="muted" safe>{r.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section class="container section">
        <div class="section-head">
          <h2 class="section-title">เริ่มใน 3 ขั้น</h2>
          <p class="section-sub">ไม่มีไฟล์ตั้งค่า router สร้างไฟล์แล้ว route ก็เกิดเอง</p>
        </div>
        <ol class="steps">
          {steps.map((s, i) => (
            <li class="step">
              <span class="step-num">{i + 1}</span>
              <CodeBlock label={s.label} code={s.code} />
            </li>
          ))}
        </ol>
      </section>

      <section class="container section">
        <div class="section-head">
          <h2 class="section-title">ตัวอย่าง</h2>
          <p class="section-sub">ทุกหน้าใช้งานได้จริง และแสดงโค้ดของตัวเองไว้ท้ายหน้า</p>
        </div>
        <ExampleGrid />
      </section>

      <section class="container section">
        <div class="cta-band">
          <h2>อยากรู้ว่าเร็วแค่ไหนบนเครื่องคุณ?</h2>
          <p>ยิงโหลดจริงจาก browser แล้วดู req/s, p50, p95, p99 ได้ทันที</p>
          <a href="/benchmark" class="btn btn-primary btn-lg">
            เริ่มทดสอบ
          </a>
        </div>
      </section>
    </>
  )
}
