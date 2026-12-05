"""把 scrape_budget.py 抓的 JSON 轉成網頁用的 js/budget-data.js。
用法：python3 tools/build_budget.py budget.json js/budget-data.js"""
import json
import sys

src, out = sys.argv[1], sys.argv[2]
data = json.load(open(src, encoding='utf8'))
head = (f"/* 自動產生，不要手動修改。\n"
        f"   小資省錢方案用的便宜替代品和軟裝（吊衣架、床墊、凳子、收納箱、燈、窗簾、抱枕、毯子…）。\n"
        f"   資料來源：{data['source']}，抓取日期 {data['fetched']}，共 {len(data['items'])} 件；價格會變動，以官網為準。 */\n")
open(out, 'w', encoding='utf8').write(head + 'const BUDGET = ' + json.dumps(data, ensure_ascii=False, indent=1) + ';\n')
print(len(data['items']), 'items →', out)
