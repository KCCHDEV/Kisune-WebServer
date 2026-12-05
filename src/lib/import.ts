/**
 * นำเข้าประกาศจากไฟล์ CSV + รูปที่อัปโหลดมาพร้อมกัน (หลังบ้าน: /admin/import)
 * ใช้กับข้อมูลที่ได้รับอนุญาตจากเจ้าของที่ดินเท่านั้น — ประกาศที่นำเข้าถือว่าตรวจแล้ว (approved)
 */
import { csvCell, csvRecords } from './csv'
import { listings, users } from './db'
import { parseListing, type ListingBody } from './listing-form'
import { FOCUS_PROVINCE } from './thai'
import { saveImages } from './uploads'

export const IMPORT_COLUMNS = [
  'title', 'land_type', 'deed_type', 'price', 'rai', 'ngan', 'wah', 'province', 'district', 'subdistrict',
  'road_access', 'frontage_m', 'utilities', 'map_url', 'description', 'images', 'owner_email',
] as const

export const MAX_ROWS = 500

export const TEMPLATE_CSV =
  '﻿' +
  IMPORT_COLUMNS.join(',') +
  '\n' +
  [
    ['ที่ดินเปล่า 2 ไร่ ใกล้ตลาด', 'ที่ดินเปล่า', 'โฉนดที่ดิน', 1500000, 2, 0, 0, FOCUS_PROVINCE, 'เมืองลำพูน', 'ในเมือง', 'ถนนลาดยาง', 30, 'ไฟฟ้า ประปา', '', 'รายละเอียดเพิ่มเติม', 'land1-a.jpg;land1-b.jpg', ''],
  ]
    .map((r) => r.map(csvCell).join(','))
    .join('\n') +
  '\n'

export type ImportResult = {
  imported: { row: number; id: number; title: string }[]
  errors: { row: number; message: string }[]
  warnings: { row: number; message: string }[]
}

const base = (name: string) => name.split(/[\\/]/).pop()!.trim().toLowerCase()

/** files = รูปที่อัปโหลดมา (จับคู่กับคอลัมน์ images ด้วยชื่อไฟล์) · defaultOwnerId = เจ้าของเมื่อไม่ระบุ owner_email */
export async function importListings(csvText: string, files: File[], defaultOwnerId: number, maxImages: number): Promise<ImportResult> {
  const result: ImportResult = { imported: [], errors: [], warnings: [] }
  const { header, records } = csvRecords(csvText)
  const missing = ['title', 'land_type', 'deed_type', 'price'].filter((c) => !header.includes(c))
  if (missing.length) {
    result.errors.push({ row: 1, message: `ไม่พบคอลัมน์ที่จำเป็น: ${missing.join(', ')}` })
    return result
  }
  if (records.length > MAX_ROWS) {
    result.errors.push({ row: 1, message: `นำเข้าได้ครั้งละไม่เกิน ${MAX_ROWS} แถว (ไฟล์นี้มี ${records.length})` })
    return result
  }
  const byName = new Map(files.map((f) => [base(f.name), f]))

  for (const [i, r] of records.entries()) {
    const row = i + 2 // แถว 1 = หัวคอลัมน์ (ตรงกับเลขแถวใน Excel)
    const parsed = parseListing({ ...r, province: r.province || FOCUS_PROVINCE } as unknown as ListingBody)
    if ('error' in parsed) {
      result.errors.push({ row, message: parsed.error })
      continue
    }
    let ownerId = defaultOwnerId
    if (r.owner_email) {
      const owner = users.byEmail(r.owner_email)
      if (!owner) {
        result.errors.push({ row, message: `ไม่พบผู้ใช้อีเมล ${r.owner_email} (ต้องสมัครสมาชิกก่อน)` })
        continue
      }
      ownerId = owner.id
    }
    const names = (r.images ?? '').split(/[;|]/).map((n) => n.trim()).filter(Boolean)
    const picked: File[] = []
    for (const n of names) {
      const f = byName.get(base(n))
      if (f) picked.push(f)
      else result.warnings.push({ row, message: `ไม่พบรูป “${n}” ในไฟล์ที่อัปโหลด — ข้ามรูปนี้` })
    }
    const images = await saveImages(picked, maxImages)
    if (picked.length > images.length) result.warnings.push({ row, message: 'บางรูปไม่ใช่ไฟล์ภาพ (JPG/PNG/WebP) หรือเกินจำนวนสูงสุด จึงถูกข้าม' })
    const id = listings.create(ownerId, { ...parsed.input, images }, 'approved')
    result.imported.push({ row, id, title: parsed.input.title })
  }
  return result
}
