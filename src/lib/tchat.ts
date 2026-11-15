/**
 * TChat — ห้องแชตสาธารณะ: สร้างห้อง (1 ห้องต่อบัญชี) · เข้าร่วม · ข้อความ · แนบรูป/วิดีโอ/ไฟล์ (bun:sqlite)
 * ฐานข้อมูล: .data/tchat.sqlite (TCHAT_DB_PATH) · ไฟล์แนบเก็บผ่าน lib/file-store
 */
import { Database } from 'bun:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { projectFile } from '@core/files'
import { AuthError, getUserDisplayName, type UserProfile } from './auth'

let database: Database | undefined
function db() {
  if (database) return database
  const file = process.env.TCHAT_DB_PATH || join(projectFile('.data'), 'tchat.sqlite')
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const d = new Database(file, { create: true })
  d.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS chat_rooms(id TEXT PRIMARY KEY,name TEXT NOT NULL,ownerId TEXT NOT NULL,createdAt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS chat_members(roomId TEXT REFERENCES chat_rooms(id),userId TEXT NOT NULL,PRIMARY KEY(roomId,userId));
    CREATE TABLE IF NOT EXISTS chat_uploads(fileId TEXT PRIMARY KEY,roomId TEXT REFERENCES chat_rooms(id),userId TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS chat_messages(id INTEGER PRIMARY KEY AUTOINCREMENT,roomId TEXT REFERENCES chat_rooms(id),userId TEXT NOT NULL,author TEXT NOT NULL,text TEXT NOT NULL,fileId TEXT REFERENCES chat_uploads(fileId),createdAt TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS chat_message_room ON chat_messages(roomId,id);`)
  return (database = d)
}

export type ChatRoom = { id: string; name: string; createdAt: string; members: number; joined: number; ownerName: string; owned: boolean }

export function chatRooms(userId: string): ChatRoom[] {
  const rows = db()
    .query(
      `SELECT id,name,ownerId,createdAt,(SELECT COUNT(*) FROM chat_members WHERE roomId=r.id) AS members,
        EXISTS(SELECT 1 FROM chat_members WHERE roomId=r.id AND userId=?) AS joined FROM chat_rooms r ORDER BY createdAt DESC`,
    )
    .all(userId) as (Omit<ChatRoom, 'ownerName' | 'owned'> & { ownerId: string })[]
  return rows.map(({ ownerId, ...room }) => ({ ...room, ownerName: getUserDisplayName(ownerId), owned: ownerId === userId }))
}

export function createChatRoom(name: unknown, userId: string) {
  if (typeof name !== 'string' || name.trim().length < 2 || name.length > 60) throw new AuthError('ชื่อห้องต้องมี 2–60 ตัวอักษร')
  const id = randomUUID()
  db()
    .transaction(() => {
      if (db().query('SELECT id FROM chat_rooms WHERE ownerId=?').get(userId)) throw new AuthError('แต่ละบัญชีสร้างได้ 1 ห้อง คุณมีห้องแล้ว', 409)
      db().query('INSERT INTO chat_rooms VALUES(?,?,?,?)').run(id, name.trim(), userId, new Date().toISOString())
      db().query('INSERT INTO chat_members VALUES(?,?)').run(id, userId)
    })
    .immediate()
  return id
}

export function joinChatRoom(roomId: string, userId: string) {
  if (!db().query('SELECT id FROM chat_rooms WHERE id=?').get(roomId)) throw new AuthError('ไม่พบห้อง', 404)
  db().query('INSERT OR IGNORE INTO chat_members VALUES(?,?)').run(roomId, userId)
}

export function requireChatMember(roomId: string, userId: string) {
  if (!db().query('SELECT 1 FROM chat_members WHERE roomId=? AND userId=?').get(roomId, userId)) throw new AuthError('กรุณาเข้าร่วมห้องก่อน', 403)
}

export function chatMessages(roomId: string, user: UserProfile, before?: number) {
  requireChatMember(roomId, user.id)
  const rows = db()
    .query(
      `SELECT m.id,m.author,m.text,m.createdAt,m.fileId,u.name AS fileName,u.mime,
        m.userId=? AS own FROM chat_messages m LEFT JOIN chat_uploads u ON u.fileId=m.fileId
       WHERE m.roomId=? AND m.id<? ORDER BY m.id DESC LIMIT 51`,
    )
    .all(user.id, roomId, before ?? Number.MAX_SAFE_INTEGER) as { id: number }[]
  const visible = rows.slice(0, 50)
  return { messages: visible.reverse(), nextBefore: rows.length > 50 ? visible[0].id : null }
}

export function sendChatMessage(roomId: string, body: Record<string, unknown>, user: UserProfile) {
  requireChatMember(roomId, user.id)
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  const fileId = typeof body.fileId === 'string' ? body.fileId : null
  if ((!text && !fileId) || text.length > 4000) throw new AuthError('ข้อความต้องมีไม่เกิน 4,000 ตัวอักษร')
  if (fileId && !db().query('SELECT 1 FROM chat_uploads WHERE fileId=? AND roomId=? AND userId=?').get(fileId, roomId, user.id))
    throw new AuthError('ไฟล์แนบไม่ถูกต้อง')
  db()
    .query('INSERT INTO chat_messages(roomId,userId,author,text,fileId,createdAt) VALUES(?,?,?,?,?,?)')
    .run(roomId, user.id, user.name, text, fileId, new Date().toISOString())
}

export function addChatUpload(fileId: string, roomId: string, userId: string, name: string, mime: string) {
  db().query('INSERT INTO chat_uploads VALUES(?,?,?,?,?)').run(fileId, roomId, userId, name, mime)
}

/** ไฟล์แนบดูได้เฉพาะสมาชิกของห้องที่ไฟล์อยู่ */
export function chatUpload(fileId: string, userId: string) {
  const row = db().query('SELECT roomId,mime FROM chat_uploads WHERE fileId=?').get(fileId) as { roomId: string; mime: string } | null
  if (!row) throw new AuthError('ไม่พบไฟล์', 404)
  requireChatMember(row.roomId, userId)
  return row
}

/** ตรวจชนิดไฟล์จาก magic bytes (ไม่เชื่อชื่อไฟล์) — รูป/วิดีโอที่รองรับเท่านั้นที่แสดงในแชต */
export function sniffMime(prefix: Uint8Array) {
  const b = Buffer.from(prefix)
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg'
  if (/^GIF8[79]a$/.test(b.toString('ascii', 0, 6))) return 'image/gif'
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (b.toString('ascii', 4, 8) === 'ftyp' && /^(isom|iso2|mp41|mp42|avc1|M4V )$/.test(b.toString('ascii', 8, 12))) return 'video/mp4'
  if (b.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]))) return 'video/webm'
  return 'application/octet-stream'
}
