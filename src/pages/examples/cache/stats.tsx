// GET /examples/cache/stats — ชิ้น HTML สถิติ ให้ htmx ดึงทุก 2 วินาที
import { cache } from '@core/cache'
import { CacheStats } from '@components'

export default function Stats() {
  return <CacheStats stats={cache.stats()} />
}

/** ตอบเป็นชิ้นส่วน/ไฟล์ — ไม่ถูกครอบด้วย _layout.tsx */
export const layout = false
