"""Real ground and real roofs for Victoria, from the laser survey of Natural Resources Canada: the HRDEM Mosaic, 1 m, which has the
bare ground (dtm) and the top of whatever stands on it (dsm). Open Government Licence - Canada.

  ground   writes ras/dtm10.npy, the 10 m grid tools/bake/fill_dtm.py starts from; it fills what was not surveyed from the open
           elevation tiles.
  roofs    gives a height to each building in overture/building.parquet that has neither a height nor a count of floors. What is
           recorded there stays. A building newer than the survey measures nearly nothing and keeps the usual estimate.

  steps    writes steps.pkl for tools/bake/bake.py: the roofs of the landmarks in bake.json, and of large buildings with a tower or
           several levels, as slabs one on another where the laser saw them. This is what gives a dome its shape.

LIDAR_SOURCE names another copy of the rasters, with %s for dtm or dsm (the test uses it)."""
import json, math, os, pickle, re, sys, time
from concurrent.futures import ThreadPoolExecutor
import duckdb, numpy as np, rasterio, shapely, shapely.geometry
from rasterio.enums import Resampling
from rasterio.features import rasterize, shapes as outlines
from rasterio.warp import transform, transform_bounds
from rasterio.windows import from_bounds
from scipy import ndimage
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'tools', 'bake'))
from geo import CITY_DIR, GX0, TILE, TX0, TX1, TY0, TY1, fwd, inv

SOURCE = os.environ.get('LIDAR_SOURCE') or '/vsicurl/https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-1m/1_3-mosaic-1m-%s.tif'
G = sys.argv[1]; N_END = (TY1 + 1) * TILE; t0 = time.time()
def log(*a): print(f'[{time.time() - t0:6.1f}] lidar:', *a, flush=True)

def read(kind, w, s, e, n, cell):
    """the raster over a lon/lat box at about `cell` metres: (values with nan for nothing, transform, crs), or None off its edge"""
    for attempt in range(3):
        try:
            with rasterio.open(SOURCE % kind) as d:
                b = transform_bounds('EPSG:4326', d.crs, w, s, e, n, densify_pts=21)
                win = from_bounds(b[0] - 20, b[1] - 20, b[2] + 20, b[3] + 20, d.transform).round_offsets().round_lengths()
                h, k = max(1, round(win.height * abs(d.transform.e) / cell)), max(1, round(win.width * d.transform.a / cell))
                z = d.read(1, window=win, out_shape=(h, k), boundless=True, masked=True, resampling=Resampling.average if cell > 1.5 else Resampling.nearest).astype('f4').filled(np.nan)
                z[(z < -100) | (z > 3000)] = np.nan
                return z, d.window_transform(win) * rasterio.Affine.scale(win.width / k, win.height / h), d.crs
        except rasterio.errors.RasterioIOError:
            if attempt == 2: raise
            time.sleep(3 * (attempt + 1))

def ground():
    W, H = round((TX1 - TX0 + 1) * TILE / 10), round((TY1 - TY0 + 1) * TILE / 10); out = np.full((H, W), np.nan, 'f4'); B = 200      # 2 km blocks
    def block(rc):
        r, c = rc; r1, c1 = min(H, r + B), min(W, c + B)
        X, N = np.meshgrid(GX0 + (np.arange(c, c1) + .5) * 10, N_END - (np.arange(r, r1) + .5) * 10); lon, lat = inv(X, N)
        z, at, crs = read('dtm', lon.min(), lat.min(), lon.max(), lat.max(), 5)
        x, y = (np.array(v).reshape(X.shape) for v in transform('EPSG:4326', crs, lon.ravel(), lat.ravel())); i, j = ~at * (x, y)
        return r, r1, c, c1, ndimage.map_coordinates(z, [j - .5, i - .5], order=1, mode='constant', cval=np.nan)
    with ThreadPoolExecutor(8) as ex:
        for r, r1, c, c1, z in ex.map(block, [(r, c) for r in range(0, H, B) for c in range(0, W, B)]): out[r:r1, c:c1] = z
    share = float(np.isfinite(out).mean()); log(f'ground surveyed over {share:.0%} of the frame')
    if share < .03: raise SystemExit('the laser survey does not cover this place')
    os.makedirs(G + '/ras', exist_ok=True); np.save(G + '/ras/dtm10.npy', out)
    if os.path.exists(G + '/ras/dtm10f.npy'): os.remove(G + '/ras/dtm10f.npy')      # made without the survey

def height_of(v, area):
    """one height for a building from what the laser saw within its outline, or None"""
    v = v[np.isfinite(v)]
    if len(v) < 8: return None
    # a house is as high as its ridge; a large building is drawn as one block, so its height is that of most of its roof, not of a tower or a mast
    h = float(np.percentile(v, 90 if area < 500 else 65))
    if area < 300 and h > max(9.0, 1.1 * math.sqrt(area)): h = float(np.median(v))      # a tree over a small house
    return round(h, 1) if 2.2 < h < 120 else None

def roofs():
    p = G + '/overture/building.parquet'; con = duckdb.connect()
    rows = con.execute(f"select id, wkb from '{p}' where height is null and num_floors is null").fetchall()
    total = con.execute(f"select count(*) from '{p}'").fetchone()[0]; geo = shapely.from_wkb([bytes(r[1]) for r in rows]); at = shapely.get_coordinates(shapely.centroid(geo)); x, n = fwd(at[:, 0], at[:, 1])
    tiles = {}
    for k, t in enumerate(zip((x // 1000).astype(int), (n // 1000).astype(int))): tiles.setdefault(t, []).append(k)
    def tile(ks):
        b = shapely.total_bounds(geo[ks]); top, bare = read('dsm', *b, 1), read('dtm', *b, 1); z = top[0] - bare[0]
        if not np.isfinite(z).any(): return []
        def to(c): return np.column_stack(transform('EPSG:4326', top[2], c[:, 0], c[:, 1]))
        shapes = shapely.transform(geo[ks], to); area = shapely.area(shapes); lab = rasterize([(g, i + 1) for i, g in enumerate(shapes)], out_shape=z.shape, transform=top[1], dtype='i4'); got = []
        for i, sl in enumerate(ndimage.find_objects(lab, len(ks))):
            if sl is None: continue
            h = height_of(z[sl][lab[sl] == i + 1], area[i])
            if h: got.append((rows[ks[i]][0], h))
        return got
    out = []
    with ThreadPoolExecutor(6) as ex:
        for got in ex.map(tile, [np.array(v) for v in tiles.values()]): out += got
    log(f'{len(out)} of {len(rows)} buildings without a height were measured; {total - len(rows)} of {total} had one recorded')
    if not out: return
    with open(G + '/roofs.csv', 'w') as f: f.write('id,h\n' + ''.join(f'{i},{h}\n' for i, h in out))
    con.execute(f"copy (select b.* replace (coalesce(b.height, r.h) as height) from '{p}' b left join read_csv('{G}/roofs.csv', header=true, columns={{'id':'varchar','h':'double'}}) r using (id)) to '{p}.new' (format parquet)")
    assert con.execute(f"select count(*) from read_parquet('{p}.new')").fetchone()[0] == total
    os.replace(p + '.new', p)

NAMED = [re.compile(p, re.I) for p, *_ in json.load(open(os.path.join(CITY_DIR, 'bake.json'), encoding='utf8')).get('landmarks', [])]
def slabs(z, mask, at, crs, fine):
    """(height of the main block, [(outline in local metres, from, to)]) of what stands within `mask`, or None if one block says it all"""
    m = ndimage.binary_erosion(mask) if mask.sum() > 60 else mask      # trees beside a wall lean over it
    z = np.where(m & np.isfinite(z), z, 0); z = ndimage.median_filter(z, 3) if not fine else z; v = z[m & (z > 2)]
    if len(v) < 40: return None
    top, base = float(np.percentile(v, 99.7 if fine else 97)), float(np.percentile(v, 35 if fine else 40))
    if top - base < (3 if fine else 5) or base < 2.5: return None
    if fine: cuts = np.arange(base + 1, top, max(1.5, (top - base) / 22))
    else: cuts = base + (top - base) * np.array([.3, .62] if top - base > 9 else [.45])
    out = []; least = 5 if fine else 60; cuts = [*cuts, top + (cuts[1] - cuts[0] if len(cuts) > 1 else 0) * .5]
    for a, b, lo in zip(cuts, cuts[1:], [base, *((p + q) / 2 for p, q in zip(cuts, cuts[1:]))] if fine else [base, *cuts]):
        on = z > a; on = on if fine else ndimage.binary_opening(on, iterations=2)
        if not on.any(): continue
        hi = (a + b) / 2 if fine else float(np.median(z[on & (z <= b)])) if (on & (z <= b)).any() else b
        if hi - lo < .5: continue
        for g, k in outlines(on.astype('u1'), mask=on, transform=at):
            q = shapely.geometry.shape(g).buffer(.6).buffer(-.6).simplify(.8 if fine else 1.4)
            for q in shapely.get_parts(q):
                if q.geom_type != 'Polygon' or q.area < least: continue
                def back(c): lo_, la_ = transform(crs, 'EPSG:4326', c[:, 0], c[:, 1]); return np.column_stack(fwd(np.array(lo_), np.array(la_)))
                q = shapely.transform(q, back)
                if q.is_valid: out.append((q, round(float(lo), 2), round(float(hi), 2)))
    return (round(base, 2), out) if out else None

def steps():
    rows = duckdb.connect().execute(f"select id, wkb, coalesce(name, ''), height from '{G}/overture/building.parquet'").fetchall()
    geo = shapely.from_wkb([bytes(r[1]) for r in rows]); at = shapely.get_coordinates(shapely.centroid(geo)); x, n = fwd(at[:, 0], at[:, 1]); kx = math.cos(math.radians(float(at[:, 1].mean()))); size = shapely.area(geo) * 111200 * 111320 * kx
    pick = {}
    for k, r in enumerate(rows):
        fine = any(p.search(r[2]) for p in NAMED)
        if fine and size[k] > 25 or size[k] > 700: pick.setdefault((int(x[k] // 1000), int(n[k] // 1000)), []).append((k, fine))
    def tile(ks):
        idx = np.array([k for k, _ in ks]); b = shapely.total_bounds(geo[idx]); top, bare = read('dsm', *b, 1), read('dtm', *b, 1); z = top[0] - bare[0]; got = {}
        def to(c): return np.column_stack(transform('EPSG:4326', top[2], c[:, 0], c[:, 1]))
        for (k, fine), g in zip(ks, shapely.transform(geo[idx], to)):
            c0, r1 = ~top[1] * g.bounds[:2]; c1, r0 = ~top[1] * g.bounds[2:]; r0, r1, c0, c1 = max(0, int(r0) - 2), int(r1) + 3, max(0, int(c0) - 2), int(c1) + 3; w = z[r0:r1, c0:c1]
            if not w.size or not np.isfinite(w).any(): continue
            t = top[1] * rasterio.Affine.translation(c0, r0); mask = rasterize([(g, 1)], out_shape=w.shape, transform=t, dtype='u1').astype(bool); rec = rows[k][3]
            if rec and np.isfinite(w[mask]).any() and np.nanpercentile(w[mask], 99) < .6 * rec: continue      # what stands there now is newer than the survey
            s = slabs(w, mask, t, top[2], fine)
            if s: got[rows[k][0]] = s
            if fine: log('landmark', repr(rows[k][2]), f'{size[k]:.0f} m2,', f'{s[0]} m and {len(s[1])} pieces up to {max(q[2] for q in s[1])} m' if s else 'one block')
        return got
    out = {}
    with ThreadPoolExecutor(6) as ex:
        for got in ex.map(tile, pick.values()): out.update(got)
    pickle.dump(out, open(G + '/steps.pkl', 'wb'), protocol=5); log(f'{len(out)} of {sum(map(len, pick.values()))} large buildings and landmarks have their roofs in steps, {sum(len(s[1]) for s in out.values())} pieces')

with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY=4, GDAL_HTTP_RETRY_DELAY=2, VSI_CACHE=True):
    ground(); roofs(); steps()
