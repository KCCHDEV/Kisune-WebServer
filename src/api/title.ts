// POST /api/title — ให้โมเดลตั้งชื่อแชทสั้นๆ จากข้อความแรก
import { defineRoute, t } from '@core/route'
import { upstream } from '../lib/omnirouter'
import { getSettings } from '../lib/store'

export const POST = defineRoute({
  body: t.Object({ model: t.String(), text: t.String({ maxLength: 4000 }) }),
  handler: async ({ body }) => {
    const r = await upstream('/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: getSettings().titleModel || body.model,
        messages: [
          { role: 'system', content: 'ตั้งชื่อหัวข้อแชทนี้ไม่เกิน 6 คำ ใช้ภาษาเดียวกับผู้ใช้ ตอบแค่ชื่อ ไม่มีเครื่องหมายคำพูด' },
          { role: 'user', content: body.text },
        ],
        max_tokens: 30,
      }),
    })
    const j: any = await r.json().catch(() => ({}))
    // บางโมเดลตอบเกินมา (หลายบรรทัด/markdown): เอาบรรทัดแรกที่มีตัวอักษร แล้วตัดสัญลักษณ์ออก
    const raw = String(j.choices?.[0]?.message?.content ?? '')
    const line = raw.split('\n').map((l) => l.replace(/[#*_`>|"'“”:]/g, ' ').replace(/^(ชื่อ(หัวข้อ)?|title)\s*/i, '').replace(/\s+/g, ' ').trim()).find((l) => /[\p{L}\p{N}]/u.test(l)) ?? ''
    const title = line.slice(0, 60)
    return { title: title || body.text.slice(0, 40) }
  },
})
