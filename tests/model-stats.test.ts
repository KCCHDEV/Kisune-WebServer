// รวมสถิติจาก request log ของ Omniroute: ชื่อจริง, ช่องทาง, อัตราสำเร็จ และไม่มีอีเมลบัญชีหลุด
import { describe, expect, it } from 'bun:test'
import { aggregate } from '../src/api/model-stats'

describe('model-stats', () => {
  it('รวมต่อโมเดล ข้าม connection-test และไม่มีอีเมล', () => {
    const logs = [
      '2026-12-02T10:00:00Z | gemini-3.5-flash-lite | ANTIGRAVITY | a@x.com | 100 | 20 | 200',
      '2026-12-02T10:01:00Z | gemini-3.5-flash-lite | ANTIGRAVITY | a@x.com | 100 | 40 | 200',
      '2026-12-02T10:02:00Z | gemini-3.5-flash-lite | ANTIGRAVITY | a@x.com | 100 | 0 | 429',
      '2026-12-02T10:03:00Z | codex/gpt-reserve | CODEX | b@y.com | 50 | 10 | 200',
      '2026-12-02T10:04:00Z | connection-test | CODEX | b@y.com | 0 | 0 | 200',
      'broken line',
    ]
    const r = aggregate(logs, { 'gemini-3.5-flash-lite': 'Gemini 3.5 Flash Lite' })
    expect(r.map((m) => m.model)).toEqual(['gemini-3.5-flash-lite', 'gpt-reserve'])
    expect(r[0]).toMatchObject({ name: 'Gemini 3.5 Flash Lite', family: 'Gemini', via: 'Antigravity', n: 3, ok: 2, out: 30 })
    expect(r[1]).toMatchObject({ name: 'GPT Reserve', family: 'ChatGPT', via: 'ChatGPT (Codex)', n: 1, ok: 1 })
    expect(JSON.stringify(r)).not.toContain('@')
  })
})
