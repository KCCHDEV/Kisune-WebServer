// GET /files — ฝากไฟล์ฟรี
import type { RouteContext } from '@core/route'
import { StudioLayout } from '@components'
import { getCurrentUser } from '../../lib/auth'
import { FILE_TIERS } from '../../lib/file-policy'

export default function Files({ request }: RouteContext) {
  return (
    <StudioLayout user={getCurrentUser(request)} title="ฝากไฟล์ฟรี — Yurachi Studio">
      <main class="mx-auto min-h-dvh max-w-6xl px-gutter py-10 sm:py-16">
        <a href="/#projects" class="text-sm text-dim">← Yurachi Studio</a>
        <p class="mt-12 font-mono text-xs tracking-widest text-mint">STUDIO / FILE DROP</p>
        <h1 class="mt-4 text-4xl font-medium tracking-tight">ฝากไฟล์ฟรี</h1>
        <p class="mt-4 text-sm leading-7 text-dim">
          อัปโหลดแล้วแชร์ลิงก์ได้เลย สูงสุด 512 MB ต่อไฟล์<br />เก็บได้นานสูงสุด 3 เดือนตามขนาดไฟล์
        </p>

        <div class="mt-9 grid gap-7 lg:grid-cols-[1.2fr_.8fr]">
          <section class="rounded-2xl border border-hair bg-panel p-6 sm:p-8" data-uploader>
            <input type="file" class="sr-only" aria-label="เลือกไฟล์เพื่อฝาก" data-input />
            <button
              type="button"
              data-drop
              class="flex min-h-56 w-full flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-blue/35 bg-blue/5 px-6 text-center transition-colors hover:border-mint/60 disabled:opacity-60"
            >
              <span aria-hidden="true" class="text-3xl text-blue">↑</span>
              <span class="max-w-full break-all text-lg" data-file-name>ลากไฟล์มาวาง หรือกดเลือกไฟล์</span>
              <span class="text-xs leading-6 text-dim" data-file-meta>ฟรี · สูงสุด 512 MB ต่อไฟล์ · แชร์ด้วยลิงก์</span>
            </button>
            <div class="mt-5 flex items-center gap-3" data-actions hidden>
              <button type="button" data-upload class="flex-1 rounded-xl border border-mint/40 bg-mint/15 px-5 py-3 text-sm text-mint disabled:opacity-50">อัปโหลดไฟล์</button>
              <button type="button" data-cancel hidden class="px-3 py-3 text-sm text-dim">ยกเลิก</button>
            </div>
            <progress max="100" value="0" aria-label="ความคืบหน้าการอัปโหลด" data-progress hidden class="mt-4 h-1.5 w-full accent-emerald-300"></progress>
            <p role="alert" data-error hidden class="mt-5 text-sm text-pink"></p>
            <div class="mt-6 space-y-4" role="status" data-result hidden>
              <p class="text-mint">ฝากไฟล์เรียบร้อยแล้ว</p>
              <p class="break-words text-sm text-dim" data-result-file></p>
              <p class="text-xs text-dim" data-result-expiry></p>
              <label class="block text-xs text-dim">
                ลิงก์แชร์
                <input readonly data-link class="mt-2 w-full rounded-xl border border-hair bg-ink p-3 text-xs text-text" />
              </label>
              <div class="flex gap-4">
                <button type="button" data-copy class="text-sm text-mint">คัดลอกลิงก์</button>
                <a href="#" data-open class="text-sm text-blue">เปิดหน้าดาวน์โหลด ↗</a>
              </div>
            </div>
            <p class="mt-6 text-xs leading-6 text-faint">ใครที่มีลิงก์สามารถดาวน์โหลดได้ เก็บลิงก์ไว้และแชร์เฉพาะกับคนที่คุณต้องการ</p>
          </section>

          <aside class="rounded-2xl border border-hair bg-panel p-6 sm:p-8">
            <h2 class="text-lg">ไฟล์ยิ่งเล็ก ยิ่งเก็บได้นาน</h2>
            <p class="mt-3 text-sm leading-7 text-dim">กำหนดอายุอัตโนมัติตามขนาด ไฟล์หมดอายุจะดาวน์โหลดไม่ได้และถูกลบออกจากพื้นที่จัดเก็บ</p>
            <table class="mt-6 w-full text-left text-sm">
              <thead>
                <tr class="border-b border-hair text-faint">
                  <th class="pb-3 font-normal">ขนาดไฟล์</th>
                  <th class="pb-3 text-right font-normal">อายุเก็บ</th>
                </tr>
              </thead>
              <tbody>
                {FILE_TIERS.map((tier, index) => (
                  <tr class="border-b border-hair-soft">
                    <td class="py-4" safe>
                      {index ? `มากกว่า ${FILE_TIERS[index - 1].maxMB}–${tier.maxMB}` : `ไม่เกิน ${tier.maxMB}`} MB
                    </td>
                    <td class="py-4 text-right text-mint" safe>{tier.label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </aside>
        </div>
      </main>
      <script src="/public/js/files.js" defer></script>
    </StudioLayout>
  )
}
