import type { ListingView } from '../lib/db'
import { formatArea, formatPrice, formatPriceShort, pricePerSqwah, timeAgo } from '../lib/thai'
import LandImage from './LandImage'

type Props = { listing: ListingView; saved?: boolean }

export default function ListingCard({ listing: l, saved }: Props) {
  const place = [l.subdistrict && `ต.${l.subdistrict}`, l.district && `อ.${l.district}`, l.province].filter(Boolean).join(' ')
  return (
    <article class="lcard">
      <a href={`/land/${l.id}`} class="lcard-img" aria-label={`ดูรายละเอียด ${l.title}`}>
        <LandImage src={l.images[0]} alt={l.title} />
        {l.status === 'sold' ? <span class="badge badge-sold">ขายแล้ว</span> : <span class="badge" safe>{l.deed_type}</span>}
        {l.by_agent ? <span class="badge badge-agent">นายหน้ายืนยันแล้ว</span> : ''}
        {l.images.length > 1 ? <span class="img-count" safe>{`${l.images.length} รูป`}</span> : ''}
        {saved ? <span class="heart" aria-label="รายการโปรด">♥</span> : ''}
      </a>
      <div class="lcard-body">
        <p class="lcard-price" title={formatPrice(l.price)}>
          <strong safe>{formatPriceShort(l.price)}</strong>
          <span class="muted small" safe>{`${formatPrice(pricePerSqwah(l.price, l.area_sqwah))}/ตร.ว.`}</span>
        </p>
        <h3 class="lcard-title">
          <a href={`/land/${l.id}`} safe>{l.title}</a>
        </h3>
        <p class="lcard-meta" safe>{`${formatArea(l.area_sqwah)} · ${l.land_type}`}</p>
        <p class="lcard-meta" safe>{place}</p>
        <p class="lcard-time muted small" safe>{timeAgo(l.created_at)}</p>
      </div>
    </article>
  )
}
