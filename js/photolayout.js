/* ---------- 照片 → 3D：照上傳照片的擺設排 3D 房間 ----------
   換風格頁想多加東西、跳到規劃擺放時，先請看圖模型讀照片：家具靠哪面牆、在牆的哪一段、門窗在哪，
   照這個排出 3D 房間，再把要加的東西放進去。位置是推測的，使用者可以直接拖。 */
// 拍照的角度 → 平面圖的牆：正對鏡頭的牆＝上面，鏡頭背後＝下面
const PL_WALL = { back: 'top', front: 'bottom', left: 'left', right: 'right' };
const PL_KINDS = ['bed', 'wardrobe', 'rack', 'fridge', 'sofa', 'bookshelf', 'desk', 'table', 'tvstand', 'cabinet', 'coffee', 'nightstand', 'drawer', 'chair', 'armchair', 'rug'];
// 吊衣架、小冰箱：型錄裡沒有，用常見尺寸
const PL_SIZE = { rack: [90, 45, 160], fridge: [48, 50, 85] }, PL_NAME = { rack: '吊衣架', fridge: '小冰箱' };
const plClamp = (v, lo, hi, def) => (Number.isFinite(+v) && +v > 0 ? Math.min(hi, Math.max(lo, +v)) : def);
const plR5 = v => Math.round(v / 5) * 5;

// 牆上的位置（0–1，照拍照角度）→ 平面圖上那面牆的中心座標（cm）
function plAlong(wall, pos) {
  const { W, L } = S.room, p = Number.isFinite(+pos) && pos !== null && pos !== '' ? Math.min(1, Math.max(0, +pos)) : 0.5;
  if (wall === 'left' || wall === 'right') return (1 - p) * L;    // 側牆：0＝靠鏡頭（下面），1＝靠正對的牆（上面）
  return p * W;                                                  // 正對的牆、鏡頭背後的牆：左 → 右
}
const plWallLen = wall => (wall === 'left' || wall === 'right' ? S.room.L : S.room.W);
function plOpening(o, defW, minW, maxW) {
  const wall = PL_WALL[o.wall] || 'bottom', len = plWallLen(wall);
  const width = plR5(plClamp(o.widthCm, minW, Math.min(maxW, len - 10), defW));
  return { wall, pos: plR5(Math.min(len - width, Math.max(0, plAlong(wall, o.pos) - width / 2))), width };
}

// 挑跟照片差不多大的真實商品：AI 量的長邊、短邊當目標，尺寸比風格重要；沒有合適的就用一般挑法
function plPick(kind, lo, hi) {
  const ck = { drawer: 'nightstand' }[kind] || kind, { W, L, H } = S.room;
  let pool = (typeof CATALOG !== 'undefined' ? CATALOG.items : []).filter(p => p.kind === ck && p.h <= H - 5 && Math.max(p.w, p.d) <= Math.max(W, L));
  if (kind === 'bed') pool = pool.filter(p => (lo >= 130 ? p.w >= 140 : p.w <= 120));
  if (kind === 'drawer') pool = pool.filter(p => /抽屜/.test(p.desc));
  if (kind === 'chair' || kind === 'rug' || !pool.length || !(hi > 0)) return pickProduct(kind, { double: kind === 'bed' && lo >= 130 });
  const [tw, td] = kind === 'bed' ? [lo, 200] : [hi, lo];
  const rel = (a, b) => Math.abs(a - b) / Math.max(30, b);
  return pool.slice().sort((a, b) => (rel(a.w, tw) + 0.5 * rel(a.d, td) - 0.1 * styleFit(a)) - (rel(b.w, tw) + 0.5 * rel(b.d, td) - 0.1 * styleFit(b)))[0];
}
// 照 AI 讀到的擺設建房間；回傳放進去的、放不下的
function applyPhotoLayout(lay) {
  const type = lay.hasOwnBathroom ? 'studio' : 'yafang';
  const [dw, dl] = ROOM_INFO[type].size;
  S.roomType = type;
  S.room.W = plR5(plClamp(lay.roomWidthCm, 200, 600, dw));
  S.room.L = plR5(plClamp(lay.roomLengthCm, 200, 600, dl));
  $('#roomW').value = S.room.W; $('#roomL').value = S.room.L; $('#roomH').value = S.room.H;

  // 門：照片沒拍到門，就當成在鏡頭背後（通常站在門口拍）
  const doors = (Array.isArray(lay.doors) ? lay.doors : []).slice(0, 3).map(o => ({ ...plOpening(o, 80, 60, 100), dh: 200 }));
  if (!doors.length) doors.push({ wall: 'bottom', pos: 20, width: 80, dh: 200 });
  // 套房：多一扇往浴室開的門，放在還沒有門的牆
  if (type === 'studio') {
    const wall = ['right', 'left', 'bottom'].find(w => !doors.some(d => d.wall === w)) || 'right';
    doors.push({ wall, pos: 30, width: 70, dh: 200, bath: true, out: true });
  }
  S.doors = doors;
  // 落地窗（通往陽台）：從地板開到快到天花板、可以進出
  S.windows = (Array.isArray(lay.windows) ? lay.windows : []).slice(0, 4)
    .map(o => (o.balcony ? { ...plOpening(o, 150, 60, 300), sill: 0, wh: Math.min(220, S.room.H - 20), door: true } : { ...plOpening(o, 120, 60, 240), sill: 90, wh: 120, door: false }));

  // 家具：照 AI 畫的平面範圍放（中心、方向、靠哪面牆），尺寸用真實商品；撞到就找最近的空位
  const { W, L } = S.room, fr = v => (v !== null && v !== '' && Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : 0.5);   // 0 是貼牆，不能當成沒填
  const list = (Array.isArray(lay.furniture) ? lay.furniture : []).filter(o => PL_KINDS.includes(o.type)).slice(0, 14).map(o => {
    const x1 = fr(o.x1), x2 = fr(o.x2), y1 = fr(o.y1), y2 = fr(o.y2);
    // 平面圖：x 一樣左到右；y 反過來（照片的遠處＝平面圖上方）
    // 碰到哪些牆、往哪個方向長、床頭靠哪面牆（AI 額外給的，比單看範圍準）
    const T = new Set((Array.isArray(o.touches) ? o.touches : []).map(w => PL_WALL[w]).filter(Boolean));
    const head = PL_WALL[o.headWall];
    if (o.type === 'bed' && head) T.add(head);
    const long = o.type === 'bed' && head ? (head === 'top' || head === 'bottom' ? 'y' : 'x') : (o.long === 'x' || o.long === 'y' ? o.long : null);
    return { kind: o.type, ax: Math.min(x1, x2) * W, aw: Math.abs(x2 - x1) * W, ay: (1 - Math.max(y1, y2)) * L, ah: Math.abs(y2 - y1) * L, T, long };
  }).sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || b.aw * b.ah - a.aw * a.ah);
  S.furn = []; S.selected = null;
  const placed = [], missing = [];
  let id = Math.max(nextId, 1);
  const rand = () => 0;
  for (const o of list) {
    const kind = o.kind;
    const lo = Math.min(o.aw, o.ah), hi = Math.max(o.aw, o.ah);
    const p = PL_SIZE[kind] ? null : plPick(kind, lo, hi);
    const [w, d, h] = p ? [p.w, p.d, p.h] : PL_SIZE[kind] || FALLBACK[kind];
    const name = kind === 'bed' ? (w >= 140 ? '雙人床' : '單人床') : PL_NAME[kind] || ZH_NAME[kind];
    // 照片裡本來就有的家具：不用買（購物清單不會出現）
    const f = { id: id++, name, w, d, h, z: 0, x: 0, y: 0, rot: 0, owned: true, photo: true, ...(p ? { pid: p.url } : {}) };
    // 方向：家具長的那一邊對齊 AI 畫的長邊
    const long = Math.max(w, d), wide = o.long ? o.long === 'x' : o.aw >= o.ah;
    f.rot = (w === long) === wide ? 0 : 1;
    const walls = [...o.T];
    if (!o.long && walls.length === 1 && kind !== 'bed' && kind !== 'chair') {     // 只靠一面牆、沒說方向：背面靠那面牆
      f.rot = walls[0] === 'left' || walls[0] === 'right' ? 1 : 0;
    } else if (!o.long && Math.abs(o.aw - o.ah) < 15 && kind !== 'bed' && kind !== 'chair') {        // 差不多方的：讓背面靠最近的牆
      const nearX = Math.min(o.ax, W - o.ax - o.aw), nearY = Math.min(o.ay, L - o.ay - o.ah);
      f.rot = nearX < nearY ? 1 : 0;
    }
    const ew = f.rot ? d : w, eh = f.rot ? w : d, cx = o.ax + o.aw / 2, cy = o.ay + o.ah / 2;
    // 靠牆：AI 畫到牆邊（或很靠近）就貼牆
    let x = cx - ew / 2, y = cy - eh / 2;
    if (walls.length) {                     // AI 說碰到哪面牆，就貼那面牆
      if (o.T.has('left')) x = 0; else if (o.T.has('right')) x = W - ew;
      if (o.T.has('top')) y = 0; else if (o.T.has('bottom')) y = L - eh;
    } else if (kind !== 'chair') {          // 沒說：畫到牆邊（或很靠近）就貼牆；椅子照位置不貼牆
      if (o.ax < W * 0.1) x = 0; else if (o.ax + o.aw > W * 0.9) x = W - ew;
      if (o.ay < L * 0.1) y = 0; else if (o.ay + o.ah > L * 0.9) y = L - eh;
    }
    x = Math.round(Math.min(W - ew, Math.max(0, x))); y = Math.round(Math.min(L - eh, Math.max(0, y)));
    let t = { ...f, x, y };
    const ok = c => kind === 'rug' || (!placed.some(q => collide(c, q)) && !S.doors.some(dd => blocksDoor(c, dd)));
    if (!ok(t)) {
      // 原位置放不下：找離照片位置最近、方向一樣優先的空位
      // 方向不同、離開原本靠的牆都扣很多分：照片裡的家具方向盡量不動
      const touch = (r, wl) => ({ top: r.y <= 0.5, bottom: r.y + r.h >= L - 0.5, left: r.x <= 0.5, right: r.x + r.w >= W - 0.5 }[wl]);
      const dist = c => { const r = rectOf(c.t); return Math.hypot(r.x + r.w / 2 - cx, r.y + r.h / 2 - cy) + (c.t.rot === f.rot ? 0 : 120) + walls.filter(wl => !touch(r, wl)).length * 80; };
      const cands = spotCandidates(f, PL_SIZE[kind] ? 'cabinet' : kind, placed, rand, true).sort((a, b) => dist(a) - dist(b));
      t = cands[0]?.t || null;
    }
    if (t) placed.push({ ...t, _kind: kind }); else missing.push(name);
  }
  // 椅子：照片裡通常就在書桌前，AI 給的位置常常偏掉 → 放到最近的書桌正前方（放得下才搬）
  for (const c of placed.filter(q => q._kind === 'chair')) {
    const desks = placed.filter(q => q._kind === 'desk' || q._kind === 'table');
    if (!desks.length) continue;
    const cc = centerOf(rectOf(c));
    const dk = desks.sort((a, b) => { const A = centerOf(rectOf(a)), B = centerOf(rectOf(b)); return Math.hypot(A.x - cc.x, A.y - cc.y) - Math.hypot(B.x - cc.x, B.y - cc.y); })[0];
    if (placed.some(q => q._kind === 'chair' && q !== c && q._atDesk === dk.id)) continue;
    const r = rectOf(dk), dir = frontDir(dk), rot = dir.x ? 1 : 0, ew = rot ? c.d : c.w, eh = rot ? c.w : c.d;
    const x = dir.x ? (dir.x > 0 ? r.x + r.w + 2 : r.x - ew - 2) : r.x + r.w / 2 - ew / 2;
    const y = dir.y ? (dir.y > 0 ? r.y + r.h + 2 : r.y - eh - 2) : r.y + r.h / 2 - eh / 2;
    const t = { ...c, rot, x: Math.round(x), y: Math.round(y) };
    if (t.x < 0 || t.y < 0 || t.x + ew > W || t.y + eh > L) continue;
    if (placed.some(q => q !== c && q._kind !== 'rug' && collide(t, q)) || S.doors.some(dd => blocksDoor(t, dd))) continue;
    Object.assign(c, { rot: t.rot, x: t.x, y: t.y, _atDesk: dk.id });
  }
  nextId = Math.max(nextId, id);
  // 記住照片裡的原位：之後被拖走，效果圖就不能只改照片
  S.furn = placed.map(({ _kind, _atDesk, ...f }) => ({ ...f, home: [f.x, f.y, f.rot] }));

  roomTypeId = type; renderRoomTypes();
  renderOpenings(); renderPresets(); updateRoomBadge();
  closeRoomPicker();
  refresh();
  return { count: S.furn.length, missing };
}

// 把 AI 的答案畫成平面草圖（上＝正對鏡頭的牆、下＝鏡頭這邊），給它第二次對照照片檢查
function plSketch(lay) {
  const W = plClamp(lay.roomWidthCm, 150, 800, 300), L = plClamp(lay.roomLengthCm, 150, 800, 350);
  const k = 420 / Math.max(W, L), pad = 60, cw = Math.round(W * k) + pad * 2, ch = Math.round(L * k) + pad * 2;
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch);
  const X = v => pad + v * W * k, Y = v => pad + (1 - v) * L * k;      // y＝1（正對的牆）畫在上面
  g.strokeStyle = '#000'; g.lineWidth = 4; g.strokeRect(pad, pad, W * k, L * k);
  g.fillStyle = '#000'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center';
  g.fillText('BACK WALL (facing the camera)', cw / 2, pad - 12);
  g.fillText('FRONT: camera stands here', cw / 2, ch - pad + 26);
  g.save(); g.translate(pad - 14, ch / 2); g.rotate(-Math.PI / 2); g.fillText('LEFT WALL', 0, 0); g.restore();
  g.save(); g.translate(cw - pad + 14, ch / 2); g.rotate(Math.PI / 2); g.fillText('RIGHT WALL', 0, 0); g.restore();
  const along = (o, len) => { const p = plClamp(o.pos, 0, 1, 0.5), wpx = plClamp(o.widthCm, 40, 300, 90) * k; return [p, wpx]; };
  const mark = (o, color) => {
    const [p, wpx] = along(o); g.fillStyle = color;
    if (o.wall === 'back') g.fillRect(X(p) - wpx / 2, pad - 6, wpx, 12);
    else if (o.wall === 'front') g.fillRect(X(p) - wpx / 2, ch - pad - 6, wpx, 12);
    else if (o.wall === 'left') g.fillRect(pad - 6, Y(p) - wpx / 2, 12, wpx);
    else if (o.wall === 'right') g.fillRect(cw - pad - 6, Y(p) - wpx / 2, 12, wpx);
  };
  (lay.windows || []).forEach(o => mark(o, '#3a8dde'));
  (lay.doors || []).forEach(o => mark(o, '#c0392b'));
  g.font = '13px sans-serif';
  (lay.furniture || []).forEach(o => {
    const x1 = Math.min(+o.x1 || 0, +o.x2 || 0), x2 = Math.max(+o.x1 || 0, +o.x2 || 0), y1 = Math.min(+o.y1 || 0, +o.y2 || 0), y2 = Math.max(+o.y1 || 0, +o.y2 || 0);
    g.fillStyle = 'rgba(200,160,110,.35)'; g.strokeStyle = '#7a5636'; g.lineWidth = 2;
    g.fillRect(X(x1), Y(y2), (x2 - x1) * W * k, (y2 - y1) * L * k); g.strokeRect(X(x1), Y(y2), (x2 - x1) * W * k, (y2 - y1) * L * k);
    // 床頭畫粗線
    if (o.type === 'bed' && o.headWall) {
      g.lineWidth = 6; g.beginPath();
      const hw = o.headWall;
      if (hw === 'back') { g.moveTo(X(x1), Y(y2)); g.lineTo(X(x2), Y(y2)); }
      else if (hw === 'front') { g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y1)); }
      else if (hw === 'left') { g.moveTo(X(x1), Y(y2)); g.lineTo(X(x1), Y(y1)); }
      else { g.moveTo(X(x2), Y(y2)); g.lineTo(X(x2), Y(y1)); }
      g.stroke();
    }
    g.fillStyle = '#000'; g.fillText(o.type + (o.type === 'bed' ? ' (thick line = headboard)' : ''), X((x1 + x2) / 2), Y((y1 + y2) / 2) + 4);
  });
  g.fillStyle = '#555'; g.font = '12px sans-serif'; g.textAlign = 'left';
  g.fillText('blue = window, red = door', 8, ch - 8);
  return c.toDataURL('image/png').split(',')[1];
}
// 讀照片：第一次讀，第二次把答案畫成草圖請它自己對照、改錯（第二次失敗就用第一次的）
async function readPhotoLayout() {
  const first = (await callServer('/api/analyze', { image: photo.b64 })).layout;
  try {
    toast('排好了草稿，再請 AI 對照照片檢查一次…');
    const second = (await callServer('/api/analyze', { image: photo.b64, sketch: plSketch(first), previous: first })).layout;
    if (Array.isArray(second?.furniture) && second.furniture.length) return second;
  } catch {}
  return first;
}
// 讀照片（同一張只讀一次）並照它排 3D
// AI 讀的結果先給使用者確認（靠哪面牆、床頭朝哪），按「照這樣排」才排；取消就丟出 cancel
async function layoutFromPhoto() {
  if (!photo.layout) {
    if (!photo.rawLayout) photo.rawLayout = await readPhotoLayout();     // 同一張照片只叫一次 AI
    const ok = await plConfirm(photo.rawLayout);
    if (!ok) { const e = new Error('取消了'); e.cancel = true; throw e; }
    photo.layout = ok;
  }
  return applyPhotoLayout(photo.layout);
}
// 排好之後發現不對：重開確認清單（不用再叫 AI）
async function recheckPhotoLayout() {
  if (!photo?.layout) return;
  const ok = await plConfirm(photo.layout); if (!ok) return;
  photo.layout = ok;
  applyPhotoLayout(ok);
  const need = $('#needText')?.value; if (need) runPendingNeeds(need);
  if (typeof Room3D !== 'undefined' && Room3D?.ok) setTimeout(() => { Room3D.resize(); Room3D.setPose(Room3D.frontPose()); }, 80);
  toast('照你改的重新排好了');
}
// 規劃擺放頁上方的說明：這是推測的，請確認
function showPhotoNote(html) {
  const el = $('#photoLayoutNote');
  el.innerHTML = `${html}<button class="link-btn" type="button" data-close-note>知道了</button>`;
  el.hidden = false;
}

// 換風格頁 →「到規劃擺放加這些」
async function photoToPlan(text, btn) {
  const goPlan = () => {
    $('#needText').value = text;
    showView('plan');
    // 還沒選房間：先選房間，選好再加（不然加完又被選房間的設定蓋掉）
    if (!S.roomType) { PENDING_NEEDS = text; return; }
    if (text) runPendingNeeds(text);
  };
  if (!photo) return goPlan();
  if (provider() === 'mock') {
    goPlan(); showPhotoRef();
    showPhotoNote('試用模式看不了照片，所以 3D 先用一般的房間，不是照你照片的擺法。3D 左上角放了你的照片，可以對照著把家具拖到一樣的位置；要自動照照片排，請到「AI 設定」改用真的 AI。');
    return;
  }
  // 已經排好的房間會被取代，先問
  if (S.roomType && S.furn.some(f => !f.fixed && !f.owned) && !confirm('要把「規劃擺放」的房間換成照片裡的擺法嗎？原本排好的會被取代（之後可以按 ↶ 復原）。')) return goPlan();
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = '正在看照片裡的擺設…';
  toast('正在看照片裡的擺設（會看兩次，比較準），大約 20–40 秒…');
  try {
    const { count, missing } = await layoutFromPhoto();
    $('#needText').value = text;
    showView('plan');
    if (text) runPendingNeeds(text);
    // 3D 從照片的角度看，角落放照片，比較好對照
    showPhotoRef();
    toast('照照片排好了，左上角有你的照片可以對照');
    if (typeof Room3D !== 'undefined' && Room3D?.ok) setTimeout(() => { Room3D.resize(); Room3D.setPose(Room3D.frontPose()); }, 80);
    showPhotoNote(`照你確認的擺法排好了（3D 已經轉到跟照片差不多的角度；${count} 件照片裡的家具標成「照片裡有」，不會出現在購物清單）。`
      + `位置差一點可以直接拖。${missing.length ? `放不下：${esc(missing.join('、'))}。` : ''}<button class="link-btn" type="button" data-recheck>擺錯了？改靠哪面牆</button>`
      + (countIssues(analyze()) ? '標紅的地方可能是房間尺寸估得不準，先改尺寸再拖一下就好。' : ''));
  } catch (e) {
    if (e.cancel) return;
    goPlan(); showPhotoRef();
    showPhotoNote(`看不出照片裡的擺設（${esc(e.message)}），3D 先用一般的房間；左上角放了你的照片，可以對照著拖。`);
  } finally {
    btn.disabled = false; btn.textContent = old;
  }
}

function showPhotoRef() {
  if (!photo) return;
  $('#photoRefImg').src = `data:image/jpeg;base64,${photo.b64}`;
  $('#photoRef').hidden = false; $('#photoRef').classList.remove('is-big'); $('#photoRefSize').textContent = '放大';
  $('#camPhoto').hidden = false;
}
function bindPhotoLayout() {
  $('#photoRefSize').onclick = () => { const big = $('#photoRef').classList.toggle('is-big'); $('#photoRefSize').textContent = big ? '縮小' : '放大'; };
  $('#photoRefClose').onclick = () => { $('#photoRef').hidden = true; };
  $('#camPhoto').onclick = () => { if (typeof Room3D !== 'undefined' && Room3D?.ok) Room3D.setPose(Room3D.frontPose()); $('#photoRef').hidden = !photo; };
  $('#photoLayoutNote').addEventListener('click', e => {
    if (e.target.closest('[data-close-note]')) $('#photoLayoutNote').hidden = true;
    if (e.target.closest('[data-recheck]')) recheckPhotoLayout();
  });
  $('#plCheckBody').addEventListener('change', plcChange);
  $('#plCheckBody').addEventListener('click', plcClick);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && PLC?.resolve) PLC.resolve(null); });
}

/* ---------- AI 讀完照片：先讓使用者確認每件東西靠哪面牆，再排 3D ----------
   AI 看斜角、廣角的照片常常搞錯左右和方向；讓使用者花 10 秒改，比多叫幾次 AI 準又省用量。 */
const PL_ZH = { bed: '床', wardrobe: '衣櫃', rack: '吊衣架', fridge: '小冰箱', desk: '書桌', chair: '椅子', drawer: '抽屜櫃', cabinet: '收納櫃', bookshelf: '書櫃',
  nightstand: '床頭櫃', sofa: '沙發', armchair: '單人沙發', tvstand: '電視櫃', table: '桌子', coffee: '茶几', rug: '地毯' };
const PL_WALL_ZH = { back: '後牆（正對鏡頭）', left: '左牆', right: '右牆', front: '前牆（拍照的人背後）', none: '不靠牆（在中間）' };
const plSide = w => w === 'left' || w === 'right';
const plSegs = w => (plSide(w) ? [[0.2, '靠拍照的人那頭'], [0.5, '中段'], [0.8, '靠裡面那頭']] : [[0.2, '左段'], [0.5, '中段'], [0.8, '右段']]);
const plSeg3 = v => (v < 0.37 ? 0.2 : v > 0.63 ? 0.8 : 0.5);
const plFr = v => (v !== null && v !== '' && Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : 0.5);
let PLC = null;

// AI 的一件家具 → 清單的一列（靠哪面牆、在那面牆的哪一段、床頭朝哪）
function plRowOf(o) {
  const x1 = plFr(o.x1), x2 = plFr(o.x2), y1 = plFr(o.y1), y2 = plFr(o.y2), cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  const T = (Array.isArray(o.touches) ? o.touches : []).filter(w => PL_WALL[w]);
  const r = { cat: 'f', type: o.type, orig: o };
  if (o.type === 'bed') {
    r.head = PL_WALL[o.headWall] ? o.headWall : (o.long === 'x' ? (cx < 0.5 ? 'left' : 'right') : 'back');
    r.side = T.find(w => w !== r.head && plSide(w) !== plSide(r.head)) || 'none';
    r.seg = plSeg3(plSide(r.head) ? cy : cx);
  } else {
    r.wall = !T.length ? 'none' : T.length === 1 ? T[0]
      : (T.find(w => (o.long === 'y') === plSide(w)) || T[0]);
    r.seg = plSeg3(plSide(r.wall) ? cy : cx);
  }
  r.init = plKey(r);
  return r;
}
const plKey = r => JSON.stringify([r.type, r.wall, r.seg, r.head, r.side]);
function plOpenRow(o, kind) {
  if (kind === 'window' && o.balcony) kind = 'balcony';
  const r = { cat: 'o', kind, wall: ['back', 'left', 'right', 'front'].includes(o.wall) ? o.wall : 'front', seg: plSeg3(plFr(o.pos)), orig: o };
  r.init = JSON.stringify([r.kind, r.wall, r.seg]);
  return r;
}

// 清單的一列 → 給 applyPhotoLayout 的家具（沒改過的照 AI 原本畫的，改過的照選的牆重算）
function plObjOf(r) {
  if (r.orig && plKey(r) === r.init) return r.orig;
  const { W, L, W0, L0 } = PLC, o = r.orig;
  let a, b;
  if (o && o.type === r.type) { a = Math.abs(plFr(o.x2) - plFr(o.x1)) * W0; b = Math.abs(plFr(o.y2) - plFr(o.y1)) * L0; }
  if (!(a > 20 && b > 20)) { const s = PL_SIZE[r.type] || FALLBACK[r.type] || [80, 50]; a = s[0]; b = s[1]; }
  const long = Math.min(Math.max(a, b), Math.max(W, L) - 10), short = Math.min(a, b);
  let sx, sy, cx, cy;
  const out = { type: r.type };
  const at = (w, s) => {           // 貼 w 那面牆、在那面牆的 s 段
    if (w === 'left') cx = sx / 2; else if (w === 'right') cx = W - sx / 2;
    else if (w === 'back') cy = L - sy / 2; else if (w === 'front') cy = sy / 2;
    if (s !== undefined) { if (plSide(w)) cy = s * L; else cx = s * W; }
  };
  if (r.type === 'bed') {
    const alongY = !plSide(r.head);
    sx = alongY ? short : long; sy = alongY ? long : short;
    cx = W / 2; cy = L / 2;
    at(r.head, r.seg);
    if (r.side !== 'none') at(r.side);
    Object.assign(out, { touches: [r.head, ...(r.side !== 'none' ? [r.side] : [])], long: alongY ? 'y' : 'x', headWall: r.head });
  } else if (r.wall === 'none') {
    const lx = o ? o.long === 'x' || (o.long !== 'y' && a >= b) : true;
    sx = lx ? long : short; sy = lx ? short : long;
    cx = o ? (plFr(o.x1) + plFr(o.x2)) / 2 * W : W / 2; cy = o ? (plFr(o.y1) + plFr(o.y2)) / 2 * L : L / 2;
    Object.assign(out, { touches: [], long: lx ? 'x' : 'y' });
  } else {
    sx = plSide(r.wall) ? short : long; sy = plSide(r.wall) ? long : short;
    at(r.wall, r.seg);
    Object.assign(out, { touches: [r.wall], long: plSide(r.wall) ? 'y' : 'x' });
  }
  cx = Math.min(W - sx / 2, Math.max(sx / 2, cx)); cy = Math.min(L - sy / 2, Math.max(sy / 2, cy));
  return Object.assign(out, { x1: (cx - sx / 2) / W, x2: (cx + sx / 2) / W, y1: (cy - sy / 2) / L, y2: (cy + sy / 2) / L });
}
function plcBuild() {
  const rows = PLC.rows;
  const open = (...ks) => rows.filter(r => r.cat === 'o' && ks.includes(r.kind))
    .map(r => (r.orig && JSON.stringify([r.kind, r.wall, r.seg]) === r.init ? r.orig
      : { wall: r.wall, pos: r.seg, widthCm: r.orig?.widthCm || ({ door: 80, balcony: 150 }[r.kind] || 120), balcony: r.kind === 'balcony' }));
  return { ...PLC.lay, roomWidthCm: PLC.W, roomLengthCm: PLC.L, hasOwnBathroom: PLC.bath, confirmed: true,
    furniture: rows.filter(r => r.cat === 'f').map(plObjOf), windows: open('window', 'balcony'), doors: open('door') };
}

// 小平面圖：上＝後牆（正對鏡頭），下＝拍照的人
function plcPreview() {
  const lay = plcBuild(), c = $('#plCheckMap'), g = c.getContext('2d');
  const W = lay.roomWidthCm, L = lay.roomLengthCm, k = Math.min(260 / W, 260 / L), pad = 26;
  c.width = Math.round(W * k + pad * 2); c.height = Math.round(L * k + pad * 2 + 16);
  const css = getComputedStyle(document.body), ink = css.getPropertyValue('--ink').trim() || '#222';
  g.clearRect(0, 0, c.width, c.height);
  const X = v => pad + v * W * k, Y = v => pad + (1 - v) * L * k;
  g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(pad, pad, W * k, L * k);
  g.font = '12px sans-serif'; g.textAlign = 'center'; g.fillStyle = ink;
  g.fillText('後牆（正對鏡頭）', c.width / 2, pad - 8);
  g.fillText('📷 你拍照的地方', c.width / 2, pad + L * k + 18);
  const mark = (o, color) => {
    const p = plFr(o.pos), w = Math.min(180, +o.widthCm || 90) * k; g.fillStyle = color;
    if (o.wall === 'back') g.fillRect(X(p) - w / 2, pad - 4, w, 8);
    else if (o.wall === 'front') g.fillRect(X(p) - w / 2, pad + L * k - 4, w, 8);
    else if (o.wall === 'left') g.fillRect(pad - 4, Y(p) - w / 2, 8, w);
    else if (o.wall === 'right') g.fillRect(pad + W * k - 4, Y(p) - w / 2, 8, w);
  };
  lay.windows.forEach(o => mark(o, o.balcony ? '#1f6fb5' : '#3a8dde')); lay.doors.forEach(o => mark(o, '#c0392b'));
  g.textAlign = 'left'; g.font = '11px sans-serif'; g.fillStyle = '#3a8dde'; g.fillText('■ 窗', 4, c.height - 4); g.fillStyle = '#c0392b'; g.fillText('■ 門', 34, c.height - 4); g.textAlign = 'center'; g.font = '12px sans-serif';
  lay.furniture.filter(o => o.type !== 'chair').forEach(o => {
    const x1 = Math.min(plFr(o.x1), plFr(o.x2)), x2 = Math.max(plFr(o.x1), plFr(o.x2)), y1 = Math.min(plFr(o.y1), plFr(o.y2)), y2 = Math.max(plFr(o.y1), plFr(o.y2));
    g.fillStyle = 'rgba(200,150,100,.35)'; g.strokeStyle = '#8a5a36'; g.lineWidth = 1.5;
    g.fillRect(X(x1), Y(y2), (x2 - x1) * W * k, (y2 - y1) * L * k); g.strokeRect(X(x1), Y(y2), (x2 - x1) * W * k, (y2 - y1) * L * k);
    if (o.type === 'bed' && o.headWall) {
      g.lineWidth = 5; g.beginPath(); const h = o.headWall;
      if (h === 'back') { g.moveTo(X(x1), Y(y2)); g.lineTo(X(x2), Y(y2)); } else if (h === 'front') { g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y1)); }
      else if (h === 'left') { g.moveTo(X(x1), Y(y2)); g.lineTo(X(x1), Y(y1)); } else { g.moveTo(X(x2), Y(y2)); g.lineTo(X(x2), Y(y1)); }
      g.stroke();
    }
    g.fillStyle = ink; g.fillText(PL_ZH[o.type] || o.type, X((x1 + x2) / 2), Y((y1 + y2) / 2) + 4);
  });
}

function plcRender() {
  const sel = (i, key, opts, val) => `<select data-i="${i}" data-k="${key}">${opts.map(([v, t]) => `<option value="${v}"${String(v) === String(val) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const w4 = ['back', 'left', 'right', 'front'].map(w => [w, PL_WALL_ZH[w]]);
  const types = Object.entries(PL_ZH);
  const del = i => `<button type="button" class="pl-del" data-del="${i}" aria-label="刪掉這列" title="照片裡沒有這個">✕</button>`;
  const rows = PLC.rows.map((r, i) => {
    if (r.cat === 'o') return `<li>${sel(i, 'kind', [['window', '窗戶'], ['balcony', '落地窗（通陽台）'], ['door', '門']], r.kind)} 在 ${sel(i, 'wall', w4, r.wall)} 的 ${sel(i, 'seg', plSegs(r.wall), r.seg)}${r.note ? `<span class="dim">${r.note}</span>` : ''}${del(i)}</li>`;
    const t = sel(i, 'type', types, r.type);
    if (r.type === 'bed') {
      const sides = [['none', '不靠牆'], ...w4.filter(([w]) => plSide(w) !== plSide(r.head))];
      return `<li>${t} 床頭靠 ${sel(i, 'head', w4, r.head)} 的 ${sel(i, 'seg', plSegs(r.head), r.seg)}，長邊靠 ${sel(i, 'side', sides, r.side)}${del(i)}</li>`;
    }
    if (r.type === 'chair') return `<li>${t} <span class="dim">會放在書桌前面</span>${del(i)}</li>`;
    return `<li>${t} 靠 ${sel(i, 'wall', [...w4, ['none', PL_WALL_ZH.none]], r.wall)}${r.wall === 'none' ? '' : ` 的 ${sel(i, 'seg', plSegs(r.wall), r.seg)}`}${del(i)}</li>`;
  }).join('');
  $('#plCheckBody').innerHTML = `
    <div class="pl-room">
      <label>寬（左牆到右牆）<input type="number" data-room="W" min="150" max="800" step="10" value="${PLC.W}"> cm</label>
      <label>深（你到後牆）<input type="number" data-room="L" min="150" max="800" step="10" value="${PLC.L}"> cm</label>
      <label class="check"><input type="checkbox" data-room="bath"${PLC.bath ? ' checked' : ''}>有自己的浴室（套房）</label>
    </div>
    <ul class="pl-rows">${rows}</ul>
    <p class="pl-add"><button type="button" class="link-btn" data-add="f">＋ 加一件家具</button><button type="button" class="link-btn" data-add="window">＋ 加窗戶</button><button type="button" class="link-btn" data-add="door">＋ 加門</button></p>`;
  plcPreview();
}
function plcChange(e) {
  const t = e.target;
  if (t.dataset.room) {
    if (t.dataset.room === 'bath') PLC.bath = t.checked;
    else PLC[t.dataset.room] = plClamp(t.value, 150, 800, PLC[t.dataset.room]);
    return plcPreview();
  }
  const r = PLC.rows[+t.dataset.i]; if (!r) return;
  const k = t.dataset.k, v = k === 'seg' ? +t.value : t.value;
  r[k] = v;
  if (k === 'type' && v === 'bed' && !r.head) { r.head = 'back'; r.side = 'none'; }
  if (k === 'type' && v !== 'bed' && !r.wall) r.wall = r.head || 'left';
  if (k === 'head' && r.side !== 'none' && plSide(r.side) === plSide(v)) r.side = 'none';
  plcRender();
}
function plcClick(e) {
  const d = e.target.closest('[data-del]'), a = e.target.closest('[data-add]');
  if (d) { PLC.rows.splice(+d.dataset.del, 1); plcRender(); }
  if (a) {
    const k = a.dataset.add;
    PLC.rows.push(k === 'f' ? { cat: 'f', type: 'cabinet', wall: 'left', seg: 0.5, orig: null, init: '' } : { cat: 'o', kind: k, wall: 'back', seg: 0.5, orig: null, init: '' });
    plcRender();
  }
}
// 打開確認清單；按「照這樣排」回傳改好的 layout，取消回傳 null
function plConfirm(lay) {
  const fl = (Array.isArray(lay.furniture) ? lay.furniture : []).filter(o => PL_KINDS.includes(o.type)).slice(0, 14);
  const W0 = plR5(plClamp(lay.roomWidthCm, 150, 800, 300)), L0 = plR5(plClamp(lay.roomLengthCm, 150, 800, 350));
  PLC = { lay, W: W0, L: L0, W0, L0, bath: !!lay.hasOwnBathroom,
    rows: [...fl.map(plRowOf), ...(lay.windows || []).slice(0, 4).map(o => plOpenRow(o, 'window')), ...(lay.doors || []).slice(0, 3).map(o => plOpenRow(o, 'door'))] };
  // 照片裡沒看到門：通常在拍照的人背後，先列出來讓使用者確認
  if (!PLC.rows.some(r => r.kind === 'door')) {
    const d = plOpenRow({ wall: 'front', pos: 0.2, widthCm: 80 }, 'door'); d.note = '（照片沒拍到門，先放在你背後，不對就改）';
    PLC.rows.push(d);
  }
  if (!PLC.rows.some(r => r.kind === 'window' || r.kind === 'balcony')) PLC.rows.push(Object.assign(plOpenRow({ wall: 'back', pos: 0.5 }, 'window'), { orig: null, note: '（AI 沒看到窗，沒有窗就按 ✕）' }));
  $('#plCheckImg').src = `data:image/jpeg;base64,${photo.b64}`;
  $('#plCheckObs').textContent = lay.observations && lay.observations !== 'x' ? `AI 的描述：${String(lay.observations).slice(0, 400)}` : '';
  plcRender();
  const m = $('#plCheck'); m.hidden = false; document.body.classList.add('modal-open');
  return new Promise(resolve => {
    const done = v => { m.hidden = true; document.body.classList.remove('modal-open'); PLC.resolve = null; resolve(v); };
    PLC.resolve = done;
    $('#plCheckOk').onclick = () => done(plcBuild());
    $('#plCheckCancel').onclick = $('#plCheckClose').onclick = () => done(null);
  });
}
