import type { SafeHtml } from '@core/jsx'
import type { Note } from '../../lib/notes'
import { jsonForScript } from '../../lib/studio'

/**
 * กระดานปัญหา (บริบทสว่าง) — ฟอร์ม/รายการ/คอมเมนต์สร้างโดย public/js/problem-feed.js
 * โน้ตชุดแรกฝังมากับ HTML (แสดงทันที) แล้วฝั่ง client รีเฟรชเบื้องหลัง
 */
export default function HomeBoard({ notes }: { notes: Note[] }) {
  // jsonForScript แปลง "<" เป็น < แล้ว จึงปลอดภัยที่จะวางใน <script type="application/json">
  const initial = jsonForScript(notes) as SafeHtml
  return (
    <section id="board" class="ef-section ctx-light" aria-labelledby="board-title">
      <span class="ef-diag-top" aria-hidden="true"></span>
      <span class="ef-bg-word" aria-hidden="true">BOARD</span>
      <div class="ef-wrap">
        <div class="ef-section-head reveal">
          <div>
            <p class="ef-kicker"><span class="no">05</span><span safe>{`Problem board · ${notes.length} เรื่อง`}</span></p>
            <h2 id="board-title" data-scramble>กระดานปัญหา</h2>
            <p class="lede">
              เจออะไรที่ทำให้วันของคุณยากขึ้น — เรื่องเรียน งาน ค่าใช้จ่าย การเดินทาง หรือเรื่องในบ้าน เขียนไว้ตรงนี้
              ทุกคนช่วยกันเสนอไอเดียได้ และบางเรื่องอาจกลายเป็นเครื่องมือชิ้นต่อไปของสตูดิโอ ไม่ต้องสมัครสมาชิก
            </p>
          </div>
        </div>
        <div id="problem-feed"></div>
        <script type="application/json" id="initial-notes">{initial}</script>
      </div>
    </section>
  )
}
