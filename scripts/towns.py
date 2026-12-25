"""Downloads every place that has an English Wikivoyage page: towns, islands, parks and valleys people travel to. Wikidata, CC0.

Usage: towns.py <sources>. Writes <sources>/travel.json: [id, name, country, lat, lng, languages, people, [types]]
"""
import json, re, sys
from pathlib import Path
from wikidata import ask, number, type_names

rows = ask('''SELECT ?item ?label ?country ?coord ?links (MAX(?p) AS ?people) WHERE {
  ?article schema:about ?item . ?article schema:isPartOf <https://en.wikivoyage.org/> .
  ?item wdt:P625 ?coord . ?item wdt:P17 ?c . ?c rdfs:label ?country . FILTER(LANG(?country) = "en")
  ?item rdfs:label ?label . FILTER(LANG(?label) = "en") ?item wikibase:sitelinks ?links .
  OPTIONAL { ?item wdt:P1082 ?p }
} GROUP BY ?item ?label ?country ?coord ?links''') or sys.exit('No places')
types = type_names(sorted({number(r['item']) for r in rows}))
places = []
for r in rows:
    spot = re.fullmatch(r'POINT\((\S+) (\S+)\)', r['coord'])
    if not spot: continue
    lng, lat = map(float, spot.groups())
    if abs(lat) <= 90 and abs(lng) <= 180: places.append([number(r['item']), r['label'], r['country'], lat, lng, int(r['links']), int(float(r['people'] or 0)), types.get(number(r['item']), [])])
(Path(sys.argv[1]) / 'travel.json').write_text(json.dumps(places, ensure_ascii=False))
print(len(places), 'places')
