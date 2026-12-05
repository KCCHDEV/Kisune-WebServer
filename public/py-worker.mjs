// Python ใน browser (Pyodide) — รันใน Worker แยก, สถานะตัวแปรคงอยู่ข้ามการเรียก (เหมือน code interpreter)
// ตัว Python + stdlib โหลดจากเครื่อง (/public/pyodide) · แพ็กเกจเสริม (numpy, pandas, matplotlib …) โหลดจาก CDN ของ Pyodide เมื่อโค้ด import
import { loadPyodide, version } from '/public/pyodide/pyodide.mjs'

// โค้ดจากโมเดลห้ามเรียก API ของแอพนี้ (กัน prompt injection สั่งลบแชท/อ่านการตั้งค่า) — fetch ได้เฉพาะไฟล์ของ Pyodide
const realFetch = fetch
const CDN = 'https://cdn.jsdelivr.net/pyodide/'
globalThis.fetch = (input, init) => {
  const u = new URL(String(input?.url ?? input), location.href)
  const ok = (u.origin === location.origin && u.pathname.startsWith('/public/pyodide/')) || u.href.startsWith(CDN)
  return ok ? realFetch(input, init) : Promise.reject(new TypeError('network access is disabled in this sandbox'))
}
for (const k of ['XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'BroadcastChannel', 'indexedDB', 'caches'])
  Object.defineProperty(globalThis, k, { value: undefined, configurable: false })

let py
const ready = (async () => {
  py = await loadPyodide({ indexURL: '/public/pyodide/', packageBaseUrl: `${CDN}v${version}/full/` })
  py.FS.mkdirTree('/mnt/data')
})()

onmessage = async ({ data: { id, code, files } }) => {
  const out = []
  try {
    await ready
    for (const f of files ?? []) {
      const path = '/mnt/data/' + f.name.replace(/[\\/]/g, '_')
      if (f.text != null) py.FS.writeFile(path, f.text)
      else if (f.dataUrl) py.FS.writeFile(path, Uint8Array.from(atob(f.dataUrl.split(',')[1]), (c) => c.charCodeAt(0)))
    }
    py.setStdout({ batched: (s) => out.push(s) })
    py.setStderr({ batched: (s) => out.push(s) })
    await py.loadPackagesFromImports(code, { messageCallback: () => {} })
    if (/matplotlib/.test(code)) await py.runPythonAsync(`import matplotlib\nmatplotlib.use("AGG")`)
    const r = await py.runPythonAsync(code)
    if (r !== undefined && r !== null) out.push(String(r?.toString?.() ?? r))
    r?.destroy?.()
    // กราฟ matplotlib ที่ยังเปิดอยู่ → PNG ส่งกลับไปแสดง
    let images = []
    if (py.loadedPackages.matplotlib) {
      images = py.runPython(`
import io, base64, matplotlib.pyplot as _plt
_imgs = []
for _n in _plt.get_fignums():
    _b = io.BytesIO(); _plt.figure(_n).savefig(_b, format="png", dpi=110, bbox_inches="tight")
    _imgs.append("data:image/png;base64," + base64.b64encode(_b.getvalue()).decode())
_plt.close("all")
_imgs`).toJs()
    }
    postMessage({ id, text: out.join('\n') || '(ไม่มีผลลัพธ์)', images })
  } catch (e) {
    postMessage({ id, text: out.concat(String(e.message ?? e)).join('\n'), images: [] })
  }
}
