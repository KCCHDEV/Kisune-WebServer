// POST /land/:id/favorite — สลับรายการโปรด ตอบปุ่มใหม่ให้ htmx
import { defineRoute, t } from '@core/route'
import { FavButton } from '@components'
import { currentUser } from '../../../lib/auth'
import { favorites, isPublic, listings } from '../../../lib/db'

export const POST = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  handler: (ctx) => {
    const user = currentUser(ctx)
    if (!user) {
      ctx.set.headers['HX-Redirect'] = `/login?next=/land/${ctx.params.id}`
      return ''
    }
    const l = listings.find(ctx.params.id)
    if (!l || !isPublic(l)) {
      ctx.set.status = 404
      return 'ไม่พบประกาศ'
    }
    return <FavButton id={l.id} saved={favorites.toggle(user.id, l.id)} />
  },
})
