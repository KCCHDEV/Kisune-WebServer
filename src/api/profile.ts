// PATCH /api/profile — แก้โปรไฟล์ของผู้ใช้ที่ login อยู่
import { defineRoute } from '@core/route'
import { AuthError, authFailure, authResponse, checkAuthRequest, getCurrentUser, updateProfile } from '../lib/auth'

export const PATCH = defineRoute({
  handler: ({ request, body }) => {
    try {
      const input = checkAuthRequest(request, body)
      const user = getCurrentUser(request)
      if (!user) throw new AuthError('กรุณาเข้าสู่ระบบก่อนแก้ไขโปรไฟล์', 401)
      return authResponse({ user: updateProfile(user.id, input) })
    } catch (error) {
      return authFailure(error)
    }
  },
})
