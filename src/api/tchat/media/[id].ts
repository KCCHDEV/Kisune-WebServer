// GET /api/tchat/media/:id — ไฟล์แนบ (เฉพาะสมาชิกห้อง) รองรับ Range เพื่อเลื่อนวิดีโอได้
import { AuthError, authFailure, getCurrentUser } from '../../../lib/auth'
import { filePath, findFile } from '../../../lib/file-store'
import { chatUpload } from '../../../lib/tchat'

export const GET = ({ request, params }: { request: Request; params: Record<string, string> }) => {
  try {
    const user = getCurrentUser(request)
    if (!user) throw new AuthError('กรุณาเข้าสู่ระบบ', 401)
    const upload = chatUpload(params.id, user.id)
    const file = findFile(params.id)
    if (!file) throw new AuthError('ไฟล์หมดอายุแล้ว', 404)

    let start = 0
    let end = file.size - 1
    const range = request.headers.get('range')
    const unsatisfiable = () => new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${file.size}` } })
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range)
      if (!match || (!match[1] && !match[2])) return unsatisfiable()
      if (!match[1]) start = Math.max(0, file.size - Number(match[2]))
      else {
        start = Number(match[1])
        if (match[2]) end = Math.min(end, Number(match[2]))
      }
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= file.size) return unsatisfiable()
    }
    const body = Bun.file(filePath(params.id)).slice(start, end + 1)
    return new Response(body, {
      status: range ? 206 : 200,
      headers: {
        'Content-Type': upload.mime,
        'Content-Length': String(end - start + 1),
        'Accept-Ranges': 'bytes',
        ...(range ? { 'Content-Range': `bytes ${start}-${end}/${file.size}` } : {}),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': upload.mime === 'application/octet-stream' ? 'attachment' : 'inline',
        'Content-Security-Policy': 'sandbox',
      },
    })
  } catch (error) {
    return authFailure(error)
  }
}
