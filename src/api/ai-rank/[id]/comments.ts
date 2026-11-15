// /api/ai-rank/:id/comments — GET (แบ่งหน้าด้วย ?before=) · POST { text } · DELETE { commentId }
import { defineRoute } from '@core/route'
import { AuthError, authFailure, authResponse, checkAuthRequest, getCurrentUser, limitAuth } from '../../../lib/auth'
import { addAiComment, deleteAiComment, listAiComments } from '../../../lib/ai-rank'

export const GET = ({ request, params }: { request: Request; params: Record<string, string> }) => {
  try {
    const cursor = new URL(request.url).searchParams.get('before')
    const before = cursor === null ? undefined : Number(cursor)
    if (before !== undefined && (!Number.isSafeInteger(before) || before < 1)) throw new AuthError('หน้าความคิดเห็นไม่ถูกต้อง')
    return authResponse(listAiComments(params.id, getCurrentUser(request), before))
  } catch (error) {
    return authFailure(error)
  }
}

export const POST = defineRoute({
  handler: ({ request, params, body }) => {
    try {
      const user = getCurrentUser(request)
      if (!user) throw new AuthError('กรุณาเข้าสู่ระบบก่อนแสดงความคิดเห็น', 401)
      const input = checkAuthRequest(request, body)
      limitAuth(`ai-comment:${user.id}`, 10, 60_000)
      addAiComment(params.id, input.text, user)
      return authResponse(listAiComments(params.id, user), 201)
    } catch (error) {
      return authFailure(error)
    }
  },
})

export const DELETE = defineRoute({
  handler: ({ request, params, body }) => {
    try {
      const user = getCurrentUser(request)
      if (!user) throw new AuthError('กรุณาเข้าสู่ระบบ', 401)
      const input = checkAuthRequest(request, body)
      const id = input.commentId
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) throw new AuthError('ความคิดเห็นไม่ถูกต้อง')
      deleteAiComment(params.id, id, user)
      return authResponse(listAiComments(params.id, user))
    } catch (error) {
      return authFailure(error)
    }
  },
})
