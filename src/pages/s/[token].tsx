// GET /s/:token — หน้าแชทที่แชร์ (อ่านอย่างเดียว) · render markdown ฝั่ง browser ด้วย md.js ตัวเดียวกับแอพ
import { defineRoute, t } from '@core/route'
import type { SafeHtml } from '@core/jsx'
import { asset } from '../../lib/asset'
import { getShare } from '../../lib/store'

export const layout = false

// JSON ใน <script>: escape < > & กันปิดแท็ก script ก่อนเวลา
const json = (v: unknown) => JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) as SafeHtml

export default defineRoute({
  params: t.Object({ token: t.String({ maxLength: 64 }) }),
  handler: ({ params, status }) => {
    const s = getShare(params.token)
    if (!s) return status(404, 'ไม่พบลิงก์นี้ หรือถูกยกเลิกแล้ว')
    return (
      <>
        {'<!doctype html>'}
        <html lang="th">
          <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width,initial-scale=1" />
            <meta name="robots" content="noindex" />
            <title safe>{s.title}</title>
            <link rel="stylesheet" href={asset('/public/katex/katex.min.css')} />
            <link rel="stylesheet" href={asset('/public/chat.css')} />
          </head>
          <body class="shared">
            <main>
              <header>
                <h1 class="share-title" safe>{s.title}</h1>
                <span class="grow"></span>
                <span class="muted small" safe>{new Date(s.created).toLocaleDateString('th-TH', { dateStyle: 'long' })}</span>
              </header>
              <div id="scroller"><div id="msgs"></div></div>
            </main>
            <script id="data" type="application/json">{json(s.messages)}</script>
            <script src={asset('/public/katex/katex.min.js')}></script>
            <script src={asset('/public/chart.js')}></script>
            <script src={asset('/public/md.js')}></script>
            <script>{`
              const box = document.getElementById('msgs')
              for (const m of JSON.parse(document.getElementById('data').textContent)) {
                const d = document.createElement('div')
                d.className = 'm ' + (m.role === 'user' ? 'user' : 'assistant')
                d.innerHTML = m.role === 'user' ? '<div class="bubble">' + escHtml(m.content) + '</div>' : '<div class="body">' + md(m.content) + '</div>'
                box.append(d)
              }
            `}</script>
          </body>
        </html>
      </>
    )
  },
})
