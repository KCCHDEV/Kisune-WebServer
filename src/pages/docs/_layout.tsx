// _layout.tsx ครอบทุกหน้าใน /docs (และโฟลเดอร์ลูก) ซ้อนอยู่ใน (site)/_layout.tsx — เหมือน layout.tsx ของ Next.js
import { defineLayout, type Metadata } from '@core/route'
import { href } from '@core/href'

export const metadata: Metadata = { description: 'เอกสาร Kitsune', path: '/docs' }

export default defineLayout(({ children }) => (
  <div class="stack">
    <nav class="muted small">
      <a href={href('/docs')}>Docs</a> · <a href={href('/docs/:slug', { slug: 'routing' })}>routing</a> ·{' '}
      <a href={href('/docs/:slug', { slug: 'layouts' })}>layouts</a> · <a href={href('/docs/todos')}>actions</a> ·{' '}
      <a href={href('/docs/stream')}>stream</a>
    </nav>
    {children}
  </div>
))
