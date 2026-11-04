// _not-found.tsx: loader/handler เรียก notFound() → แสดงหน้านี้ (404) ในโครงของ layout
import { defineBoundary } from '@core/route'

export default defineBoundary(() => (
  <div class="alert">
    <strong>ไม่พบเอกสารหัวข้อนี้</strong> · <a href="/docs">กลับไปหน้า docs</a>
  </div>
))
