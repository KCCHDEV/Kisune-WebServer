/** ตรวจข้อมูลฟอร์มลงประกาศ (ใช้ทั้งสร้างใหม่และแก้ไข) */
import { t } from '@core/route'
import type { ListingInput } from './db'
import { DEED_TYPES, LAND_TYPES, PROVINCES, toSqwah } from './thai'
import { num, oneOf } from './query'
import { MAX_IMAGE_SIZE } from './uploads'

const S = t.Optional(t.String({ maxLength: 5000 }))

export const listingBody = t.Object({
  title: t.String({ maxLength: 150 }),
  land_type: t.String(),
  deed_type: t.String(),
  price: t.String({ maxLength: 20 }),
  rai: S,
  ngan: S,
  wah: S,
  province: t.String(),
  district: S,
  subdistrict: S,
  road_access: S,
  frontage_m: S,
  utilities: S,
  map_url: S,
  description: S,
  /** รูปที่ยังเก็บไว้ (ตอนแก้ไข) */
  keep: t.Optional(t.Union([t.String(), t.Array(t.String())])),
  images: t.Optional(t.Files({ maxSize: MAX_IMAGE_SIZE, error: 'รูปแต่ละไฟล์ต้องไม่เกิน 5 MB' })),
})

export type ListingBody = typeof listingBody.static

const trim = (s: string | undefined, max: number) => (s ?? '').trim().slice(0, max)

/** คืน error เป็นข้อความไทย หรือข้อมูลที่สะอาดแล้ว (ยังไม่รวมรูป) */
export function parseListing(b: ListingBody): { error: string } | { input: Omit<ListingInput, 'images'> } {
  const title = trim(b.title, 150)
  if (title.length < 5) return { error: 'หัวข้อประกาศต้องยาวอย่างน้อย 5 ตัวอักษร' }
  const land_type = oneOf(LAND_TYPES, b.land_type)
  if (!land_type) return { error: 'เลือกประเภทที่ดิน' }
  const deed_type = oneOf(DEED_TYPES, b.deed_type)
  if (!deed_type) return { error: 'เลือกเอกสารสิทธิ์' }
  const province = oneOf(PROVINCES, b.province)
  if (!province) return { error: 'เลือกจังหวัด' }

  const price = num(b.price)
  if (!price || price < 1_000 || price > 100_000_000_000) return { error: 'กรอกราคาให้ถูกต้อง (บาท)' }
  const rai = num(b.rai) ?? 0
  const ngan = num(b.ngan) ?? 0
  const wah = num(b.wah) ?? 0
  if (ngan >= 4) return { error: 'งานต้องน้อยกว่า 4 (1 ไร่ = 4 งาน)' }
  if (toSqwah(rai, ngan, wah) <= 0) return { error: 'กรอกเนื้อที่อย่างน้อย 1 ช่อง (ไร่ / งาน / ตารางวา)' }
  if (toSqwah(rai, ngan, wah) > 400 * 100_000) return { error: 'เนื้อที่มากเกินไป' }

  const mapUrl = trim(b.map_url, 500)
  if (mapUrl && !/^https?:\/\/\S+$/.test(mapUrl)) return { error: 'ลิงก์แผนที่ต้องขึ้นต้นด้วย http:// หรือ https://' }

  return {
    input: {
      title,
      description: trim(b.description, 5000),
      land_type,
      deed_type,
      price: Math.round(price),
      rai,
      ngan,
      wah,
      province,
      district: trim(b.district, 80),
      subdistrict: trim(b.subdistrict, 80),
      road_access: trim(b.road_access, 200),
      frontage_m: num(b.frontage_m) ?? null,
      utilities: trim(b.utilities, 200),
      map_url: mapUrl,
    },
  }
}
