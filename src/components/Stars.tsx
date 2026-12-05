/** ดาวคะแนน 0–5 (รองรับครึ่งดาวด้วยการซ้อนสี) + ตัวเลข */
export default function Stars({ value, count, size }: { value: number | null; count?: number; size?: 'lg' }) {
  const v = value ?? 0
  const label = value === null ? 'ยังไม่มีรีวิว' : `${v.toFixed(1)} จาก 5 ดาว`
  return (
    <span class={`stars ${size === 'lg' ? 'stars-lg' : ''}`} role="img" aria-label={label}>
      <span class="stars-bar" aria-hidden="true">
        <span class="stars-fill" style={`width:${Math.round((v / 5) * 100)}%`}>★★★★★</span>
        ★★★★★
      </span>
      {value === null ? <span class="muted small">ยังไม่มีรีวิว</span> : <strong safe>{v.toFixed(1)}</strong>}
      {count !== undefined && value !== null ? <span class="muted small" safe>{`(${count} รีวิว)`}</span> : ''}
    </span>
  )
}
