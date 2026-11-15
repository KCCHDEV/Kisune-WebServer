// GET /api/auth/session · POST /api/auth/{register,login,logout}
import { defineRoute } from '@core/route'
import {
  AuthError, authFailure, authResponse, checkAuthRequest, createSession, getCurrentUser, limitAuth, login, logout, register,
} from '../../lib/auth'

export const GET = ({ params, request }: { params: Record<string, string>; request: Request }) => {
  if (params.action !== 'session') return authResponse({ error: 'ไม่พบ API' }, 404)
  try {
    return authResponse({ user: getCurrentUser(request) })
  } catch (error) {
    return authFailure(error)
  }
}

export const POST = defineRoute({
  handler: async ({ params, request, body }) => {
    try {
      const { action } = params
      if (!['register', 'login', 'logout'].includes(action)) throw new AuthError('ไม่พบ API', 404)
      const input = checkAuthRequest(request, body)
      if (action === 'logout') return authResponse({ success: true }, 200, logout(request))
      // เชื่อ IP จาก proxy ก็ต่อเมื่อ proxy เขียนทับ header นั้นให้
      const ip =
        process.env.AUTH_TRUST_PROXY === 'true' ? request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local' : 'local'
      limitAuth(`${action}-client:${ip}`, action === 'login' ? 50 : 20)
      const user = action === 'register' ? await register(input) : await login(input)
      return authResponse({ user }, action === 'register' ? 201 : 200, createSession(user.id, request))
    } catch (error) {
      return authFailure(error)
    }
  },
})
