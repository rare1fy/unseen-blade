"""
Build the 64-icon Neo-Geo / Wuxia portrait-matched flat cel-pixel atlas (`src/assets/ui/icon_atlas.png`,
8 cols × 8 rows, 72×72 per cell = 576×576) from `docs/art/ui-icons-cel/sheet1..4_*.png`.

Pipeline (aligned 1:1 with `tools/portraits.py`):
1. Chroma-key `#00FF00` background knockout (outer flood-fill + enclosed pure-green hole knockout, e.g. ring pommels / coin holes / loops).
2. Green-spill edge defringing before downsampling.
3. Crisp `Image.Resampling.BOX` downsample to `68×68` centered inside `72×72` (`2px` safe border).
4. Per-cell `Image.Quantize.MEDIANCUT` (`colors=16`, `Dither.NONE`) so every icon keeps its own ultra-crisp flat cel palette!
5. Crisp `1px` `#08070c` dark ink silhouette outline on immediate transparent neighbors.
"""
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = ROOT / "docs" / "art" / "ui-icons-cel"
OUT_PATH = ROOT / "src" / "assets" / "ui" / "icon_atlas.png"

SHEETS = [
    SRC_DIR / "sheet1_boons_16.png",        # cells 0..15
    SRC_DIR / "sheet2_moves_16.png",        # cells 16..31
    SRC_DIR / "sheet3_base_arcana_16.png",  # cells 32..47
    SRC_DIR / "sheet4_items_16.png",        # cells 48..63
]

CELL = 72
COLS = 8
ROWS = 8


def is_chroma_green(r: int, g: int, b: int) -> bool:
    return g >= 185 and r <= 115 and b <= 115 and (g - max(r, b)) >= 85


def extract_cel_pixel_cell(sheet: Image.Image, row: int, col: int) -> Image.Image:
    sub = sheet.crop((col * 256 + 4, row * 256 + 4, (col + 1) * 256 - 4, (row + 1) * 256 - 4)).convert("RGBA")
    sw, sh = sub.size
    spx = sub.load()

    # 1. Chroma-key #00FF00 knockout (all pure #00FF00 pixels including enclosed ring-pommel / coin square holes)
    bg = [[False] * sw for _ in range(sh)]
    q: deque[tuple[int, int]] = deque()
    for x in range(sw):
        for y in (0, sh - 1):
            r, g, b, _ = spx[x, y]
            if is_chroma_green(r, g, b):
                bg[y][x] = True
                q.append((x, y))
    for y in range(sh):
        for x in (0, sw - 1):
            if not bg[y][x]:
                r, g, b, _ = spx[x, y]
                if is_chroma_green(r, g, b):
                    bg[y][x] = True
                    q.append((x, y))

    while q:
        x, y = q.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < sw and 0 <= ny < sh and not bg[ny][nx]:
                r, g, b, _ = spx[nx, ny]
                if is_chroma_green(r, g, b):
                    bg[ny][nx] = True
                    q.append((nx, ny))

    # Also knock out enclosed pure-#00FF00 holes (e.g. ring-pommel holes, square wuzhu coin holes, cauldron handles)
    for y in range(sh):
        for x in range(sw):
            if not bg[y][x]:
                r, g, b, _ = spx[x, y]
                if g >= 225 and r <= 45 and b <= 45:
                    bg[y][x] = True

    # 2. Zero alpha on background & defringe any green anti-aliased edge pixels so BOX downsample never blends #00FF00!
    clean_rgb = Image.new("RGB", (sw, sh), (8, 7, 12))
    clean_a = Image.new("L", (sw, sh), 0)
    cpx = clean_rgb.load()
    apx = clean_a.load()
    for y in range(sh):
        for x in range(sw):
            if bg[y][x]:
                continue
            r, g, b, _ = spx[x, y]
            if g > max(r, b) + 45 and r < 130 and b < 130:
                # Edge spill pixel -> clamp green down to dark ink
                g = max(r, b)
            cpx[x, y] = (r, g, b)
            apx[x, y] = 255

    # 3. Tight bounding-box crop & proportional BOX downsample into (CELL - 6) = 66×66 with crisp 3px margin
    bbox = clean_a.getbbox()
    if not bbox:
        return Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    bx0, by0, bx1, by1 = bbox
    bw, bh = bx1 - bx0, by1 - by0
    side = max(bw, bh)
    pad_sq = Image.new("RGB", (side, side), (8, 7, 12))
    pad_a = Image.new("L", (side, side), 0)
    ox = (side - bw) // 2
    oy = (side - bh) // 2
    pad_sq.paste(clean_rgb.crop(bbox), (ox, oy))
    pad_a.paste(clean_a.crop(bbox), (ox, oy))

    target = CELL - 6  # 66×66 inside 72×72 (leaves 1px outline + 2px safe gutter!)
    small_rgb = pad_sq.resize((target, target), Image.Resampling.BOX)
    small_a = pad_a.resize((target, target), Image.Resampling.BOX)

    # 4. Per-icon 16-color MEDIANCUT quantization with ZERO dithering (matches `portraits.py`!)
    quant_rgb = small_rgb.quantize(colors=16, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    qpx = quant_rgb.load()
    s_apx = small_a.load()

    out = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    opx = out.load()
    margin = (CELL - target) // 2  # 3px
    for y in range(target):
        for x in range(target):
            if s_apx[x, y] >= 112:
                r, g, b = qpx[x, y]
                opx[x + margin, y + margin] = (r, g, b, 255)

    # 5. Crisp 1px #08070c dark ink outline around every silhouette edge
    outline_pts: list[tuple[int, int]] = []
    for y in range(1, CELL - 1):
        for x in range(1, CELL - 1):
            if opx[x, y][3] == 0:
                if (
                    opx[x - 1, y][3] == 255
                    or opx[x + 1, y][3] == 255
                    or opx[x, y - 1][3] == 255
                    or opx[x, y + 1][3] == 255
                ):
                    outline_pts.append((x, y))
    for x, y in outline_pts:
        opx[x, y] = (8, 7, 12, 255)

    return out


def main() -> None:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    atlas = Image.new("RGBA", (COLS * CELL, ROWS * CELL), (0, 0, 0, 0))
    idx = 0
    for sp in SHEETS:
        im = Image.open(sp)
        for r in range(4):
            for c in range(4):
                cell_im = extract_cel_pixel_cell(im, r, c)
                ac = idx % COLS
                ar = idx // COLS
                atlas.paste(cell_im, (ac * CELL, ar * CELL))
                idx += 1

    quant = atlas.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    quant.save(OUT_PATH, optimize=True)
    sz_kb = OUT_PATH.stat().st_size / 1024.0
    print(f"Built {OUT_PATH} ({atlas.width}x{atlas.height}, {idx} icons, {sz_kb:.1f} KB)")


if __name__ == "__main__":
    main()
