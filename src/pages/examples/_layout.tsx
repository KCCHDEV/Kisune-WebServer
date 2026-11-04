// ทุกหน้าใต้ /examples ไฮไลต์เมนู "ตัวอย่าง" · layout ชั้นนี้ไม่เปลี่ยนเนื้อหา แค่ใส่ metadata.path
import { defineLayout, type Metadata } from '@core/route'

export const metadata: Metadata = { path: '/examples' }

export default defineLayout(({ children }) => <>{children}</>)
