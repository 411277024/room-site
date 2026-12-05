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
// 每種家具的省錢做法：{ name, items: [[商品, 數量]], tip }
const SAVE = {
  // 床架的價格不含床墊（床墊兩種做法都要買），省的是整個床架
  bed: f => { const m = mattressFor(f); return { name: '不買床架，床墊直接放地上', items: [], tip: `床墊本來就要另外買（例如 ${m ? `IKEA ${m.series} ${money(m.price)}` : '泡棉床墊'}）；床架之後有預算再買。台灣潮濕，床墊下鋪防潮墊或棧板，每週立起來通風一次` }; },
  wardrobe: () => { const r = budCheapest('rack'), b = budCheapest('box', p => p.w >= 40); return r && { name: '落地吊衣架＋收納箱', items: [[r, 1], ...(b ? [[b, 2]] : [])], tip: '不用釘牆，掛的掛、摺的放箱子；衣架前掛一片布簾，看起來就整齊' }; },  // 摺的衣服：可以塞床下的扁箱
  chair: () => { const s = budCheapest('stool'); return s && { name: '先用凳子', items: [[s, 1]], tip: '偶爾坐一下夠用；每天長時間用電腦的話，椅子還是值得買' }; },
  nightstand: () => { const s = budCheapest('stool'); return s && { name: '凳子當床頭櫃', items: [[s, 1]], tip: '放手機、水杯剛好，要坐的時候還能拿來坐' }; },
  bookshelf: () => { const b = budCheapest('box', p => p.h >= 25); return b && { name: '收納箱疊放', items: [[b, 3]], tip: '書和雜物分箱放，箱子可以疊、也能塞床下' }; },  // 放書要夠高的箱子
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
  const over = budget && plan.total > budget;
  if (!over) { box.hidden = false; box.innerHTML = softHtml; return; }
  const sp = savingPlan(rows, plan, budget), ok = sp.total <= budget;
  const swappedIdx = new Set(sp.swaps.map(s => s.i));
  const kept = rows.filter((_, i) => !swappedIdx.has(i)).map(r => r.f.name);
  box.hidden = false;
  box.innerHTML = `<div class="save-plan">
    <p class="save-title">💰 小資省錢版：${money(sp.total)} ${ok ? '<span class="ok-line">在預算內 ✓</span>' : `<span class="bad">還是超過 ${money(sp.total - budget)}</span>`}</p>
    <p class="dim">IKEA 最便宜的組合也要 ${money(plan.total)}，超過預算 ${money(plan.total - budget)}。不買整套家具，改用下面的做法（從最不影響生活的開始換，換到預算內就停）：</p>
    <ol>${sp.swaps.map(s => `<li><b>${esc(s.r.f.name)}${s.r.n > 1 ? ` ×${s.r.n}` : ''} → ${s.alt.name}</b>（${money(s.was)} → ${money(s.cost)}，省 ${money(s.was - s.cost)}）
      ${s.alt.items.length ? `<br>${s.alt.items.map(([p, k]) => `${prodLink(p)} ${money(p.price)}${k > 1 ? ` ×${k}` : ''}`).join('<br>')}` : ''}
      <br><span class="dim">${s.alt.tip}</span></li>`).join('')}</ol>
    ${rows.some(r => furnKind(r.f) === 'bed') ? `<p class="dim">提醒：IKEA 床架的價格不含床墊，床墊另外算（${(() => { const m = rows.filter(r => furnKind(r.f) === 'bed').map(r => mattressFor(r.f)).find(Boolean); return m ? `例如 ${m.series} ${money(m.price)}` : '泡棉床墊幾千元'; })()}）。</p>` : ''}
    ${kept.length ? `<p>照原本的買：${kept.map(esc).join('、')}（用上面表格裡標「預算內選這個」的款式）。</p>` : ''}
    ${ok ? '' : `<p class="bad">全部用最省的做法還是不夠。建議先買必需的（睡的、放衣服的），其他之後再補；或到二手社團、蝦皮二手找，家具常常 3–5 折。</p>`}
    <p class="dim">剩下的預算夠的話，再加下面的軟裝。</p>
  </div>` + softHtml;
}
