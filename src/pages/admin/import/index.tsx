// /admin/import — นำเข้าประกาศจาก CSV + รูป (สำหรับข้อมูลที่ได้รับอนุญาตจากเจ้าของที่ดิน)
import { defineRoute, t } from '@core/route'
import { AdminLayout, Button, Card } from '@components'
import type { User } from '../../../lib/db'
import { audit, settings } from '../../../lib/cms'
import { IMPORT_COLUMNS, MAX_ROWS, importListings } from '../../../lib/import'
import { asFiles } from '../../../lib/uploads'

export default function ImportPage({ user }: { user: User }) {
  return (
    <AdminLayout title="นำเข้าประกาศ" path="/admin/import" user={user}>
      <Card title="1. เตรียมไฟล์">
        <p>
          ดาวน์โหลด <a href="/admin/import/template.csv" hx-boost="false">ไฟล์ตัวอย่าง (CSV)</a> แล้วกรอกประกาศแถวละ 1 แปลง บันทึกเป็น CSV (UTF-8) <span>{`นำเข้าได้ครั้งละไม่เกิน ${MAX_ROWS} แถว`}</span>
        </p>
        <p class="small muted">
          คอลัมน์: <code safe>{IMPORT_COLUMNS.join(', ')}</code>
        </p>
        <ul class="small muted">
          <li>ต้องมี: <code>title, land_type, deed_type, price</code> และเนื้อที่อย่างน้อย 1 ช่อง (<code>rai</code>/<code>ngan</code>/<code>wah</code>) · <code>province</code> เว้นว่าง = ลำพูน</li>
          <li><code>land_type</code> / <code>deed_type</code> ต้องตรงกับตัวเลือกในฟอร์มลงประกาศ (เช่น “ที่ดินเปล่า”, “โฉนดที่ดิน”)</li>
          <li><code>images</code> = ชื่อไฟล์รูปคั่นด้วย <code>;</code> เช่น <code>land1-a.jpg;land1-b.jpg</code> ต้องเลือกไฟล์รูปเหล่านั้นในขั้นตอนที่ 2</li>
          <li><code>owner_email</code> = อีเมลผู้ขายที่สมัครสมาชิกแล้ว · เว้นว่าง = ลงในชื่อของคุณ</li>
        </ul>
        <p class="alert alert-warn">นำเข้าเฉพาะข้อมูลและรูปที่เจ้าของให้สิทธิ์ใช้งานแล้วเท่านั้น — ห้ามคัดลอกประกาศหรือรูปจากเว็บอื่น</p>
      </Card>
      <Card title="2. อัปโหลด">
        <form class="form form-stack" hx-post="/admin/import" hx-encoding="multipart/form-data" hx-target="#import-result" hx-disabled-elt="find button">
          <label>
            <span>ไฟล์ CSV *</span>
            <input type="file" name="csv" accept=".csv,text/csv" required />
          </label>
          <label>
            <span>รูปภาพที่อ้างถึงใน CSV (เลือกได้หลายไฟล์ · JPG / PNG / WebP ≤ 5 MB ต่อไฟล์)</span>
            <input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple />
          </label>
          <Button type="submit">นำเข้า</Button>
        </form>
        <div id="import-result" class="result-area"></div>
      </Card>
    </AdminLayout>
  )
}

export const POST = defineRoute({
  body: t.Object({
    csv: t.File({ maxSize: '1m', error: 'ไฟล์ CSV ต้องไม่เกิน 1 MB' }),
    images: t.Optional(t.Files({ maxSize: '5m', error: 'รูปแต่ละไฟล์ต้องไม่เกิน 5 MB' })),
  }),
  handler: async ({ body, user }) => {
    const u = user as User
    const files = asFiles(body.images).slice(0, 200)
    const res = await importListings(await body.csv.text(), files, u.id, settings.num('max_images'))
    audit.log(u.id, 'นำเข้าประกาศ', 'import', `สำเร็จ ${res.imported.length} · ผิดพลาด ${res.errors.length}`)
    return (
      <div>
        <div class={`alert ${res.errors.length ? 'alert-warn' : 'alert-ok'}`} safe>
          {`นำเข้าสำเร็จ ${res.imported.length} ประกาศ · ผิดพลาด ${res.errors.length} แถว · คำเตือน ${res.warnings.length}`}
        </div>
        {res.imported.length ? (
          <ul class="plain-list small">
            {res.imported.map((r) => (
              <li>
                <span class="muted" safe>{`แถว ${r.row}: `}</span>
                <a href={`/land/${r.id}`} safe>{r.title}</a>
              </li>
            ))}
          </ul>
        ) : (
          ''
        )}
        {res.errors.length ? (
          <ul class="plain-list small error">
            {res.errors.map((e) => (
              <li safe>{`แถว ${e.row}: ${e.message}`}</li>
            ))}
          </ul>
        ) : (
          ''
        )}
        {res.warnings.length ? (
          <ul class="plain-list small muted">
            {res.warnings.map((e) => (
              <li safe>{`แถว ${e.row}: ${e.message}`}</li>
            ))}
          </ul>
        ) : (
          ''
        )}
      </div>
    )
  },
})
