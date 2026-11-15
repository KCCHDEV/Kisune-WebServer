/**
 * ฝากไฟล์: เก็บไฟล์บนดิสก์ (.data/uploads/<id>.bin) + ข้อมูลใน files.sqlite
 * id เป็น token สุ่ม 256 บิต (ใครมีลิงก์ก็โหลดได้) · เขียนแบบ stream ไม่โหลดทั้งไฟล์เข้าหน่วยความจำ
 * ตั้งค่า: FILE_STORAGE_DIR (โฟลเดอร์), FILE_STORAGE_QUOTA_BYTES (พื้นที่รวม ค่าเริ่มต้น 10 GiB)
 */
import { Database } from 'bun:sqlite'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { projectFile } from '@core/files'
import { AuthError } from './auth'
import { MAX_FILE_SIZE, fileExpiry, type StoredFile } from './file-policy'

export const storageDirectory = () => process.env.FILE_STORAGE_DIR || join(projectFile('.data'), 'uploads')
const quota = () => Number(process.env.FILE_STORAGE_QUOTA_BYTES) || 10 * 1024 ** 3

let database: Database | undefined
function db() {
  if (database) return database
  mkdirSync(storageDirectory(), { recursive: true })
  const d = new Database(join(storageDirectory(), 'files.sqlite'), { create: true })
  d.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL,
      expiresAt INTEGER NOT NULL, createdAt INTEGER NOT NULL, status TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS files_expiry ON files(expiresAt);`)
  return (database = d)
}

const validId = (id: string) => /^[a-f0-9]{64}$/.test(id)

export function filePath(id: string) {
  if (!validId(id)) throw new AuthError('ไม่พบไฟล์', 404)
  return join(storageDirectory(), `${id}.bin`)
}

/** ลบไฟล์ที่หมดอายุ (รวมอัปโหลดค้างที่ไม่เสร็จใน 1 ชม.) */
export async function cleanupFiles() {
  let removed = 0
  const expired = db().query('SELECT id FROM files WHERE expiresAt <= ?').all(Date.now()) as { id: string }[]
  for (const { id } of expired) {
    try {
      await unlink(filePath(id))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') continue
    }
    db().query('DELETE FROM files WHERE id = ? AND expiresAt <= ?').run(id, Date.now())
    removed++
  }
  return { removed }
}

let timer: ReturnType<typeof setInterval> | undefined
function scheduleCleanup() {
  if (timer) return
  timer = setInterval(() => void cleanupFiles().catch(console.error), 60 * 60 * 1000)
  timer.unref()
}

export function findFile(id: string): StoredFile | null {
  if (!validId(id)) return null
  scheduleCleanup()
  return (
    (db()
      .query("SELECT id, name, size, expiresAt, createdAt FROM files WHERE id = ? AND status = 'ready' AND expiresAt > ?")
      .get(id, Date.now()) as StoredFile | null) || null
  )
}

/** รับไฟล์จาก body ของ request (octet-stream) · ชื่อและขนาดมากับ header X-File-Name / X-File-Size */
export async function storeUpload(request: Request): Promise<StoredFile> {
  const origin = request.headers.get('origin')
  const url = new URL(request.url)
  const expected = process.env.APP_URL
    ? new URL(process.env.APP_URL).origin
    : new URL(`${url.protocol}//${request.headers.get('host') || url.host}`).origin
  if ((origin && origin !== expected) || request.headers.get('sec-fetch-site') === 'cross-site')
    throw new AuthError('ไม่อนุญาตคำขอจากเว็บไซต์อื่น', 403)
  if (request.headers.get('content-type') !== 'application/octet-stream') throw new AuthError('รูปแบบอัปโหลดไม่ถูกต้อง', 415)

  let name = ''
  try {
    name = decodeURIComponent(request.headers.get('x-file-name') || '')
  } catch {
    throw new AuthError('ชื่อไฟล์ไม่ถูกต้อง')
  }
  name = name.replace(/[\\/]/g, '_').replace(/\p{Cc}/gu, '').trim()
  if (!name || name.length > 200) throw new AuthError('ชื่อไฟล์ต้องมี 1–200 ตัวอักษร')
  const size = Number(request.headers.get('x-file-size'))
  if (!Number.isSafeInteger(size) || size <= 0) throw new AuthError('กรุณาเลือกไฟล์ที่ไม่ว่าง')
  if (size > MAX_FILE_SIZE) throw new AuthError('ไฟล์ต้องไม่เกิน 512 MB', 413)
  const reader = request.body?.getReader()
  if (!reader) throw new AuthError('ไม่พบข้อมูลไฟล์')

  const limit = quota()
  if (size > limit) {
    await reader.cancel()
    throw new AuthError('ไฟล์เกินพื้นที่จัดเก็บที่ตั้งไว้', 507)
  }
  await cleanupFiles()
  scheduleCleanup()

  const id = randomBytes(32).toString('hex')
  try {
    // จองพื้นที่ก่อน (pending หมดอายุใน 1 ชม.) ในธุรกรรมเดียวกับการเช็กโควตา
    db().transaction(() => {
      const { used } = db().query('SELECT COALESCE(SUM(size), 0) AS used FROM files').get() as { used: number }
      if (used + size > limit) throw new AuthError('พื้นที่ฝากไฟล์เต็มชั่วคราว กรุณาลองใหม่ภายหลัง', 507)
      db().query("INSERT INTO files VALUES (?, ?, ?, ?, ?, 'pending')").run(id, name, size, Date.now() + 60 * 60 * 1000, Date.now())
    }).immediate()
  } catch (error) {
    await reader.cancel()
    throw error
  }

  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    handle = await open(filePath(id), 'wx')
    let received = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > size || received > MAX_FILE_SIZE) {
        await reader.cancel()
        throw new AuthError('ข้อมูลไฟล์เกินขนาดที่กำหนด', 413)
      }
      let offset = 0
      while (offset < value.byteLength) {
        const { bytesWritten } = await handle.write(value, offset, value.byteLength - offset)
        if (!bytesWritten) throw new Error('Unable to write upload')
        offset += bytesWritten
      }
    }
    if (received !== size) throw new AuthError('อัปโหลดไม่ครบ กรุณาลองอีกครั้ง')
    await handle.close()
    handle = undefined
    const createdAt = Date.now()
    const expiresAt = fileExpiry(size, new Date(createdAt)).getTime()
    db().query("UPDATE files SET status = 'ready', createdAt = ?, expiresAt = ? WHERE id = ?").run(createdAt, expiresAt, id)
    return { id, name, size, createdAt, expiresAt }
  } catch (error) {
    await handle?.close()
    await unlink(filePath(id)).catch(() => undefined)
    db().query('DELETE FROM files WHERE id = ?').run(id)
    throw error
  }
}
