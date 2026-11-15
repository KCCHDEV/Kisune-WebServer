// GET /horari-hosting — Yurachi Hosting เป็นหน้า standalone (public/horari-hosting.html) เหมือนเว็บเดิม
import { servePublic } from '@core/static'

export const GET = ({ request, set }: { request: Request; set: { status?: number | string } }) =>
  servePublic('horari-hosting.html', request, set)
