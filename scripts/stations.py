"""Downloads every open railway station, so the planner only offers trains where there are some. Wikidata, CC0.

Usage: stations.py <sources>. Writes <sources>/stations.json: [[lat, lng], ...]
"""
import json, re, sys
from pathlib import Path
from wikidata import ask

rows = ask('''SELECT DISTINCT ?coord WHERE { ?s wdt:P31/wdt:P279* wd:Q55488 . ?s wdt:P625 ?coord . MINUS { ?s wdt:P3999 ?closed } MINUS { ?s wdt:P576 ?gone } }''') or sys.exit('No stations')
spots = [re.fullmatch(r'POINT\((\S+) (\S+)\)', r['coord']) for r in rows]
stations = sorted({(round(float(s[2]), 3), round(float(s[1]), 3)) for s in spots if s})
(Path(sys.argv[1]) / 'stations.json').write_text(json.dumps(stations))
print(len(stations), 'stations')
