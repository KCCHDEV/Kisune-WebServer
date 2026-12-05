// GET /api/combos — combo ของ OmniRoute: ชื่อ, กลยุทธ์ และลำดับโมเดลที่ใช้ (ให้ตัวเลือกโมเดลแสดงว่า combo ไหนใช้อะไร)
import { upstream } from '../lib/omnirouter'

type Combo = { name: string; strategy?: string; models?: ({ model?: string } | string)[] }

export const GET = async () => {
  const r = await upstream('/combos')
  if (!r.ok) return []
  const j = (await r.json().catch(() => ({}))) as { data?: Combo[] }
  return (j.data ?? []).map((c) => ({
    name: c.name,
    strategy: c.strategy ?? null,
    models: (c.models ?? []).map((m) => (typeof m === 'string' ? m : m.model)).filter(Boolean).slice(0, 12),
  }))
}
