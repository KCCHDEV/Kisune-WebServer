import type { Agent } from '../lib/agents'
import Stars from './Stars'
import Avatar from './Avatar'
import VerifiedMark from './VerifiedMark'

/** การ์ดนายหน้าในไดเรกทอรี */
export default function AgentCard({ agent: a }: { agent: Agent }) {
  const href = `/agents/${a.id}`
  return (
    <article class="acard">
      <a href={href} class="acard-top" aria-label={`ดูโปรไฟล์ ${a.display_name}`}>
        <Avatar agent={a} size={64} />
        <span class="acard-id">
          <strong safe>{a.display_name}</strong>
          {a.company ? <span class="muted small" safe>{a.company}</span> : ''}
          <VerifiedMark />
        </span>
      </a>
      <Stars value={a.rating} count={a.review_count} />
      <dl class="acard-stats small">
        <div><dt>ประกาศ</dt><dd safe>{String(a.listing_count)}</dd></div>
        <div><dt>ขายแล้ว</dt><dd safe>{String(a.sold_count)}</dd></div>
        <div><dt>ประสบการณ์</dt><dd safe>{`${a.years_exp} ปี`}</dd></div>
      </dl>
      <p class="muted small acard-areas" safe>{a.provinces.slice(0, 3).join(' · ') + (a.provinces.length > 3 ? ` +${a.provinces.length - 3}` : '')}</p>
    </article>
  )
}

