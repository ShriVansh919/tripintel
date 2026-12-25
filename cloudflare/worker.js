// The entry on Cloudflare. There is no disk there, so the city data travels inside and is prepared once, while the program starts.
import aliases from '../src/data/aliases.json'
import countries from '../src/data/countries.json'
import places from '../src/data/places.json'
import sights from '../src/data/sights.json'
import { prepare } from '../src/lib/server/atlas.ts'
import pulls from './pulls.json'

prepare({ 'aliases.json': aliases, 'countries.json': countries, 'places.json': places, 'sights.json': sights }, pulls)

export { default } from '../.open-next/worker.js'
