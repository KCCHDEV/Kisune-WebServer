// /agents — ไดเรกทอรีนายหน้า (เฉพาะที่ทีมงานยืนยันแล้ว)
import { defineRoute, t } from '@core/route'
import { Layout, PageHeader, AgentCard, Pagination } from '@components'
import { currentUser } from '../../lib/auth'
import { AGENT_SORTS, agents, type AgentSort } from '../../lib/agents'
import { PROVINCES } from '../../lib/thai'
import { num, oneOf } from '../../lib/query'

const S = t.Optional(t.String({ maxLength: 100 }))

export const GET = defineRoute({
  query: t.Object({ q: S, province: S, sort: S, page: S }),
  handler: (ctx) => {
    const q = ctx.query.q?.trim() || undefined
    const province = oneOf(PROVINCES, ctx.query.province)
    const sort = oneOf(Object.keys(AGENT_SORTS) as AgentSort[], ctx.query.sort)
    const res = agents.search({ q, province, sort, page: num(ctx.query.page) })
    return (
      <Layout title="นายหน้าที่ดิน" path="/agents" user={currentUser(ctx)} description="นายหน้าที่ดินที่ผ่านการตรวจสอบตัวตนและใบอนุญาต พร้อมรีวิวจากผู้ใช้จริง">
        <PageHeader
          eyebrow="นายหน้า"
          title="นายหน้าที่ดินที่ตรวจสอบแล้ว"
          lead="ทีมงานตรวจสอบตัวตนและเลขใบอนุญาตก่อนแสดงตรา “ยืนยันแล้ว” คะแนนมาจากรีวิวของผู้ใช้ที่เข้าสู่ระบบเท่านั้น"
        >
          <div class="hero-cta">
            <a href="/my/agent" class="btn btn-primary">สมัครเป็นนายหน้า</a>
          </div>
        </PageHeader>

        <form class="sform sform-agents" action="/agents" method="get" role="search">
          <label class="sform-q">
            <span>ชื่อนายหน้า / บริษัท</span>
            <input type="search" name="q" value={q ?? ''} maxlength="100" placeholder="ค้นหาชื่อ" />
          </label>
          <label>
            <span>พื้นที่ให้บริการ</span>
            <select name="province">
              <option value="">ทุกจังหวัด</option>
              {PROVINCES.map((p) => (
                <option value={p} selected={p === province}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            <span>เรียงตาม</span>
            <select name="sort">
              {Object.entries(AGENT_SORTS).map(([k, s]) => (
                <option value={k} selected={k === (sort ?? 'top')}>{s.label}</option>
              ))}
            </select>
          </label>
          <div class="sform-actions">
            <button class="btn btn-primary" type="submit">ค้นหา</button>
          </div>
        </form>

        {res.items.length ? (
          <div class="agrid">{res.items.map((a) => <AgentCard agent={a} />)}</div>
        ) : (
          <div class="card center">
            <p>ยังไม่พบนายหน้าตามเงื่อนไขนี้</p>
            <a href="/agents" class="btn btn-outline">ล้างตัวกรอง</a>
          </div>
        )}
        <Pagination page={res.page} pages={res.pages} base="/agents" params={{ q, province, sort }} />
      </Layout>
    )
  },
})
