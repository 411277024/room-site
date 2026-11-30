"""把抓到的 catalog.json 轉成網頁用的 js/catalog-data.js，並依顏色/材質推估適合的風格。"""
import json
import re
import sys

src, dst = sys.argv[1], sys.argv[2]
data = json.load(open(src, encoding='utf8'))

# 風格順序：0 日式無印、1 北歐風、2 韓系奶油、3 工業風、4 現代簡約、5 復古中古
RULES = [
    (r'白色|白', [0, 1, 2, 4]),
    (r'橡木|樺木|實木|松木|竹|天然|原木|梣木|山毛櫸|木紋', [0, 1]),
    (r'米色|奶油|米白|淺米|淺褐|象牙', [2, 0]),
    (r'黑色|黑棕|黑|鐵|金屬|鋼|碳', [3, 4]),
    (r'胡桃|棕色|深棕|褐色|咖啡', [5, 3]),
    (r'灰色|淺灰|深灰|灰', [4, 1]),
    (r'綠|黃|藍|橘|紅|粉', [5]),
    (r'籐|藤', [0, 5]),
]
items = []
for it in data['items']:
    if re.search(r'附\d+張', it['title']):
        continue
    if not re.fullmatch(r'https://www\.ikea\.com\.tw/zh/products/[a-z0-9%/-]+', it['url']) or not isinstance(it['price'], int):
        continue
    styles = []
    for pat, ss in RULES:
        if re.search(pat, it['desc']):
            styles += [s for s in ss if s not in styles]
    it['styles'] = styles
    items.append({k: it[k] for k in ['kind', 'series', 'desc', 'w', 'd', 'h', 'price', 'url', 'styles']})

js = ('/* 自動產生，不要手動修改。\n'
      f'   資料來源：{data["source"]}，抓取日期 {data["fetched"]}，共 {len(items)} 件。\n'
      '   價格、尺寸會變動，以官網為準；styles 是依商品顏色與材質推估的適合風格。 */\n'
      f'const CATALOG = {json.dumps({"source": data["source"], "fetched": data["fetched"], "items": items}, ensure_ascii=False, indent=1)};\n')
open(dst, 'w', encoding='utf8').write(js)
print(len(items), 'items ->', dst)
