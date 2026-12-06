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
    // 家具換色排第一：面積大、最有感（使用者覺得最重要）
    { zh: '櫃子、書桌換色', how: '原本的櫃子門片、書桌、衣櫃（房東的固定櫃也行）貼淺橡木紋的可撕貼皮，不用換家具', est: [300, 900], q: '可撕 貼皮 淺橡木紋', en: 'the existing cabinets, wardrobe doors and desk top refinished with removable light oak wood-grain contact paper, keeping exactly the same shapes' },
    { zh: '地板換色', how: '淺橡木紋的 PVC 自黏地板貼，直接貼在原本的地板上，退租撕掉', floor: true, q: '自黏地板貼 淺橡木紋', en: 'the whole floor covered with light natural oak peel-and-stick vinyl planks' },
    { zh: '燈泡換色溫', how: '房間原本的燈換成暖白光 3000K的 LED 燈泡（亮度一樣，只有光的顏色變）', est: [150, 400], bulb: true, q: 'LED 燈泡 3000K', en: 'the existing ceiling light bulbs swapped to warm white 3000K LED bulbs, so only the light colour changes slightly (same brightness)' },
    { zh: '寢具', how: '白色或米色棉麻床包組', est: [500, 1200], q: '棉麻 床包組 米白', en: 'white and beige cotton-linen bedding' },
    { zh: '窗簾', how: '淺米色亞麻感窗簾＋伸縮桿', pick: () => budPick('curtain'), en: 'light beige linen-look curtains' },
    { zh: '地毯', how: '自然色平織地毯', pick: () => catPick('rug'), en: 'a natural-colour flat-woven rug' },
    { zh: '燈光', how: '細桿落地燈，放床邊或角落', pick: () => budPick('lamp'), en: 'a slim floor lamp' },
    { zh: '收納', how: '白色收納盒統一顏色，桌面清空', pick: () => budPick('box'), en: 'uniform white storage boxes and clear surfaces' },
    { zh: '植物', how: '一兩盆小綠植', est: [300, 600], q: '黃金葛 小盆栽', en: 'one or two small green plants' },
    { zh: '椅子', how: '原本的椅子加米白色坐墊或椅套，不用換椅子', est: [200, 500], q: '椅墊 椅套 米白色', en: 'the existing chair kept, with a oatmeal linen seat cushion or slipcover' },
  ],
  [ // 北歐風：冷白＋淺灰，霧藍／鼠尾草綠點綴，黑色細節
    // 家具換色排第一：面積大、最有感（使用者覺得最重要）
    { zh: '櫃子、書桌換色', how: '原本的櫃子門片、書桌、衣櫃（房東的固定櫃也行）貼白色或淺橡木紋的可撕貼皮，不用換家具', est: [300, 900], q: '可撕 貼皮 白色', en: 'the existing cabinets, wardrobe doors and desk top refinished with removable white or pale oak wood-grain contact paper, keeping exactly the same shapes' },
    { zh: '地板換色', how: '白橡木或淺灰木紋的 PVC 自黏地板貼，直接貼在原本的地板上，退租撕掉', floor: true, q: '自黏地板貼 白橡木', en: 'the whole floor covered with pale whitewashed oak or light grey wood peel-and-stick vinyl planks' },
    { zh: '燈泡換色溫', how: '房間原本的燈換成自然光 4000K的 LED 燈泡（亮度一樣，只有光的顏色變）', est: [150, 400], bulb: true, q: 'LED 燈泡 4000K', en: 'the existing ceiling light bulbs swapped to neutral 4000K LED bulbs, so only the light colour changes slightly (same brightness)' },
    { zh: '寢具', how: '純白＋淺灰床包，加一條霧藍或鼠尾草綠的毯子', est: [600, 1300], q: '北歐 床包組 淺灰', en: 'crisp white and light grey bedding with a dusty blue throw' },
    { zh: '掛畫', how: '黑框幾何／抽象海報＋無痕掛勾', est: [200, 500], q: '北歐 黑框 掛畫', en: 'black-framed abstract graphic prints' },
    { zh: '抱枕', how: '霧藍、灰色幾何圖案抱枕', pick: () => budPick('cushion'), n: 2, en: 'dusty blue and grey geometric cushions' },
    { zh: '地毯', how: '白灰色圖案地毯', pick: () => catPick('rug'), en: 'a white and grey patterned rug' },
    { zh: '植物', how: '一盆大型綠植放角落', est: [800, 1500], q: '龜背芋 盆栽', en: 'a large leafy plant in the corner' },
    { zh: '燈光', how: '白色或黑色金屬落地燈', pick: () => budPick('lamp'), en: 'a white or black metal floor lamp' },
    { zh: '椅子', how: '原本的椅子加淺灰色坐墊或椅套，不用換椅子', est: [200, 500], q: '椅墊 椅套 淺灰色', en: 'the existing chair kept, with a light grey seat cushion or slipcover' },
  ],
  [ // 韓系奶油
    // 家具換色排第一：面積大、最有感（使用者覺得最重要）
    { zh: '櫃子、書桌換色', how: '原本的櫃子門片、書桌、衣櫃（房東的固定櫃也行）貼奶油白的可撕貼皮，不用換家具', est: [300, 900], q: '可撕 貼皮 奶油白', en: 'the existing cabinets, wardrobe doors and desk top refinished with removable cream white contact paper, keeping exactly the same shapes' },
    { zh: '地板換色', how: '奶油色淺木紋的 PVC 自黏地板貼，直接貼在原本的地板上，退租撕掉', floor: true, q: '自黏地板貼 奶油色淺木紋', en: 'the whole floor covered with creamy light wood peel-and-stick vinyl planks' },
    { zh: '燈泡換色溫', how: '房間原本的燈換成暖黃光 2700K的 LED 燈泡（亮度一樣，只有光的顏色變）', est: [150, 400], bulb: true, q: 'LED 燈泡 2700K', en: 'the existing ceiling light bulbs swapped to warm 2700K LED bulbs, so only the light colour changes slightly (same brightness)' },
    { zh: '寢具', how: '奶油色泡泡紗或華夫格床包', est: [600, 1300], q: '奶油色 泡泡紗 床包組', en: 'cream seersucker or waffle bedding' },
    { zh: '毯子', how: '淺米色毯子蓋床尾', pick: () => budPick('throw', p => /米/.test(p.desc)) || budPick('throw'), en: 'a light beige throw on the bed' },
    { zh: '鏡子', how: '拱形落地鏡（靠牆放，不用釘）', est: [500, 1000], q: '拱形 落地鏡', en: 'an arched full-length mirror leaning on the wall' },
    { zh: '燈光', how: '電池式燈串，繞床頭', pick: () => budPick('lights'), en: 'warm fairy lights around the headboard' },
    { zh: '抱枕', how: '奶白色抱枕', pick: () => budPick('cushion'), n: 2, en: 'cream white cushions' },
    { zh: '窗簾', how: '奶白色窗簾', pick: () => budPick('curtain'), en: 'cream white curtains' },
    { zh: '椅子', how: '原本的椅子加奶油色泡泡紗坐墊或椅套，不用換椅子', est: [200, 500], q: '椅墊 椅套 奶油色', en: 'the existing chair kept, with a cream seersucker seat cushion or slipcover' },
  ],
  [ // 工業風
    // 家具換色排第一：面積大、最有感（使用者覺得最重要）
    { zh: '櫃子、書桌換色', how: '原本的櫃子門片、書桌、衣櫃（房東的固定櫃也行）貼深色木紋或黑色的可撕貼皮，不用換家具', est: [300, 900], q: '可撕 貼皮 深色木紋', en: 'the existing cabinets, wardrobe doors and desk top refinished with removable dark wood-grain or matte black contact paper, keeping exactly the same shapes' },
    { zh: '地板換色', how: '深色木紋或水泥灰的 PVC 自黏地板貼，直接貼在原本的地板上，退租撕掉', floor: true, q: '自黏地板貼 深色木紋', en: 'the whole floor covered with dark wood or concrete-grey peel-and-stick vinyl planks' },
    { zh: '燈泡換色溫', how: '房間原本的燈換成暖黃光 2700K的 LED 燈泡（亮度一樣，只有光的顏色變）', est: [150, 400], bulb: true, q: 'LED 燈泡 2700K', en: 'the existing ceiling light bulbs swapped to warm 2700K LED bulbs, so only the light colour changes slightly (same brightness)' },
    { zh: '寢具', how: '深灰色床包＋咖啡色毯子', est: [600, 1300], q: '深灰 床包組', en: 'dark grey bedding with a brown throw' },
    { zh: '燈光', how: '黑色落地燈換愛迪生燈泡', pick: () => budPick('lamp'), en: 'a black floor lamp with an exposed Edison bulb' },
    { zh: '牆面', how: '磚紋可撕壁紙，只貼床頭那面', est: [500, 900], q: '磚紋 可撕 壁紙', en: 'brick-pattern wallpaper on the wall behind the bed' },
    { zh: '收納', how: '黑色鐵架（落地，不用釘）', est: [500, 900], q: '黑色 鐵架 層架', en: 'a black metal shelving unit' },
    { zh: '抱枕', how: '咖啡色、皮革感抱枕', pick: () => budPick('cushion'), n: 2, en: 'brown leather-look cushions' },
    { zh: '地毯', how: '深色平織地毯', pick: () => catPick('rug'), en: 'a dark flat-woven rug' },
    { zh: '椅子', how: '原本的椅子加咖啡色皮革感坐墊或椅套，不用換椅子', est: [200, 500], q: '椅墊 椅套 咖啡色', en: 'the existing chair kept, with a brown leather-look seat cushion or slipcover' },
  ],
  [ // 現代簡約：白、冷灰、炭黑，高對比
    // 家具換色排第一：面積大、最有感（使用者覺得最重要）
    { zh: '櫃子、書桌換色', how: '原本的櫃子門片、書桌、衣櫃（房東的固定櫃也行）貼霧白或淺灰的可撕貼皮，不用換家具', est: [300, 900], q: '可撕 貼皮 霧白', en: 'the existing cabinets, wardrobe doors and desk top refinished with removable matte white or light grey contact paper, keeping exactly the same shapes' },
    { zh: '地板換色', how: '淺灰石紋或水泥灰的 PVC 自黏地板貼，直接貼在原本的地板上，退租撕掉', floor: true, q: '自黏地板貼 淺灰石紋', en: 'the whole floor covered with light grey stone or concrete-look peel-and-stick vinyl planks' },
    { zh: '燈泡換色溫', how: '房間原本的燈換成自然光 4000K的 LED 燈泡（亮度一樣，只有光的顏色變）', est: [150, 400], bulb: true, q: 'LED 燈泡 4000K', en: 'the existing ceiling light bulbs swapped to neutral 4000K LED bulbs, so only the light colour changes slightly (same brightness)' },
    { zh: '寢具', how: '白＋炭灰素面床包（不要圖案、不要流蘇毯）', est: [500, 1200], q: '素色 床包組 炭灰', en: 'plain white and charcoal grey bedding, no throw' },
    { zh: '收納', how: '收納盒統一成灰白色，桌面、地面清空', pick: () => budPick('box'), n: 2, en: 'uniform grey and white storage boxes, clear surfaces and floor' },
    { zh: '燈光', how: '黑色細桿落地燈', pick: () => budPick('lamp'), en: 'a slim black floor lamp' },
    { zh: '窗簾', how: '淺灰色素面窗簾', pick: () => budPick('curtain'), en: 'plain light grey curtains' },
    { zh: '掛畫', how: '一幅大的黑白掛畫', est: [300, 700], q: '黑白 掛畫 大幅', en: 'one large black-and-white framed print' },
    { zh: '地毯', how: '灰色素面短毛地毯', pick: () => catPick('rug'), en: 'a plain grey low-pile rug' },
    { zh: '椅子', how: '原本的椅子加炭灰色坐墊或椅套，不用換椅子', est: [200, 500], q: '椅墊 椅套 炭灰色', en: 'the existing chair kept, with a charcoal grey seat cushion or slipcover' },
  ],
  [ // 復古中古
    // 家具換色排第一：面積大、最有感（使用者覺得最重要）
    { zh: '櫃子、書桌換色', how: '原本的櫃子門片、書桌、衣櫃（房東的固定櫃也行）貼胡桃木紋的可撕貼皮，不用換家具', est: [300, 900], q: '可撕 貼皮 胡桃木紋', en: 'the existing cabinets, wardrobe doors and desk top refinished with removable walnut wood-grain contact paper, keeping exactly the same shapes' },
    { zh: '地板換色', how: '胡桃木紋（人字拼更有味道）的 PVC 自黏地板貼，直接貼在原本的地板上，退租撕掉', floor: true, q: '自黏地板貼 胡桃木紋', en: 'the whole floor covered with walnut wood herringbone peel-and-stick vinyl planks' },
    { zh: '燈泡換色溫', how: '房間原本的燈換成暖黃光 2700K的 LED 燈泡（亮度一樣，只有光的顏色變）', est: [150, 400], bulb: true, q: 'LED 燈泡 2700K', en: 'the existing ceiling light bulbs swapped to warm 2700K LED bulbs, so only the light colour changes slightly (same brightness)' },
    { zh: '抱枕', how: '芥末黃、孔雀綠抱枕', pick: () => budPick('cushion'), n: 2, en: 'mustard yellow and teal cushions' },
    { zh: '寢具', how: '深綠或芥末黃床包', est: [600, 1300], q: '芥末黃 床包組', en: 'deep green or mustard bedding' },
    { zh: '地毯', how: '幾何圖案地毯', pick: () => catPick('rug'), en: 'a geometric-pattern rug' },
    { zh: '燈光', how: '球形燈罩檯燈', est: [500, 1000], q: '球形 檯燈 復古', en: 'a globe table lamp' },
    { zh: '掛畫', how: '復古海報＋無痕掛勾', est: [200, 500], q: '復古 海報', en: 'vintage posters' },
    { zh: '植物', how: '一盆中型綠植', est: [400, 800], q: '室內 盆栽', en: 'a medium green plant' },
    { zh: '椅子', how: '原本的椅子加芥末黃或孔雀綠坐墊或椅套，不用換椅子', est: [200, 500], q: '椅墊 椅套 芥末黃', en: 'the existing chair kept, with a mustard yellow or teal seat cushion or slipcover' },
  ],
];
// 地板貼：每坪約 NT$450–800（網路常見價格）；照片看不出房間多大，3D 那邊有量過就用，沒有就照 4 坪估
function floorEst() {
  const known = S.roomType && S.room.W && S.room.L;
  const ping = known ? S.room.W * S.room.L / 33058 : 4;
  return { ping, known, est: [r10(ping * 450), r10(ping * 800)] };
}
function kitItems() {
  return (STYLE_KIT[styleIdx] || STYLE_KIT[0]).map(k => {
    if (k.floor) { const f = floorEst(); k = { ...k, est: f.est, how: `${k.how}（${f.known ? `你的房間約 ${f.ping.toFixed(1)} 坪` : '照一般雅房 4 坪估，房間大小不同請自己換算'}，每坪約 NT$450–800）` }; }
    const p = k.pick ? k.pick() : null, n = k.n || 1;
    // 估價的用中間值算預算（用最低價算太樂觀）
    return { ...k, p, n, cost: p ? p.price * n : k.est ? r10((k.est[0] + k.est[1]) / 2) : 0, est: p ? null : k.est };
  }).filter(k => k.p || k.est);
}
// 預算：從最有感的開始放，放到用完（放不下的跳過，後面便宜的還能放）
// 地板貼預算不夠：改用一張大地毯蓋住大部分地板（顏色跟地板貼一樣挑），之後有錢再貼
function floorRug(k) {
  const rug = (typeof CATALOG !== 'undefined' ? CATALOG.items : []).filter(p => p.kind === 'rug' && Math.min(p.w, p.d) >= 120).sort((a, b) => a.price - b.price)[0];
  // 地毯沒有木紋，各風格另外挑地毯的顏色
  const [zh, en] = [['自然色或米色', 'natural beige'], ['白灰色', 'white and light grey'], ['奶油色', 'cream'], ['深灰或炭色', 'charcoal'], ['淺灰素面', 'plain light grey'], ['咖啡色或芥末黃幾何圖案', 'brown and mustard geometric']][styleIdx] || ['淺色', 'light'];
  return { zh: '地板換色（先用地毯）', how: `比較便宜的做法：先用一張大地毯蓋住床邊和走動的地方，顏色挑${zh}；之後有預算再貼地板`,
    p: rug, n: 1, cost: rug ? rug.price : 800, est: rug ? null : [500, 1200], q: `大地毯 ${zh.split('或')[0]}`,
    en: `a large ${en} rug covering most of the visible floor (the floor itself unchanged)`, rugAlt: true };
}
function kitPlan(budget) {
  const all = kitItems(), now = [], later = [];
  let total = 0, rugDone = false;
  for (const k of all) {
    if (rugDone && k.zh === '地毯') continue;          // 已經用大地毯蓋地板了，不用再買一張
    if (!budget || total + k.cost <= budget) { now.push(k); total += k.cost; continue; }
    later.push(k);
    if (k.floor) {                                    // 地板放不下：試試大地毯
      const alt = floorRug(k);
      if (total + alt.cost <= budget) { now.push(alt); total += alt.cost; rugDone = true; }
    }
  }
  return { now, later, total };
}
// 使用者勾的：key＝項目名稱，沒記錄的用預設（全勾，「先用地毯」不勾）
const KIT_SEL = new Map();
function kitOptions() {
  const all = kitItems(), out = [];
  for (const k of all) { out.push(k); if (k.floor) out.push(floorRug(k)); }      // 地板換色旁邊多一個便宜的「先用地毯蓋」
  return out;
}
const kitOn = k => (KIT_SEL.has(k.zh) ? KIT_SEL.get(k.zh) : !k.rugAlt);
// 勾起來的：生成圖、總價都照這份
function kitChosen() {
  const opts = kitOptions(), now = opts.filter(kitOn);
  return { opts, now, total: now.reduce((t, k) => t + k.cost, 0), all: opts.filter(k => !k.rugAlt).reduce((t, k) => t + k.cost, 0) };
}
// 光線：維持跟照片一樣（亮度、曝光、陰影、窗外光線、時間）；清單有「燈泡換色溫」才准改光的顏色
function lightRule(now) {
  const bulb = now.find(k => k.bulb), chosen = typeof DECOR_SEL !== 'undefined' && DECOR_SEL.light;
  const lamps = ' A new lamp on the list may appear in the room, but it must not change the overall brightness of the room.';
  // 額外要求裡選了燈光（暖黃光、間接燈條…）：照使用者選的
  if (chosen) return `Lighting: keep the same brightness, exposure, shadows, daylight from the window and time of day as the photo; the only lighting change is the one the user chose (${chosen.en}).${lamps}`;
  return (bulb
    ? `Lighting: keep the same brightness, exposure, shadows, daylight from the window and time of day as the photo; the only lighting change is the colour temperature from the new ${bulb.en.match(/to (.+?) LED/)?.[1] || ''} bulbs. Do not make the room darker, moodier or brighter.`
    : 'Lighting: keep it exactly as in the photo: same brightness, exposure, colour temperature, shadows, daylight from the window and time of day. Do not make the room darker, moodier, warmer or brighter.') + lamps;
}
// 給 AI：只畫預算內要做的改變
function kitPrompt() {
  const photoPlan = typeof isPhotoPlan === 'function' && isPhotoPlan();
  if ((modeId === 'plan' && !photoPlan) || !$('#kitWrap') || $('#kitWrap').hidden) return '';
  const { now } = kitChosen();
  // 照片排的 3D：新家具另外列了，這裡只管照片裡原本的家具
  if (photoPlan) return now.length ? `For the furniture and room already in the photo, make ONLY these renter-friendly changes, which are exactly what the user will buy: ${now.map(k => k.en).join('; ')}. Existing furniture may only change colour where this list says so, and keeps its exact shape and construction. The new furniture listed above is the only furniture added. ${lightRule(now)}` : lightRule(now);
  return now.length ? `Make ONLY these renter-friendly changes, which are exactly what the user will buy: ${now.map(k => k.en).join('; ')}. Everything not on this list must stay as in the photo: do not replace any furniture with a different model, do not add new furniture, appliances or TVs, and keep every piece's exact shape and construction; furniture may only change colour where this list says so. The style description above only sets colours and mood; do not add its signature items unless they are on this list. ${lightRule(now)}` : lightRule(now);
}
function renderKit() {
  const wrap = $('#kitWrap'); if (!wrap) return;
  const photoPlan = typeof isPhotoPlan === 'function' && isPhotoPlan();
  wrap.hidden = modeId === 'plan' && !photoPlan;      // 效果圖頁：3D 是照照片排的，才列「原本的家具怎麼換」
  if (wrap.hidden) return;
  const budget = +($('#photoBudget').value || 0), st = STYLES[styleIdx];
  const { opts, now, total, all } = kitChosen();
  const line = (k, i) => `<li class="kit-item${kitOn(k) ? '' : ' is-off'}"><label class="kit-check"><input type="checkbox" data-kit="${i}"${kitOn(k) ? ' checked' : ''}>
      <span><b>${k.zh}</b>：${k.how}　<b class="kit-cost">${k.p ? money(k.cost) : `約 ${money(k.cost)}`}</b></span></label>
    <div class="kit-buy">${k.p
    ? `<span class="dim">IKEA 參考款（顏色照上面挑）：</span><a href="${k.p.url}" target="_blank" rel="noopener noreferrer"><b>${esc(k.p.series)}</b> ${esc(k.p.desc)}</a> ${money(k.p.price)}${k.n > 1 ? ` ×${k.n}` : ''}`
    : `估價 ${money(k.est[0])}–${money(k.est[1])}（用中間值 ${money(k.cost)} 算）　<a href="${KIT_SHOP(k.q)}" target="_blank" rel="noopener noreferrer">找商品</a>`}${k.rugAlt ? `　<a href="https://shopee.tw/search?keyword=${encodeURIComponent(k.q)}&order=asc&sortBy=price" target="_blank" rel="noopener noreferrer">蝦皮找便宜的大地毯</a>` : ''}</div></li>`;
  $('#kitTitle').textContent = photoPlan ? `🛒 原本的家具不用換：換成「${st.zh}」要買的軟裝、貼皮` : `🛒 照片換成「${st.zh}」要買什麼`;
  const over = budget && total > budget;
  $('#kitBody').innerHTML = `
    <p class="dim">${photoPlan ? '照片裡（和你標成「本來就有」）的家具不用買，換這幾樣就有新風格；新加的家具在下面另外列。' : '照片裡的家具不動、不用換，換這幾樣最有感，依影響大小排序。'}
      標「估價」的是網路常見價格，其他是 IKEA 台灣官網的價格。<b>想做哪些自己勾</b>，生成改造圖時 AI 只畫勾起來的。</p>
    <p class="kit-sum">全部做約 <b>${money(all)}</b>　｜　你勾的 ${now.length} 樣：<b class="${over ? 'bad' : ''}">${money(total)}</b>
      ${budget ? (over ? `<span class="bad">，超過預算 ${money(total - budget)}</span>` : `<span class="ok-line">，在預算內，還剩 ${money(budget - total)}</span>`) : ''}</p>
    <p class="kit-tools"><button type="button" class="link-btn" data-kit-all="1">全部勾</button><button type="button" class="link-btn" data-kit-all="0">全部取消</button>
      ${budget ? `<button type="button" class="link-btn" data-kit-budget>照預算幫我勾（從最有感的開始）</button>` : '<span class="dim">填了預算，可以照預算幫你勾</span>'}</p>
    <ol class="kit-list">${opts.map(line).join('')}</ol>
    ${opts.some(k => k.rugAlt) ? '<p class="dim">「地板換色（先用地毯）」是比較便宜的替代：跟「地板換色」選一個就好。</p>' : ''}`;
  if (typeof renderShop === 'function' && !$('#shopWrap')?.hidden) renderShop();      // 下面家具清單的合計會用到
}
function bindKit() {
  $('#photoBudget').addEventListener('input', renderKit);
  $('#kitBody').addEventListener('change', e => {
    const c = e.target.closest('[data-kit]'); if (!c) return;
    const opts = kitOptions(), k = opts[+c.dataset.kit]; if (!k) return;
    KIT_SEL.set(k.zh, c.checked);
    // 地板貼和大地毯二選一
    if (c.checked && (k.floor || k.rugAlt)) opts.filter(o => o !== k && (o.floor || o.rugAlt)).forEach(o => KIT_SEL.set(o.zh, false));
    renderKit();
  });
  $('#kitBody').addEventListener('click', e => {
    const a = e.target.closest('[data-kit-all]'), b = e.target.closest('[data-kit-budget]');
    if (a) { kitOptions().forEach(k => KIT_SEL.set(k.zh, a.dataset.kitAll === '1' && !k.rugAlt)); renderKit(); }
    if (b) {
      const { now } = kitPlan(+($('#photoBudget').value || 0));
      kitOptions().forEach(k => KIT_SEL.set(k.zh, now.some(n => n.zh === k.zh)));
      renderKit(); toast(`照預算勾了 ${now.length} 樣，可以再自己改`);
    }
  });
}
