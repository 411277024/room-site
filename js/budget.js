/* =========================================================
   小資省錢版：預算不夠買整套家具時，用便宜的做法替代
   - 不拿收納箱、椅凳硬湊（便宜但醜）：先把不是必需的延後買，必需的同一款買二手，
     最後才用床墊放地上、開放式吊衣桿這種外觀還過得去的做法，省到預算內就停
   - 軟裝：窗簾、抱枕、毯子、燈串，花最少的錢改變最多的感覺
   價格都是 js/budget-data.js（IKEA 台灣官網抓的），不是估的
   ========================================================= */
const BUD = typeof BUDGET !== 'undefined' ? BUDGET.items : [];
const budCheapest = (kind, test) => BUD.filter(p => p.kind === kind && (!test || test(p))).sort((a, b) => a.price - b.price)[0];
// 床墊：照床的寬度找（單人 90、雙人 150），寬度從商品名稱的「90x200」讀
function mattressFor(f) {
  const want = f.w >= 130 ? 150 : 90;
  return BUD.filter(p => p.kind === 'mattress')
    .map(p => ({ p, w: +((p.desc.match(/(\d{2,3})\s*[xX×]\s*\d{3}/) || [])[1] || p.w || 0) }))
    .filter(x => Math.abs(x.w - want) <= 30).sort((a, b) => a.p.price - b.p.price)[0]?.p;
}
const canDrill = () => !S.noDrill;
/* 省錢的順序（不拿醜的東西硬湊，外觀不打折）：
   1. 不是生活必需的先不買，之後有預算再補（地毯、茶几、沙發、電視櫃、多的收納…）
   2. 必需的（床、衣櫃、書桌、椅子）同一款買二手：外觀一樣，常常 3–5 折
   3. 還不夠，最後才用替代做法：床墊直接放地上（日式床鋪）、開放式吊衣桿 */
const ESSENTIAL = ['bed', 'wardrobe', 'desk', 'chair'];
const LATER_TIP = {
  rug: '地板先保持乾淨就好，之後再挑喜歡的', coffee: '先用床邊或書桌放東西', sidetable: '先用床邊或書桌放東西',
  armchair: '先坐床上或書桌椅', sofa: '小房間先靠床當沙發，加兩個靠枕就舒服', tvstand: '電視或螢幕先放書桌上',
  mirror: '先用衣櫃門內側或手機', lamp: '先用房間原本的燈', cabinet: '先用衣櫃和床下收納，東西真的放不下再買',
  drawer: '先用衣櫃裡的空間，真的不夠再買', bookshelf: '書先放書桌上，累積多了再買', nightstand: '手機、水杯先放書桌或窗台',
  wallshelf: '東西真的放不下再加', table: '先用書桌吃飯', vanity: '先用書桌加一面小鏡子',
};
const LATER_ORDER = ['rug', 'coffee', 'sidetable', 'armchair', 'sofa', 'tvstand', 'mirror', 'lamp', 'wallshelf', 'cabinet', 'drawer', 'table', 'vanity', 'bookshelf', 'nightstand'];
const USED_RATE = 0.4;                       // 二手家具常見 3–5 折，用 4 折估
const USED_ORDER = ['wardrobe', 'desk', 'bed', 'chair'];
const usedLink = p => `https://www.google.com/search?q=${encodeURIComponent(`IKEA ${p.series} 二手`)}`;
// 最後手段：外觀還過得去、生活也不太受影響的做法
const LAST = {
  bed: f => { const m = mattressFor(f); return { name: '先不買床架，床墊直接放地上', cost: 0,
    tip: `像日式床鋪，床單鋪平、靠牆放其實很好看（日式無印、韓系奶油特別適合）。床墊本來就要買${m ? `（例如 IKEA ${m.series} ${money(m.price)}）` : ''}；台灣潮濕，下面鋪防潮墊，每週立起來通風一次` }; },
  wardrobe: () => { const r = budCheapest('rack'), rod = budCheapest('rod');
    if (canDrill() && rod) return { name: '牆上掛衣桿', cost: rod.price, items: [rod], tip: '衣服用同色衣架掛整齊，就是開放式衣櫃；退租前補釘孔' };
    return r && { name: '開放式吊衣桿', cost: r.price, items: [r], tip: '衣架統一顏色、衣服由淺到深排，就是很多人家裡的開放式衣櫃；不想看到可以前面掛一片布簾' }; },
};
const altCost = a => a.items.reduce((t, [p, k]) => t + p.price * k, 0);

// rows：購物清單的每一列；plan：budgetPicks 的結果（每列目前選的 IKEA 商品）
function savingPlan(rows, plan, budget) {
  const pick = i => plan.C[i][plan.idx[i]]?.p;
  const cost = rows.map((r, i) => (pick(i)?.price || 0) * r.n), orig = cost.slice();
  let total = cost.reduce((a, b) => a + b, 0);
  const later = [], used = [], last = [], done = new Set();
  const kindOf = r => furnKind(r.f);
  // 1. 不是必需的先不買（照順序；清單沒列到的種類放最後）
  const rankLater = k => { const x = LATER_ORDER.indexOf(k); return x < 0 ? 50 : x; };
  rows.map((r, i) => i).filter(i => !ESSENTIAL.includes(kindOf(rows[i])) && cost[i] > 0)
    .sort((a, b) => rankLater(kindOf(rows[a])) - rankLater(kindOf(rows[b])))
    .forEach(i => { if (total <= budget) return; later.push({ r: rows[i], was: cost[i], tip: LATER_TIP[kindOf(rows[i])] || '之後有預算再補' }); total -= cost[i]; done.add(i); });
  // 2. 必需的同一款買二手
  for (const k of USED_ORDER) rows.forEach((r, i) => {
    if (total <= budget || done.has(i) || kindOf(r) !== k || !pick(i)) return;
    const c = Math.round(cost[i] * USED_RATE / 10) * 10;
    used.push({ i, r, p: pick(i), was: cost[i], cost: c }); total += c - cost[i]; cost[i] = c;
  });
  // 3. 還不夠：床墊放地上、開放式吊衣桿
  for (const k of ['bed', 'wardrobe']) rows.forEach((r, i) => {
    if (total <= budget || kindOf(r) !== k || done.has(i)) return;
    const a = LAST[k](r.f); if (!a) return;
    const c = a.cost * r.n; if (c >= cost[i]) return;
    // was 用原本新品的價格（就算前面算過二手）
    last.push({ r, a, was: orig[i], cost: c }); total += c - cost[i]; cost[i] = c; done.add(i);
    const u = used.findIndex(x => x.i === i); if (u >= 0) used.splice(u, 1);
  });
  return { later, used, last, total, swapped: done };
}

/* ---------- 額外要求選的改造（地板、牆面、燈、窗簾…）：租屋做得到的做法和花費 ----------
   有 IKEA 商品的用真實價格；地板貼、壁紙這類 IKEA 沒賣的，用網路常見的市價估一個範圍（會標「估價」） */
const PING = 33058;
const r10 = n => Math.round(n / 10) * 10;
const cheapRug = () => (typeof CATALOG !== 'undefined' ? CATALOG.items : []).filter(p => p.kind === 'rug').sort((a, b) => a.price - b.price)[0];
function decorCost(id, opt) {
  const { W, L, H } = S.room, ping = W * L / PING;
  const shop = q => `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(q)}`;
  switch (id) {
    case 'floor': {
      const rug = cheapRug();
      return { how: `${opt}紋的 PVC 自黏地板貼`, qty: `房間約 ${ping.toFixed(1)} 坪`, lo: r10(ping * 450), hi: r10(ping * 800), url: shop(`自黏地板貼 ${opt}`),
        tip: `想要好拆、質感好一點：卡扣式石塑地板（SPC）約 ${money(r10(ping * 1200))}–${money(r10(ping * 2000))}，退租整片收走。`,
        cheaper: rug && { name: '只鋪一張大地毯蓋住走動的地方', items: [[rug, 1]], tip: '地板最醜、最常踩的地方蓋住就好' } };
    }
    case 'wall': {
      const area = Math.max(W, L) / 100 * H / 100, rolls = Math.ceil(area / 5.3);
      return { how: `${opt}的可撕壁紙，只貼床頭那面牆`, qty: `一面牆約 ${area.toFixed(1)} m²，${rolls} 捲`, lo: rolls * 250, hi: rolls * 450, url: shop(`可撕 壁紙 ${opt}`),
        tip: '只貼一面當主牆就很有感；退租前慢慢撕掉，先在角落試撕看看會不會掉漆。',
        cheaper: { name: '先不貼，床頭掛一片掛布', items: budCheapest('throw') ? [[budCheapest('throw'), 1]] : [], tip: '用無痕掛勾掛一大片布，效果接近、更便宜' } };
    }
    case 'light': {
      if (opt === '暖黃光') { const l = budCheapest('lamp'); if (l) return { how: '落地燈（換暖黃光燈泡）', items: [[l, 1]], tip: '天花板的燈關掉、只開落地燈，房間馬上變溫暖。' }; }
      if (opt === '間接燈條') { const l = budCheapest('lights'); if (l) return { how: '電池式燈串，繞在床頭或層架後面', items: [[l, 1]], tip: '不用插座、不用釘；USB 燈條也可以，用黏的。' }; }
      return { how: '白光檯燈或夾燈', lo: 300, hi: 600, url: shop('LED 夾燈 白光'), tip: '書桌用白光看書比較不累眼。' };
    }
    case 'curtain': {
      const c = budCheapest('curtain');
      if (opt === '亞麻米白' && c) return { how: '淺色窗簾＋伸縮桿（不用釘）', items: [[c, 1]], tip: '窗簾桿用伸縮桿撐在窗框裡，不用打牆。' };
      if (opt === '遮光深灰') return { how: '遮光窗簾＋伸縮桿', lo: 600, hi: 1200, url: shop('遮光窗簾 深灰 伸縮桿'), tip: '早上曬得到的房間很值得。' };
      return { how: '免釘木百葉（卡在窗框裡）', lo: 800, hi: 1500, url: shop('免釘 百葉窗'), tip: '買之前量好窗框內側的寬和高。' };
    }
    case 'bedding': return { how: `${opt}的床包組（床包＋枕套）`, lo: 500, hi: 1200, url: shop(`床包組 ${opt}`), tip: '面積最大的布，換了整間顏色就變了。' };
    case 'plant': return opt === '幾盆小植物'
      ? { how: '3 盆小植物（黃金葛、虎尾蘭這種好養的）', lo: 300, hi: 600, url: shop('黃金葛 小盆栽'), tip: '放窗邊和書桌上；不想照顧就用仿真植物。' }
      : { how: '一盆大型盆栽（龜背芋、琴葉榕）', lo: 800, hi: 1500, url: shop('龜背芋 盆栽'), tip: '放角落，房間馬上有生氣。' };
    case 'rug': { const rug = cheapRug(); return rug ? { how: `${opt}地毯`, items: [[rug, 1]], tip: '小房間選淺色，看起來比較大。' } : { how: `${opt}地毯`, lo: 500, hi: 1500, url: shop(`${opt} 地毯`), tip: '' }; }
  }
  return null;
}
// 目前選的改造，每項算出花費（有真實商品用價格；估價用範圍的下限算總價）
function decorPlan() {
  if (typeof DECOR === 'undefined') return [];
  return DECOR.filter(d => DECOR_SEL[d.id]).map(d => {
    const c = decorCost(d.id, DECOR_SEL[d.id].zh); if (!c) return null;
    const cost = c.items ? altCost({ items: c.items }) : c.lo;
    return { d, c, cost };
  }).filter(Boolean);
}

// 軟裝：每種挑最便宜的一件
const SOFT = [['curtain', '窗簾'], ['cushion', '抱枕套（用家裡的枕頭當枕心）'], ['throw', '毯子（蓋床或鋪地上）'], ['lights', '燈串（電池式，不用插座、不用釘）']];
function softPicks() { return SOFT.map(([k, zh]) => ({ zh, p: budCheapest(k) })).filter(x => x.p); }

const prodLink = p => `<a href="${p.url}" target="_blank" rel="noopener noreferrer"><b>${esc(p.series)}</b> ${esc(p.desc)}</a>`;
function renderSaving(rows, plan, budget) {
  const box = $('#saveBox'); if (!box) return;
  if (!BUD.length || !rows.length) { box.hidden = true; return; }
  const st = STYLE_SHOP[styleIdx] || STYLE_SHOP[0];
  const soft = softPicks(), softTotal = soft.reduce((t, x) => t + x.p.price, 0);
  const softHtml = `<div class="save-soft"><p class="save-title">🪴 花小錢換感覺：軟裝（約 ${money(softTotal)}）</p>
    <p class="dim">家具先不動，換這幾樣最有感，搬家也帶得走。顏色挑「${esc(st.tip.split('，')[0])}」就會接近你選的風格。</p>
    <ul>${soft.map(x => `<li>${x.zh}：${prodLink(x.p)}　${money(x.p.price)}</li>`).join('')}</ul></div>`;
  // 你在「額外要求」選的改造：做法、花費，算進預算
  const dp = decorPlan(), decorTotal = dp.reduce((t, x) => t + x.cost, 0);
  const decorHtmlFor = (swapped = new Map()) => dp.length ? `<div class="save-soft"><p class="save-title">🧱 你選的改造：約 ${money(decorTotal)}${dp.some(x => !x.c.items) ? ' 起' : ''}</p>
    <p class="dim">在「額外要求」選的，租屋做得到的做法；標「估價」的是網路常見價格（IKEA 沒賣），實際以商店為準。</p>
    <ul>${dp.map(({ d, c, cost }) => `<li><b>${d.zh} → ${esc(DECOR_SEL[d.id].zh)}</b>：${c.how}${c.qty ? `（${c.qty}）` : ''}${swapped.has(d.id) ? `<br><span class="bad">預算不夠，先改成：${swapped.get(d.id)}（見上面省錢版）</span>` : ''}
      <br>${c.items ? c.items.map(([p, k]) => `${prodLink(p)} ${money(p.price)}${k > 1 ? ` ×${k}` : ''}`).join('<br>')
        : `估價 ${money(c.lo)}–${money(c.hi)}　<a href="${c.url}" target="_blank" rel="noopener noreferrer">找商品</a>`}
      ${c.tip ? `<br><span class="dim">${c.tip}</span>` : ''}</li>`).join('')}</ul></div>` : '';
  const decorHtml = decorHtmlFor();
  const need = plan.total + decorTotal;
  const over = budget && need > budget;
  if (!over) {
    box.hidden = false;
    box.innerHTML = (budget && dp.length ? `<p class="ok-line">家具 ${money(plan.total)} ＋ 改造 ${money(decorTotal)} ＝ ${money(need)}，在預算內，還剩 ${money(budget - need)}</p>` : '') + decorHtml + softHtml;
    return;
  }
  // 家具先換省錢做法（留給改造的錢），還不夠再把改造換成更便宜的做法
  const sp = savingPlan(rows, plan, budget - decorTotal);
  let total = sp.total + decorTotal;
  const decorSwaps = [];
  for (const x of [...dp].sort((a, b) => b.cost - a.cost)) {
    if (total <= budget || !x.c.cheaper) continue;
    const cost = altCost(x.c.cheaper);
    if (cost >= x.cost) continue;
    decorSwaps.push({ x, alt: x.c.cheaper, cost }); total += cost - x.cost;
  }
  const ok = total <= budget;
  const usedIdx = new Set(sp.used.map(x => x.i));
  const kept = rows.filter((_, i) => !sp.swapped.has(i) && !usedIdx.has(i)).map(r => r.f.name);
  const sum = a => a.reduce((t, x) => t + x.was - (x.cost || 0), 0);
  box.hidden = false;
  box.innerHTML = `<div class="save-plan">
    <p class="save-title">💰 小資省錢版：${money(total)} ${ok ? '<span class="ok-line">在預算內 ✓</span>' : `<span class="bad">還是超過 ${money(total - budget)}</span>`}</p>
    <p class="dim">IKEA 最便宜的家具 ${money(plan.total)}${decorTotal ? ` ＋ 你選的改造 ${money(decorTotal)}` : ''}，超過預算 ${money(need - budget)}。不拿便宜貨硬湊、外觀不打折，照這個順序省，省到預算內就停：</p>
    ${sp.later.length ? `<p class="save-title">① 先不買，之後再補（省 ${money(sum(sp.later))}）</p>
      <ul>${sp.later.map(x => `<li><b>${esc(x.r.f.name)}${x.r.n > 1 ? ` ×${x.r.n}` : ''}</b>（${money(x.was)}）：${x.tip}</li>`).join('')}</ul>` : ''}
    ${sp.used.length ? `<p class="save-title">② 必需的同一款買二手（省 ${money(sum(sp.used))}）</p>
      <p class="dim">IKEA 家具二手很多，款式和新的一樣；FB 二手社團、蝦皮、IKEA 福利品區常常 3–5 折，這裡用 4 折估。</p>
      <ul>${sp.used.map(x => `<li><b>${esc(x.r.f.name)}</b>：IKEA ${esc(x.p.series)} 新品 ${money(x.was)} → 二手約 ${money(x.cost)}（估價）　<a href="${usedLink(x.p)}" target="_blank" rel="noopener noreferrer">找二手</a></li>`).join('')}</ul>` : ''}
    ${sp.last.length ? `<p class="save-title">③ 還不夠的話（省 ${money(sum(sp.last))}）</p>
      <ul>${sp.last.map(x => `<li><b>${esc(x.r.f.name)} → ${x.a.name}</b>（${money(x.was)} → ${money(x.cost)}）${x.a.items ? `<br>${x.a.items.map(p => `${prodLink(p)} ${money(p.price)}`).join('')}` : ''}<br><span class="dim">${x.a.tip}</span></li>`).join('')}</ul>` : ''}
    ${decorSwaps.length ? `<p class="save-title">改造換便宜的做法</p><ul>${decorSwaps.map(s => `<li><b>${s.x.d.zh}改造 → ${s.alt.name}</b>（${money(s.x.cost)} → ${money(s.cost)}）
      ${s.alt.items.length ? `<br>${s.alt.items.map(([p]) => `${prodLink(p)} ${money(p.price)}`).join('<br>')}` : ''}<br><span class="dim">${s.alt.tip}</span></li>`).join('')}</ul>` : ''}
    ${rows.some(r => furnKind(r.f) === 'bed') ? `<p class="dim">提醒：IKEA 床架的價格不含床墊，床墊另外算（${(() => { const m = rows.filter(r => furnKind(r.f) === 'bed').map(r => mattressFor(r.f)).find(Boolean); return m ? `例如 ${m.series} ${money(m.price)}` : '泡棉床墊幾千元'; })()}）。</p>` : ''}
    ${kept.length ? `<p>照原本的買新的：${kept.map(esc).join('、')}（用上面表格裡標「預算內選這個」的款式）。</p>` : ''}
    ${ok ? '' : `<p class="bad">這個預算連必需的都不太夠。建議先買床墊和吊衣桿過渡，其他慢慢在二手社團找。</p>`}
    <p class="dim">剩下的預算夠的話，再加下面的軟裝。</p>
  </div>` + decorHtmlFor(new Map(decorSwaps.map(s => [s.x.d.id, s.alt.name]))) + softHtml;
}
