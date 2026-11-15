import type { Note } from '../../lib/notes'

const base = [
  'ฝากไฟล์ฟรี สูงสุด 512 MB ต่อไฟล์',
  'AI Rank — ให้ดาวโมเดล AI ที่คุณใช้จริง',
  'Yurachi Hosting — เปิดเครื่องเมื่อใช้ จ่ายตามเวลา',
  'TChat — สร้างห้องแชตแล้วแชร์ลิงก์ได้ทันที',
  'Lamphun Info — ข่าวและประกาศเมืองลำพูน',
  'รับงานเว็บระบบและ AI agent',
]

/** แถบข่าววิ่งสีเหลือง: โจทย์ล่าสุดบนกระดาน + อัปเดตจากสตูดิโอ */
export default function HomeTicker({ notes }: { notes: Note[] }) {
  const latest = notes.slice(0, 3).map((n) => `กระดาน: ${n.problem.slice(0, 56)}${n.problem.length > 56 ? '…' : ''}`)
  const items = [...latest, ...base]
  const list = () => (
    <ul>
      {items.map((t, i) => (
        <li class={i < latest.length ? 'hot' : undefined} safe>{t}</li>
      ))}
    </ul>
  )
  return (
    <div class="ef-ticker" id="ef-ticker">
      <span class="ef-ticker-label" aria-hidden="true">LIVE</span>
      <div class="ef-ticker-track" aria-hidden="true">
        {list()}
        {list()}
      </div>
      <p class="sr-only" safe>{`ล่าสุด: ${items.join(' · ')}`}</p>
      <button class="ef-ticker-toggle" type="button" aria-pressed="false" id="ef-ticker-toggle">
        Pause<span class="sr-only"> แถบข่าว</span>
      </button>
    </div>
  )
}
