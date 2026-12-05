import { LAND_TYPES, DEED_TYPES, FOCUS_PROVINCE, LAMPHUN_DISTRICTS, PROVINCES, SORTS } from '../lib/thai'

export type Filters = {
  q?: string
  province?: string
  district?: string
  landType?: string
  deed?: string
  minPrice?: number
  maxPrice?: number
  minRai?: number
  maxRai?: number
  sort?: string
}

export const PRICE_STEPS = [100_000, 300_000, 500_000, 1_000_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000, 20_000_000, 50_000_000, 100_000_000]
export const RAI_STEPS = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 500]

const priceLabel = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000} ล้าน` : `${(n / 1_000).toLocaleString('en-US')} พัน`)

function Select({ name, value, label, options }: { name: string; value?: string | number; label: string; options: { v: string | number; t: string }[] }) {
  return (
    <label>
      <span safe>{label}</span>
      <select name={name}>
        <option value="">ทั้งหมด</option>
        {options.map((o) => (
          <option value={String(o.v)} selected={String(o.v) === String(value ?? '')} safe>
            {o.t}
          </option>
        ))}
      </select>
    </label>
  )
}

/** ฟอร์มค้นหา (GET /land) · compact = แถวเดียวสำหรับหน้าแรก */
export default function SearchForm({ f = {}, compact }: { f?: Filters; compact?: boolean }) {
  return (
    <form class={`sform ${compact ? 'sform-compact' : ''}`} action="/land" method="get" role="search">
      <label class="sform-q">
        <span>คำค้นหา</span>
        <input type="search" name="q" value={f.q ?? ''} placeholder="ทำเล, ชื่อโครงการ, อำเภอ, ตำบล…" maxlength="100" />
      </label>
      {/* หน้าแรก (compact) เลือกลำพูนไว้ให้ก่อน · หน้าค้นหาเต็มเริ่มจาก "ทั้งหมด" */}
      <Select name="province" value={f.province ?? (compact ? FOCUS_PROVINCE : undefined)} label="จังหวัด" options={PROVINCES.map((p) => ({ v: p, t: p }))} />
      <Select name="landType" value={f.landType} label="ประเภทที่ดิน" options={LAND_TYPES.map((p) => ({ v: p, t: p }))} />
      {compact ? (
        ''
      ) : (
        <>
          <Select name="district" value={f.district} label={`อำเภอ (จ.${FOCUS_PROVINCE})`} options={LAMPHUN_DISTRICTS.map((d) => ({ v: d, t: d }))} />
          <Select name="deed" value={f.deed} label="เอกสารสิทธิ์" options={DEED_TYPES.map((p) => ({ v: p, t: p }))} />
          <Select name="minPrice" value={f.minPrice} label="ราคาตั้งแต่" options={PRICE_STEPS.map((n) => ({ v: n, t: priceLabel(n) }))} />
          <Select name="maxPrice" value={f.maxPrice} label="ราคาไม่เกิน" options={PRICE_STEPS.map((n) => ({ v: n, t: priceLabel(n) }))} />
          <Select name="minRai" value={f.minRai} label="เนื้อที่ตั้งแต่ (ไร่)" options={RAI_STEPS.map((n) => ({ v: n, t: String(n) }))} />
          <Select name="maxRai" value={f.maxRai} label="เนื้อที่ไม่เกิน (ไร่)" options={RAI_STEPS.map((n) => ({ v: n, t: String(n) }))} />
          <label>
            <span>เรียงตาม</span>
            <select name="sort">
              {Object.entries(SORTS).map(([k, s]) => (
                <option value={k} selected={k === (f.sort ?? 'new')}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <div class="sform-actions">
        <button class="btn btn-primary" type="submit">ค้นหา</button>
        {compact ? '' : <a href="/land" class="btn btn-outline">ล้างตัวกรอง</a>}
      </div>
      {compact ? <a href="/land" class="sform-more">ตัวกรองละเอียด (ราคา เนื้อหา เอกสารสิทธิ์) →</a> : ''}
    </form>
  )
}
