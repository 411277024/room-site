/* =========================================================
   換風格：四種改造方式、照片壓縮、呼叫後端（再由後端呼叫 OpenAI）、前後對照、推薦家具
   瀏覽器  ──>  我們的伺服器 server.js  ──>  OpenAI
   API Key 只放在伺服器，瀏覽器永遠拿不到。
   ========================================================= */
const MODES = [
  { id: 'style',  name: '只換風格',   desc: '家具位置不動，換材質、顏色和燈光', need: '需要房間照片' },
  { id: 'layout', name: '重新規劃',   desc: '家具可以換位置，讓空間更大、更好用', need: '需要房間照片' },
  { id: 'empty',  name: '空房間佈置', desc: '還沒搬進去？拍下空房間，AI 幫你擺滿家具', need: '需要空房間照片' },
  { id: 'plan',   name: '擺法氛圍圖', desc: '用 3D 排好的房間，讓 AI 畫一張氛圍參考圖（AI 會自由發揮）', need: '需要先排好家具' },
];
const ROOM_TYPES = [
  { id: 'bedroom', zh: '臥室', en: 'bedroom' }, { id: 'studio', zh: '套房', en: 'studio apartment room (bedroom with a work corner)' },
  { id: 'living', zh: '客廳', en: 'living room' }, { id: 'study', zh: '書房', en: 'home office / study' },
  { id: 'kids', zh: '兒童房', en: "child's bedroom" }, { id: 'dining', zh: '餐廳', en: 'dining room' },
];
const STYLES = [
  { zh: '日式無印', colors: ['#E9E1D3', '#C8B08A', '#FFFFFF'], en: 'Japanese Muji minimalist style: light natural wood furniture, white and beige palette, linen fabrics, low furniture, uncluttered surfaces, soft daylight' },
  { zh: '北歐風',   colors: ['#F2F2EF', '#D9C3A0', '#7C9A7E'], en: 'Scandinavian style: light oak furniture, white walls, soft wool and knit textiles, green plants, warm pendant lamps' },
  { zh: '韓系奶油', colors: ['#F3E7D3', '#E8D3B5', '#FFF8EC'], en: 'Korean cream style: soft cream and beige tones, rounded edges, boucle fabric, arched mirror, warm ambient lighting' },
  { zh: '工業風',   colors: ['#3B3B3B', '#8A5A3C', '#A6A6A6'], en: 'industrial loft style: black metal frames, reclaimed wood, concrete or brick textures, leather, exposed Edison bulbs' },
  { zh: '現代簡約', colors: ['#E6E7E8', '#9EA3A8', '#2F3337'], en: 'modern minimalist style: clean straight lines, neutral grey and white palette, hidden storage, matte finishes' },
  { zh: '復古中古', colors: ['#7A4B2A', '#D9A441', '#2F6F6A'], en: 'mid-century modern style: walnut wood, tapered legs, mustard yellow and teal accents, globe lamps' },
];
let modeId = 'style', roomTypeId = 'bedroom', styleIdx = 0;
let photoFile = null, photo = null;   // photo = { blob, b64, w, h }
let planShot = null;                  // 「照我的擺法」用的 3D 參考圖
let afterSrc = null, afterIsMock = false;
let SUGG = [];
let serverReady = false;
// 「照我的擺法」每個視角各自的結果：key = 風格｜視角｜擺法內容
const RESULTS = new Map();
// 有 3D（scene3d.js）就用 3D 的鏡頭拍照；不支援 WebGL 時退回舊的方塊圖
const has3D = () => !!window.Room3D?.ok;
const takePlanShot = () => has3D() ? Room3D.snapshot() : render3DForAI();

const provider = () => $('#provider').value;
const mode = () => MODES.find(m => m.id === modeId);

/* ---------- 後端連線檢查 ---------- */
async function checkServer() {
  const box = $('#serverState');
  const set = (cls, html) => { box.className = 'server-state ' + cls; box.innerHTML = `<span>${html}</span>`; };
  if (location.protocol === 'file:') {
    serverReady = false;
    set('warn', '現在是直接打開檔案，沒有經過後端，所以只能用模擬模式。請在專案資料夾執行 <code>npm start</code>，再打開 <code>http://localhost:3000</code>。');
  } else {
    try {
      const j = await (await fetch('/api/health', { cache: 'no-store' })).json();
      serverReady = j.hasKey;
      if (j.hasKey) set('ok', '已連上後端，可以使用 OpenAI。');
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
  $('#planSource').hidden = !isPlan;
  $('#photoStepTitle').textContent = isPlan ? '確認你的擺法' : modeId === 'empty' ? '上傳空房間照片' : '上傳房間照片';
  $('#dropTitle').textContent = isPlan ? '（可選）加一張房間照片' : modeId === 'empty' ? '選擇空房間照片' : '選擇房間照片';
  $('#dropHint').textContent = isPlan ? '讓 AI 參考你房間真實的牆面、地板和光線' : '或把照片拖到這裡';
  $('#angleBar').hidden = !isPlan;
  if (isPlan) {
    const A = analyze(), n = countIssues(A);
    $('#planSourceText').innerHTML = !S.furn.length
      ? '<b>房間還是空的。</b>先到「規劃擺放」放幾件家具，再回來生成。'
      : `<b>${S.furn.length} 件家具</b>，${n ? `<span class="bad">還有 ${n} 個問題沒解決</span>，生成前建議先修好。` : '檢查都通過了。'}<br><span class="dim">用「規劃擺放」3D 裡目前的角度拍照。</span>`;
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
const resultKey = (pk = curPoseKey()) => `${styleIdx}|${pk}|${layoutSig()}`;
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
    $('#photoInfo').textContent = `原始 ${bmp.width}×${bmp.height}（${kb(photoFile.size)} KB），壓縮後 ${w}×${h}（${kb(blob.size)} KB），少傳了 ${Math.max(0, 100 - blob.size / photoFile.size * 100).toFixed(0)}%。`;
    renderCompare();
  } catch {
    $('#photoInfo').textContent = '這張照片讀不進來，請換一張 JPG 或 PNG。';
  }
}
const blobToB64 = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(b); });

/* ---------- 前後對照（拖曳中間的把手） ---------- */
function beforeImage() {
  if (modeId === 'plan') return planShot ? { src: planShot.dataUrl, w: planShot.w, h: planShot.h, label: '你的擺法' } : null;
  return photo ? { src: `data:image/jpeg;base64,${photo.b64}`, w: photo.w, h: photo.h, label: '改造前' } : null;
}
function renderCompare() {
  const c = $('#compare'), before = beforeImage();
  $('#downloadAfter').hidden = !afterSrc;
  if (afterSrc) $('#downloadAfter').href = afterSrc;
  if (!before) {
    c.style.aspectRatio = '4 / 3';
    c.innerHTML = `<div class="compare-empty">${modeId === 'plan' ? '先到「規劃擺放」排好家具，<br>這裡會顯示你的擺法。' : '上傳一張房間照片，<br>改造前後會在這裡對照。'}</div>`;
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
      : modeId === 'plan' ? '<span class="mock-badge mood">氛圍參考：AI 會自由發揮，實際擺放以 3D 為準</span>' : ''}
    <input class="cmp-range" type="range" min="0" max="100" value="50" aria-label="拖曳比較改造前後">`;
  const r = $('.cmp-range', c), set = () => c.style.setProperty('--pos', r.value + '%');
  r.oninput = set; set();
}

/* ---------- 呼叫後端 ---------- */
async function callServer(url, payload) {
  const body = JSON.stringify(payload);
  let res;
  try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }); }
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
async function aiText(prompt) {
  if (provider() === 'mock') return mockText(prompt);
  return callServer('/api/suggest', { prompt, model: $('#txtModel').value.trim() });
}

/* ---------- 模擬模式：不花錢，只用來展示流程 ---------- */
async function mockImage(base) {
  await sleep(700 + Math.random() * 900);
  const img = await createImageBitmap(base.blob), c = document.createElement('canvas');
  c.width = base.w; c.height = base.h;
  const g = c.getContext('2d');
  const filters = ['sepia(.25) brightness(1.1) saturate(.8)', 'brightness(1.12) saturate(.7) contrast(.95)', 'sepia(.4) brightness(1.08)', 'grayscale(.5) contrast(1.2) brightness(.9)', 'grayscale(.8) brightness(1.1)', 'sepia(.6) saturate(1.3) hue-rotate(-10deg)'];
  g.filter = filters[styleIdx]; g.drawImage(img, 0, 0);
  const src = c.toDataURL('image/jpeg', .85);
  return { image: src, up: base.blob.size, down: src.length * .75, openaiMs: null };
}
async function mockText(prompt) {
  await sleep(500 + Math.random() * 600);
  const sets = {
    '日式無印': [['矮木床', 97, 200, 35, 0, '床低一點，房間看起來比較高、比較開闊'], ['木製收納櫃', 86, 40, 120, 0, '原木色配白牆，收雜物又不顯亂'], ['牆面層板', 80, 20, 3, 150, '把小東西收上牆，桌面更清爽'], ['亞麻地毯', 140, 200, 1, 0, '米色地毯把整體色調統一起來']],
    '工業風':   [['鐵件書桌', 120, 60, 75, 0, '黑色鐵腳加木桌面是工業風的基本款'], ['鐵網層架', 90, 35, 180, 0, '開放式層架可以展示收藏'], ['鐵件吊櫃', 80, 30, 60, 160, '裝在書桌上方，不佔地板空間']],
  };
  const items = (sets[STYLES[styleIdx].zh] || [['橡木書桌', 120, 60, 75, 0, '淺色木頭讓房間看起來明亮'], ['布面單椅', 70, 75, 85, 0, '在角落做一個可以看書的位置'], ['白色吊櫃', 80, 35, 70, 160, '白色比較沒有壓迫感，又能收納'], ['圓形地毯', 120, 120, 1, 0, '圓形可以柔化方正的房間']])
    .map(([name, w, d, h, z, reason]) => ({ name, w, d, h, z, reason }));
  const text = JSON.stringify({ items });
  return { text, up: byteLen(prompt), down: byteLen(text), openaiMs: null };
}

/* ---------- 給 AI 的指令 ---------- */
function buildImagePrompt(hasPhotoRef, hasAngleRef) {
  const st = STYLES[styleIdx], room = ROOM_TYPES.find(t => t.id === roomTypeId).en, extra = $('#extra').value.trim();
  const keepShell = 'Walls, ceiling height, windows and doors must stay in exactly the same positions; do not add or remove windows or doors.';
  const userReq = extra ? `The user's own request has high priority (written in Traditional Chinese): ${extra}` : '';
  const realism = 'Furniture sizes must be realistic for the room. Do not draw any text, labels or numbers.';
  const p = {
    style: [`Redesign the interior of this exact ${room} in ${st.en}.`, 'Keep the same camera angle and perspective.', keepShell,
      'Keep every piece of furniture in its current position and similar size; only change materials, colours, textiles, lighting and decorations.',
      realism, 'The result must look like a real photograph taken in the same room.'],
    layout: [`Redesign this exact ${room} in ${st.en}.`, 'Keep the same camera angle and perspective.', keepShell,
      'Completely re-plan the furniture layout: you may move, remove, replace or add furniture, use built-in storage, wall-mounted shelves and multi-functional furniture so the room feels more spacious and has a clear walking path.',
      realism, 'The result must look like a real photograph taken in the same room.'],
    empty: [`This photo shows an empty or nearly empty room. Furnish and decorate it as a ${room} in ${st.en}.`, 'Keep the same camera angle and perspective.', keepShell,
      'Add a complete, realistic furniture set that fits the room size and leaves a clear walking path from the door.',
      realism, 'The result must look like a real photograph taken in the same room.'],
    plan: [`The first image is a simple 3D block model of a ${room}, shown as a cut-away dollhouse view with the near walls removed.`,
      'This is a precise layout, not a loose suggestion: each single-coloured object is a simplified 3D model of one real piece of furniture at its exact position, size, orientation and height; flat coloured rectangles on the floor are rugs. The list at the end says which colour is which piece.',
      `Turn this model into a photorealistic interior rendering in ${st.en}, from exactly the same camera angle and with the same cut-away dollhouse framing, so the rendering lines up with the model when they are overlaid.`,
      'Replace each coloured object with the real furniture it stands for, occupying the same footprint. Wall-mounted items stay mounted on the wall at their height. Empty floor in the model must stay empty floor. Only small decor such as plants, cushions, books and small lamps may be added.',
      'Windows are the light blue panels and doors are the brown panels or gaps in the low near walls; keep them exactly where they are.',
      hasPhotoRef ? 'The second image is a photo of the real room: match its wall colour, flooring, window view and natural light where it suits the chosen style.' : '',
      hasAngleRef ? 'The last image is an earlier rendering of this same room seen from a different corner. Keep exactly the same furniture designs, materials, colours, rug, plants and decor as in that rendering, so both views clearly show the same room; only the camera position changes, following the block model.' : '',
      realism, describeLayoutForAI(has3D() ? Room3D.viewInfo() : null)],
  }[modeId];
  return [...p, userReq].filter(Boolean).join(' ');
}

/* ---------- 產生改造圖 ---------- */
async function generateImage() {
  $('#aiErr').textContent = '';
  const m = mode(), st = STYLES[styleIdx], btn = $('#genImg');
  let images, mockBase, res, key = null, angleRef = null;
  if (modeId === 'plan') {
    if (!S.furn.length) { $('#aiErr').textContent = '平面圖還是空的，先到「規劃擺放」放幾件家具。'; return false; }
    planShot = await takePlanShot();
    key = resultKey();
    // 其他角度已經有真的 AI 結果，就把最近一張一起送過去當參考
    const other = shotsForNow().filter(([k, r]) => k !== key && !r.mock).map(([, r]) => r).at(-1);
    if (other && provider() !== 'mock') { try { angleRef = await toJpegB64(other.src); } catch { angleRef = null; } }
    images = [planShot.b64, ...(photo ? [photo.b64] : []), ...(angleRef ? [angleRef] : [])];
    mockBase = planShot; res = `${planShot.w}×${planShot.h}${photo ? '＋照片' : ''}${angleRef ? '＋參考角度' : ''}`;
  } else {
    if (!photo) { $('#aiErr').textContent = modeId === 'empty' ? '請先選一張空房間的照片。' : '請先選一張房間照片。'; return false; }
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
    parts.push(`上傳 ${kb(r.up)} KB、下載 ${kb(r.down)} KB。拖曳中間的把手比較前後。`);
    $('#afterCap').textContent = parts.join('，') + (modeId === 'plan' ? '這是氛圍參考圖：AI 會自由發揮家具的樣子和位置，只用來看整體配色和感覺。實際怎麼擺、要買多大，請看「規劃擺放」的 3D 和購物清單。' : '');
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

/* ---------- 推薦家具 ---------- */
async function suggestFurniture() {
  $('#aiErr').textContent = '';
  const st = STYLES[styleIdx], rt = ROOM_TYPES.find(t => t.id === roomTypeId), extra = $('#extra').value.trim(), { W, L, H } = S.room;
  const desc = arr => arr.map(o => `${WALLS[o.wall]}距端點 ${o.pos}cm、寬 ${o.width}cm`).join('；') || '無';
  const prompt = `你是室內設計師。這是一間${rt.zh}，寬 ${W}cm × 長 ${L}cm（約 ${(W * L / 10000).toFixed(1)} 平方公尺），天花板高 ${H}cm。
門：${desc(S.doors)}。窗戶：${desc(S.windows)}。
目前已有家具：${S.furn.map(f => `${f.name} ${f.w}×${f.d}×${f.h}cm${f.z ? `（離地 ${f.z}cm）` : ''}`).join('、') || '無'}。
請用「${st.zh}」風格，另外推薦 3 到 6 件適合這個房間大小、市面上買得到的家具（可參考 IKEA、無印良品的常見尺寸）。空間小的話，可以推薦吊櫃、牆面層板這類裝在牆上的家具。${extra ? '使用者的額外要求：' + extra : ''}
所有落地家具（含已有的）總佔地不要超過房間面積的 45%，要留走道。
只回傳 JSON：{"items":[{"name":"家具中文名稱","w":正面寬度cm整數,"d":深度cm整數,"h":高度cm整數,"z":底部離地高度cm整數（放在地上填0）,"reason":"一句中文說明為什麼適合"}]}`;
  const btn = $('#genFurn'), t0 = performance.now();
  setBusy(btn, true);
  try {
    const r = await aiText(prompt), ms = performance.now() - t0;
    const clean = r.text.replace(/```json|```/g, '').trim();
    const data = JSON.parse(clean.slice(clean.indexOf('{'), clean.lastIndexOf('}') + 1));
    SUGG = (data.items || []).filter(x => x.name && x.w > 0 && x.d > 0)
      .map(x => ({ name: x.name, reason: x.reason || '', w: Math.round(x.w), d: Math.round(x.d), h: Math.round(x.h || 50), z: Math.max(0, Math.round(x.z || 0)), status: null }));
    renderSugg();
    addLog('推薦家具', r, ms, true);
  } catch (err) {
    const msg = err instanceof SyntaxError ? 'AI 回傳的格式讀不懂，再按一次試試。' : err.message;
    $('#aiErr').textContent = msg;
    addLog('推薦家具', null, performance.now() - t0, false, msg);
  }
  setBusy(btn, false);
}

function renderSugg() {
  if (!SUGG.length) { $('#suggList').innerHTML = '<li class="empty">AI 這次沒有推薦，換個風格或再按一次。</li>'; $('#addAll').hidden = true; return; }
  $('#suggList').innerHTML = SUGG.map((s, i) => `
    <li class="sitem ${s.status === 'ok' ? 'placed' : ''}">
      <b>${esc(s.name)}</b>
      <span class="dim">寬 ${s.w} × 深 ${s.d} × 高 ${s.h} cm${s.z ? `，裝在牆上（離地 ${s.z} cm）` : ''}</span>
      <p>${esc(s.reason)}</p>
      ${s.status === 'ok' ? '<span class="status ok">已放進房間</span>'
        : s.status === 'no' ? '<span class="status no">放不下：會擋到門窗或走道，或房間不夠大</span>'
        : `<button class="btn secondary" data-i="${i}">放進房間</button>`}
    </li>`).join('');
  $('#addAll').hidden = !SUGG.some(s => !s.status);
  $('#viewPlaced').hidden = !SUGG.some(s => s.status === 'ok');
}
function placeSugg(i) { const s = SUGG[i]; s.status = addFurniture(s.name, s.w, s.d, s.h, s.z) ? 'ok' : 'no'; }

/* ---------- 設定 ---------- */
function onProvider(silent) {
  if (provider() === 'openai' && !serverReady) {
    if (!silent) toast('後端還沒準備好，先用模擬模式', 'bad');
    $('#provider').value = 'mock';
  }
  $('#openaiBox').hidden = provider() === 'mock';
}

function bindAI() {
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
  $('#genAll').onclick = generateAllAngles;
  $('#compare').addEventListener('click', e => { if (e.target.closest('[data-gen-here]')) generateImage(); });
  $('#genFurn').onclick = suggestFurniture;
  $('#suggList').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { placeSugg(+b.dataset.i); renderSugg(); } };
  $('#addAll').onclick = () => {
    SUGG.forEach((s, i) => !s.status && placeSugg(i));
    renderSugg();
    const n = SUGG.filter(s => s.status === 'ok').length;
    toast(`放進了 ${n} 件，${SUGG.length - n} 件放不下`);
  };
}
