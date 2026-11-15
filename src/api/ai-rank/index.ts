// GET /api/ai-rank → อันดับโมเดล · POST { modelId, score } → ให้ดาว (ต้อง login)
import { defineRoute } from '@core/route'
import { AuthError, authFailure, authResponse, checkAuthRequest, getCurrentUser, limitAuth } from '../../lib/auth'
import { leaderboard, rateModel } from '../../lib/ai-rank'

export const GET = ({ request }: { request: Request }) => {
  try {
    return authResponse({ models: leaderboard(getCurrentUser(request)?.id) })
  } catch (error) {
    return authFailure(error)
  }
}

export const POST = defineRoute({
  handler: ({ request, body }) => {
    try {
      const user = getCurrentUser(request)
      if (!user) throw new AuthError('กรุณาเข้าสู่ระบบก่อนให้คะแนน', 401)
      const input = checkAuthRequest(request, body)
      limitAuth(`ai-rating:${user.id}`, 60)
      rateModel(input.modelId, input.score, user.id)
      return authResponse({ models: leaderboard(user.id) })
    } catch (error) {
      return authFailure(error)
    }
  },
})
