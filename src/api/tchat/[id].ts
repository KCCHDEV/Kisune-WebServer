// /api/tchat/:id — GET ข้อความ (?before= แบ่งหน้า) · POST { action: 'join' } หรือ { text, fileId } ส่งข้อความ
import { defineRoute } from '@core/route'
import { AuthError, authFailure, authResponse, checkAuthRequest, getCurrentUser, limitAuth } from '../../lib/auth'
import { chatMessages, joinChatRoom, sendChatMessage } from '../../lib/tchat'

export const GET = ({ request, params }: { request: Request; params: Record<string, string> }) => {
  try {
    const user = getCurrentUser(request)
    if (!user) throw new AuthError('กรุณาเข้าสู่ระบบ', 401)
    const cursor = new URL(request.url).searchParams.get('before')
    const before = cursor === null ? undefined : Number(cursor)
    if (before !== undefined && (!Number.isSafeInteger(before) || before < 1)) throw new AuthError('หน้าไม่ถูกต้อง')
    return authResponse(chatMessages(params.id, user, before))
  } catch (error) {
    return authFailure(error)
  }
}

export const POST = defineRoute({
  handler: ({ request, params, body }) => {
    try {
      const user = getCurrentUser(request)
      if (!user) throw new AuthError('กรุณาเข้าสู่ระบบ', 401)
      const input = checkAuthRequest(request, body)
      limitAuth(`chat-message:${user.id}`, 40, 60000)
      if (input.action === 'join') joinChatRoom(params.id, user.id)
      else sendChatMessage(params.id, input, user)
      return authResponse(chatMessages(params.id, user), 201)
    } catch (error) {
      return authFailure(error)
    }
  },
})
