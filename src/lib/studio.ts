/** ข้อความและค่าคงที่ของเว็บ Yurachi Studio — แก้ copy ได้ที่นี่โดยไม่ต้องแตะ layout */
import donationRecords from '../data/donations.json'

export const SITE_URL = 'https://yurachistudio.netlify.app'
export const navLinks = [
  { href: '/#top', label: 'หน้าแรก' },
  { href: '/#works', label: 'ผลงาน' },
  { href: '/#process', label: 'ขั้นตอน' },
  { href: '/#services', label: 'บริการ' },
  { href: '/#board', label: 'กระดาน' },
  { href: '/#contact', label: 'ติดต่อ' },
]
export const contactEmail = 'hello@yurachi.studio'
export const DONATE_URL = 'https://www.facebook.com/phu.phid.hwang.tlxd.pi.kxlf/'

/** class ชุดเดียวกับ lib/ui.tsx ของเว็บเดิม */
export const label = 'font-mono text-[11px] leading-none font-medium tracking-[0.17em] uppercase'
export const micro = 'font-mono text-[10px] leading-none tracking-[0.13em] uppercase'
export const delay = (seconds: number) => `--d:${seconds}s`

export interface Supporter {
  id: string
  name: string
  amount: number
  date: string
  message: string
  avatar?: string
}

/** เฉพาะรายการที่ยืนยันแล้วเท่านั้นที่เผยแพร่ได้ */
export function listConfirmedDonations(): Supporter[] {
  const records: unknown = donationRecords
  if (!Array.isArray(records)) return []
  return records
    .flatMap((r): Supporter[] => {
      if (
        !r || typeof r !== 'object' || r.status !== 'confirmed' ||
        typeof r.id !== 'string' || !r.id ||
        typeof r.name !== 'string' || !r.name.trim() ||
        typeof r.amount !== 'number' || !Number.isFinite(r.amount) || r.amount <= 0 ||
        typeof r.date !== 'string' || !Number.isFinite(Date.parse(r.date)) ||
        typeof r.message !== 'string'
      )
        return []
      return [{
        id: r.id,
        name: r.name.trim().slice(0, 80),
        amount: r.amount,
        date: r.date,
        message: r.message.slice(0, 2000),
        avatar:
          typeof r.avatar === 'string' && /^\/images\/supporters\/[a-zA-Z0-9_-]+\.(webp|png|jpg)$/.test(r.avatar)
            ? r.avatar
            : undefined,
      }]
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
}

export interface Project {
  id: string
  slug: string
  title: string
  summary: string
  kind: 'tool' | 'project'
  mode: 'internal' | 'external'
  target: string
}

/** โปรเจกต์ที่เผยแพร่ในเว็บเดิม (เดิมอยู่ใน projects.sqlite) */
export const projects: Project[] = [
  {
    id: 'studio-file-drop', slug: 'file-drop', title: 'ฝากไฟล์ฟรี',
    summary: 'ฝากไฟล์สูงสุด 512 MB ต่อไฟล์ แชร์ด้วยลิงก์ เก็บได้สูงสุด 3 เดือน ไฟล์ยิ่งใหญ่ยิ่งเก็บได้สั้นลง',
    kind: 'tool', mode: 'internal', target: '/files',
  },
  {
    id: 'studio-ai-rank', slug: 'ai-rank', title: 'AI Rank by User',
    summary: 'จัดอันดับโมเดล AI จากประสบการณ์ผู้ใช้ ให้คะแนน 1–5 ดาว แล้วค้นหาโมเดลที่ชุมชนชื่นชอบ',
    kind: 'project', mode: 'internal', target: '/ai-rank',
  },
  {
    id: 'studio-tchat', slug: 'tchat', title: 'TChat',
    summary: 'สร้างห้อง พูดคุยกับเพื่อน และแชร์ลิงก์ รูปภาพหรือวิดีโอได้ด้วยบัญชี Yurachi Studio',
    kind: 'project', mode: 'internal', target: '/tchat',
  },
  {
    id: 'studio-horari', slug: 'horari-hosting', title: 'Yurachi Hosting',
    summary: 'เช่าเซิร์ฟเวอร์ เปิดเมื่อใช้ จ่ายตามเวลา พร้อมคำนวณค่าใช้จ่าย',
    kind: 'project', mode: 'internal', target: '/horari-hosting',
  },
  {
    id: 'studio-lamphun-info', slug: 'lamphun-info', title: 'Lamphun Info',
    summary: 'เว็บข่าวสารเมืองลำพูน รวบรวมข่าว ประกาศ กิจกรรม และข้อมูลสภาพอากาศของจังหวัดลำพูน อ่านได้สะดวกและต่อเนื่อง',
    kind: 'project', mode: 'external', target: 'https://lamphun.info',
  },
  {
    id: 'studio-teedindee', slug: 'teedindee', title: 'ที่ดินดี',
    summary: 'ตลาดซื้อขายที่ดินลำพูน ลงประกาศขายฟรี ติดต่อเจ้าของโดยตรง ครอบคลุมเมืองลำพูน ป่าซาง บ้านธิ แม่ทา ลี้ และทั่วจังหวัด',
    kind: 'project', mode: 'external', target: 'https://teedindee.lamphun.info/',
  },
]

/** ใส่ JSON ลงใน <script type="application/json"> อย่างปลอดภัย */
export const jsonForScript = (value: unknown) =>
  JSON.stringify(value).replace(/</g, '\u003c').replace(/\u2028/g, '\u2028').replace(/\u2029/g, '\u2029')
