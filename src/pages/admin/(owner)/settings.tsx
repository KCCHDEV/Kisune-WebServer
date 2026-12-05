// /admin/settings — ตั้งค่าเว็บ (ค่าทั้งหมดกำหนดใน SETTINGS ของ src/lib/cms.ts)
import { AdminLayout, Card, Button } from '@components'
import type { RouteContext } from '@core/route'
import type { User } from '../../../lib/db'
import { audit, settings, SETTINGS, type SettingKey } from '../../../lib/cms'

const entries = Object.entries(SETTINGS) as [SettingKey, (typeof SETTINGS)[SettingKey]][]
const groups = [...new Set(entries.map(([, d]) => d.group))]

export default function SettingsPage({ user }: { user: User }) {
  const values = settings.all()
  return (
    <AdminLayout title="ตั้งค่าเว็บ" path="/admin/settings" user={user}>
      <form class="settings-form" hx-post="/admin/settings" hx-target="#settings-result">
        {groups.map((g) => (
          <Card title={g}>
            <div class="form lform">
              {entries
                .filter(([, d]) => d.group === g)
                .map(([key, d]) => (
                  <label class={d.type === 'textarea' ? 'span-all' : d.type === 'bool' ? 'check span-all' : ''}>
                    {d.type === 'bool' ? (
                      <>
                        <input type="checkbox" name={key} value="1" checked={values[key] === '1'} />
                        <span safe>{d.label}</span>
                      </>
                    ) : (
                      <>
                        <span safe>{d.label}</span>
                        {d.type === 'textarea' ? (
                          <textarea name={key} rows="3" maxlength="2000" safe>
                            {values[key]}
                          </textarea>
                        ) : (
                          <input name={key} type={d.type === 'number' ? 'number' : d.type === 'url' ? 'url' : d.type === 'color' ? 'color' : 'text'} value={values[key]} maxlength="500" min={d.type === 'number' ? '1' : undefined} max={d.type === 'number' ? '30' : undefined} />
                        )}
                      </>
                    )}
                    {'help' in d && d.help ? <small class="muted" safe>{d.help}</small> : ''}
                  </label>
                ))}
            </div>
          </Card>
        ))}
        <div class="sticky-save">
          <Button type="submit">บันทึกการตั้งค่า</Button>
          <span id="settings-result"></span>
        </div>
      </form>
    </AdminLayout>
  )
}

export const POST = ({ body, user }: RouteContext) => {
  const raw = (body ?? {}) as Record<string, string | string[]>
  const values: Partial<Record<SettingKey, string>> = {}
  for (const [key, d] of entries) {
    // checkbox ที่ไม่ติ๊กจะไม่ถูกส่งมา (ฟอร์มนี้ส่งทุกค่าเสมอ) → ไม่มี = ปิด
    if (d.type === 'bool') {
      values[key] = raw[key] ? '1' : '0'
      continue
    }
    let v = raw[key]
    if (v === undefined) continue
    if (Array.isArray(v)) v = v[v.length - 1]!
    v = String(v).trim().slice(0, 2000)
    if (d.type === 'number') v = String(Math.min(30, Math.max(1, Math.trunc(Number(v) || Number(d.default)))))
    if (d.type === 'url' && v && !/^https?:\/\//.test(v)) continue
    if (d.type === 'color' && !/^#[0-9a-f]{6}$/i.test(v)) continue
    values[key] = v
  }
  settings.save(values)
  audit.log((user as User).id, 'แก้ไขการตั้งค่าเว็บ', 'settings', Object.keys(values).length + ' ค่า')
  return <span class="ok-text">✓ บันทึกแล้ว</span>
}
