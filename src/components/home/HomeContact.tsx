import { DONATE_URL, contactEmail } from '../../lib/studio'

/**
 * ส่งโจทย์ (บริบทเหลือง) — ไม่มี backend: field.js ตรวจข้อความแล้วเปิดแอปอีเมลพร้อมร่างให้
 * data-mailto คือปลายทางของร่างอีเมล
 */
export default function HomeContact() {
  return (
    <section id="contact" class="ctx-yellow" aria-labelledby="contact-title">
      <div class="ef-wrap ef-signup">
        <span class="ef-stripe t" aria-hidden="true"></span>
        <div class="reveal">
          <p class="ef-kicker" style="color:#191919"><span class="no">07</span><span>Transmission</span></p>
          <h2 id="contact-title">ส่งโจทย์ให้เรา</h2>
          <p class="lede">
            เล่าสั้น ๆ ว่าอยากได้อะไร หรือเจอปัญหาอะไรอยู่ กดส่งแล้วแอปอีเมลของคุณจะเปิดพร้อมร่างข้อความถึงสตูดิโอ — แก้ก่อนส่งได้
          </p>
          <div class="ef-direct">
            <a class="ef-link" href={`mailto:${contactEmail}`}>{contactEmail}</a>
            <a class="ef-link" href={DONATE_URL} target="_blank" rel="noopener noreferrer">Facebook ↗</a>
          </div>
        </div>
        <form id="ef-brief" class="reveal" novalidate data-mailto={contactEmail}>
          <div class="ef-field">
            <label for="ef-brief-text">โจทย์ของคุณ</label>
            <textarea class="ef-box" id="ef-brief-text" name="brief" maxlength="1500" required aria-describedby="ef-brief-help ef-brief-error" placeholder="เช่น อยากได้ระบบจองคิวร้านตัดผม ให้ลูกค้าเลือกเวลาเองได้ และแจ้งเตือนทาง LINE"></textarea>
            <div class="ef-field-row">
              <input class="ef-box" id="ef-brief-name" name="name" maxlength="60" autocomplete="name" placeholder="ชื่อของคุณ (ไม่บังคับ)" aria-label="ชื่อของคุณ (ไม่บังคับ)" />
              <button class="ef-btn ef-btn-primary" type="submit">ร่างอีเมล <span class="arrow" aria-hidden="true">→</span><span class="corner" aria-hidden="true"></span></button>
            </div>
            <p class="ef-helper" id="ef-brief-help">ข้อความจะไม่ถูกเก็บบนเว็บนี้ — ส่งตรงจากอีเมลของคุณ</p>
            <p class="ef-msg" id="ef-brief-error" hidden>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1 15 14H1Z" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M8 6v4M8 11.4v1.4" stroke="currentColor" stroke-width="1.8" /></svg>
              <span>เขียนโจทย์อย่างน้อยหนึ่งประโยคก่อนนะ</span>
            </p>
            <p class="ef-msg" id="ef-brief-status" role="status" aria-live="polite"></p>
          </div>
        </form>
        <span class="ef-stripe b" aria-hidden="true"></span>
      </div>
    </section>
  )
}
