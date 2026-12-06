/* =========================================================
   3D 預覽：把平面圖的家具（位置＋長寬高＋離地高度）立起來，
   畫成「掀開屋頂、從斜上方往下看」的方塊模型。
   - 平面圖頁：讓使用者看到懸空家具真正的高度
   - 換風格頁：當作「照我的擺法生成」時給 AI 的參考圖
   作法：自己寫的簡易 3D 投影（旋轉＋斜投影）＋畫家演算法（由遠畫到近）。
   ========================================================= */
const view3d = { angle: 0 };    // 0～3：從四個角落看

const C3 = {
  floor: '#E8DAC0', plank: 'rgba(143,109,58,.13)',
  wallA: '#E6E9E3', wallB: '#D8DDD5', wallTop: '#1F3A2E', stub: '#C9D2C7',
  glass: '#BFD8E2', frame: '#55695E', door: '#B58C5A',
  top: '#DDBF90', sideA: '#BE9B66', sideB: '#9F7D4B', edge: 'rgba(31,58,46,.55)',
  badTop: '#EFCCD4', badA: '#D9A2AF', badB: '#C48896',
  rug: 'rgba(169,187,162,.75)',
};

// orbit：規劃擺放的 3D 預覽可以用滑鼠自由旋轉（az 水平角度、el 俯視角度，單位：度）
const orbit = { az: 45, el: 30 };

/* free = true：用 orbit 的角度，而且畫布大小固定（旋轉時畫面才不會一直跳） */
function render3D(canvas, { issues = {}, labels = true, fitWidth = 800, maxHeight = 620, free = false } = {}) {
  const { W, L, H } = S.room;
  const az = (free ? orbit.az : [45, 135, 225, 315][view3d.angle]) * Math.PI / 180;
  const el = (free ? orbit.el : 30) * Math.PI / 180;
  const ca = Math.cos(az), sa = Math.sin(az), se = Math.sin(el), ce = Math.cos(el);
  const cx0 = W / 2, cy0 = L / 2;
  // 投影：先繞房間中心旋轉，再斜著看。d 越大代表越靠近鏡頭
  const proj = (x, y, z) => {
    const dx = x - cx0, dy = y - cy0;
    const rx = dx * ca - dy * sa, ry = dx * sa + dy * ca;
    return { x: rx, y: ry * se - z * ce, d: ry };
  };
  const facing = (nx, ny) => nx * sa + ny * ca;      // > 0 代表這一面朝向鏡頭

  // 依房間大小決定縮放
  const corners = [];
  for (const x of [0, W]) for (const y of [0, L]) for (const z of [0, H]) corners.push(proj(x, y, z));
  let minX = Math.min(...corners.map(p => p.x)), maxX = Math.max(...corners.map(p => p.x));
  let minY = Math.min(...corners.map(p => p.y)), maxY = Math.max(...corners.map(p => p.y));
  if (free) {
    // 用房間對角線當範圍：不管轉到哪個角度，房間都裝得下，畫布大小也不變
    const r = Math.hypot(W, L) / 2;
    minX = -r; maxX = r; minY = -r * se - H * ce; maxY = r * se;
  }
  const pad = 24;
  const s = Math.min((fitWidth - 2 * pad) / (maxX - minX), (maxHeight - 2 * pad) / (maxY - minY));
  const cssW = Math.round((maxX - minX) * s + 2 * pad), cssH = Math.round((maxY - minY) * s + 2 * pad);
  const dpr = labels ? (window.devicePixelRatio || 1) : 1;
  canvas.width = cssW * dpr; canvas.height = cssH * dpr;
  if (labels) { canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px'; }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = labels ? '#00000000' : '#F4F5F1';
  g.clearRect(0, 0, cssW, cssH);
  if (!labels) g.fillRect(0, 0, cssW, cssH);
  const P = (x, y, z) => { const p = proj(x, y, z); return [pad + (p.x - minX) * s, pad + (p.y - minY) * s]; };
  const poly = (pts, fill, stroke, lw = 1) => {
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  };

  /* ---- 地板（木地板紋路） ---- */
  poly([P(0, 0, 0), P(W, 0, 0), P(W, L, 0), P(0, L, 0)], C3.floor, C3.edge);
  g.strokeStyle = C3.plank; g.lineWidth = 1;
  for (let y = 20; y < L; y += 20) { const a = P(0, y, 0), b = P(W, y, 0); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }

  /* ---- 牆：遠的兩面畫全高，近的兩面切掉只留矮矮一截，才看得到裡面 ---- */
  const walls = [
    { id: 'top',    a: [0, 0], b: [W, 0], n: [0, -1] },
    { id: 'right',  a: [W, 0], b: [W, L], n: [1, 0] },
    { id: 'bottom', a: [0, L], b: [W, L], n: [0, 1] },
    { id: 'left',   a: [0, 0], b: [0, L], n: [-1, 0] },
  ];
  const along = (w, t, z) => P(w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t, z);
  const len = w => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  const isBack = w => facing(w.n[0], w.n[1]) < 0;   // 牆的外側背對鏡頭 → 是遠處的牆
  const STUB = 14;

  walls.filter(isBack).forEach((w, i) => {
    const Lw = len(w);
    poly([along(w, 0, 0), along(w, 1, 0), along(w, 1, H), along(w, 0, H)], i ? C3.wallB : C3.wallA, C3.edge);
    S.windows.filter(o => o.wall === w.id).forEach(o => {
      const t0 = o.pos / Lw, t1 = (o.pos + o.width) / Lw, z0 = o.sill ?? 90, z1 = z0 + (o.wh ?? 120);
      poly([along(w, t0, z0), along(w, t1, z0), along(w, t1, z1), along(w, t0, z1)], C3.glass, C3.frame, 2);
      const tm = (t0 + t1) / 2;                                    // 中間窗框
      g.beginPath(); g.moveTo(...along(w, tm, z0)); g.lineTo(...along(w, tm, z1)); g.strokeStyle = C3.frame; g.lineWidth = 1.5; g.stroke();
    });
    S.doors.filter(o => o.wall === w.id).forEach(o => {
      const t0 = o.pos / Lw, t1 = (o.pos + o.width) / Lw, z1 = o.dh ?? 210;
      poly([along(w, t0, 0), along(w, t1, 0), along(w, t1, z1), along(w, t0, z1)], C3.door, C3.frame, 1.5);
    });
    g.beginPath(); g.moveTo(...along(w, 0, H)); g.lineTo(...along(w, 1, H)); g.strokeStyle = C3.wallTop; g.lineWidth = 3; g.stroke();
  });

  /* ---- 家具 ---- */
  const zOf3 = f => f.z || 0;
  const flat = f => zOf3(f) === 0 && f.h <= 3;
  const items = S.furn.map(f => {
    const r = rectOf(f), c = proj(r.x + r.w / 2, r.y + r.h / 2, 0);
    return { f, r, d: c.d };
  });
  // 由遠畫到近；位置重疊的話，低的先畫（吊櫃畫在書桌之後）
  items.sort((a, b) => {
    if (flat(a.f) !== flat(b.f)) return flat(a.f) ? -1 : 1;
    if (overlap(a.r, b.r)) return zOf3(a.f) - zOf3(b.f);
    return a.d - b.d;
  });

  items.forEach(({ f, r }) => {
    const z0 = zOf3(f), z1 = z0 + f.h, bad = issues[f.id]?.length;
    const x0 = r.x, x1 = r.x + r.w, y0 = r.y, y1 = r.y + r.h;
    // 給 AI 的圖：每件家具一個顏色，文字說明裡用顏色對應「這個方塊是什麼」
    const tint = labels ? null : aiColorOf(f);
    if (flat(f)) {
      poly([P(x0, y0, .5), P(x1, y0, .5), P(x1, y1, .5), P(x0, y1, .5)], tint ? tint.top : C3.rug, C3.edge, .8);
    } else if (tint) {
      const sides = [
        { n: [0, -1], pts: [[x0, y0], [x1, y0]] }, { n: [1, 0], pts: [[x1, y0], [x1, y1]] },
        { n: [0, 1], pts: [[x1, y1], [x0, y1]] }, { n: [-1, 0], pts: [[x0, y1], [x0, y0]] },
      ];
      sides.filter(sd => facing(...sd.n) > 0).forEach(sd => {
        const [[ax, ay], [bx, by]] = sd.pts;
        poly([P(ax, ay, z0), P(bx, by, z0), P(bx, by, z1), P(ax, ay, z1)], Math.abs(sd.n[0]) > 0 ? tint.a : tint.b, C3.edge);
      });
      poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], tint.top, C3.edge);
    } else {
      const sides = [
        { n: [0, -1], pts: [[x0, y0], [x1, y0]] }, { n: [1, 0], pts: [[x1, y0], [x1, y1]] },
        { n: [0, 1], pts: [[x1, y1], [x0, y1]] }, { n: [-1, 0], pts: [[x0, y1], [x0, y0]] },
      ];
      sides.filter(sd => facing(...sd.n) > 0).forEach(sd => {
        const [[ax, ay], [bx, by]] = sd.pts;
        const shadeA = Math.abs(sd.n[0]) > 0;
        poly([P(ax, ay, z0), P(bx, by, z0), P(bx, by, z1), P(ax, ay, z1)],
          bad ? (shadeA ? C3.badA : C3.badB) : (shadeA ? C3.sideA : C3.sideB), C3.edge);
      });
      poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], bad ? C3.badTop : C3.top, C3.edge);
      // 懸空家具：在地板上畫一個淡淡的投影，看得出它離地
      if (z0 > 0 && labels) {
        g.save(); g.setLineDash([4, 4]);
        poly([P(x0, y0, 0), P(x1, y0, 0), P(x1, y1, 0), P(x0, y1, 0)], 'rgba(31,58,46,.06)', 'rgba(31,58,46,.35)', 1);
        g.restore();
      }
    }
    if (labels) {
      const [tx, ty] = P((x0 + x1) / 2, (y0 + y1) / 2, z1);
      g.font = `700 13px ${HAND_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 3; g.strokeStyle = 'rgba(248,249,246,.9)'; g.strokeText(f.name, tx, ty);
      g.fillStyle = bad ? C.alert : C.ink; g.fillText(f.name, tx, ty);
    }
  });

  /* ---- 近處的矮牆（切開的部分），門的位置留缺口 ---- */
  walls.filter(w => !isBack(w)).forEach(w => {
    const Lw = len(w);
    const gaps = S.doors.filter(o => o.wall === w.id).map(o => [o.pos / Lw, (o.pos + o.width) / Lw]).sort((a, b) => a[0] - b[0]);
    let t = 0;
    [...gaps, [1, 1]].forEach(([g0, g1]) => {
      if (g0 > t) poly([along(w, t, 0), along(w, g0, 0), along(w, g0, STUB), along(w, t, STUB)], C3.stub, C3.edge);
      t = Math.max(t, g1);
    });
  });

  return { width: cssW, height: cssH };
}

/* 給 AI 用：沒有文字標籤、固定寬度的參考圖 */
async function render3DForAI(width = 1024) {
  const c = document.createElement('canvas');
  render3D(c, { labels: false, fitWidth: width, maxHeight: Math.round(width * .78) });
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  return { blob, b64: await blobToB64(blob), w: c.width, h: c.height, dataUrl: c.toDataURL('image/jpeg', .9) };
}

/* 給 AI 的參考圖：每件家具一個好分辨的顏色（避開窗戶的淺藍和門的咖啡色） */
const AI_COLORS = [
  ['red', 0], ['yellow', 50], ['green', 125], ['purple', 275], ['orange', 25],
  ['teal', 172], ['pink', 325], ['violet-blue', 230], ['lime', 85], ['magenta', 300],
];
function aiColorOf(f) {
  const i = Math.max(0, S.furn.findIndex(o => o.id === f.id));
  const [name, hue] = AI_COLORS[i % AI_COLORS.length];
  const dark = i >= AI_COLORS.length;   // 超過 10 件：同色相、深一點
  const l = dark ? 48 : 66;
  return { name: (dark ? 'dark ' : '') + name, top: `hsl(${hue},62%,${l + 8}%)`, a: `hsl(${hue},55%,${l - 6}%)`, b: `hsl(${hue},50%,${l - 16}%)` };
}

// 常見家具的英文名稱：AI 看英文比較不會猜錯
const FURN_EN = {
  單人床: 'single bed', 雙人床: 'double bed', 書桌: 'desk', 椅子: 'chair', 衣櫃: 'wardrobe', 書櫃: 'bookshelf',
  床頭櫃: 'nightstand', 雙人沙發: 'two-seat sofa', 沙發: 'sofa', 茶几: 'coffee table', 電視櫃: 'low TV cabinet',
  穿衣鏡: 'standing full-length mirror', 地毯: 'rug', 吊櫃: 'wall-mounted cabinet', 牆面層板: 'wall shelf',
  壁掛電視: 'wall-mounted TV', 冷氣: 'wall-mounted air conditioner', 梳妝台: 'dressing table', 鞋櫃: 'shoe cabinet',
  餐桌: 'dining table', 收納櫃: 'storage cabinet', 單椅: 'armchair', 邊桌: 'side table', 落地燈: 'floor lamp',
};
const furnEn = name => FURN_EN[name] || Object.entries(FURN_EN).find(([zh]) => name.includes(zh))?.[1];

/* 給 AI 的文字說明：用顏色對應每個方塊，並說明它在畫面上的位置、靠哪面牆、多大、多高 */
/* info：3D 鏡頭提供的 { view(x, y) → { sx 左右 -1～1, d 前後 -1～1 }, near(牆) → 是不是靠近鏡頭被切掉的牆 }
   沒有 3D 時，用舊的四個角落投影 */
// 每種家具幾件，尤其是椅子：AI 很常在書桌椅後面多畫一張
function countLine() {
  const n = {}; S.furn.filter(f => !f.fixed).forEach(f => { const k = furnKind(f); n[k] = (n[k] || 0) + 1; });
  const seats = (n.chair || 0) + (n.armchair || 0) + (n.sofa || 0);
  const parts = Object.entries(n).filter(([k]) => k !== 'rug').map(([k, c]) => `${c} ${typeof EN_KIND !== 'undefined' && EN_KIND[k] || k}${c > 1 ? 's' : ''}`);
  return `Furniture count, exactly: ${parts.join(', ')}. That means exactly ${seats || 'no'} seat${seats === 1 ? '' : 's'} in total (chairs, stools, armchairs and sofas together): do not draw any extra chair or stool anywhere, not even a second chair behind or next to the desk chair, and no extra table.`;
}
function describeLayoutForAI(info = null) {
  const { W, L, H } = S.room;
  const az = [45, 135, 225, 315][view3d.angle] * Math.PI / 180, ca = Math.cos(az), sa = Math.sin(az);
  const R = Math.hypot(W, L) / 2;
  const walls = { top: [W / 2, 0, 0, -1], bottom: [W / 2, L, 0, 1], left: [0, L / 2, -1, 0], right: [W, L / 2, 1, 0] };
  // sx 越大越右邊，d 越大越靠近鏡頭（畫面下方）
  const view = info ? info.view : (x, y) => { const dx = x - W / 2, dy = y - L / 2; return { sx: (dx * ca - dy * sa) / R, d: (dx * sa + dy * ca) / R }; };
  const isNear = info ? info.near : id => { const [, , nx, ny] = walls[id]; return nx * sa + ny * ca >= 0; };
  const wallLabel = id => {
    const [x, y] = walls[id], v = view(x, y);
    const side = v.sx < -0.25 ? '-left' : v.sx > 0.25 ? '-right' : '';
    if (isNear(id)) return `the cut-away near${side} wall`;
    return `the back${side} wall`;
  };
  const spot = (x, y) => {
    const v = view(x, y);
    const h = v.sx < -.3 ? 'left' : v.sx > .3 ? 'right' : 'center';
    const d = v.d < -.3 ? 'back' : v.d > .3 ? 'front' : 'middle';
    return d === 'middle' && h === 'center' ? 'the middle' : `the ${d}-${h}`;
  };
  const lines = S.furn.filter(f => !f.fixed).map(f => {
    const r = rectOf(f), touch = [];
    if (r.y <= .5) touch.push('top'); if (r.y + r.h >= L - .5) touch.push('bottom');
    if (r.x <= .5) touch.push('left'); if (r.x + r.w >= W - .5) touch.push('right');
    const where = touch.length ? `against ${touch.map(wallLabel).join(' and ')}` : 'free-standing, not touching any wall';
    const z = f.z || 0;
    const height = z > 0 ? `mounted on the wall, bottom ${z} cm above the floor, ${f.h} cm tall` : (f.h <= 3 ? 'a flat rug on the floor' : `standing on the floor, ${f.h} cm tall`);
    const what = furnEn(f.name) ? `a ${furnEn(f.name)}` : `furniture called "${f.name}" (Traditional Chinese)`;
    return `- The ${aiColorOf(f).name} object is ${what}: ${f.w}×${f.d} cm, ${height}, in ${spot(r.x + r.w / 2, r.y + r.h / 2)} of the image, ${where}.`;
  });
  const openings = [
    ...S.windows.map(o => `a window on ${wallLabel(o.wall)}`),
    ...S.doors.map(o => `a door on ${wallLabel(o.wall)}${o.out ? ' (it opens outward, out of the room)' : ''}`),
  ];
  return [
    `Room: ${W}×${L} cm floor, ceiling ${H} cm.`,
    `Openings: ${openings.join('; ') || 'none'}. These are the ONLY windows and doors: do not add any other door, window or opening anywhere.`,
    countLine(),
    `Each coloured object below is exactly one piece of furniture. Draw exactly these ${S.furn.filter(f => !f.fixed).length} pieces, each at the same place, size and orientation as its coloured object; do not move, swap, merge or replace them, and do not add any other large furniture.`,
    ...lines,
    ...(S.furn.some(f => f.fixed) ? ['The plain wall-coloured blocks are parts of the building (pillars or a cut-off corner of an L-shaped room); keep them as walls.'] : []),
    'The colours only identify the furniture; use real materials and colours of the chosen style instead of these colours (do not make furniture pink, mint, yellow or other identification colours unless the style asks for it).',
  ].join('\n');
}
