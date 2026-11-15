// GET /files/:id — หน้าดาวน์โหลดไฟล์ที่แชร์ด้วยลิงก์
import type { RouteContext } from '@core/route'
import { StudioLayout } from '@components'
import { getCurrentUser } from '../../lib/auth'
import { formatFileSize } from '../../lib/file-policy'
import { findFile } from '../../lib/file-store'

const expiry = new Intl.DateTimeFormat('th-TH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Bangkok' })

export default function Download({ params, request }: RouteContext) {
  const file = findFile(params.id)
  return (
    <StudioLayout user={getCurrentUser(request)} title="ดาวน์โหลดไฟล์ — Yurachi Studio">
      <main class="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-gutter py-16">
        <a href="/files" class="mb-10 text-sm text-dim">← ฝากไฟล์ฟรี</a>
        {file ? (
          <section class="rounded-2xl border border-hair bg-panel p-8">
            <p class="mb-4 font-mono text-xs text-mint">FILE DROP</p>
            <h1 class="break-words text-2xl font-medium" safe>{file.name}</h1>
            <p class="mt-4 text-sm text-dim" safe>{formatFileSize(file.size)}</p>
            <p class="mt-3 text-xs leading-6 text-dim" safe>หมดอายุ {expiry.format(new Date(file.expiresAt))}</p>
            <a href={`/api/files/${file.id}`} hx-boost="false" download="" class="mt-7 block rounded-xl border border-mint/40 bg-mint/15 px-5 py-3 text-center text-sm text-mint">
              ดาวน์โหลดไฟล์ ↓
            </a>
          </section>
        ) : (
          <section>
            <h1 class="text-2xl">ไฟล์นี้ไม่พร้อมใช้งาน</h1>
            <p class="mt-4 text-sm text-dim">ไฟล์อาจหมดอายุแล้ว หรือลิงก์ไม่ถูกต้อง</p>
          </section>
        )}
      </main>
    </StudioLayout>
  )
}
