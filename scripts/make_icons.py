"""Generates the app icons (a gold star with sparkles on deep green)."""
import math
import sys
from PIL import Image, ImageDraw

OUT = sys.argv[1]
BG = (14, 59, 46)
GOLD = (244, 196, 48)
RED = (200, 40, 50)


def star(cx, cy, r_out, r_in, points=5, rot=-math.pi / 2):
    pts = []
    for i in range(points * 2):
        r = r_out if i % 2 == 0 else r_in
        a = rot + i * math.pi / points
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def icon(size, pad=0.0, round_bg=False):
    s = size * 4  # supersample
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if round_bg:
        d.rounded_rectangle([0, 0, s, s], radius=int(s * 0.22), fill=BG)
    else:
        d.rectangle([0, 0, s, s], fill=BG)
    inner = s * (1 - 2 * pad)
    cx, cy = s / 2, s / 2 + inner * 0.02
    d.polygon(star(cx, cy, inner * 0.36, inner * 0.15), fill=GOLD)
    for (dx, dy, r) in [(-0.30, -0.28, 0.035), (0.31, -0.24, 0.025), (0.27, 0.30, 0.03), (-0.28, 0.27, 0.022)]:
        x, y, rr = cx + dx * inner, cy + dy * inner, r * inner
        d.polygon(star(x, y, rr * 2, rr * 0.6, 4, 0), fill=GOLD)
    d.ellipse([cx - inner * 0.05, cy + inner * 0.33, cx + inner * 0.05, cy + inner * 0.43], fill=RED)
    return img.resize((size, size), Image.LANCZOS)


icon(192).save(f"{OUT}/icon-192.png")
icon(512).save(f"{OUT}/icon-512.png")
icon(512, pad=0.12).save(f"{OUT}/icon-maskable-512.png")
icon(180).convert("RGB").save(f"{OUT}/apple-touch-icon.png")
icon(96, round_bg=True).save(f"{OUT}/badge-96.png")
print("ok")
