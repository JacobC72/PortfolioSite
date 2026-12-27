"""Draws the ground of the night scene once (LS-2), as a panorama from the fixed camera.

Shape: Welsh Government 1 m LiDAR near the lake and summit, OS Terrain 50 beyond it. The metre
grid is too coarse close to the camera, so boulders, rock faces and tussocks are added there.
Output, for each view in VIEWS (bearing across, elevation down):
  ground.webp               the ground in the sky's own faint light, haze included; clear where
                            there is sky or lake water, so the live sky and lake show through
  ground-key.webp           how much more the moon lights each point, shadows included
  ground-key-portrait.webp  the same for the moon's place in the portrait frame
  ground-side*.webp         the ridge to the right, seen only when the camera swings over to a star

Usage: python scripts/data/ground.py [scale] [outdir]   (scale 0.5 = quick draft)
Inputs: data/raw/lidar/*.tif (see fetch notes in public/scene/CREDITS.md), scripts/data/terrain/terrain.*
"""
import glob
import json
import os
import re
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from scipy import ndimage as nd

SCALE = float(sys.argv[1]) if len(sys.argv) > 1 else 1.0
OUT = sys.argv[2] if len(sys.argv) > 2 else 'public/scene'
CACHE = 'data/raw/lidar/cache'
EAST, NORTH, EYE = 262000.0, 354850.0, 10.0
# name: bearings from and to, elevations top and bottom, pixels across (src/scene/shaders/ground.ts).
VIEWS = {'ground': (156.0, 300.0, 24.0, -30.0, 4096), 'ground-side': (297.0, 345.0, 34.0, -24.0, 1376)}
SS = 2  # samples per pixel each way
E0, N0, SIZE = 258000, 351000, 6000  # the LiDAR square, south-west corner, metres
LAKE = 599.6
# Broad light from the open sky to the left, and the moon's direction (bearing, elevation).
SKYLIGHT = (120.0, 34.0)
# As look.ts places it: the landscape frame, then the portrait one.
MOONS = ((206.0, 26.0), (247.0, 27.0))


def direction(bearing, elevation):
    b, e = np.radians(bearing), np.radians(elevation)
    return np.array([np.sin(b) * np.cos(e), np.cos(b) * np.cos(e), np.sin(e)], np.float32)


# ---- the maps, prepared once and cached ----

def shadow(h, bearing, elevation, cell, soft):
    """1 where the light reaches, 0 in shadow, softened by `soft` metres per metre of distance."""
    b, t = np.radians(bearing), np.tan(np.radians(elevation))
    worst = np.full(h.shape, -1e9, np.float32)
    s = cell * 1.5
    while s < 1800:
        dx, dy = np.sin(b) * s / cell, np.cos(b) * s / cell
        blocker = nd.shift(h, (-dy, -dx), order=1, mode='nearest', prefilter=False)
        np.maximum(worst, (blocker - h - s * t) / (s * soft + cell), out=worst)
        s *= 1.13
    return np.clip(0.5 - worst, 0, 1).astype(np.float32)


def openness(h, cell):
    """The share of the sky each point sees (0..1), from its horizon in 10 directions."""
    total = np.zeros(h.shape, np.float32)
    for a in np.arange(10) * 2 * np.pi / 10:
        top = np.zeros(h.shape, np.float32)
        s = cell * 1.5
        while s < 900:
            blocker = nd.shift(h, (-np.cos(a) * s / cell, -np.sin(a) * s / cell), order=0, mode='nearest', prefilter=False)
            np.maximum(top, (blocker - h) / s, out=top)
            s *= 1.7
        total += 1 / (1 + top * top)  # cos² of the horizon angle
    return total / 10


def boulder_tile(n=1024, cells=26):
    """A repeating tile of angular stones, heights 0..1."""
    out = np.zeros((n, n), np.float32)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n * cells
    r = np.random.default_rng(3)
    for j in range(cells):
        for i in range(cells):
            if r.random() > 0.62:
                continue
            cx, cy = i + r.random(), j + r.random()
            rad = 0.18 + 0.55 * r.random() ** 2.2
            m = int(np.ceil((rad * 1.5) * n / cells))
            ix = (int(cx * n / cells) + np.arange(-m, m + 1)) % n
            iy = (int(cy * n / cells) + np.arange(-m, m + 1)) % n
            dx = (x[0, ix][None, :] - cx + cells / 2) % cells - cells / 2
            dy = (y[iy, 0][:, None] - cy + cells / 2) % cells - cells / 2
            # A stone is the inside of a few random planes: flat faces and edges, not a dome.
            h = np.full((len(iy), len(ix)), rad * (0.5 + 0.5 * r.random()), np.float32)
            tilt = r.normal(0, 0.25, 2)
            h += dx * tilt[0] + dy * tilt[1]
            for a in r.random(7) * 2 * np.pi:
                steep = 1.2 + 2.5 * r.random()
                h = np.minimum(h, (rad * (0.75 + 0.35 * r.random()) - dx * np.cos(a) - dy * np.sin(a)) * steep)
            sub = np.ix_(iy, ix)
            out[sub] = np.maximum(out[sub], h)
    return out / 0.75


def noise_tile(n=1024, period=8):
    """Repeating smooth noise, about one bump every `period` pixels, mean 0, spread 1."""
    f = np.fft.fft2(np.random.default_rng(5).normal(size=(n, n)))
    k = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.fftfreq(n)[None, :]) * period
    t = np.fft.ifft2(f * np.exp(-((k - 1) / 0.75) ** 2)).real
    return (t / t.std()).astype(np.float32)


def cloud_tile(n=1024):
    """Repeating patchy noise with bumps of every size, mean 0, spread 1."""
    f = np.fft.fft2(np.random.default_rng(11).normal(size=(n, n)))
    k = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.fftfreq(n)[None, :]) * n
    t = np.fft.ifft2(f * np.where(k < 2, 0, 1 / np.maximum(k, 1) ** 1.05)).real
    return (t / t.std()).astype(np.float32)


def prepare():
    os.makedirs(CACHE, exist_ok=True)
    if os.path.exists(f'{CACHE}/done'):
        return
    import tifffile
    h = np.zeros((SIZE, SIZE), np.float32)  # row 0 = south
    for f in glob.glob('data/raw/lidar/*.tif'):
        e, n = (int(v) * 1000 for v in re.search(r'_(\d{3})(\d{3})_', f).groups())
        if E0 <= e < E0 + SIZE and N0 <= n < N0 + SIZE:
            h[n - N0:n - N0 + 1000, e - E0:e - E0 + 1000] = tifffile.imread(f)[::-1]
    print('lidar range', h.min(), h.max(), 'missing', int((h < 1).sum()))
    # Water: flat ground at Glaslyn's level, joined to a point in the middle of the lake.
    flat = (np.abs(h - LAKE) < 0.3) & (nd.maximum_filter(h, 5) - nd.minimum_filter(h, 5) < 0.25)
    labels, _ = nd.label(flat)
    water = labels == labels[354600 - N0, 261600 - E0]
    level = h[354400 - N0, 263100 - E0]  # Llyn Llydaw, just in view on the widest screens
    flat = (np.abs(h - level) < 0.3) & (nd.maximum_filter(h, 5) - nd.minimum_filter(h, 5) < 0.25)
    labels, _ = nd.label(flat)
    water |= labels == labels[354400 - N0, 263100 - E0]
    print('Llydaw level', level)
    water = nd.binary_fill_holes(nd.binary_dilation(water, iterations=2))
    ys, xs = np.nonzero(water)
    print('Glaslyn', water.sum() / 1e4, 'ha', xs.min() + E0, xs.max() + E0, ys.min() + N0, ys.max() + N0)
    rough = nd.gaussian_filter(np.abs(h - nd.gaussian_filter(h, 3)), 3)
    half = h.reshape(SIZE // 2, 2, SIZE // 2, 2).mean((1, 3))
    print('roughness percentiles', np.percentile(rough[2500:4500:5, 2500:4500:5], [10, 25, 50, 75, 90, 97]))
    # Prefiltered, so the smooth lookup passes through the measured heights and keeps their edges.
    np.save(f'{CACHE}/height.npy', nd.spline_filter(h, 3, output=np.float32, mode='nearest'))
    np.save(f'{CACHE}/water.npy', nd.gaussian_filter(water.astype(np.float32), 0.8))
    np.save(f'{CACHE}/rough.npy', rough[::2, ::2])
    np.save(f'{CACHE}/open.npy', openness(half, 2))
    np.save(f'{CACHE}/skyshadow.npy', shadow(half, *SKYLIGHT, 2, 0.18))
    np.save(f'{CACHE}/stones.npy', boulder_tile())
    np.save(f'{CACHE}/noise.npy', noise_tile())
    open(f'{CACHE}/done', 'w').close()


def prepare_moon(i):
    f = f'{CACHE}/moon-{MOONS[i][0]:g}-{MOONS[i][1]:g}.npy'
    if not os.path.exists(f):
        h = np.load(f'{CACHE}/height.npy')
        np.save(f, shadow(h.reshape(SIZE // 2, 2, SIZE // 2, 2).mean((1, 3)), *MOONS[i], 2, 0.03))


# ---- sampling ----
M = {}


def load():
    if M:
        return
    for k in ('height', 'water', 'rough', 'open', 'skyshadow', 'stones', 'noise'):
        M[k] = np.load(f'{CACHE}/{k}.npy', mmap_mode='r')
    for i, (b, e) in enumerate(MOONS):
        M[f'moon{i}'] = np.load(f'{CACHE}/moon-{b:g}-{e:g}.npy', mmap_mode='r')
    M['cloud'] = cloud_tile()
    M['stones'], M['noise'] = np.array(M['stones']), np.array(M['noise'])
    meta = json.load(open('scripts/data/terrain/terrain.json'))
    n = meta['cols'] * meta['rows']
    raw = np.fromfile('scripts/data/terrain/terrain.bin', np.int16, n).reshape(meta['rows'], meta['cols'])
    M['far'] = nd.zoom(raw.astype(np.float32) * meta['heightScale'], 1)
    M['meta'] = meta


def lookup(name, e, n, cell):
    a = M[name]
    x, y = np.clip((e - E0) / cell - 0.5, 0, a.shape[1] - 1.001), np.clip((n - N0) / cell - 0.5, 0, a.shape[0] - 1.001)
    return bilinear(a, x, y)


def bilinear(a, x, y):
    i, j = x.astype(np.int32), y.astype(np.int32)
    u, v = (x - i).astype(np.float32), (y - j).astype(np.float32)
    return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v


def cubic(a, x, y):
    """Smooth (B-spline) lookup, so the metre grid never shows as facets."""
    i, j = x.astype(np.int32), y.astype(np.int32)
    u, v = (x - i).astype(np.float32), (y - j).astype(np.float32)

    def w(t):
        return ((1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6)
    wu, wv, out = w(u), w(v), 0
    ny, nx = a.shape
    for q in range(4):
        jj = np.clip(j + q - 1, 0, ny - 1)
        out = out + wv[q] * sum(wu[p] * a[jj, np.clip(i + p - 1, 0, nx - 1)] for p in range(4))
    return out


def tile(name, e, n, size, angle):
    """Looks a repeating tile up, `size` metres across, turned by `angle` so repeats don't line up."""
    a = M[name]
    k = a.shape[0]
    c, s = np.cos(angle), np.sin(angle)
    x = ((e - EAST) * c - (n - NORTH) * s) / size * k + 1e5 * k
    y = ((e - EAST) * s + (n - NORTH) * c) / size * k + 1e5 * k
    i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    u, v = (x - i).astype(np.float32), (y - j).astype(np.float32)
    i0, j0 = i % k, j % k
    i1, j1 = (i0 + 1) % k, (j0 + 1) % k
    return (a[j0, i0] * (1 - u) + a[j0, i1] * u) * (1 - v) + (a[j1, i0] * (1 - u) + a[j1, i1] * u) * v


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def base(e, n):
    near = cubic(M['height'], np.clip((e - E0) - 0.5, 0, SIZE - 1.01), np.clip((n - N0) - 0.5, 0, SIZE - 1.01))
    m = M['meta']
    inside = np.minimum(np.minimum(e - E0, E0 + SIZE - e), np.minimum(n - N0, N0 + SIZE - n))
    w = smooth(10, 160, inside)
    if w.min() >= 1:
        return near
    far = cubic(M['far'], np.clip((e - m['east0']) / 50 - 0.5, 0, m['cols'] - 1.01), np.clip((n - m['north0']) / 50 - 0.5, 0, m['rows'] - 1.01))
    return near * w + far * (1 - w)


def rockiness(e, n):
    """0 = grass, 1 = bare rock: from the measured roughness and steepness, with ragged edges."""
    r = lookup('rough', e, n, 2)
    edge = tile('cloud', e, n, 900, 0.4) * 0.12 + tile('cloud', e, n, 130, 1.9) * 0.10
    return smooth(0.17, 0.62, r + edge * 0.9)


def detail(e, n, r, rock):
    """Height the metre grid misses, metres. Each size fades out where it is too small to see."""
    out = np.zeros(e.shape, np.float32)
    for size, stones, height, angle in ((95, 95 / 26, 1.5, 0.3), (37, 37 / 26, 0.62, 1.3), (13, 0.5, 0.21, 2.2)):
        fade = smooth(1.0, 3.0, stones / (r * 0.0007 + 1e-6) / 6)
        if fade.max() <= 0:
            continue
        cluster = smooth(-0.35, 1.1, tile('noise', e, n, size * 24, angle + 1) + rock * 1.1 - 0.75)
        out += np.maximum(tile('stones', e, n, size, angle), 0) * height * fade * cluster
    calm = smooth(380, 40, r)
    for size, amp_rock, amp_grass, angle in ((330, 0.17, 0.05, 0.9), (140, 0.10, 0.035, 1.7), (61, 0.05, 0.03, 2.6), (27, 0.022, 0.024, 3.3), (12, 0.009, 0.014, 4.4)):
        wave = size / 128
        fade = smooth(1.5, 4.0, wave / (r * 0.0007 + 1e-6))
        if fade.max() <= 0:
            continue
        v = tile('noise', e, n, size, angle)
        # The survey already holds the big shapes, so far off this is only a little roughness.
        out += fade * calm * (amp_rock * rock * np.maximum(v, -0.6) + amp_grass * (1 - rock) * v)
    return out


def surface(e, n, r):
    w = lookup('water', e, n, 1)
    rock = rockiness(e, n)
    shore = 1 - smooth(0.02, 0.5, w)
    return base(e, n) + detail(e, n, r, rock) * shore


def size_of(view):
    bearing0, bearing1, top, bottom, width = VIEWS[view]
    w = int(width * SCALE) // 32 * 32
    return w, int(round(w * (top - bottom) / (bearing1 - bearing0)))


def render(job):
    view, columns = job
    bearing0, bearing1, TOP, BOTTOM, width = VIEWS[view]
    fine = width / (bearing1 - bearing0) / 28.4 * SCALE  # detail, against the full-size main picture
    WIDTH, HEIGHT = size_of(view)
    load()
    eye = M['eye'] if 'eye' in M else None
    if eye is None:
        m = M['meta']
        eye = float(bilinear(M['far'], np.array([(EAST - m['east0']) / 50 - 0.5]), np.array([(NORTH - m['north0']) / 50 - 0.5]))[0]) + EYE
        M['eye'] = eye
    W, H = WIDTH * SS, HEIGHT * SS
    b = np.radians(bearing0 + (columns + 0.5) / W * (bearing1 - bearing0))[None, :]
    steps = int(7600 * fine)
    r = np.geomspace(4, 18500, steps)[:, None]
    e, n = EAST + np.sin(b) * r, NORTH + np.cos(b) * r
    m = M['meta']
    ok = (e > m['east0'] + 60) & (e < m['east0'] + 50 * m['cols'] - 60) & (n > m['north0'] + 60) & (n < m['north0'] + 50 * m['rows'] - 60)
    # In bands of distance, so the far ones skip the fine detail that cannot be seen there.
    far_off = np.broadcast_to(r, e.shape)
    h = np.concatenate([surface(e[a:a + 400], n[a:a + 400], far_off[a:a + 400]) for a in range(0, steps, 400)])
    drop = r * r / (2 * 6371000 * 1.15)  # the Earth's curve, less refraction
    slope = np.where(ok, (h - drop - eye) / r, -9)
    top = np.maximum.accumulate(slope, 0)
    want = np.tan(np.radians(TOP - (np.arange(H) + 0.5) / H * (TOP - BOTTOM)))
    rgb = np.zeros((H, columns.size, 3), np.float32)
    key = np.zeros((H, columns.size, len(MOONS)), np.float32)
    alpha = np.zeros((H, columns.size), np.float32)
    lit_from = direction(*SKYLIGHT)
    ks = np.stack([np.searchsorted(top[:, c], want) for c in range(columns.size)], 1)
    hit = (ks < steps) & (ks > 0)
    yy, cc = np.nonzero(hit)
    k = ks[yy, cc]
    a0, a1 = slope[k - 1, cc], slope[k, cc]
    t = np.clip((want[yy] - a0) / np.maximum(a1 - a0, 1e-9), 0, 1)
    rr = r[k - 1, 0] * (1 - t) + r[k, 0] * t
    bb = b[0, cc]
    pe, pn = EAST + np.sin(bb) * rr, NORTH + np.cos(bb) * rr
    d = np.maximum(rr * 0.0007 / fine, 0.02)
    gx = (surface(pe + d, pn, rr) - surface(pe - d, pn, rr)) / (2 * d)
    gy = (surface(pe, pn + d, rr) - surface(pe, pn - d, rr)) / (2 * d)
    inv = 1 / np.sqrt(1 + gx * gx + gy * gy)
    normal = np.stack([-gx * inv, -gy * inv, inv], 1).astype(np.float32)
    rock = rockiness(pe, pn)
    rock = np.maximum(rock, smooth(0.80, 0.55, inv) * 0.9)
    inside = smooth(10, 160, np.minimum(np.minimum(pe - E0, E0 + SIZE - pe), np.minimum(pn - N0, N0 + SIZE - pn)))
    sees = lookup('open', pe, pn, 2) * inside + 0.8 * (1 - inside)
    # Colour: grey rhyolite with pale lichen and dark wet streaks; dull moorland grass between.
    v1, v2, v3 = tile('cloud', pe, pn, 1700, 0.7), tile('cloud', pe, pn, 310, 2.1), tile('cloud', pe, pn, 23, 1.1)
    near = smooth(900, 40, rr)
    stone = np.array([0.170, 0.168, 0.172], np.float32) * np.exp(0.20 * v1 + 0.20 * v2 + 0.16 * v3 * near)[:, None]
    grass = np.array([0.105, 0.098, 0.060], np.float32) * np.exp(0.20 * v1 + 0.16 * v2 + 0.22 * v3 * near)[:, None]
    dead = smooth(-0.4, 1.4, v1 + 0.6 * v2)[:, None]
    grass = grass * (1 - dead) + grass * np.array([1.45, 1.3, 1.15], np.float32) * dead
    albedo = stone * rock[:, None] + grass * (1 - rock[:, None])
    shade = lookup('skyshadow', pe, pn, 2) * inside + (1 - inside)
    broad = np.clip((normal @ lit_from + 0.05) / 1.05, 0, 1) * (0.12 + 0.88 * shade)
    ambient = sees ** 2 * (0.06 + 0.20 * normal[:, 2]) + 1.15 * broad
    light = albedo * ambient[:, None]
    far = 1 - np.exp(-rr / 9000)
    haze = np.array([0.062, 0.068, 0.085], np.float32)
    rgb[yy, cc] = light * (1 - far)[:, None] + haze * far[:, None]
    for i, moon in enumerate(MOONS):
        lit = np.clip(normal @ direction(*moon), 0, 1) * (lookup(f'moon{i}', pe, pn, 2) * inside + (1 - inside) * 0.6)
        key[yy, cc, i] = lit * albedo.mean(1) * (1 - far)
    land = 1 - smooth(0.35, 0.65, lookup('water', pe, pn, 1))
    alpha[yy, cc] = land
    rgb *= alpha[..., None]
    key *= alpha[..., None]

    def shrink(a):
        return a.reshape(H // SS, SS, -1, SS, *a.shape[2:]).mean((1, 3))
    return shrink(rgb), shrink(key), shrink(alpha), top[-1].max(), eye


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def moon_ratio(moonlit, colour):
    """How strongly the moon lights each point against the night's own light, at half the size. The
    site multiplies it into the full-size picture, so moonlit slopes keep their detail and colour."""
    h, w = moonlit.shape[0] // 2 * 2, moonlit.shape[1] // 2 * 2

    def half(a):
        return a[:h, :w].reshape(h // 2, 2, w // 2, 2).mean((1, 3))
    grey = colour @ np.array([0.2126, 0.7152, 0.0722])
    ratio = np.clip(half(moonlit) / np.maximum(half(grey), 0.012), 0, 3)
    # A little of the light around it, so a small dip is dim rather than a black hole.
    return ratio * 0.7 + nd.gaussian_filter(ratio, 7) * 0.3


def save(view, parts):
    rgb, key, alpha = (np.concatenate([p[i] for p in parts], 1) for i in range(3))
    print(view, 'highest ridge', np.degrees(np.arctan(max(p[3] for p in parts))), 'eye', parts[0][4])
    solid = np.maximum(alpha, 1e-3)[..., None]
    colour, moonlit = rgb / solid, key / solid
    # Fill the clear parts with the nearest ground colour, so edges don't pick up a dark rim.
    clear = alpha < 0.5
    away, (iy, ix) = nd.distance_transform_edt(clear, return_indices=True)
    colour[clear], moonlit[clear] = colour[iy[clear], ix[clear]], moonlit[iy[clear], ix[clear]]
    deep = away > 8  # never seen: flat, so it costs nothing to store
    colour[deep], moonlit[deep] = 0.03, 0
    img = np.dstack([srgb(colour * 2), alpha])
    Image.fromarray((img * 255 + 0.5).astype(np.uint8), 'RGBA').save(f'{OUT}/{view}.webp', quality=82, method=6, alpha_quality=90)
    names = [f'{view}-key', f'{view}-key-portrait'] if view == 'ground' else [f'{view}-key']
    for i, name in enumerate(names):
        k = Image.fromarray((srgb(moon_ratio(moonlit[..., i], colour) / 3) * 255 + 0.5).astype(np.uint8), 'L')
        k.save(f'{OUT}/{name}.webp', quality=75, method=6)
    for f in [view, *names]:
        print(f, os.path.getsize(f'{OUT}/{f}.webp') // 1024, 'KB')


if __name__ == '__main__':
    t0 = time.time()
    prepare()
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(3) as pool:
        list(pool.map(prepare_moon, range(len(MOONS))))
        print(f'maps ready {time.time() - t0:.0f} s', flush=True)
        # VIEW=ground-side draws one view; WINDOW=210,240 draws only those bearings, for a quick look.
        for view in os.environ.get('VIEW', ','.join(VIEWS)).split(','):
            b0, b1 = VIEWS[view][:2]
            lo, hi = (float(v) for v in os.environ.get('WINDOW', f'{b0},{b1}').split(','))
            first, last = (int((v - b0) / (b1 - b0) * size_of(view)[0] * SS) // 64 * 64 for v in (lo, hi))
            save(view, list(pool.map(render, [(view, np.arange(a, a + 64)) for a in range(first, last, 64)])))
            print(f'{view} {size_of(view)} done at {time.time() - t0:.0f} s', flush=True)
