// layout ชั้นใน: ซ้อนอยู่ใน docs/_layout.tsx อัตโนมัติ (คืน fragment ไม่ใช่ <html>)
import { defineLayout } from '@core/route'

export const metadata = { title: 'คู่มือ' }

export default defineLayout(({ children }) => (
  <section class="card">
    <p class="muted small">คู่มือ</p>
    {children}
  </section>
))
