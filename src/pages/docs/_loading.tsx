// _loading.tsx: fallback ของ <Suspense> ในหน้าที่ export const stream = true (ctx.loading)
import { defineBoundary } from '@core/route'

export default defineBoundary(() => <p class="muted">กำลังโหลด…</p>)
