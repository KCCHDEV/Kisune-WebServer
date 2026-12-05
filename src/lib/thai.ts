/** ข้อมูลอ้างอิงของประกาศที่ดิน + ตัวช่วยจัดรูปแบบตัวเลข */

export const PROVINCES = [
  'กรุงเทพมหานคร', 'กระบี่', 'กาญจนบุรี', 'กาฬสินธุ์', 'กำแพงเพชร', 'ขอนแก่น', 'จันทบุรี', 'ฉะเชิงเทรา', 'ชลบุรี', 'ชัยนาท',
  'ชัยภูมิ', 'ชุมพร', 'เชียงราย', 'เชียงใหม่', 'ตรัง', 'ตราด', 'ตาก', 'นครนายก', 'นครปฐม', 'นครพนม',
  'นครราชสีมา', 'นครศรีธรรมราช', 'นครสวรรค์', 'นนทบุรี', 'นราธิวาส', 'น่าน', 'บึงกาฬ', 'บุรีรัมย์', 'ปทุมธานี', 'ประจวบคีรีขันธ์',
  'ปราจีนบุรี', 'ปัตตานี', 'พระนครศรีอยุธยา', 'พังงา', 'พัทลุง', 'พิจิตร', 'พิษณุโลก', 'เพชรบุรี', 'เพชรบูรณ์', 'แพร่',
  'พะเยา', 'ภูเก็ต', 'มหาสารคาม', 'มุกดาหาร', 'แม่ฮ่องสอน', 'ยโสธร', 'ยะลา', 'ร้อยเอ็ด', 'ระนอง', 'ระยอง',
  'ราชบุรี', 'ลพบุรี', 'ลำปาง', 'ลำพูน', 'เลย', 'ศรีสะเกษ', 'สกลนคร', 'สงขลา', 'สตูล', 'สมุทรปราการ',
  'สมุทรสงคราม', 'สมุทรสาคร', 'สระแก้ว', 'สระบุรี', 'สิงห์บุรี', 'สุโขทัย', 'สุพรรณบุรี', 'สุราษฎร์ธานี', 'สุรินทร์', 'หนองคาย',
  'หนองบัวลำภู', 'อ่างทอง', 'อำนาจเจริญ', 'อุดรธานี', 'อุตรดิตถ์', 'อุทัยธานี', 'อุบลราชธานี',
] as const

/** จังหวัดยอดนิยม (แสดงหน้าแรก) */
/** จังหวัดที่เว็บเน้นเป็นพิเศษ: ตั้งเป็นค่าเริ่มต้นในฟอร์มค้นหา/ลงประกาศ และแสดงเด่นที่หน้าแรก */
export const FOCUS_PROVINCE = 'ลำพูน'

/** 8 อำเภอของจังหวัดลำพูน (เมืองลำพูน คืออำเภอเมืองและที่ตั้งศาลากลางจังหวัด) */
export const LAMPHUN_DISTRICTS = ['เมืองลำพูน', 'ป่าซาง', 'บ้านธิ', 'แม่ทา', 'ลี้', 'บ้านโฮ่ง', 'ทุ่งหัวช้าง', 'เวียงหนองล่อง'] as const

/** จังหวัดยอดนิยม: ลำพูนก่อน ตามด้วยจังหวัดใกล้เคียง */
export const POPULAR_PROVINCES = ['ลำพูน', 'เชียงใหม่', 'ลำปาง', 'เชียงราย', 'พะเยา', 'แพร่', 'กรุงเทพมหานคร', 'ชลบุรี'] as const

export const LAND_TYPES = ['ที่ดินเปล่า', 'ที่ดินจัดสรร', 'ที่ดินเกษตร / สวน / ไร่นา', 'ที่ดินพาณิชย์', 'ที่ดินติดทะเล / ริมน้ำ', 'ที่ดินพร้อมสิ่งปลูกสร้าง'] as const

export const DEED_TYPES = ['โฉนดที่ดิน', 'น.ส.4 จ.', 'น.ส.3 ก.', 'น.ส.3', 'ส.ป.ก. 4-01', 'อื่นๆ'] as const

export const SORTS = {
  new: { label: 'ใหม่ล่าสุด', sql: 'l.id DESC' },
  priceAsc: { label: 'ราคาต่ำ → สูง', sql: 'l.price ASC, l.id DESC' },
  priceDesc: { label: 'ราคาสูง → ต่ำ', sql: 'l.price DESC, l.id DESC' },
  sqwahAsc: { label: 'ราคา/ตร.ว. ต่ำ → สูง', sql: '(l.price * 1.0 / l.area_sqwah) ASC, l.id DESC' },
  areaDesc: { label: 'เนื้อที่มากสุด', sql: 'l.area_sqwah DESC, l.id DESC' },
} as const
export type SortKey = keyof typeof SORTS

export const STATUS_LABEL = { active: 'กำลังขาย', sold: 'ขายแล้ว', hidden: 'ซ่อน' } as const
export const MODERATION_LABEL = { pending: 'รอตรวจ', approved: 'อนุมัติแล้ว', rejected: 'ไม่อนุมัติ' } as const

/** 1 ไร่ = 4 งาน = 400 ตารางวา */
export const toSqwah = (rai: number, ngan: number, wah: number) => Math.round((rai * 400 + ngan * 100 + wah) * 100) / 100

export function formatArea(sqwah: number): string {
  const rai = Math.floor(sqwah / 400)
  const ngan = Math.floor((sqwah % 400) / 100)
  const wah = Math.round(((sqwah % 400) % 100) * 100) / 100
  return [rai && `${rai} ไร่`, ngan && `${ngan} งาน`, (wah || (!rai && !ngan)) && `${wah} ตร.ว.`].filter(Boolean).join(' ')
}

export const formatPrice = (n: number) => `฿${n.toLocaleString('en-US')}`

/** ราคาแบบย่อ: 1.25 ล้านบาท */
export function formatPriceShort(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)} ล้านบาท`
  if (n >= 1_000) return `${+(n / 1_000).toFixed(1)} พันบาท`
  return `${n} บาท`
}

export const pricePerSqwah = (price: number, sqwah: number) => (sqwah > 0 ? Math.round(price / sqwah) : 0)

export function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso.replace(' ', 'T') + 'Z').getTime()) / 1000
  if (s < 60) return 'เมื่อสักครู่'
  if (s < 3600) return `${Math.floor(s / 60)} นาทีที่แล้ว`
  if (s < 86400) return `${Math.floor(s / 3600)} ชั่วโมงที่แล้ว`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} วันที่แล้ว`
  return new Date(iso.replace(' ', 'T') + 'Z').toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' })
}

/** วันที่แบบไทย จากค่า datetime ของ SQLite (UTC) */
export const formatDate = (iso: string | null, withTime = false) =>
  iso
    ? new Date(iso.replace(' ', 'T') + 'Z').toLocaleString('th-TH', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
      })
    : ''
