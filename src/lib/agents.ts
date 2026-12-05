/**
 * ระบบนายหน้า: โปรไฟล์ · การยืนยันตัวตน/ใบอนุญาตโดยทีมงาน · รีวิวและคะแนน · ตราสัญลักษณ์ความน่าเชื่อถือ
 * (ตารางสร้างไว้ใน db.ts)
 */
import { db, like } from './db'

export const AGENT_STATUS = ['pending', 'verified', 'rejected', 'suspended'] as const
export type AgentStatus = (typeof AGENT_STATUS)[number]
export const AGENT_STATUS_LABEL: Record<AgentStatus, string> = {
  pending: 'รอตรวจสอบ',
  verified: 'ยืนยันแล้ว',
  rejected: 'ไม่ผ่านการตรวจสอบ',
  suspended: 'ถูกระงับ',
}

type AgentRow = {
  id: number
  user_id: number
  display_name: string
  company: string
  license_no: string
  bio: string
  provinces: string
  years_exp: number
  photo: string
  status: AgentStatus
  reject_reason: string
  verified_at: string | null
  created_at: string
  user_name: string
  phone: string
  line_id: string
  email: string
  banned: number
  rating: number | null
  review_count: number
  listing_count: number
  sold_count: number
  trust_score: number
}
export type Agent = Omit<AgentRow, 'provinces'> & { provinces: string[] }

// คะแนนเฉลี่ยแบบถ่วงน้ำหนัก (Bayesian): นายหน้ารีวิวน้อยไม่ควรได้อันดับสูงกว่าคนที่มีรีวิวดีจำนวนมาก
//   (ผลรวมคะแนน + 3 รีวิวสมมติที่ 3.5 ดาว) / (จำนวนรีวิว + 3)
const SELECT = `
  SELECT a.*, u.name AS user_name, u.phone, u.line_id, u.email, u.banned,
    (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.agent_id = a.id AND r.hidden = 0) AS rating,
    (SELECT COUNT(*) FROM reviews r WHERE r.agent_id = a.id AND r.hidden = 0) AS review_count,
    (SELECT COUNT(*) FROM listings l WHERE l.owner_id = a.user_id AND l.status = 'active' AND l.moderation = 'approved') AS listing_count,
    (SELECT COUNT(*) FROM listings l WHERE l.owner_id = a.user_id AND l.status = 'sold') AS sold_count,
    ((SELECT COALESCE(SUM(r.rating), 0) FROM reviews r WHERE r.agent_id = a.id AND r.hidden = 0) + 10.5)
      / ((SELECT COUNT(*) FROM reviews r WHERE r.agent_id = a.id AND r.hidden = 0) + 3.0) AS trust_score
  FROM agents a JOIN users u ON u.id = a.user_id`

const parse = (r: AgentRow): Agent => ({ ...r, provinces: JSON.parse(r.provinces) as string[] })

export const AGENT_SORTS = {
  top: { label: 'แนะนำ (คะแนน + จำนวนรีวิว)', sql: 'trust_score DESC, review_count DESC, a.id' },
  reviews: { label: 'รีวิวมากที่สุด', sql: 'review_count DESC, trust_score DESC, a.id' },
  listings: { label: 'ประกาศมากที่สุด', sql: 'listing_count DESC, trust_score DESC, a.id' },
  exp: { label: 'ประสบการณ์มากที่สุด', sql: 'a.years_exp DESC, trust_score DESC, a.id' },
} as const
export type AgentSort = keyof typeof AGENT_SORTS

export type AgentInput = { display_name: string; company: string; license_no: string; bio: string; provinces: string[]; years_exp: number }

export const agents = {
  find: (id: number) => {
    const r = db.query(`${SELECT} WHERE a.id = ?`).get(id) as AgentRow | null
    return r ? parse(r) : null
  },
  byUser: (userId: number) => {
    const r = db.query(`${SELECT} WHERE a.user_id = ?`).get(userId) as AgentRow | null
    return r ? parse(r) : null
  },
  /** แสดงให้สาธารณะเห็นได้ไหม */
  isPublic: (a: Pick<Agent, 'status' | 'banned'>) => a.status === 'verified' && !a.banned,

  /** ไดเรกทอรีสาธารณะ: เฉพาะนายหน้าที่ยืนยันแล้วและบัญชีไม่ถูกระงับ */
  search(p: { q?: string; province?: string; sort?: AgentSort; page?: number; perPage?: number }) {
    const where = [`a.status = 'verified'`, 'u.banned = 0']
    const args: (string | number)[] = []
    if (p.q) {
      where.push(`(a.display_name LIKE ? ESCAPE '\\' OR a.company LIKE ? ESCAPE '\\')`)
      args.push(like(p.q), like(p.q))
    }
    if (p.province) {
      where.push(`a.provinces LIKE ? ESCAPE '\\'`)
      args.push(like(JSON.stringify(p.province)))
    }
    const clause = where.join(' AND ')
    const perPage = p.perPage ?? 12
    const total = (db.query(`SELECT COUNT(*) AS n FROM agents a JOIN users u ON u.id = a.user_id WHERE ${clause}`).get(...args) as { n: number }).n
    const pages = Math.max(1, Math.ceil(total / perPage))
    const page = Math.min(Math.max(1, p.page ?? 1), pages)
    const order = AGENT_SORTS[p.sort && p.sort in AGENT_SORTS ? p.sort : 'top'].sql // มาจาก whitelist เท่านั้น
    const rows = db.query(`${SELECT} WHERE ${clause} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, perPage, (page - 1) * perPage) as AgentRow[]
    return { items: rows.map(parse), total, page, pages }
  },

  top: (limit = 4) => agents.search({ perPage: limit }).items,

  /** สมัคร/แก้โปรไฟล์ของตัวเอง · สมัครใหม่/เคยถูกปฏิเสธ/เปลี่ยนเลขใบอนุญาต → กลับไปรอตรวจใหม่ */
  save(userId: number, v: AgentInput, photo?: string): { agent: Agent; oldPhoto?: string } {
    const old = agents.byUser(userId)
    const provinces = JSON.stringify(v.provinces)
    if (!old) {
      db.query(
        `INSERT INTO agents (user_id, display_name, company, license_no, bio, provinces, years_exp, photo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(userId, v.display_name, v.company, v.license_no, v.bio, provinces, v.years_exp, photo ?? '')
      return { agent: agents.byUser(userId)! }
    }
    const recheck = old.status === 'rejected' || old.license_no !== v.license_no
    const status: AgentStatus = old.status === 'suspended' ? 'suspended' : recheck ? 'pending' : old.status
    db.query(
      `UPDATE agents SET display_name = ?, company = ?, license_no = ?, bio = ?, provinces = ?, years_exp = ?, photo = ?, status = ?,
              reject_reason = CASE WHEN ? = 'pending' THEN '' ELSE reject_reason END,
              verified_at = CASE WHEN ? = 'verified' THEN verified_at ELSE NULL END
       WHERE user_id = ?`,
    ).run(v.display_name, v.company, v.license_no, v.bio, provinces, v.years_exp, photo ?? old.photo, status, status, status, userId)
    return { agent: agents.byUser(userId)!, oldPhoto: photo && old.photo && photo !== old.photo ? old.photo : undefined }
  },

  /* ----- ทีมงาน ----- */

  adminList(status?: AgentStatus, page = 1, perPage = 25) {
    const clause = status ? 'WHERE a.status = ?' : ''
    const args = status ? [status] : []
    const total = (db.query(`SELECT COUNT(*) AS n FROM agents a ${clause}`).get(...args) as { n: number }).n
    const pages = Math.max(1, Math.ceil(total / perPage))
    page = Math.min(Math.max(1, page), pages)
    const rows = db.query(`${SELECT} ${clause} ORDER BY (a.status = 'pending') DESC, a.id DESC LIMIT ? OFFSET ?`).all(...args, perPage, (page - 1) * perPage) as AgentRow[]
    return { items: rows.map(parse), total, page, pages }
  },
  counts() {
    const rows = db.query('SELECT status, COUNT(*) AS n FROM agents GROUP BY status').all() as { status: AgentStatus; n: number }[]
    const out: Record<AgentStatus | 'all', number> = { pending: 0, verified: 0, rejected: 0, suspended: 0, all: 0 }
    for (const r of rows) {
      out[r.status] = r.n
      out.all += r.n
    }
    return out
  },
  setStatus(id: number, status: AgentStatus, reason = '') {
    return (
      db
        .query(
          `UPDATE agents SET status = ?, reject_reason = ?, verified_at = CASE WHEN ? = 'verified' THEN datetime('now') ELSE NULL END WHERE id = ?`,
        )
        .run(status, status === 'rejected' || status === 'suspended' ? reason : '', status, id).changes > 0
    )
  },
}

/* ---------- ตราสัญลักษณ์ความน่าเชื่อถือ (คำนวณจากข้อมูลจริง ไม่ใช่ค่าที่นายหน้ากรอกเอง ยกเว้นปีประสบการณ์) ---------- */

export type TrustBadge = { icon: string; label: string; hint: string }

export function trustBadges(a: Agent): TrustBadge[] {
  const out: TrustBadge[] = []
  if (a.status === 'verified') out.push({ icon: '✓', label: 'ยืนยันตัวตนแล้ว', hint: 'ทีมงานตรวจสอบข้อมูลและเลขใบอนุญาตแล้ว' })
  if (a.license_no && a.status === 'verified') out.push({ icon: '§', label: 'มีเลขใบอนุญาต', hint: `เลขที่ ${a.license_no}` })
  if (a.review_count >= 5 && (a.rating ?? 0) >= 4.5) out.push({ icon: '★', label: 'คะแนนสูง', hint: 'เฉลี่ย 4.5 ขึ้นไป จากรีวิวอย่างน้อย 5 ราย' })
  if (a.review_count >= 10) out.push({ icon: '“', label: 'รีวิวมาก', hint: `${a.review_count} รีวิวจากผู้ใช้จริง` })
  if (a.sold_count >= 3) out.push({ icon: '⌂', label: 'ปิดการขายแล้ว', hint: `ทำเครื่องหมายขายแล้ว ${a.sold_count} ประกาศ` })
  if (a.years_exp >= 5) out.push({ icon: '5+', label: 'ประสบการณ์ 5 ปีขึ้นไป', hint: `${a.years_exp} ปี (นายหน้าแจ้งเอง)` })
  return out
}

/* ---------- รีวิว ---------- */

export type Review = {
  id: number
  agent_id: number
  user_id: number
  rating: number
  comment: string
  hidden: number
  reply: string
  reply_at: string | null
  created_at: string
  reviewer: string
}
export type AdminReview = Review & { agent_name: string }

export const reviews = {
  forAgent: (agentId: number) =>
    db
      .query(`SELECT r.*, u.name AS reviewer FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.agent_id = ? AND r.hidden = 0 ORDER BY r.id DESC LIMIT 100`)
      .all(agentId) as Review[],
  mine: (agentId: number, userId: number) => db.query('SELECT * FROM reviews WHERE agent_id = ? AND user_id = ?').get(agentId, userId) as Review | null,
  find: (id: number) => db.query('SELECT * FROM reviews WHERE id = ?').get(id) as Review | null,

  /** 1 คน = 1 รีวิวต่อนายหน้า (ส่งซ้ำ = แก้รีวิวเดิม) */
  upsert(agentId: number, userId: number, rating: number, comment: string) {
    db.query(
      `INSERT INTO reviews (agent_id, user_id, rating, comment) VALUES (?, ?, ?, ?)
       ON CONFLICT(agent_id, user_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment`,
    ).run(agentId, userId, rating, comment)
  },

  /** จำนวนรีวิวต่อดาว [5★, 4★, 3★, 2★, 1★] */
  distribution(agentId: number) {
    const rows = db.query('SELECT rating, COUNT(*) AS n FROM reviews WHERE agent_id = ? AND hidden = 0 GROUP BY rating').all(agentId) as { rating: number; n: number }[]
    const by = new Map(rows.map((r) => [r.rating, r.n]))
    return [5, 4, 3, 2, 1].map((star) => ({ star, n: by.get(star) ?? 0 }))
  },

  /** นายหน้าตอบรีวิวของตัวเอง */
  reply: (id: number, agentId: number, text: string) =>
    db.query(`UPDATE reviews SET reply = ?, reply_at = CASE WHEN ? = '' THEN NULL ELSE datetime('now') END WHERE id = ? AND agent_id = ?`).run(text, text, id, agentId).changes > 0,

  /** รีวิวที่นายหน้าได้รับ (รวมที่ถูกซ่อน ไม่แสดง) */
  received: (agentId: number) =>
    db
      .query(`SELECT r.*, u.name AS reviewer FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.agent_id = ? AND r.hidden = 0 ORDER BY r.id DESC LIMIT 100`)
      .all(agentId) as Review[],

  /* ----- ทีมงาน ----- */
  adminList(filter: 'all' | 'visible' | 'hidden' = 'all', page = 1, perPage = 30) {
    const clause = filter === 'visible' ? 'WHERE r.hidden = 0' : filter === 'hidden' ? 'WHERE r.hidden = 1' : ''
    const total = (db.query(`SELECT COUNT(*) AS n FROM reviews r ${clause}`).get() as { n: number }).n
    const pages = Math.max(1, Math.ceil(total / perPage))
    page = Math.min(Math.max(1, page), pages)
    const items = db
      .query(
        `SELECT r.*, u.name AS reviewer, a.display_name AS agent_name FROM reviews r
         JOIN users u ON u.id = r.user_id JOIN agents a ON a.id = r.agent_id ${clause} ORDER BY r.id DESC LIMIT ? OFFSET ?`,
      )
      .all(perPage, (page - 1) * perPage) as AdminReview[]
    return { items, total, page, pages }
  },
  setHidden: (id: number, hidden: boolean) => db.query('UPDATE reviews SET hidden = ? WHERE id = ?').run(hidden ? 1 : 0, id).changes > 0,
  remove: (id: number) => db.query('DELETE FROM reviews WHERE id = ?').run(id).changes > 0,
  count: () => (db.query('SELECT COUNT(*) AS n FROM reviews').get() as { n: number }).n,
}

/** ชื่อผู้รีวิวแบบย่อ (ไม่โชว์ชื่อเต็ม): "สมชาย ใ." */
export function shortName(name: string) {
  const [first = '', last = ''] = name.trim().split(/\s+/)
  return last ? `${first} ${[...last][0]}.` : first
}
