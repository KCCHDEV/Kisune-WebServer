import type { SafeHtml } from '@core/jsx'

type Service = { id: string; title: string; text: string; href: string; six?: boolean; sil: SafeHtml }

/** ภาพเส้นจาง ๆ ในการ์ด (SVG path ล้วน — ข้อความคงที่ ไม่มีข้อมูลผู้ใช้) */
const services: Service[] = [
  {
    id: 'SVC-01 · หลัก', title: 'เว็บระบบ', six: true, href: '#contact',
    text: 'ระบบหลังบ้าน ฟอร์ม แดชบอร์ด และระบบสมาชิก ที่ทีมของคุณใช้ได้ทุกวัน',
    sil: '<rect x="16" y="30" width="88" height="62"/><path d="M16 46h88M30 62h30M30 74h50"/><path d="M60 92v40M38 132h44" stroke="#ff5a1f"/>',
  },
  {
    id: 'SVC-02 · หลัก', title: 'AI Agent', six: true, href: '#contact',
    text: 'ผู้ช่วย AI ตอบคำถามลูกค้า สรุปเอกสาร และทำงานซ้ำ ๆ แทนคุณ',
    sil: '<circle cx="60" cy="58" r="30"/><circle cx="48" cy="54" r="4"/><circle cx="72" cy="54" r="4"/><path d="M60 28V14M46 96l-12 34M74 96l12 34"/><path d="M48 70h24" stroke="#ff5a1f"/>',
  },
  {
    id: 'SVC-03', title: 'Hosting', href: '/horari-hosting',
    text: 'เช่าเซิร์ฟเวอร์แบบเปิดเมื่อใช้ จ่ายตามเวลาจริง พร้อมตัวคำนวณค่าใช้จ่าย',
    sil: '<rect x="24" y="20" width="72" height="28"/><rect x="24" y="56" width="72" height="28"/><rect x="24" y="92" width="72" height="28"/><path d="M36 34h8M36 70h8M36 106h8" stroke="#ffe500"/>',
  },
  {
    id: 'SVC-04', title: 'เว็บข้อมูลท้องถิ่น', href: '#works',
    text: 'เว็บข่าว ประกาศ และตลาดชุมชน แบบ Lamphun Info และที่ดินดี',
    sil: '<path d="M60 16c-20 0-34 15-34 34 0 26 34 62 34 62s34-36 34-62c0-19-14-34-34-34Z"/><circle cx="60" cy="50" r="12" stroke="#ffe500"/>',
  },
  {
    id: 'SVC-05', title: 'ดูแลระบบ', href: '#contact',
    text: 'อัปเดต สำรองข้อมูล เฝ้าระบบ และแก้บั๊ก ให้เว็บเดิมของคุณไม่สะดุด',
    sil: '<circle cx="60" cy="64" r="34"/><circle cx="60" cy="64" r="12"/><path d="M60 20v14M60 94v14M16 64h14M90 64h14" stroke="#ffe500"/>',
  },
]

/** แถบ "ไฟล์บริการ" เลื่อนแนวนอน (บริบทมืด) */
export default function HomeServices() {
  return (
    <section id="services" class="ef-section ctx-dark" aria-labelledby="services-title" style="padding-top:0">
      <div class="ef-wrap">
        <div class="ef-section-head reveal">
          <div>
            <p class="ef-kicker"><span class="no">04</span><span>Service files</span></p>
            <h2 id="services-title" data-scramble>สิ่งที่เรารับทำ</h2>
          </div>
          <a class="ef-link" href="#contact" style="--fg:#fff">คุยเรื่องงาน&nbsp;<span aria-hidden="true">→</span></a>
        </div>
        <ul class="ef-ops reveal" aria-label="บริการของ Yurachi Studio (เลื่อนแนวนอนได้)">
          {services.map((s) => (
            <li class={`ef-op${s.six ? ' six' : ''}`}>
              <span class="bar" aria-hidden="true"></span>
              <span class="sil" aria-hidden="true">
                <svg width="120" height="150" viewBox="0 0 120 150" fill="none" stroke="#4a4c52" stroke-width="2">{s.sil}</svg>
              </span>
              <span class="id" safe>{s.id}</span>
              <h3><a href={s.href} safe>{s.title}</a></h3>
              <p safe>{s.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
