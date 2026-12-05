// POST /api/chat — ส่งต่อไป Omnirouter (OpenAI-compatible) แบบ stream; key อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น
// ใส่ system prompt (custom instructions + ความจำ) และ temperature จากการตั้งค่าให้เอง
import { defineRoute, t } from '@core/route'
import { upstream } from '../lib/omnirouter'
import { getSettings, systemPrompt } from '../lib/store'

// Deep research: ให้โมเดลค้นหลายรอบ อ่านต้นฉบับ แล้วเขียนรายงานพร้อมอ้างอิง (ฝั่ง client เปิดเครื่องมือ + ให้วนได้หลายรอบ)
const RESEARCH = `

โหมด Deep research (ผู้ใช้ขอการค้นคว้าเชิงลึก)
1. วางแผนสั้น ๆ ว่าต้องรู้อะไรบ้าง แล้วใช้ web_search อย่างน้อย 4 ครั้งด้วยคำค้นที่ต่างกัน (ทั้งไทยและอังกฤษถ้าช่วยได้)
2. ใช้ fetch_url อ่านแหล่งที่น่าเชื่อถือที่สุดอย่างน้อย 3 แหล่ง อย่าสรุปจาก snippet อย่างเดียว ถ้าข้อมูลขัดกันให้ค้นเพิ่ม
3. เมื่อข้อมูลพอแล้ว เขียนรายงาน Markdown: บทสรุปสั้นด้านบน → หัวข้อย่อยรายละเอียด → ข้อจำกัด/สิ่งที่ยังไม่แน่ชัด
4. อ้างอิงทุกข้อเท็จจริงสำคัญเป็น [n] และปิดท้ายด้วยหัวข้อ "แหล่งอ้างอิง" รายการ [n] ชื่อ — URL ห้ามแต่งแหล่งที่ไม่ได้อ่านจริง`

export const POST = defineRoute({
  body: t.Object({ model: t.String({ minLength: 1 }), messages: t.Array(t.Any(), { minItems: 1 }), tools: t.Optional(t.Array(t.Any(), { maxItems: 20 })), space: t.Optional(t.String({ maxLength: 64 })), effort: t.Optional(t.Union([t.Literal('low'), t.Literal('medium'), t.Literal('high')])), research: t.Optional(t.Boolean()) }),
  handler: async ({ body, request }) => {
    const s = getSettings()
    const r = await upstream('/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: body.model,
        messages: [{ role: 'system', content: systemPrompt(s, body.space) + (body.research ? RESEARCH : '') }, ...body.messages],
        temperature: s.temperature,
        ...(body.effort ? { reasoning_effort: body.effort } : {}),
        ...(body.tools?.length ? { tools: body.tools } : {}),
        stream: true,
        stream_options: { include_usage: true }, // จำนวน token จริง → แผง Context Window
      }),
      signal: request.signal, // ผู้ใช้กด "หยุด" → ยกเลิกคำขอไปต้นทางด้วย
    })
    return new Response(r.body, {
      status: r.status,
      headers: { 'content-type': r.headers.get('content-type') ?? 'text/event-stream', 'cache-control': 'no-store' },
    })
  },
})
