// /users/:id — loader ดึงผู้ใช้ (ไม่พบ → notFound() → หน้า 404) · title จาก generateMetadata · layout จาก _layout.tsx
import { defineRoute, defineLoader, notFound, t, type PageProps } from '@core/route'
import { Card } from '@components'
import { users } from '../../lib/db'

const params = t.Object({ id: t.Numeric() })

export const loader = defineLoader(({ params }) => users.find(params.id as unknown as number) ?? notFound())
export const generateMetadata = ({ data }: PageProps<typeof loader>) => ({ title: data.name, path: '/users' })

export const GET = defineRoute({
  params,
  handler: (ctx) => {
    const { data } = ctx as PageProps<typeof loader>
    return (
    <>
      <p><a href="/users">← กลับ</a></p>
      <Card title={data.name}>
        <dl class="dl">
          <dt>ID</dt><dd>{data.id}</dd>
          <dt>อีเมล</dt><dd safe>{data.email}</dd>
          <dt>สร้างเมื่อ</dt><dd safe>{data.created_at}</dd>
        </dl>
      </Card>
    </>
    )
  },
})

// DELETE /users/:id  — htmx จะเอาค่าว่างไปแทนแถว = แถวหายไป
export const DELETE = defineRoute({
  params,
  handler: ({ params }) => {
    users.remove(params.id)
    return ''
  },
})
