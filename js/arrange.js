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
  if (f.fixed) return 'structure';         // 房間結構（柱子、缺角）
  const n = f.name, z = zOf(f);
  if (isFlat(f) || /地毯|地墊/.test(n)) return 'rug';
  if (/床頭櫃/.test(n)) return 'nightstand';
  if (/抽屜櫃|文件櫃/.test(n)) return 'drawer';
  if (/床/.test(n)) return 'bed';
  if (/單人沙發|單椅|扶手椅|休閒椅|沙發椅/.test(n)) return 'armchair';
  if (/沙發/.test(n)) return 'sofa';
  if (/椅|凳/.test(n)) return 'chair';
  if (/電視櫃/.test(n)) return 'tvstand';
  if (/電視/.test(n)) return 'tv';
  if (/鏡/.test(n)) return 'mirror';
  if (/冷氣/.test(n)) return 'ac';
  if (/層板/.test(n) || (z > 0 && f.h <= 8)) return 'wallshelf';
  if (/書櫃|書架|層架|開放櫃|三層櫃/.test(n)) return 'bookshelf';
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
const KIND_ORDER = { bed: 0, wardrobe: 1, sofa: 2, bookshelf: 3, desk: 4, vanity: 4, table: 4, tvstand: 5, cabinet: 6, mirror: 7, generic: 7, plant: 8, coffee: 8.6, nightstand: 9, drawer: 9.2, chair: 9.4, armchair: 9.5, sidetable: 9.6, lamp: 9.8, tv: 10, wallshelf: 10, ac: 10, rug: 11 };
const MUST_WALL = new Set(['wardrobe', 'bookshelf', 'cabinet', 'drawer', 'tvstand', 'sofa', 'armchair', 'desk']);
const WALL_LOVER = new Set(['drawer', 'bed', 'wardrobe', 'bookshelf', 'desk', 'vanity', 'tvstand', 'cabinet', 'mirror', 'sofa', 'nightstand', 'tv', 'wallshelf', 'ac', 'lamp', 'plant']);

const seeded = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const centerOf = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const overlapArea = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// 家具的「正面」朝哪邊：朝房間中央（和 3D 模型的朝向一致）。回傳單位向量
// 使用者自己轉過的（f.face）：照他轉的方向，不管放在哪裡
const faceOf = f => (f.face && (f.rot ? f.face.x : f.face.y) ? (f.rot ? { x: Math.sign(f.face.x), y: 0 } : { x: 0, y: Math.sign(f.face.y) }) : null);
function frontDir(f) {
  const fixed = faceOf(f); if (fixed) return fixed;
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

/* ---------- 因地制宜：尺寸要配合房間和位置 ---------- */
// 每種家具佔房間面積的「合適比例」：大房間配大沙發、小房間配小的
const SIZE_PROP = { sofa: 0.075, armchair: 0.04, coffee: 0.025, tvstand: 0.03, wardrobe: 0.045, bookshelf: 0.02, cabinet: 0.03, desk: 0.045, table: 0.06, rug: 0.13, bed: 0.12 };
const SIZE_RANGE = { desk: [80, 160], wardrobe: [75, 160], bookshelf: [40, 120], nightstand: [35, 60], sofa: [140, 230], coffee: [60, 120], tvstand: [100, 200],
  table: [70, 160], cabinet: [60, 160], rug: [100, 250], armchair: [55, 95], bed: [85, 200], sidetable: [30, 60], drawer: [30, 60] };
const ALT_CK = { sofa: 'sofa', armchair: 'armchair', coffee: 'coffee', tvstand: 'tvstand', wardrobe: 'wardrobe', bookshelf: 'bookshelf', cabinet: 'cabinet',
  desk: 'desk', rug: 'rug', table: 'table', nightstand: 'nightstand', drawer: 'nightstand', sidetable: 'coffee', bed: 'bed' };
const longSide = r => Math.max(r.w, r.h);

/* 一件家具可以換成的尺寸：只有「系統挑的 IKEA 商品、尺寸沒被使用者改過」才會換，
   使用者自己放、自己改過尺寸的家具不動 */
function altsFor(f) {
  if (!f.pid || f.fixed || isHanging(f) || typeof CATALOG === 'undefined') return [f];
  const kind = furnKind(f), ck = ALT_CK[kind];
  const cur = CATALOG.items.find(p => p.url === f.pid);
  if (!ck || !cur || !((cur.w === f.w && cur.d === f.d) || (cur.w === f.d && cur.d === f.w))) return [f];
  const { W, L, H } = S.room, [lo, hi] = SIZE_RANGE[kind] || [0, 999];
  let pool = CATALOG.items.filter(p => p.kind === ck && p.url !== f.pid && p.w >= lo && p.w <= hi && p.w <= Math.max(W, L) && p.d <= Math.min(W, L) && p.h <= H - 5);
  if (kind === 'bed') pool = pool.filter(p => Math.abs(p.w - f.w) <= 30);          // 單人床還是單人床
  if (kind === 'drawer') pool = pool.filter(p => /抽屜/.test(p.desc));
  if (kind === 'bookshelf') pool = pool.filter(p => p.h >= 100);
  const st = pool.filter(p => styleOkFor(p));
  if (st.length >= 2) pool = st;                                                // 符合風格的優先
  pool.sort((a, b) => a.w * a.d - b.w * b.d);
  const picks = pool.length <= 3 ? pool : [pool[0], pool[Math.floor(pool.length / 2)], pool[pool.length - 1]];
  return [f, ...picks.map(p => ({ ...f, w: p.w, d: p.d, h: kind === 'rug' ? f.h : p.h, pid: p.url }))];
}

function fitScore(t, kind, placed) {
  const r = rectOf(t), { W, L } = S.room;
  let s = 0;
  // 1. 和房間大小相配
  const prop = SIZE_PROP[kind];
  if (prop) {
    const k = (r.w * r.h) / (W * L) / prop;          // 1 = 剛好；> 1 太大；< 1 太小
    s -= k > 1 ? Math.min(7, (k - 1) * 5) : Math.min(3, (1 - k) * 2.5);   // 太大比太小更扣分（小房間不要塞大沙發）
  }
  // 2. 靠牆的家具：左右兩邊剛好貼齊牆或其他家具最好；留下 1～35 cm 的縫是沒用的死角
  const wall = backWallOf(t);
  if (wall && !isFlat(t)) {
    const alongX = wall === 'top' || wall === 'bottom';
    const lo = alongX ? r.x : r.y, hi = alongX ? r.x + r.w : r.y + r.h, size = alongX ? W : L;
    let gL = lo, gR = size - hi;
    placed.forEach(o => {
      if (isFlat(o) || isHanging(o)) return;
      const q = rectOf(o);
      const sameBand = alongX ? (q.y < r.y + r.h && q.y + q.h > r.y) : (q.x < r.x + r.w && q.x + q.w > r.x);
      if (!sameBand) return;
      const qlo = alongX ? q.x : q.y, qhi = alongX ? q.x + q.w : q.y + q.h;
      if (qhi <= lo + 0.5) gL = Math.min(gL, lo - qhi);
      if (qlo >= hi - 0.5) gR = Math.min(gR, qlo - hi);
    });
    // 同一面牆上的門也算邊界：家具剛好停在門邊不算死角
    S.doors.filter(d => d.wall === wall).forEach(d => {
      if (d.pos + d.width <= lo + 0.5) gL = Math.min(gL, lo - (d.pos + d.width));
      if (d.pos >= hi - 0.5) gR = Math.min(gR, d.pos - hi);
    });
    for (const g of [gL, gR]) { if (g <= 0.5) s += 0.6; else if (g < 35) s -= 2.5; }
  }
  // 3. 和相關的家具成比例
  const nearestK = k => placed.filter(o => o._kind === k).sort((a, b) => dist(centerOf(rectOf(a)), centerOf(r)) - dist(centerOf(rectOf(b)), centerOf(r)))[0];
  const sofa = nearestK('sofa');
  if (kind === 'coffee' && sofa) { const k = longSide(r) / longSide(rectOf(sofa)); s += k >= 0.45 && k <= 0.75 ? 3 : -2; }
  if (kind === 'tvstand' && sofa) { const k = longSide(r) / longSide(rectOf(sofa)); s += k >= 0.7 && k <= 1.3 ? 2 : -1; }
  if (kind === 'rug') { const ct = nearestK('coffee') || sofa; if (ct && longSide(r) >= longSide(rectOf(ct)) + 50) s += 2; }
  return s;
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
  s += fitScore(t, kind, placed);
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
    case 'drawer': {          // 書桌旁邊，背靠同一面牆
      const desk = nearest(['desk', 'vanity']);
      if (desk) {
        const dr = rectOf(desk), dc = centerOf(dr), d = frontDir(desk), g = 3;
        const spots = d.y ? [{ x: dr.x - g - r.w / 2, y: d.y === 1 ? dr.y + r.h / 2 : dr.y + dr.h - r.h / 2 }, { x: dr.x + dr.w + g + r.w / 2, y: d.y === 1 ? dr.y + r.h / 2 : dr.y + dr.h - r.h / 2 }]
          : [{ x: d.x === 1 ? dr.x + r.w / 2 : dr.x + dr.w - r.w / 2, y: dr.y - g - r.h / 2 }, { x: d.x === 1 ? dr.x + r.w / 2 : dr.x + dr.w - r.w / 2, y: dr.y + dr.h + g + r.h / 2 }];
        s += 16 - Math.min(...spots.map(q => dist(q, c))) / 5;
      }
      break;
    }
    case 'bookshelf': {       // 有書桌的話，書櫃靠近書桌（伸手拿得到書）
      const desk = nearest(['desk']);
      if (desk) { const dd = dist(centerOf(rectOf(desk)), c); s += dd < 200 ? 5 - dd / 60 : 0; }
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
    case 'plant': { if (touch >= 2) s += 8; break; }     // 盆栽放角落，不要擋在家具前面
    case 'ac': { if (placed.some(o => o._kind === 'wardrobe' && overlap(rectOf(o), r))) s -= 3; break; }
  }
  return s;
}

/* 一件家具：找最好的位置（加一點隨機，讓每次排出來不一樣） */
// 主角的位置限制：背靠哪面牆（wall），以及在那面牆的前半段還是後半段（half：a＝左／上、b＝右／下）
const halfOf = (t, wall) => { const c = centerOf(rectOf(t)); return (wall === 'top' || wall === 'bottom') ? (c.x < S.room.W / 2 ? 'a' : 'b') : (c.y < S.room.L / 2 ? 'a' : 'b'); };
const matchReq = (t, req) => backWallOf(t) === req.wall && (!req.half || halfOf(t, req.wall) === req.half);
// 家具背靠的是哪一面牆（沒靠牆回傳 null）
function backWallOf(t) {
  const r = rectOf(t), d = frontDir(t), { W, L } = S.room;
  if (d.y === 1 && r.y <= 0.5) return 'top';
  if (d.y === -1 && r.y + r.h >= L - 0.5) return 'bottom';
  if (d.x === 1 && r.x <= 0.5) return 'left';
  if (d.x === -1 && r.x + r.w >= W - 0.5) return 'right';
  return null;
}
// 所有放得下的位置，依分數由高到低；wallReq：指定要背靠哪一面牆（找不到就不限制）
function spotCandidates(f, kind, placed, rand, strict = true, wallReq = null) {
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
      if (wallReq && !matchReq(t, wallReq)) continue;
      // 衣櫃、書櫃、收納櫃、抽屜櫃、電視櫃：一定背靠牆，不要立在房間中間
      if (strict && MUST_WALL.has(kind) && !isHanging(t) && !backWallOf(t)) continue;
      cands.push({ t, s: spotScore(t, kind, placed) + rand() * 1.5 });
    }
  }
  if (!cands.length && wallReq) return spotCandidates(f, kind, placed, rand, strict, null);
  if (!cands.length && strict) return spotCandidates(f, kind, placed, rand, false);
  return cands.sort((a, b) => b.s - a.s);
}
function bestSpot(f, kind, placed, rand, strict = true, wallReq = null) {
  const cands = spotCandidates(f, kind, placed, rand, strict, wallReq);
  if (!cands.length) return null;
  // 從前幾名裡挑一個（前面的機率比較高）
  const k = Math.min(cands.length, 3), pickI = Math.floor(Math.pow(rand(), 2.2) * k);
  return { t: cands[pickI].t, s: cands[pickI].s };
}

function arrangeOnce(items, seed, anchor = null) {
  const rand = seeded(seed);
  const fixed = items.filter(f => f.fixed).map(f => ({ ...f, _kind: 'structure' }));   // 房間結構：原地不動
  const order = items.filter(f => !f.fixed).map(f => ({ ...f, _kind: furnKind(f) }))
    .sort((a, b) => (KIND_ORDER[a._kind] - KIND_ORDER[b._kind]) || (b.w * b.d - a.w * a.d) || (rand() - 0.5));
  // 同一組的順序偶爾對調，增加變化
  for (let i = 1; i < order.length; i++) if (KIND_ORDER[order[i]._kind] === KIND_ORDER[order[i - 1]._kind] && rand() < 0.3) [order[i], order[i - 1]] = [order[i - 1], order[i]];
  const placed = [...fixed], missing = [];
  let rel = 0;
  for (const f of order) {
    // 因地制宜：系統挑的家具有好幾種真實尺寸可以選，每種都試，挑最適合這個房間、這個位置的
    let spot = null;
    for (const alt of altsFor(f)) {
      const sp = bestSpot(alt, f._kind, placed, rand, true, anchor && f.id === anchor.id ? anchor : null);
      if (sp && (!spot || sp.s > spot.s)) spot = sp;
    }
    if (spot) { placed.push({ ...spot.t, _kind: f._kind }); rel += spot.s; } else missing.push(f.name);
  }
  const list = placed.map(({ _kind, ...f }) => f);
  const A = analyze(list), issues = countIssues(A);
  const score = -issues * 60 - missing.length * 200 + A.walkArea * 10 + rel * 0.6;
  const af = anchor && list.find(f => f.id === anchor.id);
  return { list, issues, walk: A.walkArea, missing, score, wall: af ? backWallOf(af) : null };
}
// 「門那面牆」「有窗的那面牆」比「上牆」好懂
function wallDesc(id) {
  const win = S.windows.some(o => o.wall === id), door = S.doors.some(o => o.wall === id);
  return win && door ? '有門窗的那面牆' : win ? '有窗的那面牆' : door ? '門那面牆' : { top: '上面的牆', bottom: '下面的牆', left: '左邊的牆', right: '右邊的牆' }[id];
}

/* ---------- 幫我挑家具：依房間類型、大小、風格，從 IKEA 真實商品挑一組 ----------
   必要的先挑；總佔地超過房間 45% 就不再加（非必要的先放棄），所以一定排得下 */
// 租屋常見的配置：床、衣櫃、書桌、椅子必備；空間夠才加其他的（都是落地家具，不用釘牆）
const PACKAGES = {
  yafang: [['bed', 1, 1], ['wardrobe', 1, 1], ['desk', 1, 1], ['chair', 1, 1], ['nightstand', 1, 0], ['drawer', 1, 0], ['bookshelf', 1, 0], ['rug', 1, 0]],
  studio: [['bed', 1, 1], ['wardrobe', 1, 1], ['desk', 1, 1], ['chair', 1, 1], ['nightstand', 1, 0], ['armchair', 1, 0], ['tvstand', 1, 0], ['bookshelf', 1, 0], ['rug', 1, 0]],
};
const ZH_NAME = { drawer: '抽屜櫃', bed: '單人床', nightstand: '床頭櫃', wardrobe: '衣櫃', desk: '書桌', chair: '椅子', rug: '地毯', wallshelf: '牆面層板',
  sofa: '雙人沙發', coffee: '茶几', tvstand: '電視櫃', bookshelf: '書櫃', armchair: '單人沙發', table: '餐桌', cabinet: '收納櫃' };
const FALLBACK = { bed: [90, 200, 45], nightstand: [40, 40, 50], wardrobe: [100, 60, 200], desk: [110, 60, 75], chair: [45, 50, 85], rug: [133, 195, 1],
  wallshelf: [80, 25, 20], sofa: [160, 85, 80], coffee: [90, 50, 45], tvstand: [150, 40, 50], bookshelf: [80, 30, 180], armchair: [80, 80, 80], table: [105, 105, 75], cabinet: [90, 40, 90], drawer: [40, 50, 60], sidetable: [40, 40, 50], lamp: [35, 35, 150], smallrug: [100, 150, 1] };

function pickProduct(kind, opts) {
  const { W, L, H } = S.room, area = W * L, small = area < 110000;     // 11 m² 以下算小房間
  const ck = { sidetable: 'coffee', smallrug: 'rug', drawer: 'nightstand' }[kind] || kind;     // 邊桌從茶几類找、小地毯從地毯類找、抽屜櫃從床頭櫃類找
  let pool = (typeof CATALOG !== 'undefined' ? CATALOG.items : []).filter(p => p.kind === ck && p.w <= Math.max(W, L) && p.d <= Math.min(W, L) && p.h <= H - 5);
  if (kind === 'bed') pool = pool.filter(p => opts.double ? p.w >= 140 : p.w <= 110);
  if (kind === 'drawer') pool = pool.filter(p => /抽屜/.test(p.desc));
  if (kind === 'chair' && opts.dining) pool = pool.filter(p => p.h <= 95);
  if (kind === 'wallshelf') pool = pool.filter(p => p.h <= H - 160);
  // 每種家具的合理範圍（寬、高），排除太小的邊桌、太大的整面收納牆
  const RANGE = { desk: [80, 160], wardrobe: [75, 160], bookshelf: [40, 120], nightstand: [35, 60], sofa: [140, 230], coffee: [60, 120],
    tvstand: [100, 200], table: [70, 160], cabinet: [60, 160], wallshelf: [50, 120], rug: [100, 250], chair: [38, 80], armchair: [55, 95], bed: [85, 200], sidetable: [30, 60], smallrug: [60, 140], drawer: [30, 60] };
  const [lo, hi] = RANGE[kind] || [0, 999];
  pool = pool.filter(p => p.w >= lo && p.w <= hi && !(kind === 'bookshelf' && p.h < 100) && !(kind === 'wallshelf' && p.d < 15));
  if (!pool.length) return null;
  // 以一般常見尺寸為目標（小房間縮小一點），找最接近的；符合風格的優先；差不多時挑便宜的
  const [tw, td] = FALLBACK[kind], k = small ? 0.9 : 1.05;
  const rel = (a, b) => Math.abs(a - b) / b;
  const score = p => rel(p.w, tw * k) + rel(p.d, td * k) - 0.8 * styleFit(p) + p.price / 25000;   // 小資：便宜的優先
  return pool.slice().sort((a, b) => score(a) - score(b))[0];
}

function pickFurniture(roomType, keepExisting) {
  const { W, L, H } = S.room, area = W * L;
  const pkg = PACKAGES[roomType] || PACKAGES.yafang;
  const kept = S.furn.filter(f => keepExisting || f.fixed || f.owned).map(f => ({ ...f }));   // 房間結構、房東附的一定保留
  const keptKinds = kept.map(furnKind);
  // 椅子會推進書桌下面，不算佔地
  const footprint = list => list.filter(f => blocksWalk(f) && (f._pk || furnKind(f)) !== 'chair').reduce((s, f) => s + f.w * f.d, 0);
  let mustSkipped = false;      // 必需的放不下了，就不要再加可有可無的（不會有床頭櫃、地毯卻沒椅子）
  const double = area >= 120000 && Math.min(W, L) >= 300 && roomType !== 'yafang';   // 雅房放單人床
  const items = [...kept], skipped = [];
  let id = Math.max(nextId, ...S.furn.map(f => f.id + 1));
  for (const [kind, n, must] of pkg) {
    for (let k = 0; k < n; k++) {
      // 保留現有家具時，已經有的種類就不再加（兩個床頭櫃、四張餐椅這種例外）
      const have = items.filter(f => (f._pk || furnKind(f)) === kind).length;
      const wantCount = pkg.filter(([kk]) => kk === kind).reduce((s, [, nn]) => s + nn, 0);
      if (have >= wantCount) break;
      if (!must && mustSkipped) { skipped.push(ZH_NAME[kind]); break; }
      const p = pickProduct(kind, { double, dining: roomType === 'dining' });
      const [w, d, h] = p ? [p.w, p.d, p.h] : FALLBACK[kind];
      const name = kind === 'bed' ? (w >= 140 ? '雙人床' : '單人床') : ZH_NAME[kind];
      const z = kind === 'wallshelf' ? Math.min(150, H - h - 10) : 0;
      const f = { id: id++, name, w, d, h, z, x: 0, y: 0, rot: 0, _pk: kind, ...(p ? { pid: p.url } : {}) };
      if (footprint([...items, f]) > area * 0.45) { skipped.push(name); if (must) { mustSkipped = true; continue; } else break; }
      items.push(f);
    }
  }
  items.forEach(f => delete f._pk);
  nextId = Math.max(nextId, id);
  return { items, skipped, added: items.length - kept.length };
}

/* 排很多次，挑出最好的 3 種（位置太像的算同一種） */
async function arrangeOptions(tries = 36, items = S.furn.map(f => ({ ...f }))) {
  // 主角：床 > 沙發 > 書桌。每個方案讓主角靠不同的牆，格局才會真的不一樣
  const main = ['bed', 'sofa', 'desk'].map(k => items.find(f => furnKind(f) === k)).find(Boolean);
  const results = [];
  if (main) {
    // 主角放在 4 面牆 × 前後兩半 = 8 個區域，每個區域試幾次、留最好的
    const per = Math.max(4, Math.ceil(tries / 8)), best = [];
    for (const wall of ['top', 'right', 'bottom', 'left']) for (const half of ['a', 'b']) {
      let top = null;
      for (let i = 0; i < per; i++) {
        const r = arrangeOnce(items, 1000 + i * 7919 + wall.length * 131 + (half === 'b' ? 57 : 0), { id: main.id, wall, half });
        const m = r.list.find(f => f.id === main.id);
        if (m && matchReq(m, { wall, half }) && (!top || r.score > top.score)) top = { ...r, half, mc: centerOf(rectOf(m)) };
      }
      if (top) best.push(top);
      await sleep(0);                          // 讓畫面有機會更新
    }
    // 挑 3 個：分數高的優先，但主角的位置要離已經挑的夠遠，三個方案才真的不一樣
    best.sort((a, b) => b.score - a.score);
    const far = Math.min(S.room.W, S.room.L) * 0.45, picked = [];
    for (const minD of [far, far * 0.6, 0]) {
      for (const r of best) {
        if (picked.length >= 3 || picked.includes(r)) continue;
        if (picked.every(q => dist(q.mc, r.mc) >= minD && !(q.wall === r.wall && q.half === r.half))) picked.push(r);
      }
    }
    const side = (wall, half) => (wall === 'top' || wall === 'bottom') ? (half === 'a' ? '偏左' : '偏右') : (half === 'a' ? '偏上' : '偏下');
    picked.forEach(r => { r.label = `${main.name}靠${wallDesc(r.wall)}・${side(r.wall, r.half)}`; });
    if (picked.length >= 2) {
      for (const r of picked) await repairPlan(r, main.id);
      return picked.sort((a, b) => (a.issues - b.issues) || (b.score - a.score));
    }
    results.push(...picked);
  }
  for (let i = 0; i < tries; i++) {
    results.push(arrangeOnce(items, 1000 + i * 7919));
    if (i % 6 === 5) await sleep(0);          // 讓畫面有機會更新
  }
  results.sort((a, b) => b.score - a.score);
  const sig = r => r.list.map(f => `${f.id}:${Math.round(f.x / 40)},${Math.round(f.y / 40)},${f.rot}`).sort().join('|');
  const picked = [], seen = new Set();
  for (const r of results) { const k = sig(r); if (seen.has(k)) continue; seen.add(k); picked.push(r); if (picked.length === 3) break; }
  for (const r of picked) await repairPlan(r, null);
  return picked.sort((a, b) => (a.issues - b.issues) || (b.score - a.score));
}

/* 排完之後回頭修：有問題的家具（被擋住、擋到別人、走不過去），拿起來重新找位置，
   找到讓整間房間問題變少的地方就換過去。主角（床）不動，方案的格局才不會跑掉。 */
async function repairPlan(r, keepId) {
  const strip = l => l.map(({ _kind, ...f }) => f);
  const issuesOf = l => countIssues(analyze(strip(l)));
  let list = r.list.map(f => ({ ...f, _kind: furnKind(f) }));
  let cur = issuesOf(list);
  for (let pass = 0; pass < 3 && cur > 0; pass++) {
    const A = analyze(strip(list));
    const bad = new Set(list.filter(f => A.issues[f.id]?.length && !f.fixed).map(f => f.id));
    // 擋住別人的也要一起動：在有問題的家具正面前方的那些家具
    list.filter(f => bad.has(f.id) && !isHanging(f) && !isFlat(f)).forEach(f => {
      const z = frontZone(f, 50);
      list.forEach(o => { if (o.id !== f.id && !o.fixed && !isFlat(o) && !isHanging(o) && overlap(z, rectOf(o))) bad.add(o.id); });
    });
    let improved = false;
    for (const id of bad) {
      if (id === keepId || !cur) continue;
      const f = list.find(o => o.id === id), others = list.filter(o => o.id !== id);
      let best = null;
      for (const c of spotCandidates(f, f._kind, others, seeded(id * 31 + pass)).slice(0, 18)) {
        const t = { ...c.t, _kind: f._kind }, n = issuesOf([...others, t]);
        if (n < cur && (!best || n < best.n)) { best = { t, n }; if (!n) break; }
      }
      if (best) { list = [...others, best.t]; cur = best.n; improved = true; }
    }
    if (!improved) break;
    await sleep(0);
  }
  const A = analyze(strip(list));
  r.list = strip(list); r.issues = countIssues(A); r.walk = A.walkArea;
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
  const type = S.roomType || 'yafang', keep = $('#pickKeep').checked;
  const { items, skipped, added } = pickFurniture(type, keep);
  if (!added) { toast('房間裡已經有這類房間需要的家具了，直接按「只重排現有的」就好'); return; }
  const rt = ROOM_TYPES.find(t => t.id === type)?.zh || '';
  PLAN_NOTE = `依${rt}和「${STYLES[styleIdx].zh}」風格挑了 ${added} 件 IKEA 家具` + (skipped.length ? `；房間不夠大，先不放：${[...new Set(skipped)].join('、')}` : '') + '。';
  await makePlans($('#pickArrange'), items);
}
async function makePlans(btn, items) {
  items = items.map(({ face, ...f }) => f);       // 整間重排：朝向交給排法決定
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
    // 最好的方案沒有比現在差：直接套用方案 A（原本的擺法可以按 ↶ 復原），右邊可以換 B、C
    // 每個方案都比現在差（例如東西太多、怎麼排都會擋到）：不套用，讓使用者自己看要不要換
    const nowIssues = countIssues(analyze(keep));
    if (PLANS.length && PLANS[0].issues <= nowIssues) applyPlan(0, true);
    else {
      PLAN_CUR = -1;
      if (PLANS.length) PLAN_NOTE += ` 試了很多種排法，最好的還有 ${PLANS[0].issues} 個問題，所以先不幫你換，目前的擺法保持不變。東西可能太多了，可以先移除一些家具，或換小一點的尺寸。`;
      window.Room3D?.update(analyze()); renderPlans();
      toast('就算整間重新排也放不下，目前的擺法沒有動', 'bad');
    }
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
        <b>方案 ${'ABC'[i]}${p.label ? `：${esc(p.label)}` : ''}</b>
        <span class="${p.issues ? 'bad' : 'ok'}">${p.issues ? `還有 ${p.issues} 個問題` : '檢查都通過'}・可走動 ${p.walk.toFixed(1)} m²</span>
        ${p.missing.length ? `<span class="bad">放不下：${p.missing.map(esc).join('、')}</span>` : ''}
        ${i === PLAN_CUR ? '<span class="cur-tag">✓ 目前套用中</span>' : `<button class="btn small-btn" data-plan="${i}">換成這個</button>`}
      </div>
    </div>`).join('') + (PLANS.length && PLAN_CUR >= 0 ? '<p class="note">已經幫你套用了方案 A，可以點上面換成 B、C，或直接在 3D 裡拖曳微調。想回到原本的擺法，按 ↶ 復原。</p>' : '');
}

let PLAN_CUR = -1;
function applyPlan(i, auto = false) {
  const p = PLANS[i]; if (!p) return;
  // 套用了新的擺法：照片裡的家具不在原位了，效果圖改照 3D 擺法生成（按 ↶ 復原會回到原本的）
  S.furn = p.list.map(f => ({ ...f, ...(f.photo ? { relaid: true } : {}) }));
  S.selected = null;
  PLAN_CUR = i;
  refresh();
  renderPlans();
  toast(auto ? `排好了！已套用方案 A（共 ${PLANS.length} 種，右邊可以換）` : `已換成方案 ${'ABC'[i]}，可以再拖曳微調`);
}

/* ---------- 依需求加家具：保留目前的擺法，只在剩下的空間加 ----------
   1. 看得懂家具名稱和數量（「多加一把椅子跟兩片層板」）→ 照著加
   2. 看得懂三種情境：收納、工作區、休息角落 → 加一整組
   每件只放在「不會讓房間多出任何問題」的位置（不撞、不擋門窗走道、櫃子門打得開）；
   找不到就不硬塞，逐項說明原因，並提供「重新排整間房間，把它也放進去」。 */
const NEED_WORDS = [
  ['storage', /收納|置物|東西很多|放東西|儲物/],
  ['work', /工作|讀書|念書|唸書|辦公|電腦|書房/],
  ['relax', /休息|放鬆|閱讀|看書|躺|聊天|耍廢/],
];
// 文字裡的家具名稱 → [種類, 放進房間的名稱]（長的寫前面，先比對）
const ITEM_WORDS = [
  ['三層櫃', 'shelf3', '三層櫃'], ['晾衣桿', 'rack', '吊衣架'], ['晾衣架', 'rack', '吊衣架'], ['曬衣架', 'rack', '吊衣架'], ['吊衣架', 'rack', '吊衣架'], ['掛衣架', 'rack', '吊衣架'], ['衣架', 'rack', '吊衣架'],
  ['單人沙發', 'armchair', '單人沙發'], ['雙人沙發', 'sofa', '雙人沙發'], ['沙發', 'sofa', '雙人沙發'], ['單椅', 'armchair', '單人沙發'],
  ['床頭櫃', 'nightstand', '床頭櫃'], ['抽屜櫃', 'drawer', '抽屜櫃'], ['收納櫃', 'cabinet', '收納櫃'], ['電視櫃', 'tvstand', '電視櫃'],
  ['衣櫃', 'wardrobe', '衣櫃'], ['書櫃', 'bookshelf', '書櫃'], ['書架', 'bookshelf', '書櫃'], ['吊櫃', 'hangcab', '吊櫃'],
  ['層板', 'wallshelf', '牆面層板'], ['層架', 'wallshelf', '牆面層板'], ['櫃子', 'cabinet', '收納櫃'],
  ['書桌', 'desk', '書桌'], ['桌子', 'desk', '書桌'], ['餐桌', 'table', '餐桌'], ['茶几', 'coffee', '茶几'], ['邊桌', 'sidetable', '邊桌'],
  ['椅子', 'chair', '椅子'], ['椅', 'chair', '椅子'], ['凳', 'chair', '椅子'],
  ['地毯', 'smallrug', '地毯'], ['電視', 'tv', '壁掛電視'], ['鏡子', 'mirror', '穿衣鏡'], ['穿衣鏡', 'mirror', '穿衣鏡'],
  ['落地燈', 'lamp', '落地燈'], ['燈', 'lamp', '落地燈'], ['盆栽', 'plant', '盆栽'], ['植物', 'plant', '盆栽'],
];
const HANG_Z = { 吊櫃: 160, 牆面層板: 150, 壁掛電視: 100, 冷氣: 215 };
const ZH_NUM = { 一: 1, 兩: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const ITEM_FALLBACK = { shelf3: [60, 30, 85], dryrack: [30, 51, 111], rack: [90, 45, 160], hangcab: [80, 35, 70], drawer: [40, 50, 60], tv: [120, 8, 70], mirror: [40, 5, 160], ac: [80, 25, 30], plant: [35, 35, 90], wardrobe: [100, 60, 200], smallrug: [100, 150, 1] };

/* 把一句話拆成：要加的家具（含數量）＋情境 */
function parseRequest(text) {
  const items = [];
  let rest = text;
  for (const [word, kind, name] of ITEM_WORDS) {
    let i;
    while ((i = rest.indexOf(word)) >= 0) {
      const before = rest.slice(Math.max(0, i - 4), i);
      const m = before.match(/(\d+|[一兩二三四五六七八九十])\s*[個張把片座台組件盞條塊]?\s*$/);
      const n = m ? (+m[1] || ZH_NUM[m[1]] || 1) : 1;
      const ex = items.find(it => it.name === name);
      if (ex) ex.n += n; else items.push({ kind, name, n: Math.min(n, 6) });
      rest = rest.slice(0, i) + '＿'.repeat(word.length) + rest.slice(i + word.length);   // 用掉的字蓋掉，避免「書櫃」又被當成「櫃子」
    }
  }
  const needs = NEED_WORDS.filter(([, re]) => re.test(rest)).map(([k]) => k);
  return { items, needs };
}
const needsOf = text => { const r = parseRequest(text); return [...r.needs, ...(r.items.length ? ['items'] : [])]; };

function addForNeeds(text) {
  const { W, L, H } = S.room, area = W * L, before = countIssues(analyze());
  const { items, needs } = parseRequest(text);
  const placed = S.furn.map(f => ({ ...f, _kind: furnKind(f) }));
  const report = [];
  const rand = seeded(42);
  const footprint = list => list.filter(blocksWalk).reduce((s, f) => s + f.w * f.d, 0);
  const count = (list = placed) => countIssues(analyze(list.map(({ _kind, ...f }) => f)));
  const has = k => placed.some(o => o._kind === k);
  let id = Math.max(nextId, ...placed.map(f => f.id + 1));

  // 做一件家具（用 IKEA 商品的尺寸）
  const make = (kind, name, opts = {}) => {
    const pk = kind === 'hangcab' ? 'wallshelf' : kind;
    const p = ['tv', 'ac', 'plant', 'lamp', 'rack', 'dryrack', 'shelf3'].includes(kind) ? null : pickProduct(pk, {});
    const [w, d, h] = opts.size || (p ? [p.w, p.d, p.h] : (ITEM_FALLBACK[kind] || FALLBACK[kind] || [60, 40, 60]));
    const z = HANG_Z[name] ? Math.max(0, Math.min(HANG_Z[name], H - h - 10)) : 0;
    return { id: id++, name, w, d, h, z, x: 0, y: 0, rot: 0, ...(p ? { pid: p.url } : {}) };
  };
  // 找位置：只放在「不會讓房間多出任何問題」的地方；找不到就不硬塞，回報原因
  const failed = [];                            // 放不下的家具：之後可以「重新排整間」把它們一起排進去
  const place = (f, scoreKind) => {
    const k = scoreKind || furnKind(f);
    if (!isHanging(f) && footprint([...placed, f]) > area * 0.5) { failed.push(f); return 'full'; }
    const cands = spotCandidates(f, k, placed, rand);
    // 和「現在」比：新家具自己不能有問題（擋到、拉不開、走不到），也不能讓任何一件原本的家具多出問題
    const strip = list => list.map(({ _kind, ...o }) => o);
    const A0 = analyze(strip(placed));
    for (const c of cands.slice(0, 60)) {
      const t = { ...c.t, _kind: furnKind(f) };
      const A = analyze(strip([...placed, t]));
      if (A.issues[t.id].length || A.global.length > A0.global.length) continue;
      if (placed.some(o => A.issues[o.id].length > A0.issues[o.id].length)) continue;
      if (A.walkArea < A0.walkArea - (f.w * f.d) / 10000 - 0.3) continue;      // 不能把走道吃掉（比家具本身佔的多很多）
      placed.push(t); return 'ok';
    }
    failed.push(f);
    return 'busy';
  };
  const why = r => r === 'full' ? '房間家具已經佔超過一半，再放會太擠' : '目前的擺法找不到不會擋到其他家具的位置';

  // 1. 使用者點名的家具
  for (const it of items) {
    let done = 0, reason = '';
    for (let k = 0; k < it.n; k++) {
      const r = place(make(it.kind, it.name), it.kind === 'hangcab' ? 'cabinet' : null);
      if (r === 'ok') done++; else reason = why(r);
    }
    const label = `${it.name}${it.n > 1 ? ` ×${it.n}` : ''}`;
    report.push(done === it.n ? `${label} ✓` : done ? `${it.name} 只放得下 ${done} 個（要 ${it.n} 個）：${reason} ✗` : `${label} 放不下：${reason} ✗`);
  }

  // 2. 收納：吊櫃、層板、書櫃、收納櫃、床頭櫃，可以的話把床換成收納床
  if (needs.includes('storage')) {
    placed.filter(o => o._kind === 'bed' && !o.owned).forEach(bed => {      // 房東附的床不能換
      const pool = (typeof CATALOG !== 'undefined' ? CATALOG.items : []).filter(p => p.kind === 'bed' && /抽屜|收納/.test(p.desc));
      const cand = pool.map(p => ({ p, d: Math.abs(p.w - bed.w) + Math.abs(p.d - bed.d) - 20 * styleFit(p) })).sort((a, b) => a.d - b.d)[0];
      if (!cand || Math.abs(cand.p.w - bed.w) > 40) return;
      const old = { w: bed.w, d: bed.d, x: bed.x, y: bed.y, pid: bed.pid };   // 換不進去要整個還原（包含位置）
      bed.w = cand.p.w; bed.d = cand.p.d; bed.pid = cand.p.url;
      const r = rectOf(bed);
      bed.x = Math.min(Math.max(0, bed.x), W - r.w); bed.y = Math.min(Math.max(0, bed.y), L - r.h);
      if (placed.some(o => o.id !== bed.id && collide(bed, o)) || count() > before) Object.assign(bed, old);
      else report.push(`${bed.name}換成 IKEA ${cand.p.series} 收納床 ✓`);
    });
    const got = [];
    const storageItems = S.noDrill   // 房東不給釘牆：只推落地的收納
      ? [['bookshelf', '書櫃'], ['cabinet', '收納櫃'], ['drawer', '抽屜櫃'], ['nightstand', '床頭櫃']]
      : [['hangcab', '吊櫃'], ['wallshelf', '牆面層板'], ['bookshelf', '書櫃'], ['cabinet', '收納櫃'], ['nightstand', '床頭櫃']];
    for (const [kind, name] of storageItems) {
      if (kind === 'nightstand' && (!has('bed') || placed.filter(o => o._kind === 'nightstand').length >= 2)) continue;
      if (place(make(kind, name), kind === 'hangcab' ? 'cabinet' : null) === 'ok') got.push(name);
      else failed.pop();                       // 收納是「能加多少加多少」，放不下的不用再排
    }
    report.push(got.length ? `收納：加了 ${got.join('、')} ✓` : '收納：目前的擺法已經沒有空間再加收納了 ✗');
  }

  // 3. 工作區：書桌（靠窗）＋椅子＋書桌旁的抽屜櫃＋附近的書櫃
  if (needs.includes('work')) {
    const got = [], miss = [];
    if (!has('desk')) { if (place(make('desk', '書桌')) === 'ok') got.push('書桌'); else miss.push('書桌'); }
    const desk = placed.find(o => o._kind === 'desk');
    if (desk) {
      const dz = frontZone(desk, 70);
      if (!placed.some(o => o._kind === 'chair' && overlap(rectOf(o), dz))) { if (place(make('chair', '椅子')) === 'ok') got.push('椅子'); else miss.push('椅子'); }
      if (!placed.some(o => o._kind === 'drawer')) { if (place(make('drawer', '抽屜櫃')) === 'ok') got.push('抽屜櫃'); else { failed.pop(); } }
      if (!placed.some(o => o._kind === 'bookshelf' && dist(centerOf(rectOf(o)), centerOf(rectOf(desk))) < 180)) { if (place(make('bookshelf', '書櫃')) === 'ok') got.push('書櫃'); else { failed.pop(); } }
    }
    report.push(miss.length ? `工作區：${got.length ? `加了 ${got.join('、')}，但` : ''}${miss.join('、')}放不下 ✗`
      : got.length ? `工作區：加了 ${got.join('、')} ✓` : '工作區：書桌、椅子、旁邊的收納都齊了 ✓');
  }

  // 4. 休息角落：沙發（房間夠大放雙人、不夠就單人）＋邊桌＋落地燈＋小地毯
  if (needs.includes('relax')) {
    const got = [];
    // 已經有沙發（雙人或單人）：休息角落就有了，不再多塞一張，只在旁邊補小東西
    let seat = placed.find(o => o._kind === 'sofa') || placed.find(o => o._kind === 'armchair') || null;
    const hadSeat = !!seat;
    if (!seat) {
      const order = area >= 130000 ? [['sofa', '雙人沙發'], ['armchair', '單人沙發']] : [['armchair', '單人沙發'], ['sofa', '雙人沙發']];
      for (const [kind, name] of order) {
        const f = make(kind, name);
        if (place(f, 'armchair') === 'ok') { got.push(name); seat = f; break; }
        if (kind !== order.at(-1)[0]) failed.pop();   // 只留最後一個（最小的）當「重新排整間」的候補
      }
    }
    const miss = [];
    if (seat) for (const [kind, name] of [['sidetable', '邊桌'], ['lamp', '落地燈'], ['smallrug', '小地毯']]) {
      if (kind === 'smallrug' && has('rug')) continue;
      if (kind === 'sidetable' && (has('sidetable') || has('coffee'))) continue;    // 已經有放杯子的地方
      if (kind === 'lamp' && has('lamp')) continue;
      if (place(make(kind, name)) === 'ok') got.push(name); else { miss.push(name); failed.pop(); }
    }
    const missTxt = miss.length ? `（${miss.join('、')}放不下，硬塞會擋到其他家具）` : '';
    report.push(!seat ? '休息角落：目前的擺法放不下沙發 ✗'
      : hadSeat ? `休息角落：你已經有${seat.name}了，就用它${got.length ? `，旁邊補了 ${got.join('、')}` : '，旁邊需要的東西也都有了'} ✓${missTxt}`
      : `休息角落：加了 ${got.join('、')} ✓${missTxt}`);
  }

  nextId = Math.max(nextId, id);
  S.furn = placed.map(({ _kind, ...f }) => f);
  S.selected = null;
  refresh();
  return { report, failed: failed.map(({ _kind, ...f }) => f) };
}

/* 放不下的家具：提供「重新排整間房間，把它們一起排進去」 */
let PENDING = [];
function runNeeds(text) {
  const { items, needs } = parseRequest(text);
  if (!items.length && !needs.length) {
    toast('看不懂這個需求，可以寫家具名稱（例如「多加一把椅子」），或「多一點收納」「要有工作區」「要有休息角落」', 'bad');
    return;
  }
  const { report, failed } = addForNeeds(text);
  PENDING = failed;
  const okAll = report.every(r => r.includes('✓'));
  $('#needResult').innerHTML = `<b>依「${esc(text)}」：</b><br>` + report.map(r => `・${esc(r)}`).join('<br>')
    + (failed.length ? `<br><span class="dim">目前的擺法放不下，但重新排整間房間可能就放得下：</span><br><button class="btn secondary small-btn" id="needRearrange">重新排整間，把 ${esc([...new Set(failed.map(f => f.name))].join('、'))} 也放進去</button>` : '')
    + '<br><span class="dim">已經放進去的不會擋到其他家具；不喜歡可以按 ↶ 復原。</span>';
  toast(okAll ? '需求都做到了' : '有些放不下，詳細看右邊說明', okAll ? '' : 'bad');
}
async function rearrangeWithPending() {
  if (!PENDING.length) return;
  const items = [...S.furn.map(f => ({ ...f })), ...PENDING.map(f => ({ ...f }))];
  PLAN_NOTE = `把 ${[...new Set(PENDING.map(f => f.name))].join('、')} 加進來，整間重新排。卡片上會寫還有沒有問題；真的放不下也會告訴你。`;
  PENDING = [];
  $('#needResult').innerHTML = '';
  await makePlans($('#autoArrange'), items);
}

function bindArrange() {
  $('#needGo').onclick = () => runNeeds($('#needText').value.trim());
  $('#needChips').onclick = e => { const b = e.target.closest('[data-need]'); if (b) { $('#needText').value = b.dataset.need; runNeeds(b.dataset.need); } };
  $('#needText').addEventListener('keydown', e => { if (e.key === 'Enter') runNeeds($('#needText').value.trim()); });
  $('#needResult').addEventListener('click', e => { if (e.target.closest('#needRearrange')) rearrangeWithPending(); });
  $('#autoArrange').onclick = runArrange;
  $('#pickArrange').onclick = runPickAndArrange;
  $('#plans').addEventListener('click', e => { const b = e.target.closest('[data-plan]'); if (b) applyPlan(+b.dataset.plan); });
}
