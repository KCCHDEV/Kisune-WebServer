/** path จริงของไฟล์ในโปรเจกต์ (rel = path จากรากโปรเจกต์ เช่น 'public/style.css') */
import { join } from 'node:path'

export const projectFile = (rel: string) => join(process.cwd(), rel.replace(/\\/g, '/').replace(/^\.?\//, ''))
