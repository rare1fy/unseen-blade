# Before / after sheet for the scene survey shots (tools/scene_survey.mjs).
#   python tools/scene_compare.py <out.jpg> <beforeDir> <afterDir> <scale> <mode> <id[:var[:var2]]> ...
# mode: pair  = one row per id, [before | after]
#       gray  = one row per id, [before | after | before gray | after gray]
#       strip = after shots only, 5 per row (palette check)
# id suffix ":s" uses the south-edge shot (<id>_s.png) on both sides; ":a:s" = before _a, after _s.
import sys, os
from PIL import Image, ImageDraw

out, bdir, adir, scale, mode, ids = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), sys.argv[5], sys.argv[6:]

def load(d, rid, var):
    p = os.path.join(d, f'{rid}_{var}.png')
    if not os.path.exists(p): return None
    return Image.open(p).convert('RGB')

rows = []
for spec in ids:
    parts = spec.split(':')
    rid = parts[0]; vb = parts[1] if len(parts) > 1 else 'a'; va = parts[2] if len(parts) > 2 else vb
    rows.append((rid, vb, va, load(bdir, rid, vb), load(adir, rid, va)))

ref = next(im for r in rows for im in (r[3], r[4]) if im is not None)
w, h = int(ref.width * scale), int(ref.height * scale)
LAB = 16

def tile(im, gray=False):
    if im is None: return Image.new('RGB', (w, h), (40, 20, 20))
    im = im.resize((w, h), Image.LANCZOS)
    return im.convert('L').convert('RGB') if gray else im

if mode == 'strip':
    cols = 5
    n = len(rows); R = (n + cols - 1) // cols
    sheet = Image.new('RGB', (cols * w + (cols - 1) * 4, R * (h + LAB)), (20, 20, 24))
    d = ImageDraw.Draw(sheet)
    for i, (rid, vb, va, b, a) in enumerate(rows):
        x, y = (i % cols) * (w + 4), (i // cols) * (h + LAB)
        sheet.paste(tile(a), (x, y + LAB)); d.text((x + 2, y + 2), f'{rid}_{va}', fill=(230, 230, 230))
else:
    cols = 4 if mode == 'gray' else 2
    sheet = Image.new('RGB', (cols * w + (cols - 1) * 4, len(rows) * (h + LAB)), (20, 20, 24))
    d = ImageDraw.Draw(sheet)
    for i, (rid, vb, va, b, a) in enumerate(rows):
        y = i * (h + LAB)
        cells = [(b, False, f'{rid}_{vb}  BEFORE'), (a, False, f'{rid}_{va}  AFTER')]
        if mode == 'gray': cells += [(b, True, 'before gray'), (a, True, 'after gray')]
        for k, (im, g, lab) in enumerate(cells):
            x = k * (w + 4)
            sheet.paste(tile(im, g), (x, y + LAB)); d.text((x + 2, y + 2), lab, fill=(230, 230, 230))
sheet.save(out, quality=88)
print(out, sheet.size)
