/**
 * ระบบจัดการเนื้อหา (CMS): ตั้งค่าเว็บ · หน้าเพจ · ข่าวสาร/บทความ · คลังสื่อ · บันทึกการทำงานของทีมงาน
 * ใช้ฐานข้อมูลเดียวกับ db.ts
 */
import { cache } from '@core/cache'
import { db } from './db'
import { credits, seedEnabled, seedImage } from './seed-assets'

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    slug        TEXT NOT NULL UNIQUE,
    title       TEXT NOT NULL,
    body        TEXT NOT NULL DEFAULT '',
    published   INTEGER NOT NULL DEFAULT 1,
    in_footer   INTEGER NOT NULL DEFAULT 1,
    sort        INTEGER NOT NULL DEFAULT 0,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS posts (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    slug         TEXT NOT NULL UNIQUE,
    title        TEXT NOT NULL,
    excerpt      TEXT NOT NULL DEFAULT '',
    body         TEXT NOT NULL DEFAULT '',
    cover        TEXT NOT NULL DEFAULT '',
    category     TEXT NOT NULL DEFAULT 'ข่าวสาร',
    published    INTEGER NOT NULL DEFAULT 0,
    author_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
    views        INTEGER NOT NULL DEFAULT 0,
    published_at TEXT,
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_posts_published ON posts(published, published_at);

  CREATE TABLE IF NOT EXISTS media (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    file        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL DEFAULT '',
    size        INTEGER NOT NULL DEFAULT 0,
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action     TEXT NOT NULL,
    target     TEXT NOT NULL DEFAULT '',
    detail     TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`)

/* ---------- ตั้งค่าเว็บ ---------- */

type SettingDef = { label: string; group: string; type: 'text' | 'textarea' | 'bool' | 'number' | 'url' | 'color'; default: string; help?: string }

/** ทุกค่าที่แก้ได้จากหน้า /admin/settings (เพิ่มค่าใหม่ที่นี่ที่เดียว) */
export const SETTINGS = {
  site_name: { label: 'ชื่อเว็บไซต์', group: 'ทั่วไป', type: 'text', default: 'ที่ดินดี' },
  tagline: { label: 'คำโปรย (ใน title)', group: 'ทั่วไป', type: 'text', default: 'ซื้อขายที่ดินลำพูน' },
  seo_description: { label: 'คำอธิบายเว็บ (SEO)', group: 'ทั่วไป', type: 'textarea', default: 'ตลาดซื้อขายที่ดินลำพูน ที่ดินเมืองลำพูน ป่าซาง บ้านธิ แม่ทา ลี้ และทั่วจังหวัด ที่ดินเปล่า ที่ดินเกษตร ที่ดินจัดสรร ลงประกาศขายฟรี ติดต่อเจ้าของโดยตรง' },
  accent_color: { label: 'สีแบรนด์ (ปุ่ม ลิงก์ จุดเน้น)', group: 'ธีม', type: 'color', default: '#047857', help: 'แยกจากสีพื้นหลัง — พื้นหลังเป็นขาว/ดำ สลับธีมได้ที่ปุ่มบนเมนู' },
  announcement: { label: 'ประกาศแถบบนสุด', group: 'ทั่วไป', type: 'text', default: '', help: 'เว้นว่าง = ไม่แสดง' },
  hero_eyebrow: { label: 'ข้อความเล็กเหนือหัวข้อ', group: 'หน้าแรก', type: 'text', default: 'ตลาดที่ดินจังหวัดลำพูน' },
  hero_title: { label: 'หัวข้อใหญ่', group: 'หน้าแรก', type: 'text', default: 'หาที่ดินในลำพูน' },
  hero_highlight: { label: 'หัวข้อใหญ่ (ส่วนไล่สี)', group: 'หน้าแรก', type: 'text', default: 'ติดต่อเจ้าของโดยตรง' },
  hero_subtitle: { label: 'คำอธิบายใต้หัวข้อ', group: 'หน้าแรก', type: 'textarea', default: 'ที่ดินเปล่า สวนลำไย ที่นา ที่ดินจัดสรร ในเมืองลำพูนและทุกอำเภอ พร้อมข้อมูลโฉนด ขนาด และราคาต่อตารางวา' },
  cta_title: { label: 'หัวข้อกล่องเชิญลงประกาศ', group: 'หน้าแรก', type: 'text', default: 'มีที่ดินจะขาย?' },
  cta_text: { label: 'ข้อความกล่องเชิญลงประกาศ', group: 'หน้าแรก', type: 'textarea', default: 'ลงประกาศฟรีใน 3 นาที ใส่รูปได้หลายรูป ผู้สนใจโทรหาหรือฝากข้อความได้ทันที' },
  contact_phone: { label: 'เบอร์โทรติดต่อเว็บ', group: 'ติดต่อ', type: 'text', default: '' },
  contact_email: { label: 'อีเมลติดต่อ', group: 'ติดต่อ', type: 'text', default: '' },
  contact_line: { label: 'LINE OA', group: 'ติดต่อ', type: 'text', default: '' },
  facebook_url: { label: 'ลิงก์ Facebook', group: 'ติดต่อ', type: 'url', default: '' },
  address: { label: 'ที่อยู่บริษัท', group: 'ติดต่อ', type: 'textarea', default: '' },
  require_approval: { label: 'ต้องรอทีมงานอนุมัติก่อนประกาศแสดง', group: 'ประกาศ', type: 'bool', default: '0', help: 'เปิดแล้ว ประกาศใหม่และประกาศที่ถูกแก้ไขจะรอตรวจ' },
  max_images: { label: 'จำนวนรูปสูงสุดต่อประกาศ', group: 'ประกาศ', type: 'number', default: '10' },
  allow_register: { label: 'เปิดรับสมัครสมาชิกใหม่', group: 'สมาชิก', type: 'bool', default: '1' },
  copyright_owner: { label: 'เจ้าของลิขสิทธิ์ (ท้ายเว็บ)', group: 'ท้ายเว็บ', type: 'text', default: 'YurachiStudio' },
  footer_note: { label: 'ข้อความท้ายเว็บ', group: 'ท้ายเว็บ', type: 'textarea', default: 'ผู้ซื้อควรตรวจสอบโฉนดและสิทธิ์ที่สำนักงานที่ดินก่อนโอนทุกครั้ง' },
} satisfies Record<string, SettingDef>

export type SettingKey = keyof typeof SETTINGS

const loadSettings = () =>
  cache.rememberSync('cms:settings', 300, () => {
    const rows = db.query('SELECT key, value FROM settings').all() as { key: string; value: string }[]
    const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    return Object.fromEntries(Object.entries(SETTINGS).map(([k, d]) => [k, stored[k] ?? d.default])) as Record<SettingKey, string>
  })

export const settings = {
  all: loadSettings,
  get: (key: SettingKey) => loadSettings()[key],
  bool: (key: SettingKey) => loadSettings()[key] === '1',
  num: (key: SettingKey) => Number(loadSettings()[key]) || Number(SETTINGS[key].default),
  save(values: Partial<Record<SettingKey, string>>) {
    const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    db.transaction(() => {
      for (const [k, v] of Object.entries(values)) if (k in SETTINGS && v !== undefined) upsert.run(k, v)
    })()
    cache.del('cms:settings')
  },
}

/* ---------- หน้าเพจ (เกี่ยวกับเรา, เงื่อนไข, FAQ ...) ---------- */

export type Page = { id: number; slug: string; title: string; body: string; published: number; in_footer: number; sort: number; updated_at: string }
export type PageInput = { slug: string; title: string; body: string; published: boolean; in_footer: boolean; sort: number }

const invalidatePages = () => cache.delPattern('cms:pages:*')

export const pages = {
  all: () => db.query('SELECT * FROM pages ORDER BY sort, id').all() as Page[],
  find: (id: number) => db.query('SELECT * FROM pages WHERE id = ?').get(id) as Page | null,
  bySlug: (slug: string) => db.query('SELECT * FROM pages WHERE slug = ? AND published = 1').get(slug) as Page | null,
  footer: () => cache.rememberSync('cms:pages:footer', 300, () => db.query('SELECT slug, title FROM pages WHERE published = 1 AND in_footer = 1 ORDER BY sort, id').all() as Pick<Page, 'slug' | 'title'>[]),
  /** slug ซ้ำ → throw */
  create(v: PageInput) {
    const row = db
      .query('INSERT INTO pages (slug, title, body, published, in_footer, sort) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
      .get(v.slug, v.title, v.body, +v.published, +v.in_footer, v.sort) as { id: number }
    invalidatePages()
    return row.id
  },
  update(id: number, v: PageInput) {
    db.query(`UPDATE pages SET slug = ?, title = ?, body = ?, published = ?, in_footer = ?, sort = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(v.slug, v.title, v.body, +v.published, +v.in_footer, v.sort, id)
    invalidatePages()
  },
  remove(id: number) {
    const ok = db.query('DELETE FROM pages WHERE id = ?').run(id).changes > 0
    invalidatePages()
    return ok
  },
}

/* ---------- ข่าวสาร / บทความ ---------- */

export type Post = {
  id: number
  slug: string
  title: string
  excerpt: string
  body: string
  cover: string
  category: string
  published: number
  author_id: number | null
  author_name?: string | null
  views: number
  published_at: string | null
  created_at: string
  updated_at: string
}
export type PostInput = { slug: string; title: string; excerpt: string; body: string; cover: string; category: string; published: boolean }

export const POST_CATEGORIES = ['ข่าวสาร', 'ความรู้ซื้อขายที่ดิน', 'กฎหมาย / ภาษี', 'ทำเลน่าลงทุน', 'โปรโมชั่น'] as const

const POST_SELECT = 'SELECT p.*, u.name AS author_name FROM posts p LEFT JOIN users u ON u.id = p.author_id'
const invalidatePosts = () => cache.delPattern('cms:posts:*')

export const posts = {
  /** หน้าเว็บ: เฉพาะที่เผยแพร่แล้ว */
  published(page = 1, perPage = 9, category?: string) {
    const where = `WHERE p.published = 1${category ? ' AND p.category = ?' : ''}`
    const args = category ? [category] : []
    const total = (db.query(`SELECT COUNT(*) AS n FROM posts p ${where}`).get(...args) as { n: number }).n
    const pages = Math.max(1, Math.ceil(total / perPage))
    page = Math.min(Math.max(1, page), pages)
    const items = db.query(`${POST_SELECT} ${where} ORDER BY p.published_at DESC, p.id DESC LIMIT ? OFFSET ?`).all(...args, perPage, (page - 1) * perPage) as Post[]
    return { items, total, page, pages }
  },
  latest: (limit = 3) =>
    cache.rememberSync(`cms:posts:latest:${limit}`, 60, () => db.query(`${POST_SELECT} WHERE p.published = 1 ORDER BY p.published_at DESC, p.id DESC LIMIT ?`).all(limit) as Post[]),
  bySlug: (slug: string) => db.query(`${POST_SELECT} WHERE p.slug = ?`).get(slug) as Post | null,
  find: (id: number) => db.query(`${POST_SELECT} WHERE p.id = ?`).get(id) as Post | null,
  /** หลังบ้าน: ทั้งหมดรวมฉบับร่าง */
  all: () => db.query(`${POST_SELECT} ORDER BY p.id DESC`).all() as Post[],
  create(authorId: number, v: PostInput) {
    const row = db
      .query(
        `INSERT INTO posts (slug, title, excerpt, body, cover, category, published, author_id, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN datetime('now') END) RETURNING id`,
      )
      .get(v.slug, v.title, v.excerpt, v.body, v.cover, v.category, +v.published, authorId, +v.published) as { id: number }
    invalidatePosts()
    return row.id
  },
  update(id: number, v: PostInput) {
    // เผยแพร่ครั้งแรกเมื่อไหร่ บันทึกเวลานั้นไว้ (แก้ภายหลังไม่เปลี่ยนวันที่)
    db.query(
      `UPDATE posts SET slug = ?, title = ?, excerpt = ?, body = ?, cover = ?, category = ?, published = ?,
              published_at = CASE WHEN ? AND published_at IS NULL THEN datetime('now') ELSE published_at END,
              updated_at = datetime('now')
       WHERE id = ?`,
    ).run(v.slug, v.title, v.excerpt, v.body, v.cover, v.category, +v.published, +v.published, id)
    invalidatePosts()
  },
  remove(id: number) {
    const ok = db.query('DELETE FROM posts WHERE id = ?').run(id).changes > 0
    invalidatePosts()
    return ok
  },
  view: (id: number) => void db.query('UPDATE posts SET views = views + 1 WHERE id = ?').run(id),
  count: () => (db.query('SELECT COUNT(*) AS n FROM posts').get() as { n: number }).n,
}

/* ---------- คลังสื่อ ---------- */

export type Media = { id: number; file: string; name: string; size: number; uploaded_by: number | null; uploader?: string | null; created_at: string }

export const media = {
  all: () => db.query('SELECT m.*, u.name AS uploader FROM media m LEFT JOIN users u ON u.id = m.uploaded_by ORDER BY m.id DESC').all() as Media[],
  add: (file: string, name: string, size: number, userId: number) =>
    db.query('INSERT INTO media (file, name, size, uploaded_by) VALUES (?, ?, ?, ?)').run(file, name.slice(0, 200), size, userId),
  find: (id: number) => db.query('SELECT * FROM media WHERE id = ?').get(id) as Media | null,
  remove: (id: number) => db.query('DELETE FROM media WHERE id = ?').run(id).changes > 0,
  /** ไฟล์นี้ถูกใช้ที่ไหนอยู่ (กันลบรูปที่บทความ/เพจยังใช้) */
  usedBy(file: string) {
    const pat = `%${file}%`
    const p = db.query('SELECT title FROM posts WHERE cover = ? OR body LIKE ?').all(file, pat) as { title: string }[]
    const g = db.query('SELECT title FROM pages WHERE body LIKE ?').all(pat) as { title: string }[]
    return [...p, ...g].map((r) => r.title)
  },
}

/* ---------- บันทึกการทำงาน ---------- */

export type AuditEntry = { id: number; user_id: number | null; user_name: string | null; action: string; target: string; detail: string; created_at: string }

export const audit = {
  log: (userId: number, action: string, target = '', detail = '') =>
    void db.query('INSERT INTO audit_log (user_id, action, target, detail) VALUES (?, ?, ?, ?)').run(userId, action, target, detail.slice(0, 500)),
  list(page = 1, perPage = 50) {
    const total = (db.query('SELECT COUNT(*) AS n FROM audit_log').get() as { n: number }).n
    const pages = Math.max(1, Math.ceil(total / perPage))
    page = Math.min(Math.max(1, page), pages)
    const items = db
      .query('SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ? OFFSET ?')
      .all(perPage, (page - 1) * perPage) as AuditEntry[]
    return { items, total, page, pages }
  },
}

/* ---------- เนื้อหาเริ่มต้น (ครั้งแรกที่รัน ทั้ง dev และ production) ---------- */

if ((db.query('SELECT COUNT(*) AS n FROM pages').get() as { n: number }).n === 0) {
  const defaults: PageInput[] = [
    {
      slug: 'about',
      title: 'เกี่ยวกับเรา',
      sort: 1,
      published: true,
      in_footer: true,
      body: '## ตลาดที่ดินออนไลน์สำหรับทุกคน\n\nเราเชื่อมผู้ซื้อและผู้ขายที่ดินโดยตรง ไม่มีค่าคอมมิชชั่น ลงประกาศฟรี\n\n- ค้นหาที่ดินทั่วประเทศ 77 จังหวัด\n- ข้อมูลโฉนด เนื้อที่ และราคาต่อตารางวาชัดเจน\n- ติดต่อเจ้าของได้ทันที',
    },
    {
      slug: 'how-to-buy',
      title: 'คู่มือซื้อที่ดินอย่างปลอดภัย',
      sort: 2,
      published: true,
      in_footer: true,
      body: '## ก่อนวางมัดจำ\n\n1. ขอสำเนาโฉนดและ **ตรวจสอบที่สำนักงานที่ดิน** ว่าชื่อเจ้าของตรงกัน ไม่ติดภาระจำนอง\n2. ไปดูที่ดินจริง ตรวจหมุดเขตและทางเข้าออก\n3. ตรวจผังเมืองว่าใช้ประโยชน์ได้ตามต้องการ\n\n## วันโอน\n\nค่าธรรมเนียมการโอน ภาษีธุรกิจเฉพาะ และอากรแสตมป์ ควรตกลงกันให้ชัดว่าใครเป็นผู้จ่าย',
    },
    { slug: 'faq', title: 'คำถามที่พบบ่อย', sort: 3, published: true, in_footer: true, body: '## ลงประกาศเสียค่าใช้จ่ายไหม?\n\nฟรี ไม่มีค่าใช้จ่าย\n\n## ประกาศของฉันไม่แสดง?\n\nถ้าเว็บเปิดการตรวจประกาศ ประกาศจะแสดงหลังทีมงานอนุมัติ ดูสถานะได้ที่หน้า **ประกาศของฉัน**' },
    { slug: 'terms', title: 'ข้อตกลงการใช้งาน', sort: 4, published: true, in_footer: true, body: 'ผู้ลงประกาศรับรองว่าข้อมูลเป็นความจริง และมีสิทธิ์ขายที่ดินแปลงนั้น\n\nเว็บไซต์เป็นเพียงสื่อกลาง ไม่รับผิดชอบต่อการซื้อขายระหว่างผู้ใช้' },
    { slug: 'privacy', title: 'นโยบายความเป็นส่วนตัว', sort: 5, published: true, in_footer: true, body: 'เราเก็บชื่อ อีเมล และเบอร์โทรเพื่อให้ผู้ซื้อติดต่อผู้ขายได้เท่านั้น เบอร์โทรจะแสดงในหน้าประกาศของคุณ\n\nขอลบบัญชีได้ทางช่องทางติดต่อของเว็บ' },
  ]
  for (const p of defaults) pages.create(p)
}

// บทความตัวอย่าง (เฉพาะ dev)
if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test' && process.env.SEED !== '0' && posts.count() === 0) {
  const admin = db.query(`SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get() as { id: number } | null
  if (admin) {
    posts.create(admin.id, {
      slug: 'check-deed-before-buying',
      title: '5 เรื่องต้องเช็กก่อนซื้อที่ดิน ไม่ให้โดนหลอก',
      excerpt: 'ตรวจโฉนด ภาระจำนอง ทางเข้าออก ผังเมือง และหมุดเขต ก่อนวางเงินมัดจำ',
      category: 'ความรู้ซื้อขายที่ดิน',
      cover: '',
      published: true,
      body: '## 1. ตรวจโฉนดที่สำนักงานที่ดิน\n\nขอสำเนาโฉนดจากผู้ขาย แล้วไปขอตรวจสอบที่ **สำนักงานที่ดิน** ว่าชื่อตรงกันและไม่ติดภาระ\n\n## 2. ทางเข้าออก\n\nที่ดินตาบอดไม่มีทางออกสู่ถนนสาธารณะ จะขอสินเชื่อและขออนุญาตก่อสร้างยาก\n\n## 3. ผังเมือง\n\nเช็กสีผังเมืองว่าสร้างสิ่งที่ต้องการได้\n\n## 4. หมุดเขต\n\nให้เจ้าหน้าที่รังวัดชี้แนวเขตก่อนตกลง\n\n## 5. ค่าใช้จ่ายวันโอน\n\n- ค่าธรรมเนียมการโอน 2%\n- ภาษีธุรกิจเฉพาะ / อากรแสตมป์\n- ภาษีเงินได้หัก ณ ที่จ่าย',
    })
    posts.create(admin.id, {
      slug: 'land-tax-2026',
      title: 'สรุปภาษีที่ดินและสิ่งปลูกสร้างที่เจ้าของที่ดินต้องรู้',
      excerpt: 'อัตราภาษีแยกตามการใช้ประโยชน์ เกษตร อยู่อาศัย และที่ดินรกร้าง',
      category: 'กฎหมาย / ภาษี',
      cover: '',
      published: true,
      body: 'ภาษีที่ดินคิดตาม **การใช้ประโยชน์จริง** ของที่ดิน\n\n- ที่ดินเกษตรกรรม อัตราต่ำสุด\n- ที่อยู่อาศัย\n- ที่ดินรกร้างว่างเปล่า อัตราสูงสุด และเพิ่มขึ้นทุก 3 ปี\n\n> ตรวจอัตราล่าสุดกับองค์กรปกครองส่วนท้องถิ่นของพื้นที่ทุกครั้ง',
    })
  }
}

// เฉพาะ dev: เครดิตรูปภาพ + บทความแนะนำลำพูน (ภาพถ่ายจริงจาก Wikimedia Commons)
if (seedEnabled()) {
  const admin = db.query(`SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get() as { id: number } | null
  if (admin) {
    // ลิงก์ใน Markdown: encode ให้ปลอดภัยกับวงเล็บ/ช่องว่างในชื่อไฟล์
    const link = (u: string) => encodeURI(u).replaceAll('(', '%28').replaceAll(')', '%29')
    const list = Object.values(credits()).map((c) => `- [${c.title.replace(/[[\]]/g, '')}](${link(c.url)}) โดย ${c.author} — ${c.license}`).join('\n')
    const body = `ภาพถ่ายสถานที่ในจังหวัดลำพูนที่ใช้ในข้อมูลทดลอง มาจาก Wikimedia Commons ภายใต้สัญญาอนุญาตแบบเปิด (ต้องให้เครดิตผู้ถ่าย) ภาพเหล่านี้เป็นภาพประกอบทำเลทั่วไป ไม่ใช่รูปของแปลงที่ดินที่ประกาศขาย\n\n${list}`
    const existing = db.query(`SELECT id FROM pages WHERE slug = 'photo-credits'`).get() as { id: number } | null
    if (existing) db.query(`UPDATE pages SET body = ? WHERE id = ?`).run(body, existing.id)
    else pages.create({ slug: 'photo-credits', title: 'เครดิตรูปภาพ', sort: 9, published: true, in_footer: true, body })
  }
  if (admin && !posts.bySlug('lamphun-land-guide')) {
    const file = seedImage('ko-luang-waterfall.jpg')
    if (file) media.add(file, 'น้ำตกก้อหลวงแม่ปิง (ลี้, ลำพูน)', 385214, admin.id)
    posts.create(admin.id, {
      slug: 'lamphun-land-guide',
      title: 'ซื้อที่ดินในลำพูน เช็กอะไรบ้างก่อนตัดสินใจ',
      excerpt: 'ลำพูนอยู่ติดเชียงใหม่ มีทั้งที่ดินในเมือง สวนลำไย และที่ดินเชิงเขา — สิ่งที่ควรตรวจก่อนวางมัดจำ',
      category: 'ทำเลน่าลงทุน',
      cover: file ?? '',
      published: true,
      body: '## ภาพรวมทำเล\n\nจังหวัดลำพูนอยู่ถัดจากเชียงใหม่ ใช้เวลาเดินทางจากตัวเมืองเชียงใหม่ไม่นาน อำเภอเมืองลำพูนเป็นที่ตั้งของวัดพระธาตุหริภุญชัยและนิคมอุตสาหกรรมภาคเหนือ ส่วนอำเภอป่าซางและบ้านโฮ่งขึ้นชื่อเรื่องสวนลำไย ขณะที่อำเภอลี้ แม่ทา และทุ่งหัวช้าง เป็นพื้นที่เชิงเขาที่เหมาะกับทำเกษตรหรือที่พัก\n\n## ก่อนซื้อที่ดินเกษตร / เชิงเขา\n\n1. ตรวจประเภทเอกสารสิทธิ์ (โฉนด, น.ส.3 ก., น.ส.3, ส.ป.ก.) เพราะมีผลต่อการโอนและการกู้\n2. ตรวจว่ามีทางเข้าออกถูกต้องตามกฎหมาย ไม่ใช่ที่ตาบอด\n3. ไปดูพื้นที่ช่วงฤดูฝน เพื่อดูเรื่องน้ำและการระบายน้ำ\n4. สอบถามแหล่งน้ำและไฟฟ้าว่าเข้าถึงแปลงหรือไม่\n5. ตรวจกับสำนักงานที่ดินจังหวัดลำพูนก่อนวางมัดจำทุกครั้ง\n\n> รูปประกอบเป็นภาพถ่ายสถานที่จริงในลำพูน ดูเครดิตที่หน้า [เครดิตรูปภาพ](/p/photo-credits)',
    })
  }
}
