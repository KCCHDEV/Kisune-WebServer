// create-kitsune: สร้างโปรเจกต์ใหม่จากต้นแบบ (ไฟล์นี้ไม่ถูกคัดลอกไปกับโปรเจกต์ที่สร้าง)
import { afterAll, describe, expect, it } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { copyTemplate, isEmptyDir, main, rewritePackageJson, scaffold, shouldCopy, templateRoot, toPackageName, validateName, writeProjectReadme } from '../scripts/create'

const root = join(import.meta.dir, '..')
const made: string[] = []
const tmp = (name = 'kitsune-create-') => {
  const d = mkdtempSync(join(tmpdir(), name))
  made.push(d)
  return d
}
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })))

const quiet = async <T>(fn: () => Promise<T>): Promise<T> => {
  const log = console.log
  console.log = () => {}
  try {
    return await fn()
  } finally {
    console.log = log
  }
}

describe('ชื่อโปรเจกต์', () => {
  it('validateName: รับชื่อ npm ที่ใช้ได้ · ปฏิเสธที่เหลือพร้อมเหตุผล', () => {
    for (const ok of ['my-app', 'app1', 'a.b_c-d', '1st']) expect(validateName(ok)).toBeNull()
    for (const bad of ['', '  ', 'My-App', '-x', '.hidden', '_x', 'with space', 'ไทย', 'a/b', 'x'.repeat(215)]) expect(validateName(bad)).not.toBeNull()
  })

  it('toPackageName แปลงเป็นชื่อที่ใช้ได้เสมอ', () => {
    expect(toPackageName('My Cool App')).toBe('my-cool-app')
    expect(toPackageName('ร้านค้า')).toBe('kitsune-app')
    expect(toPackageName('--weird__name--')).toBe('weird__name')
    expect(validateName(toPackageName('Hello World!!'))).toBeNull()
  })
})

describe('คัดลอกต้นแบบ', () => {
  it('shouldCopy: ตัดไฟล์ส่วนตัว ฐานข้อมูล build ของตัวสร้างเอง ออก', () => {
    for (const skip of ['node_modules/x/y.js', 'src/node_modules/a', '.git/config', 'dist/create-kitsune/cli.js', 'data.sqlite', 'data.sqlite-wal', 'cache.sqlite', 'uploads', 'uploads/a.png', '.env', '.kitsune.json', 'scripts/create.ts', 'scripts/pack-create.ts', 'tests/create.test.ts']) {
      expect(shouldCopy(skip), skip).toBe(false)
    }
    for (const keep of ['package.json', '.env.example', '.gitignore', 'src/pages/index.tsx', 'features/auth/feature.json', 'scripts/setup.ts', 'tests/setup.test.ts', 'tests/core.test.ts', 'public/kit.js', 'src/lib/uploads.ts']) {
      expect(shouldCopy(keep), keep).toBe(true)
    }
  })

  it('copyTemplate: นับไฟล์ · ไม่ลงโฟลเดอร์ที่ตัดออก · ไม่ทับไฟล์ที่มีอยู่', () => {
    const src = tmp('tpl-')
    const dest = tmp('out-')
    mkdirSync(join(src, 'src'), { recursive: true })
    mkdirSync(join(src, 'node_modules', 'pkg'), { recursive: true })
    writeFileSync(join(src, 'src', 'a.ts'), 'from template')
    writeFileSync(join(src, 'b.ts'), 'b')
    writeFileSync(join(src, 'node_modules', 'pkg', 'x.js'), 'x')
    writeFileSync(join(src, 'data.sqlite'), 'db')
    writeFileSync(join(dest, 'b.ts'), 'ของเดิมในโฟลเดอร์')

    expect(copyTemplate(src, dest)).toBe(1) // เหลือ src/a.ts ตัวเดียว (b.ts มีอยู่แล้ว)
    expect(readFileSync(join(dest, 'src', 'a.ts'), 'utf8')).toBe('from template')
    expect(readFileSync(join(dest, 'b.ts'), 'utf8')).toBe('ของเดิมในโฟลเดอร์')
    expect(existsSync(join(dest, 'node_modules'))).toBe(false)
    expect(existsSync(join(dest, 'data.sqlite'))).toBe(false)
  })

  it('copyTemplate ใช้กับโฟลเดอร์ปลายทางที่อยู่ข้างในต้นทางได้ (dist/ ถูกข้าม)', () => {
    const src = tmp('tpl-')
    writeFileSync(join(src, 'a.txt'), 'a')
    expect(copyTemplate(src, join(src, 'dist', 'out'))).toBe(1) // ปลายทางอยู่ใน dist ที่ถูกตัดออกอยู่แล้ว จึงไม่วนซ้ำ
    expect(existsSync(join(src, 'dist', 'out', 'a.txt'))).toBe(true)
  })

  it('isEmptyDir: ไม่มี/ว่าง/มีแค่ .git = ว่าง', () => {
    const d = tmp()
    expect(isEmptyDir(join(d, 'nope'))).toBe(true)
    expect(isEmptyDir(d)).toBe(true)
    mkdirSync(join(d, '.git'))
    expect(isEmptyDir(d)).toBe(true)
    writeFileSync(join(d, 'x'), '')
    expect(isEmptyDir(d)).toBe(false)
  })
})

describe('scaffold', () => {
  it('สร้างจากต้นแบบจริง: ได้ครบ ไม่มีของส่วนตัว package.json ถูกเขียนใหม่', () => {
    const dest = join(tmp(), 'my-site')
    const { copied } = scaffold({ name: 'my-site', dest, templateDir: root })
    expect(copied).toBeGreaterThan(150)
    for (const f of ['package.json', 'index.tsx', 'core/server.ts', 'features/presets.json', 'scripts/setup.ts', 'public/kit.js', 'tests/core.test.ts']) expect(existsSync(join(dest, f)), f).toBe(true)
    for (const f of ['scripts/create.ts', 'scripts/pack-create.ts', 'tests/create.test.ts', 'node_modules', '.env', 'data.sqlite']) expect(existsSync(join(dest, f)), f).toBe(false)

    const pkg = JSON.parse(readFileSync(join(dest, 'package.json'), 'utf8'))
    expect(pkg).toMatchObject({ name: 'my-site', version: '0.1.0', private: true })
    expect(pkg['bun-create']).toBeUndefined()
    expect(pkg.scripts.create).toBeUndefined()
    expect(pkg.scripts['pack:create']).toBeUndefined()
    expect(pkg.scripts.setup).toBe('bun scripts/setup.ts')
  })

  it('ปฏิเสธ: ชื่อผิด · โฟลเดอร์ไม่ว่าง · สร้างข้างในต้นแบบ', () => {
    const base = tmp()
    expect(() => scaffold({ name: 'Bad Name', dest: join(base, 'Bad Name'), templateDir: root })).toThrow(/ชื่อโปรเจกต์ไม่ถูกต้อง/)
    mkdirSync(join(base, 'used'))
    writeFileSync(join(base, 'used', 'x'), '')
    expect(() => scaffold({ name: 'used', dest: join(base, 'used'), templateDir: root })).toThrow(/ไม่ว่าง/)
    expect(() => scaffold({ name: 'inner', dest: join(root, 'inner'), templateDir: root })).toThrow(/ข้างในโฟลเดอร์ต้นแบบ/)
    expect(existsSync(join(root, 'inner'))).toBe(false)
  })

  it('--force ใช้โฟลเดอร์ไม่ว่างได้ โดยไม่ทับไฟล์เดิม', () => {
    const dest = tmp()
    writeFileSync(join(dest, 'README.md'), 'ของฉัน')
    scaffold({ name: 'x', dest, templateDir: root, force: true })
    expect(readFileSync(join(dest, 'README.md'), 'utf8')).toBe('ของฉัน')
    expect(existsSync(join(dest, 'index.tsx'))).toBe(true)
  })

  it('rewritePackageJson / writeProjectReadme', () => {
    const d = tmp()
    writeFileSync(join(d, 'package.json'), JSON.stringify({ name: 'old', scripts: { dev: 'x', create: 'y' }, 'bun-create': { postinstall: [] } }))
    writeFileSync(join(d, 'README.md'), '# เอกสาร framework เดิม')
    rewritePackageJson(d, 'ชื่อ แปลก')
    expect(JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).name).toBe('kitsune-app')

    writeProjectReadme(d, 'my-app', ['auth', 'cms'], false)
    expect(readFileSync(join(d, 'docs', 'FRAMEWORK.md'), 'utf8')).toBe('# เอกสาร framework เดิม')
    const readme = readFileSync(join(d, 'README.md'), 'utf8')
    expect(readme).toContain('# my-app')
    expect(readme).toContain('- `auth`')
    expect(readme).not.toContain('/examples')
    writeProjectReadme(d, 'my-app', [], true)
    expect(readFileSync(join(d, 'README.md'), 'utf8')).toContain('/examples')
  })

  it('templateRoot: มี template/ ข้างตัวสร้าง (แพ็กเกจ) ใช้อันนั้น ไม่งั้นใช้โปรเจกต์นี้', () => {
    const pkgDir = tmp()
    mkdirSync(join(pkgDir, 'template'))
    writeFileSync(join(pkgDir, 'template', 'package.json'), '{}')
    expect(templateRoot(pkgDir)).toBe(join(pkgDir, 'template'))
    expect(templateRoot(join(root, 'scripts'))).toBe(root)
  })
})

describe('main (ทั้งขั้นตอน)', () => {
  it('--preset blank: สร้าง → เลือกฟีเจอร์ → README ถูกต้อง (ไม่ติดตั้ง/ไม่ git)', async () => {
    const dest = join(tmp(), 'blank-app')
    const code = await quiet(() => main([dest, '--preset', 'blank', '--no-install', '--no-git']))
    expect(code).toBe(0)
    expect(JSON.parse(readFileSync(join(dest, '.kitsune.json'), 'utf8'))).toMatchObject({ installed: [], examples: false })
    expect(existsSync(join(dest, 'src/pages/examples'))).toBe(false)
    expect(readFileSync(join(dest, 'src/pages/index.tsx'), 'utf8')).toContain('โปรเจกต์ใหม่ของคุณพร้อมแล้ว')
    expect(readFileSync(join(dest, 'README.md'), 'utf8')).toContain('# blank-app')
    expect(existsSync(join(dest, 'docs/FRAMEWORK.md'))).toBe(true)
    expect(existsSync(join(dest, '.git'))).toBe(false)
  }, 60_000)

  it('--features cms: เพิ่ม auth ให้เอง · ไฟล์ฟีเจอร์ถูกคัดลอก · README แสดงรายการ', async () => {
    const dest = join(tmp(), 'cms-app')
    expect(await quiet(() => main([dest, '--features', 'cms', '--no-examples', '--no-install', '--no-git']))).toBe(0)
    expect(JSON.parse(readFileSync(join(dest, '.kitsune.json'), 'utf8')).installed).toEqual(['auth', 'cms'])
    expect(existsSync(join(dest, 'src/lib/cms.ts'))).toBe(true)
    expect(existsSync(join(dest, 'src/lib/auth.ts'))).toBe(true)
    const readme = readFileSync(join(dest, 'README.md'), 'utf8')
    expect(readme).toContain('- `auth`')
    expect(readme).toContain('- `cms`')
  }, 60_000)

  it('--no-setup: เก็บต้นแบบเต็มไว้ (รัน setup ทีหลังได้)', async () => {
    const dest = join(tmp(), 'full-copy')
    expect(await quiet(() => main([dest, '--no-setup', '--no-install', '--no-git']))).toBe(0)
    expect(existsSync(join(dest, '.kitsune.json'))).toBe(false)
    expect(existsSync(join(dest, 'src/pages/examples'))).toBe(true)
    expect(existsSync(join(dest, 'features/cms/feature.json'))).toBe(true)
  }, 60_000)

  it('ผิดพลาดได้ exit code 1: ไม่ระบุชื่อ (ไม่มี terminal) · ชื่อผิด · ชื่อซ้ำกับโฟลเดอร์ที่ไม่ว่าง', async () => {
    const err = console.error
    console.error = () => {}
    try {
      expect(await quiet(() => main(['--yes']))).toBe(1)
      expect(await quiet(() => main([join(tmp(), 'Bad Name'), '--no-install']))).toBe(1)
      const used = tmp()
      writeFileSync(join(used, 'x'), '')
      expect(await quiet(() => main([used, '--no-install']))).toBe(1)
    } finally {
      console.error = err
    }
  })

  it('--help คืน 0', async () => {
    expect(await quiet(() => main(['--help']))).toBe(0)
  })
})

describe('ช่องถามชื่อ (text prompt)', () => {
  async function drive<T>(run: () => Promise<T>, keys: { str?: string; name: string }[]): Promise<T> {
    const stdin = process.stdin as any
    const realRaw = stdin.setRawMode
    const realWrite = process.stdout.write
    stdin.setRawMode = () => stdin
    stdin.isRaw = false
    ;(process.stdout as any).write = () => true
    try {
      const pending = run()
      await Bun.sleep(5)
      for (const k of keys) stdin.emit('keypress', k.str, { name: k.name })
      return await pending
    } finally {
      stdin.setRawMode = realRaw
      ;(process.stdout as any).write = realWrite
    }
  }

  it('พิมพ์/ลบตัวอักษร · enter ว่าง = ค่าเริ่มต้น · ผิดกติกาแล้วถามใหม่จนถูก', async () => {
    const { text } = await import('../scripts/setup/prompt')
    const chars = (s: string) => [...s].map((c) => ({ str: c, name: c }))
    expect(await drive(() => text('ชื่อ', 'default-name'), [{ name: 'return' }])).toBe('default-name')
    expect(await drive(() => text('ชื่อ', 'x'), [...chars('abcd'), { name: 'backspace' }, { name: 'return' }])).toBe('abc')
    // ใส่ตัวพิมพ์ใหญ่ก่อน (ผิด) → ลบแล้วพิมพ์ใหม่ → ผ่าน
    expect(await drive(() => text('ชื่อ', 'x', (v) => validateName(v)), [...chars('Bad'), { name: 'return' }, { name: 'backspace' }, { name: 'backspace' }, { name: 'backspace' }, ...chars('good'), { name: 'return' }])).toBe('good')
  })
})
