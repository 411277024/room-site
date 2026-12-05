/* ---------- 照片 → 3D：照上傳照片的擺設排 3D 房間 ----------
   換風格頁想多加東西、跳到規劃擺放時，先請看圖模型讀照片：家具靠哪面牆、在牆的哪一段、門窗在哪，
   照這個排出 3D 房間，再把要加的東西放進去。位置是推測的，使用者可以直接拖。 */
// 拍照的角度 → 平面圖的牆：正對鏡頭的牆＝上面，鏡頭背後＝下面
const PL_WALL = { back: 'top', front: 'bottom', left: 'left', right: 'right' };
const PL_KINDS = ['bed', 'wardrobe', 'sofa', 'bookshelf', 'desk', 'table', 'tvstand', 'cabinet', 'coffee', 'nightstand', 'drawer', 'chair', 'armchair', 'rug'];
const plClamp = (v, lo, hi, def) => (Number.isFinite(+v) && +v > 0 ? Math.min(hi, Math.max(lo, +v)) : def);
const plR5 = v => Math.round(v / 5) * 5;

// 牆上的位置（0–1，照拍照角度）→ 平面圖上那面牆的中心座標（cm）
function plAlong(wall, pos) {
  const { W, L } = S.room, p = plClamp(pos, 0, 1, 0.5);
  if (wall === 'left' || wall === 'right') return (1 - p) * L;    // 側牆：0＝靠鏡頭（下面），1＝靠正對的牆（上面）
  return p * W;                                                  // 正對的牆、鏡頭背後的牆：左 → 右
}
const plWallLen = wall => (wall === 'left' || wall === 'right' ? S.room.L : S.room.W);
function plOpening(o, defW, minW, maxW) {
  const wall = PL_WALL[o.wall] || 'bottom', len = plWallLen(wall);
  const width = plR5(plClamp(o.widthCm, minW, Math.min(maxW, len - 10), defW));
  return { wall, pos: plR5(Math.min(len - width, Math.max(0, plAlong(wall, o.pos) - width / 2))), width };
}

// 這件家具有沒有貼著那面牆
function plTouches(t, wall) {
  const r = rectOf(t), { W, L } = S.room;
  return { top: r.y <= 0.5, bottom: r.y + r.h >= L - 0.5, left: r.x <= 0.5, right: r.x + r.w >= W - 0.5 }[wall];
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

  // 家具：用常見尺寸，靠 AI 說的那面牆、盡量放在牆的那一段；撞到或擋門就找最接近的位置
  const list = (Array.isArray(lay.furniture) ? lay.furniture : []).filter(o => PL_KINDS.includes(o.type)).slice(0, 14)
    .sort((a, b) => KIND_ORDER[a.type] - KIND_ORDER[b.type]);
  S.furn = []; S.selected = null;
  const placed = [], missing = [];
  let id = Math.max(nextId, 1);
  const rand = () => 0;
  for (const o of list) {
    const kind = o.type, double = kind === 'bed' && !!o.double;
    const p = pickProduct(kind, { double });
    const [w, d, h] = p ? [p.w, p.d, p.h] : FALLBACK[kind];
    const name = kind === 'bed' ? (w >= 140 ? '雙人床' : '單人床') : ZH_NAME[kind];
    // 照片裡本來就有的家具：不用買（購物清單不會出現）
    const f = { id: id++, name, w, d, h, z: 0, x: 0, y: 0, rot: 0, owned: true, photo: true, ...(p ? { pid: p.url } : {}) };
    const wall = PL_WALL[o.wall];
    let t = null;
    // 地毯：放房間中間（平鋪的，壓在家具下面沒關係）
    if (kind === 'rug') t = { ...f, x: plR5((S.room.W - w) / 2), y: plR5((S.room.L - d) / 2) };
    else if (wall) {
      const target = plAlong(wall, o.pos), horiz = wall === 'top' || wall === 'bottom';
      // 床：小房間多半長邊靠牆；照片看得出床頭靠牆才讓床頭靠那面牆
      const cands = kind === 'bed' && !o.headAgainstWall
        ? spotCandidates(f, kind, placed, rand, true).filter(c => plTouches(c.t, wall) && (horiz ? c.t.rot === 1 : c.t.rot === 0))
        : spotCandidates(f, kind, placed, rand, true, { wall }).filter(c => backWallOf(c.t) === wall);
      if (cands.length) {
        const off = c => { const r = rectOf(c.t), m = horiz ? r.x + r.w / 2 : r.y + r.h / 2; return Math.abs(m - target); };
        // 離照片的位置越近越好；前幾個裡挑不會擋到門、擋住其他家具的
        const near = cands.sort((a, b) => (off(a) - a.s * 2) - (off(b) - b.s * 2)).slice(0, 25);
        const base = countIssues(analyze(placed));
        t = (near.find(c => countIssues(analyze([...placed, c.t])) <= base) || near[0]).t;
      }
    }
    if (!t) t = bestSpot(f, kind, placed, rand)?.t || null;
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
    goPlan();
    showPhotoNote('試用模式看不了照片，所以 3D 先用一般的房間，不是照你照片的擺法。家具可以直接拖到跟照片一樣的位置；要自動照照片排，請到「AI 設定」改用真的 AI。');
    return;
  }
  // 已經排好的房間會被取代，先問
  if (S.roomType && S.furn.some(f => !f.fixed && !f.owned) && !confirm('要把「規劃擺放」的房間換成照片裡的擺法嗎？原本排好的會被取代（之後可以按 ↶ 復原）。')) return goPlan();
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = '正在看照片裡的擺設…';
  toast('正在看照片裡的擺設，大約 10 秒…');
  try {
    if (!photo.layout) photo.layout = (await callServer('/api/analyze', { image: photo.b64 })).layout;
    const { count, missing } = applyPhotoLayout(photo.layout);
    $('#needText').value = text;
    showView('plan');
    if (text) runPendingNeeds(text);
    showPhotoNote(`這是照照片推測的擺法（放了 ${count} 件照片裡的家具，標成「照片裡有」，不會出現在購物清單）。`
      + `<b>請確認房間尺寸</b>（上面「換房間類型」可以改），位置不對可以直接拖。${missing.length ? `放不下：${esc(missing.join('、'))}。` : ''}`
      + (countIssues(analyze()) ? '標紅的地方可能是房間尺寸估得不準，先改尺寸再拖一下就好。' : ''));
  } catch (e) {
    goPlan();
    showPhotoNote(`看不出照片裡的擺設（${esc(e.message)}），3D 先用一般的房間，家具可以直接拖到跟照片一樣的位置。`);
  } finally {
    btn.disabled = false; btn.textContent = old;
  }
}

function bindPhotoLayout() {
  $('#photoLayoutNote').addEventListener('click', e => { if (e.target.closest('[data-close-note]')) $('#photoLayoutNote').hidden = true; });
}
