/**
 * Markdown แบบย่อสำหรับเนื้อหาจากหลังบ้าน — escape HTML ทั้งหมดก่อน แล้วจึงแปลงไวยากรณ์ที่อนุญาต
 * จึงฝัง <script> หรือ attribute แปลกๆ ไม่ได้ · ลิงก์รับเฉพาะ http(s), mailto, tel และ path ในเว็บ
 *
 *   ## หัวข้อ   ### หัวข้อย่อย   **หนา**   *เอียง*   [ข้อความ](url)   ![รูป](/uploads/x.jpg)
 *   - รายการ    1. รายการ        > อ้างอิง   ---  (เส้นคั่น)
 */
import { Html } from '@kitajs/html'

const SAFE_URL = /^(https?:\/\/|mailto:|tel:|\/(?!\/))[^\s"'<>]*$/i

function inline(s: string): string {
  // s ถูก escape แล้ว: &, <, >, ", ' เป็น entity
  return s
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt: string, url: string) => {
      const u = url.replaceAll('&amp;', '&')
      return SAFE_URL.test(u) ? `<img src="${Html.escapeHtml(u)}" alt="${alt}" loading="lazy" />` : m
    })
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text: string, url: string) => {
      const u = url.replaceAll('&amp;', '&')
      if (!SAFE_URL.test(u)) return m
      const ext = /^https?:/i.test(u) ? ' target="_blank" rel="noopener noreferrer nofollow"' : ''
      return `<a href="${Html.escapeHtml(u)}"${ext}>${text}</a>`
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
}

export function markdown(src: string): string {
  const lines = Html.escapeHtml(src.replace(/\r\n?/g, '\n')).split('\n')
  const out: string[] = []
  let para: string[] = []
  let list: { tag: 'ul' | 'ol'; items: string[] } | null = null

  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br />')}</p>`)
    para = []
  }
  const flushList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`)
    list = null
  }

  for (const raw of lines) {
    const line = raw.trimEnd()
    let m: RegExpExecArray | null
    if (!line.trim()) {
      flushPara()
      flushList()
    } else if ((m = /^(#{2,4})\s+(.+)$/.exec(line))) {
      flushPara()
      flushList()
      const level = m[1]!.length
      out.push(`<h${level}>${inline(m[2]!)}</h${level}>`)
    } else if (/^-{3,}$/.test(line)) {
      flushPara()
      flushList()
      out.push('<hr />')
    } else if ((m = /^&gt;\s?(.*)$/.exec(line))) {
      flushPara()
      flushList()
      out.push(`<blockquote>${inline(m[1]!)}</blockquote>`)
    } else if ((m = /^\s*[-*]\s+(.+)$/.exec(line)) || (m = /^\s*\d+[.)]\s+(.+)$/.exec(line))) {
      flushPara()
      const tag = /^\s*\d/.test(line) ? 'ol' : 'ul'
      if (list && list.tag !== tag) flushList()
      list ??= { tag, items: [] }
      list.items.push(m[1]!)
    } else {
      flushList()
      para.push(line)
    }
  }
  flushPara()
  flushList()
  return out.join('\n')
}

/** ข้อความล้วน (สำหรับคำอธิบาย SEO / ตัวอย่างบทความ) */
export const plainText = (src: string, max = 160) =>
  src
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#*>`_-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

/** slug สำหรับ URL: ตัวอักษร (รวมภาษาไทย) ตัวเลข และขีด */
export const slugify = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)

export const SLUG = /^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u
