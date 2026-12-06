/* =========================================================
   購物清單：依房間裡的家具和目前的風格，列出要買的尺寸、材質建議和搜尋連結
   - 尺寸直接來自使用者排的資料，一定準
   - 連結是購物網站的「搜尋頁」（關鍵字＋尺寸），不是 AI 編出來的商品網址
   ========================================================= */
const STYLE_SHOP = [
  { kw: '原木', tip: '淺色原木、白色或米色亞麻，造型低矮、線條簡單' },
  { kw: '北歐 橡木', tip: '淺橡木、白色或淺灰，細腳家具；布料用冷白、淺灰，霧藍或鼠尾草綠點綴，加一點黑色細節' },
  { kw: '奶油風', tip: '奶油白、米色，圓角造型，泰迪絨（boucle）或細緻布面' },
  { kw: '工業風 鐵件', tip: '黑色鐵件框架、深色木紋或回收木、皮革，金屬把手' },
  { kw: '簡約', tip: '只用白、冷灰、炭黑的霧面材質，直線造型、隱藏式把手；不要原木色和針織、流蘇' },
  { kw: '中古 胡桃木', tip: '胡桃木色、斜錐腳，芥末黃或孔雀綠點綴，黃銅五金' },
];
// 每種家具買的時候要注意的地方
const KIND_TIP = {
  bed: '量的是床架外框，不是床墊尺寸',
  wardrobe: '高度至少比天花板低 5 cm 才組得起來；門片打開要留空間',
  bookshelf: '高的櫃子記得用防傾倒五金固定在牆上',
  desk: '桌下要留放腳和椅子的空間',
  vanity: '桌下要留放腳和椅子的空間',
  chair: '椅子可以推進桌下會更省空間',
  sofa: '先量門和走廊寬度，確認搬得進來',
  tvstand: '寬度最好比電視寬一點',
  tv: '確認牆面可以鎖壁掛架',
  cabinet: '裝在牆上的要確認牆面材質鎖得住',
  wallshelf: '注意層板的承重',
  ac: '室內機要留上方和兩側的散熱空間',
  rug: '地毯可以壓在沙發或床的前腳下面',
  nightstand: '高度和床墊表面差不多最好用',
  coffee: '和沙發之間留 40 cm 左右比較好走',
  mirror: '可以選能靠牆或掛門後的款式',
};

const shopLinks = q => [
  ['蝦皮（便宜的排前面）', `https://shopee.tw/search?keyword=${encodeURIComponent(q)}&order=asc&sortBy=price`],
  ['momo', `https://www.momoshop.com.tw/search/searchShop.jsp?keyword=${encodeURIComponent(q)}`],
  ['PChome', `https://24h.pchome.com.tw/search/?q=${encodeURIComponent(q)}`],
  ['Google 購物', `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(q)}`],
];

function shopRows() {
  // 同名同尺寸的合併成一列，顯示數量
  const groups = new Map();
  S.furn.filter(f => !f.fixed && !f.owned && furnKind(f) !== 'ac').forEach(f => {      // 房間結構、房東附的、冷氣（房東的設備）不用買
    const k = [f.name, f.w, f.d, f.h, zOf(f)].join('|');
    if (!groups.has(k)) groups.set(k, { f, n: 0, ids: [] });
    const g = groups.get(k); g.n++; g.ids.push(f.id);
  });
  return [...groups.values()];
}

/* ---------- 推薦實際商品（js/catalog-data.js，IKEA 官網資料） ----------
   找同種類、尺寸最接近你排的大小的商品；符合目前風格的優先 */
// 商品資料檢查：有些「配件」被歸在家具類別（例如 12 cm 高的書桌延伸櫃、5 cm 的椅墊），太矮的不是真的家具，拿掉
if (typeof CATALOG !== 'undefined') {
  const MIN_H = { bed: 20, wardrobe: 120, desk: 60, chair: 40, armchair: 50, sofa: 50, bookshelf: 60, nightstand: 30, tvstand: 30, cabinet: 40, table: 60, coffee: 25 };
  // 正常的高度範圍：書桌 70–80 cm（太高的是壁掛外拉桌連上方層架、太矮的是和室桌）、椅子 75–100 cm（43 cm 的是「椅座」零件）
  const RANGE_H = { desk: [70, 80], chair: [75, 100] };
  // 名稱看得出是零件或兒童用的：椅座、框架、兒童
  const PART = /椅座|框架|兒童|延伸櫃/;
  CATALOG.items = CATALOG.items.filter(p => !(p.h < (MIN_H[p.kind] || 0))
    && !(RANGE_H[p.kind] && (p.h < RANGE_H[p.kind][0] || p.h > RANGE_H[p.kind][1]))
    && !PART.test(p.series + p.desc));
}
const CATALOG_KIND = { bed: ['bed'], wardrobe: ['wardrobe'], sofa: ['sofa'], bookshelf: ['bookshelf'], desk: ['desk'], vanity: ['desk'],
  chair: ['chair'], armchair: ['armchair'], sidetable: ['coffee'], drawer: ['nightstand', 'cabinet'], nightstand: ['nightstand'], coffee: ['coffee'], tvstand: ['tvstand'], rug: ['rug'],
  wallshelf: ['wallshelf'], mirror: ['mirror'], table: ['table'], cabinet: ['cabinet'] };
function matchProducts(f, limit = 2) {
  if (typeof CATALOG === 'undefined') return [];
  let kinds = CATALOG_KIND[furnKind(f)] || [];
  if (furnKind(f) === 'cabinet' && isHanging(f)) kinds = ['wallshelf'];     // 吊櫃：找壁掛收納
  return CATALOG.items.filter(p => kinds.includes(p.kind)).map(p => {
    const rel = (a, b) => Math.abs(a - b) / Math.max(b, 1);
    // 正面寬和深可能和你擺的方向相反（例如地毯），兩種都試
    const diff = Math.min(rel(p.w, f.w) + rel(p.d, f.d), rel(p.d, f.w) + rel(p.w, f.d)) + (furnKind(f) === 'rug' ? 0 : 0.4 * rel(p.h, f.h));
    const swap = rel(p.d, f.w) + rel(p.w, f.d) < rel(p.w, f.w) + rel(p.d, f.d);
    const pw = swap ? p.d : p.w, pd = swap ? p.w : p.d;
    const bigger = Math.max(pw - f.w, pd - f.d);
    const fit = styleFit(p), styleOk = fit >= .5;
    // 「幫我挑家具」挑的那件商品（尺寸沒被改過）排第一個
    // 換了風格之後，原本挑的那件不符合新風格就不再固定排第一
    const chosen = f.pid === p.url && pw === f.w && pd === f.d && styleOk;
    // 尺寸「合適」：不比你排的大超過 5 cm，大小也不能差太多
    const fits = bigger <= 5 && diff < 0.8;
    // 尺寸「相近」：各邊差不多在 2 成以內（真實床框通常比床墊大一點，這種也算）
    const near = diff < 0.4;
    // 尺寸差不多（才會推薦）：寬、深各差 2 成或 12 cm 以內，高度差 3 成或 25 cm 以內（椅子、地毯不看高度），也不能比你排的大太多
    const close = (a, b, r, cm) => Math.abs(a - b) <= Math.max(cm, b * r);
    const kindF = furnKind(f);
    const sizeOk = close(pw, f.w, 0.2, 12) && close(pd, f.d, 0.25, 12) && bigger <= 10
      && (kindF === 'rug' || kindF === 'chair' || close(p.h, f.h, 0.3, 25));
    return { p, pw, pd, bigger, styleOk, fits, near, sizeOk, chosen, score: diff + (bigger > 5 ? 0.3 : 0) - 0.3 * fit };
  }).sort((a, b) =>
    (b.chosen - a.chosen) ||                                   // 1. 挑家具時選的那件
    ((b.styleOk && b.fits) - (a.styleOk && a.fits)) ||         // 2. 風格對、尺寸放得下
    // 3. 風格對、尺寸相近但不比你排的大（大了會放不下，寧可換不同風格、尺寸放得下的）
    ((b.styleOk && b.near && b.bigger <= 5) - (a.styleOk && a.near && a.bigger <= 5)) ||
    (b.fits - a.fits) ||                                       // 4. 尺寸放得下
    (b.near - a.near) ||                                       // 5. 尺寸相近
    (a.score - b.score)                                        // 6. 尺寸最接近
  ).slice(0, limit);
}
const money = n => 'NT$' + n.toLocaleString('zh-TW');

/* ---------- 照預算挑商品 ----------
   每件先用最推薦的（尺寸合、風格對）；超過預算就一次換一件：
   挑「省最多錢、又最不傷尺寸和風格」的那件換成便宜一點的，直到預算內或沒得換 */
function budgetPicks(rows, budget, on = rows.map(() => true)) {
  // 換便宜的只考慮放得下的（不比你排的大超過 5 cm），不然便宜了卻放不進房間
  // 尺寸跟你排的差不多的才推薦（樣子不一樣沒關係），不合的不列
  const C = rows.map(({ f }) => matchProducts(f, 99).filter(x => x.sizeOk || x.chosen));
  const idx = C.map(() => 0);
  const price = (i, j = idx[i]) => (on[i] ? (C[i][j]?.p.price || 0) * rows[i].n : 0);
  const sum = () => C.reduce((t, _, i) => t + price(i), 0);
  let total = sum();
  while (budget && total > budget) {
    let best = null;
    C.forEach((c, i) => {
      const cur = c[idx[i]]; if (!cur || !on[i]) return;
      c.forEach((x, j) => {
        if (x.p.price >= cur.p.price) return;
        const save = price(i) - price(i, j);
        const loss = 1 + (cur.styleOk && !x.styleOk ? 2 : 0) + (cur.fits && !x.fits ? 3 : 0) + 0.15 * j;
        if (!best || save / loss > best.v) best = { i, j, v: save / loss };
      });
    });
    if (!best) break;
    idx[best.i] = best.j; total = sum();
  }
  const cheapest = C.reduce((t, c, i) => t + (c.length && on[i] ? Math.min(...c.map(x => x.p.price)) * rows[i].n : 0), 0);
  return { C, idx, total, cheapest };
}
let SHOP_SHOWN = [];
// 家具清單：使用者取消勾選的（不想買、之後再說），key＝名稱和尺寸
const SHOP_OFF = new Set();
const shopKey = r => [r.f.name, r.f.w, r.f.d, r.f.h].join('|');
let SHOP_LAST = null;     // 最近一次算的結果（改預算後的提示用）      // 表格每一列實際顯示的商品（套用尺寸用）

function renderShop(A = analyze()) {
  const box = $('#shopTable'); if (!box) return;
  const st = STYLES[styleIdx] || STYLES[0], ss = STYLE_SHOP[styleIdx] || STYLE_SHOP[0];
  $('#shopStyle').textContent = `先找尺寸和你排的差不多的，再挑符合「${st.zh}」的（${ss.tip}）。換上面的風格，推薦也會跟著換。`;
  const rows = shopRows();
  const budget = +($('#budget')?.value || 0);
  // 房東附的床要買床包、選的改造（js/budget.js）：先算，家具的預算要扣掉這些
  const extra = typeof renderSaving === 'function' ? renderSaving() : 0;
  if (!rows.length) {
    const hasOwned = S.furn.some(f => f.owned);
    box.innerHTML = `<tbody><tr><td class="empty">${hasOwned ? '家具房東都附了，不用買家具。' : '房間還是空的，放進家具後這裡會列出要買的東西。'}</td></tr></tbody>`;
    $('#shopTotal').innerHTML = extra ? `另外要花：約 <b>${money(extra)}</b> 起（見表格上面）${budget ? (extra <= budget ? `<br><span class="ok-line">在預算內，還剩 ${money(budget - extra)}</span>` : `<br><span class="bad">超過預算 ${money(extra - budget)}</span>`) : ''}` : '';
    return;
  }
  const on = rows.map(r => !SHOP_OFF.has(shopKey(r)));
  const plan = budgetPicks(rows, budget ? Math.max(0, budget - extra) : 0, on);
  const full = budgetPicks(rows, 0).total;           // 全部買（每件最推薦的）
  const total = plan.total, all = total + extra;
  SHOP_LAST = { rows: rows.length, all, swapped: plan.idx.filter(k => k > 0).length };
  let priced = 0;
  SHOP_SHOWN = [];
  box.innerHTML = `<thead><tr><th>要買</th><th>家具</th><th>數量</th><th>你排的尺寸（寬×深×高）</th><th>推薦的實際商品（IKEA）</th><th>買的時候注意</th><th>想更便宜：其他地方找</th></tr></thead><tbody>` +
    rows.map(({ f, n, ids }, ri) => {
      const kind = furnKind(f), issue = ids.map(id => A.issues[id]?.[0]).find(Boolean);
      const size = `${f.w}×${f.d}×${f.h} cm${zOf(f) ? `，裝在離地 ${zOf(f)} cm` : ''}`;
      // 關鍵字：風格＋家具（加尺寸數字蝦皮常常找不到東西，尺寸寫在「買的時候注意」自己對）
      const q = `${ss.kw} ${f.name}`;
      // 顯示：照預算選的那件＋另一個選擇（預算換掉的話，另一個就是原本最推薦的）
      const cands = plan.C[ri], k = plan.idx[ri];
      const picks = cands.length ? [cands[k], k > 0 ? cands[0] : cands[1]].filter(Boolean) : [];
      const labels = [k > 0 ? '<span class="budget-tag">預算內選這個</span>' : '', k > 0 ? '<span class="dim">預算夠的話：</span>' : ''];
      SHOP_SHOWN[ri] = picks;
      if (picks[0] && on[ri]) priced++;
      const noStyle = picks.length && !picks.some(x => x.styleOk)
        ? `<span class="dim">IKEA 尺寸差不多的沒有「${esc(st.zh)}」的款，樣子不同但放得下：</span>` : '';
      const prod = noStyle + (picks.length ? picks.map(({ p, pw, pd, bigger, styleOk }, pi) => `
        <div class="prod">${labels[pi] || ''}
          <a href="${p.url}" target="_blank" rel="noopener noreferrer"><b>${esc(p.series)}</b> ${esc(p.desc)}</a>
          <span class="prod-meta">${money(p.price)}・${pw}×${pd}×${p.h} cm${styleOk ? '・<em>適合這個風格</em>' : ''}${bigger > 5 ? `・比你排的大 ${Math.round(bigger)} cm` : ''}</span>
        </div>`).join('') : '<span class="dim">IKEA 沒有尺寸差不多的，點右邊「蝦皮」找（便宜的排前面）</span>');
      return `<tr class="${on[ri] ? '' : 'is-off'}">
        <td class="num"><input type="checkbox" data-buy="${ri}" aria-label="要買${esc(f.name)}"${on[ri] ? ' checked' : ''}></td>
        <td><b>${esc(f.name)}</b>${issue ? `<br><span class="bad">還沒解決：${esc(issue)}</span>` : ''}
          ${S.furn.some(o => o.photo) ? `<br><button class="ghost-btn tiny" data-have="${ri}" title="照片裡沒偵測到、是你自己補畫的現有家具：不用買，只會建議貼皮換色">這件我本來就有</button>` : ''}</td>
        <td class="num">${n}</td>
        <td class="num">${size}</td>
        <td class="prods">${prod}</td>
        <td class="tip">${esc(KIND_TIP[kind] || '尺寸寧可小一點，不要比排的還大')}<br><b>網路上找：寬 ${f.w}、深 ${f.d} cm 左右</b>（差幾公分沒關係）</td>
        <td class="links">${shopLinks(q).map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`).join('')}</td>
      </tr>`;
    }).join('') + '</tbody>';
  // 小資：預算
  const cheap = plan.cheapest;
  const swapped = plan.idx.filter(k => k > 0).length;
  // 全部挑最便宜還是超過：指出最貴的那件
  const priciest = rows.map((r, i) => ({ r, c: plan.C[i][plan.idx[i]] })).filter(x => x.c).sort((a, b) => b.c.p.price * b.r.n - a.c.p.price * a.r.n)[0];
  // 還是超過：先不買「不是必需」的（地毯、沙發、床頭櫃…），從貴的開始拿掉，看拿掉哪些就夠
  function dropHint() {
    const ESSENTIAL = new Set(['bed', 'wardrobe', 'desk', 'chair']);
    const opt = rows.map((r, i) => ({ on: on[i], name: r.f.name, cost: (plan.C[i][plan.idx[i]]?.p.price || 0) * r.n, kind: furnKind(r.f) }))
      .filter(x => x.on && x.cost && !ESSENTIAL.has(x.kind)).sort((a, b) => b.cost - a.cost);
    let t = all; const drop = [];
    for (const x of opt) { if (t <= budget) break; drop.push(x.name); t -= x.cost; }
    if (drop.length && t <= budget) return `<br>不想比價的話：把 ${drop.map(esc).join('、')} 取消勾選（之後再補），用 IKEA 價格也是 ${money(t)}，在預算內。`;
    const p = priciest;
    return (drop.length ? `<br>用 IKEA 價格的話，不是必需的都先不買也還要 ${money(t)}` : '')
      + (p ? `${drop.length ? '；' : '<br>'}最貴的是${esc(p.r.f.name)}（${money(p.c.p.price * p.r.n)}），優先找它的二手或網拍款最省。` : '');
  }
  const owned = S.furn.filter(f => f.owned).map(f => f.name);
  const budgetLine = !priced ? '' : budget
    ? (all <= budget
      ? `<br><span class="ok-line">在預算內，還剩 ${money(budget - all)}</span>${swapped ? `（有 ${swapped} 件換成便宜的款式，標「預算內選這個」）` : ''}`
      : `<br><span class="warn-line">照 IKEA 新品價算，比預算多 ${money(all - budget)}</span>。IKEA 是方便比較的參考價，同尺寸在蝦皮、二手社團常常便宜不少：點每一列右邊的「蝦皮」比價（便宜的排前面）${all - budget <= budget * 0.3 ? '，差得不多，比價後很可能就在預算內。' : '。不過差得比較多，光比價可能不夠，可以搭配下面的做法。'}` + dropHint())
    : (cheap < total ? `<br>填上預算，會幫你換成預算內的款式（每樣都挑最便宜的話是 ${money(cheap)}）` : '');
  const photoPlan = typeof isPhotoPlan === 'function' && isPhotoPlan();
  const ownedLine = owned.length ? `<br><span class="dim">${photoPlan ? '照片裡本來就有（不用買，換色看上面「原本的家具不用換」）' : '房東附的（不用買）'}：${owned.map(esc).join('、')}</span>` : '';
  // 照片排的 3D：上面那區的軟裝、貼皮另外算
  const kit = photoPlan && typeof kitPlan === 'function' ? kitChosen().total : 0;
  const kitLine = kit ? `<br>另外，上面「原本的家具不用換」你勾的軟裝、貼皮約 ${money(kit)}，家具＋軟裝合計約 <b>${money(all + kit)}</b>` : '';
  $('#shopTotal').innerHTML = priced
    ? `全部買約 ${money(full + extra)}　｜　<b>你勾的 ${on.filter(Boolean).length} 件</b>（IKEA 參考價${budget ? '，照預算挑款式' : ''}）：<b>${money(extra ? all : total)}</b>${extra ? `（家具 ${money(total)} ＋ ${photoPlan ? '' : '床包、'}改造約 ${money(extra)} 起，列在表格上面）` : ''}${priced < on.filter(Boolean).length ? `，另有 ${on.filter(Boolean).length - priced} 項 IKEA 沒有尺寸差不多的（用蝦皮找，沒算進去）` : ''}`
      + kitLine + budgetLine + ownedLine
      + (typeof CATALOG !== 'undefined' ? `<br><span class="dim">商品資料抓自 ${esc(CATALOG.source)}（${esc(CATALOG.fetched)}），價格和尺寸會變動，以官網為準。「適合這個風格」是依商品顏色和材質推估的。</span>` : '')
    : `全部買約 ${money(full + extra)}　｜　${on.some(Boolean) ? '你勾的家具 IKEA 都沒有尺寸差不多的，用右邊蝦皮找' : '你目前沒有勾要買的家具（勾表格左邊的方塊加回來）'}` + kitLine + ownedLine;
}

/* 套用商品尺寸：把同一列的家具都改成那件商品的寬、深、高 */
function shopText() {
  const st = STYLES[styleIdx] || STYLES[0], ss = STYLE_SHOP[styleIdx] || STYLE_SHOP[0];
  const { W, L, H } = S.room;
  return [`房間改造購物清單（${st.zh}）`, `房間：寬 ${W} × 長 ${L} cm，天花板 ${H} cm`, `風格建議：${ss.tip}`, '',
    ...shopRows().map((r, i) => [r, i]).filter(([r]) => !SHOP_OFF.has(shopKey(r))).map(([{ f, n }, i]) => {
      const p = SHOP_SHOWN[i]?.[0]?.p;
      return `□ ${f.name} ×${n}：${f.w}×${f.d}×${f.h} cm${zOf(f) ? `（離地 ${zOf(f)} cm）` : ''}${p ? `\n   推薦：IKEA ${p.series} ${p.desc} ${money(p.price)} ${p.url}` : ''}`;
    })].join('\n');
}

function bindShop() {
  // 改完預算告訴使用者換了什麼（停止輸入 0.6 秒後才講，不要每打一個數字就跳）
  let bt = 0;
  $('#budget').addEventListener('input', () => {
    renderShop(); clearTimeout(bt);
    bt = setTimeout(() => {
      const b = +$('#budget').value || 0, r = SHOP_LAST; if (!r || !r.rows) return;
      document.querySelectorAll('#toasts .budget-msg').forEach(t => t.remove());      // 只留最新的一則
      if (!b) { toast('沒填預算：每件都列最推薦的款式', 'budget-msg'); return; }
      toast(r.all <= b
        ? (r.swapped ? `有 ${r.swapped} 件換成便宜款（看綠色「預算內選這個」），總共 ${money(r.all)}，在預算內` : `不用換，最推薦的款式總共 ${money(r.all)}，在預算內`)
        : `尺寸合適的款式裡，能換便宜的 ${r.swapped} 件都換了（綠色標籤），照 IKEA 價格是 ${money(r.all)}，比預算多 ${money(r.all - b)}；到蝦皮比價常常可以更便宜，表格下面有說明`, 'budget-msg');
    }, 600);
  });
  $('#shopTable').addEventListener('change', e => {
    const c = e.target.closest('[data-buy]'); if (!c) return;
    const row = shopRows()[+c.dataset.buy]; if (!row) return;
    if (c.checked) SHOP_OFF.delete(shopKey(row)); else SHOP_OFF.add(shopKey(row));
    renderShop();
  });
  $('#shopTable').addEventListener('click', e => {
    // 照片裡沒偵測到、自己補畫的現有家具：標成本來就有，不用買（跟照片裡的家具一樣，只建議貼皮換色）
    const h = e.target.closest('[data-have]');
    if (h) {
      const row = shopRows()[+h.dataset.have]; if (!row) return;
      row.ids.forEach(id => { const f = S.furn.find(o => o.id === id); if (f) { f.owned = true; f.photo = true; } });
      refresh(); if (typeof updateModeUI === 'function') updateModeUI();
      toast(`${row.f.name}標成本來就有：不用買。怎麼用貼皮、軟裝換色，看上面「原本的家具不用換」那一區`);
      $('#kitWrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  $('#copyShop').onclick = async () => {
    try { await navigator.clipboard.writeText(shopText()); toast('已複製購物清單，可以貼到記事本或 LINE'); }
    catch { toast('這個瀏覽器不能自動複製，請直接選取表格內容', 'bad'); }
  };
}
