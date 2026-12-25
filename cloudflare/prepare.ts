// Works out the most attractive places before going online, because Cloudflare's free plan gives a request very little time.
import { writeFileSync } from 'node:fs'
import { savePulls } from '../src/lib/server/atlas.ts'

writeFileSync(new URL('./pulls.json', import.meta.url), JSON.stringify(savePulls()))
