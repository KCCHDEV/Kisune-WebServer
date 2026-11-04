// GET /docs — metadata แบบคงที่
import type { Metadata } from '@core/route'

export const metadata: Metadata = { title: 'เอกสาร' }

export default function Docs() {
  return <h1>เอกสาร Kitsune</h1>
}
