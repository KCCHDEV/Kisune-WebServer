/** ปุ่มบันทึกรายการโปรด (htmx) · POST /land/:id/favorite ตอบปุ่มใหม่กลับมา */
export default function FavButton({ id, saved }: { id: number; saved: boolean }) {
  return (
    <button
      class={`btn btn-outline ${saved ? 'is-saved' : ''}`}
      hx-post={`/land/${id}/favorite`}
      hx-swap="outerHTML"
      type="button"
      aria-pressed={saved ? 'true' : 'false'}
    >
      {saved ? 'บันทึกแล้ว' : 'บันทึกไว้'}
    </button>
  )
}
