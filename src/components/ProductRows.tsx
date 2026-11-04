import type { Product } from '../lib/db'

/** 1234567 → '1,234,567' */
const baht = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** แถวสินค้าในตาราง — ใช้ร่วมกันใน search / infinite scroll */
export default function ProductRows({ items }: { items: Product[] }) {
  return (
    <>
      {items.map((p) => (
        <tr>
          <td class="num muted">{p.id}</td>
          <td safe>{p.name}</td>
          <td safe>{p.category}</td>
          <td class="num" safe>{`฿${baht(p.price)}`}</td>
        </tr>
      ))}
    </>
  )
}
