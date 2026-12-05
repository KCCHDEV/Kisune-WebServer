/** บันทึกรูปประกาศลงดิสก์ (UPLOAD_DIR, ค่าเริ่มต้น ./uploads) — ตรวจชนิดไฟล์จากเนื้อไฟล์จริง ไม่เชื่อนามสกุล */
import { mkdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'

export const UPLOAD_DIR = process.env.UPLOAD_DIR ?? 'uploads'
/** เพดานรูปต่อประกาศ (ค่าที่ใช้จริงตั้งได้ใน /admin/settings แต่ไม่เกินค่านี้) */
export const MAX_IMAGES = 30
export const MAX_IMAGE_SIZE = '5m'
/** ชื่อไฟล์ที่เราสร้างเองเท่านั้น (กัน path traversal ตอนเสิร์ฟ/ลบ) */
export const FILE_NAME = /^[0-9a-f]{32}\.(jpg|png|webp)$/

const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
export const mimeOf = (name: string) => MIME[name.slice(name.lastIndexOf('.') + 1)] ?? 'application/octet-stream'

function sniff(b: Uint8Array): 'jpg' | 'png' | 'webp' | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp'
  return null
}

/** บันทึกรูป · คืนรายชื่อไฟล์ที่ผ่าน, ข้ามไฟล์ที่ไม่ใช่รูป */
export async function saveImages(files: File[], limit: number): Promise<string[]> {
  await mkdir(UPLOAD_DIR, { recursive: true })
  const saved: string[] = []
  for (const file of files.slice(0, Math.max(0, limit))) {
    if (!file.size) continue
    const bytes = new Uint8Array(await file.arrayBuffer())
    const ext = sniff(bytes)
    if (!ext) continue
    const name = `${crypto.randomUUID().replaceAll('-', '')}.${ext}`
    await Bun.write(join(UPLOAD_DIR, name), bytes)
    saved.push(name)
  }
  return saved
}

export async function deleteImages(names: string[]) {
  await Promise.all(names.filter((n) => FILE_NAME.test(n)).map((n) => unlink(join(UPLOAD_DIR, n)).catch(() => {})))
}

/** ค่าจากฟอร์ม multipart: ไม่เลือก = ไม่มี/ไฟล์ว่าง · เลือกไฟล์เดียว = File · หลายไฟล์ = File[] */
export const asFiles = (v: unknown): File[] => (Array.isArray(v) ? v : v ? [v] : []).filter((f): f is File => f instanceof File && f.size > 0)
