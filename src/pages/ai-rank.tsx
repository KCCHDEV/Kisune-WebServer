// GET /ai-rank — AI Rank by User
import type { SafeHtml } from '@core/jsx'
import type { RouteContext } from '@core/route'
import { StudioLayout } from '@components'
import { getCurrentUser } from '../lib/auth'
import { importedAt, leaderboard } from '../lib/ai-rank'
import { jsonForScript } from '../lib/studio'

export default function AiRank({ request }: RouteContext) {
  const user = getCurrentUser(request)
  const data = { models: leaderboard(user?.id), signedIn: !!user, importedAt }
  return (
    <StudioLayout user={user} title="AI Rank by User — Yurachi Studio" description="จัดอันดับโมเดล AI ด้วยคะแนน 1–5 ดาวจากผู้ใช้งาน">
      <main class="relative mx-auto min-h-dvh max-w-[1440px] px-4 py-5 sm:px-6 sm:py-8 lg:px-10">
        <nav class="mb-7 flex flex-wrap justify-between gap-4 text-sm text-dim">
          <a href="/#projects">← Tools / Projects</a>
          <div class="flex gap-5">
            <a href={user ? '/profile' : '/login'}>{user ? <span safe>{user.name}</span> : 'เข้าสู่ระบบ'}</a>
          </div>
        </nav>
        <p class="mb-3 font-mono text-[10px] tracking-[.2em] text-mint">COMMUNITY / AI LEADERBOARD</p>
        <h1 class="text-3xl font-medium tracking-tight sm:text-4xl lg:text-5xl">
          AI Rank <span class="text-blue">by User</span>
        </h1>
        <p class="mt-3 max-w-2xl text-sm leading-6 text-dim">ให้ดาวจากประสบการณ์จริง แล้วร่วมจัดอันดับโมเดลที่ช่วยคุณได้ดีที่สุด</p>
        <div id="ai-rank"></div>
        <script type="application/json" id="ai-rank-data">{jsonForScript(data) as SafeHtml /* jsonForScript แปลง < เป็น < แล้ว */}</script>
      </main>
      <script src="/public/js/ai-rank.js" defer></script>
    </StudioLayout>
  )
}
