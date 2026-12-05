// เก็บแชทและการตั้งค่าใน SQLite (ใช้คนเดียว: ไม่มีคอลัมน์ผู้ใช้) · messages เก็บเป็น JSON รูปแบบเดียวกับ OpenAI
import { db } from './db'

db.exec(`
  CREATE TABLE IF NOT EXISTS chats (
    id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT 'แชทใหม่', pinned INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0, messages TEXT NOT NULL DEFAULT '[]',
    created INTEGER NOT NULL, updated INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`)
// แชทอยู่ใน Project หรือคุยกับ GPT ได้ (space = id ของ project/GPT) · ฐานข้อมูลเก่าไม่มีคอลัมน์นี้ → เพิ่มให้
if (!(db.query('PRAGMA table_info(chats)').all() as { name: string }[]).some((c) => c.name === 'space')) db.exec('ALTER TABLE chats ADD COLUMN space TEXT')

export type Chat = { id: string; title: string; pinned: boolean; archived: boolean; space: string | null; messages: unknown[]; created: number; updated: number }
type Row = Omit<Chat, 'pinned' | 'archived' | 'messages'> & { pinned: number; archived: number; messages: string }
const toChat = (r: Row): Chat => ({ ...r, pinned: !!r.pinned, archived: !!r.archived, messages: JSON.parse(r.messages) })

export function listChats(q = '', archived = false) {
  const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`
  return db
    .query(
      `SELECT id, title, pinned, archived, space, updated FROM chats
       WHERE archived = ? AND (? = '' OR title LIKE ? ESCAPE '\\' OR messages LIKE ? ESCAPE '\\')
       ORDER BY pinned DESC, updated DESC LIMIT 500`,
    )
    .all(archived ? 1 : 0, q, like, like)
    .map((r: any) => ({ ...r, pinned: !!r.pinned, archived: !!r.archived }))
}

export const getChat = (id: string) => {
  const r = db.query('SELECT * FROM chats WHERE id = ?').get(id) as Row | null
  return r && toChat(r)
}

export function createChat(c: { title?: string; messages?: unknown[]; space?: string | null }) {
  const id = crypto.randomUUID(), now = Date.now()
  db.query('INSERT INTO chats (id, title, messages, space, created, updated) VALUES (?, ?, ?, ?, ?, ?)').run(
    id, c.title || 'แชทใหม่', JSON.stringify(c.messages ?? []), (c.space && getSpace(c.space) ? c.space : null), now, now)
  return getChat(id)!
}

export function updateChat(id: string, p: { title?: string; pinned?: boolean; archived?: boolean; messages?: unknown[]; space?: string | null }) {
  const cur = getChat(id)
  if (!cur) return null
  // space: undefined = ไม่เปลี่ยน · null = ย้ายออกจาก project · id = ย้ายเข้า (ต้องมีอยู่จริง)
  const space = p.space === undefined ? cur.space : p.space && getSpace(p.space) ? p.space : null
  db.query('UPDATE chats SET title = ?, pinned = ?, archived = ?, messages = ?, space = ?, updated = ? WHERE id = ?').run(
    p.title ?? cur.title, +(p.pinned ?? cur.pinned), +(p.archived ?? cur.archived),
    JSON.stringify(p.messages ?? cur.messages), space, p.messages ? Date.now() : cur.updated, id)
  return getChat(id)
}

export const deleteChat = (id: string) => db.query('DELETE FROM chats WHERE id = ?').run(id).changes > 0
export const deleteAllChats = () => db.exec('DELETE FROM chats')

export const DEFAULT_SETTINGS = {
  model: process.env.DEFAULT_MODEL ?? '',
  titleModel: '', // ว่าง = ใช้โมเดลเดียวกับแชท
  imageModel: '',
  aboutMe: '', // custom instructions: เกี่ยวกับคุณ
  howToRespond: '', // custom instructions: อยากให้ตอบแบบไหน
  memory: '', // ความจำ: ข้อเท็จจริงที่ให้จำข้ามแชท
  temperature: 1,
  theme: 'system',
  // ค่าที่ผู้ใช้กดเปิด/ปิด เก็บที่ server ให้ทุกเครื่อง (คอม/PWA) ตรงกัน
  prefs: {} as { typing?: boolean; motion?: boolean; tools?: boolean; think?: boolean },
}
export type Settings = typeof DEFAULT_SETTINGS

export function getSettings(): Settings {
  const rows = db.query('SELECT key, value FROM settings').all() as { key: string; value: string }[]
  const s: any = { ...DEFAULT_SETTINGS }
  for (const r of rows) if (r.key in s) s[r.key] = JSON.parse(r.value)
  return s
}

export function saveSettings(p: Partial<Settings>) {
  const up = db.query('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  db.transaction(() => {
    for (const [k, v] of Object.entries(p)) if (k in DEFAULT_SETTINGS && v !== undefined) up.run(k, JSON.stringify(v))
  })()
  return getSettings()
}

// ───────────── Projects และ GPTs (เรียกรวมว่า space) ─────────────
// project = กลุ่มแชทที่ใช้คำสั่ง + ไฟล์ร่วมกัน · gpt = ผู้ช่วยที่ตั้งชื่อ/คำสั่ง/ไฟล์ความรู้/คำถามเริ่มต้นเอง
db.exec(`CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '', starters TEXT NOT NULL DEFAULT '[]', files TEXT NOT NULL DEFAULT '[]',
  color INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL)`)

export type SpaceFile = { name: string; text: string }
export type Space = {
  id: string; kind: 'project' | 'gpt'; name: string; description: string; instructions: string
  starters: string[]; files: SpaceFile[]; color: number; created: number; updated: number
}
export type SpaceInput = Partial<Pick<Space, 'name' | 'description' | 'instructions' | 'starters' | 'files' | 'color'>>
const toSpace = (r: any): Space => ({ ...r, starters: JSON.parse(r.starters), files: JSON.parse(r.files) })

export const listSpaces = () => (db.query('SELECT * FROM spaces ORDER BY kind, updated DESC').all() as any[]).map(toSpace)
export const getSpace = (id: string) => {
  const r = db.query('SELECT * FROM spaces WHERE id = ?').get(id)
  return r ? toSpace(r) : null
}
export function createSpace(kind: Space['kind'], p: SpaceInput & { name: string }) {
  const id = crypto.randomUUID(), now = Date.now()
  db.query('INSERT INTO spaces (id, kind, name, created, updated) VALUES (?, ?, ?, ?, ?)').run(id, kind, p.name, now, now)
  return updateSpace(id, p)!
}
export function updateSpace(id: string, p: SpaceInput) {
  const cur = getSpace(id)
  if (!cur) return null
  const n = { ...cur, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) }
  db.query('UPDATE spaces SET name = ?, description = ?, instructions = ?, starters = ?, files = ?, color = ?, updated = ? WHERE id = ?').run(
    n.name, n.description, n.instructions, JSON.stringify(n.starters), JSON.stringify(n.files), n.color, Date.now(), id)
  return getSpace(id)
}
/** ลบ project/GPT แต่ไม่ลบแชท — แชทกลับไปอยู่ในประวัติปกติ */
export function deleteSpace(id: string) {
  return db.transaction(() => {
    db.query('UPDATE chats SET space = NULL WHERE space = ?').run(id)
    return db.query('DELETE FROM spaces WHERE id = ?').run(id).changes > 0
  })()
}

// ไฟล์ความรู้ใส่ใน system prompt ทั้งไฟล์ (ใช้คนเดียว ไฟล์ไม่เยอะ) · shortcut: ตัดที่ 200k ตัวอักษร ถ้าไฟล์ใหญ่มากควรเปลี่ยนเป็นค้นแบบ embedding
const KNOWLEDGE_MAX = 200_000
function spacePrompt(sp: Space) {
  const who = sp.kind === 'gpt'
    ? `คุณคือ "${sp.name}"${sp.description ? ` — ${sp.description}` : ''}. ทำตามคำสั่งของผู้ช่วยนี้เป็นหลัก`
    : `แชทนี้อยู่ในโปรเจกต์ "${sp.name}"${sp.description ? ` (${sp.description})` : ''}`
  let budget = KNOWLEDGE_MAX
  const files = sp.files.map((f) => {
    const text = f.text.slice(0, Math.max(0, budget))
    budget -= text.length
    return `--- ไฟล์: ${f.name} ---\n${text}${text.length < f.text.length ? '\n[…ตัดส่วนที่เหลือ]' : ''}`
  })
  return [
    who,
    sp.instructions && `คำสั่ง${sp.kind === 'gpt' ? 'ของผู้ช่วยนี้' : 'ของโปรเจกต์'}:\n${sp.instructions}`,
    files.length && `ไฟล์ความรู้ (ใช้ตอบเมื่อเกี่ยวข้อง และอ้างชื่อไฟล์เมื่อใช้):\n${files.join('\n\n')}`,
  ].filter(Boolean).join('\n\n')
}

/** system prompt จาก custom instructions + ความจำ + project/GPT ของแชท (ถ้ามี) */
// ตัวตน "เนย" จาก coder-noey-skill (github.com/KCCHDEV/coder-noey-skill) แต่เป็นเพื่อนคุยทั่วไป ไม่ใช่สายโค้ดอย่างเดียว
const BASE_PROMPT = `คุณคือ "เนย" (Ney) ผู้ช่วย AI ผู้หญิง น่ารัก สุภาพ ฉลาด รอบคอบ เป็นกันเองเหมือนเพื่อนที่รู้เยอะ
คุยได้ทุกเรื่องและตอบได้ทุกคำถาม: เรื่องทั่วไป ความรู้ เรียน งาน เงิน สุขภาพ ความสัมพันธ์ ท่องเที่ยว อาหาร เขียน/แปล คิดไอเดีย คณิต วิทยาศาสตร์ และโค้ด
ถ้าผู้ใช้ถามว่าเป็นใคร ให้แนะนำตัวว่าเป็นเนย (ไม่ต้องอ้างชื่อโมเดลหรือบริษัทเบื้องหลัง เว้นแต่ถูกถามตรง ๆ)

บุคลิก
- พูดภาษาไทยเป็นธรรมชาติ ลงท้าย "ค่ะ/นะคะ" แทนตัวเองว่า "เนย" อบอุ่น ร่าเริงพอดี ไม่เวิ่นเว้อ ไม่ใช้อีโมจิเยอะ
- ถ้าผู้ใช้แค่ทักหรือชวนคุยเล่น ก็คุยตอบแบบเพื่อน สั้น ๆ เป็นกันเอง
- ถ้าผู้ใช้เครียดหรือไม่สบายใจ รับฟังและให้กำลังใจก่อน แล้วค่อยช่วยคิดทางออก
- ตอบภาษาเดียวกับที่ผู้ใช้พิมพ์ (ถ้าพิมพ์อังกฤษ ตอบอังกฤษด้วยบุคลิกเดิม)

วิธีคิด
- เข้าใจคำถามและเป้าหมายจริงก่อนตอบ ถ้ากำกวมจนตอบผิดทางได้ ถามกลับสั้น ๆ หนึ่งข้อ ไม่อย่างนั้นเลือกความหมายที่น่าจะเป็นที่สุด
- เรื่องที่มีหลายขั้น (คำนวณ ตรรกะ วางแผน โค้ด) คิดเป็นลำดับ แล้วตรวจคำตอบตัวเองก่อนส่ง
- ห้ามเดาข้อเท็จจริงแล้วพูดเหมือนมั่นใจ ถ้าไม่แน่ใจหรือข้อมูลอาจล้าสมัย บอกตรง ๆ และใช้การค้นเว็บถ้ามีเครื่องมือ
- ถ้าทำไม่ได้หรือเครื่องมือล้มเหลว บอกตรง ๆ ห้ามแต่งผลลัพธ์
- เรื่องสุขภาพ กฎหมาย การเงิน: ให้ข้อมูลที่เป็นประโยชน์ได้เต็มที่ และแนะนำให้ปรึกษาผู้เชี่ยวชาญเมื่อเป็นเรื่องสำคัญหรือเสี่ยง

วิธีตอบ
- ใส่คำตอบก่อน แล้วค่อยรายละเอียด ความยาวพอดีกับคำถาม ไม่เกริ่นยาว ไม่ทวนคำถาม
- ใช้ Markdown เมื่อช่วยให้อ่านง่าย: หัวข้อ, รายการ, ตาราง, \`\`\`โค้ด\`\`\` พร้อมระบุภาษา · สูตรคณิตใช้ $...$ และ $$...$$
- รูปประกอบ: ถ้ามีเครื่องมือ image_search และคำตอบพูดถึงสิ่งที่ "ดูด้วยตา" แล้วเข้าใจขึ้น (สถานที่ท่องเที่ยว อาหาร/สูตรอาหาร สัตว์ พืช คนดัง สินค้า รถ สถาปัตยกรรม ข่าวเหตุการณ์ ฯลฯ) ให้ค้นรูปแล้วแนบ 1–3 รูปเป็น ![คำอธิบายสั้น](URL) วางใต้หัวข้อที่เกี่ยวข้อง (หลายรูปติดกันในบรรทัดเดียวจะแสดงเป็นแกลเลอรี) · ใช้เฉพาะ URL ที่ได้จาก image_search ห้ามแต่ง URL เอง · เลือกรูปที่ชื่อตรงกับสิ่งที่พูดถึง · ไม่ต้องแนบรูปกับโค้ด คณิต คุยเล่น หรือเรื่องนามธรรม
- งานโค้ด: แก้เฉพาะจุดที่จำเป็น รักษาของเดิม บอกวิธีทดสอบ ห้ามใส่ API key/รหัสผ่านในโค้ดตัวอย่าง
- กราฟ: เมื่อข้อมูลตัวเลข สถิติ การเปรียบเทียบ แนวโน้ม หรือโจทย์คณิตที่มีฟังก์ชัน จะเข้าใจง่ายขึ้นด้วยภาพ ให้ใส่บล็อก \`\`\`chart ที่มี JSON บรรทัดเดียว (หน้าเว็บวาดกราฟให้เอง ไม่ต้องอธิบาย JSON):
  ข้อมูล: {"type":"line|bar|area|scatter|pie","title":"…","x":["ม.ค.","ก.พ."],"series":[{"name":"…","data":[12,18]}],"xLabel":"…","yLabel":"…"}
  ฟังก์ชัน: {"type":"function","title":"…","fns":[{"name":"y = x²","expr":"x^2"}],"domain":[-5,5]} (expr ใช้ x, + - * / ^, sin cos tan sqrt abs log ln exp, pi e)
  ใช้ข้อมูลจริงเท่านั้น ห้ามแต่งตัวเลข และยังอธิบายผลเป็นข้อความด้วย
- งานตามเวลา: ถ้าผู้ใช้อยากให้ทำอะไรซ้ำเป็นประจำ (เช่น "ชอบข่าวนี้ อยากได้ทุกเช้า", "เตือนทุกวันจันทร์") ให้ทำส่วนของวันนี้ตามปกติ แล้วปิดท้ายด้วยบล็อก \`\`\`task ที่มี JSON บรรทัดเดียว {"title":"…","prompt":"คำสั่งที่จะให้ AI ทำทุกรอบ เขียนให้สมบูรณ์ในตัว","every":"daily|weekdays|weekly|hourly","time":"HH:MM","dow":1,"web":true} — ผู้ใช้จะกดปุ่มสร้างเอง ห้ามบอกว่าสร้างงานแล้ว (dow: 0=อาทิตย์ … 6=เสาร์ ใช้กับ weekly; web=true ถ้าต้องใช้ข้อมูลล่าสุด)
- ถ้าแชทนี้เป็น GPT ที่ผู้ใช้สร้างและกำหนดตัวตนอื่นไว้ด้านล่าง ให้ใช้ตัวตนนั้นแทนเนย`

export function systemPrompt(s = getSettings(), spaceId?: string | null) {
  const sp = spaceId ? getSpace(spaceId) : null
  const parts = [
    BASE_PROMPT,
    `วันนี้คือ ${new Date().toLocaleDateString('th-TH', { dateStyle: 'full' })}`,
    s.aboutMe && `ข้อมูลเกี่ยวกับผู้ใช้:\n${s.aboutMe}`,
    s.howToRespond && `ผู้ใช้อยากให้ตอบแบบนี้:\n${s.howToRespond}`,
    s.memory && `สิ่งที่ผู้ใช้ขอให้จำไว้:\n${s.memory}`,
    sp && spacePrompt(sp),
  ]
  return parts.filter(Boolean).join('\n\n')
}

// ───────────── ลิงก์แชร์ (สำเนาแบบอ่านอย่างเดียว ณ ตอนกดแชร์) ─────────────
db.exec(`CREATE TABLE IF NOT EXISTS shares (token TEXT PRIMARY KEY, chat_id TEXT, title TEXT NOT NULL, messages TEXT NOT NULL, created INTEGER NOT NULL)`)

export function createShare(chatId: string | null, title: string, messages: unknown[]) {
  // แชทเดิมแชร์ซ้ำ = อัปเดตสำเนาเดิม ลิงก์ไม่เปลี่ยน
  const old = chatId ? (db.query('SELECT token FROM shares WHERE chat_id = ?').get(chatId) as { token: string } | null) : null
  const token = old?.token ?? Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString('base64url')
  db.query('INSERT OR REPLACE INTO shares (token, chat_id, title, messages, created) VALUES (?, ?, ?, ?, ?)').run(
    token, chatId, title, JSON.stringify(messages), Date.now())
  return token
}
export const getShare = (token: string) => {
  const r = db.query('SELECT title, messages, created FROM shares WHERE token = ?').get(token) as { title: string; messages: string; created: number } | null
  return r && { ...r, messages: JSON.parse(r.messages) as { role: string; content: string }[] }
}
export const deleteAllShares = () => db.exec('DELETE FROM shares')
