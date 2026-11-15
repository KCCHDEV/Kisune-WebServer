// โหลดก่อนทุกเทส (ดู bunfig.toml) — ใช้ฐานข้อมูลในหน่วยความจำ ไม่แตะ data.sqlite
process.env.DB_FILE = ':memory:'
process.env.NODE_ENV = 'test'
process.env.AUTH_DB_PATH = ':memory:'
process.env.NOTES_FILE = '/tmp/yurachi-test-notes.json'
process.env.VISITORS_FILE = '/tmp/yurachi-test-visitors.json'
process.env.AI_RANK_DB_PATH = ':memory:'
process.env.FILE_STORAGE_DIR = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'yurachi-files-'))
process.env.TCHAT_DB_PATH = ':memory:'
