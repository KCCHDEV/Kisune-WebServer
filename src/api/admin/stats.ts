// GET /api/admin/stats   (ถูกป้องกันด้วย ./_guard.ts)
import { db } from '../../lib/db'

const count = (table: string) => (db.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

export const GET = () => ({
  users: count('users'),
  listings: count('listings'),
  inquiries: count('inquiries'),
  uptime: Math.round(process.uptime()),
  memoryMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
})
