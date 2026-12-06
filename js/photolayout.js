/* ---------- 照片 → 3D：照上傳照片的擺設排 3D 房間 ----------
   換風格頁想多加東西、跳到規劃擺放時，先請看圖模型讀照片：家具靠哪面牆、在牆的哪一段、門窗在哪，
   照這個排出 3D 房間，再把要加的東西放進去。位置是推測的，使用者可以直接拖。 */
// 拍照的角度 → 平面圖的牆：正對鏡頭的牆＝上面，鏡頭背後＝下面
const PL_WALL = { back: 'top', front: 'bottom', left: 'left', right: 'right' };
const PL_KINDS = ['bed', 'wardrobe', 'rack', 'sofa', 'bookshelf', 'desk', 'table', 'tvstand', 'cabinet', 'coffee', 'nightstand', 'drawer', 'chair', 'armchair', 'rug'];
// 吊衣架：型錄裡沒有，用常見尺寸
const PL_SIZE = { rack: [90, 45, 160] }, PL_NAME = { rack: '吊衣架' };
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
  S.windows = (Array.isArray(lay.windows) ? lay.windows : []).slice(0, 3)
    .map(o => ({ ...plOpening(o, 120, 60, 240), sill: 90, wh: 120, door: false }));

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
    const p = kind === 'rack' ? null : plPick(kind, lo, hi);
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
      const cands = spotCandidates(f, kind === 'rack' ? 'cabinet' : kind, placed, rand, true).sort((a, b) => dist(a) - dist(b));
      t = cands[0]?.t || null;
    }
    if (t) placed.push({ ...t, _kind: kind }); else missing.push(name);
  }
  nextId = Math.max(nextId, id);
  S.furn = placed.map(({ _kind, ...f }) => f);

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
async function layoutFromPhoto() {
  if (!photo.layout) photo.layout = await readPhotoLayout();
  return applyPhotoLayout(photo.layout);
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
    showPhotoNote(`這是照照片推測的擺法（3D 已經轉到跟照片差不多的角度）（放了 ${count} 件照片裡的家具，標成「照片裡有」，不會出現在購物清單）。`
      + `<b>請確認房間尺寸</b>（上面「換房間類型」可以改），位置不對可以直接拖。${missing.length ? `放不下：${esc(missing.join('、'))}。` : ''}`
      + (countIssues(analyze()) ? '標紅的地方可能是房間尺寸估得不準，先改尺寸再拖一下就好。' : ''));
  } catch (e) {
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
  $('#photoLayoutNote').addEventListener('click', e => { if (e.target.closest('[data-close-note]')) $('#photoLayoutNote').hidden = true; });
}
