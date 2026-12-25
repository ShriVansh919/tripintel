#!/usr/bin/env python3
"""A typical year in popular places, to suggest where to go each month.

    python3 scripts/seasons.py <folder>

Averages the last two full years of daily weather from Open-Meteo (CC BY 4.0) and writes src/data/seasons.json.
Open-Meteo counts each of these as 52 requests and allows 600 a minute, so this takes about 8 minutes. It resumes where it stopped.
"""
import datetime, json, sys, time, urllib.parse, urllib.request
from pathlib import Path

PLACES = {
    'India': 'Jaipur Udaipur Jaisalmer Jodhpur Agra Varanasi Delhi Mumbai Kochi Munnar Alappuzha Madurai Mysore Hampi Goa Darjeeling Gangtok Shillong Srinagar Leh Manali Shimla Rishikesh Amritsar Khajuraho Ooty Puducherry Bhubaneswar Kolkata Pushkar'.split() + ['Port Blair', 'Bhuj'],
    'Nepal': ['Kathmandu', 'Pokhara'], 'Bhutan': ['Paro'], 'Sri Lanka': ['Kandy', 'Galle'], 'Maldives': ['Malé'], 'Thailand': ['Bangkok', 'Chiang Mai', 'Phuket'], 'Vietnam': ['Hanoi', 'Hoi An', 'Ho Chi Minh City'],
    'Cambodia': ['Siem Reap'], 'Indonesia': ['Ubud', 'Yogyakarta'], 'Malaysia': ['Kuala Lumpur', 'George Town'], 'Singapore': ['Singapore'], 'Japan': ['Tokyo', 'Kyoto', 'Sapporo'], 'South Korea': ['Seoul'], 'China': ['Beijing', 'Shanghai'],
    'United Arab Emirates': ['Dubai'], 'Oman': ['Muscat'], 'Jordan': ['Petra'], 'Georgia': ['Tbilisi'], 'Uzbekistan': ['Samarkand'], 'Turkey': ['Istanbul', 'Goreme'], 'Egypt': ['Cairo', 'Luxor'], 'Morocco': ['Marrakesh'], 'Kenya': ['Nairobi'],
    'South Africa': ['Cape Town'], 'Greece': ['Athens', 'Santorini'], 'Italy': ['Rome', 'Venice', 'Florence'], 'Spain': ['Barcelona', 'Granada'], 'Portugal': ['Lisbon'], 'France': ['Paris', 'Nice'], 'Switzerland': ['Interlaken'], 'Austria': ['Vienna'],
    'Czechia': ['Prague'], 'United Kingdom': ['London', 'Edinburgh'], 'Iceland': ['Reykjavík'], 'Netherlands': ['Amsterdam'], 'Peru': ['Cusco'], 'New Zealand': ['Queenstown'], 'Australia': ['Sydney'], 'United States': ['New York', 'San Francisco'],
}
folder = Path(sys.argv[1])
data = Path(__file__).resolve().parent.parent / 'src/data'
towns = json.loads((data / 'places.json').read_text())
aliases = json.loads((data / 'aliases.json').read_text())
year = datetime.date.today().year
seasons, lost = {}, []

def find(name, country):
    names = {name, *([aliases[name.lower()]] if isinstance(aliases, dict) and isinstance(aliases.get(name.lower()), str) else [])}
    return max((t for t in towns if t[0] in names and t[1] == country), key=lambda t: t[4], default=None)

def fetch(url):
    for wait in (5, 20, 60, 0):
        try:
            return urllib.request.urlopen(url, timeout=40).read()
        except OSError:
            if not wait:
                raise
            time.sleep(wait)

for country, names in PLACES.items():
    for name in names:
        town = find(name, country)
        if not town:
            lost.append(f'{name}, {country}')
            continue
        file = folder / f'{town[0]}-{country}.json'
        if not file.exists():
            query = urllib.parse.urlencode({'latitude': round(town[2], 1), 'longitude': round(town[3], 1), 'start_date': f'{year - 2}-01-01', 'end_date': f'{year - 1}-12-31', 'daily': 'temperature_2m_max,temperature_2m_min,precipitation_sum', 'timezone': 'auto'})
            file.write_bytes(fetch(f'https://archive-api.open-meteo.com/v1/archive?{query}'))
            time.sleep(5.6)
        daily = json.loads(file.read_text())['daily']
        months = []
        for month in range(1, 13):
            days = [(h, l, r or 0) for d, h, l, r in zip(daily['time'], daily['temperature_2m_max'], daily['temperature_2m_min'], daily['precipitation_sum']) if int(d[5:7]) == month and h is not None and l is not None]
            months.append([round(sum(d[0] for d in days) / len(days)), round(sum(d[1] for d in days) / len(days)), round(30 * sum(d[2] >= 1 for d in days) / len(days))])
        seasons[f'{town[0]}|{country}'] = months

(data / 'seasons.json').write_text(json.dumps(seasons, ensure_ascii=False, separators=(',', ':')) + '\n')
print(len(seasons), 'places | not on the map:', lost)
