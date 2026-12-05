// /agents/:id — โปรไฟล์นายหน้า: ความน่าเชื่อถือ ประกาศ และรีวิว
import { defineRoute, t } from '@core/route'
import { Layout, Card, Button, Stars, Avatar, VerifiedMark, ListingCard } from '@components'
import { currentUser } from '../../lib/auth'
import { agents, AGENT_STATUS_LABEL, reviews, shortName, trustBadges } from '../../lib/agents'
import { isStaff, listings } from '../../lib/db'
import { formatDate } from '../../lib/thai'
import NotFound from '../_404'

export const GET = defineRoute({
  params: t.Object({ id: t.Numeric() }),
  handler: (ctx) => {
    const user = currentUser(ctx)
    const a = agents.find(ctx.params.id)
    const isMe = !!user && !!a && a.user_id === user.id
    if (!a || (!agents.isPublic(a) && !isMe && !isStaff(user))) {
      ctx.set.status = 404
      return <NotFound />
    }

    const list = reviews.forAgent(a.id)
    const dist = reviews.distribution(a.id)
    const mine = user ? reviews.mine(a.id, user.id) : null
    const mineListings = listings.byOwner(a.user_id).filter((l) => l.status === 'active' && l.moderation === 'approved')
    const badges = trustBadges(a)
    const maxN = Math.max(1, ...dist.map((d) => d.n))

    return (
      <Layout title={`${a.display_name} · นายหน้า`} path="/agents" user={user} description={`${a.display_name} นายหน้าที่ดิน ${a.provinces.join(' ')} คะแนน ${a.rating ?? '-'} จาก ${a.review_count} รีวิว`}>
        <p><a href="/agents">← นายหน้าทั้งหมด</a></p>
        {a.status !== 'verified' ? <div class="alert alert-warn" safe>{`โปรไฟล์นี้ยังไม่แสดงต่อสาธารณะ — สถานะ: ${AGENT_STATUS_LABEL[a.status]}${a.reject_reason ? ` (${a.reject_reason})` : ''}`}</div> : ''}

        <section class="aprofile">
          <Avatar agent={a} size={96} />
          <div class="aprofile-main">
            <h1 safe>{a.display_name}</h1>
            {a.company ? <p class="muted" safe>{a.company}</p> : ''}
            <p class="aprofile-meta">
              {a.status === 'verified' ? <VerifiedMark /> : ''}
              <Stars value={a.rating} count={a.review_count} size="lg" />
            </p>
            {badges.length ? (
              <ul class="tbadges">
                {badges.map((b) => (
                  <li title={b.hint}>
                    <span class="tbadge-icon" aria-hidden="true" safe>{b.icon}</span> <span safe>{b.label}</span>
                  </li>
                ))}
              </ul>
            ) : (
              ''
            )}
          </div>
          <div class="aprofile-contact">
            {a.phone ? <a class="btn btn-primary btn-block" href={`tel:${a.phone.replace(/[^0-9+]/g, '')}`} hx-boost="false" safe>{`โทร ${a.phone}`}</a> : ''}
            {a.line_id ? <p class="small muted" safe>{`LINE: ${a.line_id}`}</p> : ''}
            {isMe ? <a class="btn btn-outline btn-block" href="/my/agent">แก้ไขโปรไฟล์</a> : ''}
          </div>
        </section>

        <div class="detail">
          <div class="detail-main">
            <Card title="ข้อมูลนายหน้า">
              <dl class="dl">
                <dt>เลขใบอนุญาต</dt>
                <dd safe>{a.license_no || '-'}</dd>
                <dt>ประสบการณ์</dt>
                <dd safe>{`${a.years_exp} ปี (นายหน้าแจ้งเอง)`}</dd>
                <dt>พื้นที่ให้บริการ</dt>
                <dd safe>{a.provinces.join(', ') || '-'}</dd>
                <dt>ประกาศที่เปิดขาย</dt>
                <dd safe>{String(a.listing_count)}</dd>
                <dt>ปิดการขายแล้ว</dt>
                <dd safe>{String(a.sold_count)}</dd>
                <dt>ยืนยันตัวตนเมื่อ</dt>
                <dd>{a.verified_at ? formatDate(a.verified_at) : '-'}</dd>
                <dt>เป็นสมาชิกตั้งแต่</dt>
                <dd safe>{formatDate(a.created_at)}</dd>
              </dl>
            </Card>
            {a.bio ? (
              <Card title="เกี่ยวกับนายหน้า">
                <p class="prewrap" safe>{a.bio}</p>
              </Card>
            ) : (
              ''
            )}

            <h2 class="section-title msec" id="reviews" safe>{`รีวิวจากผู้ใช้ (${a.review_count})`}</h2>
            {list.length ? (
              <ul class="reviews">
                {list.map((r) => (
                  <li class="review">
                    <div class="review-head">
                      <strong safe>{shortName(r.reviewer)}</strong>
                      <Stars value={r.rating} />
                      <span class="muted small" safe>{formatDate(r.created_at)}</span>
                    </div>
                    {r.comment ? <p class="prewrap" safe>{r.comment}</p> : ''}
                    {r.reply ? (
                      <div class="review-reply">
                        <strong class="small">นายหน้าตอบกลับ</strong>
                        <p class="prewrap small" safe>{r.reply}</p>
                      </div>
                    ) : (
                      ''
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Card><p class="muted">ยังไม่มีรีวิว</p></Card>
            )}
          </div>

          <aside class="detail-side">
            <Card title="สรุปคะแนน">
              <p class="rating-big"><strong safe>{a.rating === null ? '-' : a.rating.toFixed(1)}</strong> <span class="muted">/ 5</span></p>
              <ul class="dist">
                {dist.map((d) => (
                  <li>
                    <span class="small" safe>{`${d.star} ดาว`}</span>
                    <span class="dist-bar"><span style={`width:${Math.round((d.n / maxN) * 100)}%`}></span></span>
                    <span class="small muted" safe>{String(d.n)}</span>
                  </li>
                ))}
              </ul>
            </Card>

            {a.status === 'verified' && !isMe ? (
              <Card title={mine ? 'แก้ไขรีวิวของคุณ' : 'เขียนรีวิว'}>
                {user ? (
                  <form class="form form-stack" hx-post={`/agents/${a.id}/review`} hx-target="#review-result">
                    <span class="small rate-label">ให้คะแนน *</span>
                    <fieldset class="rate" aria-label="ให้คะแนน">
                      {[5, 4, 3, 2, 1].map((n) => (
                        <>
                          <input type="radio" id={`rate${n}`} name="rating" value={String(n)} checked={mine?.rating === n} required />
                          <label for={`rate${n}`} title={`${n} ดาว`}>★</label>
                        </>
                      ))}
                    </fieldset>
                    <textarea name="comment" rows="4" required minlength="10" maxlength="1000" safe placeholder="เล่าประสบการณ์: ติดต่อง่ายไหม ข้อมูลตรงความจริงไหม ช่วยเรื่องเอกสารหรือไม่…">{mine?.comment ?? ''}</textarea>
                    <Button type="submit">{mine ? 'บันทึกรีวิว' : 'ส่งรีวิว'}</Button>
                  </form>
                ) : (
                  <p><a href={`/login?next=/agents/${a.id}`}>เข้าสู่ระบบ</a> เพื่อเขียนรีวิว (ป้องกันรีวิวปลอม)</p>
                )}
                <div id="review-result" class="result-area"></div>
                <p class="muted small">รีวิวที่ไม่สุภาพหรือไม่เป็นความจริงอาจถูกทีมงานซ่อน</p>
              </Card>
            ) : (
              ''
            )}
          </aside>
        </div>

        {mineListings.length ? (
          <section class="section">
            <div class="section-head"><h2 class="section-title" safe>{`ประกาศของ ${a.display_name}`}</h2></div>
            <div class="lgrid">{mineListings.map((l) => <ListingCard listing={l} />)}</div>
          </section>
        ) : (
          ''
        )}
      </Layout>
    )
  },
})
