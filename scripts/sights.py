"""Downloads sights from Wikidata (CC0), and what is needed to judge them.

Usage: sights.py <sources>
Writes <sources>/sights.csv (type, item, label, coord, links, kind) and <sources>/types.json (the type names of every
sight, island sizes, and which places are gone or closed). Can take an hour when the allowance on queries runs out.
Every answer is saved in <sources>/sights-parts, so a second run goes on where the first stopped.
"""
import csv, json, sys
from pathlib import Path
from kinds import KINDS, famous
from wikidata import ask, each, number, type_names

src = Path(sys.argv[1])
parts = src / 'sights-parts'
parts.mkdir(exist_ok=True)
FACTS = '''?item wdt:P625 ?coord . ?item wikibase:sitelinks ?links . FILTER(?links >= %d) ?item rdfs:label ?label . FILTER(LANG(?label) = "en")'''

def fetch(types):
    """Finds everything of these types first, then asks for names and places only for what is known well enough."""
    few = dict(types)
    found = ask(f'SELECT DISTINCT ?type ?item ?links WHERE {{ VALUES ?type {{ {" ".join("wd:" + t for t in few)} }} ?class wdt:P279* ?type . ?item wdt:P31 ?class . ?item wikibase:sitelinks ?links . FILTER(?links >= {min(few.values())}) }}')
    if found is None:
        if len(types) == 1: sys.exit(f'Could not download {types[0][0]}')
        fetch(types[:len(types) // 2])
        fetch(types[len(types) // 2:])
        return
    found = [{**r, 'type': r['type'].rsplit('/', 1)[1]} for r in found]
    found = [r for r in found if int(r['links']) >= few[r['type']]]
    ids = sorted({number(r['item']) for r in found})
    labels = {r['item']: r['value'] for r in each(ids, '?item rdfs:label ?value . FILTER(LANG(?value) = "en")')}
    coords = {r['item']: r['value'] for r in each(ids, '?item wdt:P625 ?value')}
    found = [{**r, 'label': labels[r['item']], 'coord': coords[r['item']]} for r in found if r['item'] in labels and r['item'] in coords]
    for t in few: (parts / f'{t}.json').write_text(json.dumps([r for r in found if r['type'] == t]))
    print(f'{len(found):6} rows for {len(few)} types', flush=True)

def saved(name, make):
    file = parts / name
    if not file.exists(): file.write_text(json.dumps(make()))
    return json.loads(file.read_text())

# The hand-picked ones, by the title of their Wikipedia page.
file = parts / 'famous.json'
pages = json.loads(file.read_text()) if file.exists() else {}
new = [title for title, *_ in famous() if title not in pages]
for i in range(0, len(new), 2500):
    some = new[i:i + 2500]
    found = ask(f'''SELECT DISTINCT ?title ?item ?coord ?links WHERE {{ VALUES ?title {{ {" ".join(json.dumps(t, ensure_ascii=False) + "@en" for t in some)} }}
        ?page schema:name ?title . ?page schema:isPartOf <https://en.wikipedia.org/> . ?page schema:about ?item . ?item wikibase:sitelinks ?links . OPTIONAL {{ ?item wdt:P625 ?coord }} }}''')
    if found is None: sys.exit('Could not look up the famous sights')
    pages.update({t: None for t in some})
    pages.update({r['title']: [r['item'], r['coord'], r['links']] for r in found})
    file.write_text(json.dumps(pages, ensure_ascii=False))

# The most famous ones first, so that types with a similar threshold share a query.
todo = sorted(((t, few) for t, *_, few in KINDS if not (parts / f'{t}.json').exists()), key=lambda t: -t[1])
todo = [t for t in todo if t[0].startswith('Q')]
for i in range(0, len(todo), 50): fetch(todo[i:i + 50])
rows = [r for t, *_ in KINDS if t.startswith('Q') for r in json.loads((parts / f'{t}.json').read_text())]
heritage = saved('heritage.json', lambda: ask(f'SELECT DISTINCT ?item ?label ?coord ?links WHERE {{ ?item wdt:P1435 wd:Q9259 . {FACTS % 8} }}') or sys.exit('No World Heritage sites'))
rows += [{**r, 'type': 'world heritage'} for r in heritage]
print(len(rows), 'rows by type', flush=True)

# Pages under another title are found by the name of the thing itself. The best known one wins.
lost = [t for t, *_ in famous() if pages[t] is None]
if lost:
    found = ask(f'''SELECT DISTINCT ?title ?item ?coord ?links WHERE {{ VALUES ?title {{ {" ".join(json.dumps(t, ensure_ascii=False) + "@en" for t in lost)} }}
        {{ ?item rdfs:label ?title }} UNION {{ ?item skos:altLabel ?title }} ?item wdt:P625 ?coord . ?item wikibase:sitelinks ?links . FILTER(?links >= 3) }}''')
    if found is None: sys.exit('Could not look up the famous sights by name')
    pages.update({t: False for t in lost})
    pages.update({r['title']: [r['item'], r['coord'], r['links']] for r in sorted(found, key=lambda r: int(r['links']))})
    file.write_text(json.dumps(pages, ensure_ascii=False))
print('not found:', '; '.join(t for t, *_ in famous() if not pages[t]), flush=True)
print('no coordinates:', '; '.join(t for t, *_ in famous() if pages[t] and not pages[t][1]), flush=True)
point = lambda place: 'POINT({1} {0})'.format(*place.split())
rows += [{'type': 'famous', 'item': pages[t][0], 'label': name, 'coord': point(place) if place else pages[t][1], 'links': pages[t][2], 'kind': kind} for t, name, kind, place in famous() if pages[t] and (place or pages[t][1])]

with open(src / 'sights.csv', 'w', encoding='utf8', newline='') as out:
    writer = csv.DictWriter(out, ['type', 'item', 'label', 'coord', 'links', 'kind'])
    writer.writeheader()
    writer.writerows(rows)

ids = sorted({number(r['item']) for r in rows})
def judge():
    size = {}
    for r in each(sorted({number(r['item']) for r in rows if r['type'] == 'Q23442'}), '?item p:P2046/psn:P2046/wikibase:quantityAmount ?value'):
        size[number(r['item'])] = max(size.get(number(r['item']), 0), round(float(r['value']) / 1e6, 2))
    ended = sorted({number(r['item']) for r in each(ids, '?item wdt:P576 ?value')})
    closed = sorted({number(r['item']) for r in each(ids, '?item wdt:P3999 ?value')})
    state = {number(r['item']): r['value'] for r in each(ids, '?item wdt:P5816/rdfs:label ?value . FILTER(LANG(?value) = "en")')}
    return {'types': type_names(ids), 'km2': size, 'ended': ended, 'closed': closed, 'state': state}
facts = saved('facts.json', judge)
(src / 'types.json').write_text(json.dumps(facts))
print(f'{len(ids)} sights, {len(facts["types"])} with types, {len(facts["km2"])} island sizes, {len(facts["ended"])} ended, {len(facts["closed"])} closed, {len(facts["state"])} with a condition')
