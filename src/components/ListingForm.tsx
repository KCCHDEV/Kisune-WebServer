import type { ListingView } from '../lib/db'
import { DEED_TYPES, FOCUS_PROVINCE, LAMPHUN_DISTRICTS, LAND_TYPES, PROVINCES } from '../lib/thai'
import type { PropsWithChildren } from '@kitajs/html'
import Button from './ui/Button'

function Field({ label, children, wide }: PropsWithChildren<{ label: string; wide?: boolean }>) {
  return (
    <label class={wide ? 'span-all' : ''}>
      <span safe>{label}</span>
      {children}
    </label>
  )
}

/** ฟอร์มลงประกาศ / แก้ไข (multipart ผ่าน htmx) */
export default function ListingForm({ l, maxImages }: { l?: ListingView; maxImages: number }) {
  const rai = l ? Math.floor(l.area_sqwah / 400) : ''
  const ngan = l ? Math.floor((l.area_sqwah % 400) / 100) : ''
  const wah = l ? Math.round(((l.area_sqwah % 400) % 100) * 100) / 100 : ''
  const sel = (a: string, b?: string) => (a === b ? true : undefined)

  return (
    <form
      class="form lform"
      hx-post={l ? `/post/${l.id}/edit` : '/post'}
      hx-encoding="multipart/form-data"
      hx-target="#form-result"
      hx-disabled-elt="find button[type=submit]"
    >
      <h3 class="span-all form-sec">ข้อมูลหลัก</h3>
      <Field label="หัวข้อประกาศ *" wide>
        <input name="title" required minlength="5" maxlength="150" value={l?.title ?? ''} placeholder="เช่น ขายที่ดินสวย 2 ไร่ ติดถนนลาดยาง ใกล้ตลาด" />
      </Field>
      <Field label="ประเภทที่ดิน *">
        <select name="land_type" required>
          <option value="">เลือก…</option>
          {LAND_TYPES.map((x) => <option value={x} selected={sel(x, l?.land_type)}>{x}</option>)}
        </select>
      </Field>
      <Field label="เอกสารสิทธิ์ *">
        <select name="deed_type" required>
          <option value="">เลือก…</option>
          {DEED_TYPES.map((x) => <option value={x} selected={sel(x, l?.deed_type)}>{x}</option>)}
        </select>
      </Field>
      <Field label="ราคาขาย (บาท) *">
        <input name="price" type="number" required min="1000" step="1" inputmode="numeric" value={l ? String(l.price) : ''} placeholder="2500000" />
      </Field>
      <h3 class="span-all form-sec">เนื้อที่</h3>
      <div class="span-all area-row">
        <Field label="เนื้อที่: ไร่"><input name="rai" type="number" min="0" step="1" value={String(rai)} placeholder="0" /></Field>
        <Field label="งาน (0-3)"><input name="ngan" type="number" min="0" max="3" step="1" value={String(ngan)} placeholder="0" /></Field>
        <Field label="ตารางวา"><input name="wah" type="number" min="0" step="0.01" value={String(wah)} placeholder="0" /></Field>
      </div>
      <h3 class="span-all form-sec">ที่ตั้งและทางเข้า</h3>
      <Field label="จังหวัด *">
        <select name="province" required>
          <option value="">เลือก…</option>
          {PROVINCES.map((x) => <option value={x} selected={sel(x, l?.province ?? FOCUS_PROVINCE)}>{x}</option>)}
        </select>
      </Field>
      <Field label="อำเภอ / เขต">
        <input name="district" maxlength="80" list="lp-districts" value={l?.district ?? ''} placeholder="เช่น เมืองลำพูน" />
        <datalist id="lp-districts">{LAMPHUN_DISTRICTS.map((d) => <option value={d}></option>)}</datalist>
      </Field>
      <Field label="ตำบล / แขวง"><input name="subdistrict" maxlength="80" value={l?.subdistrict ?? ''} /></Field>
      <Field label="หน้ากว้างติดถนน (เมตร)"><input name="frontage_m" type="number" min="0" step="0.1" value={l?.frontage_m != null ? String(l.frontage_m) : ''} /></Field>
      <Field label="ถนน / ทางเข้า"><input name="road_access" maxlength="200" value={l?.road_access ?? ''} placeholder="ถนนลาดยาง 2 เลน" /></Field>
      <Field label="สาธารณูปโภค"><input name="utilities" maxlength="200" value={l?.utilities ?? ''} placeholder="ไฟฟ้า ประปา" /></Field>
      <Field label="ลิงก์แผนที่ (Google Maps)" wide>
        <input name="map_url" type="url" maxlength="500" value={l?.map_url ?? ''} placeholder="https://maps.google.com/..." />
      </Field>
      <h3 class="span-all form-sec">รายละเอียดและรูปภาพ</h3>
      <Field label="รายละเอียดเพิ่มเติม" wide>
        <textarea name="description" rows="6" maxlength="5000" safe placeholder="สภาพที่ดิน จุดเด่น ใกล้อะไร เหตุผลที่ขาย เงื่อนไขการโอน…">{l?.description ?? ''}</textarea>
      </Field>

      {l && l.images.length ? (
        <fieldset class="span-all keep">
          <legend>รูปปัจจุบัน (เอาเครื่องหมายออกเพื่อลบ)</legend>
          {l.images.map((img) => (
            <label class="keep-item">
              <input type="checkbox" name="keep" value={img} checked />
              <img src={`/uploads/${img}`} alt="" loading="lazy" />
            </label>
          ))}
        </fieldset>
      ) : (
        ''
      )}
      <Field label={`เพิ่มรูป (JPG / PNG / WebP ไม่เกิน 5 MB ต่อรูป รวมไม่เกิน ${maxImages} รูป)`} wide>
        <input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple />
      </Field>

      <div class="span-all">
        <Button type="submit">{l ? 'บันทึกการแก้ไข' : 'ลงประกาศ'}</Button>
        <div id="form-result" class="result-area"></div>
      </div>
    </form>
  )
}
