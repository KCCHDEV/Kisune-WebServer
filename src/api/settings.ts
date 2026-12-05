// GET/PUT /api/settings — การตั้งค่า, custom instructions, ความจำ
import { defineRoute, t } from '@core/route'
import { getSettings, saveSettings } from '../lib/store'

const s = t.Optional(t.String({ maxLength: 20000 }))
export const GET = () => getSettings()
export const PUT = defineRoute({
  body: t.Object({
    model: s, titleModel: s, imageModel: s, aboutMe: s, howToRespond: s, memory: s, theme: s,
    temperature: t.Optional(t.Number({ minimum: 0, maximum: 2 })),
    prefs: t.Optional(t.Object({ typing: t.Optional(t.Boolean()), motion: t.Optional(t.Boolean()), tools: t.Optional(t.Boolean()), think: t.Optional(t.Boolean()) })),
  }),
  handler: ({ body }) => saveSettings(body),
})
