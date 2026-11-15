/**
 * AI Rank by User — จัดอันดับโมเดล AI ด้วยดาว 1–5 + ความคิดเห็น (bun:sqlite)
 * รายชื่อโมเดลนำเข้าจาก BenchLM (src/data/ai-models.json) · ฐานข้อมูล: .data/ai-rank.sqlite (AI_RANK_DB_PATH)
 */
import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { projectFile } from '@core/files'
import { AuthError, isAdmin, type UserProfile } from './auth'
import catalog from '../data/ai-models.json'

export type AiModel = { id: string; name: string; provider: string; description: string; url: string; active: boolean }
export type RankedModel = AiModel & { average: number | null; votes: number; myRating: number | null; commentCount: number; sourceRank: number | null }
export type AiComment = { id: number; author: string; text: string; createdAt: string; canDelete: boolean }

export const importedAt = catalog.importedAt

// BenchLM สะกดโมเดล Sonnet ต่างจากของเดิม จึงใช้ id เดิมไว้
const canonical = (id: string) => (id === 'claude-4-sonnet' ? 'claude-sonnet-4' : id)
const sourceRanks = new Map(catalog.models.map((m) => [canonical(m.id), m.sourceRank]))
const sourceOrder = new Map(catalog.models.map((m, i) => [canonical(m.id), i]))

let database: Database | undefined
function db() {
  if (database) return database
  const file = process.env.AI_RANK_DB_PATH || join(projectFile('.data'), 'ai-rank.sqlite')
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const d = new Database(file, { create: true })
  d.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS models (id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL, description TEXT NOT NULL, url TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS ratings (modelId TEXT NOT NULL REFERENCES models(id), userId TEXT NOT NULL, score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 5), updatedAt TEXT NOT NULL, PRIMARY KEY(modelId,userId));
    CREATE TABLE IF NOT EXISTS ai_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, modelId TEXT NOT NULL REFERENCES models(id), userId TEXT NOT NULL, author TEXT NOT NULL, text TEXT NOT NULL, createdAt TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS ai_comments_model ON ai_comments(modelId,id);`)
  const seed = d.query('INSERT OR IGNORE INTO models VALUES (?, ?, ?, ?, ?, 1)')
  seed.run('gpt-4-1', 'GPT-4.1', 'OpenAI', 'โมเดลสำหรับงานเขียนโค้ดและทำตามคำสั่ง', 'https://openai.com/index/gpt-4-1/')
  seed.run('claude-sonnet-4', 'Claude Sonnet 4', 'Anthropic', 'โมเดลสำหรับการคิดวิเคราะห์และเขียนโค้ด', 'https://www.anthropic.com/news/claude-4')
  seed.run('gemini-2-5-pro', 'Gemini 2.5 Pro', 'Google', 'โมเดลสำหรับการให้เหตุผลและงานหลายรูปแบบ', 'https://ai.google.dev/gemini-api/docs/models/gemini-2.5-pro')
  d.transaction(() => {
    for (const m of catalog.models) seed.run(canonical(m.id), m.name, m.provider, '', m.url)
  })()
  return (database = d)
}

type Row = Omit<AiModel, 'active'> & { active: number }

export function leaderboard(userId = ''): RankedModel[] {
  const rows = db()
    .query(
      `SELECT m.*, AVG(r.score) AS average, COUNT(r.userId) AS votes,
        (SELECT score FROM ratings WHERE modelId=m.id AND userId=?) AS myRating,
        (SELECT COUNT(*) FROM ai_comments WHERE modelId=m.id) AS commentCount
       FROM models m LEFT JOIN ratings r ON r.modelId=m.id WHERE m.active=1 GROUP BY m.id`,
    )
    .all(userId) as (Row & { average: number | null; votes: number; myRating: number | null; commentCount: number })[]
  return rows
    .map((row) => ({ ...row, active: row.active === 1, sourceRank: sourceRanks.get(row.id) ?? null }))
    .sort(
      (a, b) =>
        (a.sourceRank ?? Infinity) - (b.sourceRank ?? Infinity) ||
        (sourceOrder.get(a.id) ?? Infinity) - (sourceOrder.get(b.id) ?? Infinity) ||
        a.name.localeCompare(b.name),
    )
}

function requirePublicModel(modelId: string) {
  if (!db().query('SELECT id FROM models WHERE id=? AND active=1').get(modelId)) throw new AuthError('ไม่พบโมเดล', 404)
}

export function listAiComments(modelId: string, user: UserProfile | null, before?: number) {
  requirePublicModel(modelId)
  const rows = db()
    .query('SELECT * FROM ai_comments WHERE modelId=? AND id<? ORDER BY id DESC LIMIT 21')
    .all(modelId, before ?? Number.MAX_SAFE_INTEGER) as { id: number; userId: string; author: string; text: string; createdAt: string }[]
  const comments: AiComment[] = rows.slice(0, 20).map(({ id, userId, author, text, createdAt }) => ({
    id, author, text, createdAt, canDelete: !!user && (user.id === userId || isAdmin(user)),
  }))
  const total = (db().query('SELECT COUNT(*) AS total FROM ai_comments WHERE modelId=?').get(modelId) as { total: number }).total
  return { comments, total, nextBefore: rows.length > 20 ? comments[comments.length - 1].id : null }
}

export function addAiComment(modelId: string, text: unknown, user: UserProfile) {
  requirePublicModel(modelId)
  if (typeof text !== 'string' || text.trim().length < 2 || text.length > 2000) throw new AuthError('ความคิดเห็นต้องมี 2–2,000 ตัวอักษร')
  db()
    .query('INSERT INTO ai_comments(modelId,userId,author,text,createdAt) VALUES(?,?,?,?,?)')
    .run(modelId, user.id, user.name, text.trim(), new Date().toISOString())
}

export function deleteAiComment(modelId: string, id: number, user: UserProfile) {
  requirePublicModel(modelId)
  const row = db().query('SELECT userId FROM ai_comments WHERE modelId=? AND id=?').get(modelId, id) as { userId: string } | null
  if (!row) throw new AuthError('ไม่พบความคิดเห็น', 404)
  if (row.userId !== user.id && !isAdmin(user)) throw new AuthError('ไม่มีสิทธิ์ลบความคิดเห็นนี้', 403)
  db().query('DELETE FROM ai_comments WHERE modelId=? AND id=?').run(modelId, id)
}

export function rateModel(modelId: unknown, score: unknown, userId: string) {
  if (typeof modelId !== 'string' || typeof score !== 'number' || !Number.isInteger(score) || score < 1 || score > 5)
    throw new AuthError('กรุณาให้คะแนน 1–5 ดาว')
  if (!db().query('SELECT id FROM models WHERE id=? AND active=1').get(modelId)) throw new AuthError('ไม่พบโมเดลที่เปิดให้คะแนน', 404)
  db()
    .query('INSERT INTO ratings VALUES (?, ?, ?, ?) ON CONFLICT(modelId,userId) DO UPDATE SET score=excluded.score,updatedAt=excluded.updatedAt')
    .run(modelId, userId, score, new Date().toISOString())
}
