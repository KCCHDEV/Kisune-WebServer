type Props = { page: number; pages: number; base: string; params: Record<string, string | number | undefined> }

/** ปุ่มเปลี่ยนหน้า · คงตัวกรองเดิมไว้ใน query string */
export default function Pagination({ page, pages, base, params }: Props) {
  if (pages <= 1) return ''
  const href = (n: number) => {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '' && k !== 'page') q.set(k, String(v))
    if (n > 1) q.set('page', String(n))
    const s = q.toString()
    return s ? `${base}?${s}` : base
  }
  const nums = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  return (
    <nav class="pager" aria-label="เปลี่ยนหน้า">
      {page > 1 ? <a href={href(page - 1)} class="btn btn-sm btn-outline">← ก่อนหน้า</a> : ''}
      {nums.map((n, i) => (
        <>
          {i > 0 && n - nums[i - 1]! > 1 ? <span class="muted">…</span> : ''}
          <a href={href(n)} class={`btn btn-sm ${n === page ? 'btn-primary' : 'btn-outline'}`} aria-current={n === page ? 'page' : undefined} safe>
            {String(n)}
          </a>
        </>
      ))}
      {page < pages ? <a href={href(page + 1)} class="btn btn-sm btn-outline">ถัดไป →</a> : ''}
    </nav>
  )
}
