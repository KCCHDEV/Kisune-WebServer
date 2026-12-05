/**
 * ฐานข้อมูลระบบซื้อขายที่ดินด้วย bun:sqlite (มากับ Bun ไม่ต้องติดตั้งเพิ่ม)
 * อยากเปลี่ยนเป็น Postgres/Drizzle ภายหลัง แก้แค่ไฟล์นี้
 */
import { Database } from 'bun:sqlite'
import { cache } from '@core/cache'
import { SORTS, toSqwah, type SortKey } from './thai'
import { creditLine, seedEnabled, seedImage } from './seed-assets'

export const db = new Database(process.env.DB_FILE ?? 'data.sqlite', { create: true })
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA temp_store = MEMORY;
  PRAGMA cache_size = -65536;
  PRAGMA mmap_size = 268435456;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;
`)

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    phone         TEXT NOT NULL DEFAULT '',
    line_id       TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS listings (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    land_type   TEXT NOT NULL,
    deed_type   TEXT NOT NULL,
    price       INTEGER NOT NULL,
    area_sqwah  REAL NOT NULL,
    province    TEXT NOT NULL,
    district    TEXT NOT NULL DEFAULT '',
    subdistrict TEXT NOT NULL DEFAULT '',
    road_access TEXT NOT NULL DEFAULT '',
    frontage_m  REAL,
    utilities   TEXT NOT NULL DEFAULT '',
    map_url     TEXT NOT NULL DEFAULT '',
    images      TEXT NOT NULL DEFAULT '[]',
    status      TEXT NOT NULL DEFAULT 'active',
    views       INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_listings_status_province ON listings(status, province);
  CREATE INDEX IF NOT EXISTS idx_listings_owner ON listings(owner_id);

  CREATE TABLE IF NOT EXISTS favorites (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, listing_id)
  );

  CREATE TABLE IF NOT EXISTS inquiries (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    phone      TEXT NOT NULL,
    message    TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`)

/** เพิ่มคอลัมน์ให้ฐานข้อมูลเดิมที่สร้างไว้แล้ว (ไม่ต้องลบ data.sqlite) */
function addColumn(table: string, column: string, def: string) {
  const cols = db.query(`PRAGMA table_info(${table})`).all() as { name: string }[]
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`)
}
addColumn('users', 'role', "TEXT NOT NULL DEFAULT 'member'")
addColumn('users', 'banned', 'INTEGER NOT NULL DEFAULT 0')
addColumn('listings', 'moderation', "TEXT NOT NULL DEFAULT 'approved'")
addColumn('listings', 'reject_reason', "TEXT NOT NULL DEFAULT ''")
addColumn('listings', 'featured', 'INTEGER NOT NULL DEFAULT 0')
db.exec('CREATE INDEX IF NOT EXISTS idx_listings_moderation ON listings(moderation)')

/** นายหน้า (1 บัญชีผู้ใช้ = 1 โปรไฟล์) และรีวิวจากผู้ใช้ — ฟังก์ชันอยู่ใน agents.ts */
db.exec(`
  CREATE TABLE IF NOT EXISTS agents (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    display_name  TEXT NOT NULL,
    company       TEXT NOT NULL DEFAULT '',
    license_no    TEXT NOT NULL DEFAULT '',
    bio           TEXT NOT NULL DEFAULT '',
    provinces     TEXT NOT NULL DEFAULT '[]',
    years_exp     INTEGER NOT NULL DEFAULT 0,
    photo         TEXT NOT NULL DEFAULT '',
    status        TEXT NOT NULL DEFAULT 'pending',
    reject_reason TEXT NOT NULL DEFAULT '',
    verified_at   TEXT,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_agents_status ON agents(status);

  CREATE TABLE IF NOT EXISTS reviews (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id   INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment    TEXT NOT NULL DEFAULT '',
    hidden     INTEGER NOT NULL DEFAULT 0,
    reply      TEXT NOT NULL DEFAULT '',
    reply_at   TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (agent_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_reviews_agent ON reviews(agent_id, hidden);
`)

export const like = (s: string) => `%${s.replace(/[\\%_]/g, (m) => `\\${m}`)}%`

const invalidate = () => cache.delPattern('listings:*')

/* ---------- ผู้ใช้ ---------- */

export const ROLES = ['member', 'editor', 'admin'] as const
export type Role = (typeof ROLES)[number]
export type User = { id: number; name: string; email: string; phone: string; line_id: string; role: Role; banned: number; created_at: string }
type UserRow = User & { password_hash: string }
const PUBLIC_USER = 'id, name, email, phone, line_id, role, banned, created_at'

/** editor = ดูแลประกาศและเนื้อหา · admin = ทุกอย่าง รวมผู้ใช้และการตั้งค่า */
export const isStaff = (u: User | null | undefined) => !!u && (u.role === 'editor' || u.role === 'admin')
export const isAdmin = (u: User | null | undefined) => u?.role === 'admin'

export type UserListItem = User & { listings: number }

export const users = {
  find: (id: number) => db.query(`SELECT ${PUBLIC_USER} FROM users WHERE id = ?`).get(id) as User | null,
  byEmail: (email: string) => db.query('SELECT * FROM users WHERE email = ?').get(email.toLowerCase()) as UserRow | null,
  /** อีเมลซ้ำ → throw */
  create: (v: { name: string; email: string; phone: string; passwordHash: string }) =>
    db
      .query(`INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?) RETURNING ${PUBLIC_USER}`)
      .get(v.name, v.email.toLowerCase(), v.phone, v.passwordHash) as User,
  update: (id: number, v: { name: string; phone: string; line_id: string }) =>
    db.query(`UPDATE users SET name = ?, phone = ?, line_id = ? WHERE id = ? RETURNING ${PUBLIC_USER}`).get(v.name, v.phone, v.line_id, id) as User,

  /** สำหรับหลังบ้าน: ค้นหาชื่อ/อีเมล/เบอร์ + แบ่งหน้า */
  list(q = '', page = 1, perPage = 30) {
    const where = q ? `WHERE u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\'` : ''
    const args = q ? Array<string>(3).fill(like(q)) : []
    const total = (db.query(`SELECT COUNT(*) AS n FROM users u ${where}`).get(...args) as { n: number }).n
    const pages = Math.max(1, Math.ceil(total / perPage))
    page = Math.min(Math.max(1, page), pages)
    const items = db
      .query(
        `SELECT u.id, u.name, u.email, u.phone, u.line_id, u.role, u.banned, u.created_at,
                (SELECT COUNT(*) FROM listings l WHERE l.owner_id = u.id) AS listings
         FROM users u ${where} ORDER BY u.id DESC LIMIT ? OFFSET ?`,
      )
      .all(...args, perPage, (page - 1) * perPage) as UserListItem[]
    return { items, total, page, pages }
  },
  setRole: (id: number, role: Role) => db.query('UPDATE users SET role = ? WHERE id = ?').run(role, id).changes > 0,
  setBanned(id: number, banned: boolean) {
    const ok = db.query('UPDATE users SET banned = ? WHERE id = ?').run(banned ? 1 : 0, id).changes > 0
    invalidate() // ประกาศของคนที่ถูกระงับต้องหายจากหน้าเว็บทันที
    return ok
  },
  adminCount: () => (db.query(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND banned = 0`).get() as { n: number }).n,
  count: () => (db.query('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n,
}

/* ---------- ประกาศ ---------- */

export type Listing = {
  id: number
  owner_id: number
  title: string
  description: string
  land_type: string
  deed_type: string
  price: number
  area_sqwah: number
  province: string
  district: string
  subdistrict: string
  road_access: string
  frontage_m: number | null
  utilities: string
  map_url: string
  images: string
  status: 'active' | 'sold' | 'hidden'
  /** ผลตรวจของทีมงาน (แยกจากสถานะที่เจ้าของตั้งเอง) */
  moderation: Moderation
  reject_reason: string
  featured: number
  views: number
  created_at: string
}
export const MODERATIONS = ['pending', 'approved', 'rejected'] as const
export type Moderation = (typeof MODERATIONS)[number]

/** ประกาศ + ข้อมูลผู้ขาย (สำหรับแสดงผล) */
export type ListingView = Omit<Listing, 'images'> & { images: string[]; owner_name: string; owner_phone: string; owner_line: string; owner_banned: number; by_agent: number }

const parse = (r: Listing & { owner_name?: string; owner_phone?: string; owner_line?: string; owner_banned?: number; by_agent?: number }) =>
  ({ ...r, images: JSON.parse(r.images) as string[] }) as ListingView

const SELECT = `SELECT l.*, u.name AS owner_name, u.phone AS owner_phone, u.line_id AS owner_line, u.banned AS owner_banned,
                EXISTS(SELECT 1 FROM agents ag WHERE ag.user_id = l.owner_id AND ag.status = 'verified') AS by_agent
                FROM listings l JOIN users u ON u.id = l.owner_id`
/** ประกาศที่คนทั่วไปเห็นได้: ผ่านการตรวจ และเจ้าของไม่ถูกระงับ */
const VISIBLE = `l.moderation = 'approved' AND u.banned = 0`

/** คนทั่วไปเปิดดูหน้าประกาศนี้ได้ไหม (เจ้าของ/ทีมงานดูได้เสมอ) */
export const isPublic = (l: Pick<ListingView, 'moderation' | 'status' | 'owner_banned'>) => l.moderation === 'approved' && l.status !== 'hidden' && !l.owner_banned

export type ListingInput = {
  title: string
  description: string
  land_type: string
  deed_type: string
  price: number
  rai: number
  ngan: number
  wah: number
  province: string
  district: string
  subdistrict: string
  road_access: string
  frontage_m: number | null
  utilities: string
  map_url: string
  images: string[]
}

export type SearchParams = {
  q?: string
  province?: string
  /** อำเภอ (ชื่อตรงตามที่ผู้ขายกรอก) */
  district?: string
  landType?: string
  deed?: string
  minPrice?: number
  maxPrice?: number
  /** เนื้อที่เป็นไร่ */
  minRai?: number
  maxRai?: number
  sort?: SortKey
  page?: number
  perPage?: number
}

export type SearchResult = { items: ListingView[]; total: number; page: number; pages: number }


export const listings = {
  search(p: SearchParams): SearchResult {
    const where = [`l.status = 'active'`, VISIBLE]
    const args: (string | number)[] = []
    if (p.q) {
      where.push(`(l.title LIKE ? ESCAPE '\\' OR l.description LIKE ? ESCAPE '\\' OR l.province LIKE ? ESCAPE '\\' OR l.district LIKE ? ESCAPE '\\' OR l.subdistrict LIKE ? ESCAPE '\\')`)
      args.push(...Array<string>(5).fill(like(p.q)))
    }
    if (p.province) (where.push('l.province = ?'), args.push(p.province))
    if (p.district) (where.push('l.district = ?'), args.push(p.district))
    if (p.landType) (where.push('l.land_type = ?'), args.push(p.landType))
    if (p.deed) (where.push('l.deed_type = ?'), args.push(p.deed))
    if (p.minPrice) (where.push('l.price >= ?'), args.push(p.minPrice))
    if (p.maxPrice) (where.push('l.price <= ?'), args.push(p.maxPrice))
    if (p.minRai) (where.push('l.area_sqwah >= ?'), args.push(p.minRai * 400))
    if (p.maxRai) (where.push('l.area_sqwah <= ?'), args.push(p.maxRai * 400))

    const perPage = p.perPage ?? 12
    const clause = where.join(' AND ')
    const total = (db.query(`SELECT COUNT(*) AS n FROM listings l JOIN users u ON u.id = l.owner_id WHERE ${clause}`).get(...args) as { n: number }).n
    const pages = Math.max(1, Math.ceil(total / perPage))
    const page = Math.min(Math.max(1, p.page ?? 1), pages)
    const order = SORTS[p.sort && p.sort in SORTS ? p.sort : 'new'].sql // มาจาก whitelist เท่านั้น
    const rows = db.query(`${SELECT} WHERE ${clause} ORDER BY l.featured DESC, ${order} LIMIT ? OFFSET ?`).all(...args, perPage, (page - 1) * perPage) as Listing[]
    return { items: rows.map(parse), total, page, pages }
  },

  find: (id: number) => {
    const r = db.query(`${SELECT} WHERE l.id = ?`).get(id) as Listing | null
    return r ? parse(r) : null
  },

  latest: (limit = 8) =>
    cache.rememberSync(`listings:latest:${limit}`, 30, () =>
      (db.query(`${SELECT} WHERE l.status = 'active' AND ${VISIBLE} ORDER BY l.id DESC LIMIT ?`).all(limit) as Listing[]).map(parse),
    ),

  featured: (limit = 4) =>
    cache.rememberSync(`listings:featured:${limit}`, 30, () =>
      (db.query(`${SELECT} WHERE l.status = 'active' AND l.featured = 1 AND ${VISIBLE} ORDER BY l.id DESC LIMIT ?`).all(limit) as Listing[]).map(parse),
    ),

  byOwner: (ownerId: number) => (db.query(`${SELECT} WHERE l.owner_id = ? ORDER BY l.id DESC`).all(ownerId) as Listing[]).map(parse),

  /** ประกาศอื่นในจังหวัดเดียวกัน */
  related: (l: { id: number; province: string }, limit = 4) =>
    (db.query(`${SELECT} WHERE l.status = 'active' AND ${VISIBLE} AND l.province = ? AND l.id != ? ORDER BY l.id DESC LIMIT ?`).all(l.province, l.id, limit) as Listing[]).map(parse),

  /** จำนวนประกาศที่กำลังขายต่อจังหวัด */
  provinceCounts: () =>
    cache.rememberSync('listings:counts', 60, () => {
      const rows = db.query(`SELECT l.province, COUNT(*) AS n FROM listings l JOIN users u ON u.id = l.owner_id WHERE l.status = 'active' AND ${VISIBLE} GROUP BY l.province`).all() as { province: string; n: number }[]
      return Object.fromEntries(rows.map((r) => [r.province, r.n])) as Record<string, number>
    }),

  /** จำนวนประกาศที่กำลังขายต่ออำเภอ ในจังหวัดที่ระบุ */
  districtCounts: (province: string) =>
    cache.rememberSync(`listings:districts:${province}`, 60, () => {
      const rows = db.query(`SELECT l.district, COUNT(*) AS n FROM listings l JOIN users u ON u.id = l.owner_id WHERE l.status = 'active' AND ${VISIBLE} AND l.province = ? GROUP BY l.district`).all(province) as { district: string; n: number }[]
      return Object.fromEntries(rows.map((r) => [r.district, r.n])) as Record<string, number>
    }),

  stats: () =>
    cache.rememberSync('listings:stats', 60, () => db.query(`SELECT COUNT(*) AS active, COALESCE(SUM(l.area_sqwah), 0) AS sqwah FROM listings l JOIN users u ON u.id = l.owner_id WHERE l.status = 'active' AND ${VISIBLE}`).get() as { active: number; sqwah: number }),

  create(ownerId: number, v: ListingInput, moderation: Moderation = 'approved') {
    const row = db
      .query(
        `INSERT INTO listings (owner_id, title, description, land_type, deed_type, price, area_sqwah, province, district, subdistrict,
                               road_access, frontage_m, utilities, map_url, images, moderation)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .get(ownerId, v.title, v.description, v.land_type, v.deed_type, v.price, toSqwah(v.rai, v.ngan, v.wah), v.province, v.district, v.subdistrict, v.road_access, v.frontage_m, v.utilities, v.map_url, JSON.stringify(v.images), moderation) as { id: number }
    invalidate()
    return row.id
  },

  /** แก้ไขได้เฉพาะเจ้าของ · images = รายการรูปสุดท้ายหลังลบ/เพิ่ม · moderation = ส่งตรวจใหม่ (ถ้าเว็บเปิดการตรวจไว้) */
  update(id: number, ownerId: number, v: ListingInput, moderation?: Moderation) {
    const ok =
      db
        .query(
          `UPDATE listings SET title = ?, description = ?, land_type = ?, deed_type = ?, price = ?, area_sqwah = ?, province = ?, district = ?,
                               subdistrict = ?, road_access = ?, frontage_m = ?, utilities = ?, map_url = ?, images = ?,
                               moderation = COALESCE(?, moderation)
           WHERE id = ? AND owner_id = ?`,
        )
        .run(v.title, v.description, v.land_type, v.deed_type, v.price, toSqwah(v.rai, v.ngan, v.wah), v.province, v.district, v.subdistrict, v.road_access, v.frontage_m, v.utilities, v.map_url, JSON.stringify(v.images), moderation ?? null, id, ownerId).changes > 0
    invalidate()
    return ok
  },

  setStatus(id: number, ownerId: number, status: Listing['status']) {
    const ok = db.query('UPDATE listings SET status = ? WHERE id = ? AND owner_id = ?').run(status, id, ownerId).changes > 0
    invalidate()
    return ok
  },

  remove(id: number, ownerId: number) {
    const ok = db.query('DELETE FROM listings WHERE id = ? AND owner_id = ?').run(id, ownerId).changes > 0
    invalidate()
    return ok
  },

  view: (id: number) => void db.query('UPDATE listings SET views = views + 1 WHERE id = ?').run(id),

  /* ----- หลังบ้าน ----- */

  adminList(p: { moderation?: Moderation; q?: string; page?: number; perPage?: number }) {
    const where: string[] = []
    const args: (string | number)[] = []
    if (p.moderation) (where.push('l.moderation = ?'), args.push(p.moderation))
    if (p.q) {
      where.push(`(l.title LIKE ? ESCAPE '\\' OR l.province LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR CAST(l.id AS TEXT) = ?)`)
      args.push(like(p.q), like(p.q), like(p.q), like(p.q), p.q)
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const perPage = p.perPage ?? 25
    const total = (db.query(`SELECT COUNT(*) AS n FROM listings l JOIN users u ON u.id = l.owner_id ${clause}`).get(...args) as { n: number }).n
    const pages = Math.max(1, Math.ceil(total / perPage))
    const page = Math.min(Math.max(1, p.page ?? 1), pages)
    const items = (db.query(`${SELECT} ${clause} ORDER BY l.id DESC LIMIT ? OFFSET ?`).all(...args, perPage, (page - 1) * perPage) as Listing[]).map(parse)
    return { items, total, page, pages }
  },

  moderationCounts() {
    const rows = db.query('SELECT moderation, COUNT(*) AS n FROM listings GROUP BY moderation').all() as { moderation: Moderation; n: number }[]
    const out: Record<Moderation | 'all', number> = { pending: 0, approved: 0, rejected: 0, all: 0 }
    for (const r of rows) {
      out[r.moderation] = r.n
      out.all += r.n
    }
    return out
  },

  moderate(id: number, moderation: Moderation, reason = '') {
    const ok = db.query('UPDATE listings SET moderation = ?, reject_reason = ? WHERE id = ?').run(moderation, moderation === 'rejected' ? reason : '', id).changes > 0
    invalidate()
    return ok
  },

  setFeatured(id: number, featured: boolean) {
    const ok = db.query('UPDATE listings SET featured = ? WHERE id = ?').run(featured ? 1 : 0, id).changes > 0
    invalidate()
    return ok
  },

  /** ลบโดยทีมงาน (ไม่เช็กเจ้าของ) */
  adminRemove(id: number) {
    const ok = db.query('DELETE FROM listings WHERE id = ?').run(id).changes > 0
    invalidate()
    return ok
  },
}

/* ---------- รายการโปรด ---------- */

export const favorites = {
  has: (userId: number, listingId: number) => !!db.query('SELECT 1 FROM favorites WHERE user_id = ? AND listing_id = ?').get(userId, listingId),
  /** สลับสถานะ · คืนค่า true ถ้าตอนนี้เป็นรายการโปรด */
  toggle(userId: number, listingId: number) {
    if (favorites.has(userId, listingId)) {
      db.query('DELETE FROM favorites WHERE user_id = ? AND listing_id = ?').run(userId, listingId)
      return false
    }
    db.query('INSERT INTO favorites (user_id, listing_id) VALUES (?, ?)').run(userId, listingId)
    return true
  },
  list: (userId: number) =>
    (db.query(`${SELECT} JOIN favorites f ON f.listing_id = l.id WHERE f.user_id = ? AND l.status != 'hidden' ORDER BY f.rowid DESC`).all(userId) as Listing[]).map(parse),
  count: (listingId: number) => (db.query('SELECT COUNT(*) AS n FROM favorites WHERE listing_id = ?').get(listingId) as { n: number }).n,
}

/* ---------- ผู้สนใจติดต่อ ---------- */

export type Inquiry = { id: number; listing_id: number; name: string; phone: string; message: string; created_at: string; listing_title: string }

export const inquiries = {
  create: (listingId: number, v: { name: string; phone: string; message: string }) =>
    db.query('INSERT INTO inquiries (listing_id, name, phone, message) VALUES (?, ?, ?, ?)').run(listingId, v.name, v.phone, v.message),
  /** ข้อความที่ส่งมาหาประกาศของเจ้าของ */
  forOwner: (ownerId: number) =>
    db
      .query(`SELECT i.*, l.title AS listing_title FROM inquiries i JOIN listings l ON l.id = i.listing_id WHERE l.owner_id = ? ORDER BY i.id DESC LIMIT 100`)
      .all(ownerId) as Inquiry[],
  countFor: (listingId: number) => (db.query('SELECT COUNT(*) AS n FROM inquiries WHERE listing_id = ?').get(listingId) as { n: number }).n,
  /** ทั้งหมด (หลังบ้าน) */
  all(page = 1, perPage = 30) {
    const total = (db.query('SELECT COUNT(*) AS n FROM inquiries').get() as { n: number }).n
    const pages = Math.max(1, Math.ceil(total / perPage))
    page = Math.min(Math.max(1, page), pages)
    const items = db
      .query(`SELECT i.*, l.title AS listing_title FROM inquiries i JOIN listings l ON l.id = i.listing_id ORDER BY i.id DESC LIMIT ? OFFSET ?`)
      .all(perPage, (page - 1) * perPage) as Inquiry[]
    return { items, total, page, pages }
  },
  remove: (id: number) => db.query('DELETE FROM inquiries WHERE id = ?').run(id).changes > 0,
  countSince: (days: number) => (db.query(`SELECT COUNT(*) AS n FROM inquiries WHERE created_at >= datetime('now', ?)`).get(`-${days} days`) as { n: number }).n,
}

/* ---------- ข้อมูลทดลอง (เฉพาะ dev · บัญชี demo@example.com / demo12345) ---------- */

if (seedEnabled()) {
  const demo =
    users.byEmail('demo@example.com') ??
    users.create({ name: 'ผู้ขายทดสอบ (local)', email: 'demo@example.com', phone: '', passwordHash: Bun.password.hashSync('demo12345') })
  users.setRole(demo.id, 'admin') // บัญชีทดลองเข้าหลังบ้านได้ (/admin)

  // เวอร์ชันข้อมูลทดลอง: ถ้าเก่ากว่านี้ ล้างตัวอย่างรุ่นเก่า (ประกาศ/นายหน้า/รีวิวปลอม) แล้วใส่ชุดที่ใช้ภาพถ่ายจริง
  const SEED_VERSION = 2
  if ((db.query('PRAGMA user_version').get() as { user_version: number }).user_version < SEED_VERSION) {
    db.transaction(() => {
      db.query('DELETE FROM listings WHERE owner_id = ?').run(demo.id)
      db.query(`DELETE FROM users WHERE email LIKE 'reviewer%@example.com' OR email LIKE 'agent%@example.com'`).run()
      db.query('DELETE FROM agents WHERE user_id = ?').run(demo.id)
      db.query('UPDATE users SET name = ?, phone = ?, line_id = ? WHERE id = ?').run('ผู้ขายทดสอบ (local)', '', '', demo.id)
    })()
    const pics = (...names: string[]) => names.map((n) => seedImage(n)).filter((x): x is string => !!x)
    const base = { rai: 0, ngan: 0, wah: 0, district: '', subdistrict: '', road_access: '', frontage_m: null, utilities: '', map_url: '', province: 'ลำพูน' }
    const samples: ListingInput[] = [
      {
        ...base, title: 'ที่ดินเปล่า 6 ไร่ วิวภูเขา ทุ่งหัวช้าง ลำพูน', land_type: 'ที่ดินเปล่า', deed_type: 'น.ส.3 ก.', price: 2_400_000, rai: 6,
        district: 'ทุ่งหัวช้าง', road_access: 'ทางลูกรังเข้าถึงแปลง', utilities: 'ไฟฟ้าใกล้แปลง',
        description: 'ที่ดินโล่ง พื้นที่ลาดเอียงเล็กน้อย ล้อมด้วยเทือกเขา เหมาะทำเกษตรผสมผสานหรือบ้านพักตากอากาศ\n\n' + creditLine('thung-hua-chang-1.jpg', 'thung-hua-chang-2.jpg'),
        images: pics('thung-hua-chang-1.jpg', 'thung-hua-chang-2.jpg'),
      },
      {
        ...base, title: 'ที่ดินติดถนนไป อ.ลี้ 3 ไร่ เหมาะทำสวนหรือโฮมสเตย์', land_type: 'ที่ดินเกษตร / สวน / ไร่นา', deed_type: 'น.ส.3', price: 1_650_000, rai: 3,
        district: 'ลี้', road_access: 'ติดถนนหลวง', frontage_m: 60, utilities: 'ไฟฟ้า',
        description: 'ที่ดินติดถนนสายหลักไปอำเภอลี้ ทัศนียภาพเปิดโล่ง\n\n' + creditLine('road-to-li.jpg', 'wat-pha-nam-view.jpg'),
        images: pics('road-to-li.jpg', 'wat-pha-nam-view.jpg'),
      },
      {
        ...base, title: 'ที่ดินในตัวเมืองลำพูน 100 ตร.ว. ใกล้กำแพงเมืองเก่า', land_type: 'ที่ดินเปล่า', deed_type: 'โฉนดที่ดิน', price: 3_000_000, wah: 100,
        district: 'เมืองลำพูน', subdistrict: 'ในเมือง', road_access: 'ถนนลาดยาง', frontage_m: 20, utilities: 'ไฟฟ้า ประปา',
        description: 'ที่ดินในเขตเมือง เดินทางสะดวก ใกล้ตลาดและสถานที่ราชการ\n\n' + creditLine('lamphun-city-wall.jpg'),
        images: pics('lamphun-city-wall.jpg'),
      },
      {
        ...base, title: 'ที่ดินใกล้วัดพระธาตุหริภุญชัย 1 งาน 50 ตร.ว. เหมาะทำร้านค้า/ที่พัก', land_type: 'ที่ดินพาณิชย์', deed_type: 'โฉนดที่ดิน', price: 4_200_000, ngan: 1, wah: 50,
        district: 'เมืองลำพูน', subdistrict: 'ในเมือง', road_access: 'ติดถนนในเมือง', frontage_m: 14, utilities: 'ไฟฟ้า ประปา',
        description: 'ทำเลนักท่องเที่ยวและคนในพื้นที่ผ่านตลอดวัน\n\n' + creditLine('wat-phra-that-hariphunchai.jpg'),
        images: pics('wat-phra-that-hariphunchai.jpg'),
      },
    ]
    for (const l of samples) listings.create(demo.id, l)
    db.query(`UPDATE listings SET featured = 1 WHERE id IN (SELECT id FROM listings WHERE owner_id = ? ORDER BY id LIMIT 2)`).run(demo.id)
    db.exec(`PRAGMA user_version = ${SEED_VERSION}`)
  }
}
