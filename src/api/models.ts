// GET /api/models — รายชื่อโมเดลจาก Omnirouter
import { upstream } from '../lib/omnirouter'

export const GET = async () => {
  const r = await upstream('/models')
  return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json' } })
}
