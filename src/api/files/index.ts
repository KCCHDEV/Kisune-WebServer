// POST /api/files — อัปโหลดไฟล์ (body = ไฟล์ดิบ, header X-File-Name / X-File-Size)
import { defineRoute } from '@core/route'
import { authFailure, authResponse, limitAuth } from '../../lib/auth'
import { storeUpload } from '../../lib/file-store'

export const POST = defineRoute({
  parse: 'none', // อ่าน body เป็น stream เอง ไม่ให้ Elysia รวมไฟล์ทั้งก้อนในหน่วยความจำ
  handler: async ({ request }) => {
    try {
      const client =
        process.env.AUTH_TRUST_PROXY === 'true' ? request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local' : 'local'
      limitAuth(`file-upload:${client}`, 10, 60 * 60 * 1000)
      return authResponse({ file: await storeUpload(request) }, 201)
    } catch (error) {
      return authFailure(error)
    }
  },
})
