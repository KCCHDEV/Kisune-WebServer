// GET /tchat — TChat ห้องแชตสาธารณะ (ต้อง login)
import type { RouteContext } from '@core/route'
import { StudioLayout } from '@components'
import { getCurrentUser } from '../lib/auth'

export default function TChat({ request }: RouteContext) {
  const user = getCurrentUser(request)
  if (!user) {
    return (
      <StudioLayout title="TChat — Yurachi Studio" description="สร้างห้อง พูดคุย และแชร์รูปภาพกับวิดีโอ">
        <main class="mx-auto max-w-xl px-5 py-20">
          <a href="/#projects" class="text-sm text-dim">← Tools / Projects</a>
          <h1 class="mt-10 text-4xl">TChat</h1>
          <p class="mt-4 text-dim">สร้างห้องและคุยกับคนอื่นด้วยบัญชี Yurachi Studio ของคุณ</p>
          <a href="/login" class="mt-8 inline-block rounded-xl bg-mint px-6 py-3 text-on-accent">เข้าสู่ระบบเพื่อแชต</a>
        </main>
      </StudioLayout>
    )
  }
  return (
    <StudioLayout bar={false} title="TChat — Yurachi Studio" description="สร้างห้อง พูดคุย และแชร์รูปภาพกับวิดีโอ">
      <main class="flex h-dvh flex-col overflow-hidden bg-ink" data-tchat>
        <header class="flex h-14 shrink-0 items-center justify-between border-b border-hair px-4">
          <div class="flex items-center gap-4">
            <a href="/#projects" class="text-xs text-dim">← Studio</a>
            <h1 class="font-mono text-lg text-mint">TChat</h1>
          </div>
          <a href="/profile" class="max-w-40 truncate text-xs text-dim" safe>{user.name}</a>
        </header>
        <p role="alert" data-error hidden class="mx-4 mt-3 rounded-lg bg-red-400/10 p-3 text-xs text-danger"></p>
        <div class="flex min-h-0 flex-1">
          <aside data-sidebar class="flex w-full shrink-0 flex-col border-r border-hair bg-ink-2 p-4 sm:flex sm:w-64">
            <p class="mb-4 text-xs text-dim">ห้องสาธารณะ · สมาชิกทุกคนเข้าร่วมได้</p>
            <div data-create></div>
            <label class="mb-4 block">
              <span class="sr-only">ค้นหาห้องหรือเจ้าของ</span>
              <input data-room-search placeholder="ค้นหาห้องหรือเจ้าของ…" class="w-full min-w-0 rounded-lg border border-hair bg-ink p-3 text-sm" />
            </label>
            <ul data-rooms class="min-h-0 flex-1 space-y-1 overflow-y-auto"></ul>
            <p data-rooms-note class="text-xs text-faint"></p>
          </aside>
          <section data-panel-wrap class="hidden min-w-0 flex-1 flex-col sm:flex">
            <div class="flex min-h-14 shrink-0 items-center gap-3 border-b border-hair px-4">
              <button type="button" data-show-sidebar class="text-sm text-mint sm:hidden">☰ ห้อง</button>
              <div class="min-w-0">
                <h2 class="truncate text-sm" data-room-title>เลือกห้องเพื่อเริ่มคุย</h2>
                <p class="truncate text-[10px] text-dim" data-room-owner></p>
              </div>
              <span class="ml-auto shrink-0 text-xs text-faint" data-room-members></span>
            </div>
            <div data-panel class="flex min-h-0 flex-1 flex-col"></div>
          </section>
        </div>
      </main>
      <script src="/public/js/tchat.js" defer></script>
    </StudioLayout>
  )
}
