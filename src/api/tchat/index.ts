// GET /api/tchat → รายชื่อห้อง · POST { name } → สร้างห้อง (ต้อง login)
import { defineRoute } from '@core/route'
import { AuthError, authFailure, authResponse, checkAuthRequest, getCurrentUser, limitAuth } from '../../lib/auth'
import { chatRooms, createChatRoom } from '../../lib/tchat'

export const GET = ({ request }: { request: Request }) => {
  try {
    const user = getCurrentUser(request)
    if (!user) throw new AuthError('กรุณาเข้าสู่ระบบ', 401)
    return authResponse({ rooms: chatRooms(user.id) })
  } catch (error) {
    return authFailure(error)
  }
}

export const POST = defineRoute({
  handler: ({ request, body }) => {
    try {
      const user = getCurrentUser(request)
      if (!user) throw new AuthError('กรุณาเข้าสู่ระบบ', 401)
      const input = checkAuthRequest(request, body)
      limitAuth(`chat-room:${user.id}`, 10, 3600000)
      const id = createChatRoom(input.name, user.id)
      return authResponse({ id, rooms: chatRooms(user.id) }, 201)
    } catch (error) {
      return authFailure(error)
    }
  },
})
