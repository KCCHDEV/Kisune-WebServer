// GET /api/model-stats — โมเดลจริงที่ Omniroute ใช้ตอบ + อัตราสำเร็จ จาก request log ของ Omniroute
// log มีอีเมลบัญชีผู้ให้บริการ → อ่านแค่ เวลา/โมเดล/ผู้ให้บริการ/token/สถานะ ไม่ส่งอีเมลออกไปเด็ดขาด
import { defineRoute } from '@core/route'

const VIA: Record<string, string> = { ANTIGRAVITY: 'Antigravity', CODEX: 'ChatGPT (Codex)', GITHUB: 'GitHub Copilot', GEMINI: 'Gemini API', gh: 'GitHub Copilot', cx: 'ChatGPT (Codex)', antigravity: 'Antigravity', gemini: 'Gemini API' }
const SKIP = new Set(['connection-test', 'model-sync', 'keepalive'])

export type ModelStat = { model: string; name: string; family: string; via: string; n: number; ok: number; out: number; last: string }

export const family = (m: string) =>
  /gemini|gemma/i.test(m) ? 'Gemini' : /gpt|codex|o\d/i.test(m) ? 'ChatGPT' : /claude/i.test(m) ? 'Claude' : /grok/i.test(m) ? 'Grok' : /llama/i.test(m) ? 'Llama' : ''
const pretty = (m: string) => m.replace(/^[\w-]+\//, '').split('-').map((w) => (/^(gpt|ai|oss)$/i.test(w) ? w.toUpperCase() : w[0]?.toUpperCase() + w.slice(1))).join(' ')

// แยกเป็นฟังก์ชันล้วน ทดสอบได้โดยไม่ต้องต่อ Omniroute
export function aggregate(logs: string[], names: Record<string, string> = {}): ModelStat[] {
  const by = new Map<string, ModelStat>()
  for (const line of logs) {
    const f = line.split(' | ') // ISO | model | PROVIDER | account | in | out | status
    if (f.length < 7) continue
    const model = f[1].replace(/^[\w-]+\//, '')
    if (SKIP.has(model)) continue
    const s = by.get(model) ?? { model, name: names[model] ?? pretty(model), family: family(model), via: VIA[f[2]] ?? f[2], n: 0, ok: 0, out: 0, last: f[0] }
    s.n++
    if (f[6].trim().startsWith('2')) { s.ok++; s.out += Number(f[5]) || 0 }
    if (f[0] > s.last) { s.last = f[0]; s.via = VIA[f[2]] ?? f[2] }
    by.set(model, s)
  }
  return [...by.values()].map((s) => ({ ...s, out: s.ok ? Math.round(s.out / s.ok) : 0 })).sort((a, b) => b.n - a.n)
}

let cache: { at: number; data: ModelStat[] } | null = null

export const GET = defineRoute({
  handler: async () => {
    if (cache && Date.now() - cache.at < 30_000) return cache.data
    const key = process.env.OMNIROUTER_API_KEY
    if (!key) return []
    const root = (process.env.OMNIROUTER_BASE_URL || 'https://omnirouter.li/v1').replace(/\/v1\/?$/, '')
    const get = (p: string) => fetch(root + p, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    const [logs, models] = await Promise.all([get('/api/usage/request-logs'), get('/api/models')])
    const names: Record<string, string> = {}
    for (const m of (models?.models ?? []) as { model: string; name?: string }[]) if (m.name) names[m.model] = m.name
    const data = Array.isArray(logs) ? aggregate(logs.filter((l): l is string => typeof l === 'string'), names) : []
    cache = { at: Date.now(), data }
    return data
  },
})
