import { Html } from '@core/jsx'
import type { Project } from '../../lib/studio'

type Cat = 'tool' | 'app' | 'web'
const catOf = (p: Project): Cat => (p.kind === 'tool' ? 'tool' : p.mode === 'external' ? 'web' : 'app')
const CATS: { key: Cat; label: string; tag: string }[] = [
  { key: 'tool', label: 'เครื่องมือฟรี', tag: 'Tool' },
  { key: 'app', label: 'แอปในสตูดิโอ', tag: 'App' },
  { key: 'web', label: 'เว็บไซต์ที่เราสร้าง', tag: 'Website' },
]

/** รหัสไฟล์ + ภาพปกของแต่ละผลงาน */
const FILES: Record<string, { code: string; cover: string }> = {
  'file-drop': { code: 'FILE', cover: '/images/file-drop-cover.svg' },
  'ai-rank': { code: 'RANK', cover: '/images/ai-rank-cover.svg' },
  tchat: { code: 'CHAT', cover: '/images/project-cover.svg' },
  'horari-hosting': { code: 'HOST', cover: '/images/hosting-cover.svg' },
  'lamphun-info': { code: 'NEWS', cover: '/images/news-cover.svg' },
  teedindee: { code: 'LAND', cover: '/images/land-cover.svg' },
}

const pad = (n: number) => String(n).padStart(2, '0')

/** คลังผลงาน (บริบทสว่าง) — ตัวกรองตามหมวด ทำงานด้วย public/js/field.js */
export default function HomeWorks({ projects }: { projects: Project[] }) {
  const count = (c: Cat) => projects.filter((p) => catOf(p) === c).length
  return (
    <section id="works" class="ef-section ctx-light" aria-labelledby="works-title">
      <span class="ef-diag-top" aria-hidden="true"></span>
      <span class="ef-bg-word" aria-hidden="true">ARCHIVE</span>
      <div class="ef-wrap">
        <div class="ef-section-head reveal">
          <div>
            <p class="ef-kicker"><span class="no">02</span><span safe>{`Archive · ${pad(projects.length)} ผลงาน`}</span></p>
            <h2 id="works-title" data-scramble>ผลงานจากสตูดิโอ</h2>
            <p class="lede">ทุกชิ้นเปิดใช้งานได้จริงวันนี้ — บางชิ้นเป็นเครื่องมือฟรีที่ใครก็ใช้ได้ บางชิ้นเป็นเว็บที่เราสร้างและดูแลให้ชุมชน</p>
          </div>
          <a class="ef-link" href="#contact">อยากได้ระบบแบบนี้บ้าง&nbsp;<span aria-hidden="true">→</span></a>
        </div>

        <div class="ef-filters reveal" role="group" aria-label="กรองผลงานตามหมวด">
          <button class="ef-chip" type="button" aria-pressed="true" data-filter="all">ทั้งหมด <span class="n" safe>{pad(projects.length)}</span></button>
          {CATS.map((c) => (
            <button class="ef-chip" type="button" aria-pressed="false" data-filter={c.key}>
              <span safe>{c.label}</span> <span class="n" safe>{pad(count(c.key))}</span>
            </button>
          ))}
        </div>
        <p class="sr-only" aria-live="polite" id="ef-filter-status"></p>

        <ul class="ef-cards" id="ef-cards">
          {projects.map((p, i) => {
            const cat = catOf(p)
            const meta = CATS.find((c) => c.key === cat)!
            const file = FILES[p.slug] ?? { code: 'PROJ', cover: '/images/project-cover.svg' }
            const external = p.mode === 'external'
            const feature = i === 0
            return (
              <li class={`ef-card reveal${feature ? ' feature rare' : ''}`} data-type={cat}>
                <span class="rail" aria-hidden="true"></span>
                <div class="ef-card-media" aria-hidden="true">
                  {feature ? <canvas class="ef-mini"></canvas> : <img src={file.cover} alt="" loading="lazy" />}
                  <span class="big" safe>{file.code}</span>
                  <span class="br tl"></span><span class="br bb"></span>
                  <span class="code" safe>{`FILE · 0x${(0x1a0 + projects.length - i).toString(16).toUpperCase()}${feature ? ' · แนะนำ' : ''}`}</span>
                </div>
                <div class="ef-tags">
                  {feature && <span class="ef-tag o">แนะนำ</span>}
                  {p.slug === 'file-drop' && <span class="ef-tag y">ฟรี</span>}
                  <span class="ef-tag" safe>{meta.tag}</span>
                </div>
                <h3>
                  <a href={Html.escapeHtml(p.target)} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined} safe>
                    {p.title}
                  </a>
                </h3>
                <p class="sum" safe>{p.summary}</p>
                <p class="ef-card-meta">
                  <span safe>{meta.label}</span>
                  <span>{external ? 'เปิดเว็บไซต์ ↗' : 'เริ่มใช้งาน →'}</span>
                </p>
              </li>
            )
          })}
          <li class="ef-card cta reveal" data-type="cta">
            <span class="rail" aria-hidden="true"></span>
            <p class="ef-kicker">FILE · 0x1A7 · ว่าง</p>
            <h3><a href="#contact">ผลงานชิ้นต่อไปอาจเป็นของคุณ</a></h3>
            <p class="sum">มีงานที่ทำซ้ำทุกวัน หรือระบบที่อยากได้แต่ยังหาไม่เจอ เล่าให้เราฟัง แล้วมาดูกันว่าสร้างได้แค่ไหน</p>
            <p class="ef-card-meta" style="--border:#3a3c42"><span>รับงานใหม่</span><span>ส่งโจทย์ →</span></p>
          </li>
        </ul>

        <div class="ef-empty" id="ef-empty" hidden>
          <p><strong>ยังไม่มีผลงานในหมวดนี้</strong></p>
          <button class="ef-btn ef-btn-secondary" type="button" id="ef-show-all">ดูผลงานทั้งหมด</button>
        </div>
      </div>
    </section>
  )
}
