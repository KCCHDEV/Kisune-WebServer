// /my/favorites — รายการโปรด
import { Layout, PageHeader, Card, ListingCard } from '@components'
import { favorites, type User } from '../../../lib/db'

export default function Favorites({ user }: { user: User }) {
  const list = favorites.list(user.id)
  return (
    <Layout title="รายการโปรด" path="/my" user={user}>
      <PageHeader back={{ href: '/my', label: 'ประกาศของฉัน' }} title="♥ รายการโปรด" lead={`${list.length} รายการ`} />
      {list.length ? (
        <div class="lgrid">{list.map((l) => <ListingCard listing={l} saved />)}</div>
      ) : (
        <Card><p class="muted">ยังไม่มีรายการโปรด — กดปุ่ม ♡ ในหน้าประกาศเพื่อบันทึก · <a href="/land">ค้นหาที่ดิน</a></p></Card>
      )}
    </Layout>
  )
}
