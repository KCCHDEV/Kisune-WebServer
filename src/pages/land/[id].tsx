// /land/:id — รายละเอียดประกาศ
import { defineRoute, t } from '@core/route'
import { Layout, Card, Button, LandImage, ListingCard, FavButton, Avatar, Stars, VerifiedMark } from '@components'
import { agents } from '../../lib/agents'
import { allow, clientIp, currentUser } from '../../lib/auth'
import { favorites, isPublic, isStaff, listings } from '../../lib/db'
import { formatArea, formatPrice, pricePerSqwah, timeAgo } from '../../lib/thai'
import NotFound from '../_404'

const mortgageScript = `
(function () {
  var f = document.getElementById('mortgage'); if (!f) return
  function calc() {
    var price = +f.dataset.price, down = +f.down.value / 100, rate = +f.rate.value / 100 / 12, n = +f.years.value * 12
    var loan = price * (1 - down), pay = rate ? loan * rate / (1 - Math.pow(1 + rate, -n)) : loan / n
    document.getElementById('mortgage-out').textContent = isFinite(pay) ? '฿' + Math.round(pay).toLocaleString('en-US') + ' / เดือน' : '-'
  }
  f.addEventListener('input', calc); calc()
})()
`

export const GET = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  handler: (ctx) => {
    const l = listings.find(ctx.params.id)
    const user = currentUser(ctx)
    const isOwner = !!user && !!l && l.owner_id === user.id
    // ยังไม่ผ่านตรวจ / ซ่อน / เจ้าของถูกระงับ = เห็นเฉพาะเจ้าของและทีมงาน
    if (!l || (!isPublic(l) && !isOwner && !isStaff(user))) {
      ctx.set.status = 404
      return <NotFound />
    }
    // นับยอดดูไม่เกิน 1 ครั้ง/ผู้ชม/ประกาศ/10 นาที
    if (!isOwner && allow(`view:${l.id}:${clientIp(ctx as never)}`, 1, 600)) listings.view(l.id)

    const place = [l.subdistrict && `ต.${l.subdistrict}`, l.district && `อ.${l.district}`, `จ.${l.province}`].filter(Boolean).join(' ')
    const saved = !!user && favorites.has(user.id, l.id)
    const related = listings.related(l)
    const agentRow = agents.byUser(l.owner_id)
    const agent = agentRow && agents.isPublic(agentRow) ? agentRow : null
    const spec: [string, string][] = [
      ['ประเภท', l.land_type],
      ['เอกสารสิทธิ์', l.deed_type],
      ['เนื้อที่', formatArea(l.area_sqwah)],
      ['ราคา/ตร.ว.', formatPrice(pricePerSqwah(l.price, l.area_sqwah))],
      ['หน้ากว้างติดถนน', l.frontage_m ? `${l.frontage_m} เมตร` : '-'],
      ['ทางเข้า / ถนน', l.road_access || '-'],
      ['สาธารณูปโภค', l.utilities || '-'],
      ['ที่ตั้ง', place],
    ]

    return (
      <Layout title={l.title} path="/land" user={user} description={`${l.title} ${formatArea(l.area_sqwah)} ${formatPrice(l.price)} ${place}`}>
        <p><a href="/land">← กลับไปผลการค้นหา</a></p>
        {l.moderation === 'pending' ? <div class="alert alert-warn">ประกาศนี้รอทีมงานตรวจสอบ ยังไม่แสดงต่อสาธารณะ</div> : ''}
        {l.moderation === 'rejected' ? <div class="alert alert-error" safe>{`ประกาศนี้ไม่ผ่านการตรวจ: ${l.reject_reason || 'ไม่ระบุเหตุผล'} — แก้ไขแล้วบันทึกเพื่อส่งตรวจใหม่`}</div> : ''}
        {l.status !== 'active' ? <div class="alert alert-error">{l.status === 'sold' ? 'ประกาศนี้ขายแล้ว' : 'ประกาศนี้ถูกซ่อนอยู่ (เห็นเฉพาะคุณ)'}</div> : ''}
        {isStaff(user) && !isOwner ? <p><a class="btn btn-sm btn-outline" href={`/admin/listings?q=${l.id}`}>จัดการในหลังบ้าน</a></p> : ''}

        <div class="detail">
          <div class="detail-main">
            <div class="gallery">
              <div class="gallery-main">
                {l.images.length ? <img id="main-img" src={`/uploads/${l.images[0]}`} alt={l.title} /> : <LandImage alt={l.title} />}
              </div>
              {l.images.length > 1 ? (
                <div class="gallery-thumbs">
                  {l.images.map((img, i) => (
                    <button type="button" class="thumb" data-src={`/uploads/${img}`} onclick="document.getElementById('main-img').src=this.dataset.src" aria-label={`รูปที่ ${i + 1}`}>
                      <img src={`/uploads/${img}`} alt="" loading="lazy" />
                    </button>
                  ))}
                </div>
              ) : (
                ''
              )}
            </div>

            <h1 class="detail-title" safe>{l.title}</h1>
            <p class="muted" safe>{`${place} · ลงประกาศ ${timeAgo(l.created_at)} · ดู ${l.views.toLocaleString('en-US')} ครั้ง`}</p>

            <Card title="ข้อมูลที่ดิน">
              <dl class="dl">
                {spec.map(([k, v]) => (
                  <>
                    <dt safe>{k}</dt>
                    <dd safe>{v}</dd>
                  </>
                ))}
              </dl>
            </Card>

            {l.description ? (
              <Card title="รายละเอียด">
                <p class="prewrap" safe>{l.description}</p>
              </Card>
            ) : (
              ''
            )}

            {/^https?:\/\//.test(l.map_url) ? (
              <Card title="แผนที่">
                <a href={l.map_url} target="_blank" rel="noopener noreferrer nofollow" class="btn btn-outline" hx-boost="false">เปิดแผนที่ ↗</a>
              </Card>
            ) : (
              ''
            )}

            <Card title="คำนวณค่างวดโดยประมาณ">
              <form id="mortgage" class="form" data-price={String(l.price)} onsubmit="return false">
                <label>เงินดาวน์ (%)<input name="down" type="number" value="20" min="0" max="90" /></label>
                <label>ดอกเบี้ย (%/ปี)<input name="rate" type="number" value="6.5" step="0.1" min="0" max="30" /></label>
                <label>ผ่อน (ปี)<input name="years" type="number" value="20" min="1" max="40" /></label>
              </form>
              <p class="mortgage-out" id="mortgage-out">-</p>
              <p class="muted small">ตัวเลขประมาณการเท่านั้น ไม่ใช่ข้อเสนอสินเชื่อ</p>
              <script>{mortgageScript}</script>
            </Card>
          </div>

          <aside class="detail-side">
            <Card>
              <p class="detail-price" safe>{formatPrice(l.price)}</p>
              <p class="muted" safe>{`${formatPrice(pricePerSqwah(l.price, l.area_sqwah))} / ตารางวา`}</p>
              {agent ? (
                <a class="seller-agent" href={`/agents/${agent.id}`}>
                  <Avatar agent={agent} size={48} />
                  <span>
                    <strong safe>{agent.display_name}</strong>
                    <span class="small muted" safe>{agent.company || 'นายหน้า'}</span>
                    <VerifiedMark />
                    <Stars value={agent.rating} count={agent.review_count} />
                  </span>
                </a>
              ) : (
                <p><strong safe>{l.owner_name}</strong> <span class="muted small">เจ้าของประกาศ (ยังไม่ได้ยืนยันเป็นนายหน้า)</span></p>
              )}
              {l.owner_phone ? <a class="btn btn-primary btn-block" href={`tel:${l.owner_phone.replace(/[^0-9+]/g, '')}`} hx-boost="false" safe>{`โทร ${l.owner_phone}`}</a> : ''}
              {l.owner_line ? <p class="small" safe>{`LINE: ${l.owner_line}`}</p> : ''}
              <div class="side-actions">
                {user ? <FavButton id={l.id} saved={saved} /> : <a class="btn btn-outline" href={`/login?next=/land/${l.id}`}>เข้าสู่ระบบเพื่อบันทึก</a>}
                {isOwner ? <a class="btn btn-outline" href={`/post/${l.id}/edit`}>แก้ไขประกาศ</a> : ''}
              </div>
            </Card>

            {l.status === 'active' && isPublic(l) && !isOwner ? (
              <Card title="ฝากข้อความถึงผู้ขาย">
                <form class="form form-stack" hx-post={`/land/${l.id}/inquiry`} hx-target="#inquiry-result" hx-swap="innerHTML">
                  <input name="name" placeholder="ชื่อของคุณ" value={user?.name ?? ''} required maxlength="80" />
                  <input name="phone" placeholder="เบอร์โทร" value={user?.phone ?? ''} required maxlength="30" inputmode="tel" />
                  <textarea name="message" rows="4" required maxlength="1000" placeholder="สนใจที่ดินแปลงนี้ ขอนัดดูพื้นที่ได้ไหม…"></textarea>
                  <Button type="submit">ส่งข้อความ</Button>
                </form>
                <div id="inquiry-result" class="result-area"></div>
              </Card>
            ) : (
              ''
            )}
          </aside>
        </div>

        {related.length ? (
          <section class="section">
            <div class="section-head"><h2 class="section-title" safe>{`ที่ดินอื่นใน${l.province}`}</h2></div>
            <div class="lgrid">{related.map((r) => <ListingCard listing={r} />)}</div>
          </section>
        ) : (
          ''
        )}
      </Layout>
    )
  },
})
