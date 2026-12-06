/* =========================================================
   購物清單下面的「要另外花的錢」：
   - 你在「額外要求」選的改造（地板貼、壁紙、燈、窗簾…）：租屋做得到的做法和花費
   - 房東附的家具不用買；房東附了床的話，只要買床包
   有 IKEA 商品的用 js/budget-data.js 的真實價格，其他用網路常見價格估（標「估價」）
   想更便宜：購物清單每一列都有「蝦皮」連結（依價格由低到高）
   ========================================================= */
const BUD = typeof BUDGET !== 'undefined' ? BUDGET.items : [];
const budCheapest = (kind, test) => BUD.filter(p => p.kind === kind && (!test || test(p))).sort((a, b) => a.price - b.price)[0];
const altCost = a => a.items.reduce((t, [p, k]) => t + p.price * k, 0);
const SHOPEE = q => `https://shopee.tw/search?keyword=${encodeURIComponent(q)}&order=asc&sortBy=price`;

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

const prodLink = p => `<a href="${p.url}" target="_blank" rel="noopener noreferrer"><b>${esc(p.series)}</b> ${esc(p.desc)}</a>`;
// 房東附了床：床不用買，只要床包（單人／雙人價格不同）
function landlordBedding() {
  return S.furn.filter(f => f.owned && furnKind(f) === 'bed').map(f => {
    const dbl = f.w >= 130, size = dbl ? '雙人' : '單人';
    return { f, size, lo: dbl ? 600 : 400, hi: dbl ? 1500 : 1000, q: `${size} 床包組 ${(STYLE_SHOP[styleIdx] || STYLE_SHOP[0]).kw}` };
  });
}
// 回傳另外要花的錢（下限），購物清單的總價會加進去
function renderSaving() {
  const box = $('#saveBox'); if (!box) return 0;
  const dp = decorPlan(), decorTotal = dp.reduce((t, x) => t + x.cost, 0);
  // 照片排的 3D：床包已經列在上面「原本的家具不用換」的軟裝裡，這裡不要重複
  const photoPlan = typeof isPhotoPlan === 'function' && isPhotoPlan();
  const bed = photoPlan ? [] : landlordBedding(), bedTotal = bed.reduce((t, x) => t + x.lo, 0);
  const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
  const bedHtml = bed.length ? `<div class="save-soft"><p class="save-title">🛏️ 房東附的床：只要買床包（約 ${money(bedTotal)} 起）</p>
    <ul>${bed.map(x => `<li>${esc(x.f.name)}：${x.size}床包組＋枕套　估價 ${money(x.lo)}–${money(x.hi)}　${link(SHOPEE(x.q), '蝦皮找（便宜的排前面）')}
      <br><span class="dim">房東的床墊通常用過，加一片保潔墊（約 NT$300 起）比較衛生。</span></li>`).join('')}</ul></div>` : '';
  const decorHtml = dp.length ? `<div class="save-soft"><p class="save-title">🧱 你選的改造：約 ${money(decorTotal)}${dp.some(x => !x.c.items) ? ' 起' : ''}</p>
    <p class="dim">在「額外要求」選的，租屋做得到的做法；標「估價」的是網路常見價格（IKEA 沒賣），實際以商店為準。</p>
    <ul>${dp.map(({ d, c }) => `<li><b>${d.zh} → ${esc(DECOR_SEL[d.id].zh)}</b>：${c.how}${c.qty ? `（${c.qty}）` : ''}
      <br>${c.items ? c.items.map(([p, k]) => `${prodLink(p)} ${money(p.price)}${k > 1 ? ` ×${k}` : ''}`).join('<br>')
        : `估價 ${money(c.lo)}–${money(c.hi)}　${link(c.url, '找商品')}`}
      ${c.tip ? `<br><span class="dim">${c.tip}</span>` : ''}</li>`).join('')}</ul></div>` : '';
  box.hidden = !(bedHtml || decorHtml);
  box.innerHTML = bedHtml + decorHtml;
  return decorTotal + bedTotal;
}
