// /
import type { RouteContext } from '@core/route'
import { Layout, SearchForm, ListingCard, PostCard } from '@components'
import { currentUser } from '../lib/auth'
import { listings } from '../lib/db'
import { posts, settings } from '../lib/cms'
import { FOCUS_PROVINCE, LAMPHUN_DISTRICTS, LAND_TYPES, POPULAR_PROVINCES } from '../lib/thai'

export default function Home(ctx: RouteContext) {
  const user = currentUser(ctx)
  const s = settings.all()
  const featured = listings.featured(4)
  const latest = listings.latest(8)
  const news = posts.latest(3)
  const counts = listings.provinceCounts()
  const districts = listings.districtCounts(FOCUS_PROVINCE)
  const stats = listings.stats()

  return (
    <Layout path="/" wide user={user}>
      <section class="land-hero">
        <div class="container">
          <p class="eyebrow" safe>{s.hero_eyebrow}</p>
          <h1 class="land-hero-title">
            <span safe>{s.hero_title}</span> <span class="gradient-text" safe>{s.hero_highlight}</span>
          </h1>
          <p class="lead" safe>{s.hero_subtitle}</p>
          <SearchForm compact />
          <ul class="stats-line">
            <li><strong safe>{stats.active.toLocaleString('en-US')}</strong> ประกาศที่กำลังขาย</li>
            <li><strong safe>{Math.round(stats.sqwah / 400).toLocaleString('en-US')}</strong> ไร่รวมทั้งหมด</li>
            <li><strong>ฟรี</strong> ลงประกาศไม่มีค่าธรรมเนียม</li>
          </ul>
        </div>
      </section>

      <div class="container">
        {featured.length ? (
          <section class="section">
            <div class="section-head">
              <h2 class="section-title">ประกาศแนะนำ</h2>
            </div>
            <div class="lgrid">{featured.map((l) => <ListingCard listing={l} />)}</div>
          </section>
        ) : (
          ''
        )}

        <section class="section">
          <div class="section-head">
            <h2 class="section-title">ประกาศล่าสุด</h2>
            <a href="/land">ดูทั้งหมด →</a>
          </div>
          {latest.length ? (
            <div class="lgrid">{latest.map((l) => <ListingCard listing={l} />)}</div>
          ) : (
            <div class="card center">
              <p class="muted">ยังไม่มีประกาศ — เป็นคนแรกที่ลงขายที่ดิน</p>
              <a href="/post" class="btn btn-primary">ลงประกาศขายฟรี</a>
            </div>
          )}
        </section>

        <section class="section">
          <div class="section-head">
            <h2 class="section-title">ที่ดินในลำพูน แยกตามอำเภอ</h2>
            <a href={`/land?province=${encodeURIComponent(FOCUS_PROVINCE)}`}>ดูทั้งจังหวัด →</a>
          </div>
          <div class="chip-grid">
            {LAMPHUN_DISTRICTS.map((d) => (
              <a class="chip-card" href={`/land?province=${encodeURIComponent(FOCUS_PROVINCE)}&district=${encodeURIComponent(d)}`}>
                <strong>{d}</strong>
                <span class="muted small">{districts[d] ?? 0} ประกาศ</span>
              </a>
            ))}
          </div>
        </section>

        <section class="section">
          <div class="section-head">
            <h2 class="section-title">จังหวัดใกล้เคียงและอื่นๆ</h2>
          </div>
          <div class="chip-grid">
            {POPULAR_PROVINCES.filter((p) => p !== FOCUS_PROVINCE).map((p) => (
              <a class="chip-card" href={`/land?province=${encodeURIComponent(p)}`}>
                <strong>{p}</strong>
                <span class="muted small">{counts[p] ?? 0} ประกาศ</span>
              </a>
            ))}
          </div>
        </section>

        <section class="section">
          <div class="section-head">
            <h2 class="section-title">ค้นหาตามประเภท</h2>
          </div>
          <div class="chip-grid">
            {LAND_TYPES.map((t) => (
              <a class="chip-card" href={`/land?landType=${encodeURIComponent(t)}`}>
                <strong>{t}</strong>
              </a>
            ))}
          </div>
        </section>

        {news.length ? (
          <section class="section">
            <div class="section-head">
              <h2 class="section-title">ข่าวสาร / บทความ</h2>
              <a href="/news">ดูทั้งหมด →</a>
            </div>
            <div class="pgrid">{news.map((p) => <PostCard post={p} />)}</div>
          </section>
        ) : (
          ''
        )}

        <section class="cta-band land-cta">
          <h2 safe>{s.cta_title}</h2>
          <p safe>{s.cta_text}</p>
          <a href="/post" class="btn btn-light btn-lg">ลงประกาศขายที่ดิน</a>
        </section>
      </div>
    </Layout>
  )
}
