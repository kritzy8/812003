"""Cut the big world picture into map tiles for the FS2 map page.

usage: python maptiles.py <picture> <output folder> [crop and zoom settings JSON file]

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
settings = {"minLevel": 0, "crops": []}
if len(sys.argv) > 3 and sys.argv[3] != "0":
    with open(sys.argv[3], encoding="utf-8") as config:
        settings = json.load(config)

# Crop from the original pixels before reducing the world. The same files
# serve the address directory and the detailed layer in both map viewers.
city_bytes = 0
for index, box in enumerate(settings["crops"]):
    city = im.crop(box)
    filename = os.path.join(os.path.dirname(OUT), f"city-{index}.webp")
    city.save(filename, "WEBP", quality=Q, method=4)
    city_bytes += os.path.getsize(filename)
    city.close()

min_level = settings["minLevel"]
factor = 2 ** min_level
cur = im if factor == 1 else im.resize((W // factor, H // factor), Image.BOX)
if cur is not im:
    im.close()
levels, size = min_level, cur.size
while math.ceil(size[0] / T) > 1 or math.ceil(size[1] / T) > 1:
    size = (math.ceil(size[0] / 2), math.ceil(size[1] / 2))
    levels += 1

total = count = 0
for lv in range(min_level, levels + 1):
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

print(json.dumps({"w": W, "h": H, "tile": T, "levels": levels, "minLevel": min_level,
                  "count": count, "cityBytes": city_bytes, "tileBytes": total,
                  "megabytes": round((total + city_bytes) / 1e6, 1)}))
