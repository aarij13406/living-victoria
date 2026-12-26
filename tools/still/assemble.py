# Cuts the drawn pieces into a pyramid of 512-pixel tiles:  python3 tools/still/assemble.py <pieces> <out>
import json, os, sys, glob, re
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageEnhance
src, out = sys.argv[1:3]; plan = json.load(open(os.path.join(os.path.dirname(__file__), 'plan.json'))); SZ, T = plan['size'], 512; Z = {'a': 0, 'b': 1, 'c': 2}
def tone(im, when):
    if when == 'night': return im.point([min(255, round(255*(i/255)**.74)) for i in range(256)]*3)
    return ImageEnhance.Contrast(ImageEnhance.Color(im.point([min(255, round(255*(i/255)**.93)) for i in range(256)]*3)).enhance(1.14)).enhance(1.05)
def save(im, when, z, x, y):
    d = f'{out}/{when}/{z}'; os.makedirs(d, exist_ok=True); im.save(f'{d}/{x}_{y}.webp', quality=82 if z else 80, method=5)
def cut(f):
    when, l, i, j = re.match(r'.*/(\w+)-(\w)-(-?\d+)_(-?\d+)\.png$', f).groups(); im = tone(Image.open(f).convert('RGB'), when); X, Y = int(i)*SZ//T, -(int(j)+1)*SZ//T
    for a in range(SZ//T):
        for b in range(SZ//T): save(im.crop((a*T, b*T, a*T+T, b*T+T)), when, Z[l], X+a, Y+b)
def up(job):
    when, z, x, y, have = job; im = Image.new('RGB', (2*T, 2*T), (9, 14, 32) if when == 'night' else (62, 108, 122))
    for a in (0, 1):
        for b in (0, 1):
            f = f'{out}/{when}/{z-1}/{2*x+a}_{2*y+b}.webp'
            if os.path.exists(f): im.paste(Image.open(f), (a*T, b*T))
    save(im.resize((T, T), Image.LANCZOS), when, z, x, y)
if __name__ == '__main__':
    fs = sorted(glob.glob(src + '/**/*.png', recursive=True)); want = sum(len(l['chunks']) for l in plan['levels']); meta = {k: plan[k] for k in ('az', 'tilt')} | {'mpp': plan['levels'][0]['mpp'], 'tile': T, 'has': {}}
    with ProcessPoolExecutor() as ex:
        list(ex.map(cut, fs, chunksize=4))
        for when in ('day', 'night'):
            n = sum(os.path.basename(f).startswith(when) for f in fs); print(when, n, 'of', want); assert n == want
            ls = lambda z: {tuple(map(int, os.path.basename(f)[:-5].split('_'))) for f in glob.glob(f'{out}/{when}/{z}/*.webp')}
            # a finely drawn patch outside the middle ring also gives the step below it, so zooming in never blurs on the way
            a = ls(0); b = ls(1); list(ex.map(up, [(when, 1, x, y, 0) for x, y in {(x//2, y//2) for x, y in a} - b if all((2*x+i, 2*y+k) in a for i in (0, 1) for k in (0, 1))]))
            for z in range(3, 8): list(ex.map(up, [(when, z, x, y, 0) for x, y in {(x//2, y//2) for x, y in ls(z-1)}]))
        for z in range(8): meta['has'][z] = sorted(f'{x}_{y}' for x, y in {tuple(map(int, os.path.basename(f)[:-5].split('_'))) for f in glob.glob(f'{out}/day/{z}/*.webp')})
    json.dump(meta, open(f'{out}/meta.json', 'w'), separators=(',', ':')); print({z: len(v) for z, v in meta['has'].items()})
