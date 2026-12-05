// ฟอร์มบทความ + ตัวช่วยบันทึก (ใช้ทั้งสร้างใหม่และแก้ไข) — ไฟล์ขึ้นต้นด้วย _ จึงไม่เป็น route
import { Button, MarkdownEditor } from '@components'
import { media, POST_CATEGORIES, type Post } from '../../../lib/cms'
import { FILE_NAME, saveImages } from '../../../lib/uploads'

export function PostForm({ post }: { post?: Post }) {
  const files = media.all()
  return (
    <form class="form lform" hx-post={post ? `/admin/posts/${post.id}` : '/admin/posts/new'} hx-encoding="multipart/form-data" hx-target="#form-result">
      <label class="span-all">
        <span>หัวข้อ *</span>
        <input name="title" required maxlength="200" value={post?.title ?? ''} />
      </label>
      <label>
        <span>slug (URL: /news/…) — เว้นว่างเพื่อสร้างจากหัวข้อ</span>
        <input name="slug" maxlength="80" value={post?.slug ?? ''} />
      </label>
      <label>
        <span>หมวดหมู่</span>
        <select name="category">
          {POST_CATEGORIES.map((c) => (
            <option value={c} selected={c === post?.category}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label class="span-all">
        <span>คำโปรย (แสดงในการ์ดและผลค้นหา Google)</span>
        <input name="excerpt" maxlength="300" value={post?.excerpt ?? ''} />
      </label>
      <label>
        <span>รูปปก: เลือกจากคลังสื่อ</span>
        <select name="cover">
          <option value="">— ไม่มีรูปปก —</option>
          {files.map((f) => (
            <option value={f.file} selected={f.file === post?.cover} safe>
              {f.name || f.file}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>หรืออัปโหลดรูปปกใหม่ (JPG / PNG / WebP ≤ 5 MB)</span>
        <input type="file" name="cover_file" accept="image/jpeg,image/png,image/webp" />
      </label>
      {post?.cover ? <img class="cover-preview span-all" src={`/uploads/${post.cover}`} alt="รูปปกปัจจุบัน" /> : ''}
      <div class="checks span-all">
        <label class="check">
          <input type="checkbox" name="published" checked={!!post?.published} /> เผยแพร่ (ไม่ติ๊ก = ฉบับร่าง)
        </label>
      </div>
      <MarkdownEditor value={post?.body ?? ''} />
      <div class="span-all form-actions">
        <Button type="submit">{post ? 'บันทึก' : 'สร้างบทความ'}</Button>
        {post ? (
          <a class="btn btn-outline" href={`/news/${encodeURIComponent(post.slug)}`} target="_blank" hx-boost="false">
            ดูหน้าเว็บ ↗
          </a>
        ) : (
          ''
        )}
        <div id="form-result" class="result-area"></div>
      </div>
    </form>
  )
}

/** รูปปก: ไฟล์ที่อัปโหลดใหม่ (เพิ่มเข้าคลังสื่อด้วย) หรือไฟล์ที่เลือกจากคลังสื่อ */
export async function resolveCover(selected: string | undefined, upload: File | undefined, userId: number): Promise<string> {
  if (upload && upload.size) {
    const [file] = await saveImages([upload], 1)
    if (file) {
      media.add(file, upload.name, upload.size, userId)
      return file
    }
  }
  return selected && FILE_NAME.test(selected) ? selected : ''
}
