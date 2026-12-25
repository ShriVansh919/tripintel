#!/usr/bin/env python3
"""Practical facts about every country: currency, plugs, emergency numbers, languages, and who needs a visa.

    python3 scripts/facts.py <folder>

Downloads what is missing into the folder, then writes src/data/facts.json and src/data/visas.json.
Sources: Wikidata (CC0) and the Passport Index dataset (MIT, github.com/ilyankou/passport-index-dataset).
"""
import collections, csv, json, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

folder = Path(sys.argv[1])
data = Path(__file__).resolve().parent.parent / 'src/data'
AGENT = {'User-Agent': 'trip-planner/1.0', 'Accept': 'application/sparql-results+json'}
# A public copy of Wikidata. The original often limits questions to one a minute.
ENDPOINT = 'https://qlever.dev/api/wikidata'
PREFIXES = ''.join(f'PREFIX {name}: <http://www.wikidata.org/prop/{path}> ' for name, path in {'wdt': 'direct/', 'p': '', 'ps': 'statement/', 'pq': 'qualifier/'}.items()) + 'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> '
QUERIES = {
    'names': '?c rdfs:label ?v. FILTER(LANG(?v) = "en")',
    'currency': '?c p:P38 ?s. ?s ps:P38 ?m. FILTER NOT EXISTS { ?s pq:P582 ?ended } ?m wdt:P498 ?v.',
    'call': '?c wdt:P474 ?v.',
    'side': '?c wdt:P1622 ?m. ?m rdfs:label ?v. FILTER(LANG(?v) = "en")',
    'plugs': '?c wdt:P2853 ?m. ?m rdfs:label ?v. FILTER(LANG(?v) = "en")',
    'language': '?c wdt:P37 ?m. ?m rdfs:label ?v. FILTER(LANG(?v) = "en")',
    'emergency': '?c p:P2852 ?s. ?s ps:P2852 ?m. ?m rdfs:label ?v. FILTER(LANG(?v) = "en") OPTIONAL { ?s pq:P366|pq:P1001|pq:P518 ?u. ?u rdfs:label ?use. FILTER(LANG(?use) = "en") }',
}
# Letters travellers know, for the names Wikidata uses.
PLUGS = [('NEMA 1-15', 'A'), ('NEMA 5-15', 'B'), ('Europlug', 'C'), ('BS 546', 'D'), ('CEE 7/5', 'E'), ('CEE 7/6', 'E'), ('Schuko', 'F'), ('CEE 7/4', 'F'), ('BS 1363', 'G'), ('SI 32', 'H'),
         ('AS/NZS 3112', 'I'), ('SN 441011', 'J'), ('107-2-D1', 'K'), ('CEI 23', 'L'), ('NBR 14136', 'N'), ('60906-1', 'N'), ('TIS 166', 'O'), ('Type E', 'E'), ('Type H', 'H'), ('Type K', 'K'), ('Type L', 'L'), ('CPCS-CCC', 'I'), ('GB 1002', 'A'), ('GB 2099', 'I')]
# Countries whose name here differs from Wikidata's.
CODES = {'Ireland': 'IE', 'Netherlands': 'NL', 'Congo': 'CG', 'DR Congo': 'CD', 'Curacao': 'CW', 'Guinea Bissau': 'GW', 'Micronesia': 'FM', 'Sao Tome and Principe': 'ST', 'Vatican': 'VA', 'eSwatini': 'SZ', 'Denmark': 'DK', 'Georgia': 'GE', 'China': 'CN', 'Czechia': 'CZ', 'Bahamas': 'BS'}
# Wikidata mixes in coast guards and lines for deaf callers, so only well-known general numbers count.
GENERAL = {'112', '911', '999', '000', '111'}
# Checked by hand, because these matter most and Wikidata is incomplete.
CHECKED = {
    'JP': {'police': ['110'], 'fire': ['119'], 'ambulance': ['119']}, 'CN': {'police': ['110'], 'fire': ['119'], 'ambulance': ['120']}, 'KR': {'police': ['112'], 'fire': ['119'], 'ambulance': ['119']},
    'TW': {'police': ['110'], 'fire': ['119'], 'ambulance': ['119']}, 'SG': {'police': ['999'], 'fire': ['995'], 'ambulance': ['995']}, 'IN': {'any': ['112'], 'police': ['100'], 'fire': ['101'], 'ambulance': ['102', '108']},
    'LK': {'police': ['119'], 'fire': ['110'], 'ambulance': ['1990']}, 'TH': {'police': ['191'], 'fire': ['199'], 'ambulance': ['1669']}, 'EG': {'police': ['122'], 'fire': ['180'], 'ambulance': ['123']},
    'AU': {'any': ['000']}, 'NZ': {'any': ['111']}, 'US': {'any': ['911']}, 'CA': {'any': ['911']}, 'GB': {'any': ['999', '112']}, 'MY': {'any': ['999']}, 'IE': {'any': ['112', '999']}, 'CO': {'any': ['123']}, 'CH': {'any': ['112'], 'police': ['117'], 'fire': ['118'], 'ambulance': ['144']}, 'ZA': {'any': ['112']}, 'MA': {'police': ['19'], 'fire': ['15'], 'ambulance': ['15']},
}
CURRENCIES = {'NL': 'EUR'}
LANGUAGES = {'US': ['English'], 'GB': ['English'], 'UY': ['Spanish'], 'AU': ['English'], 'MX': ['Spanish']}

def ask(name, body):
    file = folder / f'{name}.json'
    if not file.exists():
        query = f'SELECT ?iso ?v ?use WHERE {{ ?c wdt:P297 ?iso. {body} }}' if name == 'emergency' else f'SELECT ?iso ?v WHERE {{ ?c wdt:P297 ?iso. {body} }}'
        request = urllib.request.Request(f'{ENDPOINT}?' + urllib.parse.urlencode({'query': PREFIXES + query}), headers=AGENT)
        file.write_bytes(urllib.request.urlopen(request, timeout=60).read())
        time.sleep(1)
    found = collections.defaultdict(list)
    for row in json.loads(file.read_text())['results']['bindings']:
        value = (row['v']['value'], row.get('use', {}).get('value', '')) if name == 'emergency' else row['v']['value']
        if value not in found[row['iso']['value']]:
            found[row['iso']['value']].append(value)
    return found

got = {name: ask(name, body) for name, body in QUERIES.items()}
visas = folder / 'visas.csv'
if not visas.exists():
    visas.write_bytes(urllib.request.urlopen('https://raw.githubusercontent.com/ilyankou/passport-index-dataset/master/passport-index-tidy-iso2.csv', timeout=60).read())

codes = {name: iso for iso, names in got['names'].items() for name in names}
facts, unknown = {}, []
for country in json.loads((data / 'countries.json').read_text()):
    iso = CODES.get(country) or codes.get(country)
    if not iso:
        unknown.append(country)
        continue
    letters = sorted({letter for plug in got['plugs'].get(iso, []) for text, letter in PLUGS if text in plug})
    numbers = collections.defaultdict(list)
    for number, use in got['emergency'].get(iso, []):
        digits = re.sub(r'\D', '', number)
        if not 2 <= len(digits) <= 5:
            continue
        use = use.lower()
        kind = 'police' if 'police' in use else 'ambulance' if re.search(r'ambul|medic|emergency med', use) else 'fire' if 'fire' in use else 'any'
        if kind == 'any' and digits not in GENERAL:
            continue
        if digits not in numbers[kind]:
            numbers[kind].append(digits)
    facts[country] = {
        'iso': iso, 'currency': CURRENCIES.get(iso) or (got['currency'].get(iso) or [''])[0], 'call': (got['call'].get(iso) or [''])[0].replace('+', '').split(',')[0],
        'side': (got['side'].get(iso) or [''])[0], 'plugs': ''.join(letters), 'languages': LANGUAGES.get(iso) or got['language'].get(iso, [])[:3], 'emergency': CHECKED.get(iso) or {k: sorted(v)[:2] for k, v in numbers.items()},
    }

short = {'visa free': 'free', 'visa on arrival': 'arrival', 'e-visa': 'online', 'eta': 'eta', 'visa required': 'visa', 'no admission': 'no'}
table = collections.defaultdict(dict)
known = {fact['iso'] for fact in facts.values()}
odd = collections.Counter()
for passport, to, rule in list(csv.reader(visas.open()))[1:]:
    if passport in known and to in known and passport != to:
        rule = rule.strip().lower()
        if rule.isdigit():
            table[passport][to] = int(rule)
        elif rule in short:
            table[passport][to] = short[rule]
        else:
            odd[rule] += 1

(data / 'facts.json').write_text(json.dumps(facts, ensure_ascii=False, separators=(',', ':')) + '\n')
(data / 'visas.json').write_text(json.dumps(table, separators=(',', ':')) + '\n')
unmatched = collections.Counter(plug for plugs in got['plugs'].values() for plug in plugs if not any(text in plug for text, _ in PLUGS))
print('plugs without a letter:', dict(unmatched))
print(len(facts), 'countries |', len(table), 'passports | no code:', unknown, '| odd rules:', dict(odd))
for field in ('currency', 'side', 'plugs', 'languages', 'emergency'):
    print('missing', field, len([1 for f in facts.values() if not f[field]]), [c for c, f in facts.items() if not f[field]][:12])
