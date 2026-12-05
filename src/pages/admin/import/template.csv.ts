// GET /admin/import/template.csv — ไฟล์ตัวอย่างหัวคอลัมน์สำหรับนำเข้าประกาศ (เปิดใน Excel ได้ ภาษาไทยไม่เพี้ยนเพราะมี BOM)
import { TEMPLATE_CSV } from '../../../lib/import'

export const GET = ({ set }: { set: { headers: Record<string, string | number> } }) => {
  set.headers['content-type'] = 'text/csv; charset=utf-8'
  set.headers['content-disposition'] = 'attachment; filename="listings-template.csv"'
  return TEMPLATE_CSV
}
