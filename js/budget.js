/* =========================================================
   小資省錢版：預算不夠買整套家具時，用便宜的做法替代
   - 床架 → 床墊直接放地上；衣櫃 → 吊衣架＋收納箱；書櫃 → 收納箱疊放；沙發 → 地上坐墊…
   - 從「最不影響生活」的開始換（先換沙發、邊桌，最後才動床和衣櫃），換到預算內就停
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
const seatAlt = () => budCheapest('footstool') || budCheapest('cushion');
// 牆面層板（房東可以釘牆時用）：從家具資料挑完整的層架，不要只有支撐架的
const wallShelf = () => (typeof CATALOG !== 'undefined' ? CATALOG.items : [])
  .filter(p => p.kind === 'wallshelf' && /層架/.test(p.desc) && p.w >= 30).sort((a, b) => a.price - b.price)[0];
const canDrill = () => !S.noDrill;
// 每種家具的省錢做法：{ name, items: [[商品, 數量]], tip }
const SAVE = {
  // 床架的價格不含床墊（床墊兩種做法都要買），省的是整個床架
  bed: f => { const m = mattressFor(f); return { name: '不買床架，床墊直接放地上', items: [], tip: `床墊本來就要另外買（例如 ${m ? `IKEA ${m.series} ${money(m.price)}` : '泡棉床墊'}）；床架之後有預算再買。台灣潮濕，床墊下鋪防潮墊或棧板，每週立起來通風一次` }; },
  wardrobe: () => {
    const r = budCheapest('rack'), b = budCheapest('box', p => p.w >= 40), rod = budCheapest('rod'), sh = wallShelf();   // 摺的衣服：可以塞床下的扁箱
    // 房東可以釘牆：牆上掛衣桿＋層板，不佔地板
    if (canDrill() && rod && sh) return { name: '牆上掛衣桿＋層板', items: [[rod, 1], [sh, 1], ...(b ? [[b, 1]] : [])],
      tip: `可以釘牆就用牆面：掛衣桿掛衣服、上面層板放包包和換季衣物，地板完全空出來。退租前記得補釘孔${r ? `；不想釘的話改用落地吊衣架（${r.series} ${money(r.price)}）` : ''}` };
    return r && { name: '落地吊衣架＋收納箱', items: [[r, 1], ...(b ? [[b, 2]] : [])], tip: '不用釘牆，掛的掛、摺的放箱子；衣架前掛一片布簾，看起來就整齊' };
  },
  chair: () => { const s = budCheapest('stool'); return s && { name: '先用凳子', items: [[s, 1]], tip: '偶爾坐一下夠用；每天長時間用電腦的話，椅子還是值得買' }; },
  nightstand: () => { const s = budCheapest('stool'); return s && { name: '凳子當床頭櫃', items: [[s, 1]], tip: '放手機、水杯剛好，要坐的時候還能拿來坐' }; },
  bookshelf: () => {
    const b = budCheapest('box', p => p.h >= 25), sh = wallShelf();   // 放書要夠高的箱子
    const box = b && { name: '收納箱疊放', items: [[b, 3]], tip: '書和雜物分箱放，箱子可以疊、也能塞床下' };
    if (canDrill() && sh && (!box || sh.price * 2 <= altCost(box) * 1.3))
      return { name: '牆面層板', items: [[sh, 2]], tip: '可以釘牆的話，書桌上方釘兩片層板，書放上面、地板不佔空間' };
    return box;
  },
  cabinet: () => SAVE.bookshelf(),
  drawer: () => { const b = budCheapest('box', p => p.h >= 25); return b && { name: '收納箱', items: [[b, 2]], tip: '抽屜櫃的東西改放收納箱，放書桌下或床下' }; },
  sofa: () => { const s = seatAlt(), c = budCheapest('cushion'); return s && { name: '儲物椅凳＋靠枕', items: [[s, 2], ...(c ? [[c, 2]] : [])], tip: '椅凳裡面還能收東西；靠著床或牆坐，地上再鋪條毯子就是休息角落' }; },
  armchair: () => { const s = seatAlt(), c = budCheapest('cushion'); return s && { name: '儲物椅凳＋靠枕', items: [[s, 1], ...(c ? [[c, 1]] : [])], tip: '靠著床或牆坐，比單人沙發省很多空間，椅凳裡還能收東西' }; },
  tvstand: () => { const b = budCheapest('box', p => p.h >= 25); return b && { name: '收納箱當電視矮櫃', items: [[b, 2]], tip: '兩個箱子並排，上面放電視；或電視先放書桌上' }; },
  coffee: () => { const s = budCheapest('stool'); return s && { name: '凳子當小桌', items: [[s, 1]], tip: '放杯子、零食剛好' }; },
  sidetable: () => SAVE.coffee(),
  rug: () => ({ name: '先不買地毯', items: [], tip: '之後有預算再補；地板太醜的話，先鋪一條毯子' }),
};
// 從最不影響生活的開始換
const SAVE_ORDER = ['coffee', 'sidetable', 'sofa', 'armchair', 'tvstand', 'rug', 'nightstand', 'bookshelf', 'cabinet', 'drawer', 'chair', 'wardrobe', 'bed'];
const altCost = a => a.items.reduce((t, [p, k]) => t + p.price * k, 0);

// rows：購物清單的每一列；plan：budgetPicks 的結果（每列目前選的 IKEA 商品）
function savingPlan(rows, plan, budget) {
  const cur = rows.map((r, i) => (plan.C[i][plan.idx[i]]?.p.price || 0) * r.n);
  const swaps = [];
  let total = cur.reduce((a, b) => a + b, 0);
  for (const kind of SAVE_ORDER) {
    if (total <= budget) break;
    rows.forEach((r, i) => {
      if (total <= budget || furnKind(r.f) !== kind || !SAVE[kind]) return;
      const alt = SAVE[kind](r.f); if (!alt) return;
      const cost = altCost(alt) * r.n;
      if (cost >= cur[i]) return;
      swaps.push({ i, r, alt, cost, was: cur[i] });
      total += cost - cur[i];
    });
  }
  return { swaps, total };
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
  const swappedIdx = new Set(sp.swaps.map(s => s.i));
  const kept = rows.filter((_, i) => !swappedIdx.has(i)).map(r => r.f.name);
  box.hidden = false;
  box.innerHTML = `<div class="save-plan">
    <p class="save-title">💰 小資省錢版：${money(total)} ${ok ? '<span class="ok-line">在預算內 ✓</span>' : `<span class="bad">還是超過 ${money(total - budget)}</span>`}</p>
    <p class="dim">IKEA 最便宜的家具 ${money(plan.total)}${decorTotal ? ` ＋ 你選的改造 ${money(decorTotal)}` : ''}，超過預算 ${money(need - budget)}。改用下面的做法（從最不影響生活的開始換，換到預算內就停）：</p>
    <ol>${sp.swaps.map(s => `<li><b>${esc(s.r.f.name)}${s.r.n > 1 ? ` ×${s.r.n}` : ''} → ${s.alt.name}</b>（${money(s.was)} → ${money(s.cost)}，省 ${money(s.was - s.cost)}）
      ${s.alt.items.length ? `<br>${s.alt.items.map(([p, k]) => `${prodLink(p)} ${money(p.price)}${k > 1 ? ` ×${k}` : ''}`).join('<br>')}` : ''}
      <br><span class="dim">${s.alt.tip}</span></li>`).join('')}
      ${decorSwaps.map(s => `<li><b>${s.x.d.zh}改造 → ${s.alt.name}</b>（${money(s.x.cost)} → ${money(s.cost)}，省 ${money(s.x.cost - s.cost)}）
      ${s.alt.items.length ? `<br>${s.alt.items.map(([p, k]) => `${prodLink(p)} ${money(p.price)}`).join('<br>')}` : ''}
      <br><span class="dim">${s.alt.tip}</span></li>`).join('')}</ol>
    ${rows.some(r => furnKind(r.f) === 'bed') ? `<p class="dim">提醒：IKEA 床架的價格不含床墊，床墊另外算（${(() => { const m = rows.filter(r => furnKind(r.f) === 'bed').map(r => mattressFor(r.f)).find(Boolean); return m ? `例如 ${m.series} ${money(m.price)}` : '泡棉床墊幾千元'; })()}）。</p>` : ''}
    ${kept.length ? `<p>照原本的買：${kept.map(esc).join('、')}（用上面表格裡標「預算內選這個」的款式）。</p>` : ''}
    ${ok ? '' : `<p class="bad">全部用最省的做法還是不夠。建議先買必需的（睡的、放衣服的），其他之後再補；或到二手社團、蝦皮二手找，家具常常 3–5 折。</p>`}
    <p class="dim">剩下的預算夠的話，再加下面的軟裝。</p>
  </div>` + decorHtmlFor(new Map(decorSwaps.map(s => [s.x.d.id, s.alt.name]))) + softHtml;
}
