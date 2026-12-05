/** แปลงค่าจาก query string / ฟอร์ม เป็นตัวเลขแบบปลอดภัย (ค่าว่างหรือไม่ใช่ตัวเลข = undefined) */
export function num(s: string | undefined): number | undefined {
  if (s === undefined || s.trim() === '') return undefined
  const n = Number(s.replaceAll(',', ''))
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

/** ค่าที่ต้องอยู่ในรายการที่กำหนดเท่านั้น */
export const oneOf = <T extends string>(list: readonly T[], v: string | undefined): T | undefined => list.find((x) => x === v)

/** ปลายทางหลัง login ต้องเป็น path ในเว็บเราเท่านั้น (กัน open redirect) */
export const safeNext = (next: string | undefined, fallback = '/my') => (next && !next.startsWith('//') && !next.includes('\\') && next.startsWith('/') ? next : fallback)
