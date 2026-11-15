// POST /api/tchat/:id/upload — แนบไฟล์ในห้อง (≤ 25 MB, เฉพาะสมาชิก) · body = ไฟล์ดิบ เหมือน /api/files
import { defineRoute } from '@core/route'
import { AuthError, authFailure, authResponse, getCurrentUser, limitAuth } from '../../../lib/auth'
import { filePath, storeUpload } from '../../../lib/file-store'
import { addChatUpload, requireChatMember, sniffMime } from '../../../lib/tchat'

export const POST = defineRoute({
  parse: 'none',
  handler: async ({ request, params }) => {
    try {
      const user = getCurrentUser(request)
      if (!user) throw new AuthError('กรุณาเข้าสู่ระบบ', 401)
      requireChatMember(params.id, user.id)
      if (Number(request.headers.get('x-file-size')) > 25 * 1024 ** 2) throw new AuthError('ไฟล์แชตต้องไม่เกิน 25 MB', 413)
      limitAuth(`chat-upload:${user.id}`, 20, 3600000)
      const file = await storeUpload(request)
      const prefix = new Uint8Array(await Bun.file(filePath(file.id)).slice(0, 32).arrayBuffer())
      addChatUpload(file.id, params.id, user.id, file.name, sniffMime(prefix))
      return authResponse({ fileId: file.id, name: file.name, expiresAt: file.expiresAt }, 201)
    } catch (error) {
      return authFailure(error)
    }
  },
})
