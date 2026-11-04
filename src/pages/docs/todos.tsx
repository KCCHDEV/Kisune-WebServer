// GET /docs/todos — server actions (POST /docs/todos/_/add|remove) + cache แบบ tag/swr
// หน้าถูก cache 30 วินาที (+ swr 60) แต่ action เรียก revalidateTag('todos') ให้เห็นผลทันที
import { defineRoute, redirect, revalidateTag, t, actionUrl, type Metadata } from '@core/route'

export const cache = 30
export const swr = 60
export const cacheTags = ['todos']
export const metadata: Metadata = { title: 'Server actions' }

const todos: { id: number; text: string }[] = [{ id: 1, text: 'ลองเพิ่มรายการ' }]
let nextId = 2

export default function Todos() {
  return (
    <section class="stack">
      <h1>Server actions</h1>
      <ul>
        {todos.map((todo) => (
          <li>
            <span safe>{todo.text}</span>{' '}
            <button hx-post={actionUrl('/docs/todos', 'remove') + `?id=${todo.id}`} hx-target="body">ลบ</button>
          </li>
        ))}
      </ul>
      <form class="form" method="post" action={actionUrl('/docs/todos', 'add')}>
        <input name="text" placeholder="รายการใหม่" required maxlength="80" />
        <button type="submit">เพิ่ม</button>
      </form>
    </section>
  )
}

export const actions = {
  add: defineRoute({
    body: t.Object({ text: t.String({ minLength: 1, maxLength: 80 }) }),
    handler: ({ body }) => {
      todos.push({ id: nextId++, text: body.text })
      revalidateTag('todos')
      return redirect('/docs/todos')
    },
  }),
  remove: defineRoute({
    query: t.Object({ id: t.Numeric() }),
    handler: ({ query }) => {
      const i = todos.findIndex((x) => x.id === query.id)
      if (i >= 0) todos.splice(i, 1)
      revalidateTag('todos')
      return redirect('/docs/todos')
    },
  }),
}
