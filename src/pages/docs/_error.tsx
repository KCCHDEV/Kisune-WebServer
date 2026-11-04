// _error.tsx: loader/handler ในโฟลเดอร์นี้ throw error → แสดงหน้านี้ (500) แทนหน้า error กลาง
import { defineBoundary } from '@core/route'

export default defineBoundary(({ error }) => {
  const message = error instanceof Error ? error.message : 'unknown'
  return (
  <div class="alert alert-error">
    <strong>เกิดข้อผิดพลาดใน /docs</strong>
    <p safe>{message}</p>
  </div>
  )
})
