// POST /api/image — สร้างรูปผ่าน Omnirouter /images/generations (ต้องมีโมเดลรูปในการตั้งค่า)
import { defineRoute, t } from '@core/route'
import { upstream } from '../lib/omnirouter'
import { getSettings } from '../lib/store'

export const POST = defineRoute({
  body: t.Object({ prompt: t.String({ minLength: 1, maxLength: 4000 }) }),
  handler: async ({ body, status }) => {
    const model = getSettings().imageModel
    if (!model) return status(400, { error: { message: 'ยังไม่ได้เลือกโมเดลสร้างรูปในการตั้งค่า' } })
    const r = await upstream('/images/generations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, prompt: body.prompt, n: 1, response_format: 'b64_json' }),
    })
    const j: any = await r.json().catch(() => ({}))
    if (!r.ok) return status(r.status, { error: { message: j.error?.message ?? `HTTP ${r.status}` } })
    const d = j.data?.[0]
    // b64 ไม่บอกชนิดรูป: ดูจากไบต์แรก (JPEG ขึ้นต้น /9j/, WebP ขึ้นต้น UklGR)
    const mime = d?.b64_json?.startsWith("/9j/") ? "jpeg" : d?.b64_json?.startsWith("UklGR") ? "webp" : "png"
    const url = d?.b64_json ? `data:image/${mime};base64,${d.b64_json}` : d?.url
    return url ? { url } : status(502, { error: { message: 'Omnirouter ไม่ได้ส่งรูปกลับมา' } })
  },
})
