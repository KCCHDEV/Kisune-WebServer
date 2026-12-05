// แอพแชท (ใช้คนเดียว) — ข้อมูลเก็บที่เซิร์ฟเวอร์ (SQLite) ผ่าน /api/chats, /api/settings
// ข้อความในแชทเป็น tree: แก้ข้อความ/ตอบใหม่ = แตกกิ่งใหม่ สลับดูได้ด้วยปุ่ม ‹ 1/2 ›
;(() => {
  const $ = (s, el = document) => el.querySelector(s)
  const esc = window.escHtml
  const ic = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="/public/icons.svg#${n}"/></svg>`
  // แทน innerHTML เฉพาะเมื่อเนื้อหาเปลี่ยนจริง — ไม่งั้นแอนิเมชันเล่นซ้ำทุกเฟรมระหว่างสตรีม (กะพริบ)
  const setHtml = (el, html) => { if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html } }
  const uid = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)

  const S = {
    settings: {}, models: [], chats: [], chat: null, temp: false, imgMode: false,
    files: [], ctrl: null, archived: false, busy: false, toolsOn: localStorage.tools !== "0", think: localStorage.think === "1",
    spaces: [], // Projects + GPTs
  }

  // ───────────── API ─────────────
  async function api(path, opts = {}) {
    const r = await fetch(path, {
      ...opts,
      headers: opts.body ? { 'content-type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error?.message || j.message || `HTTP ${r.status}`)
    return j
  }

  function toast(msg) {
    const t = $('#toast')
    t.textContent = msg
    t.classList.add('show')
    clearTimeout(toast.t)
    toast.t = setTimeout(() => t.classList.remove('show'), 2500)
  }

  // ───────────── tree ─────────────
  const kids = (c, pid) => c.messages.filter((n) => n.parent === pid)
  function path(c) {
    const out = []
    if (!c) return out
    let pid = 'root'
    for (;;) {
      const ks = kids(c, pid)
      if (!ks.length) return out
      const parent = c.messages.find((n) => n.id === pid)
      const n = ks.find((k) => k.id === parent?.active) ?? ks.at(-1)
      out.push(n)
      pid = n.id
    }
  }
  const leaf = (c) => path(c).at(-1)?.id ?? 'root'
  const node = (id) => S.chat.messages.find((n) => n.id === id)
  function addNode(n) {
    S.chat.messages.push(n)
    const p = node(n.parent)
    if (p) p.active = n.id
  }
  function newChatObj() {
    return { id: null, title: 'แชทใหม่', pinned: false, archived: false, messages: [{ id: 'root', role: 'root' }] }
  }

  // ข้อความในรูปแบบ OpenAI: ไฟล์ข้อความต่อท้ายเนื้อหา, รูปเป็น image_url
  function toApi(nodes) {
    return nodes.filter((n) => n.content || n.files?.length).map((n) => {
      if (n.role !== 'user' || !n.files?.length) return { role: n.role, content: n.content }
      let text = n.content
      for (const f of n.files) if (f.text != null) text += `\n\n--- ไฟล์: ${f.name} ---\n\`\`\`\n${f.text}\n\`\`\``
      const imgs = n.files.filter((f) => f.dataUrl)
      if (!imgs.length) return { role: 'user', content: text }
      return { role: 'user', content: [{ type: 'text', text: text || ' ' }, ...imgs.map((f) => ({ type: 'image_url', image_url: { url: f.dataUrl } }))] }
    })
  }

  // ───────────── บันทึก ─────────────
  async function save() {
    const c = S.chat
    if (S.temp || !c) return
    S.saving = (S.saving || 0) + 1
    try {
      if (!c.id) {
        const r = await api('/api/chats', { method: 'POST', body: { title: c.title, messages: c.messages, space: c.space ?? undefined } })
        c.id = r.id
        history.replaceState(null, '', `/c/${c.id}`)
      } else await api(`/api/chats/${c.id}`, { method: 'PUT', body: { messages: c.messages } })
      loadChats()
    } catch (e) { toast('บันทึกไม่สำเร็จ: ' + e.message) } finally { S.saving--; S.savedAt = Date.now() }
  }

  async function autoTitle(c, text) {
    try {
      const { title } = await api('/api/title', { method: 'POST', body: { model: S.settings.model, text: text.slice(0, 2000) } })
      c.title = title
      document.title = title
      if (c.id && !S.temp) { await api(`/api/chats/${c.id}`, { method: 'PUT', body: { title } }); loadChats() }
    } catch {}
  }

  // ───────────── sidebar ─────────────
  async function loadChats() {
    const q = $('#search').value.trim()
    try { S.chats = await api(`/api/chats?q=${encodeURIComponent(q)}${S.archived ? '&archived=1' : ''}`) } catch (e) { return toast(e.message) }
    renderList()
  }

  function group(c) {
    if (c.pinned) return 'ปักหมุด'
    const d = new Date(c.updated), now = new Date()
    const days = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5)
    if (days <= 0) return 'วันนี้'
    if (days === 1) return 'เมื่อวาน'
    if (days < 7) return '7 วันที่ผ่านมา'
    if (days < 30) return '30 วันที่ผ่านมา'
    return d.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })
  }

  function chatRow(c, cls = '') {
    const sp = c.space && spaceById(c.space)
    const badge = sp?.kind === 'gpt' ? avatar(sp, 'xs') : ''
    return `<div class="item${c.id === S.chat?.id ? ' on' : ''}${cls}" data-id="${esc(c.id)}"><a href="/c/${esc(c.id)}">${c.pinned ? ic('pin', 'pin') : ''}${badge}${esc(c.title)}</a><button class="more" data-more="${esc(c.id)}" aria-label="ตัวเลือก">${ic('more')}</button></div>`
  }
  function spacesHtml() {
    const searching = !!$('#search').value.trim()
    if (S.archived || searching) return ''
    const cur = S.chat?.space
    const sec = (kind, title) => {
      const list = S.spaces.filter((x) => x.kind === kind)
      let h = `<div class="grp">${title}<button class="mini" data-new="${kind}" title="สร้าง${kind === 'gpt' ? ' GPT' : 'โปรเจกต์'}ใหม่" aria-label="สร้างใหม่">${ic('plus')}</button></div>`
      for (const sp of list) {
        const open = kind === 'project' && cur === sp.id
        h += `<div class="item space${cur === sp.id ? ' on' : ''}" data-space="${esc(sp.id)}"><a href="#" data-space="${esc(sp.id)}">${avatar(sp, 'sm')}${esc(sp.name)}</a><button class="more" data-space-more="${esc(sp.id)}" aria-label="ตัวเลือก">${ic('more')}</button></div>`
        if (open) h += S.chats.filter((c) => c.space === sp.id).map((c) => chatRow(c, ' sub')).join('')
      }
      if (!list.length) h += `<button class="link ghost-add" data-new="${kind}">${ic('plus')}${kind === 'gpt' ? 'สร้าง GPT ของคุณเอง' : 'สร้างโปรเจกต์แรก'}</button>`
      return h
    }
    return sec('gpt', 'GPTs') + sec('project', 'โปรเจกต์')
  }

  // แชทของงานตามเวลา (รูทีน) แยกไปอยู่แท็บ "รูทีน" ไม่ปนกับประวัติแชทปกติ
  S.view = 'chats'
  const routineIds = () => new Set((S.tasks || []).map((t) => t.chat_id).filter(Boolean))
  function routinesHtml() {
    const rows = S.tasks.map((t) => {
      const sub = `${esc(cronText(t.cron))} · ${t.enabled && t.next_run ? `ถัดไป ${esc(when(t.next_run))}` : 'ปิดอยู่'}${t.last_error ? ' · ไม่สำเร็จ' : ''}`
      const href = t.chat_id ? `/c/${esc(t.chat_id)}` : '#'
      return `<div class="item routine${t.chat_id && t.chat_id === S.chat?.id ? ' on' : ''}${t.enabled ? '' : ' off'}"><a href="${href}" data-routine="${esc(t.id)}">${ic('clock')}<span><b>${esc(t.title)}</b><small class="${t.last_error ? 'danger' : ''}">${sub}</small></span></a></div>`
    }).join('')
    return `<div class="grp">งานตามเวลา<button class="mini" data-act="manage-tasks" title="จัดการงาน" aria-label="จัดการงาน">${ic('plus')}</button></div>` +
      (rows || `<p class="muted pad">ยังไม่มีรูทีน — บอกเนยได้เลย เช่น "สรุปข่าวให้ทุกเช้า 7 โมง" หรือกด + เพื่อเพิ่มเอง</p>`)
  }
  function renderList() {
    const n = S.tasks?.length || 0
    $('#routine-n').hidden = !n; $('#routine-n').textContent = n
    document.querySelectorAll('.side-tabs [data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === S.view)))
    if (S.view === 'routines' && !S.archived) { $('#list').innerHTML = routinesHtml(); return }
    let html = S.archived ? '<div class="grp">แชทที่เก็บถาวร <button class="link" data-act="unarchive-view">กลับ</button></div>' : spacesHtml()
    let last = ''
    const searching = !!$('#search').value.trim()
    // แชทใน project แสดงใต้ project นั้น (ตอนค้นหาแสดงรวมทั้งหมด)
    const rids = routineIds()
    const chats = S.archived || searching ? S.chats : S.chats.filter((c) => spaceById(c.space)?.kind !== 'project' && !rids.has(c.id))
    if (!S.archived && !searching && chats.length) html += '<div class="grp-sep"></div>'
    for (const c of chats) {
      const g = S.archived ? '' : group(c)
      if (g !== last) { html += `<div class="grp">${esc(g)}</div>`; last = g }
      html += chatRow(c)
    }
    if (!chats.length) html += `<p class="muted pad">${$('#search').value ? 'ไม่พบแชท' : 'ยังไม่มีแชท'}</p>`
    $('#list').innerHTML = html
    if (S.chat && !path(S.chat).length) renderSpaceHome() // รายการแชทในหน้าโปรเจกต์
  }

  function chatMenu(id, x, y) {
    closeMenu()
    const c = S.chats.find((c) => c.id === id)
    const m = document.createElement('div')
    m.className = 'menu'
    m.innerHTML = [
      ['rename', ic('pencil') + 'เปลี่ยนชื่อ'],
      ['pin', ic('pin') + (c.pinned ? 'เลิกปักหมุด' : 'ปักหมุด')],
      ['archive', ic('archive') + (c.archived ? 'เลิกเก็บถาวร' : 'เก็บถาวร')],
      ['move', ic('move') + 'ย้ายไปโปรเจกต์…'],
      ['export', ic('upload') + 'ส่งออก Markdown'],
      ['delete', ic('trash') + 'ลบ'],
    ].map(([a, t]) => `<button data-act="${a}" class="${a === 'delete' ? 'danger' : ''}">${t}</button>`).join('')
    m.style.left = Math.min(x, innerWidth - 200) + 'px'
    m.style.top = Math.min(y, innerHeight - 220) + 'px'
    m.onclick = async (e) => {
      const a = e.target.closest('button')?.dataset.act
      closeMenu()
      if (!a) return
      if (a === 'move') return moveMenu(c, x, y)
      try {
        if (a === 'rename') {
          const t = prompt('ชื่อแชท', c.title)
          if (t?.trim()) { await api(`/api/chats/${id}`, { method: 'PUT', body: { title: t.trim() } }); if (S.chat?.id === id) S.chat.title = t.trim() }
        }
        if (a === 'pin') await api(`/api/chats/${id}`, { method: 'PUT', body: { pinned: !c.pinned } })
        if (a === 'archive') {
          await api(`/api/chats/${id}`, { method: 'PUT', body: { archived: !c.archived } })
          if (S.chat?.id === id && !c.archived) newChat()
        }
        if (a === 'export') exportMd(await api(`/api/chats/${id}`))
        if (a === 'delete' && confirm(`ลบแชท "${c.title}"? กู้คืนไม่ได้`)) {
          await api(`/api/chats/${id}`, { method: 'DELETE' })
          if (S.chat?.id === id) newChat()
        }
      } catch (err) { toast(err.message) }
      loadChats()
    }
    document.body.append(m)
  }
  const closeMenu = () => document.querySelectorAll('.menu').forEach((m) => m.remove())

  // ───────────── เปิด/สร้างแชท ─────────────
  function newChat(push = true, space = null) {
    stop()
    S.chat = newChatObj()
    S.chat.space = space?.id ?? null
    S.files = []
    renderFiles()
    if (push && location.pathname !== '/') history.pushState(null, '', '/')
    document.title = space ? space.name : 'Chat'
    syncCanvas()
    render()
    renderList()
    syncSpaceUi()
    closeSide()
    $('#input').focus()
  }

  async function openChat(id, push = true) {
    stop()
    try {
      const c = await api(`/api/chats/${encodeURIComponent(id)}`)
      if (!c.messages.some((n) => n.id === 'root')) c.messages.unshift({ id: 'root', role: 'root' })
      S.chat = c
      S.temp = false
      $('#temp').setAttribute('aria-pressed', 'false')
      document.title = c.title
      if (push) history.pushState(null, '', `/c/${c.id}`)
    } catch (e) {
      toast(e.message)
      return newChat()
    }
    syncCanvas()
    render(true)
    renderList()
    syncSpaceUi()
    closeSide()
  }

  function route() {
    const m = location.pathname.match(/^\/c\/([\w-]+)/)
    m ? openChat(m[1], false) : newChat(false)
  }

  // ───────────── render ข้อความ ─────────────
  let nearBottom = true
  const scroller = () => $('#scroller')
  const toBottom = (force) => { if (force || nearBottom) scroller().scrollTop = scroller().scrollHeight }

  function render(scroll) {
    const nodes = path(S.chat)
    $('#empty').hidden = nodes.length > 0
    if (!nodes.length) renderSpaceHome()
    $('#msgs').innerHTML = ''
    for (const n of nodes) $('#msgs').append(msgEl(n))
    if (scroll !== false) toBottom(true)
    scheduleCtx()
  }

  function versions(n) {
    const sib = kids(S.chat, n.parent).filter((k) => k.role === n.role)
    return { sib, i: sib.indexOf(n) }
  }

  const shownMsg = new Map()
  const toolSeen = new Set()
  const seenTool = (id, i) => { const k = id + ':' + i; if (toolSeen.has(k)) return true; toolSeen.add(k); return false }
  function msgEl(n) {
    const d = document.createElement('div')
    d.className = `m ${n.role}`
    d.dataset.id = n.id
    // แอนิเมชันเฉพาะข้อความที่เพิ่งโผล่ · ถูกวาดใหม่ระหว่างเล่น = เล่นต่อจากจุดเดิม (delay ติดลบ) ไม่เริ่มใหม่จนกะพริบ
    if (!shownMsg.has(n.id)) shownMsg.set(n.id, performance.now())
    const age = performance.now() - shownMsg.get(n.id)
    if (age < 400) { d.classList.add('enter'); d.style.animationDelay = `-${age}ms` }
    const { sib, i } = versions(n)
    const nav = sib.length > 1
      ? `<span class="ver"><button data-act="prev" ${i === 0 ? 'disabled' : ''} aria-label="ก่อนหน้า">‹</button>${i + 1}/${sib.length}<button data-act="next" ${i === sib.length - 1 ? 'disabled' : ''} aria-label="ถัดไป">›</button></span>`
      : ''
    if (n.role === 'user') {
      const files = (n.files ?? []).map((f) => f.dataUrl
        ? `<img class="att" src="${esc(f.dataUrl)}" alt="${esc(f.name)}">`
        : `<span class="file-chip">${ic('file')} ${esc(f.name)}</span>`).join('')
      d.innerHTML = `${files ? `<div class="atts">${files}</div>` : ''}<div class="bubble">${esc(n.content)}</div>
        <div class="acts">${nav}<button data-act="copy" title="คัดลอก">${ic('copy')}</button><button data-act="edit" title="แก้ไข">${ic('pencil')}</button></div>`
    } else {
      const tools = (n.tools ?? []).map((t, i) => `<details class="tool${t.running ? " running" : ""}${seenTool(n.id, i) ? "" : " fresh"}" data-k="${i}"><summary>${t.running ? ic("loader", "spin") : ic(TOOL_ICON[t.name] ?? "terminal")}<span>${esc(toolLabel(t))}</span>${t.ms != null ? `<small>${fmtMs(t.ms)}</small>` : ""}</summary>${t.name === "run_python" || t.name === "run_javascript" ? `<pre class="src">${esc(String(t.args.code ?? ""))}</pre>` : ""}<pre>${esc(String(t.result).slice(0, 4000))}</pre></details>${(t.images ?? []).map((src) => `<img class="plot" src="${esc(src)}" alt="กราฟจาก Python">`).join("")}`).join("")
      const sw = (n.switched ?? []).map((w) => `<div class="switched" title="${esc(w.from)} → ${esc(w.to)}">${ic('zap')}<span><b>${esc(displayName(w.from))}</b> ${esc(w.reason)} — สลับไปใช้ <b>${esc(displayName(w.to))}</b></span></div>`).join('')
      d.innerHTML = `${sw}${tools}${n.reasoning ? `<details class="think"><summary>${ic('brain')}${n.done === false && !n.content ? '<span class="shine">กำลังคิด…</span>' : 'ความคิด'}</summary><div class="body">${md(n.reasoning)}</div></details>` : ''}
        <div class="body${n.done === false && n.content ? ' streaming' : ''}">${shownText(n) ? md(shownText(n)) : n.error ? '' : '<span class="dots"><i></i><i></i><i></i></span>'}</div>
        ${n.error ? `<div class="err">${ic('alert')}<span>${esc(n.error)}</span></div>` : ''}
        <div class="acts">${nav}<button data-act="copy" title="คัดลอก">${ic('copy')}</button><button data-act="regen" title="ตอบใหม่">${ic('redo')}</button><button data-act="canvas" title="เปิดใน Canvas">${ic('file-code')}</button><button data-act="good" title="คำตอบดี" aria-pressed="${n.rating === 1}">${ic('thumb-up')}</button><button data-act="bad" title="คำตอบไม่ดี" aria-pressed="${n.rating === -1}">${ic('thumb-down')}</button>${n.truncated ? `<button data-act="continue" title="ทำต่อ">${ic('play')} ทำต่อ</button>` : ''}${n.model ? `<span class="muted small">${n.research ? '<b class="dr">Deep research</b> · ' : ''}<span title="${esc(n.served || n.model)}">${esc(n.served ? modelTag(n.served) : n.model)}</span>${n.usage ? ` · ${fmtNum(n.usage.out)} tok` : ''}</span>` : ''}</div>`
    }
    markTaskCards(d)
    return d
  }
  const shownText = (n) => (n.done === false && n.view != null ? n.view : n.content)
  // การ์ด ```task ที่สร้างไปแล้ว → ปุ่มเป็น "สร้างแล้ว" (กันกดซ้ำเมื่อเปิดแชทใหม่)
  function markTaskCards(root) {
    for (const b of root.querySelectorAll('.tc-go[data-task-spec]')) {
      let t
      try { t = JSON.parse(b.dataset.taskSpec) } catch { continue }
      if (S.tasks?.some((x) => x.title === t.title && x.prompt === t.prompt)) { b.disabled = true; b.classList.add('done'); b.textContent = 'สร้างแล้ว' }
    }
  }

  const TOOL_ICON = { image_search: "image", web_search: "search", fetch_url: "globe", run_javascript: "code", run_python: "terminal" }
  // ชื่อโมเดลจริง: จาก /api/model-stats (ชื่อ + ช่องทาง) ไม่มีก็แปลง id ให้อ่านง่าย
  S.mstats = {}
  const prettyModel = (m) => m.replace(/^[\w-]+\//, '').split('-').map((w) => (/^(gpt|ai|oss)$/i.test(w) ? w.toUpperCase() : w[0]?.toUpperCase() + w.slice(1))).join(' ')
  const famOf = (m) => (/gemini|gemma/i.test(m) ? 'Gemini' : /gpt|codex/i.test(m) ? 'ChatGPT' : /claude/i.test(m) ? 'Claude' : '')
  const modelInfo = (id) => {
    const k = (id || '').replace(/^[\w-]+\//, '')
    return S.mstats[k] ?? { model: k, name: prettyModel(k || '-'), family: famOf(k), via: '' }
  }
  // โมเดลสำรองเมื่อตัวที่ใช้ล้ม: combo อัตโนมัติก่อน แล้วค่อยโมเดลที่อัตราสำเร็จสูง (ข้ามตัวที่ลองแล้ว/อัตราต่ำ)
  function nextModel(tried) {
    const ok = (id) => S.models?.includes(id) && !tried.has(id) && (rateOf(id) ?? 100) >= 60
    const combos = ['auto', 'auto/best-fast', 'auto/gpt', 'gpt-stack', ...(S.chatModels ?? []).filter((m) => m.owned_by === 'combo').map((m) => m.id)]
    const models = (S.chatModels ?? []).filter((m) => m.owned_by !== 'combo').map((m) => m.id).filter((id) => (rateOf(id) ?? 0) >= 90)
    return [...combos, ...models].find(ok) ?? null
  }
  const whyFailed = (e) => e.status === 429 || /rate|limit|quota|exhaust|too many|cooldown/i.test(e.message) ? 'ติดขีดจำกัด' : e.status === 404 || /not found|unknown model|unsupported/i.test(e.message) ? 'ใช้ไม่ได้ตอนนี้' : e.status >= 500 || /unavailable|overload|timeout|skipped/i.test(e.message) ? 'ไม่ตอบสนอง' : 'ผิดพลาด'
  const modelTag = (id) => { const m = modelInfo(id); return m.name + (m.via ? ' · ' + m.via : '') }
  async function loadModelStats() {
    try { S.mstats = Object.fromEntries((await api('/api/model-stats')).map((m) => [m.model, m])) } catch {}
  }
  // ความเร็วที่วัดเองในเครื่องนี้ ต่อโมเดลจริง (เก็บ 20 ครั้งล่าสุด)
  const perf = () => { try { return JSON.parse(localStorage.perf || '{}') } catch { return {} } }
  function recordPerf(a) {
    if (!a.served || !a.tps) return
    const p = perf(), k = a.served.replace(/^[\w-]+\//, '')
    p[k] = [...(p[k] ?? []), [Math.round(a.ttft ?? 0), Math.round(a.tps)]].slice(-20)
    localStorage.perf = JSON.stringify(p)
  }
  const fmtMs = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`)
  const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'k' : String(Math.round(n)))
  function toolLabel(t) {
    if (t.name === "web_search") return "ค้นเว็บ: " + (t.args.query ?? "")
    if (t.name === "image_search") return "หารูป: " + (t.args.query ?? "")
    if (t.name === "fetch_url") return "อ่านเว็บ: " + (t.args.url ?? "")
    if (t.name === "run_javascript") return "รันโค้ด JavaScript"
    if (t.name === "run_python") return t.running ? "กำลังรัน Python… (ครั้งแรกต้องโหลดตัว Python สักครู่)" : "รันโค้ด Python"
    return t.name
  }

  function updateNode(n) {
    const el = $(`.m[data-id="${CSS.escape(n.id)}"]`)
    if (!el) return
    const open = [...el.querySelectorAll('details[open]')].map((d) => (d.classList.contains('think') ? 'think' : d.dataset.k))
    const fresh = msgEl(n)
    for (const k of open) (k === 'think' ? $('details.think', fresh) : $(`details.tool[data-k="${k}"]`, fresh))?.setAttribute('open', '')
    el.replaceWith(fresh)
    scheduleCtx()
  }

  // ───────────── ส่ง / สตรีม ─────────────
  function setBusy(b) {
    S.busy = b
    const btn = $('#send')
    btn.innerHTML = ic(b ? 'stop' : 'up')
    $('#live').hidden = !b
    btn.setAttribute('aria-label', b ? 'หยุด' : 'ส่ง')
    btn.classList.toggle('stop', b)
  }
  function stop() { S.ctrl?.abort(); S.ctrl = null }

  async function send(text) {
    text = text.trim()
    if (S.busy || (!text && !S.files.length)) return
    if (S.files.some((f) => f.pending)) return toast('รออ่านไฟล์ให้เสร็จก่อนนะ')
    const c = S.chat
    const first = path(c).length === 0
    const u = { id: uid(), parent: leaf(c), role: 'user', content: text, files: S.files.length ? S.files : undefined, ts: Date.now() }
    addNode(u)
    S.files = []
    renderFiles()
    rememberIfAsked(text)
    render()
    if (S.imgMode) await genImage(u)
    else await generate(u)
    if (first) autoTitle(c, text || u.files?.[0]?.name || 'แชทใหม่')
  }

  // หนึ่งคำตอบอาจมีหลายรอบ: โมเดลเรียกเครื่องมือ (ค้นเว็บ/อ่านเว็บ/รันโค้ด) → ส่งผลกลับ → ตอบต่อ (สูงสุด 8 รอบ)
  async function generate(parent, cont) {
    const c = S.chat
    const a = cont ?? { id: uid(), parent: parent.id, role: "assistant", content: "", model: S.settings.model, ts: Date.now(), done: false, research: S.research || undefined }
    if (!cont) { addNode(a); if (S.research) setResearch(false) } // Deep research ใช้ครั้งเดียวต่อข้อความ
    a.done = false
    delete a.error
    delete a.truncated
    const t0 = performance.now()
    let tFirst = 0
    const usage = { in: 0, out: 0, ctx: 0 }
    if (!cont) a.tools = []
    render()
    setBusy(true)
    S.ctrl = new AbortController()
    let history = toApi(path(c).slice(0, path(c).indexOf(a)))
    if (cont) history = [...history, { role: "assistant", content: a.content }, { role: "user", content: "ทำต่อจากที่ค้างไว้ โดยไม่ต้องพูดซ้ำ" }]
    let raf = 0
    // เอฟเฟกต์พิมพ์: แสดงข้อความตามหลังของจริงทีละนิด (ยิ่งค้างเยอะยิ่งเร่ง) ปิดได้ในการตั้งค่า
    const typing = PREF.typing() && !matchMedia('(prefers-reduced-motion: reduce)').matches
    let shown = cont ? a.content.length : 0
    const paint = () => {
      raf = 0
      if (typing) {
        const back = a.content.length - shown
        if (back > 0) shown += Math.max(1, Math.ceil(back / 14))
        a.view = a.content.slice(0, shown)
      }
      updateNode(a)
      toBottom()
      if (typing && shown < a.content.length) raf = requestAnimationFrame(paint)
    }
    let useTools = (S.toolsOn || a.research) && !!window.chatTools
    const extra = []
    const tried = new Set([a.model || S.settings.model])
    for (;;) try { // วนลองใหม่เมื่อสลับโมเดล (ติดขีดจำกัด/โมเดลล่ม) ก่อนได้คำตอบแม้แต่ตัวเดียว
      for (let round = 0; round < (a.research ? 24 : 8); round++) {
        const body = { model: a.model || S.settings.model, messages: [...history, ...extra], space: c.space ?? undefined, effort: S.think ? 'high' : undefined, research: a.research || undefined }
        if (useTools) body.tools = chatTools.defs
        const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: S.ctrl.signal })
        if (!r.ok) {
          const j = await r.json().catch(() => ({}))
          // โมเดลบางตัวไม่รองรับ tools → ลองใหม่แบบไม่มีเครื่องมือ
          if (useTools && r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 402 && r.status !== 429) { useTools = false; round--; continue }
          throw Object.assign(new Error(j.error?.message || j.message || `HTTP ${r.status}`), { status: r.status })
        }
        const calls = []
        let roundText = ""
        const rd = r.body.getReader(), dec = new TextDecoder()
        let buf = "", sep = cont && round === 0 ? "" : null
        if (round > 0 && a.content && !a.content.endsWith("\n")) a.content += "\n\n"
        for (;;) {
          const { done, value } = await rd.read()
          if (done) break
          buf += dec.decode(value, { stream: true })
          const lines = buf.split("\n")
          buf = lines.pop()
          for (const l of lines) {
            if (!l.startsWith("data:")) continue
            const data = l.slice(5).trim()
            if (data === "[DONE]") continue
            let j
            try { j = JSON.parse(data) } catch { continue }
            if (j.error) throw new Error(j.error.message || JSON.stringify(j.error))
            if (j.model && j.choices?.length && j.model !== 'keepalive') a.served = j.model // โมเดลที่ router เลือกจริง (เช่น auto/* → gemini-…)
            if (j.usage) { usage.in += j.usage.prompt_tokens ?? 0; usage.out += j.usage.completion_tokens ?? 0; usage.ctx = j.usage.total_tokens ?? (j.usage.prompt_tokens ?? 0) + (j.usage.completion_tokens ?? 0); a.usage = { ...usage } }
            const ch = j.choices?.[0]
            const dl = ch?.delta ?? {}
            const think = dl.reasoning_content ?? dl.reasoning
            if (think) a.reasoning = (a.reasoning ?? "") + think
            if ((think || dl.content) && !tFirst) tFirst = performance.now()
            if (dl.content) {
              if (sep === "") { sep = null; a.content += " " } // ต่อจากที่ค้าง
              a.content += dl.content
              roundText += dl.content
            }
            for (const tc of dl.tool_calls ?? []) {
              const k = tc.index ?? calls.length
              calls[k] ??= { id: tc.id, type: "function", function: { name: "", arguments: "" } }
              if (tc.id) calls[k].id = tc.id
              if (tc.function?.name) calls[k].function.name += tc.function.name
              if (tc.function?.arguments) calls[k].function.arguments += tc.function.arguments
            }
            if (ch?.finish_reason === "length") a.truncated = true
          }
          if (!raf) raf = requestAnimationFrame(paint)
        }
        const real = calls.filter(Boolean)
        if (!real.length) break
        extra.push({ role: "assistant", content: roundText || null, tool_calls: real })
        for (const call of real) {
          let args = {}
          try { args = JSON.parse(call.function.arguments || "{}") } catch {}
          const step = { name: call.function.name, args, result: "", running: true, ts: Date.now() }
          a.tools.push(step)
          updateNode(a)
          const files = path(c).flatMap((n) => n.files ?? [])
          const res = await chatTools.run(call.function.name, args, S.ctrl.signal, { files })
          step.result = typeof res === "string" ? res : res.text
          if (res.images?.length) step.images = res.images
          const toModel = step.images ? step.result + `\n[สร้างรูป/กราฟ ${step.images.length} รูป แสดงให้ผู้ใช้เห็นแล้ว]` : step.result
          step.running = false
          step.ms = Date.now() - step.ts
          updateNode(a)
          extra.push({ role: "tool", tool_call_id: call.id, content: toModel.slice(0, 30000) })
        }
      }
      break
    } catch (e) {
      if (e.name === "AbortError") break
      const nx = !a.content && !a.tools?.length && e.status !== 401 && (a.switched?.length ?? 0) < 3 ? nextModel(tried) : null
      if (!nx) { a.error = e.message; break }
      a.switched = [...(a.switched ?? []), { from: a.model || S.settings.model, to: nx, reason: whyFailed(e) }]
      tried.add(nx)
      a.model = nx
      delete a.served; delete a.reasoning; delete a.usage
      usage.in = usage.out = usage.ctx = 0
      toast(`${displayName(a.switched.at(-1).from)} ${a.switched.at(-1).reason} → สลับไป ${displayName(nx)}`)
      updateNode(a)
    }
    for (const t of a.tools ?? []) t.running = false
    cancelAnimationFrame(raf)
    // ให้ตัวพิมพ์ไล่ทันข้อความจริงก่อนจบ (เร็วขึ้น ไม่เกิน ~0.6 วิ) — ถ้ากดหยุดก็แสดงทั้งหมดทันที
    if (typing && S.ctrl && !S.ctrl.signal.aborted) {
      await new Promise((res) => {
        const f = () => {
          if (shown >= a.content.length) return res()
          shown += Math.max(3, Math.ceil((a.content.length - shown) / 6))
          a.view = a.content.slice(0, shown)
          updateNode(a)
          toBottom()
          requestAnimationFrame(f)
        }
        f()
      })
    }
    delete a.view
    a.ms = performance.now() - t0
    if (tFirst) a.ttft = tFirst - t0
    if (tFirst && a.usage?.out) a.tps = a.usage.out / Math.max(0.05, (performance.now() - tFirst) / 1000)
    a.done = true
    recordPerf(a)
    loadModelStats().then(scheduleCtx)
    S.ctrl = null
    setBusy(false)
    updateNode(a)
    toBottom()
    await save()
  }

  async function genImage(u) {
    const a = { id: uid(), parent: u.id, role: 'assistant', content: '', model: S.settings.imageModel, image: true, ts: Date.now() }
    addNode(a)
    render()
    setBusy(true)
    try {
      const { url } = await api('/api/image', { method: 'POST', body: { prompt: u.content } })
      a.content = `![${u.content.slice(0, 80).replace(/[\[\]]/g, '')}](${url})`
    } catch (e) { a.error = e.message }
    setBusy(false)
    updateNode(a)
    toBottom(true)
    await save()
  }

  // "จำไว้ว่า …" / "remember that …" → เพิ่มลงความจำ (ใช้ข้ามทุกแชท)
  async function rememberIfAsked(text) {
    const m = text.match(/^(?:ช่วย)?(?:จำไว้(?:ว่า|นะ(?:ว่า)?)?|remember(?: that)?)[\s:,]+([\s\S]{3,500})$/i)
    if (!m) return
    const memory = [S.settings.memory, '- ' + m[1].trim()].filter(Boolean).join('\n')
    try { S.settings = await api('/api/settings', { method: 'PUT', body: { memory } }); toast('อัปเดตความจำแล้ว') } catch {}
  }

  // ───────────── action บนข้อความ ─────────────
  function plain(n) { return n.content }

  $('#msgs').addEventListener('click', async (e) => {
    const tc = e.target.closest('.tc-go[data-task-spec]')
    if (tc && !tc.disabled) {
      const t = JSON.parse(tc.dataset.taskSpec)
      const [h, m] = t.time.split(':').map(Number)
      const cron = { daily: `${m} ${h} * * *`, weekdays: `${m} ${h} * * 1-5`, weekly: `${m} ${h} * * ${t.dow}`, hourly: `${m} * * * *` }[t.every]
      tc.disabled = true
      tc.innerHTML = ic('loader', 'spin')
      try {
        await api('/api/tasks', { method: 'POST', body: { title: t.title, prompt: t.prompt, cron, web: t.web, model: S.settings.model } })
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission()
        await loadTasks()
        tc.classList.add('done')
        tc.textContent = 'สร้างแล้ว'
        toast(`สร้างงาน "${t.title}" แล้ว · ${cronText(cron)}`)
      } catch (err) { tc.disabled = false; tc.textContent = 'สร้างงาน'; toast(err.message) }
      return
    }
    const cv = e.target.closest('.cv')
    if (cv) {
      const box = cv.closest('.code')
      return openCanvas({ title: 'โค้ด', lang: box.querySelector('.code-h span').textContent, text: box.querySelector('code').textContent })
    }
    const cp = e.target.closest('.cp')
    if (cp) {
      await navigator.clipboard.writeText(cp.closest('.code').querySelector('code').textContent)
      cp.textContent = 'คัดลอกแล้ว'
      setTimeout(() => (cp.textContent = 'คัดลอกโค้ด'), 1500)
      return
    }
    const btn = e.target.closest('[data-act]')
    if (!btn) return
    const n = node(btn.closest('.m').dataset.id)
    const act = btn.dataset.act
    if (act === 'copy') { await navigator.clipboard.writeText(plain(n)); toast('คัดลอกแล้ว') }
    if (act === 'good' || act === 'bad') {
      const v = act === 'good' ? 1 : -1
      n.rating = n.rating === v ? 0 : v
      updateNode(n); save()
      if (n.rating === -1) toast('ขอบคุณ — กด "ตอบใหม่" เพื่อให้ลองตอบอีกครั้ง')
      return
    }
    if (S.busy && act !== 'copy') return toast('รอให้ตอบเสร็จก่อน หรือกดหยุด')
    if (act === 'regen') n.image ? genImage(node(n.parent)) : generate(node(n.parent))
    if (act === 'continue') generate(null, n)
    if (act === 'prev' || act === 'next') {
      const { sib, i } = versions(n)
      const t = sib[i + (act === 'next' ? 1 : -1)]
      if (t) { node(n.parent).active = t.id; render(false); save() }
    }
    if (act === 'edit') editMsg(n, btn.closest('.m'))
    if (act === 'canvas') openCanvas({ title: S.chat.title, lang: 'markdown', text: n.content })
  })

  function editMsg(n, el) {
    const box = document.createElement('div')
    box.className = 'edit'
    box.innerHTML = `<textarea></textarea><div class="row-end"><button data-x="cancel">ยกเลิก</button><button data-x="ok" class="primary">ส่ง</button></div>`
    const ta = $('textarea', box)
    ta.value = n.content
    el.replaceWith(box)
    ta.style.height = ta.scrollHeight + 'px'
    ta.focus()
    box.onclick = (e) => {
      const x = e.target.dataset.x
      if (x === 'cancel') render(false)
      if (x === 'ok' && ta.value.trim()) {
        const u = { id: uid(), parent: n.parent, role: 'user', content: ta.value.trim(), files: n.files, ts: Date.now() }
        addNode(u)
        render()
        generate(u)
      }
    }
    ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('[data-x=ok]', box).click() } if (e.key === 'Escape') render(false) }
  }

  // ───────────── ไฟล์แนบ ─────────────
  const TEXT_EXT = /\.(txt|md|csv|tsv|json|jsonl|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|c|h|cpp|hpp|cs|php|swift|sh|zsh|bash|sql|ya?ml|toml|ini|env|log|vue|svelte|dart|lua|r|tex)$/i
  // อ่านไฟล์เป็น { name, text } หรือ { name, dataUrl } (รูป) · อ่านไม่ได้ = null พร้อมแจ้งเหตุผล
  async function readFile(f, images = true) {
    if (f.type.startsWith('image/')) {
      if (images) return { name: f.name || 'image.png', dataUrl: await shrink(f) }
      toast(`${f.name}: ไฟล์ความรู้รับเฉพาะเอกสาร/ข้อความ`)
      return null
    }
    if (f.type.startsWith('text/') || TEXT_EXT.test(f.name) || f.type === 'application/json') {
      if (f.size > 1_000_000) { toast(`${f.name} ใหญ่เกิน 1 MB`); return null }
      return { name: f.name, text: await f.text() }
    }
    toast(`กำลังอ่าน ${f.name}…`)
    try {
      const text = await window.extractDoc(f)
      if (text != null) return { name: f.name, text: text.slice(0, 400_000) }
      toast(`ยังไม่รองรับไฟล์ ${f.name} (รับรูป, PDF, Word, PowerPoint และไฟล์ข้อความ/โค้ด)`)
    } catch (e) { toast(`อ่าน ${f.name} ไม่ได้: ${e.message}`) }
    return null
  }
  // แสดงการ์ดทันที (กำลังอ่าน…) แล้วอ่านทุกไฟล์พร้อมกัน — ไม่ต้องรอทีละไฟล์
  async function addFiles(list) {
    const jobs = [...list].map((f) => {
      const slot = { name: f.name || 'ไฟล์', size: f.size, pending: true, kind: f.type.startsWith('image/') ? 'image' : 'doc' }
      if (slot.kind === 'image') slot.preview = URL.createObjectURL(f)
      S.files.push(slot)
      return readFile(f).then((r) => {
        const i = S.files.indexOf(slot)
        if (slot.preview) URL.revokeObjectURL(slot.preview)
        if (i < 0) return // ผู้ใช้กดเอาออกระหว่างอ่าน
        if (r) S.files[i] = { ...r, size: f.size }
        else S.files.splice(i, 1)
      }, () => { const i = S.files.indexOf(slot); if (i >= 0) S.files.splice(i, 1) }).finally(renderFiles)
    })
    renderFiles()
    $('#input').focus()
    await Promise.all(jobs)
  }
  // ย่อรูปให้ด้านยาวไม่เกิน 2048px (ขนาดที่โมเดล vision ส่วนใหญ่ใช้จริง) ลดขนาดที่ต้องส่ง/เก็บ
  function shrink(file) {
    return new Promise((res, rej) => {
      const img = new Image()
      img.onload = () => {
        const k = Math.min(1, 2048 / Math.max(img.width, img.height))
        const cv = document.createElement('canvas')
        cv.width = Math.round(img.width * k)
        cv.height = Math.round(img.height * k)
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height)
        URL.revokeObjectURL(img.src)
        res(cv.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9))
      }
      img.onerror = rej
      img.src = URL.createObjectURL(file)
    })
  }
  const fext = (n) => (n.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? 'ไฟล์').toUpperCase()
  const fsize = (b) => (b == null ? '' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`)
  const EXT_COLOR = { PDF: '#ef4444', DOCX: '#3b82f6', DOC: '#3b82f6', PPTX: '#f97316', XLSX: '#16a34a', CSV: '#16a34a', TXT: '#64748b', MD: '#64748b', JSON: '#eab308' }
  function renderFiles() {
    setHtml($('#files'), S.files.map((f, i) => {
      const x = `<button type="button" class="f-x" data-rm="${i}" aria-label="เอาออก">${ic('x')}</button>`
      if (f.dataUrl || f.preview) return `<div class="fcard img${f.pending ? ' pending' : ''}" title="${esc(f.name)}"><img src="${esc(f.dataUrl || f.preview)}" alt="">${f.pending ? `<span class="f-spin">${ic('loader', 'spin')}</span>` : ''}${x}</div>`
      const e = fext(f.name)
      return `<div class="fcard doc${f.pending ? ' pending' : ''}" title="${esc(f.name)}"><span class="f-ic" style="background:${EXT_COLOR[e] ?? 'var(--accent)'}">${f.pending ? ic('loader', 'spin') : ic('file')}</span><span class="f-t"><b>${esc(f.name)}</b><small>${f.pending ? 'กำลังอ่าน…' : `${e}${f.size ? ' · ' + fsize(f.size) : ''}${f.text ? ' · ' + fmtNum(estTok(f.text)) + ' tokens' : ''}`}</small></span>${x}</div>`
    }).join(''))
    $('.box').classList.toggle('has-files', S.files.length > 0)
    scheduleCtx()
  }
  $('#files').onclick = (e) => { const i = e.target.closest('[data-rm]')?.dataset.rm; if (i != null) { S.files.splice(+i, 1); renderFiles() } }
  $('#file').onchange = $('#cam').onchange = (e) => { addFiles([...e.target.files]); e.target.value = '' }
  $('#input').addEventListener('paste', (e) => {
    const fs = [...e.clipboardData.files]
    if (fs.length) { e.preventDefault(); addFiles(fs); return }
    // วางข้อความยาวมาก → แนบเป็นไฟล์แทน (ช่องพิมพ์ไม่รก แบบ ChatGPT)
    const t = e.clipboardData.getData('text/plain')
    if (t.length > 5000) { e.preventDefault(); addFiles([new File([t], `ข้อความที่วาง ${S.files.length + 1}.txt`, { type: 'text/plain' })]); toast('ข้อความยาว แนบเป็นไฟล์ให้แล้ว') }
  })

  // ───────────── เมนู + และป้ายโหมดที่เปิดอยู่ ─────────────
  function openPlus(on = $('#plus-menu').hidden) {
    $('#plus-menu').hidden = !on
    $('#plus').setAttribute('aria-expanded', String(on))
  }
  $('#plus').onclick = () => openPlus()
  $('#plus-menu').addEventListener('click', (e) => { if (e.target.closest('button.mi')) setTimeout(() => openPlus(false), 120) })
  $('#plus-menu').addEventListener('change', () => openPlus(false))
  document.addEventListener('click', (e) => { if (!$('#plus-menu').hidden && !e.target.closest('.plus-wrap')) openPlus(false) })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#plus-menu').hidden) openPlus(false) })
  const MODES = [['imgmode', 'sparkles', 'สร้างรูปภาพ'], ['research', 'layers', 'Deep research'], ['think', 'brain', 'คิดนานขึ้น']]
  function renderModes() {
    const on = MODES.filter(([id]) => $('#' + id).getAttribute('aria-pressed') === 'true')
    const off = $('#tools').getAttribute('aria-pressed') !== 'true'
    setHtml($('#modes'), on.map(([id, icon, label]) => `<button type="button" class="mode" data-mode="${id}" title="ปิด ${label}">${ic(icon)}<span>${label}</span>${ic('x')}</button>`).join('')
      + (off ? `<button type="button" class="mode off" data-mode="tools" title="เปิดค้นเว็บอีกครั้ง">${ic('globe')}<span>ปิดค้นเว็บ</span>${ic('x')}</button>` : ''))
  }
  $('#modes').onclick = (e) => { const b = e.target.closest('[data-mode]'); if (b) $('#' + b.dataset.mode).click() }
  new MutationObserver(renderModes).observe($('#plus-menu'), { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] })
  document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drag') })
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drag') })
  document.addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('drag'); addFiles([...e.dataTransfer.files]) })

  // ───────────── ส่งออก/นำเข้า ─────────────
  function download(name, text, type) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type }))
    a.download = name
    a.click()
    URL.revokeObjectURL(a.href)
  }
  function exportMd(c) {
    if (!c.messages.some((n) => n.id === 'root')) c.messages.unshift({ id: 'root', role: 'root' })
    const body = path(c).map((n) => `### ${n.role === 'user' ? 'คุณ' : 'AI'}\n\n${n.content}`).join('\n\n')
    download(`${c.title.replace(/[\\/:*?"<>|]/g, '_')}.md`, `# ${c.title}\n\n${body}\n`, 'text/markdown')
  }

  // ───────────── โมเดล ─────────────
  async function loadModels() {
    try {
      const j = await api('/api/models')
      S.ctxLen = Object.fromEntries((j.data || []).map((m) => [m.id, m.context_length ?? m.max_input_tokens ?? m.top_provider?.context_length]).filter((e) => e[1]))
      const all = (j.data || []).sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id))
      // omnirouter.li: architecture.output_modalities · OmniRoute: output_modalities + type (image/embedding/audio/music — ไม่ใช่โมเดลแชท)
      const out = (m) => m.output_modalities ?? m.architecture?.output_modalities ?? ['text']
      const isImage = (m) => m.type === 'image' || out(m).includes('image')
      S.chatModels = all.filter((m) => !m.type && !isImage(m) && out(m).includes('text'))
      S.imageModels = all.filter(isImage)
      S.models = S.chatModels.map((m) => m.id)
      if (!S.settings.imageModel && S.imageModels.length) {
        S.settings.imageModel = S.imageModels[0].id
        api('/api/settings', { method: 'PUT', body: { imageModel: S.settings.imageModel } }).catch(() => {})
      }
    } catch (e) { toast('โหลดรายชื่อโมเดลไม่ได้: ' + e.message) }
    if (S.models.length && !S.models.includes(S.settings.model)) {
      // โมเดลที่ตั้งไว้หายไป → เลือก router อัตโนมัติก่อน (ตัวแรกตามตัวอักษรอาจใช้งานไม่ได้)
      S.settings.model = ['auto', 'auto/best-fast'].find((m) => S.models.includes(m)) ?? S.models.find((m) => m.startsWith('auto')) ?? S.models[0]
      api('/api/settings', { method: 'PUT', body: { model: S.settings.model } }).catch(() => {})
    }
    api('/api/combos').then((cs) => { S.combos = Object.fromEntries(cs.map((c) => [c.name, c])); if (!$('#model-pop').hidden) renderModelList() }).catch(() => {})
    renderModelBtn()
  }

  // ───────────── ตัวเลือกโมเดล: แท็บ Combo / โมเดล + ค้นหา + อัตราสำเร็จ ─────────────
  const GROUP = { codex: 'ChatGPT (Codex)', gemini: 'Gemini API', antigravity: 'Antigravity (Gemini · Claude)', github: 'GitHub Copilot' }
  const isCombo = (m) => m.owned_by === 'combo'
  const comboOf = (id) => S.combos?.[id] ?? S.combos?.[id.replace(/^auto\//, '')]
  const comboName = (id) => id === 'auto' ? 'Auto (อัตโนมัติ)' : id.replace(/^auto\//, 'Auto · ').replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  const displayName = (id) => { const m = S.chatModels?.find((x) => x.id === id); return !m ? id : isCombo(m) ? comboName(id) : m.name && m.name !== id ? m.name : modelInfo(id).name }
  const FAM_COLOR = { Gemini: '#4285f4', ChatGPT: '#10a37f', Claude: '#d97757' }
  function renderModelBtn() {
    const id = S.settings.model || ''
    $('#model-name').textContent = id ? displayName(id) : 'ไม่มีโมเดล'
    const m = S.chatModels?.find((x) => x.id === id)
    $('#model-dot').style.background = m && isCombo(m) ? 'var(--grad)' : FAM_COLOR[famOf(id)] ?? 'var(--muted)'
    $('#model-btn').title = id
  }
  function rateOf(id) {
    const st = S.mstats[id.replace(/^[\w-]+\//, '')]
    return st && st.n >= 2 ? Math.round((st.ok / st.n) * 100) : null
  }
  function renderModelList() {
    const tab = S.mtab ?? (S.chatModels?.find((x) => x.id === S.settings.model && isCombo(x)) || !S.settings.model ? 'combo' : 'model')
    S.mtab = tab
    for (const b of document.querySelectorAll('.mp-tabs button')) b.classList.toggle('on', b.dataset.mt === tab)
    $('.mp-tabs').dataset.on = tab
    const q = $('#model-q').value.trim().toLowerCase()
    const list = (S.chatModels ?? []).filter((m) => isCombo(m) === (tab === 'combo') && (!q || (m.id + ' ' + (m.name || '')).toLowerCase().includes(q)))
    const row = (m) => {
      const r = rateOf(m.id), sel = m.id === S.settings.model, c = isCombo(m) ? comboOf(m.id) : null
      const sub = c ? `${c.strategy ? c.strategy + ' · ' : ''}${c.models.slice(0, 3).map((x) => x.replace(/^[\w-]+\//, '')).join(' → ')}${c.models.length > 3 ? ` +${c.models.length - 3}` : ''}` : isCombo(m) ? 'เลือกโมเดลที่เหมาะให้อัตโนมัติ' : m.id
      return `<button type="button" role="option" class="mrow${sel ? ' sel' : ''}" data-mid="${esc(m.id)}" aria-selected="${sel}">
        <span class="mdot" style="background:${isCombo(m) ? 'var(--grad)' : FAM_COLOR[famOf(m.id)] ?? 'var(--muted)'}"></span>
        <span class="mtxt"><b>${esc(displayName(m.id))}</b><small>${esc(sub)}</small></span>
        ${r != null ? `<em class="rate ${r >= 90 ? 'good' : r >= 60 ? 'mid' : 'bad'}" title="อัตราสำเร็จล่าสุด">${r}%</em>` : ''}
        ${m.context_length ? `<em class="ctxl">${fmtNum(m.context_length)}</em>` : ''}${sel ? ic('check') : ''}</button>`
    }
    let html
    if (tab === 'combo') html = list.map(row).join('')
    else html = [...Map.groupBy(list, (m) => GROUP[m.owned_by] ?? m.owned_by ?? 'อื่น ๆ')].map(([g, ms]) => `<div class="mgroup">${esc(g)}<span>${ms.length}</span></div>${ms.map(row).join('')}`).join('')
    $('#model-list').innerHTML = html || '<p class="muted small mp-empty">ไม่พบโมเดล</p>'
  }
  function openModelPop(on = $('#model-pop').hidden) {
    $('#model-pop').hidden = !on
    $('#model-btn').setAttribute('aria-expanded', String(on))
    if (!on) return
    S.mtab = null
    $('#model-q').value = ''
    renderModelList()
    $('#model-list .sel')?.scrollIntoView({ block: 'center' })
    if (matchMedia('(pointer:fine)').matches) $('#model-q').focus()
  }
  async function setModel(id) {
    S.settings.model = id
    renderModelBtn()
    openModelPop(false)
    scheduleCtx()
    try { await api('/api/settings', { method: 'PUT', body: { model: id } }) } catch {}
  }
  $('#model-btn').onclick = () => openModelPop()
  $('.mp-tabs').onclick = (e) => { const b = e.target.closest('[data-mt]'); if (b) { S.mtab = b.dataset.mt; renderModelList(); $('#model-list').scrollTop = 0 } }
  $('#model-q').oninput = renderModelList
  $('#model-list').onclick = (e) => { const b = e.target.closest('[data-mid]'); if (b) setModel(b.dataset.mid) }
  $('#model-pop').addEventListener('keydown', (e) => {
    const rows = [...document.querySelectorAll('#model-list [data-mid]')]
    const i = rows.indexOf(document.activeElement)
    if (e.key === 'Escape') { openModelPop(false); $('#model-btn').focus() }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus() }
    else if (e.key === 'Enter' && document.activeElement === $('#model-q') && rows[0]) { e.preventDefault(); setModel(rows[0].dataset.mid) }
  })
  document.addEventListener('click', (e) => { if (!$('#model-pop').hidden && !e.target.closest('.mp')) openModelPop(false) })

  // ───────────── การตั้งค่า ─────────────
  function applyTheme(t) {
    localStorage.theme = t
    document.documentElement.dataset.theme = t
    const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
    $('meta[name=theme-color]').content = dark ? '#212121' : '#ffffff'
  }

  function openSettings() {
    const f = $('#settings-form')
    for (const sel of f.querySelectorAll('select.models')) {
      const first = sel.name === 'model' ? '' : sel.options[0].outerHTML
      const list = sel.name === 'imageModel' ? S.imageModels : S.chatModels
      sel.innerHTML = first + (list ?? []).map((m) => `<option value="${esc(m.id)}">${esc(m.name || m.id)}</option>`).join('')
    }
    for (const [k, v] of Object.entries(S.settings)) if (f.elements[k]) f.elements[k].value = v
    $('#temp-out').textContent = S.settings.temperature
    $('#pref-typing').checked = PREF.typing()
    $('#pref-motion').checked = PREF.motion()
    $('#settings').showModal()
    demoTyping()
  }
  // ค่าการแสดงผล: เก็บในเครื่องนี้ (มีผลทันที ไม่ต้องกดบันทึก)
  const PREF = { typing: () => localStorage.typing !== '0', motion: () => localStorage.motion !== '0' }
  const applyMotion = () => document.documentElement.classList.toggle('no-motion', !PREF.motion())
  applyMotion()
  // ค่าเปิด/ปิดเก็บใน localStorage (อ่านเร็ว) และส่งขึ้น server ให้ทุกเครื่องตรงกัน
  function savePref(k, v) {
    localStorage[k] = v ? '1' : '0'
    S.settings.prefs = { ...(S.settings.prefs || {}), [k]: v }
    api('/api/settings', { method: 'PUT', body: { prefs: S.settings.prefs } }).catch(() => {})
  }
  // รับค่าจาก server มาใช้ (ตอนเปิดแอพ และทุกครั้งที่ sync)
  function applyPrefs() {
    for (const [k, v] of Object.entries(S.settings.prefs || {})) if (typeof v === 'boolean') localStorage[k] = v ? '1' : '0'
    S.toolsOn = localStorage.tools !== '0'
    S.think = localStorage.think === '1'
    applyMotion(); syncTools(); syncThink()
  }
  $('#pref-typing').onchange = (e) => { savePref('typing', e.target.checked); demoTyping() }
  $('#pref-motion').onchange = (e) => { savePref('motion', e.target.checked); applyMotion() }
  for (const r of document.querySelectorAll('#theme-seg input')) r.onchange = (e) => applyTheme(e.target.value) // ดูธีมได้ทันที
  function demoTyping() {
    const el = $('#typing-demo'), text = 'สวัสดีค่ะ เนยพร้อมช่วยแล้ว ถามอะไรก็ได้เลยนะคะ'
    clearInterval(demoTyping.t)
    if (!PREF.typing()) { el.textContent = text; return }
    let i = 0
    demoTyping.t = setInterval(() => { el.textContent = text.slice(0, ++i); if (i >= text.length) clearInterval(demoTyping.t) }, 35)
  }
  $('#settings').addEventListener('close', () => { clearInterval(demoTyping.t); if ($('#settings').returnValue !== 'save') applyTheme(S.settings.theme || 'system') })
  $('#settings-form').elements.temperature.oninput = (e) => ($('#temp-out').textContent = e.target.value)
  $('#settings').addEventListener('close', async () => {
    if ($('#settings').returnValue !== 'save') return
    const f = $('#settings-form'), body = {}
    for (const k of ['theme', 'titleModel', 'imageModel', 'aboutMe', 'howToRespond', 'memory']) body[k] = f.elements[k].value
    if (f.elements.model.value) body.model = f.elements.model.value // ไม่มีรายชื่อโมเดล = ไม่ทับค่าเดิมด้วยค่าว่าง
    body.temperature = +f.elements.temperature.value
    try {
      S.settings = await api('/api/settings', { method: 'PUT', body })
      applyTheme(S.settings.theme)
      renderModelBtn()
      toast('บันทึกการตั้งค่าแล้ว')
    } catch (e) { toast(e.message) }
  })
  $('.tabs').onclick = (e) => {
    const t = e.target.closest('[data-tab]')?.dataset.tab
    if (!t) return
    for (const b of document.querySelectorAll('.tabs button')) b.classList.toggle('on', b.dataset.tab === t)
    for (const p of document.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== t
  }
  $('#export-all').onclick = async () => {
    try {
      const list = [...(await api('/api/chats')), ...(await api('/api/chats?archived=1'))]
      const chats = await Promise.all(list.map((c) => api(`/api/chats/${c.id}`)))
      download(`chat-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ settings: S.settings, chats }, null, 2), 'application/json')
    } catch (e) { toast(e.message) }
  }
  $('#import-all').onchange = async (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      const j = JSON.parse(await f.text())
      for (const c of j.chats ?? []) await api('/api/chats', { method: 'POST', body: { title: String(c.title ?? 'นำเข้า').slice(0, 200), messages: c.messages ?? [] } })
      toast(`นำเข้า ${j.chats?.length ?? 0} แชทแล้ว`)
      loadChats()
    } catch (err) { toast('นำเข้าไม่สำเร็จ: ' + err.message) }
  }
  $('#archive-all').onclick = async () => {
    if (!confirm('เก็บถาวรทุกแชท?')) return
    for (const c of await api('/api/chats')) await api(`/api/chats/${c.id}`, { method: 'PUT', body: { archived: true } })
    newChat(); loadChats(); toast('เก็บถาวรแล้ว')
  }
  $('#delete-all').onclick = async () => {
    if (!confirm('ลบแชททั้งหมดรวมที่เก็บถาวร? กู้คืนไม่ได้')) return
    await api('/api/chats', { method: 'DELETE' })
    newChat(); loadChats(); toast('ลบแล้ว')
  }

  // ───────────── input / ปุ่ม ─────────────
  const grow = () => { const t = $('#input'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 240) + 'px' }
  $('#input').oninput = grow
  $('#input').onkeydown = (e) => {
    // มือถือ: Enter = ขึ้นบรรทัดใหม่ (กดปุ่มส่งเอา) เหมือน ChatGPT
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); $('#form').requestSubmit() }
  }
  $('#form').onsubmit = (e) => {
    e.preventDefault()
    if (S.busy) return stop()
    const t = $('#input').value
    if (!t.trim() && !S.files.length) return
    $('#input').value = ''
    grow()
    send(t)
  }
  $('#new').onclick = () => newChat()
  $('#temp').onclick = () => {
    S.temp = !S.temp
    $('#temp').setAttribute('aria-pressed', String(S.temp))
    newChat()
    toast(S.temp ? 'แชทชั่วคราว: จะไม่บันทึกประวัติ' : 'ปิดแชทชั่วคราว')
  }
  function setResearch(on) {
    S.research = on
    $('#research').setAttribute('aria-pressed', String(on))
    $('#input').placeholder = on ? 'อยากให้ค้นคว้าเรื่องอะไร' : 'ถามอะไรก็ได้'
  }
  $('#research').onclick = () => {
    if (S.imgMode) $('#imgmode').click()
    setResearch(!S.research)
    if (S.research) toast('Deep research: AI จะค้นหลายแหล่งแล้วเขียนรายงาน ใช้เวลาหลายนาที')
  }
  $('#imgmode').onclick = () => {
    if (S.research) setResearch(false)
    S.imgMode = !S.imgMode
    $('#imgmode').setAttribute('aria-pressed', String(S.imgMode))
    $('#input').placeholder = S.imgMode ? 'อธิบายรูปที่อยากได้' : 'ถามอะไรก็ได้'
    if (S.imgMode && !S.settings.imageModel) toast('เลือกโมเดลสร้างรูปในการตั้งค่าก่อน')
  }
  $('#share').onclick = async () => {
    const msgs = path(S.chat).filter((n) => n.content).map((n) => ({ role: n.role, content: n.content }))
    if (!msgs.length) return toast('ยังไม่มีข้อความ')
    if (S.temp) return toast('แชทชั่วคราวแชร์ไม่ได้')
    try {
      const { token } = await api('/api/share', { method: 'POST', body: { chatId: S.chat.id ?? undefined, title: S.chat.title, messages: msgs } })
      const url = `${location.origin}/s/${token}`
      await navigator.clipboard.writeText(url).catch(() => {})
      toast('คัดลอกลิงก์แชร์แล้ว: ' + url)
    } catch (e) { toast(e.message) }
  }
  $('#unshare-all').onclick = async () => {
    if (!confirm('ยกเลิกลิงก์แชร์ทั้งหมด? คนที่มีลิงก์จะเปิดไม่ได้อีก')) return
    await api('/api/share', { method: 'DELETE' }).then(() => toast('ยกเลิกลิงก์แชร์แล้ว'), (e) => toast(e.message))
  }

  // ───────────── เครื่องมือ (ค้นเว็บ/รันโค้ด) ─────────────
  const syncTools = () => $('#tools').setAttribute('aria-pressed', String(S.toolsOn))
  syncTools()
  $('#tools').onclick = () => {
    S.toolsOn = !S.toolsOn
    savePref('tools', S.toolsOn)
    syncTools()
    toast(S.toolsOn ? 'เปิดเครื่องมือ: AI ค้นเว็บ อ่านเว็บ และรันโค้ดได้' : 'ปิดเครื่องมือ')
  }

  // คิดนานขึ้น = reasoning_effort: high (แบบปุ่ม Think longer ของ ChatGPT)
  const syncThink = () => $('#think').setAttribute('aria-pressed', String(S.think))
  syncThink()
  $('#think').onclick = () => {
    S.think = !S.think
    savePref('think', S.think)
    syncThink()
    toast(S.think ? 'คิดนานขึ้น: ตอบช้าลงแต่ละเอียดขึ้น' : 'ปิดโหมดคิดนานขึ้น')
  }

  // ───────────── งานตามเวลา (แบบ Tasks ของ ChatGPT) ─────────────
  const DOW = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์']
  // cron ← ฟอร์ม และกลับกัน (รองรับเฉพาะรูปแบบที่ฟอร์มสร้าง)
  const toCron = (f) => {
    const [h, m] = f.time.value.split(':').map(Number)
    return { daily: `${m} ${h} * * *`, weekdays: `${m} ${h} * * 1-5`, weekly: `${m} ${h} * * ${f.dow.value}`, hourly: `${m} * * * *` }[f.every.value]
  }
  const fromCron = (c) => {
    const [m, h, , , d] = c.split(' ')
    const time = `${String(h === '*' ? 8 : h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    return { every: h === '*' ? 'hourly' : d === '*' ? 'daily' : d === '1-5' ? 'weekdays' : 'weekly', dow: d === '*' || d === '1-5' ? '1' : d, time }
  }
  const cronText = (c) => {
    const f = fromCron(c)
    return f.every === 'hourly' ? `ทุกชั่วโมง นาทีที่ ${f.time.slice(3)}` : `${{ daily: 'ทุกวัน', weekdays: 'จันทร์–ศุกร์', weekly: 'ทุกวัน' + DOW[f.dow] }[f.every]} ${f.time} น.`
  }
  const when = (ts) => new Date(ts).toLocaleString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  S.tasks = []
  async function loadTasks() {
    try { S.tasks = await api('/api/tasks') } catch { return }
    renderTasks()
    // แจ้งเมื่อมีงานรันเสร็จหลังจากที่เห็นครั้งล่าสุด
    const seen = Number(localStorage.taskSeen || 0)
    const fresh = S.tasks.filter((t) => t.last_run > seen)
    localStorage.taskSeen = String(Math.max(seen, ...S.tasks.map((t) => t.last_run || 0)))
    if (!seen) return
    for (const t of fresh) {
      const msg = t.last_error ? `งาน "${t.title}" ไม่สำเร็จ` : `งาน "${t.title}" เสร็จแล้ว`
      toast(msg)
      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(msg, { body: 'เปิดดูผลในแชทของงาน', tag: t.id })
    }
    if (fresh.length) { loadChats(); if (fresh.some((t) => t.chat_id === S.chat?.id)) openChat(S.chat.id, false) }
  }
  function renderTasks() {
    renderList()
    $('#task-list').innerHTML = S.tasks.length ? S.tasks.map((t) => `<li data-task="${esc(t.id)}" class="${t.enabled ? '' : 'off'}">
      <div class="tmain"><b>${esc(t.title)}</b><small>${ic('clock')}${esc(cronText(t.cron))}${t.web ? ' · ค้นเว็บ' : ''}</small>
      <small class="${t.last_error ? 'danger' : ''}">${t.enabled && t.next_run ? `ครั้งถัดไป ${when(t.next_run)}` : 'ปิดอยู่'}${t.last_run ? ` · ล่าสุด ${when(t.last_run)}${t.last_error ? ' (ไม่สำเร็จ)' : ''}` : ''}</small></div>
      <label class="switch" title="เปิด/ปิด"><input type="checkbox" data-tact="toggle"${t.enabled ? ' checked' : ''} /><i></i></label>
      <button type="button" class="icon" data-tact="run" title="รันเดี๋ยวนี้">${ic('play')}</button>
      ${t.chat_id ? `<button type="button" class="icon" data-tact="open" title="เปิดแชทผลลัพธ์">${ic('message')}</button>` : ''}
      <button type="button" class="icon" data-tact="edit" title="แก้ไข">${ic('pencil')}</button>
      <button type="button" class="icon danger" data-tact="del" title="ลบ">${ic('trash')}</button></li>`).join('')
      : '<li class="muted small empty">ยังไม่มีงาน — เพิ่มงานแรกด้านล่าง</li>'
  }
  const taskForm = $('#task-form')
  const syncDow = () => ($('#task-dow').hidden = taskForm.every.value !== 'weekly')
  taskForm.every.onchange = syncDow
  function resetTaskForm() {
    taskForm.reset()
    delete taskForm.dataset.id
    $('#task-legend').textContent = 'เพิ่มงานใหม่'
    $('#task-save').textContent = 'เพิ่มงาน'
    $('#task-reset').hidden = true
    syncDow()
  }
  $('#task-reset').onclick = resetTaskForm
  $('#open-tasks').onclick = () => { resetTaskForm(); loadTasks(); $('#tasks-dlg').showModal() }
  taskForm.onsubmit = async (e) => {
    if (e.submitter?.value !== 'save') return
    e.preventDefault()
    const f = taskForm
    const body = { title: f.ttitle.value.trim(), prompt: f.prompt.value.trim(), cron: toCron(f), web: f.web.checked }
    try {
      if (f.dataset.id) await api(`/api/tasks/${f.dataset.id}`, { method: 'PUT', body })
      else await api('/api/tasks', { method: 'POST', body: { ...body, model: S.settings.model } })
      toast(f.dataset.id ? 'บันทึกงานแล้ว' : `เพิ่มงานแล้ว · ${cronText(body.cron)}`)
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission()
      resetTaskForm()
      loadTasks()
    } catch (err) { toast(err.message) }
  }
  $('#task-list').addEventListener('click', async (e) => {
    const el = e.target.closest('[data-tact]')
    if (!el) return
    const id = el.closest('[data-task]').dataset.task
    const t = S.tasks.find((x) => x.id === id)
    const act = el.dataset.tact
    try {
      if (act === 'toggle') { await api(`/api/tasks/${id}`, { method: 'PUT', body: { enabled: el.checked } }); return loadTasks() }
      if (act === 'run') {
        el.disabled = true
        el.innerHTML = ic('loader', 'spin')
        toast(`กำลังรัน "${t.title}"…`)
        const r = await api(`/api/tasks/${id}`, { method: 'POST' })
        await loadTasks()
        await loadChats()
        if (r?.chat_id) { $('#tasks-dlg').close(); openChat(r.chat_id) }
      }
      if (act === 'open') { $('#tasks-dlg').close(); openChat(t.chat_id) }
      if (act === 'edit') {
        const f = fromCron(t.cron)
        Object.assign(taskForm.dataset, { id })
        taskForm.ttitle.value = t.title
        taskForm.prompt.value = t.prompt
        taskForm.every.value = f.every
        taskForm.dow.value = f.dow
        taskForm.time.value = f.time
        taskForm.web.checked = t.web
        $('#task-legend').textContent = `แก้ไข "${t.title}"`
        $('#task-save').textContent = 'บันทึก'
        $('#task-reset').hidden = false
        syncDow()
        taskForm.ttitle.focus()
      }
      if (act === 'del' && confirm(`ลบงาน "${t.title}"? (แชทผลลัพธ์ยังอยู่)`)) { await api(`/api/tasks/${id}`, { method: 'DELETE' }); loadTasks() }
    } catch (err) { toast(err.message); loadTasks() }
  })
  setInterval(() => { if (!document.hidden) loadTasks() }, 60_000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadTasks() })

  // ───────────── Canvas: เอกสาร/โค้ดที่แก้ร่วมกับ AI (เก็บไว้ในแชท) ─────────────
  const cvRoot = () => S.chat && node('root')
  let cvUndo = []
  function syncCanvas() {
    const cv = cvRoot()?.canvas
    $('#canvas').hidden = !cv
    document.body.classList.toggle('with-canvas', !!cv)
    if (!cv) return
    $('#cv-title').value = cv.title
    $('#cv-text').value = cv.text
    cvPreview(false)
    scheduleCtx()
  }
  function openCanvas(cv) {
    cvRoot().canvas = { ...cv }
    cvUndo = []
    syncCanvas()
    save()
  }
  function cvPreview(on) {
    $('#cv-preview-btn').setAttribute('aria-pressed', String(on))
    $('#cv-frame').hidden = !on
    $('#cv-text').hidden = on
    // iframe sandbox ไม่มี allow-same-origin: โค้ดในตัวอย่างแตะข้อมูลแอพไม่ได้
    if (on) $('#cv-frame').srcdoc = $('#cv-text').value
  }
  let cvT
  $('#cv-text').oninput = $('#cv-title').oninput = () => {
    const cv = cvRoot().canvas
    cv.text = $('#cv-text').value
    cv.title = $('#cv-title').value
    clearTimeout(cvT)
    cvT = setTimeout(save, 800)
  }
  $('#cv-close').onclick = () => { delete cvRoot().canvas; syncCanvas(); save() }
  $('#cv-preview-btn').onclick = () => cvPreview($('#cv-frame').hidden)
  $('#cv-copy').onclick = () => navigator.clipboard.writeText($('#cv-text').value).then(() => toast('คัดลอกแล้ว'))
  $('#cv-dl').onclick = () => {
    const cv = cvRoot().canvas
    const ext = { markdown: 'md', md: 'md', javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', python: 'py', py: 'py', html: 'html', css: 'css', json: 'json', sql: 'sql', sh: 'sh', bash: 'sh' }[cv.lang?.toLowerCase()] ?? 'txt'
    download(`${(cv.title || 'canvas').replace(/[\\/:*?"<>|]/g, '_')}.${ext}`, cv.text, 'text/plain')
  }
  $('#cv-undo').onclick = () => {
    const prev = cvUndo.pop()
    if (prev == null) return toast('ไม่มีอะไรให้ย้อน')
    $('#cv-text').value = prev
    $('#cv-text').oninput()
  }
  $('#cv-form').onsubmit = async (e) => {
    e.preventDefault()
    const ask = $('#cv-ask').value.trim()
    if (!ask || S.busy) return
    const cv = cvRoot().canvas
    cvUndo.push(cv.text)
    $('#cv-ask').value = ''
    setBusy(true)
    S.ctrl = new AbortController()
    let out = ''
    try {
      const r = await fetch('/api/chat', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: S.ctrl.signal,
        body: JSON.stringify({ model: S.settings.model, space: S.chat.space ?? undefined, messages: [
          { role: 'user', content: `แก้เอกสารด้านล่างตามคำสั่ง แล้วตอบกลับเป็น "เอกสารฉบับเต็มที่แก้แล้ว" เท่านั้น ห้ามมีคำอธิบาย ห้ามครอบด้วย \`\`\`\n\nชนิด: ${cv.lang}\nคำสั่ง: ${ask}\n\n<<<เอกสาร\n${cv.text}\nเอกสาร>>>` },
        ] }),
      })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || `HTTP ${r.status}`)
      const rd = r.body.getReader(), dec = new TextDecoder()
      let buf = ''
      for (;;) {
        const { done, value } = await rd.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop()
        for (const l of lines) {
          if (!l.startsWith('data:') || l.includes('[DONE]')) continue
          try { out += JSON.parse(l.slice(5)).choices?.[0]?.delta?.content ?? '' } catch {}
        }
        $('#cv-text').value = out
      }
      // โมเดลบางตัวยังครอบด้วย ``` มาอยู่ดี → ตัดออก
      out = out.replace(/^\s*```[\w+#.-]*\n([\s\S]*?)\n```\s*$/, '$1')
      if (!out.trim()) throw new Error('AI ไม่ได้ส่งเนื้อหากลับมา')
      $('#cv-text').value = out
      cv.edits = (cv.edits ?? 0) + 1
      $('#cv-text').oninput()
      if (!$('#cv-frame').hidden) cvPreview(true)
    } catch (err) {
      $('#cv-text').value = cvUndo.pop() ?? cv.text
      if (err.name !== 'AbortError') toast('แก้ไม่สำเร็จ: ' + err.message)
    }
    S.ctrl = null
    setBusy(false)
  }

  $('#open-settings').onclick = openSettings
  $('#show-archived').onclick = () => { S.archived = true; S.view = 'chats'; loadChats() }
  document.querySelector('.side-tabs').onclick = (e) => {
    const v = e.target.closest('[data-view]')?.dataset.view
    if (!v) return
    S.view = v; S.archived = false
    if (v === 'routines') loadTasks()
    renderList()
  }
  const closeSide = () => document.body.classList.remove('open')
  $('#menu').onclick = () => document.body.classList.add('open')
  $('#close-side').onclick = closeSide
  $('#scrim').onclick = closeSide
  let st
  $('#search').oninput = () => { clearTimeout(st); st = setTimeout(loadChats, 200) }
  $('#list').onclick = (e) => {
    if (e.target.closest('[data-act]')?.dataset.act === 'unarchive-view') { S.archived = false; return loadChats() }
    if (e.target.closest('[data-act]')?.dataset.act === 'manage-tasks') return $('#open-tasks').click()
    const rt = e.target.closest('[data-routine]')
    if (rt) {
      e.preventDefault()
      const t = S.tasks.find((x) => x.id === rt.dataset.routine)
      if (t?.chat_id) { closeSide(); return openChat(t.chat_id) }
      return toast('งานนี้ยังไม่เคยรัน — กด ▶ ในหน้างานตามเวลาเพื่อรันทันที')
    }
    const nw = e.target.closest('[data-new]')?.dataset.new
    if (nw) return openSpaceEditor(nw)
    const sm = e.target.closest('[data-space-more]')
    if (sm) { const r = sm.getBoundingClientRect(); return spaceMenu(sm.dataset.spaceMore, r.left, r.bottom) }
    const spEl = e.target.closest('[data-space]')
    if (spEl) { e.preventDefault(); return startSpace(spEl.dataset.space) }
    const mb = e.target.closest('[data-more]'), more = mb?.dataset.more
    if (more) { const r = mb.getBoundingClientRect(); return chatMenu(more, r.left, r.bottom) }
    const a = e.target.closest('a')
    if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openChat(a.closest('.item').dataset.id) }
  }
  $('#list').oncontextmenu = (e) => {
    const it = e.target.closest('.item')
    if (it) { e.preventDefault(); chatMenu(it.dataset.id, e.clientX, e.clientY) }
  }
  document.addEventListener('click', (e) => { if (!e.target.closest('.menu, [data-more], [data-space-more]')) closeMenu() })
  scroller().addEventListener('scroll', () => {
    const s = scroller()
    nearBottom = s.scrollHeight - s.scrollTop - s.clientHeight < 80
    $('#to-bottom').hidden = nearBottom
  })
  $('#to-bottom').onclick = () => toBottom(true)
  addEventListener('popstate', route)
  document.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey
    if (mod && e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); newChat() }
    else if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); document.body.classList.add('open'); $('#search').focus() }
    else if (mod && e.shiftKey && e.key === ';') { e.preventDefault(); const last = path(S.chat).filter((n) => n.role === 'assistant').at(-1); if (last) navigator.clipboard.writeText(last.content).then(() => toast('คัดลอกคำตอบล่าสุดแล้ว')) }
    else if (e.key === 'Escape' && S.busy) stop()
    else if (e.key === '/' && document.activeElement === document.body) { e.preventDefault(); $('#input').focus() }
  })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(localStorage.theme || 'system'))

  const SUGGEST = [
    ['file', 'สรุปบทความ', 'ช่วยสรุปเนื้อหาต่อไปนี้ให้กระชับ:\n'],
    ['code', 'เขียนโค้ด', 'เขียนฟังก์ชัน Python ที่'],
    ['sparkles', 'ช่วยคิดไอเดีย', 'ช่วยคิดไอเดีย 10 ข้อสำหรับ'],
    ['globe', 'แปลภาษา', 'แปลเป็นภาษาอังกฤษแบบเป็นธรรมชาติ:\n'],
  ]
  $('#suggest').innerHTML = SUGGEST.map(([icon, t], i) => `<button data-i="${i}" style="--d:${i * 60}ms">${ic(icon)}${esc(t)}</button>`).join('')
  $('#suggest').onclick = (e) => {
    const i = e.target.closest('[data-i]')?.dataset.i
    if (i == null) return
    $('#input').value = SUGGEST[i][2]
    grow()
    $('#input').focus()
  }

  // ───────────── Projects และ GPTs ─────────────
  // project = กลุ่มแชทที่ใช้คำสั่ง + ไฟล์ความรู้ร่วมกัน · GPT = ผู้ช่วยที่มีชื่อ คำสั่ง ไฟล์ความรู้ และคำถามเริ่มต้นของตัวเอง
  // เซิร์ฟเวอร์ใส่คำสั่ง + ไฟล์ลงใน system prompt ตาม chat.space (src/lib/store.ts)
  const COLORS = ['#10a37f', '#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#ef4444', '#14b8a6', '#64748b']
  const spaceById = (id) => (id ? S.spaces.find((x) => x.id === id) : null)
  function avatar(sp, size = '') {
    const inner = sp.kind === 'gpt' ? esc((sp.name.trim()[0] || '?').toUpperCase()) : ic('folder')
    return `<span class="avatar ${size}" style="--c:${COLORS[sp.color % COLORS.length]}">${inner}</span>`
  }
  async function loadSpaces() {
    try { S.spaces = await api('/api/spaces') } catch (e) { return toast(e.message) }
    renderList()
    syncSpaceUi()
  }
  function startSpace(id) {
    const sp = spaceById(id)
    if (sp) newChat(true, sp)
  }
  function syncSpaceUi() {
    const sp = spaceById(S.chat?.space)
    const chip = $('#space-chip')
    chip.hidden = !sp
    if (sp) chip.innerHTML = `${avatar(sp, 'xs')}<span>${esc(sp.name)}</span>`
    $('#input').placeholder = S.imgMode ? 'อธิบายรูปที่อยากได้' : sp ? `ส่งข้อความถึง ${sp.name.length > 16 ? sp.name.slice(0, 15) + '…' : sp.name}` : 'ถามอะไรก็ได้'
    if (!path(S.chat).length) renderSpaceHome()
    scheduleCtx()
  }
  $('#space-chip').onclick = () => { const sp = spaceById(S.chat?.space); if (sp) openSpaceEditor(sp.kind, sp) }

  // หน้าแรกของ GPT/โปรเจกต์ (แทนคำแนะนำปกติ เมื่อแชทยังว่าง)
  function renderSpaceHome() {
    const sp = spaceById(S.chat?.space)
    const home = $('#space-home')
    $('#suggest').hidden = !!sp
    $('.hero-logo').hidden = !!sp
    $('#empty h1').hidden = !!sp
    home.hidden = !sp
    if (!sp) return void delete home.dataset.h
    const files = sp.files.map((f) => `<span class="kchip">${ic('file')}${esc(f.name)}</span>`).join('')
    if (sp.kind === 'gpt') {
      setHtml(home, `<div class="sp-hero">${avatar(sp, 'xl')}<h2>${esc(sp.name)}</h2>${sp.description ? `<p class="muted">${esc(sp.description)}</p>` : ''}
        ${files ? `<div class="kchips">${files}</div>` : ''}
        <div class="starters">${sp.starters.map((t, i) => `<button data-starter="${i}" style="--d:${i * 60}ms">${esc(t)}</button>`).join('')}</div>
        <button class="chip" data-edit-space>${ic('pencil')}แก้ไข GPT</button></div>`)
    } else {
      const chats = S.chats.filter((c) => c.space === sp.id)
      setHtml(home, `<div class="sp-hero">${avatar(sp, 'xl')}<h2>${esc(sp.name)}</h2>${sp.description ? `<p class="muted">${esc(sp.description)}</p>` : ''}
        <div class="sp-cards">
          <button class="sp-card" data-edit-space>${ic('sparkles')}<span><b>คำสั่งของโปรเจกต์</b><small>${sp.instructions ? esc(sp.instructions.slice(0, 120)) : 'ยังไม่ได้ตั้ง — กดเพื่อบอก AI ว่าโปรเจกต์นี้เกี่ยวกับอะไร'}</small></span></button>
          <button class="sp-card" data-edit-space>${ic('file')}<span><b>ไฟล์ความรู้ ${sp.files.length ? `(${sp.files.length})` : ''}</b><small>${sp.files.length ? esc(sp.files.map((f) => f.name).join(', ')) : 'เพิ่มไฟล์ให้ AI ใช้อ้างอิงในทุกแชทของโปรเจกต์'}</small></span></button>
        </div>
        ${chats.length ? `<div class="sp-chats"><div class="grp">แชทในโปรเจกต์ (${chats.length})</div>${chats.map((c) => `<a href="/c/${esc(c.id)}" data-open="${esc(c.id)}">${ic('message')}<span>${esc(c.title)}</span><small>${esc(new Date(c.updated).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }))}</small></a>`).join('')}</div>` : ''}
      </div>`)
    }
  }
  $('#space-home').onclick = (e) => {
    const sp = spaceById(S.chat?.space)
    if (!sp) return
    if (e.target.closest('[data-edit-space]')) return openSpaceEditor(sp.kind, sp)
    const st = e.target.closest('[data-starter]')
    if (st) return send(sp.starters[+st.dataset.starter])
    const op = e.target.closest('[data-open]')
    if (op && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openChat(op.dataset.open) }
  }

  // ตัวแก้ไข (ใช้ทั้งสร้างใหม่และแก้)
  let edit = null
  function openSpaceEditor(kind, sp = null) {
    edit = { kind, id: sp?.id ?? null, files: [...(sp?.files ?? [])], color: sp?.color ?? Math.floor(Math.random() * COLORS.length) }
    const f = $('#space-form')
    f.reset()
    f.elements.name.value = sp?.name ?? ''
    f.elements.description.value = sp?.description ?? ''
    f.elements.instructions.value = sp?.instructions ?? ''
    f.elements.starters.value = (sp?.starters ?? []).join('\n')
    const gpt = kind === 'gpt'
    $('#space-dlg-title').textContent = (sp ? 'แก้ไข' : 'สร้าง') + (gpt ? ' GPT' : 'โปรเจกต์')
    $('#space-ins-label').textContent = gpt ? 'คำสั่ง (GPT ควรทำตัวอย่างไร ตอบแบบไหน ห้ามอะไร)' : 'คำสั่งของโปรเจกต์ (ใช้กับทุกแชทในโปรเจกต์นี้)'
    f.elements.instructions.placeholder = gpt ? 'เช่น คุณเป็นครูสอนคณิตศาสตร์ ม.ต้น อธิบายทีละขั้น ใช้ตัวอย่างใกล้ตัว ถามกลับเพื่อเช็กความเข้าใจ' : 'เช่น นี่คือโปรเจกต์เว็บร้านกาแฟ ใช้ Bun + TypeScript ตอบสั้น ให้โค้ดที่รันได้จริง'
    f.querySelectorAll('.gpt-only').forEach((el) => (el.hidden = !gpt))
    $('#space-delete').hidden = !sp
    renderEditFiles()
    renderSwatches()
    $('#space-dlg').showModal()
    f.elements.name.focus()
  }
  function renderEditFiles() {
    const total = edit.files.reduce((a, f) => a + f.text.length, 0)
    $('#space-files').innerHTML = edit.files.map((f, i) => `<span class="kchip">${ic('file')}${esc(f.name)}<small>${fmtNum(estTok(f.text))} tok</small><button type="button" data-krm="${i}" aria-label="เอาออก">${ic('x')}</button></span>`).join('')
      + (total > 200_000 ? '<p class="small danger">ไฟล์รวมยาวเกิน 200,000 ตัวอักษร ส่วนเกินจะถูกตัด</p>' : '')
  }
  function renderSwatches() {
    $('#space-colors').innerHTML = COLORS.map((c, i) => `<button type="button" data-color="${i}" style="--c:${c}" class="${i === edit.color ? 'on' : ''}" aria-label="สี ${i + 1}"></button>`).join('')
    const name = $('#space-form').elements.name.value
    $('#space-avatar').outerHTML = avatar({ kind: edit.kind, name: name || (edit.kind === 'gpt' ? 'G' : ''), color: edit.color }, 'big').replace('class="avatar', 'id="space-avatar" class="avatar')
  }
  $('#space-form').elements.name.oninput = renderSwatches
  $('#space-colors').onclick = (e) => { const b = e.target.closest('[data-color]'); if (b) { edit.color = +b.dataset.color; renderSwatches() } }
  $('#space-files').onclick = (e) => { const b = e.target.closest('[data-krm]'); if (b) { edit.files.splice(+b.dataset.krm, 1); renderEditFiles() } }
  $('#space-file').onchange = async (e) => {
    for (const f of [...e.target.files]) {
      if (edit.files.length >= 20) { toast('ไฟล์ความรู้ได้สูงสุด 20 ไฟล์'); break }
      const r = await readFile(f, false)
      if (r) edit.files.push(r)
    }
    e.target.value = ''
    renderEditFiles()
  }
  $('#space-dlg').addEventListener('close', async () => {
    if ($('#space-dlg').returnValue !== 'save' || !edit) return
    const f = $('#space-form')
    const body = {
      name: f.elements.name.value.trim(),
      description: f.elements.description.value.trim(),
      instructions: f.elements.instructions.value.trim(),
      starters: edit.kind === 'gpt' ? f.elements.starters.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 6) : [],
      files: edit.files,
      color: edit.color,
    }
    if (!body.name) return toast('ต้องตั้งชื่อก่อน')
    try {
      const sp = edit.id
        ? await api(`/api/spaces/${edit.id}`, { method: 'PUT', body })
        : await api('/api/spaces', { method: 'POST', body: { kind: edit.kind, ...body } })
      const wasNew = !edit.id
      await loadSpaces()
      toast(wasNew ? `สร้าง "${sp.name}" แล้ว` : 'บันทึกแล้ว')
      if (wasNew) startSpace(sp.id)
    } catch (err) { toast('บันทึกไม่สำเร็จ: ' + err.message) }
  })
  $('#space-delete').onclick = async () => {
    const sp = spaceById(edit?.id)
    if (!sp || !confirm(`ลบ${sp.kind === 'gpt' ? ' GPT' : 'โปรเจกต์'} "${sp.name}"? แชทที่อยู่ในนั้นจะไม่ถูกลบ (ย้ายกลับไปประวัติ)`)) return
    $('#space-dlg').close()
    try {
      await api(`/api/spaces/${sp.id}`, { method: 'DELETE' })
      if (S.chat?.space === sp.id) S.chat.space = null
      await loadSpaces()
      loadChats()
      toast('ลบแล้ว')
    } catch (err) { toast(err.message) }
  }
  function spaceMenu(id, x, y) {
    closeMenu()
    const sp = spaceById(id)
    const m = document.createElement('div')
    m.className = 'menu'
    m.innerHTML = `<button data-a="new">${ic('new')}แชทใหม่</button><button data-a="edit">${ic('pencil')}แก้ไข</button><button data-a="del" class="danger">${ic('trash')}ลบ</button>`
    m.style.left = Math.min(x, innerWidth - 200) + 'px'
    m.style.top = Math.min(y, innerHeight - 150) + 'px'
    m.onclick = (e) => {
      const a = e.target.closest('button')?.dataset.a
      closeMenu()
      if (a === 'new') startSpace(id)
      if (a === 'edit') openSpaceEditor(sp.kind, sp)
      if (a === 'del') { edit = { kind: sp.kind, id }; $('#space-delete').onclick() }
    }
    document.body.append(m)
  }
  function moveMenu(c, x, y) {
    const projects = S.spaces.filter((p) => p.kind === 'project')
    if (!projects.length && !spaceById(c.space)) return toast('ยังไม่มีโปรเจกต์ — กด + ที่หัวข้อ "โปรเจกต์" เพื่อสร้าง')
    const m = document.createElement('div')
    m.className = 'menu'
    m.innerHTML = projects.map((p) => `<button data-to="${esc(p.id)}" ${p.id === c.space ? 'disabled' : ''}>${avatar(p, 'xs')}${esc(p.name)}</button>`).join('')
      + (c.space ? `<button data-to="">${ic('x')}เอาออกจากโปรเจกต์</button>` : '')
    m.style.left = Math.min(x, innerWidth - 200) + 'px'
    m.style.top = Math.min(y, innerHeight - 40 * (projects.length + 1)) + 'px'
    m.onclick = async (e) => {
      const b = e.target.closest('[data-to]')
      if (!b) return
      closeMenu()
      const to = b.dataset.to || null
      try {
        await api(`/api/chats/${c.id}`, { method: 'PUT', body: { space: to } })
        if (S.chat?.id === c.id) { S.chat.space = to; syncSpaceUi() }
        toast(to ? `ย้ายไป "${spaceById(to).name}" แล้ว` : 'เอาออกจากโปรเจกต์แล้ว')
        loadChats()
      } catch (err) { toast(err.message) }
    }
    document.body.append(m)
  }

  // ───────────── แผงขวา: Context Window · การตอบล่าสุด · ไฟล์ · กิจกรรม ─────────────
  // ตัวเลข token ใช้ของจริงจาก API (stream_options.include_usage) ถ้ามี ไม่งั้นประมาณจากจำนวนตัวอักษร
  const estTok = (t) => (t ? Math.ceil(t.length / (/[฀-๿]/.test(t) ? 2.4 : 3.8)) : 0)
  const RING = 2 * Math.PI * 52
  const seenLog = new Set()
  let ctxRaf = 0
  const ctxOpen = () => !$('#ctx').hidden
  function scheduleCtx() { if (ctxOpen() && !ctxRaf) ctxRaf = requestAnimationFrame(() => { ctxRaf = 0; renderCtx() }) }
  function setCtx(open) {
    $('#ctx').hidden = !open
    $('#ctx-btn').setAttribute('aria-pressed', String(open))
    document.body.classList.toggle('with-ctx', open)
    localStorage.ctx = open ? '1' : '0'
    if (open) renderCtx()
  }
  $('#ctx-btn').onclick = () => setCtx(!ctxOpen())
  $('#ctx-close').onclick = () => setCtx(false)

  // นับเลขแบบไหลขึ้น/ลง ให้รู้สึกว่าค่ากำลังเปลี่ยน
  function tween(el, to, fmt) {
    const from = +(el.dataset.v ?? 0)
    el.dataset.v = to
    if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(to); return }
    const t0 = performance.now()
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 600), e = 1 - (1 - k) ** 3
      el.textContent = fmt(from + (to - from) * e)
      if (k < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  function ctxParts(nodes) {
    const st = S.settings
    const sys = 220 + estTok([st.aboutMe, st.howToRespond, st.memory].filter(Boolean).join('\n'))
    let msgs = 0, files = 0, tools = 0
    for (const n of nodes) {
      msgs += estTok(n.content) + 4
      for (const f of n.files ?? []) files += f.dataUrl ? 765 : estTok(f.text)
    }
    const last = nodes.at(-1)
    if (last?.role === 'assistant') for (const t of last.tools ?? []) tools += estTok(String(t.result)) + estTok(JSON.stringify(t.args))
    const sp = spaceById(S.chat?.space)
    const spTok = sp ? estTok(sp.instructions) + estTok(sp.description) + sp.files.reduce((a, f) => a + estTok(f.text), 0) + 20 : 0
    const draft = estTok($('#input').value) + S.files.reduce((a, f) => a + (f.dataUrl ? 765 : estTok(f.text)), 0)
    return [
      ['sys', 'คำสั่งระบบ + ความจำ', sys],
      ['space', sp?.kind === 'gpt' ? `GPT: ${sp.name}` : sp ? `โปรเจกต์: ${sp.name}` : '', spTok],
      ['msg', 'ข้อความ', msgs],
      ['file', 'ไฟล์แนบ', files],
      ['tool', 'ผลเครื่องมือ', tools],
      ['draft', 'กำลังพิมพ์', draft],
    ]
  }

  function renderCtx() {
    if (!ctxOpen() || !S.chat) return
    const nodes = path(S.chat)
    const model = S.settings.model
    const max = S.ctxLen?.[model] || 128000
    const parts = ctxParts(nodes)
    const est = parts.reduce((a, p) => a + p[2], 0)
    // ใช้ token จริงของคำตอบล่าสุด (prompt + completion) แล้วบวกส่วนที่เพิ่มหลังจากนั้น
    const lastA = [...nodes].reverse().find((n) => n.role === 'assistant' && n.usage?.ctx)
    let used = est, real = false
    if (lastA) {
      const after = nodes.slice(nodes.indexOf(lastA) + 1).reduce((a, n) => a + estTok(n.content), 0)
      used = lastA.usage.ctx + after + parts[4][2]
      real = true
    }
    const scale = est ? used / est : 1
    const pct = Math.min(1, used / max)
    const ring = $('#ring-fill')
    ring.style.strokeDasharray = RING
    ring.style.strokeDashoffset = RING * (1 - Math.max(pct, used ? 0.004 : 0))
    $('#ctx').dataset.level = pct > 0.85 ? 'hot' : pct > 0.6 ? 'warm' : 'ok'
    tween($('#ctx-pct'), pct * 100, (v) => (v < 1 && v > 0 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v)) + '%')
    tween($('#ctx-used'), used, (v) => fmtNum(v) + ' tokens')
    $('#ctx-max').textContent = 'จาก ' + fmtNum(max) + ' · ' + (S.ctxLen?.[model] ? model : 'ค่าประมาณ')
    $('#ctx-src').textContent = real ? 'จริงจาก API' : 'ประมาณ'
    $('#ctx-src').classList.toggle('real', real)
    const shown = parts.filter((p) => p[2] > 0)
    setHtml($('#ctx-stack'), shown.map(([k, , v]) => `<i class="k-${k}" style="flex-grow:${v}"></i>`).join('') || '<i class="k-empty" style="flex-grow:1"></i>')
    setHtml($('#ctx-legend'), shown.map(([k, label, v]) => `<li><i class="k-${k}"></i>${esc(label)}<b>${fmtNum(v * scale)}</b></li>`).join('')
      || '<li class="muted">ยังไม่มีข้อความ</li>')

    // การตอบล่าสุด + รวมทั้งแชท
    const as = nodes.filter((n) => n.role === 'assistant')
    const la = as.at(-1)
    const tot = as.reduce((a, n) => ({ in: a.in + (n.usage?.in ?? 0), out: a.out + (n.usage?.out ?? 0) }), { in: 0, out: 0 })
    const stat = (icon, label, val, cls = '') => `<div class="stat ${cls}">${ic(icon)}<span>${label}</span><b>${val}</b></div>`
    setHtml($('#ctx-stats'), la
      ? stat('cpu', 'โมเดลที่ตอบจริง', esc(la.served ? modelTag(la.served) : la.model || '-'), 'wide')
        + stat('clock', 'ตอบคำแรก', la.ttft != null ? fmtMs(la.ttft) : la.done === false ? '…' : '-')
        + stat('zap', 'ความเร็ว', la.tps ? `${la.tps.toFixed(0)} tok/s` : la.done === false ? '…' : '-')
        + stat('activity', 'เวลารวม', la.ms != null ? fmtMs(la.ms) : '…')
        + stat('message', 'token ทั้งแชท', tot.in + tot.out ? `${fmtNum(tot.in)} ↑ ${fmtNum(tot.out)} ↓` : '-')
      : '<p class="muted small">ส่งข้อความแรกเพื่อดูสถิติ</p>')

    // ประสิทธิภาพโมเดล: อัตราสำเร็จจาก log ของ Omniroute + ความเร็วที่วัดเองในเครื่องนี้
    const pf = perf(), cur = la?.served?.replace(/^[\w-]+\//, '')
    const ms = Object.values(S.mstats).filter((m) => m.n >= 1 && !/transcribe|image|tts/i.test(m.model)).sort((a, b) => (b.model === cur) - (a.model === cur) || b.n - a.n).slice(0, 8)
    setHtml($('#ctx-models'), ms.length ? ms.map((m) => {
      const r = Math.round((m.ok / m.n) * 100), runs = pf[m.model] ?? []
      const tps = runs.length ? Math.round(runs.reduce((a, x) => a + x[1], 0) / runs.length) : 0
      const lvl = r >= 90 ? 'good' : r >= 60 ? 'mid' : 'bad'
      return `<li class="${m.model === cur ? 'cur' : ''}" title="${esc(m.model)}"><div class="mrow"><b>${esc(m.name)}</b>${m.family ? `<em class="fam f-${esc(m.family.toLowerCase())}">${esc(m.family)}</em>` : ''}<span class="rate ${lvl}">${r}%</span></div>`
        + `<div class="bar"><i class="${lvl}" style="width:${r}%"></i></div>`
        + `<small>${esc(m.via)} · สำเร็จ ${m.ok}/${m.n}${m.out ? ` · ตอบเฉลี่ย ${fmtNum(m.out)} tok` : ''}${tps ? ` · ${tps} tok/s` : ''}</small></li>`
    }).join('') : '<li class="muted small">ยังไม่มีข้อมูลจาก Omniroute</li>')

    // ไฟล์: แนบมา · รูป/กราฟที่ AI สร้าง · เอกสาร Canvas ที่แก้
    const fl = []
    for (const n of nodes) {
      for (const f of n.files ?? []) fl.push({ icon: f.dataUrl ? 'image' : 'file', name: f.name, meta: f.dataUrl ? 'รูปแนบ' : `${fmtNum(estTok(f.text))} tokens`, tag: 'แนบ', mid: n.id, text: f.text })
      if (n.image && n.content) fl.push({ icon: 'image', name: 'รูปที่สร้าง', meta: n.model || '', tag: 'สร้าง', mid: n.id, cls: 'gen' })
      for (const t of n.tools ?? []) for (const _ of t.images ?? []) fl.push({ icon: 'activity', name: 'กราฟจาก Python', meta: t.ms != null ? fmtMs(t.ms) : '', tag: 'สร้าง', mid: n.id, cls: 'gen' })
    }
    const spc = spaceById(S.chat?.space)
    for (const f of spc?.files ?? []) fl.push({ icon: 'file', name: f.name, meta: `${fmtNum(estTok(f.text))} tokens · ${spc.name}`, tag: 'ความรู้', text: f.text, cls: 'know' })
    const cv = cvRoot()?.canvas
    if (cv) fl.push({ icon: 'file-code', name: cv.title || 'Canvas', meta: `${cv.lang || 'text'} · ${(cv.text || '').split('\n').length} บรรทัด${cv.edits ? ` · AI แก้ ${cv.edits} ครั้ง` : ''}`, tag: 'แก้ไข', canvas: true, cls: 'edit' })
    $('#ctx-fcount').textContent = fl.length
    S.ctxFiles = fl
    setHtml($('#ctx-files'), fl.length
      ? fl.map((f, i) => `<li><button data-f="${i}" class="${f.cls ?? ''}">${ic(f.icon)}<span><b>${esc(f.name)}</b><small>${esc(f.meta)}</small></span><em>${f.tag}</em></button></li>`).join('')
      : '<li class="muted small empty-note">แนบไฟล์ หรือให้ AI สร้างไฟล์/กราฟ จะแสดงที่นี่</li>')

    // กิจกรรม (ล่าสุดอยู่บน) — แถวใหม่จะเลื่อนเข้ามา
    const log = []
    for (const n of nodes) {
      if (n.role === 'user') log.push({ k: n.id, icon: 'message', text: n.content ? n.content.slice(0, 60) : (n.files?.[0]?.name ?? 'ไฟล์แนบ'), ts: n.ts, cls: 'u' })
      if (n.role !== 'assistant') continue
      ;(n.tools ?? []).forEach((t, i) => log.push({ k: `${n.id}:${i}:${t.running ? 1 : 0}`, icon: t.running ? 'loader' : TOOL_ICON[t.name] ?? 'terminal', spin: t.running, text: toolLabel(t), ms: t.ms, ts: t.ts, cls: t.running ? 'run' : 't' }))
      if (n.error) log.push({ k: n.id + ':e', icon: 'alert', text: n.error.slice(0, 80), ts: n.ts, cls: 'e' })
      else if (n.done !== false) log.push({ k: n.id + ':d', icon: 'check', text: `ตอบเสร็จ${n.usage ? ` · ${fmtNum(n.usage.out)} tokens` : ''}`, ms: n.ms, ts: n.ts, cls: 'ok' })
      else log.push({ k: n.id + ':w', icon: 'loader', spin: true, text: n.content ? 'กำลังพิมพ์คำตอบ…' : 'กำลังคิด…', ts: n.ts, cls: 'run' })
    }
    const time = (ts) => (ts ? new Date(ts).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '')
    setHtml($('#ctx-log'), log.slice(-40).reverse().map((e) => {
      const fresh = !seenLog.has(e.k)
      seenLog.add(e.k)
      return `<li class="${e.cls}${fresh ? ' fresh' : ''}">${ic(e.icon, e.spin ? 'spin' : '')}<span>${esc(e.text)}</span><small>${e.ms != null ? fmtMs(e.ms) : time(e.ts)}</small></li>`
    }).join('') || '<li class="muted small empty-note">ยังไม่มีกิจกรรม</li>')
  }

  $('#ctx-files').onclick = (e) => {
    const b = e.target.closest('[data-f]')
    if (!b) return
    const f = S.ctxFiles[+b.dataset.f]
    if (f.canvas) return $('#cv-text').focus()
    if (f.text != null) return openCanvas({ title: f.name, lang: f.name.split('.').pop(), text: f.text })
    const el = $(`.m[data-id="${CSS.escape(f.mid)}"]`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.remove('flash')
    void el.offsetWidth
    el.classList.add('flash')
  }
  $('#input').addEventListener('input', scheduleCtx)

  // ───────────── เริ่ม ─────────────
  ;(async () => {
    try { S.settings = await api('/api/settings') } catch (e) { toast(e.message) }
    applyTheme(S.settings.theme || localStorage.theme || 'system')
    applyPrefs()
    await loadSpaces()
    route()
    loadChats()
    await Promise.all([loadModels(), loadModelStats(), loadTasks()])
    setCtx(localStorage.ctx === '1' || (localStorage.ctx == null && innerWidth >= 1280))
  })()
  // ───────────── sync ข้ามเครื่อง + อัปเดตแอพ ─────────────
  // PWA บนมือถือค้างอยู่ในหน่วยความจำได้เป็นวัน ๆ → ดึงข้อมูลใหม่ทุกครั้งที่กลับมาเปิดแอพ และทุก 15 วินาทีขณะเปิดดู
  const sig = (c) => `${c.title}|${c.messages.length}|${c.messages.at(-1)?.content?.length ?? 0}`
  let syncing = false
  async function sync() {
    if (document.hidden || syncing || !navigator.onLine) return
    syncing = true
    try {
      // มีเวอร์ชันใหม่ของแอพ → โหลดหน้าใหม่ (เฉพาะตอนว่าง ไม่ตัดคำตอบที่กำลังพิมพ์ออกมา)
      const { v } = await api('/api/version')
      if (v && v !== $('meta[name=build]')?.content && !S.busy && !$('#input').value.trim()) {
        toast('มีเวอร์ชันใหม่ กำลังอัปเดต…')
        return setTimeout(() => location.reload(), 600)
      }
      const s = await api('/api/settings')
      S.settings = s
      applyPrefs()
      if (!$('#settings').open) applyTheme(s.theme || 'system')
      loadSpaces(); loadChats(); loadTasks()
      // แชทที่เปิดอยู่ถูกแก้จากอีกเครื่อง → ดึงมาแสดง (ไม่แตะตอนกำลังตอบหรือกำลังแก้ข้อความ)
      const id = S.chat?.id
      // ข้ามช่วงที่เครื่องนี้เพิ่งบันทึก (server อาจยังเป็นของเก่า) และถ้าระหว่างรอ แชทในเครื่องเปลี่ยนไปแล้ว
      const idle = () => !S.busy && !S.saving && Date.now() - (S.savedAt || 0) > 4000
      if (id && !S.temp && idle() && !document.querySelector('.msg textarea')) {
        const before = sig(S.chat)
        const c = await api(`/api/chats/${encodeURIComponent(id)}`).catch(() => null)
        if (c && S.chat?.id === id && idle() && sig(S.chat) === before && sig(c) !== before) {
          if (!c.messages.some((n) => n.id === 'root')) c.messages.unshift({ id: 'root', role: 'root' })
          const grew = c.messages.length > S.chat.messages.length
          S.chat = c
          render(grew)
        }
      }
    } catch {} finally { syncing = false }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { sync(); swReg?.update().catch(() => {}) } })
  addEventListener('focus', sync)
  addEventListener('online', sync)
  setInterval(sync, 15_000)
  let swReg
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((r) => { swReg = r; r.update().catch(() => {}) }).catch(() => {})
  }
})()
