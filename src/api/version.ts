// GET /api/version — PWA เทียบกับ <meta name="build"> ของหน้าที่เปิดอยู่ ถ้าไม่ตรง = มีเวอร์ชันใหม่ ให้โหลดหน้าใหม่
import { build } from '../lib/asset'

export const GET = () => ({ v: build() })
