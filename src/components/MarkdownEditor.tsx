import { Html } from '@kitajs/html'
import { markdown } from '../lib/markdown'

/** ช่องเขียนเนื้อหา Markdown + ตัวอย่างสด (htmx ส่งไป /admin/preview ทุกครั้งที่หยุดพิมพ์) */
export default function MarkdownEditor({ name = 'body', value = '', rows = 18 }: { name?: string; value?: string; rows?: number }) {
  const safePreview = markdown(value)
  return (
    <div class="md-editor span-all">
      <div class="md-pane">
        <div class="md-bar small muted">
          Markdown: <code>## หัวข้อ</code> <code>**หนา**</code> <code>*เอียง*</code> <code>- รายการ</code> <code>[ลิงก์](https://…)</code>{' '}
          <code>![รูป](/uploads/ไฟล์)</code> <code>&gt; อ้างอิง</code> · <a href="/admin/media" target="_blank" hx-boost="false">เปิดคลังสื่อ ↗</a>
        </div>
        <textarea
          name={name}
          rows={String(rows)}
          maxlength="50000"
          hx-post="/admin/preview"
          hx-params={name}
          hx-vals={name === 'body' ? undefined : `js:{body: event.target.value}`}
          hx-trigger="input changed delay:400ms"
          hx-target="next .md-preview"
          hx-swap="innerHTML"
        >
          {Html.escapeHtml(value)}
        </textarea>
      </div>
      <div class="md-preview prose" aria-label="ตัวอย่าง">
        {safePreview}
      </div>
    </div>
  )
}
