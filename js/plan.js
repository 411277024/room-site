/* =========================================================
   平面圖：資料、尺寸檢查、動線檢查、自動擺放、繪圖、操作
   座標單位一律是公分，原點在房間左上角，x 往右、y 往下，z 往上（離地高度）。
   ========================================================= */
const WALLS = { top: '上牆', bottom: '下牆', left: '左牆', right: '右牆' };

const S = {
  room: { W: 350, L: 300, H: 260 },                                   // 寬、長、天花板高度
  doors:   [{ wall: 'bottom', pos: 20,  width: 80,  dh: 210 }],        // dh：門高
  windows: [{ wall: 'top',    pos: 120, width: 120, sill: 90, wh: 120, door: false }], // sill：窗台離地高度，wh：窗戶高度，door：可以進出（通往陽台）
  furn: [],          // { id, name, w, d, h, z, x, y, rot }，z = 離地高度
  roomType: null,    // 房間主題：yafang（雅房）、studio（套房）（一進規劃擺放先選）
  noDrill: true,     // 房東不給釘牆（租屋預設）
  selected: null,
  hover: null,
};
let nextId = 1;

const CELL = 5;                                         // 動線檢查的格子大小（cm）
const WALK_CLEAR = 150;                                 // 底部離地超過這個高度（約肩膀），人可以從下面走過
const WALK_MIN = 45;                                   // 側身勉強過得去的寬度（cm）
const isMovable = f => /椅|凳/.test(f.name) && !/沙發|單椅|扶手|休閒椅/.test(f.name) && Math.max(f.w, f.d) <= 75;   // 椅子可以推開，不算擋路
const walkCheck = () => $('#aisle').value !== '0';       // 走道寬選「不檢查」時，不管走不走得過去
const personR = () => walkCheck() ? Number($('#aisle').value) / 2 : 15;    // 走道寬的一半（不檢查時只用來算可走動面積）

// [名稱, 寬, 深, 高, 離地高度]
const PRESETS = [
  ['單人床', 90, 188, 40, 0], ['雙人床', 150, 188, 40, 0], ['書桌', 120, 60, 75, 0], ['椅子', 45, 50, 90, 0],
  ['衣櫃', 100, 60, 200, 0], ['書櫃', 80, 30, 180, 0], ['床頭櫃', 40, 40, 50, 0], ['雙人沙發', 160, 85, 80, 0], ['單人沙發', 85, 85, 80, 0],
  ['茶几', 90, 50, 45, 0], ['電視櫃', 150, 40, 50, 0], ['餐桌', 120, 80, 75, 0], ['收納櫃', 90, 40, 90, 0], ['抽屜櫃', 40, 50, 60, 0], ['穿衣鏡', 40, 5, 160, 0], ['地毯', 140, 200, 1, 0], ['三層櫃', 60, 30, 85, 0], ['吊衣架', 90, 45, 160, 0],
  ['吊櫃', 80, 35, 70, 160], ['牆面層板', 80, 25, 4, 150], ['壁掛電視', 120, 8, 70, 100],   // 冷氣是房東的設備，租屋族不會動，不列
];

/* ---------- 幾何 ---------- */
const rectOf = f => f.rot ? { x: f.x, y: f.y, w: f.d, h: f.w } : { x: f.x, y: f.y, w: f.w, h: f.d };
const overlap = (a, b) => a.x < b.x + b.w - .01 && a.x + a.w > b.x + .01 && a.y < b.y + b.h - .01 && a.y + a.h > b.y + .01;
const zOf = f => f.z || 0;
const isFlat = f => zOf(f) === 0 && f.h <= 3;                  // 地毯：可以放在家具底下，也可以踩
const isHanging = f => zOf(f) > 0;                              // 懸空（裝在牆上或天花板）
const blocksWalk = f => !isFlat(f) && zOf(f) < WALK_CLEAR;      // 會擋到人走路
const vOverlap = (a, b) => zOf(a) < zOf(b) + b.h - .01 && zOf(a) + a.h > zOf(b) + .01;   // 上下高度範圍有重疊
const collide = (a, b) => !isFlat(a) && !isFlat(b) && overlap(rectOf(a), rectOf(b)) && vOverlap(a, b);

// 門：開門扇掃過的範圍；窗：前方 depth 公分
function zoneOf(o, depth = o.width) {
  const { W, L } = S.room;
  switch (o.wall) {
    case 'top':    return { x: o.pos, y: 0, w: o.width, h: depth };
    case 'bottom': return { x: o.pos, y: L - depth, w: o.width, h: depth };
    case 'left':   return { x: 0, y: o.pos, w: depth, h: o.width };
    default:       return { x: W - depth, y: o.pos, w: depth, h: o.width };
  }
}
// 擋門：在開門範圍內，而且比門框低
// 往外開的門不會掃進房間，只要門口前 30 cm 留給人進出就好（動線另外檢查）
const DOOR_OUT_CLEAR = 30;
const doorZone = d => zoneOf(d, d.out ? DOOR_OUT_CLEAR : d.width);
const blocksDoor = (f, d) => !isFlat(f) && overlap(rectOf(f), doorZone(d)) && zOf(f) < (d.dh || 210);
// 窗前要檢查的範圍：一般窗 40 cm；可以進出的落地窗要留 60 cm 通道
const VIEW_LOW = 80;     // 採光和視線：只看離地 80 cm 以上的部分，矮家具放窗前不算擋窗
const winZone = w => zoneOf(w, w.door ? 60 : 40);
const winTop = w => (w.sill ?? 90) + (w.wh ?? 120);
// 擋到出入口：可以進出的落地窗，前面 60 cm 內有會擋路的家具
const blocksWinPath = (f, w) => walkCheck() && !!w.door && blocksWalk(f) && overlap(rectOf(f), winZone(w));
// 擋到採光：在窗前，而且家具碰到窗戶「離地 80 cm 以上」那一段
const blocksWinLight = (f, w) => !isFlat(f) && overlap(rectOf(f), zoneOf(w, 40)) &&
  zOf(f) < winTop(w) && zOf(f) + f.h > Math.max(w.sill ?? 90, VIEW_LOW);
const blocksWindow = (f, w) => blocksWinPath(f, w) || blocksWinLight(f, w);
const touchesWall = f => { const r = rectOf(f), { W, L } = S.room; return r.x <= .5 || r.y <= .5 || r.x + r.w >= W - .5 || r.y + r.h >= L - .5; };

function doorEntry(d, r = personR()) {
  const { W, L } = S.room, c = d.pos + d.width / 2, k = r + 5;
  return { top: { x: c, y: k }, bottom: { x: c, y: L - k }, left: { x: k, y: c }, right: { x: W - k, y: c } }[d.wall];
}

/* ---------- 檢查 ----------
   1. 超出房間或天花板  2. 家具互撞（位置和高度都重疊才算）
   3. 擋到開門  4. 擋到窗戶（看窗台和窗戶高度）  5. 懸空家具沒有固定在牆上
   6. 動線：房間切成 5cm 格子，會擋路的家具往外擴張「半個走道寬」，
      從門口做 BFS（廣度優先搜尋），走不到旁邊的家具就算被擋住。 */
function analyze(list = S.furn) {
  const { W, L, H } = S.room, R = personR();
  const issues = {}, global = [];
  list.forEach(f => issues[f.id] = []);

  list.forEach(f => {
    const r = rectOf(f);
    if (r.x < -.01 || r.y < -.01 || r.x + r.w > W + .01 || r.y + r.h > L + .01) issues[f.id].push('超出房間範圍');
    if (zOf(f) + f.h > H + .01) issues[f.id].push(`頂端 ${zOf(f) + f.h} cm，超過天花板（${H} cm）`);
    S.doors.forEach((d, i) => { if (blocksDoor(f, d)) issues[f.id].push(d.out ? `擋到門 ${i + 1} 的門口，進出會卡住` : `擋到門 ${i + 1}，門會打不開（如果門是往外開的，到左邊「門和窗戶」勾「往外開」）`); });
    S.windows.forEach((w, i) => {
      if (blocksWinPath(f, w)) issues[f.id].push(`擋到窗戶 ${i + 1} 的出入口（落地窗前要留 60 cm 走道）`);
      else if (blocksWinLight(f, w)) issues[f.id].push(`擋住窗戶 ${i + 1} 的採光（窗戶在離地 ${w.sill ?? 90}～${winTop(w)} cm）`);
    });
    if (isHanging(f) && !touchesWall(f) && zOf(f) + f.h < H - 1) issues[f.id].push('懸空但沒有靠牆，沒地方固定');
  });
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++)
      if (collide(list[i], list[j])) {
        issues[list[i].id].push(`和「${list[j].name}」撞在一起`);
        issues[list[j].id].push(`和「${list[i].name}」撞在一起`);
      }

  /* 使用空間：櫃子的門要打得開、抽屜要拉得開、書桌前要能坐人。
     正面前方這塊地被其他家具佔住，就算問題（地毯、牆上的東西不算；書桌前的椅子本來就該在那裡） */
  if (typeof furnKind === 'function' && typeof frontZone === 'function') {
    const NEED = { wardrobe: [55, '門打不開'], cabinet: [40, '門打不開'], tvstand: [35, '門打不開'], drawer: [35, '抽屜拉不開'],
      nightstand: [25, '抽屜拉不開'], bookshelf: [30, '拿不到裡面的東西'], desk: [45, '沒有地方坐'], vanity: [45, '沒有地方坐'] };
    const OK_IN_FRONT = { desk: ['chair'], vanity: ['chair'] };
    list.forEach(f => {
      if (isHanging(f) || isFlat(f)) return;
      const k = furnKind(f), need = NEED[k]; if (!need) return;
      const z = frontZone(f, need[0]), d = frontDir(f);
      // 左右各縮 3 cm：只是旁邊貼著不算擋住
      const zz = d.y ? { x: z.x + 3, y: z.y, w: z.w - 6, h: z.h } : { x: z.x, y: z.y + 3, w: z.w, h: z.h - 6 };
      const blockers = list.filter(o => o.id !== f.id && !isFlat(o) && !isHanging(o) && !(OK_IN_FRONT[k] || []).includes(furnKind(o)) && overlap(zz, rectOf(o)));
      if (!blockers.length) return;
      // 正面被擋住多少（沿著正面每 5 cm 看一次）：只擋到邊邊、從旁邊還拿得到東西就不算
      const along = d.y ? zz.w : zz.h, rs = blockers.map(rectOf);
      let hit = 0, n = 0;
      for (let t = 2.5; t < along; t += 5, n++) {
        const strip = d.y ? { x: zz.x + t - 0.5, y: zz.y, w: 1, h: zz.h } : { x: zz.x, y: zz.y + t - 0.5, w: zz.w, h: 1 };
        if (rs.some(r => overlap(strip, r))) hit++;
      }
      // 門要整扇打得開（擋到超過三分之一就有一扇開不了）；開放的層架、書桌、床頭櫃擋到一半以上才算
      const LIMIT = { wardrobe: 0.34, cabinet: 0.4, tvstand: 0.5, drawer: 0.3, nightstand: 0.6, bookshelf: 0.5, desk: 0.5, vanity: 0.5 };
      if (n && hit / n > (LIMIT[k] ?? 0.4)) issues[f.id].push(`前面被「${blockers[0].name}」擋住，${need[1]}`);
    });
  }

  /* ---------- 動線：算兩種寬度 ----------
     舒服的走道寬（使用者選的，預設 60 cm）和「側身勉強過得去」的 45 cm。
     只有連側身都過不去才算問題；只能側身過的地方標成黃色提醒。
     人當成圓形（不是方形），才繞得過家具的轉角；椅子可以推開，不算擋路。 */
  const nx = Math.ceil(W / CELL), ny = Math.ceil(L / CELL);
  const warn = [];
  const walkObs = list.filter(f => blocksWalk(f) && !isMovable(f)).map(rectOf);
  const RMIN = Math.min(R, WALK_MIN / 2);
  const comfy = walkMap(walkObs, R, nx, ny), tight = walkMap(walkObs, RMIN, nx, ny);
  const reach = tight.reach, cover = comfy.cover;
  const narrow = new Uint8Array(nx * ny);
  let narrowCount = 0;
  for (let k = 0; k < nx * ny; k++) if (tight.cover[k] && !comfy.cover[k]) { narrow[k] = 1; narrowCount++; }

  if (!S.doors.length) global.push('還沒有設定門，所以沒辦法檢查動線。');
  if (walkCheck()) {
    S.doors.forEach((d, n) => {
      if (tight.startBlocked[n]) global.push(`門 ${n + 1} 一進來就被擋住，連側身（${WALK_MIN} cm）都過不去。`);
      else if (comfy.startBlocked[n]) warn.push(`門 ${n + 1} 進來的地方不到 ${R * 2} cm，要側身才過得去。`);
    });
    if (narrowCount * CELL * CELL >= 1500) warn.push(`黃色的地方要經過不到 ${R * 2} cm 的窄處才走得到，要側身過（不算問題，只是提醒）。`);
  }
  // 可以進出的落地窗：從門口要走得到（側身也算）
  S.windows.forEach((w, n) => {
    if (!w.door || !S.doors.length || !walkCheck()) return;
    const p = doorEntry(w, RMIN);
    const i = Math.min(nx - 1, Math.max(0, Math.floor(p.x / CELL))), j = Math.min(ny - 1, Math.max(0, Math.floor(p.y / CELL)));
    if (!reach[j * nx + i]) global.push(`窗戶 ${n + 1} 設定成可以進出，但從門口走不到它，沒辦法到陽台。`);
  });
  const coverCount = comfy.count;

  if (S.doors.length && walkCheck()) {
    // 人站的位置離家具 m 公分以內，就算碰得到它（用側身也過得去的範圍來判斷）
    const near = (f, m) => {
      const r = rectOf(f);
      const i0 = Math.max(0, Math.floor((r.x - m) / CELL)), i1 = Math.min(nx - 1, Math.floor((r.x + r.w + m) / CELL));
      const j0 = Math.max(0, Math.floor((r.y - m) / CELL)), j1 = Math.min(ny - 1, Math.floor((r.y + r.h + m) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (reach[j * nx + i]) return true;
      return false;
    };
    const ARM = 50;   // 手往前伸大約 50 cm
    const floorOk = new Map();
    const floorItems = list.filter(f => !isFlat(f) && !isHanging(f));
    floorItems.forEach(f => floorOk.set(f.id, isMovable(f) || near(f, RMIN + 10)));
    // 床頭櫃這類小東西：緊貼著床或沙發，坐在上面伸手就拿得到
    const seats = floorItems.filter(o => /床|沙發/.test(o.name) && !/床頭櫃/.test(o.name) && floorOk.get(o.id));
    floorItems.forEach(f => {
      if (floorOk.get(f.id) || Math.max(f.w, f.d) > 70) return;
      const r = rectOf(f), g = { x: r.x - 6, y: r.y - 6, w: r.w + 12, h: r.h + 12 };
      if (seats.some(o => o.id !== f.id && overlap(g, rectOf(o)))) floorOk.set(f.id, true);
    });
    floorItems.forEach(f => { if (!floorOk.get(f.id)) issues[f.id].push(`人走不到它旁邊，連側身（${WALK_MIN} cm）都過不去`); });
    // 吊櫃、層板這類懸空的：站在下面那件家具（例如書桌）前面伸手拿得到就可以
    list.filter(isHanging).forEach(f => {
      const under = list.filter(o => floorOk.has(o.id) && overlap(rectOf(o), rectOf(f)));
      const ok = near(f, RMIN + ARM) || under.some(o => floorOk.get(o.id));
      if (!ok) issues[f.id].push('人走不到它附近，伸手也拿不到');
    });
    // 地毯本來就是踩在上面的，不用檢查
  }

  // 家具佔地：不算柱子、缺角；分母也扣掉它們佔掉的面積
  const used = list.filter(f => blocksWalk(f) && !f.fixed).reduce((s, f) => s + f.w * f.d, 0);
  const structArea = list.filter(f => f.fixed).reduce((s, f) => s + f.w * f.d, 0);
  // 房東不給釘牆：吊櫃、層板、壁掛電視這類要打牆的，提醒一下（冷氣、房東附的不算）
  if (S.noDrill) {
    const drill = list.filter(f => isHanging(f) && !f.owned && !f.fixed && !/冷氣/.test(f.name));
    if (drill.length) warn.push(`${[...new Set(drill.map(f => f.name))].join('、')}要釘牆：房東不給釘的話，換成落地的收納（書櫃、收納櫃、抽屜櫃）。`);
  }
  // 柱子、缺角是房間本身的結構，不檢查它擋到什麼（撞到它的家具才算問題）
  list.forEach(f => { if (f.fixed) issues[f.id] = issues[f.id].filter(t => t.startsWith('超出')); });
  // 使用者確認過「這樣沒問題」的提醒：不再標紅（撞在一起、超出房間這種一定是錯的，不能略過）
  list.forEach(f => { if (f.okIssues?.length) issues[f.id] = issues[f.id].filter(t => !f.okIssues.includes(t) || /撞在一起|超出/.test(t)); });
  return { issues, global, warn, reach, cover, narrow, nx, ny, walkArea: coverCount * CELL * CELL / 10000, usedRatio: used / Math.max(1, W * L - structArea) };
}
const countIssues = a => Object.values(a.issues).reduce((s, v) => s + v.length, 0) + a.global.length;

/* 動線格子：房間切成 5 cm 的格子，算「人（半徑 R 的圓）站得下的中心點」，
   從每個門口用 BFS 往外走，再把走得到的中心點往外擴 R，就是人身體碰得到的地方 */
function walkMap(obs, R, nx, ny) {
  const { W, L } = S.room, n = nx * ny;
  const blocked = new Uint8Array(n), reach = new Uint8Array(n), cover = new Uint8Array(n);
  // 容許半格（2.5 cm）的誤差：剛好 60 cm 的縫要算 60 cm，不要因為格子切法被算成太窄
  const Rt = R - CELL / 2, R2 = Rt * Rt;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = (i + .5) * CELL, cy = (j + .5) * CELL, k = j * nx + i;
    if (cx < Rt || cy < Rt || cx > W - Rt || cy > L - Rt) { blocked[k] = 1; continue; }
    for (const r of obs) {
      const dx = Math.max(r.x - cx, 0, cx - (r.x + r.w)), dy = Math.max(r.y - cy, 0, cy - (r.y + r.h));
      if (dx * dx + dy * dy < R2) { blocked[k] = 1; break; }
    }
  }
  const queue = [], startBlocked = [];
  S.doors.forEach(d => {
    const p = doorEntry(d, R);
    const i = Math.min(nx - 1, Math.max(0, Math.floor(p.x / CELL))), j = Math.min(ny - 1, Math.max(0, Math.floor(p.y / CELL)));
    const k = j * nx + i;
    startBlocked.push(!!blocked[k]);
    if (!blocked[k] && !reach[k]) { reach[k] = 1; queue.push(k); }
  });
  while (queue.length) {
    const k = queue.pop(), i = k % nx, j = (k / nx) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const kk = b * nx + a;
      if (!blocked[kk] && !reach[kk]) { reach[kk] = 1; queue.push(kk); }
    }
  }
  // 走得到的中心點往外擴 R（用方形：房間的角落也算人碰得到，畫面上才不會每個角都缺一塊）
  const rc = Math.round(R / CELL);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!reach[j * nx + i]) continue;
    for (let b = Math.max(0, j - rc); b <= Math.min(ny - 1, j + rc); b++)
      for (let a = Math.max(0, i - rc); a <= Math.min(nx - 1, i + rc); a++) cover[b * nx + a] = 1;
  }
  let count = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (!cover[k]) continue;
    const cx = (i + .5) * CELL, cy = (j + .5) * CELL;
    if (obs.some(r => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h)) cover[k] = 0; else count++;
  }
  return { reach, cover, count, startBlocked };
}

/* ---------- 自動擺放 ----------
   列出所有不超出、不互撞、不擋門窗的位置，優先靠牆（懸空家具一定要靠牆），
   每個都跑一次動線檢查，選「不增加問題、剩下可走動面積最大」的。 */
function autoPlace(f) {
  const { W, L } = S.room;
  const before = countIssues(analyze());
  const wallSide = [], middle = [];
  for (const rot of [0, 1]) {
    const w = rot ? f.d : f.w, h = rot ? f.w : f.d;
    if (w > W || h > L) continue;
    const xs = [], ys = [];
    for (let x = 0; x <= W - w; x += 10) xs.push(x); if (xs.at(-1) !== W - w) xs.push(W - w);
    for (let y = 0; y <= L - h; y += 10) ys.push(y); if (ys.at(-1) !== L - h) ys.push(L - h);
    for (const x of xs) for (const y of ys) {
      const t = { ...f, x, y, rot };
      if (S.furn.some(o => collide(t, o))) continue;
      if (S.doors.some(d => blocksDoor(t, d))) continue;
      if (S.windows.some(win => blocksWindow(t, win))) continue;
      const touch = (x === 0) + (y === 0) + (x === W - w) + (y === L - h);
      // 懸空家具：只考慮「背面」貼牆的方向（深度方向朝房間內）
      if (isHanging(t) && !(rot ? (x === 0 || x === W - w) : (y === 0 || y === L - h))) continue;
      (touch ? wallSide : middle).push({ t, touch, gap: Math.min(x, y, W - w - x, L - h - y) });
    }
  }
  const pickBest = (list, limit) => {
    let best = null;
    const step = Math.max(1, Math.ceil(list.length / limit));
    for (let i = 0; i < list.length; i += step) {
      const c = list[i], a = analyze([...S.furn, c.t]);
      if (a.issues[c.t.id].length || countIssues(a) > before) continue;
      // 懸空家具盡量不要和其他懸空家具疊在同一塊（平面圖上才不會擠在一起），也盡量不要擋在落地家具正上方
      const stack = isHanging(c.t) ? S.furn.filter(o => !isFlat(o) && overlap(rectOf(o), rectOf(c.t))).reduce((s, o) => s + (isHanging(o) ? 1 : .3), 0) : 0;
      const score = a.walkArea + c.touch * .15 - stack;
      if (!best || score > best.score) best = { t: c.t, score };
    }
    return best?.t || null;
  };
  let best;
  if (isFlat(f)) best = pickBest(middle.sort((a, b) => b.gap - a.gap), 300) || pickBest(wallSide, 300);
  else if (isHanging(f)) best = pickBest(wallSide, 400);
  else { middle.sort((a, b) => a.gap - b.gap); best = pickBest(wallSide, 400) || pickBest(middle, 300); }
  return best || placeLoose(f);
}

/* 找不到「完全沒問題」的位置時：只要不撞到其他家具、不超出房間就放進去，
   選新增問題最少的位置。要不要留走道、擋一點窗戶可不可以，讓使用者自己決定。 */
function placeLoose(f) {
  const { W, L } = S.room;
  const ok = [];
  for (const rot of [0, 1]) {
    const w = rot ? f.d : f.w, h = rot ? f.w : f.d;
    if (w > W || h > L) continue;
    const xs = [], ys = [];
    for (let x = 0; x <= W - w; x += 10) xs.push(x); if (xs.at(-1) !== W - w) xs.push(W - w);
    for (let y = 0; y <= L - h; y += 10) ys.push(y); if (ys.at(-1) !== L - h) ys.push(L - h);
    for (const x of xs) for (const y of ys) {
      const t = { ...f, x, y, rot };
      if (S.furn.some(o => collide(t, o))) continue;
      if (isHanging(t) && !(rot ? (x === 0 || x === W - w) : (y === 0 || y === L - h))) continue;
      ok.push({ t, touch: (x === 0) + (y === 0) + (x === W - w) + (y === L - h) });
    }
  }
  let best = null;
  const step = Math.max(1, Math.ceil(ok.length / 400));
  for (let i = 0; i < ok.length; i += step) {
    const c = ok[i], a = analyze([...S.furn, c.t]);
    const score = -countIssues(a) * 100 + a.walkArea + c.touch * .15;
    if (!best || score > best.score) best = { t: c.t, score };
  }
  return best?.t || null;
}

function addFurniture(name, w, d, h, z = 0) {
  const f = { id: nextId++, name: String(name).trim() || '家具', w: +w, d: +d, h: +h, z: Math.max(0, +z || 0), x: 0, y: 0, rot: 0 };
  if (!(f.w > 0 && f.d > 0 && f.h > 0)) { toast('寬、深、高都要大於 0', 'bad'); return null; }
  const placed = autoPlace(f);
  if (placed) { S.furn.push(placed); S.selected = placed.id; refresh(); }
  return placed;
}

/* ---------- 繪圖 ---------- */
const cv = $('#plan'), ctx = cv.getContext('2d');
const PAD = 44, WALL = 10;
let scale = 1;
let stripe = null;

function stripePattern() {
  if (stripe) return stripe;
  const p = document.createElement('canvas'); p.width = p.height = 8;
  const g = p.getContext('2d');
  g.strokeStyle = 'rgba(168,52,79,.35)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 8); g.lineTo(8, 0); g.stroke();
  return stripe = ctx.createPattern(p, 'repeat');
}

function draw(A) {
  const { W, L } = S.room;
  const box = $('#boardCanvas');
  const availW = Math.max(280, box.clientWidth);
  const availH = Math.max(320, Math.min(620, window.innerHeight - 250));
  scale = Math.min((availW - 2 * PAD) / W, (availH - 2 * PAD) / L);
  const cssW = Math.round(W * scale + 2 * PAD), cssH = Math.round(L * scale + 2 * PAD), dpr = window.devicePixelRatio || 1;
  cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
  cv.width = cssW * dpr; cv.height = cssH * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const X = v => PAD + v * scale, Y = v => PAD + v * scale, Lg = v => v * scale;

  // 牆（實心粗線，像建築圖的剖面）
  ctx.fillStyle = C.ink;
  ctx.fillRect(X(0) - WALL, Y(0) - WALL, Lg(W) + 2 * WALL, Lg(L) + 2 * WALL);
  ctx.fillStyle = C.paper;
  ctx.fillRect(X(0), Y(0), Lg(W), Lg(L));
  ctx.fillStyle = C.line;
  for (let x = 50; x < W; x += 50) for (let y = 50; y < L; y += 50) { ctx.beginPath(); ctx.arc(X(x), Y(y), 1.4, 0, 7); ctx.fill(); }

  // 開門範圍
  S.doors.forEach(d => {
    const z = doorZone(d);
    ctx.fillStyle = 'rgba(28,27,25,.05)'; ctx.fillRect(X(z.x), Y(z.y), Lg(z.w), Lg(z.h));
  });

  // 可走動範圍
  if ($('#showPath').checked) {
    ctx.fillStyle = 'rgba(169,187,162,.5)';
    for (let j = 0; j < A.ny; j++) for (let i = 0; i < A.nx; i++)
      if (A.cover[j * A.nx + i]) ctx.fillRect(X(i * CELL), Y(j * CELL), Lg(CELL) + .6, Lg(CELL) + .6);
    // 只能側身過的窄處：黃色
    ctx.fillStyle = 'rgba(214,168,60,.5)';
    for (let j = 0; j < A.ny; j++) for (let i = 0; i < A.nx; i++)
      if (A.narrow?.[j * A.nx + i]) ctx.fillRect(X(i * CELL), Y(j * CELL), Lg(CELL) + .6, Lg(CELL) + .6);
  }

  // 家具：地毯 → 落地家具 → 懸空家具（畫在最上層，用虛線和半透明表示「在上面」）
  const order = f => isFlat(f) ? 0 : isHanging(f) ? 2 : 1;
  [...S.furn].sort((a, b) => order(a) - order(b) || zOf(a) - zOf(b)).forEach(f => {
    const r = rectOf(f), bad = A.issues[f.id]?.length, sel = f.id === S.selected;
    const x = X(r.x), y = Y(r.y), w = Lg(r.w), h = Lg(r.h);
    if (f.fixed) {           // 房間結構（柱子、缺角）：畫成和牆一樣的深色實心
      ctx.fillStyle = C.ink; ctx.fillRect(x, y, w, h);
      if (bad) { ctx.strokeStyle = C.alert; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2); }
    } else if (isFlat(f)) {
      ctx.fillStyle = 'rgba(205,167,108,.18)'; ctx.fillRect(x, y, w, h);
      ctx.setLineDash([3, 3]); ctx.strokeStyle = C.oakDeep; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1); ctx.setLineDash([]);
    } else if (isHanging(f)) {
      ctx.fillStyle = bad ? 'rgba(235,199,207,.75)' : 'rgba(143,109,58,.28)'; ctx.fillRect(x, y, w, h);
      if (bad) { ctx.fillStyle = stripePattern(); ctx.fillRect(x, y, w, h); }
      ctx.setLineDash([6, 3]); ctx.strokeStyle = bad ? C.alert : C.oakDeep; ctx.lineWidth = 1.8;
      ctx.strokeRect(x + .9, y + .9, w - 1.8, h - 1.8); ctx.setLineDash([]);
    } else {
      ctx.fillStyle = bad ? '#EBC7CF' : C.oak; ctx.fillRect(x, y, w, h);
      if (bad) { ctx.fillStyle = stripePattern(); ctx.fillRect(x, y, w, h); }
      ctx.strokeStyle = bad ? C.alert : C.oakDeep; ctx.lineWidth = 1.5; ctx.strokeRect(x + .75, y + .75, w - 1.5, h - 1.5);
    }
    if (sel) { ctx.setLineDash([5, 4]); ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5; ctx.strokeRect(x - 4, y - 4, w + 8, h + 8); ctx.setLineDash([]); }

    // 名稱（懸空家具加註離地高度）
    const fs = Math.max(10, Math.min(16, Math.min(w, h) / 3.2));
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = bad ? C.alert : C.ink;
    ctx.font = `700 ${fs}px ${HAND_FONT}`;
    const sub = isHanging(f) ? `離地 ${zOf(f)}` : `${f.w}×${f.d}`;
    const twoLines = h > fs * 3;
    ctx.fillText(f.name, x + w / 2, y + h / 2 - (twoLines ? fs * .55 : 0), w - 6);
    if (twoLines) { ctx.font = `${fs - 3}px ${HAND_FONT}`; ctx.fillStyle = bad ? C.alert : C.oakDeep; ctx.fillText(sub, x + w / 2, y + h / 2 + fs * .7, w - 6); }
  });

  // 窗前範圍：畫在家具上面，被擋住時也看得到
  S.windows.forEach(o => {
    const z = winZone(o);
    ctx.fillStyle = 'rgba(141,182,199,.22)'; ctx.fillRect(X(z.x), Y(z.y), Lg(z.w), Lg(z.h));
    ctx.strokeStyle = 'rgba(141,182,199,.9)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1;
    ctx.strokeRect(X(z.x) + .5, Y(z.y) + .5, Lg(z.w) - 1, Lg(z.h) - 1); ctx.setLineDash([]);
  });
  // 窗戶：牆上挖一段，畫成玻璃
  S.windows.forEach(o => {
    const s = openingRect(o, X, Y, Lg);
    ctx.fillStyle = C.paper; ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.fillStyle = C.glass;
    if (s.horizontal) ctx.fillRect(s.x, s.y + s.h / 2 - 2, s.w, 4); else ctx.fillRect(s.x + s.w / 2 - 2, s.y, 4, s.h);
    ctx.strokeStyle = C.ink; ctx.lineWidth = 1; ctx.strokeRect(s.x + .5, s.y + .5, s.w - 1, s.h - 1);
  });

  // 門：牆上開口＋門扇＋開門弧線
  S.doors.forEach(d => {
    const s = openingRect(d, X, Y, Lg);
    ctx.fillStyle = C.paper; ctx.fillRect(s.x, s.y, s.w, s.h);
    const Hh = { top: [d.pos, 0], bottom: [d.pos, L], left: [0, d.pos], right: [W, d.pos] }[d.wall];
    const a = (d.wall === 'top' || d.wall === 'bottom') ? [1, 0] : [0, 1];
    const n0 = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] }[d.wall];
    const n = d.out ? [-n0[0], -n0[1]] : n0;                       // 往外開：門扇畫在牆外
    const rr = d.out ? Math.min(d.width, (PAD - 6) / scale) : d.width;   // 牆外空間有限，畫小一點示意
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(X(Hh[0]), Y(Hh[1])); ctx.lineTo(X(Hh[0] + n[0] * rr), Y(Hh[1] + n[1] * rr)); ctx.stroke();
    const a0 = Math.atan2(a[1], a[0]), a1 = Math.atan2(n[1], n[0]);
    ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath();
    ctx.arc(X(Hh[0]), Y(Hh[1]), Lg(rr), a0, a1, ((a1 - a0 + 2 * Math.PI) % (2 * Math.PI)) > Math.PI);
    ctx.stroke(); ctx.setLineDash([]);
  });

  // 尺寸標註線
  ctx.strokeStyle = C.inkSoft; ctx.fillStyle = C.inkSoft; ctx.lineWidth = 1;
  ctx.font = `14px ${HAND_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const ty = Y(0) - WALL - 16, lx = X(0) - WALL - 16;
  dimLine(X(0), ty, X(W), ty); ctx.fillStyle = C.paper; ctx.fillRect(X(W / 2) - 30, ty - 9, 60, 18);
  ctx.fillStyle = C.inkSoft; ctx.fillText(`${W} cm`, X(W / 2), ty);
  dimLine(lx, Y(0), lx, Y(L));
  ctx.save(); ctx.translate(lx, Y(L / 2)); ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = C.paper; ctx.fillRect(-30, -9, 60, 18); ctx.fillStyle = C.inkSoft; ctx.fillText(`${L} cm`, 0, 0); ctx.restore();

  drawProblems(A, X, Y, Lg);
}

/* ---------- 問題說明：直接畫在平面圖上 ---------- */
function drawProblems(A, X, Y, Lg) {
  const bad = S.furn.filter(f => A.issues[f.id]?.length);
  bad.forEach(f => {
    const r = rectOf(f), cx = X(r.x + r.w) - 13, cy = Y(r.y) + 13;
    ctx.fillStyle = C.alert; ctx.beginPath(); ctx.arc(cx, cy, 10, 0, 7); ctx.fill();
    ctx.strokeStyle = C.paper; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = C.paper; ctx.font = '700 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', cx, cy + .5);
  });

  const focus = bad.find(f => f.id === S.hover) || bad.find(f => f.id === S.selected);
  if (!focus) return;
  const r = rectOf(focus);

  const mark = z => {
    ctx.fillStyle = 'rgba(168,52,79,.12)'; ctx.fillRect(X(z.x), Y(z.y), Lg(z.w), Lg(z.h));
    ctx.strokeStyle = C.alert; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    ctx.strokeRect(X(z.x), Y(z.y), Lg(z.w), Lg(z.h)); ctx.setLineDash([]);
  };
  S.doors.forEach(d => blocksDoor(focus, d) && mark(doorZone(d)));
  S.windows.forEach(w => blocksWindow(focus, w) && mark(winZone(w)));
  S.furn.forEach(o => o.id !== focus.id && collide(focus, o) && mark(rectOf(o)));

  const lines = [focus.name + ' 有問題', ...A.issues[focus.id].map(t => '・' + t)];
  ctx.font = `15px ${HAND_FONT}`;
  const lh = 22, padX = 12, padY = 10;
  const bw = Math.max(...lines.map(t => ctx.measureText(t).width)) + padX * 2;
  const bh = lines.length * lh + padY * 2 - 4;
  const cssW = parseFloat(cv.style.width), cssH = parseFloat(cv.style.height);
  let bx = X(r.x + r.w / 2) - bw / 2;
  let by = Y(r.y + r.h) + 14, below = true;
  if (by + bh > cssH - 4) { by = Y(r.y) - 14 - bh; below = false; }
  if (by < 4) { by = Math.min(cssH - bh - 4, Y(r.y + r.h / 2) - bh / 2); below = null; }
  bx = Math.min(Math.max(4, bx), cssW - bw - 4);

  ctx.save();
  ctx.shadowColor = 'rgba(28,27,25,.25)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
  ctx.fillStyle = C.paper;
  roundRect(bx, by, bw, bh, 6); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = C.alert; ctx.lineWidth = 1.5; roundRect(bx, by, bw, bh, 6); ctx.stroke();
  if (below !== null) {
    const ax = Math.min(Math.max(bx + 14, X(r.x + r.w / 2)), bx + bw - 14), ay = below ? by : by + bh;
    ctx.fillStyle = C.paper; ctx.beginPath();
    ctx.moveTo(ax - 7, ay); ctx.lineTo(ax, ay + (below ? -8 : 8)); ctx.lineTo(ax + 7, ay); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(ax - 7, ay); ctx.lineTo(ax, ay + (below ? -8 : 8)); ctx.lineTo(ax + 7, ay); ctx.stroke();
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  lines.forEach((t, i) => {
    ctx.fillStyle = i ? C.ink : C.alert;
    ctx.font = `${i ? '' : '700 '}15px ${HAND_FONT}`;
    ctx.fillText(t, bx + padX, by + padY + i * lh);
  });
}
function roundRect(x, y, w, h, rad) {
  ctx.beginPath(); ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + h, rad); ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath();
}
function dimLine(x1, y1, x2, y2) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  const t = 5;
  if (y1 === y2) { ctx.moveTo(x1, y1 - t); ctx.lineTo(x1, y1 + t); ctx.moveTo(x2, y2 - t); ctx.lineTo(x2, y2 + t); }
  else { ctx.moveTo(x1 - t, y1); ctx.lineTo(x1 + t, y1); ctx.moveTo(x2 - t, y2); ctx.lineTo(x2 + t, y2); }
  ctx.stroke();
}
function openingRect(o, X, Y, Lg) {
  const { W, L } = S.room;
  switch (o.wall) {
    case 'top':    return { x: X(o.pos), y: Y(0) - WALL, w: Lg(o.width), h: WALL, horizontal: true };
    case 'bottom': return { x: X(o.pos), y: Y(L), w: Lg(o.width), h: WALL, horizontal: true };
    case 'left':   return { x: X(0) - WALL, y: Y(o.pos), w: WALL, h: Lg(o.width) };
    default:       return { x: X(W), y: Y(o.pos), w: WALL, h: Lg(o.width) };
  }
}

/* ---------- 平面 / 3D 切換 ---------- */
let planMode = '3d';      // 預設用 3D 直接擺；平面圖給想精準對齊的人
function setPlanMode(m) {
  planMode = m;
  $$('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
  $('#boardCanvas').hidden = m !== '2d';
  $('#board3d').hidden = m !== '3d';
  $('#hint2d').hidden = m !== '2d';
  refresh();
}
// 畫目前的檢視：3D 交給 scene3d.js（Room3D），平面圖用 canvas
function drawBoard(A) {
  if (planMode === '3d') window.Room3D?.update(A);
  else draw(A);
}

/* ---------- 復原 / 重做 ----------
   每次畫面更新（拖曳中除外）都比對一次狀態，有變就記一筆。 */
const HIST = [], FUT = [];
const snapState = () => JSON.stringify({ room: S.room, doors: S.doors, windows: S.windows, furn: S.furn, roomType: S.roomType });
function commitHistory() {
  if (S.dragging) return;
  const st = snapState();
  if (HIST.at(-1) === st) return;
  HIST.push(st); if (HIST.length > 80) HIST.shift();
  FUT.length = 0;
  updateUndoButtons();
}
function restoreState(st) {
  const o = JSON.parse(st);
  Object.assign(S.room, o.room); S.doors = o.doors; S.windows = o.windows; S.furn = o.furn;
  if (o.roomType && o.roomType !== S.roomType) { S.roomType = o.roomType; renderPresets(); updateRoomBadge?.(); }
  if (!S.furn.some(f => f.id === S.selected)) S.selected = null;
  nextId = Math.max(nextId, ...S.furn.map(f => f.id + 1));
  $('#roomW').value = S.room.W; $('#roomL').value = S.room.L; $('#roomH').value = S.room.H;
  renderOpenings();
}
function undo() {
  if (HIST.length < 2) return;
  FUT.push(HIST.pop());
  restoreState(HIST.at(-1)); refresh(); updateUndoButtons();
}
function redo() {
  if (!FUT.length) return;
  const st = FUT.pop(); HIST.push(st);
  restoreState(st); refresh(); updateUndoButtons();
}
function updateUndoButtons() {
  $('#undo').disabled = HIST.length < 2;
  $('#redo').disabled = !FUT.length;
}

/* ---------- 介面 ---------- */
function refresh() {
  const A = analyze();
  drawBoard(A);
  commitHistory();
  const n = countIssues(A);
  $('#mWalk').textContent = `${A.walkArea.toFixed(1)} m²`;
  $('#mUsed').textContent = `${Math.round(A.usedRatio * 100)}%`;
  $('#mIssues').textContent = n ? `${n} 個` : '沒有';
  $('#mIssues').classList.toggle('bad', n > 0);
  $('#globalIssues').innerHTML = A.global.map(g => `<div class="global">${esc(g)}</div>`).join('')
    + (A.warn || []).map(g => `<div class="global warn">${esc(g)}</div>`).join('');
  if (!S.dragging && typeof renderShop === 'function') renderShop(A);     // 拖曳中不用一直更新清單
  const sel = S.furn.find(f => f.id === S.selected), selIssues = sel ? A.issues[sel.id] : [];
  $('#boardStatus').hidden = !selIssues.length;
  if (selIssues.length) $('#boardStatus').textContent = `${sel.name}：${selIssues.join('；')}`;
  renderList(A);
}

// 「實際上沒問題」：記住這件家具目前的提醒，之後不再標紅（移動後出現新的問題還是會提醒）
function ackIssues(id, on) {
  const f = S.furn.find(o => o.id === id); if (!f) return;
  if (!on) { delete f.okIssues; toast(`${f.name}的提醒恢復了`); return; }
  const cur = analyze().issues[id].filter(t => !/撞在一起|超出/.test(t));
  f.okIssues = [...new Set([...(f.okIssues || []), ...cur])];
  toast(`好，${f.name}的這個提醒不會再出現（清單裡可以恢復）`);
}
function renderList(A) {
  if (!S.furn.length) { $('#furnList').innerHTML = '<li class="empty">房間還是空的。從上面點一個家具放進來，或到「換風格」讓 AI 推薦。</li>'; return; }
  $('#furnList').innerHTML = S.furn.map(f => {
    const is = A.issues[f.id], sel = f.id === S.selected;
    return `<li class="fitem ${sel ? 'is-sel' : ''} ${is.length ? 'is-bad' : ''} ${isHanging(f) ? 'is-hang' : ''}" data-id="${f.id}">
      <button class="fhead" data-act="sel" aria-expanded="${sel}"><span class="fdot"></span><span class="fname">${esc(f.name)}${f.owned ? `<span class="owned-tag">${f.photo ? '照片裡有' : '房東附'}</span>` : ''}</span>
        <span class="fdim">${f.fixed ? '房間結構・' : ''}${f.w}×${f.d}${f.fixed ? '' : `×${f.h}`}${isHanging(f) ? `，離地 ${zOf(f)}` : ''}</span></button>
      ${is.length ? `<ul class="fissues">${is.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${is.some(x => !/撞在一起|超出/.test(x)) ? '<button class="link-btn ok-btn" data-act="ack">實際上沒問題，不用再提醒</button>' : ''}` : ''}
      ${!is.length && f.okIssues?.length ? '<button class="link-btn ok-btn dim" data-act="unack">恢復這件的提醒</button>' : ''}
      ${sel ? `<div class="fedit">
        <div class="field-row four">
          <label class="field">寬<input type="number" min="1" data-k="w" value="${f.w}"></label>
          <label class="field">深<input type="number" min="1" data-k="d" value="${f.d}"></label>
          <label class="field">高<input type="number" min="1" data-k="h" value="${f.h}"></label>
          <label class="field">離地<input type="number" min="0" data-k="z" value="${zOf(f)}"></label>
        </div>
        <p class="note">離地：家具底部離地板幾公分。放在地上填 0，吊櫃、層板這類裝在牆上的才需要填。</p>
        ${f.fixed ? '' : `<label class="check owned-check"><input type="checkbox" data-owned ${f.owned ? 'checked' : ''}>${f.photo || S.furn.some(o => o.photo) ? '我本來就有（照片沒偵測到的也算）' : '房東附的'}（不用買、幫我挑家具不會換掉它）</label>`}
        <div class="actions"><button class="btn secondary" data-act="rot">轉向（順時針 90°）</button><button class="btn danger" data-act="del">移除</button></div>
      </div>` : ''}
    </li>`;
  }).join('');
}

function renderOpenings() {
  const sel = o => `<select data-k="wall" aria-label="在哪面牆">${Object.entries(WALLS).map(([k, v]) => `<option value="${k}" ${o.wall === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
  const num = (k, v, label) => `<input data-k="${k}" type="number" min="0" value="${v}" aria-label="${label}">`;
  const del = '<button class="icon-btn" data-k="del" aria-label="刪除">×</button>';
  $('#doors').innerHTML = (S.doors.length ? '<div class="opening door head"><span>牆</span><span>位置</span><span>寬</span><span>門高</span><span></span></div>' : '') +
    S.doors.map((o, i) => `<div class="opening door" data-kind="doors" data-i="${i}">${sel(o)}${num('pos', o.pos, '位置（cm）')}${num('width', o.width, '寬度（cm）')}${num('dh', o.dh ?? 210, '門高（cm）')}${del}
      <label style="grid-column:1/-1;display:flex;gap:6px;align-items:center;font-size:12px;color:var(--ink-soft);margin:0 0 6px">
        <input type="checkbox" data-k="out" style="width:auto" ${o.out ? 'checked' : ''}>往外開（開門不佔房間空間，門後也能放家具）</label></div>`).join('');
  $('#windows').innerHTML = (S.windows.length ? '<div class="opening win head"><span>牆</span><span>位置</span><span>寬</span><span>窗台</span><span>窗高</span><span></span></div>' : '') +
    S.windows.map((o, i) => `<div class="opening win" data-kind="windows" data-i="${i}">${sel(o)}${num('pos', o.pos, '位置（cm）')}${num('width', o.width, '寬度（cm）')}${num('sill', o.sill ?? 90, '窗台離地高度（cm）')}${num('wh', o.wh ?? 120, '窗戶高度（cm）')}${del}
      <label style="grid-column:1/-1;display:flex;gap:6px;align-items:center;font-size:12px;color:var(--ink-soft);margin:0 0 6px">
        <input type="checkbox" data-k="door" style="width:auto" ${o.door ? 'checked' : ''}>可以進出（落地窗通往陽台，前面要留走道）</label></div>`).join('');
}

function renderPresets() {
  // draggable：可以直接把家具拖進 3D 房間
  const chip = ([n, w, d, h, z], i) => `<button class="chip ${z ? 'hang' : ''}" data-i="${i}" draggable="true" title="點一下自動擺放，或直接拖進房間">${n}<small>${z ? `離地 ${z}` : `${w}×${d}`}</small></button>`;
  const common = (typeof ROOM_INFO !== 'undefined' && S.roomType) ? ROOM_INFO[S.roomType].common : [];
  const rank = p => { const k = common.indexOf(p[0]); return k < 0 ? 99 : k; };
  const sorted = PRESETS.map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]));
  const floor = sorted.filter(([p]) => !p[4]);
  const nCommon = floor.filter(([p]) => rank(p) < 99).length;
  $('#presets').innerHTML = floor.map(([p, i], k) => (k === nCommon && nCommon ? '<span class="chip-sep">其他家具</span>' : '') + chip(p, i)).join('');
  $('#presetsHang').innerHTML = sorted.filter(([p]) => p[4]).map(([p, i]) => chip(p, i)).join('');
}

function tryAdd(name, w, d, h, z = 0) {
  const before = countIssues(analyze());
  const ok = addFurniture(name, w, d, h, z);
  const A = ok ? analyze() : null;
  const is = ok ? A.issues[ok.id] : [];
  if (ok && is.length) toast(`已放入${ok.name}，但${is[0]}。可以拖曳調整位置`, 'bad');
  else if (ok && countIssues(A) > before) toast(`已放入${ok.name}，但讓房間多了問題（${A.global[0] || '其他家具被擋住'}）。可以拖曳調整位置`, 'bad');
  else if (ok) toast(`已放入${ok.name}`);
  else toast(`${name}放不下：房間裡沒有空位了${z ? '（裝在牆上的要靠牆）' : ''}`, 'bad');
  return ok;
}

/* 從家具清單拖進 3D 房間：放在滑鼠放開的位置（中心點），會自動貼齊牆和其他家具。
   懸空的家具（吊櫃、層板…）一定要靠牆，所以會自動貼到最近的那面牆。 */
function furnitureAt(name, w, d, h, z, cx, cy, id = 0) {
  const { W, L } = S.room;
  const f = { id, name, w: +w, d: +d, h: +h, z: Math.max(0, +z || 0), x: 0, y: 0, rot: 0 };
  if (isHanging(f)) {
    const dist = { top: cy, bottom: L - cy, left: cx, right: W - cx };
    const wall = Object.keys(dist).reduce((a, b) => dist[a] <= dist[b] ? a : b);
    f.rot = wall === 'left' || wall === 'right' ? 1 : 0;
    const r = rectOf(f);
    f.x = wall === 'left' ? 0 : wall === 'right' ? W - r.w : Math.round(cx - r.w / 2);
    f.y = wall === 'top' ? 0 : wall === 'bottom' ? L - r.h : Math.round(cy - r.h / 2);
  } else {
    const r = rectOf(f), pos = snapPosition(f, cx - r.w / 2, cy - r.h / 2);
    f.x = pos.x; f.y = pos.y;
  }
  const r = rectOf(f);
  f.x = Math.min(Math.max(0, f.x), W - r.w);
  f.y = Math.min(Math.max(0, f.y), L - r.h);
  return f;
}
function dropFurniture(presetIdx, cx, cy) {
  const [name, w, d, h, z] = PRESETS[presetIdx];
  const { W, L } = S.room;
  const f0 = furnitureAt(name, w, d, h, z, cx, cy, nextId);
  if (rectOf(f0).w > W || rectOf(f0).h > L) { toast(`${name}比房間還大，放不進去`, 'bad'); return null; }
  nextId++;
  S.furn.push(f0); S.selected = f0.id;
  refresh();
  const is = analyze().issues[f0.id];
  toast(is.length ? `已放入${name}，但${is[0]}` : `已放入${name}`, is.length ? 'bad' : '');
  return f0;
}

/* 房間形狀：柱子／管道間、切掉一個角（L 型房間）。
   這些是房間結構（fixed），自動排、加家具都不會移動它們，只會避開；使用者可以拖曳、改寬深 */
function addStructure(kind) {
  const { W, L, H } = S.room;
  const f = kind === 'pillar'
    ? { id: nextId++, name: '柱子', w: 40, d: 40, h: H, z: 0, x: W - 40, y: 0, rot: 0, fixed: true }
    : { id: nextId++, name: '缺角', w: Math.round(W * 0.3 / 5) * 5, d: Math.round(L * 0.3 / 5) * 5, h: H, z: 0, x: 0, y: 0, rot: 0, fixed: true };
  if (kind !== 'pillar') { f.x = W - f.w; f.y = L - f.d; }
  S.furn.push(f); S.selected = f.id;
  refresh();
  toast(kind === 'pillar' ? '加了一根柱子：拖曳到實際的位置，寬、深可以在下面清單改' : '切掉了右下角：拖曳到實際缺角的位置，寬、深可以在下面清單改');
}

function bindPlan() {
  $('#addPillar').onclick = () => addStructure('pillar');
  $('#addNotch').onclick = () => addStructure('notch');
  const onChip = e => { const b = e.target.closest('.chip'); if (b) tryAdd(...PRESETS[b.dataset.i]); };
  $('#presets').onclick = onChip;
  $('#presetsHang').onclick = onChip;
  // 拖曳家具：把是哪一個家具記在 dataTransfer，3D 那邊放開時讀取
  ['#presets', '#presetsHang'].forEach(sel => $(sel).addEventListener('dragstart', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    e.dataTransfer.setData('text/plain', 'preset:' + b.dataset.i);
    e.dataTransfer.effectAllowed = 'copy';
    window.draggingPreset = +b.dataset.i;
  }));
  document.addEventListener('dragend', () => { window.draggingPreset = null; window.Room3D?.clearGhost(); });
  $('#undo').onclick = undo;
  $('#redo').onclick = redo;
  document.addEventListener('keydown', e => {
    if (!$('#view-plan').classList.contains('is-active')) return;
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); }
  });
  $('#mIssues').onclick = () => {
    const A = analyze(), bad = S.furn.filter(f => A.issues[f.id].length);
    if (!bad.length) { if (A.global.length) toast(A.global[0], 'bad'); return; }
    const i = bad.findIndex(f => f.id === S.selected);
    S.selected = bad[(i + 1) % bad.length].id;
    refresh();
    window.Room3D?.focusSelected();
    $('.board').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  $('#addFurn').onclick = () => tryAdd($('#fName').value, $('#fW').value, $('#fD').value, $('#fH').value, $('#fZ').value);
  $$('.seg button').forEach(b => b.onclick = () => setPlanMode(b.dataset.mode));

  $('#furnList').addEventListener('click', e => {
    const li = e.target.closest('.fitem'); if (!li) return;
    const id = +li.dataset.id, act = e.target.closest('[data-act]')?.dataset.act;
    // 點在輸入框上不要重畫清單，不然輸入框會被換掉、沒辦法打字
    if (!act) return;
    if (act === 'sel') S.selected = S.selected === id ? null : id;
    if (act === 'rot') rotate(id);
    if (act === 'del') removeFurn(id);
    if (act === 'ack' || act === 'unack') ackIssues(id, act === 'ack');
    refresh();
  });
  // 打字時即時更新平面圖，但不重畫清單（保留游標）；離開輸入框或按 Enter 才整理清單
  const applySize = (e, rerender) => {
    const li = e.target.closest('.fitem'), k = e.target.dataset.k; if (!li || !k) return;
    const f = S.furn.find(f => f.id === +li.dataset.id);
    if (e.target.value === '' && !rerender) return;
    f[k] = k === 'z' ? Math.max(0, +e.target.value || 0) : Math.max(1, +e.target.value || 1);
    if (rerender) {
      // 等焦點移到下一格（例如按 Tab）之後再重畫，重畫完把游標放回原本那一格
      setTimeout(() => {
        const a = document.activeElement, ak = a?.dataset?.k, aid = a?.closest?.('.fitem')?.dataset.id;
        refresh();
        if (ak && aid) $(`.fitem[data-id="${aid}"] [data-k="${ak}"]`)?.focus();
      });
    } else {
      drawBoard(analyze());
    }
  };
  $('#furnList').addEventListener('change', e => {
    if (!e.target.matches('[data-owned]')) return;
    const f = S.furn.find(o => o.id === +e.target.closest('.fitem').dataset.id);
    if (f) { f.owned = e.target.checked; if (S.furn.some(o => o.photo && o.id !== f.id)) f.photo = f.owned; refresh(); }
  });
  $('#furnList').addEventListener('input', e => applySize(e, false));
  $('#furnList').addEventListener('change', e => applySize(e, true));
  $('#furnList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.k) e.target.blur(); });

  const onOpening = e => {
    const r = e.target.closest('.opening'); if (!r || !r.dataset.kind) return;
    const arr = S[r.dataset.kind], i = +r.dataset.i, k = e.target.dataset.k;
    if (k === 'del') { arr.splice(i, 1); renderOpenings(); }
    else if (k === 'door' || k === 'out') arr[i][k] = e.target.checked;
    else if (k) arr[i][k] = k === 'wall' ? e.target.value : Math.max(0, +e.target.value || 0);
    refresh();
  };
  ['#doors', '#windows'].forEach(s => {
    $(s).addEventListener('change', onOpening);
    $(s).addEventListener('click', e => e.target.dataset.k === 'del' && onOpening(e));
  });
  $('#addDoor').onclick = () => { S.doors.push({ wall: 'left', pos: 20, width: 80, dh: 210 }); renderOpenings(); refresh(); };
  $('#addWin').onclick = () => { S.windows.push({ wall: 'right', pos: 60, width: 100, sill: 90, wh: 120, door: false }); renderOpenings(); refresh(); };
  ['#roomW', '#roomL', '#roomH'].forEach(s => $(s).addEventListener('change', () => {
    S.room.W = Math.max(100, +$('#roomW').value || 350);
    S.room.L = Math.max(100, +$('#roomL').value || 300);
    S.room.H = Math.max(180, +$('#roomH').value || 260);
    refresh();
  }));
  $('#showPath').onchange = refresh;
  $('#aisle').onchange = refresh;

  // 拖曳、雙擊旋轉、鍵盤（平面圖模式）
  let drag = null;
  const toCm = e => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left - PAD) / scale, y: (e.clientY - b.top - PAD) / scale }; };
  // 點擊時優先選到「最上層」的：懸空 → 落地 → 地毯
  const hit = p => [...S.furn].sort((a, b) => (isFlat(a) ? 2 : isHanging(a) ? 0 : 1) - (isFlat(b) ? 2 : isHanging(b) ? 0 : 1))
    .find(f => { const r = rectOf(f); return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; });
  cv.addEventListener('pointerdown', e => {
    const p = toCm(e), f = hit(p);
    S.selected = f ? f.id : null;
    if (f) { drag = { f, dx: p.x - f.x, dy: p.y - f.y }; S.dragging = true; cv.setPointerCapture(e.pointerId); cv.classList.add('dragging'); }
    refresh();
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) {
      const f = hit(toCm(e)), id = f ? f.id : null;
      cv.style.cursor = f ? 'grab' : 'default';
      if (id !== S.hover) { S.hover = id; refresh(); }
      return;
    }
    const p = toCm(e), r = rectOf(drag.f);
    const pos = snapPosition(drag.f, p.x - drag.dx, p.y - drag.dy);
    drag.f.x = Math.min(Math.max(0, pos.x), S.room.W - r.w);
    drag.f.y = Math.min(Math.max(0, pos.y), S.room.L - r.h);
    refresh();
  });
  const endDrag = () => {
    if (drag) {
      const is = analyze().issues[drag.f.id];
      if (is?.length) toast(`${drag.f.name}：${is[0]}`, 'bad');
    }
    const was = !!drag;
    drag = null; S.dragging = false; cv.classList.remove('dragging');
    if (was) commitHistory();
  };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('pointerleave', () => { if (S.hover !== null) { S.hover = null; refresh(); } });
  cv.addEventListener('dblclick', e => { const f = hit(toCm(e)); if (f) { rotate(f.id); refresh(); } });
  document.addEventListener('keydown', e => {
    if (!S.selected || !$('#view-plan').classList.contains('is-active')) return;
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === 'r' || e.key === 'R') { rotate(S.selected); refresh(); }
    if (e.key === 'Delete' || e.key === 'Backspace') { removeFurn(S.selected); refresh(); }
  });
  window.addEventListener('resize', () => { if ($('#view-plan').classList.contains('is-active')) refresh(); });
}

/* 磁吸對齊：家具邊緣靠近牆或其他家具的邊緣 8 cm 以內，就自動貼齊 */
const MAGNET = 8;
function snapPosition(f, rawX, rawY) {
  const r = rectOf(f), { W, L } = S.room;
  const others = S.furn.filter(o => o.id !== f.id && !isFlat(o)).map(rectOf);
  const xLines = [0, W, ...others.flatMap(o => [o.x, o.x + o.w])];
  const yLines = [0, L, ...others.flatMap(o => [o.y, o.y + o.h])];
  const snapAxis = (raw, size, lines) => {
    let best = null;
    for (const line of lines) for (const cand of [line, line - size]) {
      const dist = Math.abs(cand - raw);
      if (dist <= MAGNET && (!best || dist < best.dist)) best = { v: cand, dist };
    }
    return best ? best.v : Math.round(raw / 5) * 5;
  };
  return { x: snapAxis(rawX, r.w, xLines), y: snapAxis(rawY, r.h, yLines) };
}

// 旋轉 90°：正面順時針轉到下一個方向（四個方向輪流），記住使用者轉的方向
function rotate(id) {
  const f = S.furn.find(f => f.id === id); if (!f) return;
  if (isHanging(f)) { f.rot = f.rot ? 0 : 1; delete f.face; return; }      // 掛牆的：背一定靠牆
  const d = frontDir(f), nd = { x: -d.y, y: d.x };
  f.rot = nd.x ? 1 : 0; f.face = nd;
}
function removeFurn(id) { S.furn = S.furn.filter(f => f.id !== id); if (S.selected === id) S.selected = null; }
