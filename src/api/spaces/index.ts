// GET /api/spaces — Projects และ GPTs ทั้งหมด · POST — สร้างใหม่ ({ kind: 'project' | 'gpt', name, ... })
import { defineRoute, t } from '@core/route'
import { createSpace, listSpaces } from '../../lib/store'
import { spaceFields } from '../../lib/space-schema'

export const GET = () => listSpaces()

export const POST = defineRoute({
  body: t.Object({ kind: t.Union([t.Literal('project'), t.Literal('gpt')]), name: t.String({ minLength: 1, maxLength: 80 }), ...spaceFields }),
  handler: ({ body: { kind, ...p } }) => createSpace(kind, p),
})
