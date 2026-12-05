// /admin/media — คลังสื่อ: อัปโหลดรูปไว้ใช้ในบทความ/หน้าเพจ
import { defineRoute, t } from '@core/route'
import { AdminLayout, Card, Button } from '@components'
import type { User } from '../../../lib/db'
import { audit, media, type Media } from '../../../lib/cms'
import { asFiles, saveImages } from '../../../lib/uploads'
import { formatDate } from '../../../lib/thai'

function Tile({ m }: { m: Media }) {
  const md = `![${m.name.replace(/[[\]]/g, '')}](/uploads/${m.file})`
  return (
    <figure class="media-tile" id={`md-${m.id}`}>
      <a href={`/uploads/${m.file}`} target="_blank" hx-boost="false">
        <img src={`/uploads/${m.file}`} alt="" loading="lazy" />
      </a>
      <figcaption class="small">
        <span class="ellipsis" safe>{m.name || m.file}</span>
        <span class="muted" safe>{`${Math.round(m.size / 1024)} KB · ${formatDate(m.created_at)}`}</span>
        <span class="media-actions">
          <button class="btn btn-sm btn-outline" type="button" data-md={md} onclick="navigator.clipboard.writeText(this.dataset.md);this.textContent='คัดลอกแล้ว ✓'">
            คัดลอก Markdown
          </button>
          <button class="btn btn-sm btn-ghost" hx-delete={`/admin/media/${m.id}`} hx-confirm="ลบรูปนี้?" hx-target={`#md-${m.id}`} hx-swap="outerHTML" type="button">
            ลบ
          </button>
        </span>
      </figcaption>
    </figure>
  )
}

export const GET = ({ user }: { user: User }) => {
  const list = media.all()
  return (
    <AdminLayout title="คลังสื่อ" path="/admin/media" user={user}>
      <Card title="อัปโหลดรูป">
        <form class="form" hx-post="/admin/media" hx-encoding="multipart/form-data" hx-target="#media-grid" hx-swap="afterbegin" hx-disabled-elt="find button" hx-on--after-request="if(event.detail.successful) this.reset()">
          <input type="file" name="files" accept="image/jpeg,image/png,image/webp" multiple required />
          <Button type="submit">อัปโหลด</Button>
          <span class="htmx-indicator muted">กำลังอัปโหลด…</span>
        </form>
        <p class="muted small">JPG / PNG / WebP ไม่เกิน 5 MB ต่อรูป · กด "คัดลอก Markdown" แล้ววางในเนื้อหาบทความ</p>
      </Card>
      <div class="media-grid" id="media-grid">
        {list.map((m) => (
          <Tile m={m} />
        ))}
      </div>
      {list.length ? '' : <p class="muted center">ยังไม่มีรูปในคลังสื่อ</p>}
    </AdminLayout>
  )
}

export const POST = defineRoute({
  body: t.Object({ files: t.Files({ maxSize: '5m', error: 'ไฟล์ต้องเป็นรูปไม่เกิน 5 MB' }) }),
  handler: async ({ body, user }) => {
    const u = user as User
    const files = asFiles(body.files).slice(0, 20)
    const out: JSX.Element[] = []
    for (const f of files) {
      const [file] = await saveImages([f], 1)
      if (!file) continue
      media.add(file, f.name, f.size, u.id)
      out.push(<Tile m={media.all().find((m) => m.file === file)!} />)
    }
    if (out.length) audit.log(u.id, 'อัปโหลดสื่อ', 'media', `${out.length} ไฟล์`)
    return out.length ? out.join('') : '<p class="alert alert-error">ไม่มีไฟล์รูปที่ใช้ได้</p>'
  },
})
