/* =========================================================
   購物清單：依房間裡的家具和目前的風格，列出要買的尺寸、材質建議和搜尋連結
   - 尺寸直接來自使用者排的資料，一定準
   - 連結是購物網站的「搜尋頁」（關鍵字＋尺寸），不是 AI 編出來的商品網址
   ========================================================= */
const STYLE_SHOP = [
  { kw: '原木', tip: '淺色原木、白色或米色亞麻，造型低矮、線條簡單' },
  { kw: '北歐 橡木', tip: '淺橡木、白色或淺灰，細腳家具，搭配綠色植物和針織布料' },
  { kw: '奶油風', tip: '奶油白、米色，圓角造型，泰迪絨（boucle）或細緻布面' },
  { kw: '工業風 鐵件', tip: '黑色鐵件框架、深色木紋或回收木、皮革，金屬把手' },
  { kw: '簡約', tip: '白、灰、黑的霧面材質，直線造型、隱藏式把手' },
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
  ['momo', `https://www.momoshop.com.tw/search/searchShop.jsp?keyword=${encodeURIComponent(q)}`],
  ['PChome', `https://24h.pchome.com.tw/search/?q=${encodeURIComponent(q)}`],
  ['Google 購物', `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(q)}`],
];

function shopRows() {
  // 同名同尺寸的合併成一列，顯示數量
  const groups = new Map();
  S.furn.forEach(f => {
    const k = [f.name, f.w, f.d, f.h, zOf(f)].join('|');
    if (!groups.has(k)) groups.set(k, { f, n: 0, ids: [] });
    const g = groups.get(k); g.n++; g.ids.push(f.id);
  });
  return [...groups.values()];
}

function renderShop(A = analyze()) {
  const box = $('#shopTable'); if (!box) return;
  const st = STYLES[styleIdx] || STYLES[0], ss = STYLE_SHOP[styleIdx] || STYLE_SHOP[0];
  $('#shopStyle').textContent = `目前風格：${st.zh}（${ss.tip}）`;
  const rows = shopRows();
  if (!rows.length) { box.innerHTML = '<tbody><tr><td class="empty">房間還是空的，放進家具後這裡會列出要買的東西。</td></tr></tbody>'; return; }
  box.innerHTML = `<thead><tr><th>家具</th><th>數量</th><th>尺寸（寬×深×高）</th><th>買的時候注意</th><th>找找看</th></tr></thead><tbody>` +
    rows.map(({ f, n, ids }) => {
      const kind = furnKind(f), issue = ids.map(id => A.issues[id]?.[0]).find(Boolean);
      const size = `${f.w}×${f.d}×${f.h} cm${zOf(f) ? `，裝在離地 ${zOf(f)} cm` : ''}`;
      const q = `${ss.kw} ${f.name} ${f.w}x${f.d}`;
      return `<tr>
        <td><b>${esc(f.name)}</b>${issue ? `<br><span class="bad">還沒解決：${esc(issue)}</span>` : ''}</td>
        <td class="num">${n}</td>
        <td class="num">${size}</td>
        <td class="tip">${esc(KIND_TIP[kind] || '尺寸寧可小一點，不要比排的還大')}</td>
        <td class="links">${shopLinks(q).map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`).join('')}</td>
      </tr>`;
    }).join('') + '</tbody>';
}

function shopText() {
  const st = STYLES[styleIdx] || STYLES[0], ss = STYLE_SHOP[styleIdx] || STYLE_SHOP[0];
  const { W, L, H } = S.room;
  return [`房間改造購物清單（${st.zh}）`, `房間：寬 ${W} × 長 ${L} cm，天花板 ${H} cm`, `風格建議：${ss.tip}`, '',
    ...shopRows().map(({ f, n }) => `□ ${f.name} ×${n}：${f.w}×${f.d}×${f.h} cm${zOf(f) ? `（離地 ${zOf(f)} cm）` : ''}`)].join('\n');
}

function bindShop() {
  $('#copyShop').onclick = async () => {
    try { await navigator.clipboard.writeText(shopText()); toast('已複製購物清單，可以貼到記事本或 LINE'); }
    catch { toast('這個瀏覽器不能自動複製，請直接選取表格內容', 'bad'); }
  };
}
