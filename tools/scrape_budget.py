"""小資省錢方案：從 IKEA 台灣商品頁收集便宜的替代品和軟裝（價格、尺寸、網址）。
用法：python3 tools/scrape_budget.py pip.txt budget.json
pip.txt 是 sitemap 裡的商品網址清單（和 scrape_ikea.py 同一份）。
只抓 robots.txt 允許的商品頁；每頁間隔 1.2 秒。每類抓前幾件，留最便宜的幾件。"""
import html
import json
import re
import subprocess
import sys
import time
from datetime import date

PIP, OUT = sys.argv[1], sys.argv[2]
urls = [u.strip() for u in open(PIP, encoding='utf8') if u.strip()]

# 代號 → (sitemap 路徑, 抓幾頁, 留幾件, 標題要有的字, 標題不要的字)
PLAN = [
    ('rack', 'chests-and-other-furniture/complementary-bedroom-furniture', 12, 3, r'衣架|掛衣|衣帽', r'兒童'),
    ('mattress', 'mattresses-and-accessories/mattresses', 14, 4, r'床墊', r'兒童|嬰兒|沙發床'),
    ('stool', 'dining-seating/stools', 10, 3, r'凳|椅', r'兒童'),
    ('box', 'boxes-and-organisers/storage-boxes-and-accessories', 10, 3, r'盒|箱|籃', r'蓋$'),
    ('box', 'clothes-and-shoe-organisers-and-accessories/clothes-and-shoes-organisers', 10, 3, r'收納|盒|袋', r'鞋'),
    ('lamp', 'luminaires/clamp-and-wall-lamps', 10, 2, r'夾', r''),
    ('lamp', 'luminaires/floor-lamps', 10, 2, r'落地', r''),
    ('lights', 'seasonal-lighting-outdoor-lighting-and-lighting-chains/seasonal-lighting', 12, 2, r'燈串|LED', r''),
    ('curtain', 'window-solutions/curtains-and-window-panels', 12, 3, r'窗簾', r'兒童'),
    ('cushion', 'cushions-throws-and-chairpads/cushions', 12, 3, r'靠枕|抱枕|墊', r'兒童|戶外'),
    ('throw', 'cushions-throws-and-chairpads/throws', 10, 2, r'毯', r'兒童'),
    ('footstool', 'armchairs-footstool-and-sofa-tables/footstools', 12, 3, r'坐墊|椅凳|腳凳|蒲團|豆袋', r'兒童|椅凳墊|椅凳套|套$'),
]


def fetch(u):
    r = subprocess.run(['curl', '-s', '-m', '40', '-A', 'Mozilla/5.0 (room-site student project)', u], capture_output=True)
    return r.stdout.decode('utf8', 'replace')


def parse(page):
    t = re.search(r'<title>(.*?)</title>', page, re.S)
    title = html.unescape(t.group(1)).replace('| IKEA 線上購物', '').strip() if t else ''
    m = re.search(r'class="itemNormalPrice[^"]*"[^>]*>\s*<span data-price="(\d+)"', page)
    if not m:                                    # 有些商品頁的價格標記不一樣
        m = re.search(r'data-price="(\d+)"', page)
    price = int(m.group(1)) if m else None
    dims = {}
    i = page.find('產品尺寸')
    if i >= 0:
        seg = page[i:i + 6000]
        j = seg.find('平整包裝')
        seg = seg[:j] if j > 0 else seg
        for k, v in re.findall(r'<td[^>]*>\s*([^<:：]{1,12})[:：]\s*</td>\s*<td[^>]*>\s*([0-9.]+)\s*公分', seg):
            k = html.unescape(k).strip()
            dims.setdefault(k, float(v))
    return title, price, dims


def pick(dims, *names):
    for n in names:
        for k, v in dims.items():
            if n in k:
                return round(v)
    return None


# 指定要抓的商品（分類頁前幾件抓不到的，例如落地的 MULIG 吊衣桿）
EXTRA = [
    ('rack', 'https://www.ikea.com.tw/zh/products/chests-and-other-furniture/complementary-bedroom-furniture/mulig-art-80179433'),
    ('rack', 'https://www.ikea.com.tw/zh/products/chests-and-other-furniture/complementary-bedroom-furniture/mulig-art-90512968'),
]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None   # 只抓某幾類（補抓用）
items, seen = [], set()
for kind, path, n, keep, want, avoid in [x for x in PLAN if not ONLY or x[0] in ONLY]:
    cand = [u for u in urls if f'/products/{path}/' in u and u not in seen]
    cand = sorted(cand, key=lambda u: 0 if re.search(r'/(mulig|tjusig|skubb|kuggis|lack)-', u) else 1)[:n]
    got = []
    for u in cand:
        title, price, dims = parse(fetch(u))
        time.sleep(1.2)
        if not price or not title or not re.search(want, title) or (avoid and re.search(avoid, title)):
            continue
        series, _, desc = title.partition(' ')
        got.append({'kind': kind, 'series': series, 'desc': desc.strip(), 'price': price, 'url': u,
                    'w': pick(dims, '寬', '長'), 'd': pick(dims, '深'), 'h': pick(dims, '高')})
    got.sort(key=lambda x: x['price'])
    for g in got[:keep]:
        seen.add(g['url'])
        items.append(g)
    print(kind, path, '→', [(g['series'], g['price']) for g in got[:keep]], file=sys.stderr)

for kind, u in EXTRA:
    if ONLY and kind not in ONLY:
        continue
    title, price, dims = parse(fetch(u))
    time.sleep(1.2)
    if price and title and u not in seen:
        series, _, desc = title.partition(' ')
        items.append({'kind': kind, 'series': series, 'desc': desc.strip(), 'price': price, 'url': u,
                      'w': pick(dims, '寬', '長'), 'd': pick(dims, '深'), 'h': pick(dims, '高')})
        print(kind, 'extra →', series, desc, price, file=sys.stderr)

json.dump({'source': 'IKEA 台灣官網商品頁', 'fetched': str(date.today()), 'items': items}, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(items), 'items')
