"""Builds the files in src/data and public/earth from open data.

Usage: build-data.py <sources>

<sources> holds:
  places.json      Natural Earth ne_10m_populated_places_simple.geojson (public domain)
  airports.csv     OurAirports (public domain)
  levels.json      price level per country, from World Bank PA.NUS.PPP / PA.NUS.FCRF (CC BY 4.0)
  travel.json      places with a Wikivoyage page, from scripts/towns.py (Wikidata, CC0)
  stations.json    railway stations, from scripts/stations.py (Wikidata, CC0)
  sights.csv, types.json   sights and what they are, from scripts/sights.py (Wikidata, CC0)
  land-50m.json, land-10m.json   world-atlas (Natural Earth, public domain)
  earth-night.jpg, earth-topology.png   NASA-based images shipped with three-globe
"""
import csv, json, math, re, sys, unicodedata
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np

from kinds import DOUBTFUL, KINDS

src = Path(sys.argv[1])
root = Path(__file__).resolve().parent.parent
# Letters that have no accent to strip. src/lib/server/atlas.ts does the same.
LETTERS = str.maketrans({'ø': 'o', 'đ': 'd', 'ð': 'd', 'ł': 'l', 'ı': 'i', 'ħ': 'h', 'ə': 'a', 'æ': 'ae', 'œ': 'oe', 'ß': 'ss', 'þ': 'th'})
plain = lambda s: re.sub('[^a-z]', '', unicodedata.normalize('NFD', s.lower()).translate(LETTERS))

def readable(name):
    """Vietnamese spelling needs letters our typeface doesn't have, so those names lose their accents, as on most signs abroad."""
    if not re.search('[\u1e00-\u1eff]', name): return name
    return re.sub('[\u0300-\u036f]', '', unicodedata.normalize('NFD', name)).translate(str.maketrans('đĐ', 'dD'))

def km(a, b, c, d):
    a, b, c, d = map(math.radians, (a, b, c, d))
    h = math.sin((c - a) / 2) ** 2 + math.cos(a) * math.cos(c) * math.sin((d - b) / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(h)))

def save(path, data):
    (root / path).write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
    print(f'{path}: {(root / path).stat().st_size // 1024} KB')

# ---- Cities ----------------------------------------------------------------

COUNTRY_NAMES = {
    'United States of America': 'United States', 'Hong Kong S.A.R.': 'Hong Kong', 'Macau S.A.R': 'Macau', 'Macao S.A.R': 'Macau',
    'United Republic of Tanzania': 'Tanzania', 'Republic of Serbia': 'Serbia', 'Federated States of Micronesia': 'Micronesia',
    'Congo (Kinshasa)': 'DR Congo', 'Democratic Republic of the Congo': 'DR Congo', 'Congo (Brazzaville)': 'Congo', 'Republic of the Congo': 'Congo', 'The Bahamas': 'Bahamas', 'East Timor': 'Timor-Leste',
    'Necw Zealand': 'New Zealand', "People's Republic of China": 'China', 'Republic of Ireland': 'Ireland', 'Czech Republic': 'Czechia', 'Vatican City': 'Vatican', 'Aland': 'Finland',
    'Kingdom of Denmark': 'Denmark', 'Kingdom of the Netherlands': 'Netherlands', 'Svalbard and Jan Mayen Islands': 'Norway', 'Svalbard': 'Norway', 'State of Palestine': 'Palestine',
}
ALIASES = {  # What people type -> the city it means
    'Goreme': 'Cappadocia', 'Aguas Calientes, Peru': 'Machu Picchu|Machupicchu', 'Ha Long': 'Halong|Ha Long Bay|Halong Bay', 'Madikeri': 'Coorg|Kodagu', 'Kalpetta': 'Wayanad', 'Puducherry': 'Pondicherry',
    'Mamallapuram': 'Mahabalipuram', 'Mysore': 'Mysuru', 'Visakhapatnam': 'Vizag', 'Port Blair': 'Andaman|Andaman Islands', 'Srinagar': 'Kashmir', 'Kaza': 'Spiti|Spiti Valley', 'Bangalore': 'Bengaluru',
    'Delhi': 'New Delhi|Dilli', 'Mumbai': 'Bombay', 'Kolkata': 'Calcutta', 'Chennai': 'Madras', 'Kochi': 'Cochin|Ernakulam', 'Varanasi': 'Banaras|Benares|Kashi', 'Prayagraj': 'Allahabad', 'Alleppey': 'Alappuzha',
    'Shimla': 'Simla', 'Leh': 'Ladakh', 'Agra': 'Taj Mahal', 'Ramnagar': 'Jim Corbett|Jim Corbett National Park|Corbett', 'Sawai Madhopur': 'Ranthambore', 'Bhuj': 'Kutch|Rann of Kutch', 'Katra': 'Vaishno Devi',
    'Kevadia': 'Statue of Unity', 'Thiruvananthapuram': 'Trivandrum', 'Havelock Island': 'Havelock|Swaraj Dweep', 'McLeod Ganj': 'Mcleodganj', 'Panaji': 'Panjim', 'Chikmagalur': 'Chikkamagaluru', 'Mangalore': 'Mangaluru',
    'Ko Samui': 'Koh Samui|Samui', 'Ko Phi Phi': 'Phi Phi|Phi Phi Islands|Koh Phi Phi', 'Ko Tao': 'Koh Tao', 'Mataram': 'Lombok', 'Labuan Bajo': 'Komodo|Flores', 'Gili Trawangan': 'Gili Islands|Gili', 'George Town': 'Penang',
    'Fujikawaguchiko': 'Mount Fuji|Kawaguchiko|Mt Fuji', 'Naha': 'Okinawa', 'Kalabaka': 'Meteora|Kalambaka', 'Monterosso al Mare': 'Cinque Terre', 'Easter Island': 'Hanga Roa|Rapa Nui', 'Kavaratti': 'Lakshadweep', 'Tagbilaran': 'Bohol', 'Nubra Valley': 'Nubra|Diskit|Hunder', 'Pangong Tso': 'Pangong|Pangong Lake', 'Mount Bromo': 'Bromo', 'Noosa': 'Noosa Heads', 'Alibag': 'Alibaug', 'Patan': 'Lalitpur', 'Neil Island': 'Shaheed Dweep', 'Miyajima': 'Itsukushima', 'Amalfi': 'Amalfi Coast', 'Yulara': 'Uluru|Ayers Rock',
    'Rio de Janeiro': 'Rio', 'New York': 'New York City|NYC|Manhattan', 'Los Angeles': 'LA', 'Las Vegas': 'Vegas', 'San Francisco': 'SF', 'Washington, D.C.': 'Washington|Washington DC', 'Ho Chi Minh City': 'Saigon',
    'Palma': 'Mallorca|Majorca|Palma de Mallorca', 'Santa Cruz de Tenerife': 'Tenerife', 'Heraklion': 'Crete|Iraklio', 'Funchal': 'Madeira', 'Ponta Delgada': 'Azores', 'Male, Maldives': 'Maldives', 'Port Louis': 'Mauritius',
    'Nadi': 'Fiji', 'Vaitape': 'Bora Bora', 'Honolulu': 'Hawaii|Oahu|Waikiki', 'Lahaina': 'Maui', 'Rovaniemi': 'Lapland', 'Svolvaer': 'Lofoten|Lofoten Islands', 'Portree': 'Isle of Skye|Skye', 'Windermere': 'Lake District',
    'Narok': 'Masai Mara|Maasai Mara', 'Arusha': 'Serengeti|Ngorongoro', 'Moshi': 'Kilimanjaro|Mount Kilimanjaro', 'El Calafate': 'Patagonia', 'Puerto Iguazu': 'Iguazu Falls|Iguazu', 'Merzouga': 'Sahara',
    'Krakow': 'Cracow', 'Kyiv': 'Kiev', 'Yangon': 'Rangoon', 'Cusco': 'Cuzco', 'Marrakech': 'Marrakesh', 'Belgaum': 'Belagavi', 'Hubli': 'Hubballi', 'Quebec City': 'Quebec', 'Bruges': 'Brugge', 'Reykjavik': 'Iceland', 'Singapore': 'Sentosa',
    'Himeji': 'Himeji Castle', 'Chamonix': 'Chamonix-Mont-Blanc|Mont Blanc', 'Jeju': 'Jeju Island|Jeju City', 'Hvar': 'Hvar Town', 'Santorini': 'Oia|Fira|Thira', 'Zanzibar': 'Stone Town', 'Tanah Rata': 'Cameron Highlands', 'Banff': 'Banff National Park',
}
RENAMED = {  # Natural Earth spelling -> the usual English one
    'Allahabad': 'Prayagraj', 'Kobenhavn': 'Copenhagen', 'Goteborg': 'Gothenburg', 'Antwerpen': 'Antwerp', 'Makkah': 'Mecca', 'Tel Aviv-Yafo': 'Tel Aviv', 'Al Jizah': 'Giza', 'Fez': 'Fes', 'Vishakhapatnam': 'Visakhapatnam',
    'Bengaluru': 'Bangalore', 'Simla': 'Shimla', 'Kiev': 'Kyiv', 'Rangoon': 'Yangon', 'Brugge': 'Bruges', 'Nurnberg': 'Nuremberg', 'Hannover': 'Hanover', 'Samarqand': 'Samarkand', 'Bhubaneshwar': 'Bhubaneswar',
}

cities = []  # name, country, lat, lng, population, iso3, alternative names
taken = set()
def add(name, country, lat, lng, people, iso3='', alt=()):
    key = (plain(name), plain(country))
    if key in taken: return
    taken.add(key)
    cities.append([name, country, round(lat, 4), round(lng, 4), people, iso3, [a for a in alt if a]])

for line in (Path(__file__).parent / 'pinned.txt').read_text(encoding='utf8').splitlines():
    if line.startswith('#'): continue
    country, _, places = line.partition(': ')
    for place in places.split('; '):
        name, lat, lng = place.rsplit(' ', 2)
        add(name, country, float(lat), float(lng), 100_000)
pinned = len(cities)
iso_of, features = {}, json.loads((src / 'places.json').read_text())['features']
# Of two places with the same name, the biggest wins: Las Vegas in Nevada, not the one in New Mexico.
for f in sorted(features, key=lambda f: -f['properties']['pop_max']):
    p = f['properties']
    country = COUNTRY_NAMES.get(p['adm0name'], p['adm0name'])
    iso_of[country] = {'KOS': 'XKX', 'SDS': 'SSD', 'PSX': 'PSE'}.get(p['adm0_a3'], p['adm0_a3'])
    name = RENAMED.get(p['nameascii'], p['nameascii'])
    if p['nameascii'] in RENAMED and p['pop_max'] < 40_000: name = p['nameascii']
    alt = {p['nameascii'], p['name'], *(p['namealt'] or '').split('|'), p['meganame'] or ''} - {name}
    add(name, country, p['latitude'], p['longitude'], max(p['pop_max'], 0), '', alt)
base = range(pinned, len(cities))

# Wikivoyage also has pages for countries, regions, districts, languages and airports. The names of their types tell.
A_PLACE = re.compile(r'\b(city|town|village|municipality|commune|comune|settlement|islands?|atoll|resort|beach|park|hill station|locality|seat|capital|port|oasis|valley|lake|reservoir|archaeological site|ancient city|spa|hamlet|community|census-designated|parish|freguesia|urban|burgh|borough|polis|reserve|protected area|sanctuary|mountain|volcano|archipelago|canyon|waterfall|temple|monastery|place|township|bay|lagoon|desert|forest|cave|tourist destination|mountain pass|corregimiento|kelurahan)\b', re.I)
NOT_ONE = re.compile(r'\b(country|state|sovereign|language|dialect|continent|airport|aerodrome|air ?field|airline|railway|train|road|highway|route|trail|street|organi[sz]ation|agency|ethnic|people|war|museum|dive site|river|ocean|sea|strait|range|regions?|province|prefecture|county of|counties|governorate|department|district of|oblast|biome|territory|entity|dynasty|empire|neighbou?rhood|quarter|suburb|ward|subdivision|emirate|canton|voivodeship|raion|division|peninsula|local government area|metropolitan)\b', re.I)
A_TOWN_TOO = re.compile(r'^(big city|city|town|village|resort town|hill station|seaside resort|island)$|\b(city in|city of|town in|town of|village in|municipality of|comune of|commune of|county seat|national park|national capital)\b', re.I)
def for_travellers(types):
    if any(re.search(r'\b(country|sovereign|continent|language|metropolitan area|mountain range|neighbou?rhood|city quarter)\b', t) for t in types): return False
    return any(A_PLACE.search(t) for t in types) and (not any(NOT_ONE.search(t) for t in types) or any(A_TOWN_TOO.search(t) for t in types))
spots = defaultdict(list)
spot = lambda lat, lng: (int(lat * 10 // 1), int(lng * 10 // 1))
for i, c in enumerate(cities): spots[spot(c[2], c[3])].append(i)
index = {(plain(n), plain(c[1])): i for i, c in reversed(list(enumerate(cities))) for n in (c[0], *c[6])}
ours = {plain(c[1]): c[1] for c in cities}
islands, settled = set(), set()
alias_of = {plain(o): plain(name.split(', ')[0]) for name, others in ALIASES.items() for o in others.split('|')}
for _, name, country, lat, lng, links, people, types in sorted(json.loads((src / 'travel.json').read_text()), key=lambda p: -max(p[6], p[5] * 800)):
    country = ours.get(plain(COUNTRY_NAMES.get(country, country)))
    if not country or not for_travellers(types) or re.search(r'\b(County|Province|Region|District|Prefecture|metropolitan area)$', name): continue
    name = readable(re.sub(r' \(.+\)$| (Municipality|Commune)$', '', name).split(', ')[0])
    if not plain(name): continue
    short = re.sub(r'^Ko ', 'Koh ', re.sub(r' (National Park|National Marine Park|Islands?|Provincial Park)$', '', name))
    here, y, x = (plain(name), plain(country)), *spot(lat, lng)
    # Our own alias for a town comes first: you sleep in Aguas Calientes, not at Machu Picchu.
    ours_already = index.get((alias_of.get(here[0]), here[1]))
    if ours_already is not None and km(lat, lng, *cities[ours_already][2:4]) < 120: continue
    twin = index.get(here)
    if twin is not None and km(lat, lng, *cities[twin][2:4]) > 60: continue  # a smaller namesake
    if twin is None:
        around = [j for i in range(-1, 2) for k in range(-1, 2) for j in spots.get((y + i, x + k), []) if km(lat, lng, *cities[j][2:4]) < 8]
        twin = next((j for j in around if SequenceMatcher(None, plain(cities[j][0]), here[0]).ratio() > 0.72), None)
    if twin is None:
        twin = len(cities)
        add(name, country, lat, lng, max(people, links * 800), '', [short] if short != name else [])
        if len(cities) == twin: continue
        spots[y, x].append(twin)
        if any(re.search(r'\b(island|atoll|island group|archipelago)$', t) for t in types): islands.add(twin)
    else:
        # Natural Earth has no accents and some older names, so the usual English name takes over.
        old = cities[twin][0]
        if twin in base and twin not in settled and old not in RENAMED.values(): cities[twin][0] = name
        cities[twin][6] += [n for n in (old, name, short) if n != cities[twin][0]]
    settled.add(twin)
    for n in (name, short): index.setdefault((plain(n), plain(country)), twin)

# ---- Which cities are joined by land --------------------------------------

def shapes(path):
    topo = json.loads((src / path).read_text())
    sx, sy = topo['transform']['scale']; tx, ty = topo['transform']['translate']
    arcs = []
    for arc in topo['arcs']:
        x = y = 0; pts = []
        for dx, dy in arc:
            x += dx; y += dy; pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    polygons = [p for g in topo['objects']['land']['geometries'] for p in (g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']])]
    return [[[pt for i in ring for pt in (arcs[i] if i >= 0 else arcs[~i][::-1])] for ring in polygon] for polygon in polygons]
def boxed(polygons):
    outlines = [np.array(p[0]) for p in polygons]
    return [(*o.min(axis=0), *o.max(axis=0), o) for o in outlines]
coarse = shapes('land-50m.json')
rings = boxed(coarse)
# Small islands that the coarse map leaves out.
islets = [r for r in boxed(shapes('land-10m.json')) if r[2] - r[0] < 1 and r[3] - r[1] < 1]
by_degree = defaultdict(list)
for n, (x0, y0, x1, y1, _) in enumerate(islets):
    for x in range(int(x0 // 1), int(x1 // 1) + 1):
        for y in range(int(y0 // 1), int(y1 // 1) + 1): by_degree[x, y].append(n)

def inside(lng, lat, ring):
    x0, y0 = ring[:, 0], ring[:, 1]
    x1, y1 = np.roll(x0, 1), np.roll(y0, 1)
    crosses = (y0 > lat) != (y1 > lat)
    return bool(np.count_nonzero(lng < (x1[crosses] - x0[crosses]) * (lat - y0[crosses]) / (y1[crosses] - y0[crosses]) + x0[crosses]) % 2)

OWN_ISLAND = {plain(n) for n in '''Capri|Santorini|Mykonos|Gili Trawangan|Nusa Penida|Ko Phi Phi|Ko Tao|Ko Samui|Boracay|Coron|Hvar|Ibiza|Corfu|Rhodes|Zanzibar|La Digue|Maafushi|Male|Havelock Island|
Port Blair|Neil Island|Miyajima|Fernando de Noronha|Phu Quoc|Langkawi|Vaitape|Lahaina|Cozumel|Visby|Longyearbyen|Funchal|Ponta Delgada'''.replace('\n', '').split('|')}
small = {n for n, (x0, y0, x1, y1, _) in enumerate(rings) if x1 - x0 < 0.7 and y1 - y0 < 0.7}
numbered = lambda n: 300_000 + n if n in small else n
def landmass(i, names, lat, lng):
    """A number shared by all places you can drive between. From 100,000 up it is a small island."""
    if names & OWN_ISLAND: return 100_000 + i
    for n, (x0, y0, x1, y1, ring) in enumerate(rings):
        if x0 <= lng <= x1 and y0 <= lat <= y1 and inside(lng, lat, ring): return numbered(n)
    squash = math.cos(math.radians(lat))
    best = min(((float(np.hypot((ring[:, 0] - lng) * squash, ring[:, 1] - lat).min()) * 111, n) for n, (x0, y0, x1, y1, ring) in enumerate(rings) if x0 - 1 <= lng <= x1 + 1 and y0 - 1 <= lat <= y1 + 1), default=(999, 0))
    if best[0] < 4 and i not in islands: return numbered(best[1])
    for n in by_degree[int(lng // 1), int(lat // 1)]:
        if inside(lng, lat, islets[n][4]): return 200_000 + n
    return numbered(best[1]) if best[0] < 25 and i not in islands else 100_000 + i
names_of = [{plain(n) for n in (c[0], *c[6])} for c in cities]
land = [landmass(i, names_of[i], c[2], c[3]) for i, c in enumerate(cities)]
where = index
JOINED = '''Tokyo,Japan=Sapporo,Japan|Tokyo,Japan=Fukuoka,Japan|Tokyo,Japan=Matsuyama,Japan|London,United Kingdom=Paris,France|Copenhagen,Denmark=Paris,France|Copenhagen,Denmark=Malmo,Sweden|Aarhus,Denmark=Paris,France|
Odense,Denmark=Paris,France|Singapore,Singapore=Kuala Lumpur,Malaysia|Phuket,Thailand=Bangkok,Thailand|George Town,Malaysia=Kuala Lumpur,Malaysia|Palermo,Italy=Rome,Italy|Hong Kong,Hong Kong=Guangzhou,China|Macau,Macau=Guangzhou,China|
Istanbul,Turkey=Ankara,Turkey|Istanbul,Turkey=Paris,France|New York,United States=Boston,United States|Venice,Italy=Rome,Italy|Portree,United Kingdom=London,United Kingdom|Stockholm,Sweden=Malmo,Sweden|Abu Dhabi,United Arab Emirates=Dubai,United Arab Emirates|
Key West,United States=Miami,United States|Cairo,Egypt=Paris,France|Svolvaer,Norway=Oslo,Norway|Tromso,Norway=Oslo,Norway|Montreal,Canada=Toronto,Canada|Rameswaram,India=Chennai,India|Mumbai,India=Delhi,India|Kochi,India=Delhi,India'''.replace('\n', '')
for pair in JOINED.split('|'):
    a, b = (where.get(tuple(plain(x) for x in side.split(','))) for side in pair.split('='))
    if a is None or b is None: print('  not joined:', pair); continue
    if land[a] != land[b]:
        old, new = land[a], land[b]
        land = [new if l == old else l for l in land]

# ---- Airports --------------------------------------------------------------

# In cities with several airports, the one most international flights use.
MAIN = set('''CDG LHR FCO MXP JFK BKK HND KIX IST PVG PEK ICN ORD IAD SVO EZE GRU GIG ARN KUL CGK TPE IAH DFW MIA YUL BER BRU TFS KEF YYZ MEL JNB CAI IKA MEX MDE OSL BCN VCE FRA DUS SFO LAX MCO KBP OTP WAW MNL DXB DEL BOM GOX BLR HYD MAA CCU'''.split())
airports = defaultdict(list)
for r in csv.DictReader(open(src / 'airports.csv', encoding='utf8')):
    if r['scheduled_service'] == 'yes' and r['iata_code'] and r['type'] in ('large_airport', 'medium_airport'):
        lat, lng = float(r['latitude_deg']), float(r['longitude_deg'])
        airports[int(lat // 5), int(lng // 5)].append((r['iata_code'], lat, lng, r['type'] == 'large_airport'))
def airport(lat, lng):
    near = [(km(lat, lng, a, b), code, large) for i in (-1, 0, 1) for j in (-1, 0, 1) for code, a, b, large in airports.get((int(lat // 5) + i, int(lng // 5) + j), [])]
    if not near: return '', 0, 0
    close = [a for a in near if a[0] <= 150]
    far, code, large = min(close, key=lambda a: a[0] + (0 if a[2] else 60) - (70 if a[1] in MAIN and a[0] <= 100 else 0)) if close else min(near)
    return code, round(far), int(large)

stations = defaultdict(list)
for lat, lng in json.loads((src / 'stations.json').read_text()): stations[spot(lat, lng)].append((lat, lng))
def has_station(lat, lng, reach):
    y, x = spot(lat, lng)
    wide = math.ceil(1.4 / max(0.2, math.cos(math.radians(lat))))
    return any(km(lat, lng, *s) < reach for i in (-1, 0, 1) for k in range(-wide, wide + 1) for s in stations.get((y + i, x + k), []))
# Tourist lines in countries that otherwise have no useful railway.
HAS_RAIL = {('cusco', 'peru'), ('aguascalientes', 'peru'), ('ollantaytambo', 'peru')}
rows = []
for i, (name, country, lat, lng, people, _, _) in enumerate(cities):
    code, far, large = airport(lat, lng)
    rows.append([name, country, lat, lng, people, land[i], code, far, large, 2 if (plain(name), plain(country)) in HAS_RAIL else int(not has_station(lat, lng, 9 if people < 100_000 else 13))])
save('src/data/places.json', rows)

aliases = {(plain(a), i) for i, c in enumerate(cities) for a in c[6] if plain(a) and plain(a) != plain(c[0])}
for name, others in ALIASES.items():
    city, _, country = name.partition(', ') if name != 'Washington, D.C.' else (name, '', '')
    options = [i for i, c in enumerate(cities) if plain(city) in names_of[i] and (not country or c[1] == country)]
    if not options: print('  no city for alias:', name); continue
    best = max(options, key=lambda i: cities[i][4])
    aliases |= {(plain(o), best) for o in others.split('|')}
save('src/data/aliases.json', sorted(aliases))

# ---- Countries -------------------------------------------------------------

REGIONS = {
    'EU': '''Albania|Andorra|Austria|Belgium|Bosnia and Herzegovina|Bulgaria|Croatia|Czechia|Denmark|Estonia|Finland|France|Germany|Greece|Hungary|Italy|Kosovo|Latvia|Liechtenstein|Lithuania|Luxembourg|Monaco|Montenegro|Netherlands|North Macedonia|
Norway|Poland|Portugal|Romania|San Marino|Serbia|Slovakia|Slovenia|Spain|Sweden|Switzerland|Turkey|United Kingdom|Vatican|Gibraltar|Ireland''',
    'SEA': 'Thailand|Laos|Cambodia|Vietnam|Malaysia|Singapore', 'NA': 'United States|Canada', 'CAM': 'Mexico|Guatemala|Belize|Honduras|El Salvador|Nicaragua|Costa Rica|Panama',
    'SAM': 'Argentina|Bolivia|Brazil|Chile|Colombia|Ecuador|Paraguay|Peru|Uruguay', 'SAF': 'South Africa|Namibia|Botswana|Zimbabwe|Zambia|Mozambique|Swaziland|eSwatini|Lesotho|Malawi', 'EAF': 'Kenya|Tanzania|Uganda|Rwanda',
    'IN': 'India|Nepal|Bhutan', 'GULF': 'United Arab Emirates|Oman|Saudi Arabia|Qatar|Bahrain|Kuwait', 'CA': 'Kazakhstan|Uzbekistan|Kyrgyzstan|Tajikistan', 'CAU': 'Georgia|Armenia', 'CN': 'China|Hong Kong|Macau',
}
FAST = set('Japan|France|Spain|Italy|Germany|China|South Korea|Taiwan|Belgium|Netherlands|United Kingdom|Austria|Hong Kong|Uzbekistan'.split('|'))
NORMAL = set('''India|Sri Lanka|Bangladesh|Pakistan|Thailand|Vietnam|Malaysia|Singapore|Laos|Indonesia|Myanmar|Switzerland|Portugal|Denmark|Sweden|Norway|Finland|Poland|Czechia|Slovakia|Hungary|Romania|Bulgaria|Serbia|Croatia|Slovenia|Greece|Ireland|Luxembourg|
Estonia|Latvia|Lithuania|Ukraine|Russia|Belarus|Moldova|Turkey|Georgia|Armenia|Azerbaijan|Kazakhstan|Kyrgyzstan|Morocco|Tunisia|Egypt|Algeria|South Africa|Kenya|Tanzania|Ethiopia|United States|Canada|Australia|New Zealand|Israel|Saudi Arabia|Iran|North Korea|
Mongolia|Bosnia and Herzegovina|Montenegro|North Macedonia|Liechtenstein|Monaco|Vatican'''.replace('\n', '').split('|'))
levels = json.loads((src / 'levels.json').read_text())
BY_HAND = {'Taiwan': 0.47, 'Cuba': 0.4, 'Monaco': 1.1, 'Vatican': 0.7, 'Iran': 0.25, 'Lebanon': 0.4, 'Syria': 0.25, 'French Polynesia': 1.0, 'New Caledonia': 0.95, 'Gibraltar': 0.8, 'Greenland': 1.0, 'North Korea': 0.4, 'Venezuela': 0.4, 'Liechtenstein': 1.1, 'Yemen': 0.25}
region_of = {c: r for r, names in REGIONS.items() for c in names.replace('\n', '').split('|')}
countries, guessed = {}, []
for country in sorted({c[1] for c in cities}):
    level = BY_HAND.get(country, levels.get(iso_of.get(country, '')))
    if level is None or not 0.12 <= level <= 1.4: guessed.append(country); level = 0.5
    countries[country] = [round(level, 2), region_of.get(country, ''), 'fast' if country in FAST else 'normal' if country in NORMAL else 'none']
save('src/data/countries.json', countries)
print('  price level guessed:', ', '.join(guessed))
print('  region names not matched:', sorted(set(region_of) - set(countries)))

# ---- Sights ----------------------------------------------------------------

ISLAND_KM2 = 120
# Not open to visitors, closed for years, unfinished, or not a place to recommend.
SKIP = set("""Colossus of Rhodes|Lighthouse of Alexandria|Athena Parthenos|Athena Promachos|Column of Justinian|Stalin Monument|Bastille|Tuileries Palace|Utøya|Ilha da Queimada Grande|Planoise|Guantánamo Bay|Moscow Ring Road|
Boulevard Périphérique of Paris|Western Ghats|Semmering railway|Downing Street|10 Downing Street|Whitehall|Élysée Palace|Apostolic Palace|Zhongnanhai|Dubai Creek Tower|Dharavi|Santorini caldera|Kolumbo|Mode Gakuen Cocoon Tower|Old Delhi|
Constantinople|Byzantium|New Amsterdam|Heian-kyō|Heian Palace|Edo|Edo Castle|Lutetia|Londinium|Venus de Milo|Antilia|Centre Pompidou|Centre Georges Pompidou|Braunes Haus|Khanbaliq|Churches and convents of Goa|Pergamon Museum|Vimanmek Mansion|Chitralada Royal Villa|The Pentagon|Rikers Island""".replace('\n', '').split('|'))
QUIETER = {'Yasukuni Shrine': 0.3}

labels = []
for _, label, topic, minutes, *_ in KINDS:
    if [label, topic, minutes] not in labels: labels.append([label, topic, minutes])
known = json.loads((src / 'types.json').read_text())
ended, closed = set(known['ended']), set(known['closed'])
matches = lambda number, pattern: any(pattern.search(t) for t in known['types'].get(str(number), []))
listed = defaultdict(list)
for r in csv.DictReader(open(src / 'sights.csv', encoding='utf8')): listed[r['type']].append((int(r['item'].rsplit('Q', 1)[1]), r))
# Only these kinds mix sights with towns, stations and offices. A lake or a skyscraper is always what it says.
doubtful = {number for type_ in DOUBTFUL for number, _ in listed[type_]}

A_TOWN = re.compile(r'^(big city|town|country|sovereign state|island country|island nation|city council|city or town)$|\b(comune|commune|municipality|municipal part|special ward|urban district|college town|county town|county seat|civil parish|cadastral|large burgh|census-designated|small city|city of (Japan|United Kingdom)|city in the)\b')
MAYBE_A_TOWN = re.compile(r'^(city|village|polis|locality|urban area|human settlement|city-state|quarter|suburb|township.*)$|\b(village in|populated place|ward of|borough|district of|city district|raion|arrondissement|mahalle|prefecture of|region of|province of|county of|administrative)\b')
A_SIGHT = re.compile(r'archaeolog|ancient city|ruins|necropolis|\btell\b|heritage|kasbah|\bfort\b|fortress|citadel|castle|museum|memorial|mission|temple|palace|monument|beach|lost city|Bronze Age|national park|shrine|church|mosque|garden|monastery|square|market|bazaar|old town|historic|neighbou?rhood|tourist attraction', re.I)
A_STATION = re.compile(r'\b(metro|underground|subway) station\b|motorway|controlled-access|ring road|military base|^prison$')
AN_OFFICE = re.compile(r'station|institute|school|university|academy|seaport|\bport$|company|office', re.I)
NOT_THERE = re.compile(r'destroyed|demolished|lost (work|sculpture|artwork)|fictional|proposed building')
STILL_THERE = re.compile(r'archaeolog|ruins|museum|heritage|ancient city|polis|national park|tourist attraction', re.I)
# When one of these has an end date, nothing is left to visit. A castle or a monastery that ended is usually still standing.
CAN_CLOSE = set('Bridge|Skyscraper|Tower|Statue|Fountain|Monument|Market|Bazaar|Shopping|Park|Museum|Art museum|Arts centre|Theatre|Opera house|Show|Stadium|Theme park|Zoo|Safari park|Aquarium|Planetarium|Observatory|Big wheel|Cable car|Pier'.split('|'))
NEVER = re.compile(r'\b(diocese|archdiocese|killing|massacre|naval base|motorway|expressway|freeway|prefecture|belfries|city municipality|district [ivx]+|gulf of|firth of|hill forts of|industrial|architectural work|pile dwellings|geodetic|floristic|rainforests of|spa towns|wooden churches|town houses|historic monuments (of|and))\b', re.I)
INSTITUTION = re.compile(r'\b(prison|airport|embassy|school|university|college|hospital|station|headquarters|ministry|parliament|consulate|barracks|power plant|library|archives?|cemetery|stadium|arena|bank|concentration camp|hotel|apartments?)\b', re.I)
OPEN_ANYWAY = re.compile(r'amphitheat|palace|mosque|archaeolog|museum|ancient|mausoleum|national cemetery', re.I)
FAMOUS_INSTITUTION = {'Stadium', 'Cemetery', 'Amphitheatre', 'Church', 'Cathedral', 'Basilica', 'Synagogue', 'Mosque', 'Temple', 'Landmark'}
DULL = re.compile(r'\b(institute|academy|conservatory|canal|complex|building|centre)\b', re.I)
KEEP = re.compile(r'\b(old|former|memorial|museum)\b', re.I)

big, towns = defaultdict(list), defaultdict(list)
for i, (name, country, lat, lng, people, _, alt) in enumerate(cities):
    for n in (name, *alt):
        if people >= 150_000: big[plain(n)].append((lat, lng))
        if i in base: towns[plain(n)].append((lat, lng))

famous = {number: r for number, r in listed['famous']}  # picked by hand: the rules below don't apply

def unfit(number, name, label, links, lat, lng):
    """Why a sight is left out, or None if it is worth showing."""
    if not 2 < len(name) <= 48 or re.fullmatch(r'Q\d+', name): return 'has no usable name'
    if not (abs(lat) <= 90 and abs(lng) <= 180): return 'is not on Earth'
    if name in SKIP: return 'skipped by hand'
    if number in famous: return None
    if label == 'Sight' and DULL.search(name): return 'dull'
    if label == 'Island' and (links > 80 or known['km2'].get(str(number), 0 if links < 40 else 999) > ISLAND_KM2): return 'too big an island'
    if matches(number, NOT_THERE) or known['state'].get(str(number)) == 'demolished or destroyed':
        if not matches(number, STILL_THERE): return 'gone'
    if label in CAN_CLOSE and (number in ended or number in closed): return 'closed'
    if number in doubtful:
        if matches(number, A_TOWN): return 'a town'
        if matches(number, A_STATION): return 'a station'
        if (matches(number, MAYBE_A_TOWN) or matches(number, AN_OFFICE)) and not matches(number, A_SIGHT): return 'a district or an office'
    if NEVER.search(name): return 'wrong kind of name'
    if INSTITUTION.search(name) and not (KEEP.search(name) or label in FAMOUS_INSTITUTION or matches(number, OPEN_ANYWAY)): return 'an institution'
    if not re.search(r'\d', name):  # Taipei 101 isn't Taipei
        if number in doubtful and any(km(lat, lng, a, b) < 40 for a, b in big.get(plain(name), [])): return 'the city itself'
        if number in doubtful and matches(number, MAYBE_A_TOWN) and any(km(lat, lng, a, b) < 12 for a, b in towns.get(plain(name), [])): return 'the town itself'

by_label = {}
for kind in KINDS: by_label.setdefault(kind[1], kind)
sights, left_out, seen = {}, defaultdict(list), set()
groups = [(by_label[r['kind']], [(n, r)]) for n, r in listed['famous'] if r['kind']] + [(k, listed[k[0]]) for k in KINDS] + [(by_label['Landmark'], listed['famous'])]
for (_, label, topic, minutes, weight, _), members in groups:
    kind = labels.index([label, topic, minutes])
    for number, r in members:
        if number in seen: continue
        seen.add(number)
        name, links = re.sub(r'\s*\([^)]*\)$', '', famous.get(number, r)['label'].strip()), int(r['links'])
        if ',' in name and len(name.split(',')[0]) >= 4: name = name.split(',')[0].strip()
        name = name[:1].upper() + name[1:]
        at = re.fullmatch(r'POINT\((\S+) (\S+)\)', r['coord'])
        lng, lat = map(float, at.groups()) if at else (999, 999)
        reason = unfit(number, name, label, links, lat, lng)
        if reason:
            left_out[reason].append((links, name))
            continue
        is_wat = label == 'Monastery' and name.startswith('Wat ')
        sights[number] = [number, name, labels.index(['Temple', 'temples', 50]) if is_wat else kind, round(lat, 4), round(lng, 4), round(links * weight * QUIETER.get(name, 1) * (1.4 if number in famous else 1), 1)]

# Only keep sights near a town, and one entry per place: the Louvre, not its palace and pyramid as well.
grid = defaultdict(list)
for c in cities: grid[int(c[2] // 1), int(c[3] // 1)].append(c)
GENERIC = set('the of and de la le les du des di del da al el in at a san santa saint st temple church cathedral museum palace castle park square tower fort garden gardens bridge national great new old city royal grand basilica mosque shrine art gallery archaeological site monument'.split())
def words(name, towns_near=()):
    parts = lambda n: set(re.findall(r'[a-z]+', unicodedata.normalize('NFD', n.lower()).translate(LETTERS).encode('ascii', 'ignore').decode()))
    return parts(name) - GENERIC - {w for town in towns_near for w in parts(town)}
near = lambda cells, lat, lng: [o for i in (-0.01, 0, 0.01) for j in (-0.01, 0, 0.01) for o in cells.get((round(lat + i, 2), round(lng + j, 2)), [])]
indoors = {i for i, k in enumerate(labels) if k[0] in ('Museum', 'Art museum', 'Palace', 'Temple', 'Church', 'Cathedral', 'Basilica', 'Cave temple', 'Monastery', 'Mosque', 'Shrine')}
statue = next(i for i, k in enumerate(labels) if k[0] == 'Statue')
kept, cells, halls = [], defaultdict(list), defaultdict(list)
for s in sorted(sights.values(), key=lambda s: (s[0] not in famous, -s[5])):
    number, name, kind, lat, lng, fame = s
    picked = number in famous
    cell = int(lat // 1), int(lng // 1)
    around = sorted((km(lat, lng, c[2], c[3]), c[4], c[0], c[1]) for i in (-1, 0, 1) for j in (-1, 0, 1) for c in grid.get((cell[0] + i, cell[1] + j), []))
    day_trip = picked or fame >= 60
    if not around or around[0][0] > (95 if day_trip else 45):
        left_out['far from any town'].append((round(fame), name))
        continue
    # The name of the town says nothing about which sight it is: Berlin Cathedral isn't the Berlin Wall.
    mine = words(name, [around[0][2], *[n for d, people, n, _ in around if d < 45 and people >= 100_000][:1]])
    museum, spot = 'museum' in name.lower(), (round(lat, 2), round(lng, 2))
    twin = next((o for o in near(cells, lat, lng) if mine and o[0] and (mine <= o[0] or o[0] <= mine) and km(lat, lng, o[1], o[2]) < (0.15 if picked or museum != o[3] else 0.6)), None)
    # A statue inside a more famous museum or temple is part of that visit.
    if twin or kind == statue and any(km(lat, lng, a, b) < 0.15 for a, b in near(halls, lat, lng)):
        left_out['part of a bigger sight'].append((round(fame), f'{name} ({twin[4]})' if twin else name))
        continue
    if kind in indoors: halls[spot].append((lat, lng))
    cells[spot].append((mine, lat, lng, museum, name))
    # Worth a longer trip out, but only within reach of its own country: from Lahore you can't just pop over to Amritsar.
    kept.append([*s, around[0][3]] if day_trip else s)
save('src/data/sights.json', {'kinds': labels, 'rows': kept})
print(f'  {len(cities)} places, {len(kept)} sights')
for reason, names in left_out.items(): print(f'  left out, {reason}: {len(names)}, such as', ', '.join(n for _, n in sorted(names, reverse=True)[:6]))

# ---- Globe -----------------------------------------------------------------

dots = [cities[i] for i in base if cities[i][4] > 60_000]
save('public/earth/cities.json', [c[:5] for c in sorted(dots, key=lambda c: -c[4])[:1400]])

if '--images' in sys.argv:
    from PIL import Image, ImageDraw
    W, H = 8192, 4096
    def unrolled(ring):
        """Draws rings that cross the date line without a streak across the map."""
        points, shift, last = [], 0, None
        for lng, lat in ring:
            x, y = (lng + 180) / 360 * W, (90 - lat) / 180 * H
            if last is not None and abs(x - last) > W / 2: shift += W if x < last else -W
            last = x
            points.append((x + shift, y))
        if abs(points[-1][0] - points[0][0]) > W / 2: points += [(points[-1][0], H + 10), (points[0][0], H + 10)]
        return points
    mask = Image.new('L', (W, H)); draw = ImageDraw.Draw(mask)
    for polygon in coarse:
        for n, ring in enumerate(polygon):
            points = unrolled(ring)
            for offset in (-W, 0, W): draw.polygon([(x + offset, y) for x, y in points], fill=0 if n else 255)
    out = root / 'public/earth'
    mask.resize((4096, 2048), Image.LANCZOS).save(out / 'land.webp', quality=85)
    Image.open(src / 'earth-night.jpg').convert('L').save(out / 'lights.webp', quality=82)
    Image.open(src / 'earth-topology.png').convert('L').save(out / 'relief.webp', quality=92)
