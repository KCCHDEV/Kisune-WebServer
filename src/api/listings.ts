// GET /api/listings?q=&province=&district=&landType=&deed=&minPrice=&maxPrice=&minRai=&maxRai=&sort=&page=
import { defineRoute, t } from '@core/route'
import { listings } from '../lib/db'
import { DEED_TYPES, LAND_TYPES, PROVINCES, SORTS, type SortKey } from '../lib/thai'
import { num, oneOf } from '../lib/query'

const S = t.Optional(t.String({ maxLength: 100 }))

export const GET = defineRoute({
  query: t.Object({ q: S, province: S, district: S, landType: S, deed: S, minPrice: S, maxPrice: S, minRai: S, maxRai: S, sort: S, page: S }),
  detail: { summary: 'ค้นหาประกาศที่ดิน (เฉพาะที่กำลังขาย)' },
  handler: ({ query: q }) => {
    const r = listings.search({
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
    })
    // ไม่เปิดเผยเบอร์โทร/ไลน์ผ่าน API (ดูได้ในหน้าประกาศ)
    return { ...r, items: r.items.map(({ owner_phone: _p, owner_line: _l, ...l }) => l) }
  },
})
