# TripIntel

**[Open TripIntel](https://aerolink.shrivansh.workers.dev/gh-tripintel)**

Describe a trip in your own words and get a route on a 3D globe: days filled with real sights, ways to travel between cities, places to stay, and a total you can compare with your budget. Change anything, save it in your browser, or share it as a link.

- **A guide beside every plan.** A live Google Map that follows what you touch, and under it entry fees and hours, dishes and restaurants, parts of town, local transport, scams, weather through the year, visas, plugs, emergency numbers and a packing list.
- **Good this month.** Places at their best right now, one tap from a full trip.
- **Where can I go?** Enter a starting city, budget and nights, and the globe lights up the places you can afford.
- **Real trains.** Numbers and times from open timetables, a backup if your ticket doesn't confirm, and days planned around when you arrive.
- **Days with times.** Sights, lunch and places to eat nearby, closed days where the map knows them, and indoor ideas for rain.
- **Check my trip.** Searches the web for closures, festivals, fees and scams on your dates, each with its source.
- **Works offline.** Install it from the browser; trips you've opened stay available.

    npm install
    npm run dev
    npm test

`.env.local` needs `AI_BASE_URL`, `AI_API_KEY` and `AI_MODEL` (any OpenAI-style API). The sample trips work without them.

Optional: `TAVILY_API_KEY` switches on the live check, and `TRANSIT_CONTACT` adds a contact address to timetable requests, as [Transitous asks](https://transitous.org/api/). `WIKIMEDIA_CONTACT` does the same for Wikipedia's sister projects, which then allow more requests.

## How it works

1. One AI call turns the sentence into an outline: cities, nights, people, dates, budget. It never sees or writes a price.
2. `src/lib/server/compose.ts` checks every city against the map data. Anything it can't find is reported, not guessed.
3. Everything after that is plain code: `days.ts` groups sights by area, `rides.ts` compares ways to travel, `plan.ts` adds up the costs.
4. `check.ts` lets the AI summarise search results, then drops any finding with a number its source doesn't contain, or with dates outside the trip.
5. `voyage.ts` reads a city's Wikivoyage page. Places, fees and hours are copied as they are; the AI only shortens the long sections, and a tip with a number the page doesn't have is dropped.
6. The trip lives in the browser. A shared link carries the whole trip in the part after `#`, which is never sent to the server.

**Prices are estimates.** They come from typical costs scaled by each country's price level, not from live offers. The links to Google Flights and Booking.com show real ones. Entry fees come from Wikivoyage and can be a few years old.

**The Google map** is Google's own embedded page, so Google sees a visitor's IP address and what is being looked up once a trip is open. It needs no key, but Google doesn't document this form of it, so it could change.

## Putting it online

    npm run deploy     # Cloudflare Workers; keys are set once with: npx wrangler secret put <NAME>

Move `.env.local` away before deploying, or its keys get copied into the program.

## Rebuilding the data

The files in `src/data` and `public/earth` are ready to use. To rebuild them, put the sources listed at the top of `scripts/build-data.py` in a folder, then run:

    python3 scripts/towns.py <folder>
    python3 scripts/stations.py <folder>
    python3 scripts/sights.py <folder>       # up to an hour, resumes where it stopped
    python3 scripts/build-data.py <folder>
    python3 scripts/facts.py <folder>        # visas, plugs, money, emergency numbers
    python3 scripts/seasons.py <folder>      # typical weather, about 8 minutes

`scripts/pinned.txt` holds places picked by hand, and `scripts/famous.txt` the sights that automatic rules would miss.

## Credits

- Cities, borders and coastlines: [Natural Earth](https://www.naturalearthdata.com) (public domain)
- Sights, stations and towns: [Wikidata](https://www.wikidata.org) (CC0), using which places have a [Wikivoyage](https://www.wikivoyage.org) page
- Sight text: [Wikipedia](https://www.wikipedia.org) (CC BY-SA), loaded when a sight is opened
- Photos: [Wikimedia Commons](https://commons.wikimedia.org), each under its own licence
- City and country guides: [Wikivoyage](https://www.wikivoyage.org) (CC BY-SA 4.0), shortened
- Maps and Street View: Google Maps
- Visa rules: [Passport Index dataset](https://github.com/ilyankou/passport-index-dataset) (MIT)
- Train times: [Transitous](https://transitous.org/sources/), for open and non-commercial projects
- Opening hours and places to eat: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, through Overpass
- Web search: [Tavily](https://tavily.com)
- Airports: [OurAirports](https://ourairports.com) (public domain)
- Price levels: [World Bank](https://data.worldbank.org), PA.NUS.PPP and PA.NUS.FCRF (CC BY 4.0), combined into one level per country
- Exchange rates: European Central Bank, through [Frankfurter](https://frankfurter.dev)
- Weather, climate and air quality: [Open-Meteo](https://open-meteo.com) (CC BY 4.0)
- Earth images: NASA-based textures shipped with [three-globe](https://github.com/vasturiano/three-globe)

## Licence

The code is under the [MIT licence](LICENSE). Data and images keep the licences listed above.
