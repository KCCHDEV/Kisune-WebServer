// เครื่องมือที่โมเดลเรียกใช้ได้ (OpenAI function calling): ค้นเว็บ, อ่านหน้าเว็บ, รัน JavaScript
// ค้นเว็บ/อ่านเว็บทำที่เซิร์ฟเวอร์ (/api/search, /api/fetch) · รันโค้ดทำใน Web Worker ของ browser (แยกจากหน้าเว็บ ไม่มี DOM/cookie, จำกัดเวลา)
;(() => {
  const defs = [
    {
      type: 'function',
      function: {
        name: 'web_search',
        description: 'ค้นหาข้อมูลล่าสุดบนอินเทอร์เน็ต ใช้เมื่อคำถามต้องการข้อมูลปัจจุบัน ข่าว ราคา หรือสิ่งที่ไม่แน่ใจ แล้วอ้างอิงแหล่งที่มาเป็นลิงก์ markdown ในคำตอบ',
        parameters: { type: 'object', properties: { query: { type: 'string', description: 'คำค้นหา' } }, required: ['query'] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'image_search',
        description: 'ค้นรูปภาพจริงจากเว็บเพื่อแนบประกอบคำตอบ (สถานที่ อาหาร สัตว์ คน สินค้า สิ่งของ ข่าว) ได้ URL รูปกลับมา แล้วใส่ในคำตอบเป็น ![คำอธิบายสั้น](URL) ใช้เฉพาะ URL ที่ได้จากเครื่องมือนี้',
        parameters: { type: 'object', properties: { query: { type: 'string', description: 'คำค้นรูปที่เจาะจง เช่น "วัดพระแก้ว กรุงเทพ" ' } }, required: ['query'] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'fetch_url',
        description: 'อ่านเนื้อหาข้อความของหน้าเว็บจาก URL (เช่น ลิงก์ที่ผู้ใช้ให้มา หรือผลการค้นหาที่ต้องการรายละเอียด)',
        parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'run_javascript',
        description: 'รันโค้ด JavaScript เพื่อคำนวณ วิเคราะห์ข้อมูล หรือตรวจคำตอบให้แม่นยำ ใช้ console.log เพื่อแสดงผล ค่าของ expression สุดท้ายจะถูกส่งกลับด้วย ไม่มี DOM และไม่มีอินเทอร์เน็ต',
        parameters: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] },
      },
    },
    {
      type: "function",
      function: {
        name: "run_python",
        description: "รันโค้ด Python 3 (Pyodide) แบบ code interpreter: ตัวแปรคงอยู่ข้ามการเรียก, ใช้ numpy/pandas/matplotlib/scipy/sympy ได้, ไฟล์ที่ผู้ใช้แนบอยู่ที่ /mnt/data/<ชื่อไฟล์>, ใช้ print() แสดงผล, กราฟ matplotlib จะแสดงให้ผู้ใช้อัตโนมัติ (ไม่ต้อง savefig) ไม่มีอินเทอร์เน็ตจากในโค้ด",
        parameters: { type: "object", properties: { code: { type: "string" } }, required: ["code"] },
      },
    },
  ]

  // Python worker ตัวเดียวใช้ต่อเนื่อง (ตัวแปรคงอยู่) · เกินเวลา/ยกเลิก = ทิ้ง worker แล้วเริ่มใหม่ครั้งหน้า
  let py = null, seq = 0
  function runPython(code, files, signal, ms = 180000) {
    py ??= new Worker("/public/py-worker.mjs", { type: "module" })
    const w = py, id = ++seq
    return new Promise((res) => {
      const kill = (msg) => { if (py === w) { w.terminate(); py = null } done({ text: msg, images: [] }) }
      const t = setTimeout(() => kill(`Error: เกินเวลา ${ms / 1000} วินาที (เริ่ม Python ใหม่แล้ว ตัวแปรเดิมหายหมด)`), ms)
      const onAbort = () => kill("ยกเลิกแล้ว")
      signal?.addEventListener("abort", onAbort)
      function done(v) { clearTimeout(t); signal?.removeEventListener("abort", onAbort); w.removeEventListener("message", onMsg); res(v) }
      function onMsg(e) { if (e.data.id === id) done({ text: String(e.data.text).slice(0, 20000), images: e.data.images ?? [] }) }
      w.addEventListener("message", onMsg)
      w.onerror = (e) => { e.preventDefault?.(); kill("Error: เริ่ม Python ไม่ได้ " + (e.message ?? "")) }
      w.postMessage({ id, code, files })
    })
  }

  const post = async (url, body, signal) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`)
    return j
  }

  const WORKER = `
    // ปิดทางออกเครือข่าย: โค้ดจากโมเดลเรียก API ของแอพไม่ได้
    for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'BroadcastChannel', 'indexedDB', 'caches'])
      Object.defineProperty(self, k, { value: undefined, configurable: false })
    const out = []
    const fmt = (v) => typeof v === 'string' ? v : (() => { try { return JSON.stringify(v, null, 2) } catch { return String(v) } })()
    for (const k of ['log', 'info', 'warn', 'error']) console[k] = (...a) => out.push(a.map(fmt).join(' '))
    onmessage = async (e) => {
      try {
        let r
        try { r = await (0, eval)(e.data) } // expression สุดท้าย
        catch (err) { if (!(err instanceof SyntaxError)) throw err; r = await new (Object.getPrototypeOf(async function(){}).constructor)(e.data)() }
        if (r !== undefined) out.push('=> ' + fmt(r))
        postMessage(out.join('\\n') || '(ไม่มีผลลัพธ์)')
      } catch (err) { postMessage(out.concat('Error: ' + (err && err.message || err)).join('\\n')) }
    }`

  function runJs(code, signal, ms = 10000) {
    return new Promise((res) => {
      const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }))
      const w = new Worker(url)
      const end = (v) => { clearTimeout(t); w.terminate(); URL.revokeObjectURL(url); res(v) }
      const t = setTimeout(() => end(`Error: เกินเวลา ${ms / 1000} วินาที`), ms)
      signal?.addEventListener('abort', () => end('ยกเลิกแล้ว'))
      w.onmessage = (e) => end(String(e.data).slice(0, 20000))
      w.onerror = (e) => { e.preventDefault(); end('Error: ' + e.message) }
      w.postMessage(code)
    })
  }

  async function run(name, args, signal, ctx = {}) {
    try {
      if (name === 'web_search') {
        const { results } = await post('/api/search', { query: String(args.query ?? '') }, signal)
        return results.length ? results.map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet}`).join('\n\n') : 'ไม่พบผลการค้นหา'
      }
      if (name === 'image_search') {
        const { results } = await post('/api/images', { query: String(args.query ?? '') }, signal)
        return results.length ? results.map((r, i) => `[${i + 1}] ${r.title}\nรูป: ${r.image}\nที่มา: ${r.source}`).join('\n\n') : 'ไม่พบรูป'
      }
      if (name === 'fetch_url') {
        const { title, text } = await post('/api/fetch', { url: String(args.url ?? '') }, signal)
        return `# ${title}\n\n${text}`
      }
      if (name === 'run_javascript') return await runJs(String(args.code ?? ''), signal)
      if (name === 'run_python') return await runPython(String(args.code ?? ''), ctx.files ?? [], signal)
      return `ไม่รู้จักเครื่องมือ ${name}`
    } catch (e) {
      if (e.name === 'AbortError') throw e
      return 'Error: ' + e.message
    }
  }

  window.chatTools = { defs, run, runJs, runPython }
})()
