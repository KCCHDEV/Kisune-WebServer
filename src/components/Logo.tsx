/** โลโก้ ที่ดินดี: เนินเขา + ดวงอาทิตย์ในกรอบสีเขียว */
export default function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg class="logo" width={String(size)} height={String(size)} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="var(--brand, #047857)" />
          <stop offset="1" stop-color="var(--brand, #047857)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-g)" />
      <circle cx="22" cy="10.5" r="3.4" fill="#fde68a" />
      <path d="M3 25 12 12.5 18 20l3-3.5L29 25z" fill="#fff" />
      <path d="M3 25h26v3H3z" fill="#065f46" opacity=".35" />
    </svg>
  )
}
