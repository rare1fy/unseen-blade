"""Subset the body-text font candidates (act-19) to the characters the game uses, as woff2 for inlining.
Sources (all SIL OFL 1.1) live outside the repo in GameProtos/fonts/body_src/: LXGW WenKai GB Screen (霞鹜文楷 屏幕阅读版),
Noto Serif SC (思源宋体, variable, instanced at wght 600), Noto Sans SC (思源黑体, variable, instanced at wght 500).
Character set: printable ASCII + common CJK punctuation + every non-ASCII character in src/**/*.{ts,js,json}, including decoded translations.
Re-run after adding player-facing copy:  python tools/subset_body_fonts.py
"""
import json, pathlib, re
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT.parent / 'fonts' / 'body_src'
if not SRC.is_dir():  # a linked worktree lives one directory deeper than the main repo
    SRC = ROOT.parent.parent / 'fonts' / 'body_src'
OUT = ROOT / 'fonts' / 'body'
FONTS = [('wenkai', 'LXGWWenKaiGBScreen.ttf', None), ('serif', 'NotoSerifSC.ttf', 600), ('sans', 'NotoSansSC.ttf', 500)]
BASE = ''.join(chr(c) for c in range(32, 127)) + '，。、；：？！“”‘’（）《》【】「」『』…—～·％＋－×÷＝＜＞０１２３４５６７８９　←↑→↓★☆●○■□▲△▼▽◀▶◆◇ⅠⅡⅢ一二三四五六七八九十百千万亿零年月日时分秒'
SKIP_PARTS = {'compare-demo', 'concept-demo', 'crossroads-demo', 'face-demo', 'side-demo',
              'liubai-preview', 'polyfork-liubai', 'polyfork-stage1', 'stage1-showcase'}

def _strip_comments(code: str) -> str:
    out, i, n = [], 0, len(code)
    while i < n:
        c = code[i]
        if c in ("'", '"', '`'):
            q = c; out.append(c); i += 1
            while i < n:
                ch = code[i]; out.append(ch)
                if ch == '\\' and i + 1 < n:
                    out.append(code[i + 1]); i += 2; continue
                i += 1
                if ch == q: break
        elif c == '/' and i + 1 < n and code[i + 1] == '/':
            i += 2
            while i < n and code[i] != '\n': i += 1
        elif c == '/' and i + 1 < n and code[i + 1] == '*':
            i += 2
            while i + 1 < n and not (code[i] == '*' and code[i + 1] == '/'): i += 1
            i += 2
        else:
            out.append(c); i += 1
    return ''.join(out)

def _decode_u(text: str) -> str:
    text = re.sub(r'\\u\{([0-9a-fA-F]+)\}', lambda m: chr(int(m.group(1), 16)), text)
    return re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), text)

def _walk_json(v, out: set[str]):
    if isinstance(v, str): out.update(v)
    elif isinstance(v, list):
        for x in v: _walk_json(x, out)
    elif isinstance(v, dict):
        for k, x in v.items():
            out.update(k); _walk_json(x, out)

def game_chars():
    out = set(BASE)
    for p in (ROOT / 'src').rglob('*'):
        if not p.is_file() or any(part in SKIP_PARTS or part.endswith('-demo') for part in p.parts):
            continue
        if p.suffix == '.json':
            try: _walk_json(json.loads(p.read_text(encoding='utf-8')), out)
            except Exception: pass
        elif p.suffix in ('.ts', '.js'):
            txt = _decode_u(_strip_comments(p.read_text(encoding='utf-8', errors='ignore')))
            for ch in txt:
                if ord(ch) > 0x7e: out.add(ch)
    idx = ROOT / 'index.html'
    if idx.is_file():
        for ch in idx.read_text(encoding='utf-8', errors='ignore'):
            if ord(ch) > 0x7e: out.add(ch)
    return ''.join(sorted(out))

def main():
    chars = game_chars(); OUT.mkdir(parents=True, exist_ok=True)
    print(len(chars), 'chars')
    for name, file, wght in FONTS:
        f = TTFont(SRC / file)
        if wght and 'fvar' in f: f = instancer.instantiateVariableFont(f, {'wght': wght})
        opt = subset.Options(); opt.flavor = 'woff2'; opt.layout_features = ['*']; opt.name_IDs = ['*']; opt.notdef_outline = True
        s = subset.Subsetter(opt); s.populate(text=chars); s.subset(f)
        dst = OUT / f'{name}.woff2'; f.flavor = 'woff2'; f.save(dst)
        print(name, dst.stat().st_size // 1024, 'KB')

if __name__ == '__main__': main()
