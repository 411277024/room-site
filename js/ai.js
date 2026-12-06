/* =========================================================
   換風格：四種改造方式、照片壓縮、呼叫後端（再由後端呼叫 OpenAI）、前後對照、推薦家具
   瀏覽器  ──>  我們的伺服器 server.js  ──>  OpenAI
   API Key 只放在伺服器，瀏覽器永遠拿不到。
   ========================================================= */
// 「照片換風格」頁只做一件事：家具不動、不加，只換風格和軟裝
// 要換位置、加家具 → 到「規劃擺放」用 3D 排（尺寸準、會檢查擋門和走道），不在照片上讓 AI 猜
// 'plan' 是「效果圖＆購物」頁（用 3D 排好的房間）
const MODES = [
  { id: 'style',  name: '只換風格', desc: '家具位置不動，換材質、顏色和燈光', need: '需要房間照片' },
];
const PLAN_MODE = { id: 'plan', name: '效果圖', desc: '用 3D 排好的房間，讓 AI 畫一張氛圍參考圖' };
// 給小資租屋族：只分雅房（共用衛浴）和套房（有自己的衛浴）
const ROOM_TYPES = [
  { id: 'yafang', zh: '雅房', en: 'small rented bedroom in Taiwan with a shared bathroom outside the room (bed, wardrobe and desk in one small room)' },
  { id: 'studio', zh: '套房', en: 'small rented studio room in Taiwan with its own bathroom behind a door (sleeping, working and living in one room)' },
];
const STYLES = [
  { zh: '日式無印', colors: ['#EFE8DC', '#C49A6C', '#9C948A'], en: 'Japanese Muji style. Palette: warm off-white, oatmeal beige and natural light wood only, no other colours. Materials: plain undyed linen and cotton, rattan, paper lamp shade. Signature: completely plain solid-colour textiles with no patterns, low and sparse decor, uniform storage boxes, everything tidy and almost empty, soft diffused daylight. Avoid: patterns, plants in large numbers, black accents, posters, knitted chunky throws' },
  { zh: '北歐風',   colors: ['#F7F8F8', '#9FB3C4', '#2B2B2B'], en: 'Scandinavian style. Palette: crisp cool white walls and bedding, light grey, with muted dusty blue and sage green accents and small matte black details. Materials: wool, chunky knit, pale oak. Signature: black-framed graphic or abstract prints, geometric-patterned cushions, a light grey or white-and-grey patterned rug, one big leafy plant, a white or black metal floor lamp, bright airy daylight, hygge cosiness. Avoid: warm beige-and-brown overall tone (keep it cool, bright and white), rattan' },
  { zh: '韓系奶油', colors: ['#FFF6E8', '#F0DCC0', '#E6C3A3'], en: 'Korean cream aesthetic. Palette: ivory, cream, butter and milk-tea beige, everything soft and pastel. Materials: boucle, seersucker and waffle textures, frilled or rounded edges. Signature: arched full-length mirror, wavy or rounded shapes, warm fairy lights, mushroom or pleated lamp, cute small decor, dreamy soft warm glow. Avoid: dark colours, black metal, wood-heavy look' },
  { zh: '工業風',   colors: ['#3B3B3B', '#8A5A3C', '#A6A6A6'], en: 'industrial loft style. Palette: charcoal, black, rust brown, cognac leather and concrete grey. Materials: black metal, raw dark wood, brick, concrete, leather. Signature: brick or concrete-look accent wall, black metal shelving, Edison bulb lighting, dark bedding, moody low warm light. Avoid: pastel or cream tones, white bright look' },
  { zh: '現代簡約', colors: ['#FFFFFF', '#A9AEB3', '#1E2124'], en: 'modern minimalist style. Palette: pure white, cool light grey, charcoal and black only, high contrast, no wood tones visible on textiles. Materials: matte surfaces, smooth cotton, metal. Signature: plain grey and white bedding, slim black floor lamp, light grey curtains, one large black-and-white framed print, sleek straight lines, nearly empty surfaces, cool neutral light. Avoid: plants clutter, knitted or fringed throws, warm beige, rattan, natural textures' },
  { zh: '復古中古', colors: ['#7A4B2A', '#D9A441', '#2F6F6A'], en: 'mid-century modern style. Palette: walnut brown, mustard yellow, teal and burnt orange. Materials: walnut wood, velvet, brass. Signature: globe or mushroom table lamp, bold geometric-pattern rug, mustard and teal cushions and bedding, vintage posters, rich warm colourful mood. Avoid: all-white or all-beige look' },
];
// 商品跟風格有多合（-1～1）：依商品名稱裡的顏色／材質，各風格加減分，讓不同風格挑出不一樣的家具
// 0 日式無印、1 北歐風、2 韓系奶油、3 工業風、4 現代簡約、5 復古中古
const STYLE_FIT_RULES = [
  [/橡木|橡膠木|樺木|松木|竹|實木|天然|原木|梣木|山毛櫸|白楊/, [1, .7, .1, -.3, -.5, -.2]],
  [/染色橡木|深色|黑棕/, [-.6, -.5, -.4, .4, -.2, .5]],
  [/染白|白色.*木|木.*白色/, [.2, .5, -.1, -.5, -.2, -.5]],   // 白＋淺木：北歐招牌
  [/白/, [.4, .7, .5, -.8, .8, -.6]],
  [/米色|奶油|米白|淺米|乳白|象牙|灰米/, [.6, -.3, 1, -1, -.4, -.3]],
  [/黑|碳|鐵|金屬|鋼/, [-1, .1, -1, 1, .6, -.2]],
  [/灰/, [-.3, .5, -.4, .3, 1, -.5]],
  [/胡桃|柚木|深棕|棕色|褐色|咖啡/, [-.4, -.6, -.6, .6, -.6, 1]],
  [/黃|芥末|橘|土耳其藍|藍|綠|紅/, [-1, .1, -.6, -.3, -1, .9]],
  [/粉/, [-.5, -.2, .8, -1, -.8, .2]],
  [/黃金|黃銅|銅/, [-.5, -.3, .2, .3, -.4, .8]],
  [/籐|藤/, [.7, -.5, .3, -.5, -.8, .4]],
  [/玻璃|鏡面/, [-.3, 0, 0, .3, .5, 0]],
];
function styleFit(p, i = styleIdx) {
  let v = 0;
  for (const [re, w] of STYLE_FIT_RULES) if (re.test(p.desc || '')) v += w[i];
  return Math.max(-1, Math.min(1, v));
}
const styleOkFor = (p, i = styleIdx) => styleFit(p, i) >= .5;
let modeId = 'style', roomTypeId = 'yafang', styleIdx = 0;
let photoFile = null, photo = null;   // photo = { blob, b64, w, h }
let PHOTO_REF = null;                  // 從照片讀出來的 { wall, floor, bright, warm }，效果圖用
let planShot = null;                  // 「照我的擺法」用的 3D 參考圖
let afterSrc = null, afterIsMock = false;
let serverReady = false;
// 「照我的擺法」每個視角各自的結果：key = 風格｜視角｜擺法內容
const RESULTS = new Map();
// 有 3D（scene3d.js）就用 3D 的鏡頭拍照；不支援 WebGL 時退回舊的方塊圖
const has3D = () => !!window.Room3D?.ok;
const takePlanShot = () => has3D() ? Room3D.snapshot() : render3DForAI();

const provider = () => $('#provider').value;
const mode = () => modeId === 'plan' ? PLAN_MODE : MODES.find(m => m.id === modeId);

/* ---------- 使用密碼：放上網路時，網站主人可以設密碼，避免額度被陌生人用光 ---------- */
const siteCode = () => { try { return localStorage.getItem('siteCode') || ''; } catch { return ''; } };
const siteHeaders = () => (siteCode() ? { 'X-Site-Code': siteCode() } : {});

/* ---------- 後端連線檢查 ---------- */
async function checkServer() {
  const box = $('#serverState');
  const set = (cls, html) => { box.className = 'server-state ' + cls; box.innerHTML = `<span>${html}</span>`; };
  if (location.protocol === 'file:') {
    serverReady = false;
    set('warn', '現在是直接打開檔案，沒有經過後端，所以只能用模擬模式。請在專案資料夾執行 <code>npm start</code>，再打開 <code>http://localhost:3000</code>。');
  } else {
    try {
      const j = await (await fetch('/api/health', { cache: 'no-store', headers: siteHeaders() })).json();
      $('#siteCodeBox').hidden = !j.needCode;
      serverReady = j.hasKey && j.codeOk !== false;
      if (serverReady) set('ok', j.needCode ? '密碼正確，可以使用 OpenAI。' : '已連上後端，可以使用 OpenAI。');
      else if (j.hasKey) set('warn', siteCode() ? '使用密碼不對，請再確認一次。沒有密碼可以先用模擬模式。' : '這個網站的 AI 功能要輸入使用密碼（向網站主人拿）。沒有密碼可以先用模擬模式。');
      else set('warn', '後端已啟動，但還沒設定 API Key：在資料夾裡建立 <code>.env</code>，填入 OPENAI_API_KEY 後重新執行 <code>npm start</code>。');
    } catch {
      serverReady = false;
      set('warn', '連不上後端伺服器，請確認 <code>npm start</code> 還在執行。');
    }
  }
  if (!serverReady) $('#provider').value = 'mock';
  onProvider(true);
}

/* ---------- 選項：改造方式、房間類型、風格 ---------- */
function renderModes() {
  $('#modes').innerHTML = MODES.map(m => `
    <button class="mode-card" role="radio" aria-checked="${m.id === modeId}" data-mode="${m.id}">
      <b>${m.name}</b><span>${m.desc}</span><small>${m.need}</small>
    </button>`).join('');
}
function renderRoomTypes() {
  $('#roomTypes').innerHTML = ROOM_TYPES.map(t => `<button class="chip" role="radio" aria-checked="${t.id === roomTypeId}" data-id="${t.id}">${t.zh}</button>`).join('');
}
function renderStyles() {
  $('#styles').innerHTML = STYLES.map((s, i) => `
    <button class="style-card" role="radio" aria-checked="${i === styleIdx}" data-i="${i}">
      <span class="swatch">${s.colors.map(c => `<i style="background:${c}"></i>`).join('')}</span>
      <b>${s.zh}</b>
    </button>`).join('');
}

/* 風格：「換風格」和「規劃擺放」的 3D、購物清單共用同一個 */
function setStyle(i) {
  styleIdx = i;
  renderStyles();
  renderPlanStyles();
  window.Room3D?.setTheme(i);
  if (typeof renderShop === 'function') renderShop();
  if (typeof renderKit === 'function') renderKit();
  if (modeId === 'plan') updateModeUI();
}
function renderPlanStyles() {
  const box = $('#styleTools'); if (!box) return;
  box.innerHTML = STYLES.map((st, i) => `<button class="style-pill" role="radio" aria-checked="${i === styleIdx}" data-i="${i}" title="把 3D 換成${st.zh}">
    <span class="dots">${st.colors.map(c => `<i style="background:${c}"></i>`).join('')}</span>${st.zh}</button>`).join('');
}

function setMode(id) {
  if (id !== modeId) afterSrc = null;   // 換模式後，舊的結果對不上新的「改造前」
  modeId = id;
  renderModes();
  updateModeUI();
}

/* 依照改造方式調整第 2 步：照片模式要上傳照片；「照我的擺法」顯示目前的平面圖 */
async function updateModeUI() {
  const isPlan = modeId === 'plan';
  // 同一個頁面框架，兩種用途：效果圖＆購物（3D）／照片換風格
  $('#aiKicker').textContent = isPlan ? '02 — Look & Shop' : '03 — Photo';
  $('#h-ai').textContent = isPlan ? '效果圖＆購物' : '照片換風格';
  $('#aiLead').textContent = isPlan
    ? '用「規劃擺放」3D 裡排好的房間：選個風格讓 AI 畫一張氛圍圖，下面列出每件家具對應的實際商品和總價。'
    : '拍一張現在的房間，選一個風格，AI 會畫出改造後的樣子。';
  $('#modeStep').hidden = true;                       // 只剩一種方式，不用選
  $('#photoScope').hidden = isPlan;
  applyPhotoTo3D();
  if (typeof renderKit === 'function') renderKit();
  // 雅房／套房：只換風格家具不動，不用問；3D 那邊已經選過
  $('#roomStep').hidden = true;
  $('#toPhoto').hidden = !isPlan;
  $('#genImg').textContent = isPlan ? '產生效果圖' : '產生改造圖';
  $('#planSource').hidden = !isPlan;
  $('#photoStepTitle').textContent = isPlan ? '確認你的擺法' : '上傳房間照片';
  $('#dropTitle').textContent = isPlan ? '（可選）加一張房間照片' : '選擇房間照片';
  $('#dropHint').textContent = isPlan ? '讓 AI 參考你房間真實的牆面、地板和光線' : '或把照片拖到這裡';
  $('#angleBar').hidden = !isPlan;
  $('#shopWrap').hidden = !isPlan;        // 購物清單跟著 3D 排的家具，照片模式不顯示
  if (isPlan && typeof renderShop === 'function') renderShop();
  if (isPlan) {
    const A = analyze(), n = countIssues(A);
    $('#planSourceText').innerHTML = !S.furn.length
      ? (photo
        ? '<b>3D 房間還是空的，沒關係。</b>按「產生效果圖」會直接把你的照片換成這個風格（跟「照片換風格」一樣，家具不動）。<br><span class="dim">要加床、衣櫃這類佔位置的家具，再到「規劃擺放」用 3D 排。</span>'
        : '<b>房間還是空的。</b>先到「規劃擺放」放幾件家具；或在下面加一張房間照片，直接把照片換風格。')
      : isPhotoPlan() && photoMoved()
        ? `<b>你用「幫我排」換了整間的擺法</b>，原本照片的角度畫不出新的位置，所以改用 3D 目前的角度、照新擺法生成（照片只參考牆面、地板顏色和光線）。<br><span class="dim">想要照原照片加東西：到「規劃擺放」按 ↶ 復原到排之前。要換角度，在 3D 轉好再按生成。</span>`
      : isPhotoPlan()
        ? `<b>照你的照片改</b>：照片裡的家具不動，只把新加的 ${S.furn.filter(f => !f.photo && !f.fixed).length} 件畫進照片，看起來會跟原本的照片一樣真實。${n ? `<br><span class="bad">3D 還有 ${n} 個問題</span>，實際上沒問題的話，可以在「規劃擺放」按「實際上沒問題」。` : ''}`
        : `<b>${S.furn.length} 件家具</b>，${n ? `<span class="bad">還有 ${n} 個問題沒解決</span>，生成前建議先修好。` : '檢查都通過了。'}<br><span class="dim">用「規劃擺放」3D 裡目前的角度拍照。</span>`;
    // 照 3D 擺法生成、又有照片（例如用「幫我排」整間重排過）：3D 縮圖下面也放原本的房間照片對照
    const showPhoto = !!photo && S.furn.length && !photoEdit();
    $('#planPhoto').hidden = !showPhoto;
    if (showPhoto) $('#planPhotoImg').src = `data:image/jpeg;base64,${photo.b64}`;
    planShot = S.furn.length ? await takePlanShot() : null;
    // 縮圖：顯示會拿去生成的那個角度
    const thumb = $('#planThumb'), tg = thumb.getContext('2d');
    thumb.width = 180; thumb.height = 135; tg.fillStyle = '#F4F5F1'; tg.fillRect(0, 0, 180, 135);
    if (planShot) { const im = new Image(); im.src = planShot.dataUrl; await im.decode(); tg.drawImage(im, 0, 0, 180, 135); }
    // 換了角度、風格或擺法：顯示那個組合之前生成過的結果
    const hit = RESULTS.get(resultKey());
    afterSrc = hit?.src || null; afterIsMock = !!hit?.mock;
    $('#afterCap').textContent = hit?.cap || '';
    renderShots();
  }
  renderCompare();
}

/* ---------- 視角（照我的擺法） ---------- */
function layoutSig() {
  return JSON.stringify({
    room: S.room, doors: S.doors, windows: S.windows, roomTypeId, extra: $('#extra').value.trim(),
    furn: S.furn.map(({ name, w, d, h, z, x, y, rot }) => [name, w, d, h, z || 0, x, y, rot]),
    photo: photo ? photo.b64.length : 0,
  });
}
const curPoseKey = () => has3D() ? Room3D.poseKey() : 'a' + view3d.angle;
// 3D 是照照片排的（有照片裡的家具）：效果圖直接改那張照片，跟角度無關
const isPhotoPlan = () => modeId === 'plan' && !!photo && S.furn.some(f => f.photo);
// 按了「不知道怎麼排？」的整間重排（幫我挑家具＋排好、只重排現有的）並套用：照片的角度畫不出新擺法
// 自己拖、轉家具（例如修正 AI 看錯的位置）不算，還是照原照片加東西
const photoMoved = () => S.furn.some(f => f.photo && f.relaid);
// 效果圖直接改照片：照片排的 3D、而且照片裡的家具還在原位
const photoEdit = () => isPhotoPlan() && !photoMoved();
const resultKey = (pk = photoEdit() ? 'photo' : curPoseKey()) => `${styleIdx}|${pk}|${layoutSig()}`;
// 同一個風格、同一個擺法下，已經生成過的所有角度
function shotsForNow() {
  const head = `${styleIdx}|`, tail = `|${layoutSig()}`;
  return [...RESULTS.entries()].filter(([k]) => k.startsWith(head) && k.endsWith(tail));
}
function renderShots() {
  const list = shotsForNow(), cur = resultKey();
  $('#shots').innerHTML = list.map(([k, r], i) =>
    `<button class="shot ${k === cur ? 'is-cur' : ''}" data-i="${i}" title="切換到這個角度"><img src="${r.src}" alt="已生成的角度 ${i + 1}"></button>`).join('');
  $('#shotsWrap').hidden = !list.length;
}
// 之前生成的結果轉成 JPEG，當作其他角度的參考圖（讓不同角度看起來是同一間房間）
async function toJpegB64(src) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return blobToB64(await new Promise(r => c.toBlob(r, 'image/jpeg', .9)));
}

/* ---------- 照片：用 canvas 縮小並轉 JPEG，減少上傳流量 ---------- */
async function prepPhoto() {
  if (!photoFile) return;
  try {
    const bmp = await createImageBitmap(photoFile);
    const max = +$('#maxSide').value, q = +$('#quality').value;
    let w = bmp.width, h = bmp.height;
    if (max && Math.max(w, h) > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    photo = { blob, b64: await blobToB64(blob), w, h };
    PHOTO_REF = readPhotoColors(c);
    applyPhotoTo3D();
    if (modeId === 'plan') { updateModeUI(); return; }   // 重拍 3D（牆面、地板換色了）
    $('#photoInfo').textContent = `原始 ${bmp.width}×${bmp.height}（${kb(photoFile.size)} KB），壓縮後 ${w}×${h}（${kb(blob.size)} KB），少傳了 ${Math.max(0, 100 - blob.size / photoFile.size * 100).toFixed(0)}%。`;
    renderCompare();
  } catch {
    $('#photoInfo').textContent = '這張照片讀不進來，請換一張 JPG 或 PNG。';
  }
}
/* ---------- 讀照片：牆面、地板的顏色和光線 ----------
   牆面：照片中上段（去掉太亮的窗戶、太暗的陰影）取中間值；地板：最下面一段的中間；光線：整體亮度和冷暖 */
function readPhotoColors(src) {
  const N = 64, c = document.createElement('canvas'); c.width = N; c.height = N;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data;
  const px = (x0, x1, y0, y1) => {
    const out = [];
    for (let y = Math.floor(y0 * N); y < y1 * N; y++) for (let x = Math.floor(x0 * N); x < x1 * N; x++) {
      const i = (y * N + x) * 4; out.push([d[i], d[i + 1], d[i + 2]]);
    }
    return out;
  };
  const lum = ([r, g2, b]) => 0.299 * r + 0.587 * g2 + 0.114 * b;
  const median = arr => {
    if (!arr.length) return null;
    const s = arr.slice().sort((a, b) => lum(a) - lum(b)), mid = s.slice(Math.floor(s.length * 0.3), Math.ceil(s.length * 0.7));
    return [0, 1, 2].map(k => Math.round(mid.reduce((t, p) => t + p[k], 0) / mid.length));
  };
  const hex = c3 => '#' + c3.map(v => v.toString(16).padStart(2, '0')).join('');
  const wallPx = px(0, 1, 0.1, 0.5).filter(p => lum(p) < 245 && lum(p) > 50 && Math.max(...p) - Math.min(...p) < 70);   // 牆面不太會是很鮮豔的顏色（海報、窗簾不算）
  // 地板：照片下方常被床單、地毯蓋住（藍色床單會被當成地板）。只取「像地板」的顏色：
  // 灰白黑（磁磚、水泥）或木頭色（紅≥綠≥藍），鮮豔的藍、綠、紫、粉這類多半是床單、地毯，不算
  const floorLike = ([r, g2, b]) => { const mx = Math.max(r, g2, b), mn = Math.min(r, g2, b);
    return mx - mn < 28 || (r >= g2 - 4 && g2 >= b - 4 && r - b < 130); };
  const lowPx = px(0, 1, 0.68, 1), floorOk = lowPx.filter(floorLike);
  // 木頭色（紅明顯多於藍）夠多就當木地板；不然是磁磚、水泥這類灰白色
  // 木地板常常只在家具之間露出來，往上多看一點（下半張照片）
  const woodPx = px(0, 1, 0.45, 1).filter(([r, g2, b]) => r - b >= 22 && r >= g2 && g2 >= b && Math.max(r, g2, b) < 235);
  const floorPx = woodPx.length >= Math.max(30, floorOk.length * 0.2) ? woodPx
    : floorOk.length > lowPx.length * 0.12 ? floorOk : px(0.2, 0.8, 0.82, 1);
  const all = px(0, 1, 0, 1);
  const avg = k => all.reduce((t, p) => t + p[k], 0) / all.length;
  const L = all.reduce((t, p) => t + lum(p), 0) / all.length, warm = avg(0) - avg(2);
  return {
    wall: hex(median(wallPx.length > 50 ? wallPx : px(0, 1, 0.1, 0.5))), floor: hex(median(floorPx)),
    bright: L > 165 ? '明亮' : L > 110 ? '普通' : '偏暗', warm: warm > 18 ? '偏暖（黃光）' : warm < -6 ? '偏冷（白光）' : '中性',
    brightEn: L > 165 ? 'bright' : L > 110 ? 'moderate' : 'dim', warmEn: warm > 18 ? 'warm yellowish' : warm < -6 ? 'cool white' : 'neutral',
  };
}
// 顏色取個大概的中文名字
function colorName(h) {
  const n = parseInt(h.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, sat = mx - mn;
  if (sat < 18) return l > 215 ? '白色' : l > 170 ? '淺灰' : l > 110 ? '灰色' : '深灰';
  if (r >= g && g >= b) return l > 200 ? '米白' : l > 160 ? (sat > 50 ? '淺木色' : '米色') : l > 100 ? '木色' : '深木色';
  if (g >= r && g >= b) return l > 170 ? '淺綠' : '綠色';
  if (b >= r && b >= g) return l > 170 ? '淺藍' : '藍色';
  return l > 170 ? '淺粉' : '紅棕色';
}
// 照片的牆面、地板顏色套到 3D（可以關掉），並說明這張照片具體會被拿來做什麼
function applyPhotoTo3D() {
  const on = modeId === 'plan' && PHOTO_REF && $('#photoTo3D')?.checked !== false;
  const dw = modeId === 'plan' && DECOR_SEL.wall?.hex, df = modeId === 'plan' && DECOR_SEL.floor?.hex;
  const c = { wall: dw || (on && PHOTO_REF.wall) || null, floor: df || (on && PHOTO_REF.floor) || null };
  window.Room3D?.setRoomColors?.(c.wall || c.floor ? c : null);
  renderPhotoUse();
}
/* ---------- 額外要求：看懂要改什麼，給具體的選項，說清楚會變什麼 ----------
   租屋族不能拆地板、不能油漆，所以每一項都附上租屋做得到的方法 */
const DECOR = [
  { id: 'floor', re: /地板|地面|磁磚|木地板/, zh: '地板', to3D: true,
    how: '租屋不能拆原本的地板：用免膠拼接地板、可撕的 PVC 地板貼，或鋪大地毯蓋住',
    opts: [['淺橡木', '#D9BE94', 'light oak wood-look click-lock vinyl plank flooring'], ['胡桃木', '#7A5236', 'dark walnut wood-look vinyl plank flooring'],
      ['人字拼', '#C9A57A', 'herringbone wood-look vinyl flooring'], ['水泥灰', '#A8A6A1', 'grey concrete-look vinyl flooring'], ['白大理石', '#E6E3DE', 'white marble-look vinyl floor tiles']] },
  { id: 'wall', re: /牆|壁紙|油漆|漆/, zh: '牆面', to3D: true,
    how: '租屋多半不能油漆：用可撕除的壁紙、壁貼，或掛一大片掛布',
    opts: [['奶油白', '#F3EADB', 'warm cream white walls (peel-and-stick wallpaper)'], ['淺灰', '#D9D9D6', 'light grey walls'],
      ['鼠尾草綠', '#B7C2A8', 'sage green walls'], ['霧藍', '#B9C6D1', 'dusty blue walls'], ['奶茶色', '#D8C3A8', 'milk-tea beige walls']] },
  { id: 'light', re: /燈|光線|光|太暗|太亮/, zh: '燈光',
    how: '不用動天花板的燈：加落地燈、檯燈或 LED 燈條（用黏的，不用釘）',
    opts: [['暖黃光', '#F5C86A', 'warm 2700K lighting from a floor lamp and a table lamp'], ['自然白光', '#F4F4EE', 'bright neutral white daylight-like lighting'],
      ['間接燈條', '#F2D9A0', 'soft hidden LED strip lighting behind the furniture']] },
  { id: 'curtain', re: /窗簾|窗/, zh: '窗簾',
    how: '用伸縮桿或免釘窗簾軌就不用打牆',
    opts: [['亞麻米白', '#E8DFCE', 'light linen curtains in off-white'], ['遮光深灰', '#5A5C5E', 'dark grey blackout curtains'], ['木百葉', '#C9A77A', 'wooden venetian blinds']] },
  { id: 'bedding', re: /床單|寢具|被子|床包|枕頭/, zh: '寢具',
    how: '最便宜、效果最明顯的換法',
    opts: [['白色棉麻', '#F4F1EA', 'white cotton-linen bedding'], ['灰綠', '#9AA895', 'sage green bedding'], ['格紋', '#C8B08A', 'beige checked bedding']] },
  { id: 'plant', re: /植物|綠意|盆栽/, zh: '植物',
    how: '放窗邊或角落，不用釘牆',
    opts: [['幾盆小植物', '#7C9A7E', 'a few small potted plants on the desk and windowsill'], ['一盆大型盆栽', '#55695E', 'one large floor plant such as a monstera in a corner']] },
  { id: 'rug', re: /地毯/, zh: '地毯',
    how: '最簡單蓋住醜地板的方法',
    opts: [['米白長毛', '#EDE6D8', 'a cream shaggy rug'], ['灰色短毛', '#A6A6A6', 'a grey low-pile rug'], ['幾何圖案', '#B5653A', 'a rug with a geometric pattern']] },
];
let DECOR_SEL = {};     // { floor: { zh, hex, en } }
const decorHits = text => DECOR.filter(d => d.re.test(text));
function renderDecor() {
  const box = $('#decorBox'), text = $('#extra').value.trim(), hits = decorHits(text);
  Object.keys(DECOR_SEL).forEach(k => { if (!hits.some(d => d.id === k)) delete DECOR_SEL[k]; });   // 字刪掉了，選項也拿掉
  if (!text) { box.hidden = true; applyPhotoTo3D(); return; }
  box.hidden = false;
  const rows = hits.map(d => {
    const sel = DECOR_SEL[d.id];
    return `<div class="decor-row">
      <p><b>${d.zh}</b>：選一個${d.to3D && modeId === 'plan' ? '（3D 會跟著換）' : ''}</p>
      <div class="decor-opts">${d.opts.map(([zh, hex]) => `<button class="decor-opt" data-d="${d.id}" data-zh="${zh}" aria-pressed="${sel?.zh === zh}"><i style="background:${hex}"></i>${zh}</button>`).join('')}</div>
      <p class="dim">租屋怎麼做：${d.how}</p>
    </div>`;
  }).join('');
  const chosen = hits.filter(d => DECOR_SEL[d.id]);
  const summary = chosen.length
    ? `<p class="decor-sum"><b>會改變的地方：</b>${chosen.map(d => `${d.zh} → <b>${DECOR_SEL[d.id].zh}</b>${d.to3D && modeId === 'plan' ? '（3D 已換）' : ''}`).join('、')}。生成時會明確告訴 AI 這幾項，其他照你選的風格。${typeof decorPlan === 'function' && decorPlan().length ? `<br>花費約 <b>${money(decorPlan().reduce((t, x) => t + x.cost, 0))}</b> 起（做法和商品看下面的購物清單，會算進預算）` : ''}</p>`
    : hits.length ? '<p class="decor-sum dim">選好之後，這裡會列出具體改了什麼。</p>' : '';
  const wantsFurn = typeof needsOf === 'function' && needsOf(DECOR.reduce((t, d) => t.replace(new RegExp(d.re.source, 'g'), ''), text)).length;
  box.innerHTML = (hits.length ? '<p class="pu-title">我看懂的要求</p>' + rows : '')
    + summary
    + (!hits.length && !wantsFurn ? `<p class="dim">這句沒有對應的選項，會原文交給 AI 參考（不一定做得到）。可以試試寫「換地板」「牆面」「燈光」「窗簾」「寢具」「植物」「地毯」。</p>` : '');
  applyPhotoTo3D();
}
// 給 AI 的明確指示
function decorPrompt() {
  const chosen = DECOR.filter(d => DECOR_SEL[d.id]);
  if (!chosen.length) return '';
  return 'The user chose these specific changes, apply them exactly (they override the photo and the style defaults): '
    + chosen.map(d => `${d.id}: ${DECOR_SEL[d.id].en}`).join('; ') + '.';
}
function renderPhotoUse() {
  const box = $('#photoUse');
  if (modeId !== 'plan' || !PHOTO_REF) { box.hidden = true; return; }
  const r = PHOTO_REF, sw = c => `<i class="sw" style="background:${c}"></i>`;
  const on = $('#photoTo3D')?.checked !== false;
  box.hidden = false;
  box.innerHTML = `
    <p class="pu-title">從這張照片讀到的</p>
    <ul>
      <li>${sw(r.wall)}牆面：<b>${colorName(r.wall)}</b> <span class="dim">${r.wall}</span></li>
      <li>${sw(r.floor)}地板：<b>${colorName(r.floor)}</b> <span class="dim">${r.floor}</span></li>
      <li><i class="sw sun"></i>光線：<b>${r.bright}、${r.warm}</b></li>
    </ul>
    <p class="pu-title">具體會改變的地方</p>
    <ol>
      <li><b>3D 的牆和地板</b>換成照片的顏色${on ? '（已套用，上面的縮圖和「規劃擺放」的 3D 都看得到）' : '（目前關閉）'}。</li>
      <li><b>生成效果圖時</b>，照片會一起傳給 AI，並明確告訴它：牆面約 ${r.wall}、地板約 ${r.floor}、光線${r.bright}${r.warm}，窗外景色也照照片畫。</li>
      <li><b>不會改的</b>：家具的位置、大小、方向還是照 3D；家具的款式照你選的風格。</li>
    </ol>
    <label class="check"><input type="checkbox" id="photoTo3D" ${on ? 'checked' : ''}>3D 的牆面、地板用照片的顏色</label>
    <button class="link-btn" id="photoRemove">移除照片</button>`;
}
const blobToB64 = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(b); });

/* ---------- 前後對照（拖曳中間的把手） ---------- */
function beforeImage() {
  if (modeId === 'plan') {
    if (photoEdit()) return { src: `data:image/jpeg;base64,${photo.b64}`, w: photo.w, h: photo.h, label: '你的照片' };
    if (planShot) return { src: planShot.dataUrl, w: planShot.w, h: planShot.h, label: '你的擺法' };
    // 3D 還沒放家具、但加了照片：先顯示照片
    return photo ? { src: `data:image/jpeg;base64,${photo.b64}`, w: photo.w, h: photo.h, label: '你的照片' } : null;
  }
  return photo ? { src: `data:image/jpeg;base64,${photo.b64}`, w: photo.w, h: photo.h, label: '改造前' } : null;
}
function renderCompare() {
  const c = $('#compare'), before = beforeImage();
  $('#downloadAfter').hidden = !afterSrc;
  if (afterSrc) $('#downloadAfter').href = afterSrc;
  if (!before) {
    c.style.aspectRatio = '4 / 3';
    c.innerHTML = `<div class="compare-empty">${modeId === 'plan' ? '先到「規劃擺放」排好家具，<br>或在左邊加一張房間照片，<br>這裡會顯示你的擺法。' : '上傳一張房間照片，<br>改造前後會在這裡對照。'}</div>`;
    return;
  }
  c.style.aspectRatio = `${before.w} / ${before.h}`;
  if (!afterSrc) {
    // 照我的擺法：這個角度還沒生成 → 直接在圖上給一個按鈕
    const hint = modeId === 'plan' && !$('#compare').classList.contains('loading')
      ? `<div class="cmp-hint"><span>這個角度還沒有改造圖</span><button class="btn" data-gen-here>生成這個角度</button></div>` : '';
    c.innerHTML = `<img class="cmp-img" src="${before.src}" alt="${before.label}"><span class="cmp-tag left">${before.label}</span>${hint}`;
    return;
  }
  c.innerHTML = `
    <img class="cmp-img" src="${afterSrc}" alt="改造後">
    <img class="cmp-img cmp-before" src="${before.src}" alt="${before.label}">
    <div class="cmp-handle"></div>
    <span class="cmp-tag left">${before.label}</span><span class="cmp-tag right">改造後</span>
    ${afterIsMock ? '<span class="mock-badge">模擬模式：只換了色調，不是 AI 生成</span>'
      : modeId === 'plan' && !photoEdit() ? '<span class="mock-badge mood">氛圍參考：AI 會自由發揮，實際擺放以 3D 為準</span>' : ''}
    <input class="cmp-range" type="range" min="0" max="100" value="50" aria-label="拖曳比較改造前後">`;
  const r = $('.cmp-range', c), set = () => c.style.setProperty('--pos', r.value + '%');
  r.oninput = set; set();
}

/* ---------- 呼叫後端 ---------- */
async function callServer(url, payload) {
  const body = JSON.stringify(payload);
  let res;
  try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...siteHeaders() }, body }); }
  catch { throw new Error('連不上後端伺服器，請確認 npm start 還在執行。'); }
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  if (!res.ok) throw new Error(data.error || `伺服器錯誤（HTTP ${res.status}）`);
  return { ...data, up: byteLen(body), down: byteLen(text) };
}
async function aiImage(prompt, images, mockBase) {
  if (provider() === 'mock') return mockImage(mockBase);
  // 照我的擺法：要求模型盡量貼近參考圖的構圖（模型不支援時，伺服器會自動拿掉再試）
  return callServer('/api/redesign', { images, prompt, model: $('#imgModel').value, quality: $('#imgQuality').value, fidelity: modeId === 'plan' ? 'high' : undefined });
}

/* ---------- 模擬模式：不花錢，只用來展示流程 ---------- */
async function mockImage(base) {
  await sleep(700 + Math.random() * 900);
  const img = await createImageBitmap(base.blob), c = document.createElement('canvas');
  c.width = base.w; c.height = base.h;
  const g = c.getContext('2d');
  const filters = ['sepia(.3) brightness(1.08) saturate(.75)', 'brightness(1.18) saturate(.55) contrast(1.05) hue-rotate(-12deg)', 'sepia(.35) brightness(1.15) contrast(.88) saturate(1.1)', 'grayscale(.45) contrast(1.3) brightness(.82) sepia(.25)', 'grayscale(.9) contrast(1.15) brightness(1.08)', 'sepia(.55) saturate(1.6) contrast(1.1) hue-rotate(-12deg)'];
  g.filter = filters[styleIdx]; g.drawImage(img, 0, 0);
  const src = c.toDataURL('image/jpeg', .85);
  return { image: src, up: base.blob.size, down: src.length * .75, openaiMs: null };
}

// 從換風格頁帶到規劃擺放、要加的家具
let PENDING_NEEDS = null;
function runPendingNeeds(text) {
  runNeeds(text);
  $('.arrange').open = true;
  $('#needResult').scrollIntoView({ block: 'center', behavior: 'smooth' });
}

/* ---------- 給 AI 的指令 ---------- */
function buildImagePrompt(hasPhotoRef, hasAngleRef) {
  const st = STYLES[styleIdx], room = modeId === 'style' ? 'small rented room in Taiwan' : ROOM_TYPES.find(t => t.id === roomTypeId).en, extra = $('#extra').value.trim();
  const keepShell = 'Walls, ceiling height, windows and doors must stay in exactly the same positions; do not add or remove windows or doors.';
  // 兩頁都不在圖上動家具：效果圖照 3D 擺法、照片換風格家具不動不加（要加到規劃擺放）
  const userReq = !extra ? '' : `The user's own request (written in Traditional Chinese), to be reflected through decor, colours, lighting and small accessories only, without moving, adding or removing furniture: ${extra}`;
  const realism = 'Furniture sizes must be realistic for the room. Do not draw any text, labels or numbers.';
  const p = {
    style: [`Redesign the interior of this exact ${room} in ${st.en}.`, 'Keep the same camera angle and perspective.', keepShell,
      'Keep every piece of furniture in its current position, with the same size, shape and construction; do not move, add, remove or replace furniture with a different model.',
      realism, 'The result must look like a real photograph taken in the same room.'],
    empty: [`This photo shows an empty or nearly empty room. Furnish and decorate it as a ${room} in ${st.en}.`, 'Keep the same camera angle and perspective.', keepShell,
      'Add a complete, realistic furniture set that fits the room size and leaves a clear walking path from the door.',
      realism, 'The result must look like a real photograph taken in the same room.'],
    plan: [`The first image is a simple 3D block model of a ${room}, shown as a cut-away dollhouse view with the near walls removed.`,
      'This is a precise layout, not a loose suggestion: each single-coloured object is a simplified 3D model of one real piece of furniture at its exact position, size, orientation and height; flat coloured rectangles on the floor are rugs. The list at the end says which colour is which piece.',
      `Turn this model into a photorealistic interior rendering in ${st.en}, from exactly the same camera angle and with the same cut-away dollhouse framing, so the rendering lines up with the model when they are overlaid.`,
      'Replace each coloured object with the real furniture it stands for, occupying the same footprint. Wall-mounted items stay mounted on the wall at their height. Empty floor in the model must stay empty floor. Only small decor such as plants, cushions, books and small lamps may be added.',
      'Windows are the light blue panels and doors are the brown panels or gaps in the low near walls; keep them exactly where they are.',
      'The room is ONLY the floor inside the four walls. The low walls at the front are the cut-away near walls of this same room, not a partition: nothing exists outside them. Everything outside the walls stays the same plain light background as in the model; never extend the floor beyond the walls and never add another room, corridor, extra floor area or furniture outside the walls.',
      hasPhotoRef ? `The second image is a photo of the real room: match its wall colour, flooring, window view and natural light.${PHOTO_REF ? ` Measured from that photo: the walls are about ${PHOTO_REF.wall}, the floor is about ${PHOTO_REF.floor}, and the light is ${PHOTO_REF.brightEn} and ${PHOTO_REF.warmEn}. Use these wall and floor colours instead of the style's default ones; the furniture follows the chosen style.` : ''}` : '',
      hasAngleRef ? 'The last image is an earlier rendering of this same room seen from a different corner. Keep exactly the same furniture designs, materials, colours, rug, plants and decor as in that rendering, so both views clearly show the same room; only the camera position changes, following the block model.' : '',
      realism, describeLayoutForAI(has3D() ? Room3D.viewInfo() : null)],
  }[modeId];
  // 風格要一眼看得出來，不要每種都畫成一樣的米色木頭風
  const distinct = modeId === 'plan'
    ? 'The chosen style must be unmistakable at a glance and clearly different from other styles: apply its palette boldly to bedding, curtains, rug, cushions, wall decor and lighting, and do not default to a generic beige and light-wood look unless the style asks for it.'
    : `The chosen style must be unmistakable at a glance and clearly different from other styles: apply its palette boldly to bedding, curtains, rug, cushions and wall decor (not the lighting, which follows the photo), and do not default to a generic beige and light-wood look unless the style asks for it.`;
  return [...p, distinct, decorPrompt(), typeof kitPrompt === 'function' ? kitPrompt() : '', userReq].filter(Boolean).join(' ');
}

/* ---------- 照片排的 3D：直接改原本的照片，只把新加的家具畫進去 ---------- */
const EN_KIND = { bed: 'bed', wardrobe: 'wardrobe', bookshelf: 'open bookshelf', cabinet: 'storage cabinet', drawer: 'chest of drawers', nightstand: 'nightstand',
  desk: 'desk', chair: 'chair', armchair: 'armchair', sofa: 'sofa', coffee: 'coffee table', sidetable: 'side table', tvstand: 'TV stand', table: 'table',
  rug: 'rug', mirror: 'floor mirror', lamp: 'floor lamp', plant: 'potted plant', wallshelf: 'wall shelf', vanity: 'dressing table', tv: 'TV' };
// 新家具在照片裡的位置：平面圖上面＝正對鏡頭的牆、左右照舊、下面＝鏡頭這邊
function photoSpot(f) {
  const r = rectOf(f), { W, L } = S.room, cx = (r.x + r.w / 2) / W, cy = (r.y + r.h / 2) / L;
  const lr = cx < 0.34 ? 'on the left side' : cx > 0.66 ? 'on the right side' : 'in the middle';
  const depth = cy < 0.34 ? 'far from the camera' : cy > 0.66 ? 'near the camera' : 'halfway into the room';
  const wall = backWallOf(f), w = { top: 'against the far wall facing the camera', left: 'against the left wall', right: 'against the right wall', bottom: 'against the wall behind the camera' }[wall] || 'standing free';
  const near = S.furn.filter(o => o.photo && o.id !== f.id).map(o => ({ o, d: Math.hypot(centerOf(rectOf(o)).x - (r.x + r.w / 2), centerOf(rectOf(o)).y - (r.y + r.h / 2)) })).sort((a, b) => a.d - b.d)[0];
  const en = /晾衣|曬衣/.test(f.name) ? 'standing clothes drying rack' : /衣架/.test(f.name) ? 'clothes rack' : EN_KIND[furnKind(f)] || 'piece of furniture';
  return `${/^[aeiou]/.test(en) ? 'an' : 'a'} ${en} about ${f.w} cm wide, ${f.d} cm deep and ${f.h} cm tall, ${w}, ${lr}, ${depth}${near ? `, next to the existing ${/衣架/.test(near.o.name) ? 'clothes rack' : EN_KIND[furnKind(near.o)] || 'furniture'}` : ''}`;
}
async function generatePhotoPlan(btn, m, st) {
  const room = 'small rented room';
  const all = S.furn.filter(f => !f.photo && !f.fixed);
  // 放在拍照的人背後那面牆的，照片裡看不到，不畫
  const hidden = all.filter(f => backWallOf(f) === 'bottom'), adds = all.filter(f => backWallOf(f) !== 'bottom');
  // 3D 轉到照片的角度拍一張，當作「新家具放哪」的位置參考
  let ref = null;
  if (has3D() && adds.length) { const pose = Room3D.getPose(); Room3D.setPose(Room3D.frontPose()); ref = await takePlanShot(); Room3D.setPose(pose); }
  const prompt = [
    `The first image is a real photo of a ${room} in Taiwan. Edit this photo; the result must look like the same real photograph, not a 3D render or a dollhouse view.`,
    'Keep exactly the same camera position, angle, lens and perspective, the same walls, ceiling, floor, windows, doors and the same natural lighting.',
    `Restyle it only through colours, bedding, curtains, cushions, rug and small decor, in this style: ${st.en}`,
    'Every piece of furniture already in the photo stays exactly where it is, with the same size and shape; do not move, remove or replace it with a different model.',
    adds.length ? `Add only these new pieces of furniture, drawn realistically at true scale with correct perspective and shadows: ${adds.map(photoSpot).join('; ')}.` : 'Do not add any furniture.',
    typeof kitPrompt === 'function' ? kitPrompt() : '',
    ref ? 'The second image is a simple 3D block model of the same room seen from roughly the same side. Use it only to see where the new pieces go; do not copy its look, colours or the cut-away view.' : '',
    'Do not draw any text, labels or numbers.',
    decorPrompt(), $('#extra').value.trim() ? `The user's own request (Traditional Chinese), through decor and colours only: ${$('#extra').value.trim()}` : '',
  ].filter(Boolean).join(' ');
  const images = [photo.b64, ...(ref ? [ref.b64] : [])], key = resultKey();
  const t0 = performance.now();
  setBusy(btn, true); $('#compare').classList.add('loading'); renderCompare();
  try {
    const r = await aiImage(prompt, images, photo), ms = performance.now() - t0;
    afterSrc = r.image; afterIsMock = provider() === 'mock';
    RESULTS.set(key, { src: afterSrc, mock: afterIsMock, cap: '' });
    renderCompare(); renderShots();
    $('#afterCap').textContent = `${m.name}・${st.zh}：照你的照片改，${adds.length ? `加了 ${adds.map(f => f.name).join('、')}` : '沒有加家具'}。${hidden.length ? `${hidden.map(f => f.name).join('、')}放在你拍照時背後那面牆，照片裡看不到，所以沒畫（3D 裡看得到）。` : ''}總共等了 ${(ms / 1000).toFixed(1)} 秒${r.openaiMs != null ? `，其中 OpenAI 處理 ${(r.openaiMs / 1000).toFixed(1)} 秒` : ''}。拖曳中間的把手比較前後。`;
    addLog(`效果圖・照你的照片改`, { ...r, res: `${photo.w}×${photo.h}${ref ? '＋位置參考' : ''}` }, ms, true);
    return true;
  } catch (e) {
    $('#aiErr').textContent = e.message;
    addLog(`效果圖・照你的照片改`, { res: `${photo.w}×${photo.h}` }, performance.now() - t0, false, e.message);
    return false;
  } finally { setBusy(btn, false); $('#compare').classList.remove('loading'); renderCompare(); }
}

/* ---------- 產生改造圖 ---------- */
async function generateImage() {
  $('#aiErr').textContent = '';
  const m = mode(), st = STYLES[styleIdx], btn = $('#genImg');
  let images, mockBase, res, key = null, angleRef = null;
  if (modeId === 'plan') {
    if (!S.furn.length) {
      if (!photo) { $('#aiErr').textContent = '房間還是空的：先到「規劃擺放」放幾件家具，或加一張房間照片直接換風格。'; return false; }
      // 有照片、沒排 3D：直接照片換風格（不用 AI 看照片排 3D，省一次用量）
      showView('ai'); await updateModeUI();
      toast('3D 還沒排家具，直接把你的照片換風格');
      return generateImage();
    }
    if (photoEdit()) return generatePhotoPlan(btn, m, st);
    planShot = await takePlanShot();
    key = resultKey();
    // 其他角度已經有真的 AI 結果，就把最近一張一起送過去當參考
    const other = shotsForNow().filter(([k, r]) => k !== key && !r.mock).map(([, r]) => r).at(-1);
    if (other && provider() !== 'mock') { try { angleRef = await toJpegB64(other.src); } catch { angleRef = null; } }
    images = [planShot.b64, ...(photo ? [photo.b64] : []), ...(angleRef ? [angleRef] : [])];
    mockBase = planShot; res = `${planShot.w}×${planShot.h}${photo ? '＋照片' : ''}${angleRef ? '＋參考角度' : ''}`;
  } else {
    if (!photo) { $('#aiErr').textContent = '請先選一張房間照片。'; return false; }
    images = [photo.b64]; mockBase = photo; res = `${photo.w}×${photo.h}`;
  }
  const t0 = performance.now();
  let ok = false;
  setBusy(btn, true); $('#compare').classList.add('loading'); renderCompare();
  $$('#shots button, #genAll').forEach(b => b.disabled = true);
  try {
    const r = await aiImage(buildImagePrompt(modeId === 'plan' && !!photo, !!angleRef), images, mockBase), ms = performance.now() - t0;
    afterSrc = r.image; afterIsMock = provider() === 'mock';
    renderCompare();
    const parts = [`${m.name}・${st.zh}：總共等了 ${(ms / 1000).toFixed(1)} 秒`];
    if (r.openaiMs != null) parts.push(`其中 OpenAI 處理 ${(r.openaiMs / 1000).toFixed(1)} 秒`);
    const changed = DECOR.filter(d => DECOR_SEL[d.id]).map(d => `${d.zh}換成${DECOR_SEL[d.id].zh}`);
    if (changed.length) parts.push(`這次照你的要求改了：${changed.join('、')}`);
    if (modeId !== 'plan' && typeof kitChosen === 'function') {
      const kit = kitChosen().now;
      if (kit.length) parts.push(`這張圖照下面的購物清單改了：${kit.map(k => `${k.zh}（${k.how}）`).join('、')}`);
    }
    parts.push(`上傳 ${kb(r.up)} KB、下載 ${kb(r.down)} KB。拖曳中間的把手比較前後。`);
    $('#afterCap').textContent = parts.join('，') + (modeId === 'plan' ? '這是氛圍參考圖：AI 會自由發揮家具的樣子和位置，只用來看整體配色和感覺。實際怎麼擺請看「規劃擺放」的 3D，要買什麼看下面的實際商品。' : '');
    if (key) { RESULTS.set(key, { src: afterSrc, mock: afterIsMock, cap: $('#afterCap').textContent, pose: has3D() ? Room3D.getPose() : null }); renderShots(); }
    addLog(`改造圖・${m.name}`, { ...r, res }, ms, true);
    ok = true;
  } catch (err) {
    $('#aiErr').textContent = err.message;
    toast('生成失敗：' + err.message.split('\n')[0], 'bad');
    addLog(`改造圖・${m.name}`, { res }, performance.now() - t0, false, err.message);
  }
  $('#compare').classList.remove('loading'); setBusy(btn, false);
  $$('#shots button, #genAll').forEach(b => b.disabled = false);
  if (!ok) renderCompare();
  return ok;
}

/* 四個角落一次生成：把 3D 鏡頭依序轉到四個角落拍照生成；已經有的跳過，失敗就停下來 */
async function generateAllAngles() {
  if (!has3D()) { toast('這個瀏覽器不支援 3D，沒辦法換角度', 'bad'); return; }
  let made = 0;
  for (let i = 0; i < 4; i++) {
    Room3D.setPose(Room3D.cornerPose(i));
    await updateModeUI();
    if (RESULTS.has(resultKey())) continue;
    toast(`正在生成第 ${i + 1} 個角落（共 4 個）`);
    if (!await generateImage()) return;
    made++;
  }
  toast(made ? '四個角落都生成好了，點下面的縮圖切換查看' : '四個角落都已經生成過了');
}


/* ---------- 設定 ---------- */
function onProvider(silent) {
  if (provider() === 'openai' && !serverReady) {
    if (!silent) toast('後端還沒準備好，先用模擬模式', 'bad');
    $('#provider').value = 'mock';
  }
  $('#openaiBox').hidden = provider() === 'mock';
}

function bindAI() {
  $('#siteCode').value = siteCode();
  $('#siteCode').addEventListener('change', async () => {
    try { localStorage.setItem('siteCode', $('#siteCode').value.trim()); } catch {}
    await checkServer();
    if (serverReady) { $('#provider').value = 'openai'; onProvider(true); toast('密碼正確，可以用 AI 了'); }
  });
  $('#modes').onclick = e => { const b = e.target.closest('.mode-card'); if (b) setMode(b.dataset.mode); };
  $('#roomTypes').onclick = e => { const b = e.target.closest('.chip'); if (b) { roomTypeId = b.dataset.id; renderRoomTypes(); if (modeId === 'plan') updateModeUI(); } };
  $('#styles').onclick = e => { const b = e.target.closest('.style-card'); if (b) setStyle(+b.dataset.i); };
  // 點已生成的縮圖：鏡頭轉回那個角度，顯示那張結果
  $('#shots').onclick = e => {
    const b = e.target.closest('[data-i]'); if (!b || b.disabled) return;
    const r = shotsForNow()[+b.dataset.i]?.[1];
    if (r?.pose && has3D()) { Room3D.setPose(r.pose); updateModeUI(); }
  };
  const takeFile = f => { photoFile = f; if (modeId !== 'plan') afterSrc = null; prepPhoto(); };
  $('#photo').onchange = e => e.target.files[0] && takeFile(e.target.files[0]);
  $('#photoUse').addEventListener('change', e => { if (e.target.id === 'photoTo3D') { applyPhotoTo3D(); updateModeUI(); } });
  $('#photoUse').addEventListener('click', e => {
    if (e.target.id !== 'photoRemove') return;
    photoFile = photo = PHOTO_REF = null; $('#photo').value = ''; $('#photoInfo').textContent = '';
    applyPhotoTo3D(); updateModeUI(); toast('已移除照片，3D 回到風格的顏色');
  });
  const dz = $('#dropzone');
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', e => {
    e.preventDefault(); dz.classList.remove('over');
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith('image/')) takeFile(f);
  });
  $('#quality').oninput = e => { $('#qVal').textContent = (+e.target.value).toFixed(2); prepPhoto(); };
  $('#maxSide').onchange = prepPhoto;
  $('#provider').onchange = () => onProvider(false);
  $('#genImg').onclick = generateImage;
  // 額外要求裡有「收納、工作區、休息」這類會改到擺放的需求：提示到規劃擺放真的加
  // 地板、牆面、燈光這類裝飾已經有選項了，拿掉這些字再看還有沒有要動家具的需求
  const checkExtra = () => {
    const rest = DECOR.reduce((t, d) => t.replace(new RegExp(d.re.source, 'g'), ''), $('#extra').value);
    $('#extraHint').hidden = !(typeof needsOf === 'function' && needsOf(rest).length);
    $('#extraHintText').textContent = modeId === 'plan'
      ? '這個需求會改到家具擺放，AI 氛圍圖只會參考。要在 3D 裡真的加進去嗎？'
      : '照片換風格不動、不加家具（從照片看不出放不放得下）。要加家具，到規劃擺放用 3D 加，會幫你找位置、檢查擋門和走道。';
  };
  $('#extra').addEventListener('input', checkExtra);
  $('#extra').addEventListener('input', renderDecor);
  $('#decorBox').addEventListener('click', e => {
    const b = e.target.closest('.decor-opt'); if (!b) return;
    const d = DECOR.find(x => x.id === b.dataset.d), o = d.opts.find(x => x[0] === b.dataset.zh);
    DECOR_SEL[d.id] = DECOR_SEL[d.id]?.zh === o[0] ? undefined : { zh: o[0], hex: d.to3D ? o[1] : null, en: o[2] };
    if (!DECOR_SEL[d.id]) delete DECOR_SEL[d.id];
    renderDecor();
    if (typeof renderShop === 'function') renderShop();   // 改造的花費算進預算
    if (modeId === 'plan' && d.to3D) updateModeUI();    // 重拍 3D
  });
  $('#modes').addEventListener('click', () => setTimeout(checkExtra));
  $('#extraToPlan').onclick = () => {
    // 地板、牆面、燈光這類裝飾字拿掉，只把要加的家具帶過去（不然「燈光」會被當成要加一盞燈）
    const text = DECOR.reduce((t, d) => t.replace(new RegExp(d.re.source, 'g'), ''), $('#extra').value).replace(/^[，,、\s]+|[，,、\s]+$/g, '').trim();
    // 有照片：3D 先照照片的擺設排，再把要加的放進去（photolayout.js）
    photoToPlan(text, $('#extraToPlan'));
  };
  $('#genAll').onclick = generateAllAngles;
  $('#compare').addEventListener('click', e => { if (e.target.closest('[data-gen-here]')) generateImage(); });
}
