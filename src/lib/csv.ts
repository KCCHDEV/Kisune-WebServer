/** อ่านไฟล์ CSV (RFC 4180): ช่องที่ครอบด้วย " มีเครื่องหมายจุลภาค/ขึ้นบรรทัดใหม่ได้, "" = เครื่องหมายคำพูด, รองรับ BOM ของ Excel */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') (cell += '"', i++)
        else quoted = false
      } else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === ',') (row.push(cell), (cell = ''))
    else if (c === '\n') (row.push(cell), rows.push(row), (row = []), (cell = ''))
    else cell += c
  }
  if (cell !== '' || row.length) (row.push(cell), rows.push(row))
  return rows.filter((r) => r.some((x) => x.trim() !== ''))
}

/** แถวแรกเป็นหัวคอลัมน์ → รายการ object (ชื่อคอลัมน์ตัวพิมพ์เล็ก) */
export function csvRecords(text: string): { header: string[]; records: Record<string, string>[] } {
  const [head, ...rest] = parseCsv(text)
  const header = (head ?? []).map((h) => h.trim().toLowerCase())
  return { header, records: rest.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()]))) }
}

/** เขียนเป็นช่อง CSV (ใส่เครื่องหมายคำพูดเมื่อจำเป็น) */
export const csvCell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v))
