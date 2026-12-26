;(() => {
  if (customElements.get('kitsune-showcase')) return

  // Parametric threads, rendered only while the hero is on screen.
  function trails(canvas, toggle, signal) {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let paused = reduced.matches,
      visible = false,
      frame,
      previous = 0,
      time = 0
    let w, h, scale
    const { sin, cos } = Math
    function paint() {
      ctx.clearRect(0, 0, w, h)
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(side === 1 ? w : 0, 0)
        ctx.scale(side === 1 ? -1 : 1, 1)
        const width = Math.min(w * 0.53, 970)
        const t = time + side * 0.63
        const peak = h * (0.25 + 0.08 * sin(t))
        const glow = ctx.createRadialGradient(0, peak + 65, 0, 0, peak + 65, width * 0.83)
        glow.addColorStop(0, '#ff45162b')
        glow.addColorStop(1, '#ff270000')
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, width, h)
        const silk = ctx.createLinearGradient(0, 0, width, 0)
        silk.addColorStop(0, '#ff3616')
        silk.addColorStop(0.13, '#ff8754')
        silk.addColorStop(0.32, '#ff3e16')
        silk.addColorStop(0.7, '#f336100f')
        silk.addColorStop(1, '#ff260000')
        ctx.strokeStyle = silk
        for (let band = 0; band < 3; band++) {
          const a = t + band * 1.75
          const base = peak + band * h * 0.19
          for (let j = 0; j < 64; j++) {
            const k = j / 63 - 0.5
            ctx.globalAlpha = (0.36 + 0.21 * cos(j * 0.2 + a)) * (1 - 0.16 * band)
            ctx.lineWidth = j % 13 === 0 ? 1.6 : 0.74
            ctx.beginPath()
            ctx.moveTo(-10, base + k * h * 0.32)
            ctx.bezierCurveTo(
              width * 0.27,
              base + (sin(a) * 0.29 - k * 0.54) * h,
              width * (0.16 + 0.06 * cos(a)),
              h * (0.72 + k * 0.4 + 0.15 * sin(a)),
              width,
              h * (0.87 + 0.16 * k),
            )
            ctx.stroke()
          }
        }
        ctx.fillStyle = '#ff9865'
        for (let i = 0; i < 95; i++) {
          const f = (i * 0.618 + time * 0.045) % 1
          const y = ((i * 73.7) % h) + 20 * sin(i + t)
          ctx.globalAlpha = (1 - f) * (0.55 + 0.4 * cos(t * 3 + i))
          ctx.beginPath()
          ctx.arc(f * width * 0.73, y, i % 9 === 0 ? 1.75 : 0.8, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }
    }
    function loop(now) {
      if (now - previous >= 33) {
        time += Math.min(60, now - previous) * 0.00068
        previous = now
        paint()
      }
      frame = requestAnimationFrame(loop)
    }
    function sync() {
      cancelAnimationFrame(frame)
      if (!paused && visible && !document.hidden) frame = requestAnimationFrame(loop)
      toggle.textContent = paused ? '▶' : 'Ⅱ'
      toggle.title = paused ? 'เล่นภาพเคลื่อนไหว' : 'หยุดภาพเคลื่อนไหว'
      toggle.setAttribute('aria-label', toggle.title)
    }
    const resize = new ResizeObserver(() => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      if (!w || !h) return
      scale = Math.min(1.5, devicePixelRatio)
      canvas.width = w * scale
      canvas.height = h * scale
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      paint()
    })
    resize.observe(canvas)
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    observer.observe(canvas)
    toggle.addEventListener(
      'click',
      () => {
        paused = !paused
        sync()
      },
      { signal },
    )
    reduced.addEventListener(
      'change',
      () => {
        paused = reduced.matches
        sync()
      },
      { signal },
    )
    document.addEventListener('visibilitychange', sync, { signal })
    signal.addEventListener('abort', () => {
      observer.disconnect()
      resize.disconnect()
      cancelAnimationFrame(frame)
    })
  }

  function highlight(code) {
    const tokens = code.textContent.split(/("[^"]*"|\b(?:func|templ|true|false|[0-9]+|[A-Z]\w*)\b|<\/?\w+>)/g)
    code.replaceChildren()
    tokens.forEach((s, i) => {
      if (!(i % 2)) return code.append(s)
      const el = document.createElement(s.startsWith('"') ? 'span' : /^[A-Z]/.test(s) ? 'b' : 'em')
      el.textContent = s
      code.append(el)
    })
  }

  async function copy(node, status) {
    try {
      await navigator.clipboard.writeText(node.textContent)
      status.textContent = 'คัดลอกแล้ว'
    } catch {
      window.getSelection().selectAllChildren(node)
      status.textContent = 'กด Ctrl+C หรือ ⌘C เพื่อคัดลอก'
    }
  }

  function playground(root, signal) {
    const tabs = root.querySelectorAll('[data-demo]')
    let active
    signal.addEventListener('abort', () => active?.abort())
    async function run(id, selected) {
      active?.abort()
      active = new AbortController()
      const controller = active
      const panel = root.querySelector('#demo-' + id)
      const link = panel.querySelector('.ks-url')
      const output = panel.querySelector('output')
      const result = panel.querySelector('.ks-result')
      const url = new URL(link.href)
      if (id === 'route' || id === 'static' || id === 'cache') {
        if (id === 'cache') url.searchParams.set('category', selected)
        else url.pathname = url.pathname.replace(/\d+$/, selected)
        panel
          .querySelectorAll('form button')
          .forEach((btn) => btn.setAttribute('aria-pressed', btn.value === selected))
      }
      if (id === 'api') url.search = new URLSearchParams(new FormData(panel.querySelector('form')))
      link.href = url.href
      link.querySelector('samp').textContent = url.pathname + decodeURI(url.search)
      result.textContent = 'กำลังโหลด…'
      output.textContent = ''
      const options = {
        cache: 'no-store',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      }
      const ms = (time) => time.toFixed(1) + ' ms'
      function metric(label, time, total) {
        const row = document.createElement('div')
        const bar = document.createElement('meter')
        bar.max = Math.max(1, total)
        bar.value = time
        bar.setAttribute('aria-label', label)
        const duration = document.createElement('span')
        duration.textContent = ms(time)
        row.append(label, bar, duration)
        result.append(row)
      }
      try {
        const times = []
        for (let i = 0; i < (id === 'cache' ? 2 : 1); i++) {
          const start = performance.now()
          const res = await fetch(url, options)
          if (!res.ok) throw Error(res.status)
          let text = '',
            first
          if (id === 'stream') {
            const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
            while (true) {
              const chunk = await reader.read()
              if (chunk.done) break
              text += chunk.value
              if (
                first === undefined &&
                text.includes('data-kitsune-stream-loading') &&
                !text.includes('data-kitsune-stream-result')
              ) {
                first = performance.now() - start
                result.textContent = 'โหลดโครงหน้าแล้ว · ' + ms(first) + '\nกำลังรอข้อมูล…'
              }
            }
          } else text = await res.text()
          if (controller.signal.aborted) return
          const elapsed = performance.now() - start
          output.textContent = res.status + ' · ' + ms(elapsed)
          result.replaceChildren()
          if (id === 'api') {
            result.textContent = JSON.stringify(JSON.parse(text), null, 2)
          } else if (id === 'cache') {
            times.push([res.headers.get('X-Cache') || 'ไม่มี header', elapsed])
            const max = Math.max(...times.map((t) => t[1]))
            times.forEach(([state, time], index) => metric(index + 1 + ' · ' + state, time, max))
          } else {
            const doc = new DOMParser().parseFromString(text, 'text/html')
            const title = document.createElement('strong')
            if (id === 'stream') {
              title.textContent = doc.querySelector(
                '[data-kitsune-stream-result] .card p, main .card p',
              ).textContent
              result.append(title)
              if (first !== undefined) metric('โครงหน้า', first, elapsed)
              metric(first !== undefined ? 'ข้อมูลครบ' : 'รับพร้อมกัน', elapsed, elapsed)
            } else if (id === 'static') {
              const cache = res.headers.get('X-Cache')
              const isStatic = cache === 'PRERENDERED'
              title.textContent = isStatic ? 'HTML ที่สร้างไว้ล่วงหน้า' : 'เรนเดอร์เมื่อมีคำขอ'
              result.append(
                title,
                'view.Params["id"] = "' + doc.querySelector('main p').textContent + '"\n',
                isStatic ? 'X-Cache: ' + cache : 'Cache-Control: ' + res.headers.get('Cache-Control'),
              )
            } else {
              title.textContent = doc.querySelector('main h1').textContent
              result.append(
                title,
                Array.from(doc.querySelectorAll('main dd'), (el) => el.textContent).join(' · '),
              )
            }
          }
        }
      } catch {
        if (!controller.signal.aborted) result.textContent = 'รับข้อมูลไม่สำเร็จ ลองอีกครั้งหรือเปิดลิงก์ด้านบน'
      }
    }
    function select(tab) {
      for (const btn of tabs) {
        btn.setAttribute('aria-pressed', btn === tab)
        root.querySelector('#demo-' + btn.dataset.demo).hidden = btn !== tab
      }
      const id = tab.dataset.demo
      run(id, id === 'cache' ? 'SSD' : '42')
    }
    for (const tab of tabs) {
      const id = tab.dataset.demo
      const panel = root.querySelector('#demo-' + id)
      tab.addEventListener(
        'click',
        () => {
          select(tab)
          history.replaceState(history.state, '', '#' + tab.id)
          markPage()
        },
        { signal },
      )
      panel.querySelector('.ks-copy-code').addEventListener(
        'click',
        () => {
          copy(panel.querySelector('code'), panel.querySelector('[role=status]'))
        },
        { signal },
      )
      panel.querySelector('form').addEventListener(
        'submit',
        (event) => {
          event.preventDefault()
          run(id, event.submitter?.value || panel.querySelector('button[type=submit]').value)
        },
        { signal },
      )
    }
    const fromHash = () => Array.from(tabs).find((tab) => '#' + tab.id === location.hash)
    window.addEventListener(
      'hashchange',
      () => {
        const tab = fromHash()
        if (tab) select(tab)
      },
      { signal },
    )
    select(fromHash() || tabs[0])
  }

  function chart(root, signal) {
    const connect = root.querySelector('.ks-connect')
    const status = root.querySelector('.ks-scope output')
    const scope = root.querySelector('.ks-scope')
    const line = scope.querySelector('polyline')
    const fill = scope.querySelector('polygon')
    const point = scope.querySelector('circle')
    let source
    function stop() {
      source?.close()
      source = null
      connect.textContent = 'เปิดสตรีม'
      status.textContent = 'หยุดแล้ว'
    }
    function start() {
      if (source) return
      status.textContent = 'กำลังเชื่อมต่อ'
      connect.textContent = 'หยุดสตรีม'
      const values = []
      const current = new EventSource('/examples/sse/stream')
      source = current
      line.removeAttribute('points')
      fill.removeAttribute('points')
      point.style.display = 'none'
      root.querySelector('.ks-scope strong').textContent = '—'
      current.addEventListener('price', (event) => {
        if (current !== source) return
        values.push((1010 - Number(event.data)) * 7 + 5)
        if (values.length > 30) values.shift()
        root.querySelector('.ks-scope strong').textContent = event.data
        status.textContent = 'เชื่อมต่อแล้ว'
        point.style.display = ''
        const step = 464 / Math.max(4, values.length - 1)
        const end = 8 + (values.length - 1) * step
        const points = values.map((y, i) => 8 + i * step + ',' + y).join(' ')
        line.setAttribute('points', points)
        fill.setAttribute('points', '8,150 ' + points + ' ' + end + ',150')
        point.setAttribute('cx', end)
        point.setAttribute('cy', values.at(-1))
      })
      current.onerror = () => {
        if (current !== source) return
        stop()
        status.textContent = 'เชื่อมต่อไม่สำเร็จ'
      }
    }
    // Keep the example live only while the graph is in view.
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let inView = false
    let enabled = !reduced.matches
    function sync() {
      if (inView && enabled && !document.hidden) start()
      else if (source) stop()
    }
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      sync()
    })
    observer.observe(scope.querySelector('svg'))
    connect.addEventListener(
      'click',
      () => {
        enabled = !source
        if (enabled) start()
        else stop()
      },
      { signal },
    )
    reduced.addEventListener(
      'change',
      () => {
        if (reduced.matches) {
          enabled = false
          sync()
        }
      },
      { signal },
    )
    document.addEventListener('visibilitychange', sync, { signal })
    signal.addEventListener('abort', () => {
      observer.disconnect()
      stop()
    })
    window.addEventListener('pagehide', stop, { signal })
  }

  function markPage() {
    const path = location.pathname.replace(/\/$/, '') || '/'
    const hash = location.hash.startsWith('#try-') ? '#playground' : location.hash
    document.querySelectorAll('.ks-docs nav a, .nav-links a').forEach((link) => {
      const current =
        (path === link.pathname && (!link.hash || link.hash === hash)) ||
        (link.pathname === '/docs' && path.startsWith('/docs/') && link.closest('.nav-links'))
      if (current) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    })
  }
  function setupPage() {
    markPage()
    document.querySelectorAll('.ks-source pre code').forEach(highlight)
  }
  setupPage()
  document.addEventListener('htmx:load', setupPage)
  window.addEventListener('hashchange', markPage)

  customElements.define(
    'kitsune-showcase',
    class extends HTMLElement {
      connectedCallback() {
        this.lifecycle = new AbortController()
        const { signal } = this.lifecycle
        trails(this.querySelector('canvas'), this.querySelector('.ks-motion'), signal)
        playground(this, signal)
        chart(this, signal)
        this.querySelector('.ks-copy').addEventListener(
          'click',
          () => copy(this.querySelector('.ks-copy samp'), this.querySelector('.ks-actions small')),
          { signal },
        )
      }
      disconnectedCallback() {
        this.lifecycle.abort()
      }
    },
  )
})()
