import { Html } from '@kitajs/html'

/** รูปหน้าปก · ถ้าไม่มีรูปแสดงภาพลายเส้นแทน */
export default function LandImage({ src, alt, eager }: { src?: string; alt: string; eager?: boolean }) {
  if (src) {
    return <img src={`/uploads/${encodeURIComponent(src)}`} alt={Html.escapeHtml(alt)} loading={eager ? 'eager' : 'lazy'} decoding="async" />
  }
  return (
    <div class="land-ph" role="img" aria-label="ยังไม่มีรูป">
      <svg viewBox="0 0 120 80" aria-hidden="true">
        <circle cx="92" cy="22" r="9" fill="currentColor" opacity=".35" />
        <path d="M0 80 38 30 60 56 76 38 120 80z" fill="currentColor" opacity=".25" />
      </svg>
    </div>
  )
}
