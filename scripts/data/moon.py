"""Makes public/scene/moon.webp: the moon's near side as seen from the Earth, north up (SKY-3).

Source: NASA's Scientific Visualization Studio, CGI Moon Kit (public domain), the 2k colour map:
https://svs.gsfc.nasa.gov/4720, saved as data/raw/moon/lroc_color_2k.jpg.
Usage: python scripts/data/moon.py
"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd

N = 256
a = np.asarray(Image.open('data/raw/moon/lroc_color_2k.jpg').convert('L'), np.float32) / 255
h, w = a.shape
v, u = np.mgrid[0:N, 0:N].astype(np.float32)
x, y = (u + 0.5) / N * 2 - 1, 1 - (v + 0.5) / N * 2
r = np.hypot(x, y)
# Past the edge, repeat the rim, so the disc's soft edge never samples black.
s = np.where(r > 0.985, 0.985 / np.maximum(r, 1e-6), 1)
x, y = x * s, y * s
z = np.sqrt(1 - x * x - y * y)
lon, lat = np.arctan2(x, z), np.arcsin(y)  # longitude 0 is the middle of the near side
disc = nd.map_coordinates(a, [(0.5 - lat / np.pi) * h - 0.5, (lon / (2 * np.pi) + 0.5) * w - 0.5], order=1, mode='wrap')
near = r < 0.98
lo, hi = np.percentile(disc[near], [1, 99.5])
# Only a few dozen pixels wide on screen: more contrast, so the seas still read.
disc = np.clip((disc - lo) / (hi - lo), 0, 1) * 0.72 + 0.28
Image.fromarray((disc * 255).astype(np.uint8), 'L').save('public/scene/moon.webp', quality=85, method=6)
