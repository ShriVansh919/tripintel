# TripIntel

**Live: https://tripintel.vercel.app**

Describe a trip in your own words and get a route on a 3D globe: days filled with real sights, ways to travel between cities, places to stay, and a total you can compare with your budget. Change anything, save it in your browser, or share it as a link.

    npm install
    npm run dev
    npm test

`.env.local` needs `AI_BASE_URL`, `AI_API_KEY` and `AI_MODEL` (any OpenAI-style API). The sample trips work without them.

## How it works

1. One AI call turns the sentence into an outline: cities, nights, people, dates, budget. It never sees or writes a price.
2. `src/lib/server/compose.ts` checks every city against the map data. Anything it can't find is reported, not guessed.
3. Everything after that is plain code: `days.ts` groups sights by area, `rides.ts` compares ways to travel, `plan.ts` adds up the costs.
4. The trip lives in the browser. A shared link carries the whole trip in the part after `#`, which is never sent to the server.

**Prices are estimates.** They come from typical costs scaled by each country's price level, not from live offers. The links to Google Flights, Google Maps and Booking.com show real ones.

## Rebuilding the data

The files in `src/data` and `public/earth` are ready to use. To rebuild them, put the sources listed at the top of `scripts/build-data.py` in a folder, then run:

    python3 scripts/towns.py <folder>
    python3 scripts/stations.py <folder>
    python3 scripts/sights.py <folder>       # up to an hour, resumes where it stopped
    python3 scripts/build-data.py <folder>

`scripts/pinned.txt` holds places picked by hand, and `scripts/famous.txt` the sights that automatic rules would miss.

## Credits

- Cities, borders and coastlines: [Natural Earth](https://www.naturalearthdata.com) (public domain)
- Sights, stations and towns: [Wikidata](https://www.wikidata.org) (CC0), using which places have a [Wikivoyage](https://www.wikivoyage.org) page
- Sight photos and text: [Wikipedia](https://www.wikipedia.org) (CC BY-SA), loaded when a sight is opened
- Street map: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), data from [OpenStreetMap](https://www.openstreetmap.org/copyright)
- Airports: [OurAirports](https://ourairports.com) (public domain)
- Price levels: [World Bank](https://data.worldbank.org), PA.NUS.PPP and PA.NUS.FCRF (CC BY 4.0), combined into one level per country
- Exchange rates: European Central Bank, through [Frankfurter](https://frankfurter.dev)
- Weather: [Open-Meteo](https://open-meteo.com) (CC BY 4.0)
- Earth images: NASA-based textures shipped with [three-globe](https://github.com/vasturiano/three-globe)

## Licence

The code is under the [MIT licence](LICENSE). Data and images keep the licences listed above.
