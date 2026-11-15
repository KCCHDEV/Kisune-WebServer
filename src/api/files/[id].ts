// GET /api/files/:id — ดาวน์โหลดไฟล์ (บังคับเป็น attachment, ไม่ให้ browser เดาประเภทหรือรันสคริปต์)
import { authResponse } from '../../lib/auth'
import { filePath, findFile } from '../../lib/file-store'

export const GET = async ({ params }: { params: Record<string, string> }) => {
  const file = findFile(params.id)
  if (!file) return authResponse({ error: 'ไม่พบไฟล์ หรือไฟล์หมดอายุแล้ว' }, 404)
  const disk = Bun.file(filePath(params.id))
  if (!(await disk.exists())) return authResponse({ error: 'ไม่พบไฟล์ หรือไฟล์หมดอายุแล้ว' }, 404)
  const encoded = encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)
  return new Response(disk, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(file.size),
      'Content-Disposition': `attachment; filename="download"; filename*=UTF-8''${encoded}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    },
  })
}
