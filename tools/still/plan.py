# Which pieces of the picture map to draw, and how finely: python3 tools/still/plan.py <snapshot.json> > tools/still/plan.json
import json, math, sys
AZ, TILT, SZ = 25, 38, 1024; a = math.radians(AZ); s = math.sin(math.radians(TILT))
meta = json.load(open('web/public/city/meta.json')); snap = json.load(open(sys.argv[1])); LAT0, LON0 = meta['lat0'], meta['lon0']; p = math.radians(LAT0)
MLAT = 111132.954 - 559.822*math.cos(2*p) + 1.175*math.cos(4*p); MLON = 111412.84*math.cos(p) - 93.5*math.cos(3*p) + 0.118*math.cos(5*p)
uv = lambda x, z: (math.cos(a)*x + math.sin(a)*z, (math.sin(a)*x - math.cos(a)*z)*s)
def cells(pts, S, pad): return {(math.floor((u+du)/S), math.floor((v+dv)/S)) for u, v in pts for du in (-pad[0], 0, pad[0]) for dv in (-pad[1], 0, pad[1])}
def area(x0, z0, x1, z1, S):
    st = S/3; return {(math.floor(u/S), math.floor(v/S)) for i in range(int((x1-x0)/st)+1) for j in range(int((z1-z0)/st)+1) for u, v in [uv(x0+i*st, z0+j*st)]}
P = [uv((e['lon']-LON0)*MLON, -(e['lat']-LAT0)*MLAT) for e in snap['up'] if e['source'] == 'uvec-places']
fine = area(-2300, -1500, 1900, 2500, 512) | cells(P, 512, (330, 200))
mid = area(-6500, -5600, 6300, 3000, 1024)
wide = set(); S = 2048
for k in ('g', 'f'):
    T = 1000 if k == 'g' else 4000
    for x, y in meta['tiles'][k]:
        for i in range(0, T+1, 500):
            for j in range(0, T+1, 500): u, v = uv(x*T+i, -(y*T+j)); wide.add((math.floor(u/S), math.floor(v/S)))
    if k == 'g': break
json.dump({'az': AZ, 'tilt': TILT, 'size': SZ, 'margin': 96, 'levels': [{'id': 'a', 'mpp': .5, 'chunks': sorted(fine)}, {'id': 'b', 'mpp': 1, 'chunks': sorted(mid)}, {'id': 'c', 'mpp': 2, 'chunks': sorted(wide)}]}, sys.stdout, separators=(',', ':'))
print({k: len(v) for k, v in (('a', fine), ('b', mid), ('c', wide))}, 'u', min(i for i, _ in wide), max(i for i, _ in wide), 'v', min(j for _, j in wide), max(j for _, j in wide), file=sys.stderr)
