// หน้า 404 (ไฟล์ที่ขึ้นต้นด้วย _ ไม่ถูกทำเป็น route — index.tsx เรียกใช้เอง)
import { StudioLayout } from '@components'

export default function NotFound() {
  return (
    <StudioLayout title="ไม่พบหน้า — Yurachi Studio">
      <main class="relative mx-auto grid min-h-[calc(100dvh-60px)] max-w-3xl place-items-center px-gutter py-20 text-center">
        <div>
          <p class="font-mono text-xs tracking-[.3em] text-pink">ERROR / SIGNAL LOST</p>
          <p class="ef-title mt-4 text-[clamp(5rem,20vw,11rem)] text-blue">404</p>
          <h1 class="ef-title mt-2 text-2xl uppercase">ไม่พบหน้าที่ต้องการ</h1>
          <p class="mt-3 text-sm text-dim">ลิงก์อาจผิด หรือหน้านี้ถูกย้ายไปแล้ว</p>
          <a href="/" class="ef-btn ef-btn-primary mt-8">กลับหน้าแรก <span class="arrow" aria-hidden="true">→</span></a>
        </div>
      </main>
    </StudioLayout>
  )
}
