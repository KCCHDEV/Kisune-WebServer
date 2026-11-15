/** Hero: terrain WebGL (public/js/field.js) + พาดหัว + ตัวเลขจริงของสตูดิโอ + วง HUD */
export default function HomeHero({ works, supporters, open }: { works: number; supporters: number; open: number }) {
  return (
    <div class="ef-hero" id="top">
      <div class="ef-hero-fallback" aria-hidden="true"></div>
      <canvas id="ef-terrain" aria-hidden="true"></canvas>
      <div class="ef-hero-shade" aria-hidden="true"></div>

      <div class="ef-wrap ef-hero-inner">
        <div>
          <p class="ef-eyebrow">
            <span class="box" aria-hidden="true"></span>
            <span class="ef-typed" data-text="ยินดีต้อนรับ — Yurachi Studio online">ยินดีต้อนรับ — Yurachi Studio online</span>
            <span class="sep" aria-hidden="true"></span>
          </p>
          <h1>
            <span class="line"><span>สตูดิโอเล็ก ๆ</span></span>
            <span class="line"><span>ที่สร้าง <span class="ef-hl ef-glitch" data-text="ของใช้จริง">ของใช้จริง</span></span></span>
            <span class="line"><span>บนอินเทอร์เน็ต.</span></span>
          </h1>
          <p class="ef-hero-lead ef-fade-up d1">
            Yurachi Studio ออกแบบและพัฒนาเว็บระบบ, AI agent และเซิร์ฟเวอร์ — ตั้งแต่เครื่องมือฟรีที่ใครก็เปิดใช้ได้ทันที
            ไปจนถึงเว็บที่คนในท้องถิ่นเข้ามาอ่านทุกวัน
          </p>
          <div class="ef-hero-actions ef-fade-up d2">
            <a class="ef-btn ef-btn-primary" href="#works">ดูผลงานทั้งหมด <span class="arrow" aria-hidden="true">→</span><span class="corner" aria-hidden="true"></span></a>
            <a class="ef-btn ef-btn-secondary" href="#contact">ส่งโจทย์ให้เรา</a>
          </div>
          <dl class="ef-hero-meta ef-fade-up d3">
            <div><dt>ผลงานที่เปิดใช้</dt><dd><span data-count={String(works)}>{works}</span><small>LIVE</small></dd></div>
            <div><dt>ผู้สนับสนุน</dt><dd><span data-count={String(supporters)}>{supporters}</span></dd></div>
            <div><dt>ผู้เข้าชม</dt><dd><span id="ef-visitors">—</span></dd></div>
          </dl>
        </div>

        <div class="ef-hud ef-fade-up d4" aria-hidden="true">
          <div class="ef-hud-ring">
            <svg viewBox="0 0 400 400" fill="none">
              <circle class="pulse" cx="200" cy="200" r="64" stroke="#ffe500" stroke-width="1" />
              <g class="rg r3">
                <circle cx="200" cy="200" r="194" stroke="#3a3c42" stroke-dasharray="2 6" />
                <text x="200" y="14" fill="#8a8c90" font-family="JetBrains Mono, monospace" font-size="9" text-anchor="middle" letter-spacing="3">YS · NODE 01</text>
              </g>
              <g class="rg r1">
                <circle class="draw" cx="200" cy="200" r="164" stroke="#8a8c90" />
                <path d="M200 36v16M200 348v16M36 200h16M348 200h16" stroke="#fff" stroke-width="2" />
                <path d="M200 36a164 164 0 0 1 116 48" stroke="#ffe500" stroke-width="4" />
                <path d="M84 316a164 164 0 0 1-30-38" stroke="#ff5a1f" stroke-width="4" />
              </g>
              <g class="rg r2">
                <circle cx="200" cy="200" r="122" stroke="#fff" stroke-dasharray="64 14 6 14" />
                <rect x="194" y="72" width="12" height="12" fill="#ffe500" transform="rotate(45 200 78)" />
              </g>
              <path class="draw" d="M200 118 282 200 200 282 118 200Z" stroke="#fff" stroke-width="2" />
              <path d="M112 200H58M288 200h54" stroke="#8a8c90" />
            </svg>
            <img class="ef-hud-logo" src="/images/yurachi-logo.png" alt="" width="96" height="96" />
          </div>
          <div class="ef-hud-card hc-1">Studio<b>Yurachi · KCCHDEV</b></div>
          <div class="ef-hud-card hc-2">Uptime<b><span id="ef-sig">99.2</span>%</b></div>
          <div class="ef-hud-card alert hc-3">โจทย์บนกระดาน<b>{open} เรื่อง</b></div>
        </div>
      </div>

      <div class="ef-coords" aria-hidden="true">
        <span>X <b id="ef-cx">0412.07</b></span>
        <span>Y <b id="ef-cy">1180.33</b></span>
        <span>LOCAL <b id="ef-clock">--:--</b></span>
      </div>
      <a class="ef-scroll-cue" href="#works" aria-label="เลื่อนไปดูผลงาน"><span aria-hidden="true">SCROLL</span><i aria-hidden="true"></i></a>
    </div>
  )
}
