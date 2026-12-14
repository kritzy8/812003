"""Cut the big world picture into map tiles for the FS2 map page.

usage: python maptiles.py <picture> <output folder> <skip-top-zoom: 1 or 0>

Level 0 is the sharpest. Each next level is half the size. Prints one JSON line at the end.
Needs Pillow:  python -m pip install pillow
"""
import os, sys, math, shutil, json
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
SRC, OUT = sys.argv[1], sys.argv[2]
T, Q = 512, 74

im = Image.open(SRC).convert("RGB")
W, H = im.size
shutil.rmtree(OUT, ignore_errors=True)

levels, size = 0, (W, H)
while math.ceil(size[0] / T) > 1 or math.ceil(size[1] / T) > 1:
    size = (math.ceil(size[0] / 2), math.ceil(size[1] / 2))
    levels += 1

total = count = 0
cur = im
for lv in range(levels + 1):
    cw, ch = cur.size
    d = os.path.join(OUT, str(lv))
    os.makedirs(d, exist_ok=True)
    for y in range(math.ceil(ch / T)):
        for x in range(math.ceil(cw / T)):
            tile = cur.crop((x * T, y * T, min(cw, (x + 1) * T), min(ch, (y + 1) * T)))
            p = os.path.join(d, f"{x}_{y}.webp")
            tile.save(p, "WEBP", quality=Q, method=4)
            total += os.path.getsize(p)
            count += 1
    if lv < levels:
        cur = cur.resize((math.ceil(cw / 2), math.ceil(ch / 2)), Image.BOX)

min_level = 0
if sys.argv[3] == "1" and levels >= 1:
    # the sharpest level is huge; the map page only needs it when zoomed all the way in.
    # Keep it only if the whole set stays under ~25 MB, otherwise start at level 1.
    l0 = sum(os.path.getsize(os.path.join(OUT, "0", f)) for f in os.listdir(os.path.join(OUT, "0")))
    if total > 25e6:
        shutil.rmtree(os.path.join(OUT, "0"))
        total -= l0
        min_level = 1
print(json.dumps({"w": W, "h": H, "tile": T, "levels": levels, "minLevel": min_level, "count": count, "megabytes": round(total / 1e6, 1)}))
