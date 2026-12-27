"""Draws the flat map under each activity's route (BW-2), once, from open Ordnance Survey data.

Heights: OS Terrain 50. Water, woods, rock, roads, streets and buildings: OS VectorMap District.
The map holds no text and no route: the page draws the route over it (src/components/TrailMap.astro),
placed by src/trails/maps.json, which records the square of the OS grid each picture covers.

Usage: python scripts/data/maps.py <name> [style] [outdir]     (styles: see STYLES)
Inputs: src/trails/routes/<name>.json, data/raw/terr50_gagg_gb.zip, data/raw/vmd/<square>.zip
Contains OS data (c) Crown copyright and database right 2026 (Open Government Licence v3).
"""
import io
import json
import struct
import sys
import zipfile

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

PLACES = 'src/trails/maps.json'
WIDTH, HEIGHT = 1600, 1200  # as src/trails/map.ts
SS = 2  # drawn this many times larger, then reduced, for smooth edges
MARGIN = 0.07  # clear space round the route, as a share of the picture

STYLES = {
    # A walker's map: green valleys, straw slopes, pale grey tops.
    'day': {
        'heights': [(0, '#c3d3a4'), (150, '#cfd9ac'), (300, '#dcdcb2'), (500, '#ddd0a8'), (700, '#d2c2a6'), (850, '#d3cbc0'), (1085, '#f0eeea')],
        'water': '#8fb8cf', 'shore': '#5f8fae', 'wood': ('#8fb07c', 0.62), 'rock': ('#6d6258', 0.42),
        'contour': ('#8a6f4c', 0.22, 0.42), 'road': ('#ffffff', '#9c917f'), 'main': ('#f2c879', '#93703a'),
        'rail': '#6c6560', 'building': '#c4b8a6', 'sea': '#a9c8d8', 'light': 0.62, 'dark': '#3c3a52',
    },
    # The same map by night, in the Creative View's navy.
    'night': {
        'heights': [(0, '#1d3436'), (150, '#23403d'), (300, '#30493f'), (500, '#494f43'), (700, '#5d584f'), (850, '#76716c'), (1085, '#a9a9ad')],
        'water': '#16457a', 'shore': '#3f78ad', 'wood': ('#173a31', 0.7), 'rock': ('#0d1220', 0.4),
        'contour': ('#c9d3e2', 0.07, 0.15), 'road': ('#a9b1be', '#141b2c'), 'main': ('#d8c08c', '#141b2c'),
        'rail': '#7d8494', 'building': '#3f4a5c', 'sea': '#16406f', 'light': 0.95, 'dark': '#060a18',
    },
}


def rgb(hexa):
    return np.array([int(hexa[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def square_of(e, n):
    """The 100 km square a point is in, e.g. 'SH'."""
    letters = 'ABCDEFGHJKLMNOPQRSTUVWXYZ'
    x, y = int(e // 100000), int(n // 100000)
    first = (19 - y) - (19 - y) % 5 + (x + 10) // 5
    second = (19 - y) * 5 % 25 + x % 5
    return letters[first] + letters[second]


class Frame:
    """The square of the OS grid the picture shows, and its pixels."""

    def __init__(self, route):
        p = np.array([q[:2] for s in route['segments'] for q in s], float)
        (e0, n0), (e1, n1) = p.min(0), p.max(0)
        across = max((e1 - e0) / (1 - 2 * MARGIN), (n1 - n0) / (1 - 2 * MARGIN) * WIDTH / HEIGHT, 2000)
        down = across * HEIGHT / WIDTH
        self.w, self.e = (e0 + e1 - across) / 2, (e0 + e1 + across) / 2
        self.s, self.n = (n0 + n1 - down) / 2, (n0 + n1 + down) / 2
        self.cols, self.rows = WIDTH * SS, HEIGHT * SS
        self.metre = self.cols / across  # pixels per metre
        self.squares = sorted({square_of(e, n) for e in (self.w, self.e) for n in (self.s, self.n)})

    def pixels(self, pts):
        return np.column_stack([(pts[:, 0] - self.w) * self.metre, (self.n - pts[:, 1]) * self.metre])


# ---- heights ----

def heights(f):
    """The ground's height at every pixel, smoothly curved between the 50 m grid's points."""
    pad = 300
    w, s = np.floor((f.w - pad) / 50) * 50, np.floor((f.s - pad) / 50) * 50
    cols, rows = int((f.e + pad - w) // 50) + 1, int((f.n + pad - s) // 50) + 1
    grid = np.full((rows, cols), np.nan, np.float32)  # south row first
    with zipfile.ZipFile('data/raw/terr50_gagg_gb.zip') as outer:
        names = outer.namelist()
        for e in range(int(w // 10000), int((w + cols * 50) // 10000) + 1):
            for n in range(int(s // 10000), int((s + rows * 50) // 10000) + 1):
                tile = f'/{square_of(e * 1e4, n * 1e4)}{e % 10}{n % 10}_'.lower()
                hit = [x for x in names if tile in x.lower() and x.endswith('.zip')]
                if not hit:
                    continue  # all sea
                with zipfile.ZipFile(io.BytesIO(outer.read(hit[0]))) as inner:
                    text = inner.read(next(x for x in inner.namelist() if x.lower().endswith('.asc'))).decode()
                lines = text.split('\n')
                head = {k.lower(): float(v) for k, v in (x.split() for x in lines[:5])}
                body = lines[6] if lines[5].lower().startswith('nodata') else lines[5]
                first = lines.index(body)
                a = np.array(' '.join(lines[first:]).split(), np.float32).reshape(int(head['nrows']), int(head['ncols']))[::-1]
                i, j = int((head['xllcorner'] - w) / 50), int((head['yllcorner'] - s) / 50)
                r0, r1, c0, c1 = max(j, 0), min(j + a.shape[0], rows), max(i, 0), min(i + a.shape[1], cols)
                if r1 > r0 and c1 > c0:
                    grid[r0:r1, c0:c1] = a[r0 - j:r1 - j, c0 - i:c1 - i]
    grid = np.nan_to_num(grid, nan=-1.0)
    # OS Terrain 50's values stand at the middle of each cell.
    x = (f.w + (np.arange(f.cols) + 0.5) / f.metre - w) / 50 - 0.5
    y = (f.n - (np.arange(f.rows) + 0.5) / f.metre - s) / 50 - 0.5
    return nd.map_coordinates(grid, np.meshgrid(y, x, indexing='ij'), order=3, mode='nearest').astype(np.float32)


# ---- the vector layers ----

def table(data, field):
    """One text column of a .dbf file."""
    count, head, size = struct.unpack('<IHH', data[4:12])
    at, i = 1, 32
    while data[i] != 13:
        name = data[i:i + 11].split(b'\0')[0].decode()
        if name.upper() == field.upper():
            return [data[head + k * size + at:head + k * size + at + data[i + 16]].decode('latin1').strip() for k in range(count)]
        at += data[i + 16]
        i += 32
    raise KeyError(field)


def shapes(f, layer, field=None):
    """Every shape of a layer that touches the frame: (its rings or lines in pixels, its `field`)."""
    for square in f.squares:
        try:
            z = zipfile.ZipFile(f'data/raw/vmd/{square.lower()}.zip')
        except FileNotFoundError:
            print(f'  no data for {square}: skipped')
            continue
        with z:
            name = next((x for x in z.namelist() if x.endswith(f'{square}_{layer}.shp')), None)
            if name is None:
                continue
            data = z.read(name)
            values = table(z.read(name[:-4] + '.dbf'), field) if field else None
        i, k = 100, 0
        while i < len(data):
            words, = struct.unpack('>I', data[i + 4:i + 8])
            if struct.unpack('<I', data[i + 8:i + 12])[0] in (3, 5):
                x0, y0, x1, y1 = struct.unpack('<4d', data[i + 12:i + 44])
                if x1 >= f.w and x0 <= f.e and y1 >= f.s and y0 <= f.n:
                    parts, points = struct.unpack('<2I', data[i + 44:i + 52])
                    starts = [*struct.unpack(f'<{parts}I', data[i + 52:i + 52 + 4 * parts]), points]
                    p = f.pixels(np.frombuffer(data, '<f8', points * 2, i + 52 + 4 * parts).reshape(-1, 2))
                    yield [p[a:b] for a, b in zip(starts, starts[1:])], values[k] if values else None
            i += 8 + words * 2
            k += 1


def areas(f, layer):
    """0..1 where a layer's areas are."""
    im = Image.new('L', (f.cols, f.rows))
    d = ImageDraw.Draw(im)
    for rings, _ in shapes(f, layer):
        for ring in rings:
            if len(ring) < 3:
                continue
            x, y = ring[:, 0], ring[:, 1]
            # Outer rings run clockwise on the ground, so the other way in pixels (y points down).
            hole = np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y) < 0
            d.polygon([tuple(q) for q in ring], fill=0 if hole else 255)
    return np.asarray(im, np.float32) / 255


def strokes(f, lines, width):
    """0..1 where lines of `width` finished pixels run."""
    im = Image.new('L', (f.cols, f.rows))
    d = ImageDraw.Draw(im)
    w = max(1, round(width * SS))
    for line in lines:
        q = [tuple(p) for p in line]
        d.line(q, fill=255, width=w, joint='curve')
        if w > 3:  # round ends, so two roads meeting leave no notch
            for x, y in (q[0], q[-1]):
                d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=255)
    return np.asarray(im, np.float32) / 255


# ---- the picture ----

def draw(f, look):
    h = heights(f)
    cell = 1 / f.metre
    top, relief = np.percentile(h, 99.8), np.ptp(h)
    # Lower hills use more of the colours, or they would be one flat green. Not a city: it has no hills.
    stretch = np.clip(1085 / max(top, 1), 1, 1.7) if relief > 100 and top < 900 else 1
    stops = [(m / stretch, c) for m, c in look['heights']]
    out = np.stack([np.interp(h, [s[0] for s in stops], [rgb(s[1])[c] for s in stops]) for c in range(3)], -1).astype(np.float32)

    def lay(mask, colour, strength=1.0):
        a = (mask * strength)[..., None]
        out[:] = out * (1 - a) + rgb(colour) * a

    wood, (colour, strength) = areas(f, 'Woodland'), look['wood']
    lay(wood, colour, strength)

    # Light from the north-west, as maps have it, with a little from the other sides so no face is lost.
    blur = 22 * f.metre  # the 50 m grid's own steps would show as facets
    gy, gx = np.gradient(nd.gaussian_filter(h, blur), cell)
    steep = 1.5
    up = 1 / np.sqrt(1 + steep ** 2 * (gx ** 2 + gy ** 2))
    shade = np.zeros_like(h)
    for bearing, weight in ((315, 0.6), (270, 0.2), (360, 0.2)):
        b, e = np.radians(bearing), np.radians(45)
        # gx rises to the east; gy rises down the picture, which is south.
        lit = (-gx * np.sin(b) + gy * np.cos(b)) * steep * up * np.cos(e) + up * np.sin(e)
        shade += weight * np.clip(lit, 0, 1)
    flat = np.sin(np.radians(45))
    dark = np.clip((flat - shade) / flat, 0, 1)[..., None] * look['light']
    light = np.clip((shade - flat) / (1 - flat), 0, 1)[..., None] * look['light'] * 0.45

    # Contours: every 50 m, or closer together on a map of a smaller place; every fifth one stronger.
    # Only where the ground has a slope to show.
    across = f.e - f.w
    step, bolder = (50, 1) if across > 12000 else (20, 1.4) if across > 6000 else (10, 1.6)
    colour, thin, thick = look['contour']
    slope = np.maximum(np.hypot(gx, gy), 0.02)
    for step, width, strength in ((step, 0.75, thin * bolder), (step * 5, 1.1, thick * bolder)) if relief > 100 else ():
        away = np.abs((h + step / 2) % step - step / 2) / slope / cell  # pixels from the line
        lay(np.clip(width * SS / 2 + 0.5 - away, 0, 1) * (h > 5), colour, strength)

    rock = strokes(f, [r for s, _ in shapes(f, 'Ornament') for r in s if len(r) > 1], 0.5)
    lay(rock, *look['rock'])

    out[:] = out * (1 - dark) + rgb(look['dark']) * out * dark
    out[:] = out + (1 - out) * light

    lay(strokes(f, [s for r, _ in shapes(f, 'SurfaceWater_Line') for s in r], 0.9), look['shore'], 0.45)
    for layer, colour in (('TidalWater', look['sea']), ('SurfaceWater_Area', look['water'])):
        water = areas(f, layer)
        lay(water, colour)
        lay(np.clip(water - nd.minimum_filter(water, 2 * SS - 1), 0, 1), look['shore'])

    if f.metre * 1000 / SS > 110:  # buildings only where they are more than specks
        lay(areas(f, 'Building'), look['building'], 0.8)
    lay(strokes(f, [s for r, _ in shapes(f, 'RailwayTrack') for s in r], 1.1), look['rail'])
    roads = {'minor': [], 'main': [], 'big': []}
    for rings, kind in shapes(f, 'Road', 'CLASSIFICA'):
        k = kind.lower()
        roads['big' if 'motorway' in k or 'primary' in k or 'a road' in k else 'main' if 'b road' in k else 'minor'].extend(rings)
    grow = 1.0 if f.metre * 1000 / SS < 110 else 1.35
    for kind, width, (fill, edge) in (('minor', 1.1, look['road']), ('main', 2.0, look['road']), ('big', 2.6, look['main'])):
        if roads[kind]:
            lay(strokes(f, roads[kind], (width + 1.5) * grow), edge, 0.8)
            lay(strokes(f, roads[kind], width * grow), fill)
    return np.clip(out, 0, 1)


def main():
    name = sys.argv[1]
    style = sys.argv[2] if len(sys.argv) > 2 else 'day'
    folder = sys.argv[3] if len(sys.argv) > 3 else 'public/trails'
    with open(f'src/trails/routes/{name}.json', encoding='utf8') as file:
        f = Frame(json.load(file))
    print(f'{name}: {(f.e - f.w) / 1000:.1f} x {(f.n - f.s) / 1000:.1f} km, squares {f.squares}')
    im = Image.fromarray((draw(f, STYLES[style]) * 255 + 0.5).astype(np.uint8)).resize((WIDTH, HEIGHT), Image.LANCZOS)
    im.save(f'{folder}/{name}-{style}.webp', quality=80, method=6)
    with open(PLACES, encoding='utf8') as file:
        places = json.load(file)
    places[name] = {'west': round(f.w, 1), 'north': round(f.n, 1), 'metres': round(f.e - f.w, 1)}
    with open(PLACES, 'w', encoding='utf8', newline='\n') as file:
        json.dump(places, file, indent=2, sort_keys=True)
        file.write('\n')


if __name__ == '__main__':
    main()
