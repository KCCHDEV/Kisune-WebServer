// GET /   — หน้าแรก Yurachi Studio ("Field terminal" — อิงต้นแบบ endfield-welcome.html)
import {
  StudioLayout,
  HomeHero,
  HomeTicker,
  HomeWorks,
  HomeProcess,
  HomeServices,
  HomeBoard,
  HomeSupporters,
  HomeContact,
} from '@components'
import type { RouteContext } from '@core/route'
import { asset } from '../lib/asset'
import { getCurrentUser } from '../lib/auth'
import { listNotes } from '../lib/notes'
import { listConfirmedDonations, projects } from '../lib/studio'

export default async function Home({ request }: RouteContext) {
  const supporters = listConfirmedDonations()
  const notes = await listNotes().catch(() => [])
  return (
    <StudioLayout user={getCurrentUser(request)}>
      <main id="main" tabindex="-1">
        <HomeHero works={projects.length} supporters={supporters.length} open={notes.length} />
        <HomeTicker notes={notes} />
        <HomeWorks projects={projects} />
        <HomeProcess />
        <HomeServices />
        <HomeBoard notes={notes} />
        <HomeSupporters supporters={supporters} />
        <HomeContact />
      </main>
      <script src={asset('/public/js/problem-feed.js')} defer></script>
    </StudioLayout>
  )
}
