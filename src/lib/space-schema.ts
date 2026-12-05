// ฟิลด์ที่แก้ได้ของ project/GPT (ใช้ทั้งตอนสร้างและแก้) · จำกัดขนาดกันฐานข้อมูลบวม
import { t } from '@core/route'

export const spaceFields = {
  description: t.Optional(t.String({ maxLength: 300 })),
  instructions: t.Optional(t.String({ maxLength: 20000 })),
  starters: t.Optional(t.Array(t.String({ maxLength: 200 }), { maxItems: 6 })),
  files: t.Optional(t.Array(t.Object({ name: t.String({ maxLength: 200 }), text: t.String({ maxLength: 400_000 }) }), { maxItems: 20 })),
  color: t.Optional(t.Number({ minimum: 0, maximum: 7 })),
}
