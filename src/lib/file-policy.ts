/** นโยบายฝากไฟล์: ขนาดสูงสุด และอายุเก็บตามขนาด (ไฟล์เล็กเก็บนานกว่า) */
export const MB = 1024 * 1024
export const MAX_FILE_SIZE = 512 * MB
export const FILE_TIERS = [
  { maxMB: 10, days: 90, label: 'สูงสุด 90 วัน' },
  { maxMB: 50, days: 60, label: '60 วัน' },
  { maxMB: 100, days: 30, label: '30 วัน' },
  { maxMB: 256, days: 14, label: '14 วัน' },
  { maxMB: 512, days: 7, label: '7 วัน' },
]

export function fileTier(size: number) {
  return FILE_TIERS.find((tier) => size <= tier.maxMB * MB) || FILE_TIERS[FILE_TIERS.length - 1]
}

/** ไฟล์ ≤10 MB เก็บ 3 เดือนปฏิทิน (ไม่เกิน 90 วัน) · ไฟล์ใหญ่กว่าเก็บตามจำนวนวันของระดับนั้น */
export function fileExpiry(size: number, now = new Date()) {
  if (fileTier(size).maxMB !== 10) return new Date(now.getTime() + fileTier(size).days * 86400000)
  const result = new Date(now)
  const day = result.getUTCDate()
  result.setUTCDate(1)
  result.setUTCMonth(result.getUTCMonth() + 3)
  const last = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate()
  result.setUTCDate(Math.min(day, last))
  return new Date(Math.min(result.getTime(), now.getTime() + 90 * 86400000))
}

export const formatFileSize = (size: number) => (size < MB ? `${(size / 1024).toFixed(1)} KB` : `${(size / MB).toFixed(1)} MB`)

export interface StoredFile {
  id: string
  name: string
  size: number
  expiresAt: number
  createdAt: number
}
