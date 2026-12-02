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
  if (/單椅|扶手椅|休閒椅|沙發椅/.test(n)) return 'armchair';
  if (/椅|凳/.test(n)) return 'chair';
  if (/電視櫃/.test(n)) return 'tvstand';
  if (/電視/.test(n)) return 'tv';
  if (/鏡/.test(n)) return 'mirror';
  if (/冷氣/.test(n)) return 'ac';
  if (/層板/.test(n) || (z > 0 && f.h <= 8)) return 'wallshelf';
  if (/書櫃|書架|層架|開放櫃/.test(n)) return 'bookshelf';
  if (/邊桌|小桌/.test(n)) return 'sidetable';
  if (/茶几/.test(n)) return 'coffee';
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
const KIND_ORDER = { bed: 0, wardrobe: 1, sofa: 2, bookshelf: 3, desk: 4, vanity: 4, table: 4, tvstand: 5, cabinet: 6, mirror: 7, generic: 7, plant: 8, coffee: 8.6, nightstand: 9, chair: 9.4, armchair: 9.5, sidetable: 9.6, lamp: 9.8, tv: 10, wallshelf: 10, ac: 10, rug: 11 };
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

/* 使用空間：家具正面要留給人用的地方（開衣櫃門、坐書桌、坐沙發放腳…）
   這塊地方不能被其他家具佔住；例外是本來就該在那裡的（書桌前的椅子、沙發前的茶几） */
const CLEAR = { wardrobe: 60, desk: 60, vanity: 55, bookshelf: 40, tvstand: 35, cabinet: 45, sofa: 40, nightstand: 20, table: 55 };
const ALLOW_FRONT = { desk: ['chair'], vanity: ['chair'], table: ['chair'], sofa: ['coffee', 'chair'], tvstand: [] };
function frontZone(f, depth) {
  const r = rectOf(f), d = frontDir(f);
  if (d.y === 1) return { x: r.x, y: r.y + r.h, w: r.w, h: depth };
  if (d.y === -1) return { x: r.x, y: r.y - depth, w: r.w, h: depth };
  if (d.x === 1) return { x: r.x + r.w, y: r.y, w: depth, h: r.h };
  return { x: r.x - depth, y: r.y, w: depth, h: r.h };
}
const onFloor = f => !isFlat(f) && !isHanging(f);
// 佔到別人的使用空間、或自己的使用空間被佔住，扣分（依重疊比例）
function clearancePenalty(t, kind, placed) {
  if (!onFloor(t)) return 0;
  const r = rectOf(t);
  let p = 0;
  if (CLEAR[kind]) {
    const z = frontZone(t, CLEAR[kind]), za = Math.max(1, z.w * z.h);
    placed.forEach(o => { if (onFloor(o) && !(ALLOW_FRONT[kind] || []).includes(o._kind)) p += (overlapArea(z, rectOf(o)) / za) * 10; });
  }
  placed.forEach(o => {
    if (!CLEAR[o._kind] || !onFloor(o) || (ALLOW_FRONT[o._kind] || []).includes(kind)) return;
    const z = frontZone(o, CLEAR[o._kind]);
    p += (overlapArea(z, r) / Math.max(1, z.w * z.h)) * 10;
  });
  return p;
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
  if (!['rug', 'coffee', 'chair', 'table'].includes(kind) && !isHanging(t)) {
    const zone = { x: W * 0.3, y: L * 0.3, w: W * 0.4, h: L * 0.4 };
    s -= (overlapArea(r, zone) / Math.max(1, r.w * r.h)) * 5;
  }
  // 門口附近（進門的那一塊）不要放東西
  if (!isHanging(t) && kind !== 'rug') S.doors.forEach(d => { const e = doorEntry(d); if (dist(e, c) < Math.max(r.w, r.h) / 2 + 70) s -= 4; });
  // 使用空間（衣櫃門前、書桌前、沙發前…）要留出來
  s -= clearancePenalty(t, kind, placed);
  // 牆上的東西不要裝在床的正上方（電視、吊櫃、冷氣會壓迫、也有掉落的危險）
  if (isHanging(t) && placed.some(o => o._kind === 'bed' && overlap(rectOf(o), r))) s -= kind === 'wallshelf' ? 5 : 12;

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
    case 'chair': {
      const desk = nearest(['desk', 'vanity', 'table']);
      if (desk && desk._kind === 'table') {   // 餐桌：椅子分散在四邊
        const tr = rectOf(desk), tc = centerOf(tr), k = Math.min(r.w, r.h) / 2 - 8;
        const spots = [{ x: tc.x, y: tr.y - k }, { x: tc.x, y: tr.y + tr.h + k }, { x: tr.x - k, y: tc.y }, { x: tr.x + tr.w + k, y: tc.y }];
        s += 12 - Math.min(...spots.map(q => dist(q, c))) / 6;
      } else if (desk) {       // 書桌、梳妝台的正前方
        const fp = frontPoint(desk), d = frontDir(desk);
        pull({ x: fp.x + d.x * (Math.min(r.w, r.h) / 2 - 8), y: fp.y + d.y * (Math.min(r.w, r.h) / 2 - 8) }, 12, 6);
      }
      break;
    }
    case 'armchair': {
      const sofa = nearest(['sofa']), ct = nearest(['coffee']);
      if (sofa || ct) {        // 客廳：放在茶几或沙發旁邊，圍成一個聊天的角落
        let spots = [];
        if (ct) {                // 茶几旁邊（和沙發同一個方向的兩側）
          const cr = rectOf(ct), cc = centerOf(cr), sd = frontDir(sofa || ct);
          spots = sd.y ? [{ x: cr.x - 25 - r.w / 2, y: cc.y }, { x: cr.x + cr.w + 25 + r.w / 2, y: cc.y }]
            : [{ x: cc.x, y: cr.y - 25 - r.h / 2 }, { x: cc.x, y: cr.y + cr.h + 25 + r.h / 2 }];
        } else if (sofa) {       // 沒有茶几：放在沙發斜前方
          const sr = rectOf(sofa), fp = frontPoint(sofa), d = frontDir(sofa), off = 60 + Math.max(r.w, r.h) / 2;
          spots = d.y ? [{ x: sr.x - r.w / 2, y: fp.y + d.y * off }, { x: sr.x + sr.w + r.w / 2, y: fp.y + d.y * off }]
            : [{ x: fp.x + d.x * off, y: sr.y - r.h / 2 }, { x: fp.x + d.x * off, y: sr.y + sr.h + r.h / 2 }];
        }
        if (spots.length) s += 16 - Math.min(...spots.map(q => dist(q, c))) / 6;
      } else {                 // 臥室、書房的閱讀角：角落、靠窗、離床遠一點
        if (touch >= 2) s += 7;
        S.windows.forEach(w => { if (overlapArea(r, zoneOf(w, 120)) > 0) s += 4; });
        placed.forEach(o => { if (o._kind === 'bed' && dist(centerOf(rectOf(o)), c) < 150) s -= 3; });
      }
      break;
    }
    case 'sidetable': case 'lamp': {   // 休息角落：邊桌、落地燈放在單椅兩側（沒有單椅就放沙發旁）
      const seat = nearest(['armchair']) || nearest(['sofa']);
      if (seat) {
        const sr = rectOf(seat), sc = centerOf(sr), d = frontDir(seat), g = 4;
        const spots = d.y ? [{ x: sr.x - g - r.w / 2, y: sc.y }, { x: sr.x + sr.w + g + r.w / 2, y: sc.y }]
          : [{ x: sc.x, y: sr.y - g - r.h / 2 }, { x: sc.x, y: sr.y + sr.h + g + r.h / 2 }];
        s += 16 - Math.min(...spots.map(q => dist(q, c))) / 5;
      }
      break;
    }
    case 'coffee': {         // 沙發前面 40 cm，長邊和沙發平行
      const sofa = nearest(['sofa']) || nearest(['bed']);
      if (sofa) {
        const fp = frontPoint(sofa), d = frontDir(sofa);
        pull({ x: fp.x + d.x * (40 + r.w / 2), y: fp.y + d.y * (40 + r.h / 2) }, 12, 6);
        const sr = rectOf(sofa), sofaLongX = sr.w >= sr.h, mineLongX = r.w >= r.h;
        if (sofaLongX === mineLongX) s += 4;
      }
      break;
    }
    case 'tvstand': case 'tv': {   // 在沙發（沒有沙發就是床）對面的牆，而且正面朝著它
      const seat = nearest(['sofa']) || nearest(['bed']);
      const stand = kind === 'tv' ? nearest(['tvstand']) : null;
      if (stand) {                 // 壁掛電視：裝在電視櫃正上方
        const sr = rectOf(stand);
        s += overlap(sr, r) ? 16 - Math.abs(centerOf(sr).x - c.x) / 10 - Math.abs(centerOf(sr).y - c.y) / 10 : -6;
      } else if (seat) {
        const sc = centerOf(rectOf(seat)), d = frontDir(seat);
        const target = d.y ? { x: sc.x, y: d.y === 1 ? L - r.h / 2 : r.h / 2 } : { x: d.x === 1 ? W - r.w / 2 : r.w / 2, y: sc.y };
        pull(target, 12, 10);
        // 電視的正面要朝著座位，距離至少 150 cm 才看得舒服
        const fd = frontDir(t), v = { x: sc.x - c.x, y: sc.y - c.y }, len = Math.hypot(v.x, v.y) || 1;
        s += (fd.x * v.x + fd.y * v.y) / len > 0.6 ? 4 : -8;
        if (len < 150) s -= 4;
      }
      break;
    }
    case 'rug': {            // 沙發和茶几下面；沒有的話放在房間空著的地方
      const anchor = t.name === '小地毯' ? nearest(['armchair']) : nearest(['coffee']) || nearest(['sofa']) || nearest(['bed']);
      if (anchor) {
        const ar = rectOf(anchor), fp = frontPoint(anchor), d = frontDir(anchor), off = anchor._kind === 'armchair' ? 25 : 60;
        pull(anchor._kind === 'coffee' ? centerOf(ar) : { x: fp.x + d.x * off, y: fp.y + d.y * off }, anchor._kind === 'armchair' ? 14 : 10, anchor._kind === 'armchair' ? 5 : 8);
      }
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
        if (placed.some(o => ['desk', 'tvstand', 'vanity', 'bookshelf'].includes(o._kind) && overlap(rectOf(o), r))) s += 6;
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
// 所有放得下的位置，依分數由高到低
function spotCandidates(f, kind, placed, rand, strict = true) {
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
  if (!cands.length && strict) return spotCandidates(f, kind, placed, rand, false);
  return cands.sort((a, b) => b.s - a.s);
}
function bestSpot(f, kind, placed, rand, strict = true) {
  const cands = spotCandidates(f, kind, placed, rand, strict);
  if (!cands.length) return null;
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

/* ---------- 幫我挑家具：依房間類型、大小、風格，從 IKEA 真實商品挑一組 ----------
   必要的先挑；總佔地超過房間 45% 就不再加（非必要的先放棄），所以一定排得下 */
const PACKAGES = {
  bedroom: [['bed', 1, 1], ['nightstand', 1, 1], ['wardrobe', 1, 1], ['desk', 1, 0], ['chair', 1, 0], ['nightstand', 1, 0], ['rug', 1, 0], ['wallshelf', 1, 0]],
  studio:  [['bed', 1, 1], ['wardrobe', 1, 1], ['desk', 1, 1], ['chair', 1, 1], ['nightstand', 1, 0], ['sofa', 1, 0], ['tvstand', 1, 0], ['rug', 1, 0], ['wallshelf', 1, 0]],
  living:  [['sofa', 1, 1], ['coffee', 1, 1], ['tvstand', 1, 1], ['rug', 1, 0], ['bookshelf', 1, 0], ['armchair', 1, 0], ['cabinet', 1, 0]],
  study:   [['desk', 1, 1], ['chair', 1, 1], ['bookshelf', 1, 1], ['wallshelf', 1, 0], ['bookshelf', 1, 0], ['armchair', 1, 0], ['rug', 1, 0]],
  kids:    [['bed', 1, 1], ['wardrobe', 1, 1], ['desk', 1, 1], ['chair', 1, 1], ['bookshelf', 1, 0], ['nightstand', 1, 0], ['rug', 1, 0]],
  dining:  [['table', 1, 1], ['chair', 4, 1], ['cabinet', 1, 0], ['rug', 1, 0]],
};
const ZH_NAME = { bed: '單人床', nightstand: '床頭櫃', wardrobe: '衣櫃', desk: '書桌', chair: '椅子', rug: '地毯', wallshelf: '牆面層板',
  sofa: '雙人沙發', coffee: '茶几', tvstand: '電視櫃', bookshelf: '書櫃', armchair: '單椅', table: '餐桌', cabinet: '收納櫃' };
const FALLBACK = { bed: [90, 200, 45], nightstand: [40, 40, 50], wardrobe: [100, 60, 200], desk: [110, 60, 75], chair: [45, 50, 85], rug: [133, 195, 1],
  wallshelf: [80, 25, 20], sofa: [160, 85, 80], coffee: [90, 50, 45], tvstand: [150, 40, 50], bookshelf: [80, 30, 180], armchair: [70, 75, 85], table: [105, 105, 75], cabinet: [90, 40, 90], sidetable: [40, 40, 50], lamp: [35, 35, 150], smallrug: [100, 150, 1] };

function pickProduct(kind, opts) {
  const { W, L, H } = S.room, area = W * L, small = area < 110000;     // 11 m² 以下算小房間
  const ck = kind === 'sidetable' ? 'coffee' : kind === 'smallrug' ? 'rug' : kind;     // 邊桌從茶几/邊桌類找，小地毯從地毯類找
  let pool = (typeof CATALOG !== 'undefined' ? CATALOG.items : []).filter(p => p.kind === ck && p.w <= Math.max(W, L) && p.d <= Math.min(W, L) && p.h <= H - 5);
  if (kind === 'bed') pool = pool.filter(p => opts.double ? p.w >= 140 : p.w <= 110);
  if (kind === 'chair' && opts.dining) pool = pool.filter(p => p.h <= 95);
  if (kind === 'wallshelf') pool = pool.filter(p => p.h <= H - 160);
  // 每種家具的合理範圍（寬、高），排除太小的邊桌、太大的整面收納牆
  const RANGE = { desk: [80, 160], wardrobe: [75, 160], bookshelf: [40, 120], nightstand: [35, 60], sofa: [140, 230], coffee: [60, 120],
    tvstand: [100, 200], table: [70, 160], cabinet: [60, 160], wallshelf: [50, 120], rug: [100, 250], chair: [38, 80], armchair: [55, 95], bed: [85, 200], sidetable: [30, 60], smallrug: [60, 140] };
  const [lo, hi] = RANGE[kind] || [0, 999];
  pool = pool.filter(p => p.w >= lo && p.w <= hi && !(kind === 'bookshelf' && p.h < 100) && !(kind === 'wallshelf' && p.d < 15));
  if (!pool.length) return null;
  // 以一般常見尺寸為目標（小房間縮小一點），找最接近的；符合風格的優先；差不多時挑便宜的
  const [tw, td] = FALLBACK[kind], k = small ? 0.9 : 1.05;
  const rel = (a, b) => Math.abs(a - b) / b;
  const score = p => rel(p.w, tw * k) + rel(p.d, td * k) - (p.styles.includes(styleIdx) ? 0.6 : 0) + p.price / 100000;
  return pool.slice().sort((a, b) => score(a) - score(b))[0];
}

function pickFurniture(roomType, keepExisting) {
  const { W, L, H } = S.room, area = W * L;
  const pkg = PACKAGES[roomType] || PACKAGES.bedroom;
  const kept = keepExisting ? S.furn.map(f => ({ ...f })) : [];
  const keptKinds = kept.map(furnKind);
  const footprint = list => list.filter(blocksWalk).reduce((s, f) => s + f.w * f.d, 0);
  const double = area >= 120000 && Math.min(W, L) >= 300 && roomType !== 'kids';
  const items = [...kept], skipped = [];
  let id = Math.max(nextId, ...S.furn.map(f => f.id + 1));
  for (const [kind, n, must] of pkg) {
    for (let k = 0; k < n; k++) {
      // 保留現有家具時，已經有的種類就不再加（兩個床頭櫃、四張餐椅這種例外）
      const have = items.filter(f => (f._pk || furnKind(f)) === kind).length;
      const wantCount = pkg.filter(([kk]) => kk === kind).reduce((s, [, nn]) => s + nn, 0);
      if (have >= wantCount) break;
      const p = pickProduct(kind, { double, dining: roomType === 'dining' });
      const [w, d, h] = p ? [p.w, p.d, p.h] : FALLBACK[kind];
      const name = kind === 'bed' ? (w >= 140 ? '雙人床' : '單人床') : ZH_NAME[kind];
      const z = kind === 'wallshelf' ? Math.min(150, H - h - 10) : 0;
      const f = { id: id++, name, w, d, h, z, x: 0, y: 0, rot: 0, _pk: kind, ...(p ? { pid: p.url } : {}) };
      if (footprint([...items, f]) > area * 0.45) { skipped.push(name); if (must) continue; else break; }
      items.push(f);
    }
  }
  items.forEach(f => delete f._pk);
  nextId = Math.max(nextId, id);
  return { items, skipped, added: items.length - kept.length };
}

/* 排很多次，挑出最好的 3 種（位置太像的算同一種） */
async function arrangeOptions(tries = 36, items = S.furn.map(f => ({ ...f }))) {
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
let PLANS = [], PLAN_NOTE = '';
async function runArrange() {
  if (S.furn.length < 2) { toast('先把想放的家具都加進房間（至少 2 件），或用上面的「幫我挑家具＋排好」', 'bad'); return; }
  PLAN_NOTE = '';
  await makePlans($('#autoArrange'), S.furn.map(f => ({ ...f })));
}
// 幫我挑家具＋排好：先依房間類型挑一組真實商品，再一起排
async function runPickAndArrange() {
  const type = $('#pickRoom').value, keep = $('#pickKeep').checked;
  const { items, skipped, added } = pickFurniture(type, keep);
  if (!added) { toast('房間裡已經有這類房間需要的家具了，直接按「只重排現有的」就好'); return; }
  const rt = ROOM_TYPES.find(t => t.id === type)?.zh || '';
  PLAN_NOTE = `依${rt}和「${STYLES[styleIdx].zh}」風格挑了 ${added} 件 IKEA 家具` + (skipped.length ? `；房間不夠大，先不放：${[...new Set(skipped)].join('、')}` : '') + '。';
  await makePlans($('#pickArrange'), items);
}
async function makePlans(btn, items) {
  setBusy(btn, true);
  $('#plans').innerHTML = '<p class="note">正在試各種擺法…</p>';
  await sleep(30);
  try {
    PLANS = await arrangeOptions(36, items);
    // 每個方案拍一張 3D 縮圖（暫時換成那個方案的家具；拍的時候畫面暫停，不會閃）
    const keep = S.furn, keepSel = S.selected;
    window.Room3D?.setHold?.(true);
    for (const p of PLANS) {
      p.thumb = null;
      if (window.Room3D?.ok) {
        S.furn = p.list; S.selected = null;
        Room3D.update(analyze());
        try { p.thumb = (await Room3D.snapshot({ width: 360 })).dataUrl; } catch { p.thumb = null; }
      }
    }
    S.furn = keep; S.selected = keepSel;
    // 直接套用最好的方案 A（原本的擺法可以按 ↶ 復原），右邊可以換 B、C
    if (PLANS.length) applyPlan(0, true);
    else { window.Room3D?.update(analyze()); renderPlans(); }
  } finally {
    window.Room3D?.setHold?.(false);
    setBusy(btn, false);
  }
}

function renderPlans() {
  $('#plans').innerHTML = (PLAN_NOTE ? `<p class="note plan-note">${esc(PLAN_NOTE)}</p>` : '') + PLANS.map((p, i) => `
    <div class="plan-card">
      ${p.thumb ? `<img src="${p.thumb}" alt="方案 ${'ABC'[i]} 的 3D 縮圖">` : ''}
      <div class="plan-info">
        <b>方案 ${'ABC'[i]}</b>
        <span class="${p.issues ? 'bad' : 'ok'}">${p.issues ? `還有 ${p.issues} 個問題` : '檢查都通過'}・可走動 ${p.walk.toFixed(1)} m²</span>
        ${p.missing.length ? `<span class="bad">放不下：${p.missing.map(esc).join('、')}</span>` : ''}
        ${i === PLAN_CUR ? '<span class="cur-tag">✓ 目前套用中</span>' : `<button class="btn small-btn" data-plan="${i}">換成這個</button>`}
      </div>
    </div>`).join('') + (PLANS.length ? '<p class="note">已經幫你套用了方案 A，可以點上面換成 B、C，或直接在 3D 裡拖曳微調。想回到原本的擺法，按 ↶ 復原。</p>' : '');
}

let PLAN_CUR = -1;
function applyPlan(i, auto = false) {
  const p = PLANS[i]; if (!p) return;
  S.furn = p.list.map(f => ({ ...f }));
  S.selected = null;
  PLAN_CUR = i;
  refresh();
  renderPlans();
  toast(auto ? `排好了！已套用方案 A（共 ${PLANS.length} 種，右邊可以換）` : `已換成方案 ${'ABC'[i]}，可以再拖曳微調`);
}

/* ---------- 依需求加家具：保留目前的擺法，只在剩下的空間加 ----------
   每加一件都檢查：不撞、不擋門窗、不讓房間多出問題，否則就跳過 */
const NEED_WORDS = [
  ['storage', /收納|櫃|置物|東西很多|放東西|儲物/],
  ['work', /書桌|工作|讀書|念書|唸書|辦公|電腦/],
  ['relax', /休息|放鬆|看書角|閱讀|沙發|單椅|躺/],
];
const needsOf = text => NEED_WORDS.filter(([, re]) => re.test(text)).map(([k]) => k);
// 每種需求要加的東西（依序嘗試）：[種類, 名稱, 離地高度]
const NEED_ITEMS = {
  storage: [['wallshelf', '吊櫃', 160], ['wallshelf', '牆面層板', 150], ['bookshelf', '書櫃', 0], ['cabinet', '收納櫃', 0], ['nightstand', '床頭櫃', 0], ['wallshelf', '牆面層板', 150]],
  work: [['desk', '書桌', 0], ['chair', '椅子', 0], ['wallshelf', '牆面層板', 150]],
  // 休息角落是一整組：單椅＋邊桌＋落地燈＋小地毯
  relax: [['armchair', '單椅', 0], ['sidetable', '邊桌', 0], ['lamp', '落地燈', 0], ['smallrug', '小地毯', 0]],
};

function addForNeeds(needs) {
  const { W, L, H } = S.room, area = W * L, before = countIssues(analyze());
  const placed = S.furn.map(f => ({ ...f, _kind: furnKind(f) }));
  const added = [], swapped = [];
  const rand = seeded(42);
  const footprint = list => list.filter(blocksWalk).reduce((s, f) => s + f.w * f.d, 0);
  const has = k => placed.some(o => o._kind === k);
  const ok = list => countIssues(analyze(list.map(({ _kind, ...f }) => f))) <= before;

  if (needs.includes('storage')) {
    // 床換成差不多大的收納床（附抽屜、床底收納盒）
    placed.filter(o => o._kind === 'bed').forEach(bed => {
      const pool = (typeof CATALOG !== 'undefined' ? CATALOG.items : []).filter(p => p.kind === 'bed' && /抽屜|收納/.test(p.desc));
      const cand = pool.map(p => ({ p, d: Math.abs(p.w - bed.w) + Math.abs(p.d - bed.d) - (p.styles.includes(styleIdx) ? 15 : 0) })).sort((a, b) => a.d - b.d)[0];
      if (!cand || Math.abs(cand.p.w - bed.w) > 40) return;
      const old = { w: bed.w, d: bed.d, x: bed.x, y: bed.y, pid: bed.pid };   // 換不進去要整個還原（包含位置）
      bed.w = cand.p.w; bed.d = cand.p.d; bed.pid = cand.p.url;
      const r = rectOf(bed);
      bed.x = Math.min(Math.max(0, bed.x), W - r.w); bed.y = Math.min(Math.max(0, bed.y), L - r.h);
      if (placed.some(o => o.id !== bed.id && collide(bed, o)) || !ok(placed)) Object.assign(bed, old);
      else swapped.push(`${bed.name}換成 IKEA ${cand.p.series} 收納床`);
    });
  }
  let id = Math.max(nextId, ...placed.map(f => f.id + 1));
  for (const need of needs) {
    for (const [kind, name, z] of NEED_ITEMS[need]) {
      if (need === 'work' && kind === 'desk' && has('desk')) continue;
      if (need === 'work' && kind === 'chair' && placed.some(o => o._kind === 'chair' && o.name === '椅子')) continue;
      if ((kind === 'rug' || kind === 'smallrug') && has('rug')) continue;
      if (kind === 'armchair' && placed.some(o => o.name === '單椅')) continue;
      if (kind === 'nightstand' && placed.filter(o => o._kind === 'nightstand').length >= 2) continue;
      if (need === 'relax' && kind !== 'armchair' && !placed.some(o => o._kind === 'armchair')) continue;
      const p = pickProduct(kind, {}), [w, d, h] = p ? [p.w, p.d, p.h] : FALLBACK[kind];
      const f = { id: id, name, w, d, h, z: z ? Math.min(z, H - h - 10) : 0, x: 0, y: 0, rot: 0, ...(p ? { pid: p.url } : {}) };
      if (!isHanging(f) && footprint([...placed, f]) > area * 0.5) continue;
      // 依分數從高到低試，第一個不會讓房間多出問題的位置就用它
      let t = null;
      for (const c of spotCandidates(f, furnKind(f), placed, rand).slice(0, 25)) {
        const cand = { ...c.t, _kind: furnKind(f) };
        if (ok([...placed, cand])) { t = cand; break; }
      }
      if (!t) continue;
      placed.push(t); added.push(name); id++;
    }
  }
  nextId = Math.max(nextId, id);
  if (!added.length && !swapped.length) return { added, swapped };
  S.furn = placed.map(({ _kind, ...f }) => f);
  S.selected = null;
  refresh();
  return { added, swapped };
}

function runNeeds(text) {
  const needs = needsOf(text);
  if (!needs.length) { toast('看不懂這個需求，可以試試「多一點收納」「要有工作區」「要有休息角落」', 'bad'); return; }
  const { added, swapped } = addForNeeds(needs);
  const parts = [...swapped, ...(added.length ? [`加了 ${added.join('、')}`] : [])];
  const msg = parts.length ? `依「${text}」：${parts.join('；')}。原本的擺法沒動，不喜歡可以按 ↶ 復原。` : `依「${text}」找不到不擋路、不撞到的位置可以再加了，房間可能已經太滿。`;
  $('#needResult').textContent = msg;
  toast(parts.length ? '已依需求加好家具' : '房間沒有空間再加了', parts.length ? '' : 'bad');
}

function bindArrange() {
  $('#needGo').onclick = () => runNeeds($('#needText').value.trim());
  $('#needChips').onclick = e => { const b = e.target.closest('[data-need]'); if (b) { $('#needText').value = b.dataset.need; runNeeds(b.dataset.need); } };
  $('#needText').addEventListener('keydown', e => { if (e.key === 'Enter') runNeeds($('#needText').value.trim()); });
  $('#autoArrange').onclick = runArrange;
  $('#pickArrange').onclick = runPickAndArrange;
  $('#pickRoom').innerHTML = ROOM_TYPES.map(t => `<option value="${t.id}">${t.zh}</option>`).join('');
  $('#plans').addEventListener('click', e => { const b = e.target.closest('[data-plan]'); if (b) applyPlan(+b.dataset.plan); });
}
