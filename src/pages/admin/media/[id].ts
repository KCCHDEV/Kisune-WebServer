// DELETE /admin/media/:id — ลบรูปจากคลังสื่อ (ไม่ให้ลบถ้ายังมีบทความ/หน้าเพจใช้อยู่)
import { defineRoute, t } from '@core/route'
import type { User } from '../../../lib/db'
import { audit, media } from '../../../lib/cms'
import { deleteImages } from '../../../lib/uploads'

export const DELETE = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  handler: async ({ params, user, set }) => {
    const m = media.find(params.id)
    if (!m) {
      set.status = 404
      return 'ไม่พบไฟล์'
    }
    const used = media.usedBy(m.file)
    if (used.length) {
      set.status = 409 // AdminLayout แสดงข้อความนี้ให้ผู้ใช้เห็น
      return `ลบไม่ได้: ยังใช้อยู่ใน ${used.join(', ')}`
    }
    media.remove(m.id)
    await deleteImages([m.file])
    audit.log((user as User).id, 'ลบสื่อ', `media:${m.id}`, m.name)
    return ''
  },
})
