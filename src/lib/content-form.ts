/** ตรวจฟอร์มหน้าเพจ / บทความจากหลังบ้าน */
import { t } from '@core/route'
import { POST_CATEGORIES, type PageInput, type PostInput } from './cms'
import { SLUG, slugify } from './markdown'
import { oneOf } from './query'

const S = (max: number) => t.Optional(t.String({ maxLength: max }))

export const pageBody = t.Object({ title: t.String({ maxLength: 200 }), slug: S(80), body: S(50000), published: S(5), in_footer: S(5), sort: S(6) })

export const postBody = t.Object({
  title: t.String({ maxLength: 200 }),
  slug: S(80),
  excerpt: S(300),
  body: S(50000),
  category: S(50),
  cover: S(60),
  published: S(5),
  cover_file: t.Optional(t.File({ maxSize: '5m', error: 'รูปปกต้องไม่เกิน 5 MB' })),
})

const checkbox = (v: string | undefined) => v === 'on' || v === '1' || v === 'true'

function slugOf(title: string, slug?: string) {
  const s = slugify(slug?.trim() || title)
  return SLUG.test(s) ? s : null
}

export function parsePage(b: typeof pageBody.static): { error: string } | { input: PageInput } {
  const title = b.title.trim()
  if (!title) return { error: 'กรอกชื่อหน้า' }
  const slug = slugOf(title, b.slug)
  if (!slug) return { error: 'slug ใช้ได้เฉพาะตัวอักษร ตัวเลข และขีด (-)' }
  return { input: { title, slug, body: b.body ?? '', published: checkbox(b.published), in_footer: checkbox(b.in_footer), sort: Math.trunc(Number(b.sort) || 0) } }
}

export function parsePost(b: typeof postBody.static): { error: string } | { input: Omit<PostInput, 'cover'> } {
  const title = b.title.trim()
  if (title.length < 3) return { error: 'หัวข้อบทความสั้นเกินไป' }
  const slug = slugOf(title, b.slug)
  if (!slug) return { error: 'slug ใช้ได้เฉพาะตัวอักษร ตัวเลข และขีด (-)' }
  return {
    input: {
      title,
      slug,
      excerpt: (b.excerpt ?? '').trim(),
      body: b.body ?? '',
      category: oneOf(POST_CATEGORIES, b.category) ?? POST_CATEGORIES[0],
      published: checkbox(b.published),
    },
  }
}

/** slug ซ้ำ (UNIQUE constraint) */
export const isDuplicate = (e: unknown) => e instanceof Error && /UNIQUE/i.test(e.message)
