// งานตามเวลา (แบบ Tasks ของ ChatGPT): ส่ง prompt ให้ AI ตามรอบ cron แล้วเอาคำตอบไปต่อท้ายแชทของงานนั้น
// ตัวรันเรียกจาก jobs.cron ทุกนาที (src/jobs.ts) · เวลาเป็นเวลาท้องถิ่นของเซิร์ฟเวอร์
import { nextCron, parseCron } from '@core/jobs'
import { db } from './db'
import { upstream } from './omnirouter'
import { createChat, getChat, systemPrompt, updateChat } from './store'
import { fetchPage, search } from './web'

db.exec(`CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, prompt TEXT NOT NULL, cron TEXT NOT NULL, model TEXT NOT NULL,
  web INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, chat_id TEXT,
  next_run INTEGER, last_run INTEGER, last_error TEXT, created INTEGER NOT NULL)`)

export type Task = { id: string; title: string; prompt: string; cron: string; model: string; web: boolean; enabled: boolean; chat_id: string | null; next_run: number | null; last_run: number | null; last_error: string | null; created: number }
type Row = Omit<Task, 'web' | 'enabled'> & { web: number; enabled: number }
const toTask = (r: Row): Task => ({ ...r, web: !!r.web, enabled: !!r.enabled })

// cron ผิดรูปแบบ → throw (route แปลงเป็น 422)
export const nextRun = (cron: string, from = new Date()) => nextCron(parseCron(cron), from)?.getTime() ?? null

export const listTasks = () => (db.query('SELECT * FROM tasks ORDER BY created DESC').all() as Row[]).map(toTask)
export const getTask = (id: string) => { const r = db.query('SELECT * FROM tasks WHERE id = ?').get(id) as Row | null; return r && toTask(r) }

export function createTask(p: { title: string; prompt: string; cron: string; model: string; web?: boolean }) {
  const id = crypto.randomUUID()
  db.query('INSERT INTO tasks (id, title, prompt, cron, model, web, next_run, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, p.title, p.prompt, p.cron, p.model, p.web ? 1 : 0, nextRun(p.cron), Date.now())
  return getTask(id)!
}

export function updateTask(id: string, p: Partial<Pick<Task, 'title' | 'prompt' | 'cron' | 'model' | 'web' | 'enabled'>>) {
  const c = getTask(id)
  if (!c) return null
  const n = { ...c, ...p }
  const next = p.cron !== undefined || (p.enabled && !c.enabled) ? nextRun(n.cron) : c.next_run
  db.query('UPDATE tasks SET title = ?, prompt = ?, cron = ?, model = ?, web = ?, enabled = ?, next_run = ? WHERE id = ?')
    .run(n.title, n.prompt, n.cron, n.model, n.web ? 1 : 0, n.enabled ? 1 : 0, next, id)
  return getTask(id)
}

export const deleteTask = (id: string) => db.query('DELETE FROM tasks WHERE id = ?').run(id)

type Node = { id: string; parent?: string; role: string; content?: string; active?: string; [k: string]: unknown }
// ต่อท้ายกิ่งที่เปิดอยู่ของ tree ข้อความ (รูปแบบเดียวกับ public/chat.js)
function leaf(ms: Node[]) {
  let pid = 'root'
  for (;;) {
    const ks = ms.filter((n) => n.parent === pid)
    if (!ks.length) return pid
    const parent = ms.find((n) => n.id === pid)
    pid = (ks.find((k) => k.id === parent?.active) ?? ks.at(-1)!).id
  }
}

// "สรุปข่าวเทคโนโลยีตอนเช้า" → "ข่าวเทคโนโลยี" · "สรุปข่าวประจำวัน" → "ข่าว"
export const taskQuery = (title: string) =>
  title.replace(/สรุป|ประจำ(วัน|สัปดาห์)|ทุก\s*(วัน|เช้า|เย็น|สัปดาห์|ชั่วโมง)|รายวัน|ตอน(เช้า|เย็น|ค่ำ)|daily|morning|summary/gi, ' ').replace(/\s+/g, ' ').trim() || title

export async function runTask(id: string) {
  const t = getTask(id)
  if (!t) return null
  let chat = t.chat_id ? getChat(t.chat_id) : null
  if (!chat) {
    chat = createChat({ title: t.title, messages: [{ id: 'root', role: 'root' }] })
    db.query('UPDATE tasks SET chat_id = ? WHERE id = ?').run(chat.id, id)
  }
  const ms = chat.messages as Node[]
  if (!ms.some((n) => n.id === 'root')) ms.unshift({ id: 'root', role: 'root' })
  let error: string | null = null
  let content = '', served = t.model
  try {
    let ctx = ''
    if (t.web) {
      // ค้นด้วยคำสั้น ๆ จากชื่องาน (prompt ยาวทั้งย่อหน้าค้นไม่เจออะไร) ถ้าได้น้อยค่อยลองต้น prompt
      let hits = await search(taskQuery(t.title)).catch(() => [])
      if (hits.length < 3) hits = [...hits, ...(await search(t.prompt.slice(0, 80)).catch(() => []))]
      hits = hits.filter((h, i) => hits.findIndex((x) => x.url === h.url) === i).slice(0, 10)
      // อ่านเนื้อหาจริง 4 หน้าแรก (snippet อย่างเดียวไม่พอให้สรุปข่าว)
      const pages = await Promise.all(hits.slice(0, 4).map((h) => fetchPage(h.url).then((p) => p.text.slice(0, 3000)).catch(() => '')))
      ctx = hits.map((h, i) => `[${i + 1}] ${h.title}\n${h.url}\n${pages[i] || h.snippet}`).join('\n\n')
    }
    const r = await upstream('/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: t.model, stream: false,
        messages: [
          { role: 'system', content: systemPrompt() + `\n\nนี่คืองานตามเวลา "${t.title}" ที่ผู้ใช้ตั้งไว้ ตอนนี้คือ ${new Date().toLocaleString('th-TH')}${ctx ? `\n\nระบบค้นเว็บให้แล้ว นี่คือผลล่าสุด (ใช้ข้อมูลนี้ตอบได้เลย อย่าบอกว่าเข้าเว็บไม่ได้ · อ้างอิงเป็น [n] พร้อมลิงก์ · ใช้เฉพาะข่าวที่อยู่ในนี้ ห้ามแต่ง):\n${ctx}` : ''}` },
          { role: 'user', content: t.prompt },
        ],
      }),
      signal: AbortSignal.timeout(180_000),
    })
    const j = (await r.json().catch(() => ({}))) as any
    if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`)
    content = j.choices?.[0]?.message?.content ?? ''
    if (!content) throw new Error('โมเดลไม่ได้ตอบกลับ')
    if (j.model) served = j.model
  } catch (e: any) {
    error = e.message || String(e)
  }
  const now = Date.now()
  const pid = leaf(ms)
  const u: Node = { id: crypto.randomUUID(), parent: pid, role: 'user', content: t.prompt, ts: now, task: t.id }
  const a: Node = { id: crypto.randomUUID(), parent: u.id, role: 'assistant', content: error ? `งานตามเวลาทำไม่สำเร็จ: ${error}` : content, model: t.model, served, ts: now, task: t.id, done: true }
  const p = ms.find((n) => n.id === pid)
  if (p) p.active = u.id
  u.active = a.id
  updateChat(chat.id, { messages: [...ms, u, a] })
  db.query('UPDATE tasks SET last_run = ?, last_error = ?, next_run = ? WHERE id = ?').run(now, error, nextRun(t.cron), id)
  return getTask(id)
}

// เรียกทุกนาที: ทำงานที่ถึงเวลา (ทีละงาน กันยิง API พร้อมกันเยอะ)
export async function runDue(now = Date.now()) {
  const due = db.query('SELECT id FROM tasks WHERE enabled = 1 AND next_run IS NOT NULL AND next_run <= ?').all(now) as { id: string }[]
  for (const { id } of due) {
    // เลื่อนรอบก่อนรัน: ถ้ารันนานเกินนาที รอบถัดไปจะไม่หยิบซ้ำ
    const t = getTask(id)
    if (t) db.query('UPDATE tasks SET next_run = ? WHERE id = ?').run(nextRun(t.cron), id)
    await runTask(id)
  }
  return due.length
}
