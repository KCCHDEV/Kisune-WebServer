// Markdown → HTML แบบปลอดภัย: escape ข้อความทุกส่วนก่อน แล้วค่อยใส่แท็กที่อนุญาต · ลิงก์รับแค่ http(s)/mailto · รูปรับ http(s)/data:image
// รองรับ: หัวข้อ, ย่อหน้า, ตัวหนา/เอียง/ขีดฆ่า, code (+ไฮไลต์), list ซ้อน/มีเลข/checkbox, ตาราง, quote, เส้นคั่น, ลิงก์, รูป, สูตร KaTeX
;(() => {
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const safeUrl = (u, img) => (/^(https?:|mailto:)/i.test(u) || (img && /^data:image\/(png|jpe?g|gif|webp);/i.test(u)) ? u : '#')

  function math(tex, display) {
    if (!window.katex) return esc(display ? `$$${tex}$$` : `$${tex}$`)
    try { return katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' }) } catch { return esc(tex) }
  }

  // ไฮไลต์โค้ดแบบเบาๆ: comment, string, ตัวเลข, คีย์เวิร์ด (ครอบคลุมภาษาที่ใช้บ่อย)
  const KW = 'abstract|and|as|async|await|break|case|catch|class|const|continue|def|default|defer|del|do|elif|else|enum|except|export|extends|false|final|finally|fn|for|from|func|function|go|if|impl|implements|import|in|interface|is|lambda|let|match|mod|module|mut|new|nil|None|not|null|of|or|package|pass|private|protected|pub|public|raise|return|self|static|struct|super|switch|this|throw|throws|trait|True|true|False|try|type|typeof|undefined|use|val|var|void|where|while|with|yield|SELECT|FROM|WHERE|INSERT|INTO|UPDATE|DELETE|JOIN|LEFT|RIGHT|ON|GROUP|BY|ORDER|LIMIT|CREATE|TABLE|AND|OR|NOT|VALUES|SET'
  const HASH = /^(py|python|sh|bash|zsh|shell|ruby|rb|r|yaml|yml|toml|perl|pl|dockerfile|makefile|ini|conf|powershell|ps1)$/i
  const DASH = /^(sql|lua|hs|haskell)$/i
  function highlight(code, lang) {
    if (/^(text|txt|plain|markdown|md)$/i.test(lang)) return esc(code)
    const cm = HASH.test(lang) ? '#[^\\n]*' : /^(html|xml|svg)$/i.test(lang) ? '<!--[\\s\\S]*?-->' : DASH.test(lang) ? '--[^\\n]*' : '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'
    const re = new RegExp(`(${cm})|("(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`(?:\\\\.|[^\`\\\\])*\`)|\\b(\\d+(?:\\.\\d+)?)\\b|\\b(${KW})\\b`, 'g')
    let out = '', i = 0
    for (const m of code.matchAll(re)) {
      const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : 'k'
      out += esc(code.slice(i, m.index)) + `<span class="t${cls}">${esc(m[0])}</span>`
      i = m.index + m[0].length
    }
    return out + esc(code.slice(i))
  }

  function inline(s) {
    const keep = []
    const put = (html) => `\u0000${keep.push(html) - 1}\u0000`
    s = s
      .replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, __, c) => put(`<code>${esc(c.trim())}</code>`))
      .replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => put(math(t, false)))
      // $x$ แบบ inline: ต้องไม่มีช่องว่างติดเครื่องหมาย และไม่ใช่ตัวเลขตามหลัง (กัน "$5 and $6")
      // \u0E02\u0E36\u0E49\u0E19\u0E15\u0E49\u0E19\u0E14\u0E49\u0E27\u0E22\u0E15\u0E31\u0E27\u0E40\u0E25\u0E02\u0E44\u0E14\u0E49\u0E01\u0E47\u0E15\u0E48\u0E2D\u0E40\u0E21\u0E37\u0E48\u0E2D\u0E44\u0E21\u0E48\u0E21\u0E35\u0E0A\u0E48\u0E2D\u0E07\u0E27\u0E48\u0E32\u0E07\u0E02\u0E49\u0E32\u0E07\u0E43\u0E19 ($4$ \u0E40\u0E1B\u0E47\u0E19\u0E2A\u0E39\u0E15\u0E23 \u0E41\u0E15\u0E48 "$5 and $6" \u0E40\u0E1B\u0E47\u0E19\u0E40\u0E07\u0E34\u0E19)
      .replace(/(^|[^\\$\w])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![\w$])/g, (m, p, t) => (/^\d/.test(t) && /\s/.test(t) ? m : p + put(math(t, false))))
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, a, u) => put(`<a class="ai-img" href="${esc(safeUrl(u, true))}" target="_blank" rel="noopener noreferrer"><img src="${esc(safeUrl(u, true))}" alt="${esc(a)}" loading="lazy" onerror="this.parentNode.remove()">${a ? `<span>${esc(a)}</span>` : ''}</a>`))
      .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, t, u) => put(`<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener noreferrer">${inline(t)}</a>`))
      .replace(/(^|[\s(])(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"*_])/g, (_, p, u) => p + put(`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a>`))
    s = esc(s)
      .replace(/\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*/g, '<b><i>$1</i></b>')
      .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '<b>$2</b>')
      .replace(/(^|[^*\w])\*(?=\S)([^*\n]+?)(?<=\S)\*(?!\*)/g, '$1<i>$2</i>')
      .replace(/(^|[^_\w])_(?=\S)([^_\n]+?)(?<=\S)_(?![_\w])/g, '$1<i>$2</i>')
      .replace(/~~(.+?)~~/g, '<s>$1</s>')
    return s.replace(/\u0000(\d+)\u0000/g, (_, n) => keep[n])
  }

  const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(l) && l.includes('-')
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
  const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
  const HR = /^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/
  const BLOCK = /^(\s*```|\s*~~~|#{1,6}\s|>|\s*\$\$|\s*\\\[)/
  const startsBlock = (l, next) => BLOCK.test(l) || HR.test(l) || LIST.test(l) || (l.includes('|') && isTableSep(next ?? ''))

  function list(L, i) {
    const first = L[i].match(LIST)
    const ind = first[1].length, ordered = /\d/.test(first[2]), start = parseInt(first[2]) || 1
    const items = []
    while (i < L.length) {
      const x = L[i], lm = x.match(LIST)
      if (lm && lm[1].length < ind) break
      if (lm && lm[1].length <= ind + 1) {
        if (/\d/.test(lm[2]) !== ordered) break
        items.push([lm[3]]); i++; continue
      }
      if (!x.trim()) {
        // บรรทัดว่าง: ยังอยู่ใน list ถ้าบรรทัดถัดไปย่อหน้าเข้าไป หรือเป็น item ระดับเดียวกัน
        const nx = L[i + 1] ?? '', nm = nx.match(LIST)
        if ((nm && nm[1].length >= ind && /\d/.test(nm[2]) === ordered) || (nx.trim() && /^\s+/.test(nx) && nx.match(/^\s*/)[0].length > ind)) { items.at(-1).push(''); i++; continue }
        break
      }
      if (/^\s+/.test(x) && x.match(/^\s*/)[0].length > ind) { items.at(-1).push(x.slice(Math.min(x.match(/^\s*/)[0].length, ind + (ordered ? 3 : 2)))); i++; continue }
      if (!startsBlock(x, L[i + 1])) { items.at(-1).push(x); i++; continue } // บรรทัดต่อของ item (lazy continuation)
      break
    }
    const li = items.map((it) => {
      let head = it[0], pre = ''
      const cb = head.match(/^\[([ xX])\]\s+(.*)$/)
      if (cb) { pre = `<input type="checkbox" disabled${cb[1] !== ' ' ? ' checked' : ''}> `; head = cb[2] }
      // บรรทัดต่อที่ไม่ใช่ block รวมเข้ากับหัวข้อ item, ที่เหลือ (list ซ้อน, code ฯลฯ) render เป็น block
      let k = 1
      while (k < it.length && it[k].trim() && !startsBlock(it[k], it[k + 1])) head += '\n' + it[k++]
      const rest = it.slice(k).join('\n')
      return `<li>${pre}${inline(head).replace(/\n/g, '<br>')}${rest.trim() ? block(rest) : ''}</li>`
    }).join('')
    return [ordered ? `<ol${start !== 1 ? ` start="${start}"` : ''}>${li}</ol>` : `<ul>${li}</ul>`, i]
  }

  // {"title","prompt","every":"daily|weekdays|weekly|hourly","time":"08:00","dow":1,"web":true} → การ์ดพร้อมปุ่มสร้าง (chat.js จัดการคลิก)
  const DOW = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์']
  function taskCard(src) {
    let t
    try { t = JSON.parse(src) } catch { return null }
    if (!t || typeof t.title !== 'string' || typeof t.prompt !== 'string') return null
    const every = ['daily', 'weekdays', 'weekly', 'hourly'].includes(t.every) ? t.every : 'daily'
    const time = /^\d{1,2}:\d{2}$/.test(t.time) ? t.time.padStart(5, '0') : '08:00'
    const dow = Number.isInteger(+t.dow) && +t.dow >= 0 && +t.dow <= 6 ? +t.dow : 1
    const when = every === 'hourly' ? `ทุกชั่วโมง นาทีที่ ${time.slice(3)}` : `${{ daily: 'ทุกวัน', weekdays: 'จันทร์–ศุกร์', weekly: 'ทุกวัน' + DOW[dow] }[every]} เวลา ${time} น.`
    const spec = esc(JSON.stringify({ title: t.title.slice(0, 80), prompt: t.prompt.slice(0, 4000), every, time, dow, web: t.web !== false }))
    return `<div class="task-card"><div class="tc-ic"><svg class="i"><use href="/public/icons.svg#clock"/></svg></div><div class="tc-main"><small>งานตามเวลา</small><b>${esc(t.title)}</b><span>${esc(when)}${t.web !== false ? ' · ค้นเว็บ' : ''}</span><p>${esc(t.prompt)}</p></div><button type="button" class="tc-go" data-task-spec="${spec}">สร้างงาน</button></div>`
  }

  function block(src) {
    const L = src.replace(/\r\n?/g, '\n').split('\n')
    let out = '', i = 0
    while (i < L.length) {
      const l = L[i]
      let m
      if (!l.trim()) { i++; continue }
      if ((m = l.match(/^\s*(```+|~~~+)\s*([\w+#.-]*)/))) {
        const fence = m[1], lang = m[2] || '', body = []
        i++
        while (i < L.length && !L[i].trim().startsWith(fence)) body.push(L[i++])
        const closed = i < L.length
        i++ // ข้าม fence ปิด (ระหว่างสตรีมอาจยังไม่มี — ไม่เป็นไร)
        // ```chart → กราฟ SVG · ```task → การ์ดชวนสร้างงานตามเวลา (ระหว่าง stream แสดงตัวโหลดแทน JSON ครึ่ง ๆ)
        if (/^(chart|task)$/i.test(lang)) {
          const html = lang.toLowerCase() === 'chart' ? window.renderChart?.(body.join('\n')) : taskCard(body.join('\n'))
          if (html) { out += html; continue }
          if (!closed) { out += `<div class="gen-wait">${lang.toLowerCase() === 'chart' ? 'กำลังวาดกราฟ…' : 'กำลังเตรียมงานตามเวลา…'}</div>`; continue }
        }
        out += `<div class="code"><div class="code-h"><span>${esc(lang || 'code')}</span><span><button type="button" class="cv">เปิดใน Canvas</button><button type="button" class="cp">คัดลอกโค้ด</button></span></div><pre><code>${highlight(body.join('\n'), lang)}</code></pre></div>`
        continue
      }
      if ((m = l.match(/^\s*(\$\$|\\\[)(.*)$/))) {
        const close = m[1] === '$$' ? '$$' : '\\]'
        let body = m[2]
        if (body.includes(close)) { out += `<div class="math">${math(body.slice(0, body.indexOf(close)), true)}</div>`; i++; continue }
        i++
        while (i < L.length && !L[i].includes(close)) body += '\n' + L[i++]
        if (i < L.length) body += '\n' + L[i].slice(0, L[i].indexOf(close))
        i++
        out += `<div class="math">${math(body, true)}</div>`
        continue
      }
      if ((m = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) { out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; i++; continue }
      if (HR.test(l)) { out += '<hr>'; i++; continue }
      if (l.startsWith('>')) {
        const q = []
        while (i < L.length && L[i].startsWith('>')) q.push(L[i++].replace(/^>\s?/, ''))
        out += `<blockquote>${block(q.join('\n'))}</blockquote>`
        continue
      }
      if (l.includes('|') && isTableSep(L[i + 1] ?? '')) {
        const head = cells(l), al = cells(L[i + 1]).map((c) => (c.endsWith(':') ? (c.startsWith(':') ? 'center' : 'right') : 'left'))
        i += 2
        let rows = ''
        while (i < L.length && L[i].includes('|') && L[i].trim()) {
          rows += '<tr>' + cells(L[i++]).map((c, k) => `<td style="text-align:${al[k] || 'left'}">${inline(c)}</td>`).join('') + '</tr>'
        }
        out += `<div class="table"><table><thead><tr>${head.map((c, k) => `<th style="text-align:${al[k] || 'left'}">${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`
        continue
      }
      if (LIST.test(l)) { const [h, n] = list(L, i); out += h; i = n; continue }
      const p = [L[i++]]
      while (i < L.length && L[i].trim() && !startsBlock(L[i], L[i + 1])) p.push(L[i++])
      out += `<p>${inline(p.join('\n')).replace(/\n/g, '<br>')}</p>`
    }
    return out
  }

  window.md = (s) => block(s || '')
  window.escHtml = esc
})()
