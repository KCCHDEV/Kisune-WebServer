/**
 * กระดานปัญหาสาธารณะ — เก็บเป็นไฟล์ JSON ใน .data/notes.json
 * endpoint เปิดให้ทุกคนเขียนได้ จึงถือว่า input เป็นอันตรายเสมอ:
 * จำกัดความยาว ตัดอักขระควบคุม และซ่อนโน้ตที่ถูกแจ้งครบเกณฑ์
 */
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { projectFile } from '@core/files'

const FILE = process.env.NOTES_FILE ?? join(projectFile('.data'), 'notes.json')

export interface Comment {
  id: string
  text: string
  author: string
  createdAt: string
  /** null = คอมเมนต์หลัก, ไม่งั้นคือ id คอมเมนต์ที่ตอบ */
  parentId: string | null
}

export interface Note {
  id: string
  problem: string
  want: string
  author: string
  role: string | null
  createdAt: string
  reports: number
  comments: Comment[]
}

export const LIMITS = { problem: 400, want: 400, comment: 600, author: 40, maxComments: 200, maxNotes: 500 }

/** ถูกแจ้งครบเท่านี้ โน้ตจะหายจากกระดาน */
export const REPORT_THRESHOLD = 3

export const isHidden = (note: Note) => note.reports >= REPORT_THRESHOLD

/** ตัดช่องว่าง อักขระควบคุม และจำกัดความยาว */
export function clean(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return Array.from(value)
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0
      return code >= 32 && code !== 127
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

async function readNotes(): Promise<Note[]> {
  const file = Bun.file(FILE)
  if (!(await file.exists())) return []
  try {
    const parsed: unknown = await file.json()
    return Array.isArray(parsed) ? (parsed as Note[]) : []
  } catch {
    return []
  }
}

export async function writeNotes(notes: Note[]): Promise<void> {
  await mkdir(dirname(FILE), { recursive: true })
  await Bun.write(FILE, JSON.stringify(notes, null, 2))
}

/** read-modify-write ต้องเรียงคิว ไม่งั้น POST พร้อมกันจะทับกัน */
let queue: Promise<unknown> = Promise.resolve()

export function mutate<T>(fn: (notes: Note[]) => Promise<T> | T): Promise<T> {
  const run = queue.then(async () => fn(await readNotes()))
  queue = run.catch(() => undefined)
  return run
}

export async function listNotes(): Promise<Note[]> {
  const notes = await readNotes()
  return notes
    .filter((note) => !isHidden(note))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, LIMITS.maxNotes)
}

export const newNote = (input: { problem: string; want: string; author: string; role: string | null }): Note => ({
  id: crypto.randomUUID(),
  ...input,
  createdAt: new Date().toISOString(),
  reports: 0,
  comments: [],
})

export const newComment = (input: { text: string; author: string; parentId: string | null }): Comment => ({
  id: crypto.randomUUID(),
  ...input,
  createdAt: new Date().toISOString(),
})

/* rate limit แบบง่ายในหน่วยความจำ — พอให้สแปมแบบทั่วไปไม่สะดวก */
const hits = new Map<string, number[]>()

export function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs)
  const blocked = recent.length >= limit
  if (!blocked) recent.push(now)
  hits.set(key, recent)
  return blocked
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  return forwarded?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'local'
}
