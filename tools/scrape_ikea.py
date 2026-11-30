"""從 IKEA 台灣商品頁收集家具資料（名稱、顏色、價格、尺寸、網址）。
只抓 robots.txt 允許的商品頁；每頁間隔 1.2 秒。"""
import html
import json
import re
import subprocess
import sys
import time
from datetime import date

PIP = sys.argv[1]          # sitemap 裡的商品網址清單（pip.txt）
OUT = sys.argv[2]          # 輸出 JSON

# 種類 → (sitemap 路徑, 要幾件, 標題篩選)
PLAN = [
    ('bed', 'beds/bed-frames', 14, None),
    ('wardrobe', 'wardrobes/solitaire-wardrobes', 8, None),
    ('sofa', 'sofas/sofas', 10, r'雙人|三人|2人|3人'),
    ('armchair', 'armchairs-footstool-and-sofa-tables/armchairs', 5, None),
    ('bookshelf', 'cabinets/bookcases', 9, None),
    ('desk', 'home-workspace/home-desks', 9, None),
    ('chair', 'home-workspace/home-work-chairs', 6, None),
    ('chair', 'dining-seating/non-upholstered-chairs', 4, None),
    ('nightstand', 'chests-and-other-furniture/bedside-tables', 8, None),
    ('coffee', 'sofa-tables/sofa-tables-and-side-tables', 8, None),
    ('tvstand', 'media-furniture/tv-benches', 8, None),
    ('rug', 'home-furnishing-rugs/rugs', 8, None),
    ('wallshelf', 'cabinets/wall-shelves-and-storage', 9, None),
    ('cabinet', 'cabinets/solitaire-cabinets-and-sideboards', 6, None),
    ('table', 'dining-tables/tables', 6, None),
]
MIRROR = [u for u in open(PIP, encoding='utf8').read().split() if 'mirror' in u]

urls = [u.strip() for u in open(PIP, encoding='utf8') if u.strip()]


def fetch(u):
    r = subprocess.run(['curl', '-s', '-m', '40', '-A', 'Mozilla/5.0 (room-site student project)', u], capture_output=True)
    return r.stdout.decode('utf8', 'replace')


def parse(page, u):
    t = re.search(r'<title>(.*?)</title>', page, re.S)
    title = html.unescape(t.group(1)).replace('| IKEA 線上購物', '').strip() if t else ''
    m = re.search(r'class="itemNormalPrice[^"]*"[^>]*>\s*<span data-price="(\d+)"', page)
    price = int(m.group(1)) if m else None
    i = page.find('產品尺寸')
    dims = {}
    if i >= 0:
        seg = page[i:i + 6000]
        j = seg.find('平整包裝')
        seg = seg[:j] if j > 0 else seg
        for k, v in re.findall(r'<td[^>]*>\s*([^<:：]{1,12})[:：]\s*</td>\s*<td[^>]*>\s*([0-9.]+)\s*公分', seg):
            k = html.unescape(k).strip()
            if k not in dims:
                dims[k] = float(v)
    return title, price, dims


def to_box(kind, dims):
    """把官網的尺寸表轉成我們的 寬 w × 深 d × 高 h"""
    g = lambda *ks: next((dims[k] for k in ks if k in dims), None)
    if kind == 'bed':
        w, d = g('寬度'), g('長度')
        mw = g('床墊寬度')
        return w, d, 45, mw
    if kind == 'rug':
        return g('寬度'), g('長度'), 1, None
    w = g('寬度', '直徑', '最大寬度')
    d = g('深度', '最大深度', '直徑')
    h = g('高度', '最大高度', '總高度')
    if kind == 'mirror' and d is None:
        d = 3
    return w, d, h, None


out, seen_series = [], set()
for kind, path, n, filt in PLAN + [('mirror', None, 6, None)]:
    pool = MIRROR if kind == 'mirror' else [u for u in urls if f'/{path}/' in u]
    got = 0
    for u in pool:
        if got >= n:
            break
        series = re.search(r'/([a-z0-9-]+?)-(?:art|spr)-\d+$', u)
        key = (kind, series.group(1) if series else u)
        if key in seen_series:
            continue
        page = fetch(u)
        time.sleep(1.2)
        title, price, dims = parse(page, u)
        if not title or price is None:
            continue
        if filt and not re.search(filt, title):
            continue
        w, d, h, mw = to_box(kind, dims)
        if not (w and d and h):
            continue
        seen_series.add(key)
        name, _, desc = title.partition(' - ')
        out.append({'kind': kind, 'brand': 'IKEA', 'series': name.strip(), 'title': title, 'desc': desc.strip(),
                    'w': round(w), 'd': round(d), 'h': round(h), 'mattress': mw, 'price': price, 'url': u})
        got += 1
        print(kind, got, title, price, w, d, h, file=sys.stderr)

json.dump({'source': 'IKEA 台灣官網商品頁', 'fetched': date.today().isoformat(), 'items': out}, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('total', len(out), file=sys.stderr)
