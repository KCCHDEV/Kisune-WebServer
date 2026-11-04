// GET /docs/:slug — loader ดึงข้อมูล · generateMetadata ตั้ง title/description จากข้อมูลนั้น
import { defineLoader, notFound, type Metadata, type PageProps } from '@core/route'

const topics: Record<string, { title: string; body: string }> = {
  routing: { title: 'Routing', body: 'สร้างไฟล์ใน src/pages = ได้ URL' },
  layouts: { title: 'Layouts', body: '_layout.tsx ครอบทุกหน้าในโฟลเดอร์และโฟลเดอร์ลูก' },
}

export const loader = defineLoader((ctx) => topics[ctx.params.slug] ?? notFound())

export const generateMetadata = (ctx: PageProps<typeof loader>): Metadata => ({
  title: ctx.data.title,
  description: ctx.data.body,
})

export default function Topic({ data }: PageProps<typeof loader>) {
  return (
    <article>
      <h1 safe>{data.title}</h1>
      <p safe>{data.body}</p>
    </article>
  )
}
