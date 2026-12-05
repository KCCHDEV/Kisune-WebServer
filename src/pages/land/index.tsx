// /land — ค้นหา + กรอง + เรียง + แบ่งหน้า
import { defineRoute, t } from '@core/route'
import { Layout, SearchForm, ListingCard, Pagination, PageHeader } from '@components'
import { currentUser } from '../../lib/auth'
import { favorites, listings, type SearchParams } from '../../lib/db'
import { DEED_TYPES, LAND_TYPES, PROVINCES, SORTS, type SortKey } from '../../lib/thai'
import { num, oneOf } from '../../lib/query'

const S = t.Optional(t.String({ maxLength: 100 }))

export const GET = defineRoute({
  query: t.Object({ q: S, province: S, district: S, landType: S, deed: S, minPrice: S, maxPrice: S, minRai: S, maxRai: S, sort: S, page: S }),
  handler: (ctx) => {
    const q = ctx.query
    const user = currentUser(ctx)
    const params: SearchParams = {
      q: q.q?.trim() || undefined,
      province: oneOf(PROVINCES, q.province),
      district: q.district?.trim() || undefined,
      landType: oneOf(LAND_TYPES, q.landType),
      deed: oneOf(DEED_TYPES, q.deed),
      minPrice: num(q.minPrice),
      maxPrice: num(q.maxPrice),
      minRai: num(q.minRai),
      maxRai: num(q.maxRai),
      sort: oneOf(Object.keys(SORTS) as SortKey[], q.sort),
      page: num(q.page),
    }
    const res = listings.search(params)
    const saved = new Set(user ? favorites.list(user.id).map((l) => l.id) : [])
    const where = params.district ? `ที่ดิน${params.district}${params.province ? ' ' + params.province : ''}` : params.province ? `ที่ดิน${params.province}` : 'ที่ดินทั้งหมด'

    return (
      <Layout title={where} path="/land" user={user} description={`ประกาศขาย${where} ${res.total} รายการ`}>
        <PageHeader eyebrow="ค้นหา" title={where} lead={`พบ ${res.total.toLocaleString('en-US')} ประกาศ`} />
        <SearchForm f={params} />
        {res.items.length ? (
          <div class="lgrid">{res.items.map((l) => <ListingCard listing={l} saved={saved.has(l.id)} />)}</div>
        ) : (
          <div class="card center">
            <p>ไม่พบที่ดินตามเงื่อนไขนี้</p>
            <p class="muted">ลองลดตัวกรอง หรือค้นหาด้วยคำอื่น</p>
            <a href="/land" class="btn btn-outline">ล้างตัวกรอง</a>
          </div>
        )}
        <Pagination page={res.page} pages={res.pages} base="/land" params={{ ...params, page: undefined }} />
      </Layout>
    )
  },
})
