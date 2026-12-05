import type { Agent } from '../lib/agents'

/** รูปโปรไฟล์กลม · ไม่มีรูปแสดงตัวอักษรแรกของชื่อ */
export default function Avatar({ agent, size = 56 }: { agent: Pick<Agent, 'photo' | 'display_name'>; size?: number }) {
  const px = `width:${size}px;height:${size}px`
  return agent.photo ? (
    <img class="avatar" style={px} src={`/uploads/${agent.photo}`} alt={agent.display_name} loading="lazy" />
  ) : (
    <span class="avatar avatar-ph" style={px} aria-hidden="true" safe>
      {[...agent.display_name][0] ?? '?'}
    </span>
  )
}
