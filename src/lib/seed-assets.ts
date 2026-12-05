/**
 * รูปประกอบข้อมูลทดลองใน dev (โฟลเดอร์ seed/) — ภาพถ่ายจริงของลำพูนจาก Wikimedia Commons ที่อนุญาตให้ใช้ซ้ำ
 * เครดิตผู้ถ่ายอยู่ใน seed/credits.json และแสดงที่หน้า /p/photo-credits
 * ใช้เฉพาะตอนรัน dev (ไม่ทำงานตอน production / test)
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { UPLOAD_DIR } from './uploads'

export type Credit = { title: string; author: string; license: string; url: string }

const dir = join(import.meta.dir, '../../seed')

export const seedEnabled = () => process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test' && process.env.SEED !== '0'

export const credits = (): Record<string, Credit> => {
  const file = join(dir, 'credits.json')
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, Credit>) : {}
}

/** คัดลอกรูปจาก seed/images ไปเป็นไฟล์อัปโหลด (ชื่อสุ่มตามรูปแบบของระบบ) · ไม่พบไฟล์ = คืน null */
export function seedImage(name: string): string | null {
  const from = join(dir, 'images', name)
  if (!existsSync(from)) return null
  mkdirSync(UPLOAD_DIR, { recursive: true })
  const to = `${crypto.randomUUID().replaceAll('-', '')}.jpg`
  copyFileSync(from, join(UPLOAD_DIR, to))
  return to
}

/** บรรทัดเครดิตสั้นๆ สำหรับท้ายคำอธิบายประกาศ */
export const creditLine = (...files: string[]) => {
  const c = credits()
  return 'ภาพประกอบ (ภาพถ่ายสถานที่จริงในลำพูน ไม่ใช่รูปของแปลงนี้): ' + files.map((f) => `${c[f]?.title ?? f} โดย ${c[f]?.author ?? '-'} (${c[f]?.license ?? '-'}, Wikimedia Commons)`).join(' · ')
}
