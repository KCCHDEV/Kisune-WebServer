import { contactEmail } from '../lib/studio'

export default function StudioFooter() {
  return (
    <footer class="ef-footer">
      <div class="ef-wrap ef-footer-inner">
        <span class="ef-status">ทุกระบบออนไลน์</span>
        <p>© 2026 Yurachi Studio · KCCHDEV / Horari Systems — สร้างด้วย Kitsune บน Bun</p>
        <ul class="ef-footer-links">
          <li><a class="ef-link" href="/#top">กลับขึ้นบน</a></li>
          <li><a class="ef-link" href="/files">ฝากไฟล์</a></li>
          <li><a class="ef-link" href="/tchat">TChat</a></li>
          <li><a class="ef-link" href={`mailto:${contactEmail}`}>{contactEmail}</a></li>
        </ul>
      </div>
    </footer>
  )
}
