// OMNIROUTER_BASE_URL (ค่าเริ่มต้น https://omnirouter.li/v1) · OMNIROUTER_API_KEY · DEFAULT_MODEL
const base = () => (process.env.OMNIROUTER_BASE_URL || 'https://omnirouter.li/v1').replace(/\/$/, '')

export const upstream = (path: string, init: RequestInit = {}) => {
  const key = process.env.OMNIROUTER_API_KEY
  // /models เปิดสาธารณะ: เห็นรายชื่อโมเดลได้ก่อนใส่ key · ที่เหลือต้องมี key
  if (!key && path !== '/models') return Promise.resolve(Response.json({ error: { message: 'ยังไม่ได้ตั้ง OMNIROUTER_API_KEY ในไฟล์ .env' } }, { status: 500 }))
  const headers = key ? { ...init.headers, authorization: `Bearer ${key}` } : init.headers
  return fetch(base() + path, { ...init, headers }).catch(
    (e) => Response.json({ error: { message: `เชื่อม Omnirouter ไม่ได้: ${e.message}` } }, { status: 502 }),
  )
}
