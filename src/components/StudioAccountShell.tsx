import { type PropsWithChildren } from '@core/jsx'
import type { UserProfile } from '../lib/auth'
import StudioLayout from './StudioLayout'

export default function StudioAccountShell({ title, user, children }: PropsWithChildren<{ title: string; user?: UserProfile | null }>) {
  return (
    <StudioLayout title={title} user={user}>
      <main class="relative isolate min-h-[calc(100dvh-60px)] overflow-hidden px-gutter py-10 sm:py-14">
        <div class="ef-hero-grid -z-10 opacity-60" aria-hidden="true"></div>
        <div class="mx-auto max-w-2xl">
          <a href="/" class="inline-flex items-center gap-3 text-sm text-dim transition-colors hover:text-text">
            <img src="/images/yurachi-logo.png" alt="" width="40" height="40" class="size-10 shrink-0 object-contain" />
            Yurachi Studio <span aria-hidden="true"> / </span> กลับหน้าหลัก
          </a>
          {children}
          <p class="mt-8 text-center font-mono text-[11px] tracking-[.2em] text-faint uppercase">Yurachi Studio / Member space</p>
        </div>
      </main>
      <script src="/public/js/account.js" defer></script>
    </StudioLayout>
  )
}
