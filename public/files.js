// ดึงข้อความจากเอกสารแนบ: PDF (pdf.js ในเครื่อง), Word .docx และ PowerPoint .pptx (แตก zip เองด้วย DecompressionStream)
;(() => {
  async function pdfText(file) {
    const pdfjs = await import('/public/pdfjs/pdf.min.mjs')
    pdfjs.GlobalWorkerOptions.workerSrc = '/public/pdfjs/pdf.worker.min.mjs'
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
    const pages = []
    for (let i = 1; i <= Math.min(doc.numPages, 300); i++) {
      const c = await (await doc.getPage(i)).getTextContent()
      pages.push(c.items.map((it) => it.str + (it.hasEOL ? '\n' : '')).join(''))
    }
    if (doc.numPages > 300) pages.push(`… (ตัดเหลือ 300 จาก ${doc.numPages} หน้า)`)
    const text = pages.map((p, i) => `[หน้า ${i + 1}]\n${p.trim()}`).join('\n\n')
    if (!pages.join('').trim()) throw new Error('PDF นี้ไม่มีข้อความ (อาจเป็นภาพสแกน — ลองแนบเป็นรูปแทน)')
    return text
  }

  // อ่าน zip จาก central directory แล้วคืน Map ชื่อไฟล์ → Uint8Array (รองรับ stored/deflate ซึ่งเป็นแบบที่ Office ใช้)
  async function unzip(buf, want) {
    const v = new DataView(buf), u8 = new Uint8Array(buf)
    let eocd = -1
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break }
    if (eocd < 0) throw new Error('ไฟล์เสียหายหรือไม่ใช่เอกสาร Office')
    const n = v.getUint16(eocd + 10, true)
    let p = v.getUint32(eocd + 16, true)
    const out = new Map()
    const dec = new TextDecoder()
    for (let k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true)
      const nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true)
      const off = v.getUint32(p + 42, true)
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl))
      p += 46 + nl + el + cl
      if (!want(name)) continue
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true)
      const raw = u8.subarray(start, start + size)
      if (method === 0) out.set(name, raw)
      else if (method === 8) out.set(name, new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()))
    }
    return out
  }

  const xmlText = (xml) =>
    xml
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:br\/>|<\/w:p>|<\/a:p>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&(lt|gt|amp|quot|apos);/g, (_, e) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[e])
      .replace(/\n{3,}/g, '\n\n')
      .trim()

  async function officeText(file) {
    const buf = await file.arrayBuffer()
    const dec = new TextDecoder()
    if (/\.docx$/i.test(file.name)) {
      const m = await unzip(buf, (n) => n === 'word/document.xml')
      if (!m.size) throw new Error('ไม่พบเนื้อหาในไฟล์ Word')
      return xmlText(dec.decode(m.get('word/document.xml')))
    }
    const m = await unzip(buf, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    return [...m]
      .sort((a, b) => parseInt(a[0].match(/\d+/)) - parseInt(b[0].match(/\d+/)))
      .map(([, x], i) => `[สไลด์ ${i + 1}]\n${xmlText(dec.decode(x))}`)
      .join('\n\n')
  }

  /** คืนข้อความของเอกสาร หรือ null ถ้าไม่ใช่ชนิดที่รองรับ */
  window.extractDoc = async (file) => {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return pdfText(file)
    if (/\.(docx|pptx)$/i.test(file.name)) return officeText(file)
    return null
  }
})()
