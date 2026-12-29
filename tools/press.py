"""Art production only. The runtime uses the finished webps; it does not need PIL or network access."""

from pathlib import Path

import numpy as np
from PIL import Image as I
from PIL import ImageColor, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "output/ref"
OUT = ROOT / "agent-yearbook/assets/press"
rng = np.random.default_rng(3393)


def photo(name):
    return I.open(REF / (name + ".jpg")).convert("RGB")


def grain(im, q=7):
    a = np.array(im).astype(float)
    h, w = a.shape[:2]
    a[:, :, :3] += rng.normal(0, q, (h, w, 1))
    return I.fromarray(np.uint8(a.clip(0, 255)))


def save(im, name, q=84):
    im.save(OUT / (name + ".webp"), method=5, quality=q)


def tone(im, palette):
    gray = np.asarray(im.convert("L")).astype(float)
    t = [p[0] for p in palette]
    z = [ImageColor.getrgb(p[1]) for p in palette]
    return I.fromarray(np.stack([np.interp(gray, t, ch) for ch in zip(*z)], axis=-1).astype("uint8"))


def tear(w, h, pts, amp):
    x = np.arange(w)
    y = np.interp(x, [p[0] for p in pts], [p[1] for p in pts])
    for n, a in [(140, 0.6), (52, 0.43), (14, 0.29), (5, 0.17), (2, 0.14), (1, 0.11)]:
        y += amp * np.interp(x, np.arange(0, w + n, n), rng.normal(0, a, len(np.arange(0, w + n, n))))
    return y


def alpha(im, edge, paper=True):
    arr = np.array(im.convert("RGBA"))
    h, w = arr.shape[:2]
    delta = np.arange(h)[:, None] - edge
    if paper:
        arr[delta < 0, :3] = (251, 247, 236)
        arr[delta < -4 - rng.normal(0, 1.4, (h, w)), 3] = 0
    else:
        arr[delta < 0, 3] = 0
    return I.fromarray(arr)


def line(points):
    return [(x * 2, y * 2) for x, y in points]


# Worn paper, real fibres simulated at multiple scales, tiled by the reader.
a = rng.normal(0, 9, (360, 360))
a += np.asarray(I.fromarray(rng.normal(0, 2, (60, 60)).astype("float32")).resize((360, 360)))
im = I.fromarray(np.clip(a + 128, 0, 255).astype("uint8"))
d = ImageDraw.Draw(im)
for i in range(540):
    u, v = rng.uniform(0, 360, 2)
    d.line((u, v, u + rng.normal(0, 2), v + rng.normal(0, 1)), int(rng.choice([88, 96, 114, 175])))
save(im, "pulp", 92)
# Distant harbour and a film strip of downtown at sundown.
x = photo("city1").resize((1600, 988))
x = tone(x, [(15, "#071b3a"), (90, "#17427b"), (154, "#497bba"), (216, "#ccdbda"), (239, "#f7ead1")])
x = alpha(
    grain(x, 5),
    tear(
        1600,
        988,
        line([(0, 124), (90, 132), (165, 104), (254, 100), (411, 159), (572, 130), (684, 178), (800, 135)]),
        13,
    ),
)
save(x.crop((0, 148, 1600, 988)), "town", 78)
