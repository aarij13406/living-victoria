"""Tours made from what UVEC publishes: its founder walks, ocean tech across the region, and UVEC's year in the places it happened.
Writes tours/tours.json beside the tiles (the format is at the top of web/src/live/tours.ts). Every word comes from UVEC's own list or
calendar; nothing is made up for a stop. UVEC_DATA names a folder with copies of the three files (the test uses it)."""
import datetime, json, math, os, re, sys, urllib.request, zoneinfo
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'tools', 'bake'))
from geo import CITY, E, N, S, W, fwd

def load(name):
    d = os.environ.get('UVEC_DATA')
    if d: return open(os.path.join(d, name), encoding='utf8').read()
    q = urllib.request.Request('https://www.uvec.ca/' + ('' if name.endswith('.ics') else 'data/') + name, headers={'user-agent': 'open-data-client/1.0'})
    return urllib.request.urlopen(q, timeout=60).read().decode()
def xz(lat, lon): x, n = fwd(lon, lat); return round(float(x)), round(-float(n))
def on(lat, lon): return lat is not None and lon is not None and S < lat < N and W < lon < E

P = {p['id']: p for p in json.loads(load('companies.json')) if on(p.get('lat'), p.get('lng'))}
def stop(p, k=0):
    x, z = xz(p['lat'], p['lng']); where = re.sub(r', (Victoria|Saanich|Sidney), BC.*$|, BC.*$', '', p.get('address') or '')
    return dict(n=p['name'], x=x, z=z, t=p['blurb'] + (f'\n\n{where}' if where else ''), u=p.get('website'))
def near(ps):
    """from the southernmost, each time on to the nearest left"""
    ps = sorted(ps, key=lambda p: p['lat']); out = ps[:1]; left = ps[1:]
    while left: a = out[-1]; b = min(left, key=lambda p: math.hypot(p['lat'] - a['lat'], (p['lng'] - a['lng']) * .66)); out.append(b); left.remove(b)
    return out

tours = []
for w in json.loads(load('walks.json')):
    s = [stop(P[i]) for i in w['stops'] if i in P]
    if len(s) > 2: tours.append(dict(id=w['id'], title=w['name'], about=w['blurb'], credit='UVEC', stops=s))
s = near([p for p in P.values() if p.get('sector') == 'Ocean tech'])
if len(s) > 2: tours.append(dict(id='ocean-tech', title='Ocean tech, coast to campus', about='The companies and labs in Greater Victoria that work on the sea, from UVEC’s map.', credit='UVEC', stops=[stop(p) for p in s]))

def year():
    text = re.sub(r'\r?\n[ \t]', '', load('luma.ics')); un = lambda v: re.sub(r'\\([,;\\])', r'\1', v).strip(); out = []; seen = set()
    for e in text.split('BEGIN:VEVENT')[1:]:
        f = lambda k: (re.search(rf'^{k}[^:\n]*:(.*)$', e, re.M) or [None, ''])[1]
        g = re.match(r'([-\d.]+);([-\d.]+)', f('GEO')); d = re.match(r'(\d{8}T\d{6})Z', f('DTSTART'))
        if not g or not d or not on(float(g[1]), float(g[2])): continue
        t = datetime.datetime.strptime(d[1], '%Y%m%dT%H%M%S').replace(tzinfo=datetime.timezone.utc)
        if t > datetime.datetime.now(datetime.timezone.utc): continue
        t = t.astimezone(zoneinfo.ZoneInfo(CITY['tz'])); out.append((t, un(f('SUMMARY')), float(g[1]), float(g[2])))
    out.sort(); st = []
    for t, name, lat, lon in out:
        x, z = xz(lat, lon); st.append(dict(n=name, x=x, z=z, t=f'{t:%A}, {t:%B} {t.day}, {t.year}.', u='https://luma.com/uvec'))
    return out, st
ev, st = year()
if len(st) > 2: tours.append(dict(id='uvec-year', title='UVEC’s year, where it happened', about=f'{len(st)} events from the UVEC calendar, {ev[0][0]:%B %Y} to {ev[-1][0]:%B %Y}: UVEC’s own and those it took part in or listed.', credit='UVEC', stops=st))
os.makedirs(sys.argv[1] + '/tours', exist_ok=True); json.dump(dict(tours=tours), open(sys.argv[1] + '/tours/tours.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('tours', {t['id']: len(t['stops']) for t in tours})
