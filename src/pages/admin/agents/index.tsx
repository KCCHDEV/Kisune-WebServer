// /admin/agents — ตรวจสอบ/ยืนยันนายหน้า
import { defineRoute, t } from '@core/route'
import { AdminLayout, Avatar, Pagination, Stars } from '@components'
import { agents, AGENT_STATUS, AGENT_STATUS_LABEL, type Agent } from '../../../lib/agents'
import type { User } from '../../../lib/db'
import { formatDate } from '../../../lib/thai'
import { num, oneOf } from '../../../lib/query'

// ถามเหตุผลด้วย prompt() แล้วส่งใน body
const REASON = (action: string, q: string) => `js:{action: '${action}', reason: prompt('${q}') || ''}`

export function AdminAgentRow({ a }: { a: Agent }) {
  const act = (action: string, label: string, cls = 'btn-outline', vals = JSON.stringify({ action })) => (
    <button class={`btn btn-sm ${cls}`} hx-post={`/admin/agents/${a.id}`} hx-vals={vals} hx-target={`#ag-${a.id}`} hx-swap="outerHTML" type="button" safe>
      {label}
    </button>
  )
  return (
    <tr id={`ag-${a.id}`}>
      <td class="cell-thumb"><Avatar agent={a} size={56} /></td>
      <td>
        <a href={`/agents/${a.id}`} safe>{a.display_name}</a>
        {a.company ? <div class="small muted" safe>{a.company}</div> : ''}
        <div class="small" safe>{`ใบอนุญาต: ${a.license_no || '-'}`}</div>
        <div class="small muted" safe>{`${a.user_name} · ${a.email} · ${a.phone}`}</div>
        <div class="small muted" safe>{`${a.provinces.join(', ')} · ประสบการณ์ ${a.years_exp} ปี · สมัคร ${formatDate(a.created_at)}`}</div>
        {a.reject_reason ? <div class="small error" safe>{`เหตุผล: ${a.reject_reason}`}</div> : ''}
      </td>
      <td>
        <span class={`status ${a.status === 'verified' ? '' : a.status === 'pending' ? 'status-pending' : 'status-rejected'}`} safe>{AGENT_STATUS_LABEL[a.status]}</span>
        <div><Stars value={a.rating} count={a.review_count} /></div>
        {a.banned ? <div class="small error">บัญชีถูกระงับ</div> : ''}
      </td>
      <td class="actions">
        {a.status === 'verified' ? '' : act('verify', '✓ ยืนยัน', 'btn-primary')}
        {a.status === 'rejected' ? '' : act('reject', 'ไม่ผ่าน', 'btn-outline', REASON('reject', 'เหตุผลที่ไม่ผ่านการตรวจสอบ (นายหน้าจะเห็นข้อความนี้)'))}
        {a.status === 'suspended' ? act('verify', 'ยกเลิกระงับ') : act('suspend', 'ระงับ', 'btn-ghost', REASON('suspend', 'เหตุผลที่ระงับโปรไฟล์'))}
      </td>
    </tr>
  )
}

export const GET = defineRoute({
  query: t.Object({ status: t.Optional(t.String()), page: t.Optional(t.String()) }),
  handler: ({ query, user }) => {
    const status = oneOf(AGENT_STATUS, query.status)
    const res = agents.adminList(status, num(query.page) ?? 1)
    const counts = agents.counts()
    const tab = (s: string | undefined, label: string, n: number) => (
      <a href={s ? `/admin/agents?status=${s}` : '/admin/agents'} class={s === status ? 'active' : ''} safe>{`${label} (${n})`}</a>
    )
    return (
      <AdminLayout title="นายหน้า" path="/admin/agents" user={user as User}>
        <nav class="tabs">
          {tab(undefined, 'ทั้งหมด', counts.all)}
          {tab('pending', 'รอตรวจ', counts.pending)}
          {tab('verified', 'ยืนยันแล้ว', counts.verified)}
          {tab('rejected', 'ไม่ผ่าน', counts.rejected)}
          {tab('suspended', 'ถูกระงับ', counts.suspended)}
        </nav>
        <p class="muted small">ก่อนกด “ยืนยัน” ควรตรวจสอบเลขใบอนุญาตและตัวตนกับแหล่งข้อมูลทางการ — ตรา “ยืนยันแล้ว” คือสิ่งที่ผู้ซื้อใช้ตัดสินใจ</p>
        <div class="table-wrap">
          <table class="table admin-table">
            <thead><tr><th></th><th>นายหน้า</th><th>สถานะ</th><th>จัดการ</th></tr></thead>
            <tbody>{res.items.map((a) => <AdminAgentRow a={a} />)}</tbody>
          </table>
          {res.items.length ? '' : <p class="muted center">ไม่มีรายการ</p>}
        </div>
        <Pagination page={res.page} pages={res.pages} base="/admin/agents" params={{ status }} />
      </AdminLayout>
    )
  },
})
