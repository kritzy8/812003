"""Make a picture smaller for the wiki: WebP, at most <maxwidth> px wide.
usage: python imgconv.py <in> <out.webp> <maxwidth> <quality>   (needs Pillow)"""
import sys
from PIL import Image

src, dst, maxw, q = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
im = Image.open(src)
im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
if im.width > maxw:
    im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
im.save(dst, "WEBP", quality=q, method=4)
