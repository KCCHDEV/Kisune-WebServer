import type { Post } from '../lib/cms'
import { plainText } from '../lib/markdown'
import { formatDate } from '../lib/thai'
import LandImage from './LandImage'

/** การ์ดบทความ (หน้าแรก / หน้ารวมข่าว) */
export default function PostCard({ post: p }: { post: Post }) {
  const href = `/news/${encodeURIComponent(p.slug)}`
  return (
    <article class="pcard">
      <a href={href} class="pcard-img" aria-label={p.title}>
        <LandImage src={p.cover || undefined} alt={p.title} />
      </a>
      <div class="pcard-body">
        <p class="pcard-meta small">
          <span class="status" safe>{p.category}</span> <span class="muted" safe>{formatDate(p.published_at)}</span>
        </p>
        <h3 class="pcard-title">
          <a href={href} safe>{p.title}</a>
        </h3>
        <p class="muted small" safe>{p.excerpt || plainText(p.body, 120)}</p>
      </div>
    </article>
  )
}
