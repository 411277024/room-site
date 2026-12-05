/* =========================================================
   照片換風格的購物清單：照片裡的家具看不出是哪件，所以依「風格」列出
   租屋做得到、最有感的改法（寢具、窗簾、燈、地毯、掛畫…），依影響大小排序
   - 有 IKEA 商品的用真實價格（js/budget-data.js、js/catalog-data.js），其他用網路常見價格估
   - 填預算：從最有感的開始放，放到預算用完；其他列在「之後再補」
   - 同一份清單也寫進給 AI 的指令，生成的圖和要買的東西對得上
   ========================================================= */
const KIT_SHOP = q => `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(q)}`;
const budPick = (kind, test) => (typeof budCheapest === 'function' ? budCheapest(kind, test) : null);
const catPick = (kind, test) => (typeof CATALOG !== 'undefined' ? CATALOG.items : []).filter(p => p.kind === kind && (!test || test(p))).sort((a, b) => a.price - b.price)[0];
// 每個風格的改法：zh 項目、how 做法、pick 真實商品（沒有就用 est 估價）、en 給 AI 的描述
const STYLE_KIT = [
  [ // 日式無印
    { zh: '寢具', how: '白色或米色棉麻床包組', est: [500, 1200], q: '棉麻 床包組 米白', en: 'white and beige cotton-linen bedding' },
    { zh: '窗簾', how: '淺米色亞麻感窗簾＋伸縮桿', pick: () => budPick('curtain'), en: 'light beige linen-look curtains' },
    { zh: '地毯', how: '自然色平織地毯', pick: () => catPick('rug'), en: 'a natural-colour flat-woven rug' },
    { zh: '燈光', how: '暖黃光落地燈，關掉天花板的燈', pick: () => budPick('lamp'), en: 'warm light from a slim floor lamp' },
    { zh: '收納', how: '白色收納盒統一顏色，桌面清空', pick: () => budPick('box'), en: 'uniform white storage boxes and clear surfaces' },
    { zh: '植物', how: '一兩盆小綠植', est: [300, 600], q: '黃金葛 小盆栽', en: 'one or two small green plants' },
  ],
  [ // 北歐風：冷白＋淺灰，霧藍／鼠尾草綠點綴，黑色細節
    { zh: '寢具', how: '純白＋淺灰床包，加一條霧藍或鼠尾草綠的毯子', est: [600, 1300], q: '北歐 床包組 淺灰', en: 'crisp white and light grey bedding with a dusty blue throw' },
    { zh: '掛畫', how: '黑框幾何／抽象海報＋無痕掛勾', est: [200, 500], q: '北歐 黑框 掛畫', en: 'black-framed abstract graphic prints' },
    { zh: '抱枕', how: '霧藍、灰色幾何圖案抱枕', pick: () => budPick('cushion'), n: 2, en: 'dusty blue and grey geometric cushions' },
    { zh: '地毯', how: '白灰色圖案地毯', pick: () => catPick('rug'), en: 'a white and grey patterned rug' },
    { zh: '植物', how: '一盆大型綠植放角落', est: [800, 1500], q: '龜背芋 盆栽', en: 'a large leafy plant in the corner' },
    { zh: '燈光', how: '白色或黑色金屬落地燈', pick: () => budPick('lamp'), en: 'a white or black metal floor lamp' },
  ],
  [ // 韓系奶油
    { zh: '寢具', how: '奶油色泡泡紗或華夫格床包', est: [600, 1300], q: '奶油色 泡泡紗 床包組', en: 'cream seersucker or waffle bedding' },
    { zh: '毯子', how: '淺米色毯子蓋床尾', pick: () => budPick('throw', p => /米/.test(p.desc)) || budPick('throw'), en: 'a light beige throw on the bed' },
    { zh: '鏡子', how: '拱形落地鏡（靠牆放，不用釘）', est: [500, 1000], q: '拱形 落地鏡', en: 'an arched full-length mirror leaning on the wall' },
    { zh: '燈光', how: '電池式燈串，繞床頭', pick: () => budPick('lights'), en: 'warm fairy lights around the headboard' },
    { zh: '抱枕', how: '奶白色抱枕', pick: () => budPick('cushion'), n: 2, en: 'cream white cushions' },
    { zh: '窗簾', how: '奶白色窗簾', pick: () => budPick('curtain'), en: 'cream white curtains' },
  ],
  [ // 工業風
    { zh: '寢具', how: '深灰色床包＋咖啡色毯子', est: [600, 1300], q: '深灰 床包組', en: 'dark grey bedding with a brown throw' },
    { zh: '燈光', how: '黑色落地燈換愛迪生燈泡', pick: () => budPick('lamp'), en: 'a black floor lamp with an exposed Edison bulb' },
    { zh: '牆面', how: '磚紋可撕壁紙，只貼床頭那面', est: [500, 900], q: '磚紋 可撕 壁紙', en: 'brick-pattern wallpaper on the wall behind the bed' },
    { zh: '收納', how: '黑色鐵架（落地，不用釘）', est: [500, 900], q: '黑色 鐵架 層架', en: 'a black metal shelving unit' },
    { zh: '抱枕', how: '咖啡色、皮革感抱枕', pick: () => budPick('cushion'), n: 2, en: 'brown leather-look cushions' },
    { zh: '地毯', how: '深色平織地毯', pick: () => catPick('rug'), en: 'a dark flat-woven rug' },
  ],
  [ // 現代簡約：白、冷灰、炭黑，高對比
    { zh: '寢具', how: '白＋炭灰素面床包（不要圖案、不要流蘇毯）', est: [500, 1200], q: '素色 床包組 炭灰', en: 'plain white and charcoal grey bedding, no throw' },
    { zh: '收納', how: '收納盒統一成灰白色，桌面、地面清空', pick: () => budPick('box'), n: 2, en: 'uniform grey and white storage boxes, clear surfaces and floor' },
    { zh: '燈光', how: '黑色細桿落地燈', pick: () => budPick('lamp'), en: 'a slim black floor lamp' },
    { zh: '窗簾', how: '淺灰色素面窗簾', pick: () => budPick('curtain'), en: 'plain light grey curtains' },
    { zh: '掛畫', how: '一幅大的黑白掛畫', est: [300, 700], q: '黑白 掛畫 大幅', en: 'one large black-and-white framed print' },
    { zh: '地毯', how: '灰色素面短毛地毯', pick: () => catPick('rug'), en: 'a plain grey low-pile rug' },
  ],
  [ // 復古中古
    { zh: '抱枕', how: '芥末黃、孔雀綠抱枕', pick: () => budPick('cushion'), n: 2, en: 'mustard yellow and teal cushions' },
    { zh: '寢具', how: '深綠或芥末黃床包', est: [600, 1300], q: '芥末黃 床包組', en: 'deep green or mustard bedding' },
    { zh: '地毯', how: '幾何圖案地毯', pick: () => catPick('rug'), en: 'a geometric-pattern rug' },
    { zh: '燈光', how: '球形燈罩檯燈', est: [500, 1000], q: '球形 檯燈 復古', en: 'a globe table lamp' },
    { zh: '掛畫', how: '復古海報＋無痕掛勾', est: [200, 500], q: '復古 海報', en: 'vintage posters' },
    { zh: '植物', how: '一盆中型綠植', est: [400, 800], q: '室內 盆栽', en: 'a medium green plant' },
  ],
];
// 使用者在額外要求點名要加的家具：挑 IKEA 裡最符合風格、最便宜的一件
function addItems() {
  if (typeof photoAdds !== 'function' || typeof CATALOG === 'undefined') return [];
  return photoAdds().items.map(it => {
    const kinds = [...((typeof CATALOG_KIND !== 'undefined' && CATALOG_KIND[it.kind === 'hangcab' ? 'wallshelf' : it.kind === 'smallrug' ? 'rug' : it.kind]) || [it.kind])];   // 複製一份，不要改到共用的對照表
    if (it.kind === 'cabinet') kinds.push('bookshelf');           // 「櫃子」：收納櫃或書櫃都算，挑便宜的
    // 小資：符合風格的裡面挑最便宜的；沒有就挑不衝突的裡面最便宜的
    const pool = CATALOG.items.filter(x => kinds.includes(x.kind)).sort((a, b) => a.price - b.price);
    const p = pool.find(x => styleFit(x) >= .5) || pool.find(x => styleFit(x) >= 0) || pool[0];
    return { zh: it.name, how: `你要加的（${it.n} 件），挑符合「${STYLES[styleIdx].zh}」又便宜的`, p, n: it.n, add: true,
      est: p ? null : [500, 1500], q: `${it.name} ${(typeof STYLE_SHOP !== 'undefined' ? STYLE_SHOP[styleIdx].kw : '')}`, cost: p ? p.price * it.n : 1000 * it.n };
  });
}
function kitItems() {
  return [...addItems(), ...(STYLE_KIT[styleIdx] || STYLE_KIT[0]).map(k => {
    const p = k.pick ? k.pick() : null, n = k.n || 1;
    // 估價的用中間值算預算（用最低價算太樂觀）
    return { ...k, p, n, cost: p ? p.price * n : k.est ? r10((k.est[0] + k.est[1]) / 2) : 0, est: p ? null : k.est };
  }).filter(k => k.p || k.est)];
}
// 預算：從最有感的開始放，放到用完（放不下的跳過，後面便宜的還能放）
function kitPlan(budget) {
  const all = kitItems(), now = [], later = [];
  let total = 0;
  for (const k of all) {
    // 你點名要加的一定先放（是你要的），其他照影響大小放到預算用完
    if (k.add || !budget || total + k.cost <= budget) { now.push(k); total += k.cost; } else later.push(k);
  }
  return { now, later, total };
}
// 給 AI：只畫預算內要做的改變
function kitPrompt() {
  if (modeId === 'plan' || !$('#kitWrap') || $('#kitWrap').hidden) return '';
  const { now } = kitPlan(+($('#photoBudget')?.value || 0));
  const deco = now.filter(k => !k.add);
  return deco.length ? `Also make these renter-friendly decor changes (they are what the user will buy): ${deco.map(k => k.en).join('; ')}.` : '';
}
function renderKit() {
  const wrap = $('#kitWrap'); if (!wrap) return;
  wrap.hidden = modeId === 'plan';
  if (wrap.hidden) return;
  const budget = +($('#photoBudget').value || 0), st = STYLES[styleIdx];
  const { now, later, total } = kitPlan(budget);
  const line = k => `<li><b>${k.zh}</b>：${k.how}<br>${k.p
    ? `<span class="dim">IKEA 參考款（顏色照上面挑）：</span><a href="${k.p.url}" target="_blank" rel="noopener noreferrer"><b>${esc(k.p.series)}</b> ${esc(k.p.desc)}</a> ${money(k.p.price)}${k.n > 1 ? ` ×${k.n}` : ''}`
    : `估價 ${money(k.est[0])}–${money(k.est[1])}（預算用 ${money(k.cost)} 算）　<a href="${KIT_SHOP(k.q)}" target="_blank" rel="noopener noreferrer">找商品</a>`}${k.add && k.q ? `　<a href="https://shopee.tw/search?keyword=${encodeURIComponent(k.q)}&order=asc&sortBy=price" target="_blank" rel="noopener noreferrer">蝦皮找便宜的</a>` : ''}</li>`;
  $('#kitTitle').textContent = `🛒 照片換成「${st.zh}」要買什麼`;
  $('#kitBody').innerHTML = `
    <p class="dim">${now.some(k => k.add) ? '你在額外要求點名要加的家具排最前面；' : ''}照片裡原本的家具不用換（${modeId === 'layout' ? '重新規劃的家具位置用搬的就好，不花錢' : '只換風格：家具位置不動'}），其他依影響大小排序。
      標「估價」的是網路常見價格，其他是 IKEA 台灣官網的價格。生成改造圖時，AI 也會照這份清單畫。</p>
    <p class="save-title">${budget ? `預算 ${money(budget)}：先做這 ${now.length} 樣，約 ${money(total)}` : `全部做約 ${money(total)}`}
      ${budget && total <= budget ? `<span class="ok-line">，還剩 ${money(budget - total)}</span>` : ''}</p>
    <ol>${now.map(line).join('')}</ol>
    ${later.length ? `<p class="save-title">之後有預算再補（約 ${money(later.reduce((t, k) => t + k.cost, 0))}）</p><ol>${later.map(line).join('')}</ol>` : ''}
    ${budget && total > budget ? `<p class="bad">光是你要加的家具就要 ${money(now.filter(k => k.add).reduce((t, k) => t + k.cost, 0))}，超過預算；可以點「蝦皮找便宜的」看看。</p>` : ''}
    ${budget && !now.length ? '<p class="bad">預算連最有感的一樣都不夠；最便宜、最有感的是換寢具和加一盞暖光的燈。</p>' : ''}`;
}
function bindKit() {
  $('#photoBudget').addEventListener('input', renderKit);
}
