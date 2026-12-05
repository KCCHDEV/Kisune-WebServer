// กราฟจากบล็อก ```chart {...}``` ในคำตอบของ AI → SVG (ไม่มี dependency · ผลลัพธ์เหมือนเดิมทุกครั้งที่ render จึงไม่กระพริบตอน stream)
// spec: { type: line|bar|area|scatter|pie|function, title, x: [...], series: [{ name, data: [...] }], xLabel, yLabel,
//         fns: [{ name, expr }], domain: [a, b] }   ← function: expr ใช้ x, + - * / ^, sin cos tan sqrt abs log ln exp, pi e
;(() => {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const COLORS = ['#7c6cf6', '#10a37f', '#f59e0b', '#ef4444', '#3b82f6', '#ec4899', '#14b8a6', '#8b5cf6']

  // ตัวแยกนิพจน์คณิตแบบปลอดภัย (recursive descent) — ห้ามใช้ eval กับข้อความจากโมเดล
  const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, log: Math.log10, ln: Math.log, exp: Math.exp, asin: Math.asin, acos: Math.acos, atan: Math.atan, floor: Math.floor, ceil: Math.ceil }
  function compile(src) {
    const t = String(src).replace(/\s+/g, '').replace(/\*\*/g, '^').match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-z]+|[-+*/^(),]/gi) ?? []
    if (t.join('') !== String(src).replace(/\s+/g, '').replace(/\*\*/g, '^')) throw new Error('นิพจน์มีอักขระที่ไม่รู้จัก')
    let i = 0
    const peek = () => t[i], eat = (v) => (t[i] === v ? (i++, true) : false)
    const expr = () => { let f = term(); for (;;) { if (eat('+')) { const a = f, b = term(); f = (x) => a(x) + b(x) } else if (eat('-')) { const a = f, b = term(); f = (x) => a(x) - b(x) } else return f } }
    const term = () => { let f = unary(); for (;;) { if (eat('*')) { const a = f, b = unary(); f = (x) => a(x) * b(x) } else if (eat('/')) { const a = f, b = unary(); f = (x) => a(x) / b(x) } else if (peek() && /^[a-z(\d.]/i.test(peek())) { const a = f, b = unary(); f = (x) => a(x) * b(x) } else return f } } // 2x, 3sin(x)
    const unary = () => (eat('-') ? ((f) => (x) => -f(x))(unary()) : eat('+') ? unary() : power())
    const power = () => { const b = atom(); if (eat('^')) { const e = unary(); return (x) => Math.pow(b(x), e(x)) } return b }
    const atom = () => {
      const v = t[i++]
      if (v == null) throw new Error('นิพจน์ไม่ครบ')
      if (v === '(') { const f = expr(); if (!eat(')')) throw new Error('วงเล็บไม่ครบ'); return f }
      if (/^[\d.]/.test(v)) { const n = Number(v); return () => n }
      const k = v.toLowerCase()
      if (k === 'x') return (x) => x
      if (k === 'pi') return () => Math.PI
      if (k === 'e') return () => Math.E
      if (FN[k]) { if (!eat('(')) throw new Error(`${k} ต้องมีวงเล็บ`); const a = expr(); if (!eat(')')) throw new Error('วงเล็บไม่ครบ'); return (x) => FN[k](a(x)) }
      throw new Error(`ไม่รู้จัก "${v}"`)
    }
    const f = expr()
    if (i < t.length) throw new Error(`ไม่เข้าใจ "${t[i]}"`)
    return f
  }

  const nice = (v) => { // ตัวเลขแกนอ่านง่าย
    const a = Math.abs(v)
    return a >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : a >= 1e4 ? (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : Number.isInteger(v) ? String(v) : v.toFixed(a < 1 ? 2 : 1)
  }
  function ticks(lo, hi, n = 5) {
    if (lo === hi) { lo -= 1; hi += 1 }
    const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)
    const out = []
    for (let v = Math.floor(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toFixed(10))
    return out
  }

  const W = 600, H = 320, L = 52, R = 16, T = 34, B = 44

  function xy(spec) {
    const series = (spec.series ?? []).map((s, k) => ({ name: s.name ?? `ชุด ${k + 1}`, data: (s.data ?? []).map(Number), color: s.color && /^#[0-9a-f]{3,8}$/i.test(s.color) ? s.color : COLORS[k % COLORS.length] }))
    const n = Math.max(0, ...series.map((s) => s.data.length))
    const labels = spec.x ?? Array.from({ length: n }, (_, i) => i + 1)
    const numX = spec.type === 'scatter' || (spec.type !== 'bar' && labels.every((v) => typeof v === 'number'))
    return { series, labels, numX, n }
  }

  function axes(xt, yt, X, Y, spec, xLabelFn) {
    let g = ''
    for (const v of yt) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="tick" x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(nice(v))}</text>`
    for (const [v, lab] of xt) g += `<text class="tick" x="${X(v)}" y="${H - B + 16}" text-anchor="middle">${esc(xLabelFn ? xLabelFn(lab) : lab)}</text>`
    if (yt.includes(0)) g += `<line class="zero" x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}"/>`
    if (spec.xLabel) g += `<text class="lab" x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">${esc(spec.xLabel)}</text>`
    if (spec.yLabel) g += `<text class="lab" transform="translate(12 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">${esc(spec.yLabel)}</text>`
    return g
  }

  function cartesian(spec) {
    const { series, labels, numX, n } = xy(spec)
    if (!n) throw new Error('ไม่มีข้อมูล')
    const all = series.flatMap((s) => s.data).filter(Number.isFinite)
    const yt = ticks(Math.min(0, ...all), Math.max(0, ...all))
    const y0 = yt[0], y1 = yt.at(-1)
    const Y = (v) => +(T + (H - T - B) * (1 - (v - y0) / (y1 - y0))).toFixed(1)
    let X, xt
    if (spec.type === 'bar' || !numX) {
      const bw = (W - L - R) / n
      X = (i) => +(L + bw * (i + 0.5)).toFixed(1)
      const every = Math.ceil(n / 10)
      xt = labels.map((v, i) => [i, v]).filter((_, i) => i % every === 0)
      if (spec.type === 'bar') {
        const gw = bw * 0.78, w = gw / series.length
        let g = axes([], yt, X, Y, spec)
        for (const [v, lab] of xt) g += `<text class="tick" x="${X(v)}" y="${H - B + 16}" text-anchor="middle">${esc(lab)}</text>`
        series.forEach((s, k) => s.data.forEach((v, i) => {
          if (!Number.isFinite(v)) return
          const x = X(i) - gw / 2 + w * k, top = Y(Math.max(0, v)), h = Math.abs(Y(v) - Y(0))
          g += `<rect class="bar" x="${x.toFixed(1)}" y="${top}" width="${Math.max(1, w - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${s.color}" style="--i:${i}"><title>${esc(`${labels[i]} · ${s.name}: ${nice(v)}`)}</title></rect>`
        }))
        return g
      }
    } else {
      const xs = labels.map(Number), lo = Math.min(...xs), hi = Math.max(...xs)
      const t2 = ticks(lo, hi, 6)
      X = (v) => +(L + (W - L - R) * ((v - t2[0]) / (t2.at(-1) - t2[0]))).toFixed(1)
      xt = t2.map((v) => [v, nice(v)])
    }
    const px = (i) => (spec.type === 'bar' || !numX ? X(i) : X(Number(labels[i])))
    let g = axes(xt, yt, X, Y, spec)
    series.forEach((s) => {
      const pts = s.data.map((v, i) => (Number.isFinite(v) ? [px(i), Y(v), v, i] : null)).filter(Boolean)
      if (spec.type !== 'scatter') {
        const d = pts.map((p, j) => `${j ? 'L' : 'M'}${p[0]} ${p[1]}`).join('')
        if (spec.type === 'area' && pts.length) g += `<path class="area" d="${d}L${pts.at(-1)[0]} ${Y(Math.max(y0, 0))}L${pts[0][0]} ${Y(Math.max(y0, 0))}Z" fill="${s.color}"/>`
        g += `<path class="line" d="${d}" stroke="${s.color}" pathLength="1"/>`
      }
      if (pts.length <= 60 || spec.type === 'scatter') for (const [x, y, v, i] of pts) g += `<circle class="pt" cx="${x}" cy="${y}" r="${spec.type === 'scatter' ? 4.5 : 3.5}" fill="${s.color}"><title>${esc(`${labels[i]} · ${s.name}: ${nice(v)}`)}</title></circle>`
    })
    return g
  }

  function fnPlot(spec) {
    const [a, b] = Array.isArray(spec.domain) && spec.domain.length === 2 ? spec.domain.map(Number) : [-10, 10]
    if (!(b > a)) throw new Error('domain ไม่ถูกต้อง')
    const fns = (spec.fns ?? (spec.expr ? [{ name: spec.expr, expr: spec.expr }] : [])).slice(0, 6)
    if (!fns.length) throw new Error('ไม่มีฟังก์ชัน')
    const N = 240, x = Array.from({ length: N + 1 }, (_, i) => a + ((b - a) * i) / N)
    const series = fns.map((f) => { const fn = compile(f.expr); return { name: f.name ?? f.expr, data: x.map((v) => { const y = fn(v); return Number.isFinite(y) && Math.abs(y) < 1e9 ? y : NaN }) } })
    // ตัดค่าที่พุ่งไปอนันต์ (เช่น tan, 1/x) ไม่ให้แกน y ยืดจนกราฟแบน
    const ys = series.flatMap((s) => s.data).filter(Number.isFinite).sort((p, q) => p - q)
    const lo = ys[Math.floor(ys.length * 0.02)] ?? -1, hi = ys[Math.ceil(ys.length * 0.98) - 1] ?? 1
    for (const s of series) s.data = s.data.map((v) => (v < lo - (hi - lo) || v > hi + (hi - lo) ? NaN : v))
    return cartesian({ ...spec, type: 'line', x: x.map((v) => +v.toFixed(4)), series: series.map((s) => ({ ...s, data: s.data })) })
  }

  function pie(spec) {
    const s = spec.series?.[0] ?? { data: spec.data ?? [] }
    const data = s.data.map(Number), labels = spec.x ?? spec.labels ?? data.map((_, i) => `ส่วน ${i + 1}`)
    const sum = data.reduce((p, v) => p + (v > 0 ? v : 0), 0)
    if (!sum) throw new Error('ไม่มีข้อมูล')
    const cx = 170, cy = (H + T) / 2 - 4, r = 110
    let a0 = -Math.PI / 2, g = ''
    data.forEach((v, i) => {
      if (!(v > 0)) return
      const a1 = a0 + (v / sum) * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0
      const p = (a) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`
      const d = v === sum ? `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0` : `M${cx} ${cy}L${p(a0)}A${r} ${r} 0 ${big} 1 ${p(a1)}Z`
      g += `<path class="slice" d="${d}" fill="${COLORS[i % COLORS.length]}" style="--i:${i}"><title>${esc(`${labels[i]}: ${nice(v)} (${((v / sum) * 100).toFixed(1)}%)`)}</title></path>`
      a0 = a1
    })
    g += `<circle cx="${cx}" cy="${cy}" r="${r * 0.55}" class="hole"/><text class="total" x="${cx}" y="${cy + 6}" text-anchor="middle">${esc(nice(sum))}</text>`
    labels.slice(0, 10).forEach((lab, i) => {
      const y = T + 18 + i * 24
      g += `<rect x="330" y="${y - 10}" width="12" height="12" rx="3" fill="${COLORS[i % COLORS.length]}"/><text class="leg" x="350" y="${y}">${esc(lab)} · ${((Math.max(0, data[i]) / sum) * 100).toFixed(1)}%</text>`
    })
    return g
  }

  window.renderChart = (src) => {
    try {
      const spec = typeof src === 'string' ? JSON.parse(src) : src
      const type = spec.type ?? 'line'
      const body = type === 'pie' || type === 'doughnut' ? pie(spec) : type === 'function' ? fnPlot(spec) : cartesian({ ...spec, type })
      const legend = type !== 'pie' && type !== 'doughnut' && (spec.series?.length > 1 || spec.fns?.length > 1)
        ? `<div class="chart-leg">${(type === 'function' ? spec.fns : spec.series).map((s, k) => `<span><i style="background:${COLORS[k % COLORS.length]}"></i>${esc(s.name ?? s.expr ?? `ชุด ${k + 1}`)}</span>`).join('')}</div>`
        : ''
      return `<figure class="chart" data-type="${esc(type)}">${spec.title ? `<figcaption>${esc(spec.title)}</figcaption>` : ''}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.title ?? 'กราฟ')}">${body}</svg>${legend}</figure>`
    } catch (e) {
      return null // JSON ยังมาไม่ครบ (กำลัง stream) หรือ spec ผิด → ให้ md.js แสดงเป็นโค้ดแทน
    }
  }
  window.compileExpr = compile
})()
