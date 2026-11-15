// GET /api/population — ประชากรโลกล่าสุดจาก World Bank (SP.POP.TOTL) · ข้อมูลรายปี ช้ากว่าจริงราว 1 ปี
const UPSTREAM = 'https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?format=json&mrnev=1&per_page=1'
const FALLBACK = { value: 8_100_000_000, year: null as string | null, live: false }
const TTL = 6 * 60 * 60 * 1000

type WorldBankBody = [unknown, Array<{ value: number | null; date: string } | null>]

let cached: { at: number; body: { value: number; year: string | null; live: boolean } } | undefined

export const GET = async () => {
  if (cached && Date.now() - cached.at < TTL) return Response.json(cached.body)
  try {
    const response = await fetch(UPSTREAM, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw new Error(`upstream ${response.status}`)
    const body = (await response.json()) as WorldBankBody
    const row = Array.isArray(body?.[1]) ? body[1][0] : null
    if (!row || typeof row.value !== 'number') throw new Error('no numeric value in payload')
    cached = { at: Date.now(), body: { value: row.value, year: row.date, live: true } }
    return Response.json(cached.body)
  } catch {
    return Response.json(FALLBACK)
  }
}
