// GET /docs/stream — export const stream = true: ส่ง shell ก่อน ส่วนที่ช้าตามมาทีหลังด้วย <Suspense>
// ctx.rid / ctx.loading ถูกใส่ให้โดย router (loading มาจาก _loading.tsx)
import { Suspense, type RouteContext } from '@core/route'

export const stream = true
export const metadata = { title: 'Streaming' }

async function Slow() {
  await Bun.sleep(300)
  return <p>ข้อมูลที่ช้ามาถึงแล้ว </p>
}

export default function Stream({ rid, loading }: RouteContext) {
  return (
    <section>
      <h1>Streaming</h1>
      <p>ส่วนนี้ถึงทันที</p>
      <Suspense rid={rid as number} fallback={loading as string}>
        <Slow />
      </Suspense>
    </section>
  )
}
