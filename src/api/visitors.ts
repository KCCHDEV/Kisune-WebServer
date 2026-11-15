// GET /api/visitors — นับผู้เข้าชม 1 ครั้งต่อ request (?peek=1 = อ่านเฉยๆ ไม่นับ)
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { projectFile } from '@core/files'

const FILE = process.env.VISITORS_FILE ?? join(projectFile('.data'), 'visitors.json')

interface State {
  total: number
  daily: Record<string, number>
}

const today = () => new Date().toISOString().slice(0, 10)

async function readState(): Promise<State> {
  try {
    return (await Bun.file(FILE).json()) as State
  } catch {
    return { total: 0, daily: {} }
  }
}

let queue: Promise<unknown> = Promise.resolve()

export const GET = ({ request }: { request: Request }) => {
  const peek = new URL(request.url).searchParams.has('peek')
  const run = queue.then(async () => {
    const state = await readState()
    const day = today()
    if (!peek) {
      state.total += 1
      state.daily[day] = (state.daily[day] ?? 0) + 1
      // กันไฟล์โตไม่รู้จบ
      const days = Object.keys(state.daily).sort()
      if (days.length > 400) delete state.daily[days[0]]
      await mkdir(dirname(FILE), { recursive: true })
      await Bun.write(FILE, JSON.stringify(state, null, 2))
    }
    return Response.json({ total: state.total, today: state.daily[day] ?? 0 }, { headers: { 'cache-control': 'no-store' } })
  })
  queue = run.catch(() => undefined)
  return run
}
