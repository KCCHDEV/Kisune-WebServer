// /admin/users — จัดการผู้ใช้: สิทธิ์ (member / editor / admin) และการระงับบัญชี (เฉพาะ admin)
import { defineRoute, t } from '@core/route'
import { AdminLayout, Pagination } from '@components'
import { ROLES, users, type User, type UserListItem } from '../../../../lib/db'
import { formatDate } from '../../../../lib/thai'
import { num } from '../../../../lib/query'

export const ROLE_LABEL = { member: 'สมาชิก', editor: 'บรรณาธิการ', admin: 'ผู้ดูแลระบบ' } as const

export function UserRow({ u, me }: { u: UserListItem; me: User }) {
  const self = u.id === me.id
  return (
    <tr id={`u-${u.id}`} class={u.banned ? 'row-banned' : ''}>
      <td>
        <strong safe>{u.name}</strong>
        <div class="small" safe>{u.email}</div>
        <div class="small muted" safe>{u.phone}</div>
      </td>
      <td class="num" safe>{String(u.listings)}</td>
      <td class="small muted" safe>{formatDate(u.created_at)}</td>
      <td>
        {self ? (
          <span class="status">{ROLE_LABEL[u.role]} (คุณ)</span>
        ) : (
          <select name="role" hx-post={`/admin/users/${u.id}`} hx-target={`#u-${u.id}`} hx-swap="outerHTML" hx-trigger="change">
            {ROLES.map((r) => (
              <option value={r} selected={r === u.role}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        )}
      </td>
      <td class="actions">
        {self ? (
          ''
        ) : (
          <button
            class={`btn btn-sm ${u.banned ? 'btn-outline' : 'btn-ghost'}`}
            hx-post={`/admin/users/${u.id}`}
            hx-vals={JSON.stringify({ banned: u.banned ? '0' : '1' })}
            hx-confirm={u.banned ? 'ยกเลิกการระงับบัญชีนี้?' : 'ระงับบัญชีนี้? ประกาศทั้งหมดของผู้ใช้จะถูกซ่อน และ login ไม่ได้'}
            hx-target={`#u-${u.id}`}
            hx-swap="outerHTML"
            type="button"
          >
            {u.banned ? 'ยกเลิกระงับ' : 'ระงับบัญชี'}
          </button>
        )}
        <a class="btn btn-sm btn-outline" href={`/admin/listings?q=${encodeURIComponent(u.email)}`}>ประกาศ</a>
      </td>
    </tr>
  )
}

export const GET = defineRoute({
  query: t.Object({ q: t.Optional(t.String({ maxLength: 100 })), page: t.Optional(t.String()) }),
  handler: ({ query, user }) => {
    const q = query.q?.trim() ?? ''
    const res = users.list(q, num(query.page) ?? 1)
    return (
      <AdminLayout title={`ผู้ใช้ (${res.total})`} path="/admin/users" user={user as User}>
        <form class="form admin-search" action="/admin/users" method="get">
          <input type="search" name="q" value={q} placeholder="ค้นหาชื่อ อีเมล หรือเบอร์โทร" />
          <button class="btn btn-outline" type="submit">ค้นหา</button>
        </form>
        <div class="table-wrap">
          <table class="table admin-table">
            <thead>
              <tr>
                <th>ผู้ใช้</th>
                <th>ประกาศ</th>
                <th>สมัครเมื่อ</th>
                <th>สิทธิ์</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {res.items.map((u) => (
                <UserRow u={u} me={user as User} />
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={res.page} pages={res.pages} base="/admin/users" params={{ q }} />
      </AdminLayout>
    )
  },
})
