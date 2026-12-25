"""The kinds of sight the planner knows, and the Wikidata types that make them up."""
import re
from pathlib import Path

# Wikidata type, label, topic, minutes for a visit, weight, fewest Wikipedia languages.
# The first match wins. The weight balances kinds against each other: a famous mountain is known in
# more languages than a famous temple, but it isn't the better visit.
KINDS = [
    ('Q143912', 'Arch', 'history', 20, 1, 7),
    ('Q16560', 'Palace', 'history', 90, 1.1, 5), ('Q751876', 'Palace', 'history', 90, 1.1, 7), ('Q28843623', 'Palace', 'history', 90, 1.1, 7),
    ('Q23413', 'Castle', 'history', 90, 1.1, 5),
    ('Q12516', 'Pyramid', 'history', 75, 1, 5),
    ('Q54831', 'Amphitheatre', 'history', 45, 1.1, 5), ('Q7362268', 'Amphitheatre', 'history', 45, 1.1, 5),
    ('Q21550442', 'Cave temple', 'temples', 75, 1.4, 4), ('Q11587139', 'Cave temple', 'temples', 75, 1.3, 4), ('Q106435710', 'Cave temple', 'temples', 75, 1.3, 4),
    ('Q2977', 'Cathedral', 'temples', 45, 0.9, 10), ('Q120560', 'Basilica', 'temples', 45, 0.9, 10),
    ('Q845945', 'Shrine', 'temples', 45, 1.3, 5), ('Q199451', 'Pagoda', 'temples', 40, 1.4, 5), ('Q180987', 'Stupa', 'temples', 40, 1.3, 5),
    ('Q32815', 'Mosque', 'temples', 40, 1, 6), ('Q34627', 'Synagogue', 'temples', 40, 0.7, 9), ('Q16970', 'Church', 'temples', 35, 0.75, 10),
    ('Q44613', 'Monastery', 'temples', 60, 1, 6), ('Q44539', 'Temple', 'temples', 50, 1.4, 5),
    ('Q207694', 'Art museum', 'museums', 120, 1, 6),
    ('Q167346', 'Botanical garden', 'nature', 75, 1, 6), ('Q43501', 'Zoo', 'fun', 150, 0.7, 7), ('Q642682', 'Safari park', 'fun', 180, 1, 4),
    ('Q2281788', 'Aquarium', 'fun', 120, 1, 5), ('Q194195', 'Theme park', 'fun', 300, 0.8, 6), ('Q202570', 'Big wheel', 'fun', 40, 1, 7),
    ('Q153562', 'Opera house', 'city', 45, 0.8, 8), ('Q131183', 'Show', 'city', 90, 1, 9),
    ('Q1060829', 'Theatre', 'city', 45, 0.6, 18), ('Q24354', 'Theatre', 'city', 45, 0.6, 20),
    ('Q162875', 'Tomb', 'history', 45, 1.1, 5), ('Q1473950', 'Stepwell', 'history', 40, 1.5, 3), ('Q474', 'Aqueduct', 'history', 30, 1, 8),
    ('Q839954', 'Ancient site', 'history', 90, 1, 6),
    ('Q33506', 'Museum', 'museums', 105, 0.95, 6), ('Q62832', 'Observatory', 'museums', 75, 0.8, 14), ('Q148319', 'Planetarium', 'museums', 75, 0.9, 6),
    ('Q381885', 'Tomb', 'history', 45, 1, 6), ('Q57821', 'Fort', 'history', 75, 1.2, 6),
    ('Q82117', 'City gate', 'history', 20, 0.9, 8), ('Q16748868', 'City walls', 'history', 60, 1, 7), ('Q57346', 'City walls', 'history', 60, 1, 9),
    ('Q179700', 'Statue', 'city', 20, 0.9, 8), ('Q39715', 'Lighthouse', 'city', 40, 0.7, 10), ('Q12280', 'Bridge', 'city', 20, 0.7, 12),
    ('Q11303', 'Skyscraper', 'city', 60, 0.6, 30), ('Q177305', 'Viewpoint', 'city', 45, 1.2, 5), ('Q12518', 'Tower', 'city', 45, 1, 7),
    ('Q142031', 'Cable car', 'fun', 45, 1.2, 6), ('Q498002', 'Cable car', 'fun', 60, 1.2, 6), ('Q1576693', 'Cable car', 'fun', 60, 1.2, 6),
    ('Q483453', 'Fountain', 'city', 20, 1, 8), ('Q12327290', 'Memorial', 'history', 40, 1.1, 6), ('Q5003624', 'Memorial', 'history', 40, 0.9, 10),
    ('Q4989906', 'Monument', 'history', 25, 0.9, 6),
    ('Q219760', 'Bazaar', 'city', 75, 1.6, 4), ('Q330284', 'Market', 'city', 60, 1.6, 4),
    ('Q97495053', 'Shopping', 'city', 60, 0.9, 9), ('Q31374404', 'Shopping', 'city', 90, 0.8, 12), ('Q216107', 'Shopping', 'city', 60, 0.6, 16),
    ('Q174782', 'Square', 'city', 30, 1, 6), ('Q28662786', 'Landmark', 'city', 20, 1, 8), ('Q863454', 'Pier', 'city', 45, 1, 7), ('Q787113', 'Promenade', 'city', 45, 1.2, 5),
    ('Q79007', 'Street', 'city', 45, 0.8, 8),
    ('Q6017969', 'Viewpoint', 'nature', 40, 1.5, 3), ('Q40080', 'Beach', 'fun', 150, 1.5, 4), ('Q34038', 'Waterfall', 'nature', 60, 1.2, 5),
    ('Q177380', 'Hot spring', 'nature', 90, 1.1, 4), ('Q334743', 'Cenote', 'nature', 75, 1.5, 3), ('Q35509', 'Cave', 'nature', 75, 1.1, 6), ('Q150784', 'Canyon', 'nature', 120, 1, 6),
    ('Q631305', 'Rock formation', 'nature', 60, 1.2, 7), ('Q954501', 'Rock formation', 'nature', 60, 1.2, 6), ('Q736917', 'Rock formation', 'nature', 60, 1.1, 10), ('Q653208', 'Rock formation', 'nature', 60, 1.1, 9),
    ('Q8072', 'Volcano', 'nature', 240, 0.5, 14), ('Q35666', 'Glacier', 'nature', 180, 1, 10), ('Q83471', 'Geyser', 'nature', 45, 1.2, 5), ('Q45776', 'Fjord', 'nature', 240, 1, 8),
    ('Q25391', 'Dunes', 'nature', 120, 1.2, 5), ('Q107679', 'Cliffs', 'nature', 60, 1.3, 5), ('Q185113', 'Cape', 'nature', 60, 0.8, 12),
    ('Q46169', 'National park', 'nature', 240, 0.8, 8), ('Q1377575', 'Wildlife reserve', 'nature', 240, 1, 4), ('Q1714375', 'Wildlife reserve', 'nature', 240, 1, 5),
    ('Q22698', 'Park', 'nature', 60, 1, 6), ('Q1107656', 'Garden', 'nature', 60, 1.2, 5), ('Q4421', 'Forest', 'nature', 90, 0.8, 10),
    ('Q187223', 'Lagoon', 'nature', 75, 1, 8), ('Q184358', 'Reef', 'nature', 180, 1, 8), ('Q39594', 'Bay', 'nature', 240, 0.6, 12),
    ('Q23442', 'Island', 'nature', 180, 0.5, 14), ('Q23397', 'Lake', 'nature', 75, 0.6, 14), ('Q133056', 'Mountain pass', 'nature', 150, 0.8, 8),
    ('Q39816', 'Valley', 'nature', 120, 0.8, 8), ('Q8502', 'Mountain', 'nature', 150, 0.45, 18), ('Q179049', 'Nature reserve', 'nature', 120, 0.8, 8), ('Q130003', 'Ski resort', 'fun', 240, 0.8, 5),
    ('Q7138926', 'Landmark', 'city', 40, 0.8, 14), ('Q3284499', 'Landmark', 'city', 40, 0.8, 14), ('Q481289', 'Landmark', 'city', 30, 0.8, 16),
    ('Q39614', 'Cemetery', 'history', 45, 0.7, 14), ('Q3950', 'Historic house', 'history', 60, 0.9, 10), ('Q1343246', 'Historic house', 'history', 75, 0.9, 12), ('Q1802963', 'Historic house', 'history', 60, 0.9, 12),
    ('Q74047', 'Ghost town', 'history', 75, 0.8, 12), ('Q483110', 'Stadium', 'fun', 75, 0.35, 45),
    ('Q676050', 'Old town', 'city', 90, 1, 6), ('Q15243209', 'Old town', 'city', 90, 0.8, 9), ('Q123705', 'Neighbourhood', 'city', 75, 0.6, 18),
    ('world heritage', 'World Heritage', 'history', 90, 0.9, 8), ('Q570116', 'Sight', 'city', 60, 1, 7), ('Q1329623', 'Arts centre', 'museums', 75, 0.8, 15),
    ('Q1497375', 'Landmark', 'city', 45, 0.9, 20),
]

# Wikidata also files whole towns, stations, offices and the like under these.
DOUBTFUL = set('''Q839954 Q123705 Q570116 Q179049 Q39594 Q79007 Q174782 Q40080 Q23442 Q39816 Q22698 Q57821 Q150784 Q187223 Q184358 Q107679 Q25391 Q33506 Q23413
    Q676050 Q15243209 Q1497375 Q130003 Q74047 Q1329623 Q185113 Q4421 Q16748868 Q57346 Q219760 Q330284 Q6017969'''.split()) | {'world heritage'}

def famous():
    """The hand-picked sights in famous.txt, as (title of the Wikipedia page, name to show, kind or '', 'lat lng' or '')."""
    found = {}
    for line in (Path(__file__).parent / 'famous.txt').read_text(encoding='utf8').splitlines():
        group, _, titles = line.partition(': ')
        if not titles or line.startswith('#'): continue
        for entry in filter(None, map(str.strip, titles.split(';'))):
            entry, _, place = entry.partition(' @ ')
            title, _, name = entry.partition(' = ')
            old = found.get(title, (title, '', '', ''))
            found[title] = (title, name or old[1], group[1:] if group.startswith('@') else old[2], place or old[3])
    # "Jama Masjid, Delhi" and "Taman Sari (Yogyakarta)" need no place: it is clear from the trip.
    return [(title, name or re.sub(r'\s*\([^)]*\)$', '', title).split(', ')[0], kind, place) for title, name, kind, place in found.values()]
