// ฟอร์มหน้าเพจ (ใช้ทั้งสร้างใหม่และแก้ไข) — ไฟล์ขึ้นต้นด้วย _ จึงไม่เป็น route
import { Button, MarkdownEditor } from '@components'
import type { Page } from '../../../lib/cms'

export function PageForm({ page }: { page?: Page }) {
  return (
    <form class="form lform" hx-post={page ? `/admin/pages/${page.id}` : '/admin/pages/new'} hx-target="#form-result">
      <label class="span-all">
        <span>ชื่อหน้า *</span>
        <input name="title" required maxlength="200" value={page?.title ?? ''} />
      </label>
      <label>
        <span>slug (URL: /p/…) — เว้นว่างเพื่อสร้างจากชื่อ</span>
        <input name="slug" maxlength="80" value={page?.slug ?? ''} placeholder="about" />
      </label>
      <label>
        <span>ลำดับในเมนูท้ายเว็บ</span>
        <input name="sort" type="number" value={String(page?.sort ?? 0)} />
      </label>
      <div class="checks span-all">
        <label class="check">
          <input type="checkbox" name="published" checked={page ? !!page.published : true} /> เผยแพร่
        </label>
        <label class="check">
          <input type="checkbox" name="in_footer" checked={page ? !!page.in_footer : true} /> แสดงลิงก์ที่ท้ายเว็บ
        </label>
      </div>
      <MarkdownEditor value={page?.body ?? ''} />
      <div class="span-all form-actions">
        <Button type="submit">{page ? 'บันทึก' : 'สร้างหน้า'}</Button>
        {page ? (
          <a class="btn btn-outline" href={`/p/${encodeURIComponent(page.slug)}`} target="_blank" hx-boost="false">
            ดูหน้าเว็บ ↗
          </a>
        ) : (
          ''
        )}
        <div id="form-result" class="result-area"></div>
      </div>
    </form>
  )
}
