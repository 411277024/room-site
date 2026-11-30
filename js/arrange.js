/* =========================================================
   幫我排：把房間裡所有家具「一起」重新規劃，算出 3 種擺法讓使用者挑
   作法（不是 AI，是演算法，所以保證不撞、不擋門窗）：
   1. 家具分類（床、衣櫃、書桌、椅子…），大的、當「主角」的先放
   2. 每件家具列出所有放得下的位置，依規則打分數：
      - 大型家具背靠牆、靠角落；房間中央盡量留空；門口附近不要擋
      - 家具之間的關係：床頭櫃在床頭旁、椅子在書桌前、茶几在沙發前、
        電視櫃面對沙發、地毯在沙發和茶几下、書桌靠窗、吊櫃在書桌上方
   3. 用不同的隨機種子排很多次，每次都用 analyze() 做完整檢查（動線、門窗），
      依「問題數、可走動面積、關係分數」挑出最好的 3 種
   ========================================================= */

/* 家具種類：和 scene3d.js 的模型對應 */
function furnKind(f) {
  const n = f.name, z = zOf(f);
  if (isFlat(f) || /地毯|地墊/.test(n)) return 'rug';
  if (/床頭櫃/.test(n)) return 'nightstand';
  if (/床/.test(n)) return 'bed';
  if (/沙發/.test(n)) return 'sofa';
  if (/椅|凳/.test(n)) return 'chair';
  if (/電視櫃/.test(n)) return 'tvstand';
  if (/電視/.test(n)) return 'tv';
  if (/鏡/.test(n)) return 'mirror';
  if (/冷氣/.test(n)) return 'ac';
  if (/層板/.test(n) || (z > 0 && f.h <= 8)) return 'wallshelf';
  if (/書櫃|書架|層架|開放櫃/.test(n)) return 'bookshelf';
  if (/茶几|邊桌/.test(n)) return 'coffee';
  if (/梳妝/.test(n)) return 'vanity';
  if (/餐桌/.test(n)) return 'table';
  if (/桌/.test(n)) return 'desk';
  if (/燈/.test(n)) return 'lamp';
  if (/植物|盆栽|花/.test(n)) return 'plant';
  if (/衣櫃/.test(n)) return 'wardrobe';
  if (/櫃|收納|抽屜/.test(n) || z > 0) return 'cabinet';
  return 'generic';
}

// 放的順序：主角先放，跟著主角的（床頭櫃、椅子、茶几）後放，地毯最後
const KIND_ORDER = { bed: 0, wardrobe: 1, sofa: 2, bookshelf: 3, desk: 4, vanity: 4, table: 4, tvstand: 5, cabinet: 6, mirror: 7, generic: 7, lamp: 8, plant: 8, nightstand: 9, chair: 9, coffee: 9, tv: 10, wallshelf: 10, ac: 10, rug: 11 };
const WALL_LOVER = new Set(['bed', 'wardrobe', 'bookshelf', 'desk', 'vanity', 'tvstand', 'cabinet', 'mirror', 'sofa', 'nightstand', 'tv', 'wallshelf', 'ac', 'lamp', 'plant']);

const seeded = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const centerOf = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const overlapArea = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// 家具的「正面」朝哪邊：朝房間中央（和 3D 模型的朝向一致）。回傳單位向量
function frontDir(f) {
  const r = rectOf(f), c = centerOf(r);
  if (!f.rot) return { x: 0, y: S.room.L / 2 >= c.y ? 1 : -1 };
  return { x: S.room.W / 2 >= c.x ? 1 : -1, y: 0 };
}
// 正面那條邊的中點
function frontPoint(f) {
  const r = rectOf(f), c = centerOf(r), d = frontDir(f);
  return { x: c.x + d.x * r.w / 2, y: c.y + d.y * r.h / 2 };
}
// 背面有沒有貼牆
function backToWall(f) {
  const r = rectOf(f), { W, L } = S.room, d = frontDir(f);
  if (d.y === 1) return r.y <= 0.5;
  if (d.y === -1) return r.y + r.h >= L - 0.5;
  if (d.x === 1) return r.x <= 0.5;
  return r.x + r.w >= W - 0.5;
}

/* 一個候選位置的分數：越高越好 */
function spotScore(t, kind, placed) {
  const r = rectOf(t), c = centerOf(r), { W, L } = S.room;
  const touch = (r.x <= 0.5) + (r.y <= 0.5) + (r.x + r.w >= W - 0.5) + (r.y + r.h >= L - 0.5);
  const near = k => placed.filter(o => o._kind === k);
  const nearest = (ks, max = Infinity) => {
    let best = null;
    placed.forEach(o => { if (!ks.includes(o._kind)) return; const dd = dist(centerOf(rectOf(o)), c); if (dd < max && (!best || dd < best.d)) best = { o, d: dd }; });
    return best?.o || null;
  };
  let s = 0;

  if (WALL_LOVER.has(kind)) s += backToWall(t) ? 6 : touch ? 1.5 : 0;
  if (['bed', 'wardrobe', 'bookshelf'].includes(kind) && touch >= 2) s += 2;
  // 房間中央留空（地毯、茶几、椅子例外）
  if (!['rug', 'coffee', 'chair'].includes(kind) && !isHanging(t)) {
    const zone = { x: W * 0.3, y: L * 0.3, w: W * 0.4, h: L * 0.4 };
    s -= (overlapArea(r, zone) / Math.max(1, r.w * r.h)) * 5;
  }
  // 門口附近（進門的那一塊）不要放東西
  if (!isHanging(t) && kind !== 'rug') S.doors.forEach(d => { const e = doorEntry(d); if (dist(e, c) < Math.max(r.w, r.h) / 2 + 70) s -= 4; });

  const pull = (target, weight, scale) => { if (target) s += weight - dist(c, target) / scale; };
  switch (kind) {
    case 'nightstand': {     // 床頭旁邊、背靠同一面牆
      const bed = nearest(['bed']);
      if (bed) {
        const br = rectOf(bed), bd = frontDir(bed), spots = [];
        if (bd.y) { const y = bd.y === 1 ? br.y + r.h / 2 : br.y + br.h - r.h / 2; spots.push({ x: br.x - r.w / 2, y }, { x: br.x + br.w + r.w / 2, y }); }
        else { const x = bd.x === 1 ? br.x + r.w / 2 : br.x + br.w - r.w / 2; spots.push({ x, y: br.y - r.h / 2 }, { x, y: br.y + br.h + r.h / 2 }); }
        s += 12 - Math.min(...spots.map(p => dist(p, c))) / 8;
      }
      break;
    }
    case 'chair': {          // 書桌、梳妝台、餐桌的正前方
      const desk = nearest(['desk', 'vanity', 'table']);
      if (desk) { const fp = frontPoint(desk), d = frontDir(desk); pull({ x: fp.x + d.x * (Math.min(r.w, r.h) / 2 - 8), y: fp.y + d.y * (Math.min(r.w, r.h) / 2 - 8) }, 12, 6); }
      break;
    }
    case 'coffee': {         // 沙發前面 40 cm
      const sofa = nearest(['sofa', 'bed']);
      if (sofa) { const fp = frontPoint(sofa), d = frontDir(sofa); pull({ x: fp.x + d.x * (40 + r.w / 2), y: fp.y + d.y * (40 + r.h / 2) }, 12, 6); }
      break;
    }
    case 'tvstand': case 'tv': {   // 面對沙發（沒有沙發就面對床）
      const seat = nearest(['sofa']) || nearest(['bed']);
      if (seat) {
        const sc = centerOf(rectOf(seat)), d = frontDir(seat);
        const target = d.y ? { x: sc.x, y: d.y === 1 ? L - r.h / 2 : r.h / 2 } : { x: d.x === 1 ? W - r.w / 2 : r.w / 2, y: sc.y };
        pull(target, 10, 12);
      }
      if (kind === 'tv') { const stand = nearest(['tvstand']); if (stand && overlap(rectOf(stand), r)) s += 6; }
      break;
    }
    case 'rug': {            // 沙發和茶几下面；沒有的話放在房間空著的地方
      const anchor = nearest(['coffee']) || nearest(['sofa']) || nearest(['bed']);
      if (anchor) { const ar = rectOf(anchor), fp = frontPoint(anchor), d = frontDir(anchor); pull(anchor._kind === 'coffee' ? centerOf(ar) : { x: fp.x + d.x * 60, y: fp.y + d.y * 60 }, 10, 8); }
      else pull({ x: W / 2, y: L / 2 }, 6, 10);
      break;
    }
    case 'desk': case 'vanity': {   // 靠窗光線比較好
      S.windows.forEach(w => { const z = zoneOf(w, 90); if (overlapArea(r, z) > 0) s += 4; });
      break;
    }
    case 'bed': {            // 床不要正對著門、床頭不要在窗戶下
      S.doors.forEach(d => { const e = doorEntry(d); if (dist(e, c) < 160) s -= 2; });
      S.windows.forEach(w => { if (overlapArea(r, zoneOf(w, 40)) > 0) s -= 2; });
      break;
    }
    case 'wallshelf': case 'cabinet': {
      if (isHanging(t)) {     // 吊櫃、層板：裝在書桌、床、電視櫃上方
        if (placed.some(o => ['desk', 'bed', 'tvstand', 'vanity'].includes(o._kind) && overlap(rectOf(o), r))) s += 6;
        if (placed.some(o => o._kind === 'wardrobe' && overlap(rectOf(o), r))) s -= 4;
      }
      break;
    }
    case 'mirror': { const wd = nearest(['wardrobe']); if (wd) pull(centerOf(rectOf(wd)), 4, 40); break; }
    case 'ac': { if (placed.some(o => o._kind === 'wardrobe' && overlap(rectOf(o), r))) s -= 3; break; }
  }
  return s;
}

/* 一件家具：找最好的位置（加一點隨機，讓每次排出來不一樣） */
function bestSpot(f, kind, placed, rand, strict = true) {
  const { W, L } = S.room, cands = [];
  for (const rot of [0, 1]) {
    const w = rot ? f.d : f.w, h = rot ? f.w : f.d;
    if (w > W || h > L) continue;
    const xs = [], ys = [];
    for (let x = 0; x <= W - w; x += 10) xs.push(x); if (xs.at(-1) !== W - w) xs.push(W - w);
    for (let y = 0; y <= L - h; y += 10) ys.push(y); if (ys.at(-1) !== L - h) ys.push(L - h);
    for (const x of xs) for (const y of ys) {
      const t = { ...f, x, y, rot };
      if (placed.some(o => collide(t, o))) continue;
      if (isHanging(t) && !(rot ? (x === 0 || x === W - w) : (y === 0 || y === L - h))) continue;
      if (strict && (S.doors.some(d => blocksDoor(t, d)) || S.windows.some(win => blocksWindow(t, win)))) continue;
      cands.push({ t, s: spotScore(t, kind, placed) + rand() * 1.5 });
    }
  }
  if (!cands.length) return strict ? bestSpot(f, kind, placed, rand, false) : null;
  cands.sort((a, b) => b.s - a.s);
  // 從前幾名裡挑一個（前面的機率比較高）
  const k = Math.min(cands.length, 3), pickI = Math.floor(Math.pow(rand(), 2.2) * k);
  return { t: cands[pickI].t, s: cands[pickI].s };
}

function arrangeOnce(items, seed) {
  const rand = seeded(seed);
  const order = items.map(f => ({ ...f, _kind: furnKind(f) }))
    .sort((a, b) => (KIND_ORDER[a._kind] - KIND_ORDER[b._kind]) || (b.w * b.d - a.w * a.d) || (rand() - 0.5));
  // 同一組的順序偶爾對調，增加變化
  for (let i = 1; i < order.length; i++) if (KIND_ORDER[order[i]._kind] === KIND_ORDER[order[i - 1]._kind] && rand() < 0.3) [order[i], order[i - 1]] = [order[i - 1], order[i]];
  const placed = [], missing = [];
  let rel = 0;
  for (const f of order) {
    const spot = bestSpot(f, f._kind, placed, rand);
    if (spot) { placed.push({ ...spot.t, _kind: f._kind }); rel += spot.s; } else missing.push(f.name);
  }
  const list = placed.map(({ _kind, ...f }) => f);
  const A = analyze(list), issues = countIssues(A);
  const score = -issues * 60 - missing.length * 200 + A.walkArea * 10 + rel * 0.6;
  return { list, issues, walk: A.walkArea, missing, score };
}

/* 排很多次，挑出最好的 3 種（位置太像的算同一種） */
async function arrangeOptions(tries = 36) {
  const items = S.furn.map(f => ({ ...f }));
  const results = [];
  for (let i = 0; i < tries; i++) {
    results.push(arrangeOnce(items, 1000 + i * 7919));
    if (i % 6 === 5) await sleep(0);          // 讓畫面有機會更新
  }
  results.sort((a, b) => b.score - a.score);
  const sig = r => r.list.map(f => `${f.id}:${Math.round(f.x / 40)},${Math.round(f.y / 40)},${f.rot}`).sort().join('|');
  const picked = [], seen = new Set();
  for (const r of results) { const k = sig(r); if (seen.has(k)) continue; seen.add(k); picked.push(r); if (picked.length === 3) break; }
  return picked;
}

/* ---------- 介面 ---------- */
let PLANS = [];
async function runArrange() {
  if (S.furn.length < 2) { toast('先把想放的家具都加進房間（至少 2 件），再按「幫我排」', 'bad'); return; }
  const btn = $('#autoArrange');
  setBusy(btn, true);
  $('#plans').innerHTML = '<p class="note">正在試各種擺法…</p>';
  await sleep(30);
  try {
    PLANS = await arrangeOptions();
    // 每個方案拍一張 3D 縮圖（暫時換成那個方案的家具，拍完換回來）
    const keep = S.furn, keepSel = S.selected;
    for (const p of PLANS) {
      p.thumb = null;
      if (window.Room3D?.ok) {
        S.furn = p.list; S.selected = null;
        Room3D.update(analyze());
        try { p.thumb = (await Room3D.snapshot({ width: 360 })).dataUrl; } catch { p.thumb = null; }
      }
    }
    S.furn = keep; S.selected = keepSel;
    window.Room3D?.update(analyze());
    renderPlans();
  } finally {
    setBusy(btn, false);
  }
}

function renderPlans() {
  $('#plans').innerHTML = PLANS.map((p, i) => `
    <div class="plan-card">
      ${p.thumb ? `<img src="${p.thumb}" alt="方案 ${'ABC'[i]} 的 3D 縮圖">` : ''}
      <div class="plan-info">
        <b>方案 ${'ABC'[i]}</b>
        <span class="${p.issues ? 'bad' : 'ok'}">${p.issues ? `還有 ${p.issues} 個問題` : '檢查都通過'}・可走動 ${p.walk.toFixed(1)} m²</span>
        ${p.missing.length ? `<span class="bad">放不下：${p.missing.map(esc).join('、')}</span>` : ''}
        <button class="btn small-btn" data-plan="${i}">用這個擺法</button>
      </div>
    </div>`).join('') + (PLANS.length ? '<p class="note">套用後不喜歡，可以按 ↶ 復原回原本的擺法。</p>' : '');
}

function applyPlan(i) {
  const p = PLANS[i]; if (!p) return;
  S.furn = p.list.map(f => ({ ...f }));
  S.selected = null;
  refresh();
  toast(`已套用方案 ${'ABC'[i]}，可以再拖曳微調`);
}

function bindArrange() {
  $('#autoArrange').onclick = runArrange;
  $('#plans').addEventListener('click', e => { const b = e.target.closest('[data-plan]'); if (b) applyPlan(+b.dataset.plan); });
}
