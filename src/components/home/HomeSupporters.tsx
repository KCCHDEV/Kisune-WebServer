import type { Supporter } from '../../lib/studio'
import { DONATE_URL } from '../../lib/studio'

const money = new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', maximumFractionDigits: 0 })
const date = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })

/** แถบไฟล์ผู้สนับสนุน (บริบทมืด) — เฉพาะรายการที่ยืนยันแล้ว */
export default function HomeSupporters({ supporters }: { supporters: Supporter[] }) {
  return (
    <section id="supporters" class="ef-section ctx-dark" aria-labelledby="supporters-title">
      <span class="ef-bg-word" aria-hidden="true">THANKS</span>
      <div class="ef-wrap">
        <div class="ef-section-head reveal">
          <div>
            <p class="ef-kicker"><span class="no">06</span><span>Supporter files</span></p>
            <h2 id="supporters-title" data-scramble>คนที่ช่วยให้ไฟยังติด</h2>
            <p class="lede">เครื่องมือฟรีทุกชิ้นของสตูดิโอเปิดอยู่ได้เพราะคนกลุ่มนี้ — ขอบคุณที่ช่วยจ่ายค่าเซิร์ฟเวอร์ให้ทุกคน</p>
          </div>
          <a class="ef-link" href={DONATE_URL} target="_blank" rel="noopener noreferrer" style="--fg:#fff">ร่วมสนับสนุน&nbsp;<span aria-hidden="true">↗</span></a>
        </div>
        {supporters.length ? (
          <ul class="ef-ops ef-ops-narrow reveal" aria-label="รายชื่อผู้สนับสนุน (เลื่อนแนวนอนได้)">
            {supporters.map((s, i) => {
              const initial = Array.from(s.name.replace(/^คุณ/, ''))[0] ?? '?'
              return (
                <li class={`ef-op${i === 0 ? ' six' : ''}`}>
                  <span class="bar" aria-hidden="true"></span>
                  {s.avatar ? (
                    <img class="avatar" src={s.avatar} alt="" width="96" height="96" loading="lazy" />
                  ) : (
                    <span class="avatar initial" aria-hidden="true" safe>{initial}</span>
                  )}
                  <span class="id" safe>{`SUP-${String(supporters.length - i).padStart(3, '0')} · ${date.format(new Date(s.date))}`}</span>
                  <span class="amount" safe>{money.format(s.amount)}</span>
                  <h3 safe>{s.name}</h3>
                  {s.message && <p class="msg" safe>{s.message}</p>}
                </li>
              )
            })}
            <li class="ef-op join">
              <span class="plus" aria-hidden="true">+</span>
              <span class="id">SUP-NEXT</span>
              <h3><a href={DONATE_URL} target="_blank" rel="noopener noreferrer">ช่องนี้ว่างรอคุณ</a></h3>
              <p>ทุกบาทช่วยจ่ายค่าเซิร์ฟเวอร์ของเครื่องมือฟรี ↗</p>
            </li>
          </ul>
        ) : (
          <div class="ef-empty reveal" style="--border-strong:#55575c">
            <p><strong>ยังไม่มีรายชื่อในตอนนี้</strong></p>
            <p class="text-sm text-dim">เป็นคนแรกที่ช่วยให้เครื่องมือฟรีของสตูดิโอเปิดต่อได้</p>
            <a class="ef-btn ef-btn-primary" href={DONATE_URL} target="_blank" rel="noopener noreferrer">สนับสนุนผ่าน Facebook ↗</a>
          </div>
        )}
      </div>
    </section>
  )
}
