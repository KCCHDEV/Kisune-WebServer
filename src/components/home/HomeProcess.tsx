const steps = [
  {
    no: '01', fill: '#ffe500', title: 'เล่าโจทย์',
    text: 'ส่งปัญหาหรือไอเดียมาทางอีเมล หรือโพสต์ไว้บนกระดานปัญหา เราอ่านทุกเรื่อง แล้วถามกลับเท่าที่จำเป็นต้องรู้',
    stat: 'Intake', v: 0.35, end: 'อ่านทุกเรื่อง',
  },
  {
    no: '02', fill: '#ffe500', title: 'สร้างและลองใช้',
    text: 'ทำเป็นของที่ใช้ได้จริงตั้งแต่รอบแรก ให้คุณลองกับงานจริง แล้วปรับเป็นรอบสั้น ๆ จนลื่นมือ',
    stat: 'Build', v: 0.65, end: 'รอบสั้น',
  },
  {
    no: '03', fill: '#ff5a1f', title: 'ส่งมอบและดูแลต่อ',
    text: 'ขึ้นระบบบนเซิร์ฟเวอร์ของเราหรือของคุณ แล้วดูแลต่อ — อัปเดต สำรองข้อมูล และแก้ไขเมื่อมีปัญหา',
    stat: 'Uptime', v: 0.92, end: 'ดูแลต่อ',
  },
]

/** ขั้นตอนทำงาน 3 โหนด เชื่อมด้วยสายพานลำเลียง (บริบทมืด) */
export default function HomeProcess() {
  return (
    <section id="process" class="ef-section ctx-dark" aria-labelledby="process-title">
      <span class="ef-bg-word" aria-hidden="true">PROTOCOL</span>
      <div class="ef-wrap">
        <div class="ef-section-head reveal">
          <div>
            <p class="ef-kicker"><span class="no">03</span><span>Work protocol</span></p>
            <h2 id="process-title" data-scramble>ทำงานกับเรา 3 ขั้น</h2>
            <p class="lede">ไม่มีขั้นตอนเยอะเกินจำเป็น — คุณเล่าปัญหา เราสร้างของที่ลองได้ แล้วดูแลให้ใช้ได้ทุกวัน</p>
          </div>
        </div>
        <div class="ef-aic">
          <div class="ef-conveyor" aria-hidden="true">
            <svg viewBox="0 0 1000 40" preserveAspectRatio="none" id="ef-belt-svg">
              <path d="M56 20H1000" stroke="#24262b" stroke-width="10" />
              <path class="ef-belt" d="M56 20H1000" stroke="#55575c" stroke-width="2" />
              <rect width="10" height="10" y="15" fill="#ffe500"><animateMotion dur="5s" repeatCount="indefinite" path="M56 0H990" /></rect>
              <rect width="10" height="10" y="15" fill="#ffe500"><animateMotion dur="5s" begin="1.66s" repeatCount="indefinite" path="M56 0H990" /></rect>
              <rect width="10" height="10" y="15" fill="#ff5a1f"><animateMotion dur="5s" begin="3.33s" repeatCount="indefinite" path="M56 0H990" /></rect>
            </svg>
          </div>
          <ol class="ef-steps">
            {steps.map((s) => (
              <li class="reveal">
                <div class="ef-node" aria-hidden="true">
                  <svg viewBox="0 0 112 112">
                    <g class="rot"><circle cx="56" cy="56" r="52" stroke="#55575c" stroke-dasharray="4 6" fill="none" /></g>
                    <path d="M56 14 98 56 56 98 14 56Z" fill={s.fill} />
                  </svg>
                  <b safe>{s.no}</b>
                </div>
                <h3 safe>{s.title}</h3>
                <p safe>{s.text}</p>
                <div class="ef-stat" aria-hidden="true">
                  <span safe>{s.stat}</span>
                  <span class="ef-meter" style={`--v:${s.v}`}><i></i></span>
                  <span safe>{s.end}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
