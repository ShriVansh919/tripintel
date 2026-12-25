"""Asks Wikidata (CC0) through QLever, which allows 30 seconds of query time a minute and 10 minutes an hour."""
import csv, re, subprocess, sys, time

HEAD = '\n'.join(f'PREFIX {name}: <{uri}>' for name, uri in {
    'wd': 'http://www.wikidata.org/entity/', 'wdt': 'http://www.wikidata.org/prop/direct/', 'p': 'http://www.wikidata.org/prop/', 'schema': 'http://schema.org/',
    'psn': 'http://www.wikidata.org/prop/statement/value-normalized/', 'wikibase': 'http://wikiba.se/ontology#', 'rdfs': 'http://www.w3.org/2000/01/rdf-schema#', 'skos': 'http://www.w3.org/2004/02/skos/core#',
}.items()) + '\n'

number = lambda uri: int(uri.rsplit('Q', 1)[1])
values = lambda ids: ' '.join(f'wd:Q{n}' for n in ids)

def ask(query):
    """Returns the rows, or None when the query is too much for one go."""
    for _ in range(20):
        started = time.time()
        r = subprocess.run(['curl', '-sL', '-m', '58', '-A', 'trip-planner/1.0', '-H', 'Accept: text/csv', '-H', 'Content-Type: application/sparql-query', '--data-binary', '@-', '-w', '\n%{http_code}', 'https://qlever.dev/api/wikidata'],
                           input=HEAD + query, capture_output=True, text=True)
        body, _, code = r.stdout.rpartition('\n')
        used = time.time() - started
        if code == '200':
            time.sleep(1 + used)
            return list(csv.DictReader(body.splitlines()))
        if code != '429':
            print('  no answer:', code, body[:160].replace('\n', ' '), flush=True)
            time.sleep(max(10, used))
            return None
        # Over the allowance. The answer says when to come back.
        pause = re.search(r'retry in (\d+)s', body)
        pause = int(pause[1]) + 3 if pause else 35
        if pause > 90: print(f'  allowance used up, going on in {pause // 60} minutes', flush=True)
        time.sleep(pause)
    sys.exit('Wikidata is too busy. Try again later.')

def each(ids, pattern):
    """Asks one thing about every id, a few thousand at a time."""
    for i in range(0, len(ids), 9000):
        rows = ask(f'SELECT DISTINCT ?item ?value WHERE {{ VALUES ?item {{ {values(ids[i:i + 9000])} }} {pattern} }}')
        if rows is None: sys.exit('Wikidata did not answer')
        yield from rows

def type_names(ids):
    """The English names of what each thing is, such as "town" or "castle"."""
    pairs = [(number(r['item']), number(r['value'])) for r in each(ids, '?item wdt:P31 ?value')]
    names = {number(r['item']): r['value'] for r in each(sorted({t for _, t in pairs}), '?item rdfs:label ?value . FILTER(LANG(?value) = "en")')}
    types = {}
    for item, type_ in pairs: types.setdefault(item, []).append(names.get(type_, ''))
    return types
