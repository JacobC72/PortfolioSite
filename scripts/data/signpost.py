"""Finishes the landing's signpost (LS-6): twice the size, plainer weathered wood, light that matches the scene.

Starts from the cut-out made by `npm run data:signpost` from the generated image, so the design, the
boards and their places stay exactly the same. The photograph gives the shape and the broad light;
what changes is:
  - the teal light on its left side goes: the scene's moon is up to the right, so those faces are in shade;
  - stains and scratches are evened out, the wood greyed, and finer grain drawn in at the new size;
  - a faint cool edge of moonlight along the top and right edges;
  - the lantern's brass becomes plain dark iron; its flame and the light on the wood stay warm.

Usage: python scripts/data/signpost.py [cutout.webp] [out.webp]
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

SRC = sys.argv[1] if len(sys.argv) > 1 else 'data/raw/signpost/cutout.webp'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'public/scene/signpost.webp'
K = 2  # output pixels per source pixel; board positions (src/scene/signpost.ts) stay in source pixels

im = Image.open(SRC).convert('RGBA')
W, H = im.size
big = np.asarray(im.resize((W * K, H * K), Image.LANCZOS), np.float32) / 255
rgb, a = big[..., :3], big[..., 3]
# A crisp edge at the new size: steepen the enlarged matte about its middle.
a = np.clip((a - 0.5) * 1.9 + 0.5, 0, 1)
y, x = np.mgrid[0:H * K, 0:W * K].astype(np.float32) / K
rng = np.random.default_rng(7)


def smooth(lo, hi, v):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def blur(v, s):
    """Blur inside the cut-out only, so the empty background never bleeds in. s = (down, across) or one number."""
    s = np.multiply(s, K)
    return nd.gaussian_filter(v * a, s) / np.maximum(nd.gaussian_filter(a, s), 1e-3)


lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
# The hook and lantern: everything right of the arms' points.
metal = ((x > 672) | ((x > 632) & (y < 452))) & (y > 430) & (y < 805)
metal = nd.gaussian_filter(metal.astype(np.float32), 1.0)

# Which way the grain runs: across the boards, down the post.
board = np.zeros_like(lum)
for x0, y0, x1, y1 in ((243, 130, 645, 380), (316, 424, 668, 544), (312, 597, 674, 716), (148, 772, 392, 893)):
    board = np.maximum(board, ((x > x0) & (x < x1) & (y > y0) & (y < y1)).astype(np.float32))
side = smooth(0.02, 0.10, rgb[..., 2] - rgb[..., 0]) * (1 - metal)  # the teal faces
side = np.clip(nd.gaussian_filter(nd.grey_dilation(side, size=(5, 5)), 1.5), 0, 1)

# Broad light from the photograph, with the stains between it and the grain mostly taken out.
grain = np.where(board > 0, lum - blur(lum, (2.2, 9)), lum - blur(lum, (9, 2.2)))
stains = np.where(board > 0, blur(lum, (2.2, 9)), blur(lum, (9, 2.2)))
broad = np.where(board > 0, blur(lum, 34), blur(lum, (30, 7)))

# Scratches carved into two boards: covered with clean grain from further along the same board.
for x0, y0, x1, y1, shift in ((352, 618, 388, 706, 62), (536, 612, 612, 708, -120), (376, 474, 404, 522, 60)):
    m = ((x > x0) & (x < x1) & (y > y0) & (y < y1)).astype(np.float32)
    m = np.clip(nd.gaussian_filter(m, 4 * K) * 1.6, 0, 1)
    for layer in (grain, stains):
        layer += m * (np.roll(layer, -shift * K, 1) - layer)

# The grain's light and dark are eased towards a limit, not cut off, so it keeps its texture.
grain = np.where(grain > 0, 0.07 * np.tanh(grain / 0.07), 0.16 * np.tanh(grain / 0.16))
wood = broad + 0.45 * (stains - broad) + 0.8 * grain

# Grain finer than the photograph could hold: long streaks, with a few fine cracks.
noise = rng.standard_normal(lum.shape).astype(np.float32)


def streaks(along, across, seed_shift):
    n = np.roll(noise, seed_shift, (0, 1))
    h = nd.gaussian_filter(n, (across, along))
    v = nd.gaussian_filter(n, (along, across))
    s = np.where(board > 0, h / h.std(), v / v.std())
    return s


fine = 0.6 * streaks(26, 0.7, (0, 0)) + 0.4 * streaks(70, 1.6, (311, 97))
cracks = smooth(2.1, 3.0, streaks(60, 0.9, (77, 501)))
wood = wood * (1 + 0.085 * fine) * (1 - 0.35 * cracks)

# Weathered: silver-grey with a little brown left in it.
tint = np.array([1.11, 0.99, 0.85], np.float32)
out = wood[..., None] * tint * 1.06
# The photograph's lower arm and post are nearly black: lifted, so they read against the hill.
lower = smooth(740, 800, y) * np.where(x < 398, 1.0, 0.45) + 0.35 * smooth(372, 390, y) * (1 - smooth(740, 800, y)) * (1 - board)
out *= (1 + lower)[..., None]
# A pale sliver on the post's right edge, left from an arm cut out of the photograph: the wood beside it instead.
m = ((x > 484) & (x < 500) & (y > 755) & (y < 905)).astype(np.float32)
m = np.clip(nd.gaussian_filter(m, 2 * K) * 1.5, 0, 1)[..., None]
out += m * (np.roll(out, 26 * K, 1) - out)
# The left faces: in shade, just cool enough to read against the night.
shade = np.minimum(blur(lum, (12, 2)), 0.3) * (1 + 0.10 * fine) * 0.42
out = out * (1 - side[..., None]) + (shade[..., None] * np.array([0.88, 0.98, 1.12], np.float32)) * side[..., None]

# Moonlight from the upper right: a thin edge where the wood turns towards it.
soft = nd.gaussian_filter(a, 1.6 * K)
gy, gx = np.gradient(soft)
edge = np.clip((-gx * 0.75 + gy * 0.65) * 1.0, 0, None)
edge = np.clip(edge / 0.10, 0, 1) * (1 - metal) * (1 - smooth(660, 760, y) * 0.5)
out += (edge * 0.2 * (1 + 0.15 * fine))[..., None] * np.array([0.82, 0.93, 1.08], np.float32)

# The lantern's light on the wood nearest it: warm, and gone within a board's length.
d = np.hypot(x - 752, (y - 690) * 1.15)
warm = np.clip(1 - d / 300, 0, 1) ** 2.0 * (1 - side)
out = out * (1 + warm[..., None] * np.array([1.75, 0.45, -0.45], np.float32))

# Plain dark iron, except what glows.
lit = smooth(0.34, 0.62, lum) * smooth(0.05, 0.2, rgb[..., 0] - rgb[..., 2]) * smooth(630, 655, y) * (1 - smooth(738, 752, y))
glass = smooth(0, 1, 2.2 * (1 - np.hypot((x - 754) / 40, (y - 700) / 42)))  # the flame's core is white, not warm
lit = np.clip(nd.gaussian_filter(np.maximum(lit, glass * smooth(0.3, 0.6, lum)), 1.5), 0, 1)
iron = lum[..., None] * np.array([0.92, 0.80, 0.68], np.float32) * 0.62
iron *= (1 + 1.6 * (1 - smooth(560, 640, y)))[..., None]  # the hook and handle, thin and dark against the hill
lantern = iron * (1 - lit[..., None]) + rgb * lit[..., None]
out = out * (1 - metal[..., None]) + lantern * metal[..., None]

res = np.dstack([np.clip(out, 0, 1), a])
Image.fromarray((res * 255 + 0.5).astype(np.uint8), 'RGBA').save(OUT, quality=84, alpha_quality=90, method=6)
print(OUT, (W * K, H * K))
