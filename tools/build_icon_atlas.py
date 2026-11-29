"""
Pack the three 4x4 (1024x1024) Codex-generated dark-wuxia icon sheets into a single compact,
crisp pixel-stepped RGBA sprite atlas (`src/assets/ui/icon_atlas.png`, 8 cols x 6 rows, 96x96 per cell = 768x576).
Keys out the outer #09090d background via border flood-fill so interior dark details stay opaque,
adds a crisp 1px #08070c pixel outline, and quantizes to 256 RGBA colors (< 260 KB).
"""
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = ROOT / "docs" / "art" / "ui-icons"
OUT_PATH = ROOT / "src" / "assets" / "ui" / "icon_atlas.png"

SHEETS = [
    SRC_DIR / "sheet_boons_16.png",   # cells 0..15
    SRC_DIR / "sheet_moves_16.png",   # cells 16..31
    SRC_DIR / "sheet_relics_16.png",  # cells 32..47
]

CELL = 96
COLS = 8
ROWS = 6


def is_bg(r: int, g: int, b: int) -> bool:
    return r <= 20 and g <= 20 and b <= 26 and max(r, g, b) - min(r, g, b) <= 10


def extract_clean_cell(sheet: Image.Image, row: int, col: int) -> Image.Image:
    # Crop inside the 256x256 cell, trimming 6px border so grid lines never enter
    x0 = col * 256 + 6
    y0 = row * 256 + 6
    sub = sheet.crop((x0, y0, x0 + 244, y0 + 244)).convert("RGB")
    # Downsample to 92x92 with crisp Lanczos, then center inside 96x96 with 2px safe border
    icon_sz = CELL - 4
    small = sub.resize((icon_sz, icon_sz), Image.Resampling.LANCZOS)
    px = small.load()

    # Flood-fill outer background from all 4 edges so dark metal/lacquer interiors stay 100% intact!
    vis = [[False] * icon_sz for _ in range(icon_sz)]
    q: deque[tuple[int, int]] = deque()
    for i in range(icon_sz):
        for sx, sy in ((i, 0), (i, icon_sz - 1), (0, i), (icon_sz - 1, i)):
            if not vis[sy][sx]:
                r, g, b = px[sx, sy]
                if is_bg(r, g, b):
                    vis[sy][sx] = True
                    q.append((sx, sy))

    while q:
        x, y = q.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < icon_sz and 0 <= ny < icon_sz and not vis[ny][nx]:
                r, g, b = px[nx, ny]
                if is_bg(r, g, b):
                    vis[ny][nx] = True
                    q.append((nx, ny))

    out = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    opx = out.load()
    for y in range(icon_sz):
        for x in range(icon_sz):
            if not vis[y][x]:
                r, g, b = px[x, y]
                # Posterize slightly (step of 4) for crisp pixel-craft mineral tone harmony
                r = min(255, (r // 4) * 4 + 2)
                g = min(255, (g // 4) * 4 + 2)
                b = min(255, (b // 4) * 4 + 2)
                opx[x + 2, y + 2] = (r, g, b, 255)

    # Add crisp 1px dark-ink pixel outline (#08070c) on immediate transparent neighbors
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
                cell_im = extract_clean_cell(im, r, c)
                ac = idx % COLS
                ar = idx // COLS
                atlas.paste(cell_im, (ac * CELL, ar * CELL))
                idx += 1

    # Quantize to 256-color RGBA palette (FASTOCTREE) for tiny size & crisp pixel palette
    quant = atlas.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    quant.save(OUT_PATH, optimize=True)
    sz_kb = OUT_PATH.stat().st_size / 1024.0
    print(f"Built {OUT_PATH} ({atlas.width}x{atlas.height}, {idx} icons, {sz_kb:.1f} KB)")


if __name__ == "__main__":
    main()
