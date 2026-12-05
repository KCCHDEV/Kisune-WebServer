// /my/agent — สมัคร / แก้โปรไฟล์นายหน้า · ดูสถานะการตรวจสอบ · ตอบรีวิว
import { defineRoute, t } from '@core/route'
import { Layout, PageHeader, Card, Button, Avatar, Stars, VerifiedMark } from '@components'
import { agents, AGENT_STATUS_LABEL, reviews, shortName, trustBadges, type Agent } from '../../../../lib/agents'
import type { User } from '../../../../lib/db'
import { audit } from '../../../../lib/cms'
import { formatDate, PROVINCES } from '../../../../lib/thai'
import { num } from '../../../../lib/query'
import { asFiles, deleteImages, saveImages } from '../../../../lib/uploads'

function AgentForm({ a, user }: { a: Agent | null; user: User }) {
  return (
    <form class="form lform" hx-post="/my/agent" hx-encoding="multipart/form-data" hx-target="#agent-result">
      <label>
        <span>ชื่อที่แสดง *</span>
        <input name="display_name" required maxlength="80" value={a?.display_name ?? user.name} />
      </label>
      <label>
        <span>บริษัท / สังกัด</span>
        <input name="company" maxlength="120" value={a?.company ?? ''} />
      </label>
      <label>
        <span>เลขใบอนุญาตนายหน้า *</span>
        <input name="license_no" required maxlength="60" value={a?.license_no ?? ''} placeholder="เช่น 12345/2565" />
        <small class="muted">ทีมงานจะตรวจสอบเลขนี้ก่อนแสดงตรายืนยัน · ถ้าแก้เลขนี้ ต้องรอตรวจใหม่</small>
      </label>
      <label>
        <span>ประสบการณ์ (ปี)</span>
        <input name="years_exp" type="number" min="0" max="60" value={String(a?.years_exp ?? 0)} />
      </label>
      <label class="span-all">
        <span>พื้นที่ให้บริการ (เลือกได้หลายจังหวัด — กด Ctrl/⌘ ค้างเพื่อเลือกหลายรายการ)</span>
        <select name="provinces" multiple="multiple" size="8">
          {PROVINCES.map((p) => (
            <option value={p} selected={a?.provinces.includes(p) ? true : undefined}>{p}</option>
          ))}
        </select>
      </label>
      <label class="span-all">
        <span>แนะนำตัว</span>
        <textarea name="bio" rows="5" maxlength="2000" safe placeholder="ความเชี่ยวชาญ ประเภทที่ดินที่ถนัด ผลงานที่ผ่านมา">{a?.bio ?? ''}</textarea>
      </label>
      <label class="span-all">
        <span>รูปโปรไฟล์ (JPG / PNG / WebP ≤ 5 MB)</span>
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
      </label>
      <div class="span-all form-actions">
        <Button type="submit">{a ? 'บันทึกโปรไฟล์' : 'ส่งใบสมัครให้ทีมงานตรวจสอบ'}</Button>
        <div id="agent-result" class="result-area"></div>
      </div>
    </form>
  )
}

export default function MyAgent({ user }: { user: User }) {
  const a = agents.byUser(user.id)
  const received = a ? reviews.received(a.id) : []
  return (
    <Layout title="โปรไฟล์นายหน้า" path="/my" user={user} noindex>
      <PageHeader back={{ href: '/my', label: 'ประกาศของฉัน' }} title="โปรไฟล์นายหน้า" lead="ลงทะเบียนเป็นนายหน้าเพื่อแสดงตราความน่าเชื่อถือ รับรีวิว และให้ลูกค้าค้นหาคุณในไดเรกทอรีนายหน้า" />

      {a ? (
        <Card>
          <div class="astatus">
            <Avatar agent={a} size={64} />
            <div>
              <p class="astatus-line">
                <span class={`status ${a.status === 'verified' ? '' : a.status === 'pending' ? 'status-pending' : 'status-rejected'}`} safe>{AGENT_STATUS_LABEL[a.status]}</span>
                {a.status === 'verified' ? <VerifiedMark /> : ''}
                <Stars value={a.rating} count={a.review_count} />
              </p>
              {a.status === 'pending' ? <p class="muted small">ทีมงานกำลังตรวจสอบข้อมูลและเลขใบอนุญาต โปรไฟล์จะแสดงในไดเรกทอรีหลังได้รับการยืนยัน</p> : ''}
              {a.status === 'rejected' ? <p class="error" safe>{`ไม่ผ่านการตรวจสอบ: ${a.reject_reason || 'ไม่ระบุเหตุผล'} — แก้ไขข้อมูลแล้วบันทึกเพื่อส่งตรวจใหม่`}</p> : ''}
              {a.status === 'suspended' ? <p class="error" safe>{`โปรไฟล์ถูกระงับ: ${a.reject_reason || 'ติดต่อทีมงาน'}`}</p> : ''}
              {a.status === 'verified' ? <p class="small"><a href={`/agents/${a.id}`}>ดูหน้าโปรไฟล์สาธารณะ →</a></p> : ''}
              {trustBadges(a).length ? <ul class="tbadges">{trustBadges(a).map((b) => <li title={b.hint} safe>{b.label}</li>)}</ul> : ''}
            </div>
          </div>
        </Card>
      ) : (
        <div class="alert alert-ok">ยังไม่ได้สมัครเป็นนายหน้า กรอกข้อมูลด้านล่าง — ทีมงานจะตรวจสอบภายหลังส่งใบสมัคร</div>
      )}

      <Card title={a ? 'แก้ไขโปรไฟล์' : 'สมัครเป็นนายหน้า'}>
        <AgentForm a={a} user={user} />
      </Card>

      {a ? (
        <>
          <h2 class="section-title msec" safe>{`รีวิวที่ได้รับ (${received.length})`}</h2>
          {received.length ? (
            <ul class="reviews">
              {received.map((r) => (
                <li class="review" id={`rv-${r.id}`}>
                  <div class="review-head">
                    <strong safe>{shortName(r.reviewer)}</strong>
                    <Stars value={r.rating} />
                    <span class="muted small" safe>{formatDate(r.created_at)}</span>
                  </div>
                  {r.comment ? <p class="prewrap" safe>{r.comment}</p> : ''}
                  <form class="form review-reply-form" hx-post={`/my/agent/reply/${r.id}`} hx-target={`#rv-${r.id}`} hx-swap="none">
                    <textarea name="reply" rows="2" maxlength="600" placeholder="ตอบกลับรีวิวนี้ (แสดงต่อสาธารณะ)" safe>{r.reply}</textarea>
                    <Button type="submit" variant="ghost">{r.reply ? 'แก้ไขคำตอบ' : 'ตอบกลับ'}</Button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <Card><p class="muted">ยังไม่มีรีวิว</p></Card>
          )}
        </>
      ) : (
        ''
      )}
    </Layout>
  )
}

export const POST = defineRoute({
  body: t.Object({
    display_name: t.String({ minLength: 1, maxLength: 80, error: 'กรอกชื่อที่แสดง' }),
    company: t.Optional(t.String({ maxLength: 120 })),
    license_no: t.String({ minLength: 3, maxLength: 60, error: 'กรอกเลขใบอนุญาตนายหน้า' }),
    years_exp: t.Optional(t.String({ maxLength: 3 })),
    bio: t.Optional(t.String({ maxLength: 2000 })),
    provinces: t.Optional(t.Union([t.String(), t.Array(t.String())])),
    photo: t.Optional(t.File({ maxSize: '5m', error: 'รูปโปรไฟล์ต้องไม่เกิน 5 MB' })),
  }),
  handler: async ({ body, user, set }) => {
    const u = user as User
    const provinces = [...new Set([body.provinces ?? []].flat())].filter((p) => (PROVINCES as readonly string[]).includes(p)).slice(0, 20)
    if (!provinces.length) {
      set.status = 422
      return <div class="alert alert-error">เลือกพื้นที่ให้บริการอย่างน้อย 1 จังหวัด</div>
    }
    const [photo] = await saveImages(asFiles(body.photo), 1)
    const { agent, oldPhoto } = agents.save(
      u.id,
      {
        display_name: body.display_name.trim(),
        company: (body.company ?? '').trim(),
        license_no: body.license_no.trim(),
        bio: (body.bio ?? '').trim(),
        provinces,
        years_exp: Math.min(60, Math.trunc(num(body.years_exp) ?? 0)),
      },
      photo,
    )
    if (oldPhoto) await deleteImages([oldPhoto])
    audit.log(u.id, 'บันทึกโปรไฟล์นายหน้า', `agent:${agent.id}`, agent.display_name)
    set.headers['HX-Refresh'] = 'true'
    return ''
  },
})
