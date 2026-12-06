/* =========================================================
   3D 擺放：用 Three.js 把房間和家具畫成 3D，可以直接拖曳家具、旋轉視角
   - 家具模型用程式組出來（床＝床架＋床墊＋枕頭＋床頭板…），尺寸跟輸入的完全一樣
   - 資料沿用 plan.js 的 S（房間、門窗、家具），檢查也沿用 analyze()
   - 也負責「拍照」：從目前的視角產生給 AI 的參考圖
   座標：平面圖的 x → 3D 的 x，平面圖的 y → 3D 的 z，離地高度 → 3D 的 y（單位都是公分）
   ========================================================= */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const host = document.getElementById('room3d');
const tag = document.getElementById('tag3d');
tag.addEventListener('pointerdown', e => e.stopPropagation());
tag.addEventListener('click', e => { const b = e.target.closest('[data-ack3d]'); if (b) { ackIssues(+b.dataset.ack3d, true); refresh(); } });

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  if (!renderer.getContext()) throw new Error('no webgl');
} catch {
  renderer = null;
}

if (!renderer) {
  // 不支援 WebGL：改用平面圖
  document.getElementById('no3d').hidden = false;
  window.Room3D = null;
  document.addEventListener('DOMContentLoaded', () => setPlanMode('2d'));
} else {
  init();
}

function init() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.prepend(renderer.domElement);
  renderer.domElement.style.touchAction = 'none';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#F3EFE8');
  const camera = new THREE.PerspectiveCamera(38, 4 / 3, 5, 20000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.maxPolarAngle = Math.PI * 0.47;      // 不要轉到地板下面
  controls.minDistance = 120;
  controls.maxDistance = 3000;
  controls.screenSpacePanning = true;

  /* ---------- 燈光 ---------- */
  scene.add(new THREE.HemisphereLight('#FFFFFF', '#D8CBB5', 1.6));
  scene.add(new THREE.AmbientLight('#FFFFFF', 0.35));
  const sun = new THREE.DirectionalLight('#FFF4E2', 1.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  /* ---------- 材質 ---------- */
  const std = (color, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const MAT = {
    woodLight: std('#D9BC8F', 0.7), woodMid: std('#B98B5B', 0.7), woodDark: std('#7A5636', 0.7),
    white: std('#F4F2ED', 0.8), cream: std('#ECE5D8', 0.95), fabric: std('#CEC7BA', 1), fabricSoft: std('#DDD6CA', 1),
    blanket: std('#B5C4AE', 1), accent: std('#D9B08C', 1), black: std('#2B2E30', 0.45),
    screen: new THREE.MeshStandardMaterial({ color: '#1C2730', roughness: 0.15, metalness: 0.3, emissive: '#0B1216' }),
    metal: std('#8E9396', 0.35, 0.6), mirror: std('#DDE8EE', 0.05, 0.9),
    plant: std('#6E9A62', 0.9), plantDark: std('#55804B', 0.9), pot: std('#D8CFC2', 0.9), shade: std('#F6EBD6', 1),
    wall: std('#F2EFEA', 0.95), wallEdge: std('#1c1b19', 0.8), stub: std('#D5DBD2', 0.95), doorWood: std('#B58C5A', 0.7),
    glass: new THREE.MeshStandardMaterial({ color: '#BFD8E2', transparent: true, opacity: 0.35, roughness: 0.05 }),
    frame: std('#55695E', 0.6), rugA: std('#C9BBA3', 1), rugB: std('#DCD1BE', 1),
  };
  const BOOKS = ['#A8344F', '#55695E', '#CDA76C', '#8DB6C7', '#E8DCC4', '#2F3337', '#B98B5B', '#A9BBA2'].map(c => std(c, 0.9));

  // 木地板：用 canvas 畫一塊木紋，重複鋪滿
  const floorTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, 256, 256);     // 白底木紋，顏色由風格決定（material.color 相乘）
    for (let i = 0; i < 8; i++) {
      g.fillStyle = `rgba(143,109,58,${0.04 + (i % 3) * 0.025})`; g.fillRect(0, i * 32, 256, 32);
      g.fillStyle = 'rgba(143,109,58,.28)'; g.fillRect(0, i * 32, 256, 1.5);
      const off = (i * 97) % 256; g.fillRect(off, i * 32, 1.5, 32);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  })();
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85, color: '#E3CDA6' });

  /* ---------- 風格：同一組模型，換材質顏色 ----------
     順序和 ai.js 的 STYLES 一樣（日式無印、北歐風、韓系奶油、工業風、現代簡約、復古中古） */
  const THEMES = [
    { woodLight: '#D9B98C', woodMid: '#C49A6C', woodDark: '#A07A52', white: '#F3EEE4', cream: '#E7DDCC', fabric: '#D8CCB6', fabricSoft: '#E5DBC9', blanket: '#C9BBA2', accent: '#B8966C', wall: '#F1EBDF', floor: '#DDBF92', rugA: '#CDBFA6', rugB: '#E2D7C3', metal: '#9C948A', doorWood: '#C9A77A', frame: '#B08F66' },   // 日式無印：暖米白＋原木，全部素色
    { woodLight: '#E8D8BC', woodMid: '#D6C09C', woodDark: '#2B2B2B', white: '#FAFBFB', cream: '#EEF0F1', fabric: '#C7CDD3', fabricSoft: '#E3E7EA', blanket: '#8FA6BA', accent: '#9FB3C4', wall: '#F8F9F9', floor: '#EDE5D6', rugA: '#D5D9DD', rugB: '#F4F5F6', metal: '#2B2B2B', doorWood: '#F2F2F0', frame: '#2B2B2B' },   // 北歐：冷白＋淺灰，霧藍點綴，黑色細節
    { woodLight: '#F2E4CC', woodMid: '#EAD5B5', woodDark: '#DCC2A0', white: '#FFF8EC', cream: '#F8EBD6', fabric: '#F3E3CA', fabricSoft: '#FBF1E2', blanket: '#ECCFAE', accent: '#E6C3A3', wall: '#FBF1E1', floor: '#F0E0C4', rugA: '#F6E9D6', rugB: '#FFF6E8', metal: '#D8C3A2', doorWood: '#F4E9D8', frame: '#E8D4B8' },   // 韓系奶油：奶油、奶茶、象牙
    { woodLight: '#8A6748', woodMid: '#5E4532', woodDark: '#2B2B2B', white: '#D9D6D0', cream: '#BFB8AC', fabric: '#6B4E3A', fabricSoft: '#7D6550', blanket: '#5F6B62', accent: '#A0522D', wall: '#C9C5BE', floor: '#B89A7A', rugA: '#6E6A64', rugB: '#8A857D', metal: '#2B2B2B', doorWood: '#4A4A4A', frame: '#2B2B2B' },
    { woodLight: '#F4F4F4', woodMid: '#B4B8BC', woodDark: '#1E2124', white: '#FFFFFF', cream: '#ECEDEE', fabric: '#9EA3A8', fabricSoft: '#D5D7D9', blanket: '#3A3D40', accent: '#1E2124', wall: '#F5F5F5', floor: '#D9D9D7', rugA: '#B9BCBF', rugB: '#E1E2E3', metal: '#1E2124', doorWood: '#F2F2F2', frame: '#1E2124' },   // 現代簡約：白、冷灰、炭黑
    { woodLight: '#9A6640', woodMid: '#7A4B2A', woodDark: '#5A361E', white: '#F1E8D8', cream: '#E9DCC0', fabric: '#D9A441', fabricSoft: '#E2B65A', blanket: '#2F6F6A', accent: '#2F6F6A', wall: '#EFE6D6', floor: '#C89A6B', rugA: '#B5653A', rugB: '#D9A441', metal: '#B08D57', doorWood: '#7A4B2A', frame: '#5A361E' },
  ];
  let themeIdx = -1, roomColors = null;
  function setTheme(i) {
    const t = THEMES[i] || THEMES[0];
    themeIdx = i;
    for (const k in t) if (MAT[k]) MAT[k].color.set(t[k]);
    floorMat.color.set(t.floor);
    if (roomColors?.wall) MAT.wall.color.set(roomColors.wall);       // 照片或額外要求選的牆面、地板
    if (roomColors?.floor) floorMat.color.set(roomColors.floor);
    dirty = true;
  }
  // 用真實房間照片的牆面、地板顏色（null = 回到風格的顏色）
  function setRoomColors(c) { roomColors = c; setTheme(themeIdx < 0 ? 0 : themeIdx); }

  /* ---------- 小工具：方塊（y 是底部高度）、圓柱 ---------- */
  function box(w, h, d, mat, x = 0, y = 0, z = 0, r = 0) {
    const rr = Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01);
    const g = rr > 0.2 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  function cyl(rTop, rBot, h, mat, x = 0, y = 0, z = 0, seg = 16) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  function ball(r, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat);
    m.position.set(x, y, z); m.castShadow = true;
    return m;
  }
  const rng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  /* ---------- 家具模型 ----------
     每個模型：寬 w 沿 x、深 d 沿 z、高 h 沿 y；正面朝 +z，背面（靠牆那面）朝 -z；底部在 y=0 */
  const smallLamp = (g, x, y, z) => {
    g.add(cyl(4, 5, 2, MAT.woodMid, x, y, z), cyl(0.8, 0.8, 14, MAT.metal, x, y + 2, z), cyl(5, 8, 10, MAT.shade, x, y + 14, z));
  };
  const plantPot = (g, x, y, z, s = 1, rand = Math.random) => {
    g.add(cyl(6 * s, 5 * s, 10 * s, MAT.pot, x, y, z));
    for (let i = 0; i < 5; i++) g.add(ball((5 + rand() * 3) * s, i % 2 ? MAT.plant : MAT.plantDark, x + (rand() - 0.5) * 9 * s, y + (14 + rand() * 7) * s, z + (rand() - 0.5) * 9 * s));
  };
  const doorFronts = (g, w, h, d, y0, n, handle = true) => {
    for (let i = 1; i < n; i++) g.add(box(0.8, h - 4, 0.6, MAT.woodDark, -w / 2 + (w * i) / n, y0 + 2, d / 2 + 0.2));
    if (handle) for (let i = 0; i < n; i++) {
      const cx = -w / 2 + (w * (i + 0.5)) / n, side = i % 2 ? -1 : 1;
      const hx = n === 1 ? w / 2 - 6 : cx + side * (w / n / 2 - 5);
      g.add(box(1.4, Math.min(24, h * 0.28), 1.8, MAT.metal, hx, y0 + h * 0.4, d / 2 + 0.9, 0.5));
    }
  };

  const BUILD = {
    bed(g, w, d, h) {
      const fh = Math.max(14, h * 0.45);
      g.add(box(w, fh, d - 8, MAT.woodLight, 0, 0, 4, 2));
      g.add(box(w + 4, h + 55, 8, MAT.woodMid, 0, 0, -d / 2 + 4, 3));                   // 床頭板
      const mh = Math.max(14, h - fh + 10);
      g.add(box(w - 6, mh, d - 14, MAT.white, 0, h - mh, 3, 5));                        // 床墊
      g.add(box(w - 2, 3, d * 0.5, MAT.blanket, 0, h - 1.5, d / 2 - d * 0.25 - 4, 1.4));  // 被子
      const n = w >= 130 ? 2 : 1, pw = (w - 16) / n - 6;
      for (let i = 0; i < n; i++) g.add(box(pw, 11, 30, MAT.cream, -w / 2 + 8 + (pw + 6) * i + pw / 2 + 3, h - 2, -d / 2 + 28, 5));
    },
    desk(g, w, d, h) {
      g.add(box(w, 4, d, MAT.woodLight, 0, h - 4, 0, 1));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(4, h - 4, 4, MAT.woodLight, sx * (w / 2 - 4), 0, sz * (d / 2 - 4)));
      if (w >= 90) {
        g.add(box(38, 14, d - 10, MAT.woodLight, w / 2 - 25, h - 18, 0, 1));
        g.add(box(8, 1.5, 1, MAT.metal, w / 2 - 25, h - 12, d / 2 - 4.5));
        smallLamp(g, -w / 2 + 14, h, -d / 2 + 14);
        g.add(box(24, 2, 17, MAT.black, 2, h, 0, 0.6));                                   // 筆電
      }
    },
    table(g, w, d, h) {
      g.add(box(w, 4, d, MAT.woodLight, 0, h - 4, 0, 1.5));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(2.5, 2, h - 4, MAT.woodMid, sx * (w / 2 - 8), 0, sz * (d / 2 - 8)));
    },
    coffee(g, w, d, h) {
      g.add(box(w, 4, d, MAT.woodLight, 0, h - 4, 0, 3));
      g.add(box(w - 10, 2, d - 10, MAT.woodLight, 0, h * 0.3, 0, 1));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(2, 2, h - 4, MAT.woodMid, sx * (w / 2 - 6), 0, sz * (d / 2 - 6)));
      g.add(box(18, 3, 14, MAT.cream, -w * 0.15, h, 0, 0.5));
    },
    vanity(g, w, d, h) {
      BUILD.desk(g, w, d, h);
      g.add(box(Math.min(40, w * 0.5), 50, 2, MAT.woodLight, 0, h, -d / 2 + 4, 1), box(Math.min(36, w * 0.5 - 4), 46, 0.4, MAT.mirror, 0, h + 2, -d / 2 + 5.2));
    },
    chair(g, w, d, h) {
      const sh = Math.min(46, h * 0.52);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(1.6, 1.4, sh - 5, MAT.woodMid, sx * (w / 2 - 4), 0, sz * (d / 2 - 4)));
      g.add(box(w, 5, d - 2, MAT.fabricSoft, 0, sh - 5, 1, 2));
      g.add(box(w - 2, h - sh, 4, MAT.woodLight, 0, sh, -d / 2 + 3, 2));
    },
    sofa(g, w, d, h) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(2, 1.5, 8, MAT.woodDark, sx * (w / 2 - 6), 0, sz * (d / 2 - 6)));
      const arm = Math.min(16, w * 0.12);
      g.add(box(w, 22, d, MAT.fabric, 0, 8, 0, 4));
      g.add(box(w, h - 8, 18, MAT.fabric, 0, 8, -d / 2 + 9, 6));
      for (const sx of [-1, 1]) g.add(box(arm, Math.max(20, h * 0.72 - 8), d, MAT.fabric, sx * (w / 2 - arm / 2), 8, 0, 6));
      const n = w - 2 * arm > 110 ? 2 : 1, cw = (w - 2 * arm) / n;
      for (let i = 0; i < n; i++) g.add(box(cw - 2, 12, d - 22, MAT.fabricSoft, -w / 2 + arm + cw * (i + 0.5), 30, 8, 5));
      const pillow = box(32, 30, 10, MAT.accent, -w / 2 + arm + 22, 40, -d / 2 + 24, 5);
      pillow.rotation.x = -0.25; g.add(pillow);
    },
    cabinet(g, w, d, h, opt = {}) {
      const plinth = opt.hanging ? 0 : 6;
      if (plinth) g.add(box(w - 4, plinth, d - 4, MAT.woodDark, 0, 0, -1));
      g.add(box(w, h - plinth, d, MAT.woodLight, 0, plinth, 0, 1.2));
      doorFronts(g, w, h - plinth, d, plinth, Math.max(1, Math.round(w / 50)));
    },
    wardrobe(g, w, d, h) { BUILD.cabinet(g, w, d, h); },
    nightstand(g, w, d, h) {
      g.add(box(w, h, d, MAT.woodLight, 0, 0, 0, 1.2));
      g.add(box(w - 4, 0.8, 0.6, MAT.woodDark, 0, h * 0.5, d / 2 + 0.2));
      for (const y of [h * 0.25, h * 0.72]) g.add(cyl(1.2, 1.2, 1.5, MAT.metal, 0, y, d / 2 + 0.6));
      if (w >= 35) smallLamp(g, 0, h, -2);
    },
    drawer(g, w, d, h) {
      g.add(box(w, h, d, MAT.woodLight, 0, 0, 0, 1.2));
      const n = Math.max(2, Math.min(5, Math.round(h / 22))), gap = h / n;
      for (let i = 1; i < n; i++) g.add(box(w - 2, 0.8, 0.6, MAT.woodDark, 0, gap * i, d / 2 + 0.2));
      for (let i = 0; i < n; i++) g.add(box(Math.min(14, w * 0.35), 1.4, 1, MAT.metal, 0, gap * (i + 0.6), d / 2 + 0.6));
    },
    tvstand(g, w, d, h) {
      for (const sx of [-1, 1]) g.add(box(3, 10, d - 6, MAT.woodDark, sx * (w / 2 - 6), 0, 0));
      g.add(box(w, h - 10, d, MAT.woodLight, 0, 10, 0, 1.2));
      doorFronts(g, w, h - 10, d, 10, Math.max(2, Math.round(w / 50)), false);
      if (w >= 100) plantPot(g, w / 2 - 14, h, 0, 0.8, rng(w));
    },
    tv(g, w, d, h) {
      g.add(box(w, h, Math.max(3, d), MAT.black, 0, 0, 0, 0.8));
      g.add(box(w - 3, h - 3, 0.4, MAT.screen, 0, 1.5, Math.max(3, d) / 2 + 0.1));
    },
    mirror(g, w, d, h) {
      const t = Math.max(2, d);
      g.add(box(w, h, t, MAT.woodLight, 0, 0, 0, 1), box(w - 5, h - 5, 0.4, MAT.mirror, 0, 2.5, t / 2 + 0.1));
    },
    rug(g, w, d, h) {
      g.add(box(w, Math.max(0.8, h), d, MAT.rugA, 0, 0, 0, 0.4));
      g.add(box(w - 12, Math.max(0.8, h) + 0.2, d - 12, MAT.rugB, 0, 0, 0, 0.4));
    },
    bookshelf(g, w, d, h, opt = {}) {
      const rand = rng(opt.seed || 1);
      for (const sx of [-1, 1]) g.add(box(2, h, d, MAT.woodLight, sx * (w / 2 - 1), 0, 0));
      g.add(box(w, 2, d, MAT.woodLight, 0, 0, 0), box(w, 2, d, MAT.woodLight, 0, h - 2, 0), box(w, h, 1, MAT.woodMid, 0, 0, -d / 2 + 0.5));
      const n = Math.max(1, Math.round(h / 36)), gap = (h - 2) / n;
      for (let i = 1; i < n; i++) g.add(box(w - 4, 2, d - 2, MAT.woodLight, 0, i * gap, 1));
      for (let i = 0; i < n; i++) {
        let x = -w / 2 + 3;
        const y0 = i * gap + 2, maxH = gap - 6;
        while (x < w / 2 - 8 && maxH > 8) {
          const bw = 2 + rand() * 2.5, bh = Math.min(maxH, 14 + rand() * 12);
          if (rand() < 0.15) { x += 6; continue; }
          g.add(box(bw, bh, Math.min(d - 6, 18), BOOKS[Math.floor(rand() * BOOKS.length)], x + bw / 2, y0, 0));
          x += bw + 0.4;
          if (x > -w / 2 + (w - 6) * 0.75) break;
        }
      }
    },
    wallshelf(g, w, d, h, opt = {}) {
      const rand = rng(opt.seed || 2);
      if (h > 12) {
        // 比較高的：壁掛開放層架（側板＋幾片層板，上面放書和小盆栽）
        for (const sx of [-1, 1]) g.add(box(1.8, h, d, MAT.woodLight, sx * (w / 2 - 0.9), 0, 0));
        const n = Math.max(2, Math.round(h / 28));
        for (let i = 0; i < n; i++) {
          const y = (i * (h - 2)) / (n - 1);
          g.add(box(w - 3.6, 2, d, MAT.woodLight, 0, y, 0));
          if (i < n - 1) {
            let x = -w / 2 + 5;
            for (let k = 0; k < 6 && x < w * 0.05; k++) { const bw = 2.5 + rand() * 2, bh = Math.min(h / (n - 1) - 6, 14 + rand() * 8); g.add(box(bw, bh, Math.min(d - 4, 15), BOOKS[Math.floor(rand() * BOOKS.length)], x + bw / 2, y + 2, 0)); x += bw + 0.5; }
            if (w >= 50 && rand() < 0.6) plantPot(g, w / 2 - 12, y + 2, 0, 0.6, rand);
          }
        }
        return;
      }
      g.add(box(w, Math.max(2, h), d, MAT.woodLight, 0, 0, 0, 0.6));
      let x = -w / 2 + 4;
      for (let i = 0; i < 5 && x < w * 0.1; i++) {
        const bw = 2.5 + rand() * 2, bh = 14 + rand() * 8;
        g.add(box(bw, bh, Math.min(d - 4, 15), BOOKS[Math.floor(rand() * BOOKS.length)], x + bw / 2, Math.max(2, h), 0)); x += bw + 0.5;
      }
      if (w >= 50) plantPot(g, w / 2 - 12, Math.max(2, h), 0, 0.7, rand);
    },
    ac(g, w, d, h) {
      g.add(box(w, h, d, MAT.white, 0, 0, 0, 4));
      g.add(box(w - 12, 2, 0.6, std('#BFC5C2'), 0, 5, d / 2 + 0.1));
    },
    lamp(g, w, d, h) {
      g.add(cyl(Math.min(w, d) / 2 - 2, Math.min(w, d) / 2, 3, MAT.woodDark), cyl(1, 1, h - 30, MAT.metal, 0, 3, 0), cyl(12, 18, 27, MAT.shade, 0, h - 27, 0));
    },
    plant(g, w, d, h, opt = {}) {
      const s = Math.max(0.6, Math.min(w, d) / 14);
      plantPot(g, 0, 0, 0, s, rng(opt.seed || 3));
    },
    structure(g, w, d, h) {            // 柱子、缺角：和牆一樣的材質，頂端深色收邊
      const m = box(w, h, d, MAT.wall, 0, 0, 0); m.castShadow = false; g.add(m);
      g.add(box(w, 2, d, MAT.wallEdge, 0, h, 0));
    },
    generic(g, w, d, h) { g.add(box(w, h, d, MAT.fabricSoft, 0, 0, 0, Math.min(4, h / 4))); },
    // 吊衣架（租屋很常見）：兩根立柱＋橫桿＋底下網架，掛幾件衣服
    rack(g, w, d, h) {
      for (const sx of [-1, 1]) { g.add(cyl(1.2, 1.2, h, MAT.metal, sx * (w / 2 - 2), 0, 0)); g.add(box(3, 2, d, MAT.metal, sx * (w / 2 - 2), 2, 0)); }
      g.add(box(w - 2, 2.4, 2.4, MAT.metal, 0, h - 3, 0));
      g.add(box(w - 6, 1.5, d - 8, MAT.metal, 0, 18, 0));
      const cols = [MAT.fabric, MAT.fabricSoft, MAT.cream, MAT.fabric];
      for (let i = 0; i < 4; i++) g.add(box(Math.min(16, w / 6), h * 0.42, d * 0.7, cols[i], -w / 2 + w * (i + 1.2) / 5.2, h * 0.52, 0, 2));
    },
  };

  function typeOf(f) {
    if (f.fixed) return 'structure';
    const n = f.name, z = zOf(f);
    if (isFlat(f) || /地毯|地墊/.test(n)) return 'rug';
    if (/抽屜櫃|文件櫃/.test(n)) return 'drawer';
    if (/床頭櫃/.test(n)) return 'nightstand';
    if (/床/.test(n)) return 'bed';
    if (/沙發|單椅|扶手椅|休閒椅/.test(n)) return 'sofa';
    if (/椅|凳/.test(n)) return 'chair';
    if (/電視櫃/.test(n)) return 'tvstand';
    if (/電視/.test(n)) return 'tv';
    if (/鏡/.test(n)) return 'mirror';
    if (/冷氣/.test(n)) return 'ac';
    if (/層板/.test(n) || (z > 0 && f.h <= 8)) return 'wallshelf';
    if (/書櫃|書架|層架|開放櫃|三層櫃/.test(n)) return 'bookshelf';
    if (/茶几|邊桌/.test(n)) return 'coffee';
    if (/梳妝/.test(n)) return 'vanity';
    if (/餐桌/.test(n)) return 'table';
    if (/桌/.test(n)) return 'desk';
    if (/燈/.test(n)) return 'lamp';
    if (/植物|盆栽|花/.test(n)) return 'plant';
    if (/衣架|掛衣|晾衣|曬衣/.test(n)) return 'rack';
    if (/衣櫃/.test(n)) return 'wardrobe';
    if (/櫃|收納|抽屜/.test(n) || z > 0) return 'cabinet';
    return 'generic';
  }

  // 家具朝向：正面朝房間中央（靠牆的就是背靠牆）；椅子朝最近的桌子
  function yawOf(f) {
    // 使用者自己轉過的方向
    if (f.face && (f.rot ? f.face.x : f.face.y)) return f.rot ? (f.face.x > 0 ? Math.PI / 2 : -Math.PI / 2) : (f.face.y > 0 ? 0 : Math.PI);
    const r = rectOf(f), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    let tx = S.room.W / 2, ty = S.room.L / 2;
    if (typeOf(f) === 'chair') {
      let best = null;
      S.furn.forEach(o => {
        if (o.id === f.id || !/桌|茶几/.test(o.name)) return;
        const q = rectOf(o), dist = Math.hypot(q.x + q.w / 2 - cx, q.y + q.h / 2 - cy);
        if (dist < 160 && (!best || dist < best.dist)) best = { dist, x: q.x + q.w / 2, y: q.y + q.h / 2 };
      });
      if (best) { tx = best.x; ty = best.y; }
    }
    if (!f.rot) return ty >= cy ? 0 : Math.PI;
    return tx >= cx ? Math.PI / 2 : -Math.PI / 2;
  }

  /* ---------- 場景物件 ---------- */
  const roomRoot = new THREE.Group(), furnRoot = new THREE.Group(), overlayRoot = new THREE.Group();
  scene.add(roomRoot, furnRoot, overlayRoot);
  const wallsFull = {}, wallsStub = {};
  let roomSig = '';

  const noPick = o => { o.traverse(c => { c.raycast = () => {}; }); return o; };

  function buildRoom() {
    const { W, L, H } = S.room, T = 10;
    roomRoot.clear();
    // 地板
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 2, L), floorMat);
    floor.position.set(W / 2, -1, L / 2); floor.receiveShadow = true;
    floorTex.repeat.set(W / 128, L / 128);
    roomRoot.add(floor);
    // 外圍的一圈底座，像建築模型
    roomRoot.add(box(W + 2 * T + 8, 3, L + 2 * T + 8, MAT.stub, W / 2, -4, L / 2));

    // 牆：沿著牆的座標 a（上下牆是 x，左右牆是 z），每面牆拆成好幾段，門窗的位置挖空
    const piece = (grp, id, a0, a1, y0, y1, mat = MAT.wall) => {
      if (a1 - a0 < 0.5 || y1 - y0 < 0.5) return;
      const len = a1 - a0, hgt = y1 - y0, mid = (a0 + a1) / 2;
      const m = id === 'top' ? box(len, hgt, T, mat, mid, y0, -T / 2)
        : id === 'bottom' ? box(len, hgt, T, mat, mid, y0, L + T / 2)
        : id === 'left' ? box(T, hgt, len, mat, -T / 2, y0, mid)
        : box(T, hgt, len, mat, W + T / 2, y0, mid);
      m.castShadow = false;           // 牆不投影子，房間裡才不會暗暗的
      grp.add(m);
    };
    const at = (id, a, y, off = 0) => {     // 牆面上的一點（off：往房間內推）
      if (id === 'top') return [a, y, off];
      if (id === 'bottom') return [a, y, L - off];
      if (id === 'left') return [off, y, a];
      return [W - off, y, a];
    };
    for (const id of ['top', 'bottom', 'left', 'right']) {
      const horiz = id === 'top' || id === 'bottom', len = horiz ? W : L;
      const ext0 = horiz ? -T : 0, ext1 = horiz ? len + T : len;
      const ops = [
        ...S.doors.filter(o => o.wall === id).map(o => ({ a0: o.pos, a1: o.pos + o.width, kind: 'door', o })),
        ...S.windows.filter(o => o.wall === id).map(o => ({ a0: o.pos, a1: o.pos + o.width, kind: 'win', o })),
      ].map(o => ({ ...o, a0: Math.max(0, o.a0), a1: Math.min(len, o.a1) })).filter(o => o.a1 > o.a0).sort((a, b) => a.a0 - b.a0);

      const full = new THREE.Group(), stub = new THREE.Group();
      let a = ext0;
      ops.forEach(op => {
        piece(full, id, a, op.a0, 0, H);
        if (op.kind === 'door') piece(full, id, op.a0, op.a1, Math.min(H, op.o.dh ?? 210), H);
        else { piece(full, id, op.a0, op.a1, 0, op.o.sill ?? 90); piece(full, id, op.a0, op.a1, Math.min(H, (op.o.sill ?? 90) + (op.o.wh ?? 120)), H); }
        a = Math.max(a, op.a1);
      });
      piece(full, id, a, ext1, 0, H);
      piece(full, id, ext0, ext1, H, H + 2, MAT.wallEdge);   // 牆頂的深色收邊

      // 窗：玻璃＋窗框＋中間的直框；門：門片＋門把
      ops.forEach(op => {
        const mid = (op.a0 + op.a1) / 2, w = op.a1 - op.a0;
        const place = (m, y, off) => { const [x, yy, z] = at(id, mid, y, off); m.position.set(x, yy, z); if (!horiz) m.rotation.y = Math.PI / 2; return m; };
        if (op.kind === 'win') {
          const s = op.o.sill ?? 90, wh = Math.min(op.o.wh ?? 120, H - s);
          const glass = new THREE.Mesh(new THREE.BoxGeometry(w, wh, 1), MAT.glass);
          full.add(place(glass, s + wh / 2, -T / 2));
          const fr = (fw, fh, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, T + 1), MAT.frame); m.castShadow = true; return place(m, y, -T / 2); };
          full.add(fr(w, 3, s + 1.5), fr(w, 3, s + wh - 1.5), fr(2.5, wh, s + wh / 2));
          [-1, 1].forEach(sd => { const m = fr(3, wh, s + wh / 2); const [x, , z] = at(id, mid + sd * (w / 2 - 1.5), 0, -T / 2); m.position.x = x; m.position.z = z; full.add(m); });
          // 窗台板
          const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 6, 2, 6), MAT.white); sill.castShadow = true;
          full.add(place(sill, s - 1, 3));
        } else {
          const dh = Math.min(op.o.dh ?? 210, H);
          const door = new THREE.Mesh(new THREE.BoxGeometry(w - 2, dh - 1, 4), MAT.doorWood); door.castShadow = door.receiveShadow = true;
          full.add(place(door, dh / 2, -T / 2 + 2));
          const knob = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), MAT.metal);
          const [kx, , kz] = at(id, op.a0 + w - 10, 0, 1);
          knob.position.set(kx, 100, kz); full.add(knob);
        }
      });

      // 靠近鏡頭的牆：只留矮矮一截（門的位置留缺口），才看得到房間裡面
      let b = ext0;
      ops.filter(op => op.kind === 'door').forEach(op => { piece(stub, id, b, op.a0, 0, 14, MAT.stub); b = Math.max(b, op.a1); });
      piece(stub, id, b, ext1, 0, 14, MAT.stub);

      wallsFull[id] = full; wallsStub[id] = stub;
      roomRoot.add(full, stub);
    }

    // 開門範圍：地板上畫一個淡淡的扇形
    S.doors.forEach(d => {
      const hinge = { top: [d.pos, 0], bottom: [d.pos, L], left: [0, d.pos], right: [W, d.pos] }[d.wall];
      const along = (d.wall === 'top' || d.wall === 'bottom') ? [1, 0] : [0, 1];
      const in0 = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] }[d.wall];
      const into = d.out ? [-in0[0], -in0[1]] : in0;                 // 往外開：扇形畫在牆外
      const a0 = Math.atan2(along[1], along[0]), a1 = Math.atan2(into[1], into[0]);
      let sweep = a1 - a0; while (sweep > Math.PI) sweep -= 2 * Math.PI; while (sweep < -Math.PI) sweep += 2 * Math.PI;
      const shape = new THREE.Shape(); shape.moveTo(hinge[0], hinge[1]);
      for (let i = 0; i <= 16; i++) { const t = a0 + (sweep * i) / 16; shape.lineTo(hinge[0] + Math.cos(t) * d.width, hinge[1] + Math.sin(t) * d.width); }
      const geo = new THREE.ShapeGeometry(shape); geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#1c1b19', transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
      m.position.y = 0.3; m.userData.overlay = true;
      roomRoot.add(noPick(m));
    });

    // 太陽從房間斜上方照進來
    const R = Math.max(W, L);
    sun.position.set(W * 0.2, H * 3.2, -L * 0.6);
    sun.target.position.set(W / 2, 0, L / 2);
    Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 10, far: H * 8 + R * 3 });
    sun.shadow.camera.updateProjectionMatrix();
    walkMesh.geometry.dispose();
    walkMesh.geometry = new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2);
    walkMesh.position.set(W / 2, 0.35, L / 2);
    noPick(roomRoot);
  }

  // 每一幀：鏡頭在牆的外側，那面牆就只留矮牆
  function updateWalls(pos) {
    const { W, L } = S.room;
    const near = { top: pos.z < 0, bottom: pos.z > L, left: pos.x < 0, right: pos.x > W };
    for (const id in wallsFull) { wallsFull[id].visible = !near[id]; wallsStub[id].visible = near[id]; }
    // 柱子、缺角貼著靠近鏡頭的牆：跟著那面牆一起變矮，才不會擋住房間裡面
    for (const f of S.furn) {
      if (!f.fixed) continue;
      const it = groups.get(f.id); if (!it) continue;
      const r = rectOf(f);
      const touchNear = (r.y <= 0.5 && near.top) || (r.y + r.h >= L - 0.5 && near.bottom) || (r.x <= 0.5 && near.left) || (r.x + r.w >= W - 0.5 && near.right);
      it.model.scale.y = touchNear ? Math.min(1, 14 / Math.max(f.h, 1)) : 1;
    }
    return near;
  }

  /* ---------- 可走動範圍：地板上一層淡綠色 ---------- */
  const walkCanvas = document.createElement('canvas');
  const walkTex = new THREE.CanvasTexture(walkCanvas);
  walkTex.colorSpace = THREE.SRGBColorSpace;
  const walkMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: walkTex, transparent: true, depthWrite: false }));
  walkMesh.renderOrder = 1;
  overlayRoot.add(noPick(walkMesh));
  function updateWalk(A) {
    walkMesh.visible = $('#showPath').checked;
    if (!walkMesh.visible) return;
    if (walkCanvas.width !== A.nx || walkCanvas.height !== A.ny) { walkCanvas.width = A.nx; walkCanvas.height = A.ny; }
    const g = walkCanvas.getContext('2d'), img = g.createImageData(A.nx, A.ny);
    for (let k = 0; k < A.nx * A.ny; k++) {
      if (A.cover[k]) { img.data[k * 4] = 140; img.data[k * 4 + 1] = 175; img.data[k * 4 + 2] = 132; img.data[k * 4 + 3] = 110; }
      else if (A.narrow?.[k]) { img.data[k * 4] = 214; img.data[k * 4 + 1] = 168; img.data[k * 4 + 2] = 60; img.data[k * 4 + 3] = 140; }   // 只能側身過
    }
    g.putImageData(img, 0, 0);
    walkTex.needsUpdate = true;
  }

  /* ---------- 家具：有變才重做模型，只移動就只改位置 ---------- */
  const groups = new Map();      // id → { sig, group, sel, bad, foot }
  const SEL_COLOR = new THREE.Color('#1c1b19'), BAD_COLOR = new THREE.Color('#A8344F');

  function buildFurniture(f, type, yaw) {
    const g = new THREE.Group();
    const model = new THREE.Group();
    (BUILD[type] || BUILD.generic)(model, f.w, f.d, f.h, { hanging: zOf(f) > 0, seed: f.id * 97 + f.w });
    model.rotation.y = yaw;
    g.add(model);
    // 選取框、問題框（不參與點選）
    const r = rectOf(f), bh = Math.max(f.h, 2);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(r.w + 3, bh + 3, r.h + 3)), new THREE.LineBasicMaterial({ color: SEL_COLOR }));
    edges.position.y = bh / 2;
    const badBox = new THREE.Mesh(new THREE.BoxGeometry(r.w + 2, bh + 2, r.h + 2), new THREE.MeshBasicMaterial({ color: BAD_COLOR, transparent: true, opacity: 0.22, depthWrite: false }));
    badBox.position.y = bh / 2;
    const foot = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.h).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: SEL_COLOR, transparent: true, opacity: 0.12, depthWrite: false }));
    foot.position.y = -zOf(f) + 0.5;      // 懸空家具：在地板上畫它的投影
    [edges, badBox, foot].forEach(o => { o.userData.overlay = true; noPick(o); g.add(o); });
    g.userData.fid = f.id;
    return { group: g, model, edges, badBox, foot };
  }

  function disposeGroup(g) {
    g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.userData.overlay) o.material.dispose(); });
  }

  let lastIssues = {};
  function update(A) {
    A = A || analyze();
    lastIssues = A.issues;
    resize();                     // 先確定畫面比例，鏡頭距離才算得準
    const sig = JSON.stringify([S.room, S.doors, S.windows]);
    if (sig !== roomSig) {
      const first = !roomSig, prev = roomSig ? JSON.parse(roomSig)[0] : null;
      roomSig = sig; buildRoom();
      if (first || prev.W !== S.room.W || prev.L !== S.room.L || prev.H !== S.room.H) setPose(cornerPose(corner));
    }
    const seen = new Set();
    S.furn.forEach(f => {
      seen.add(f.id);
      const type = typeOf(f), yaw = yawOf(f);
      const s = JSON.stringify([f.name, f.w, f.d, f.h, f.z || 0, f.rot, yaw, type]);
      let it = groups.get(f.id);
      if (!it || it.sig !== s) {
        if (it) { furnRoot.remove(it.group); disposeGroup(it.group); }
        it = { sig: s, ...buildFurniture(f, type, yaw) };
        groups.set(f.id, it); furnRoot.add(it.group);
      }
      const r = rectOf(f);
      it.group.position.set(r.x + r.w / 2, zOf(f), r.y + r.h / 2);
      const bad = !!A.issues[f.id]?.length, sel = f.id === S.selected;
      it.edges.visible = sel || bad;
      it.edges.material.color.copy(bad ? BAD_COLOR : SEL_COLOR);
      it.badBox.visible = bad;
      it.foot.visible = sel;
    });
    for (const [id, it] of groups) if (!seen.has(id)) { furnRoot.remove(it.group); disposeGroup(it.group); groups.delete(id); }
    updateWalk(A);
    resize();
    dirty = true;
  }

  /* ---------- 鏡頭 ---------- */
  let corner = 0;
  const center = () => new THREE.Vector3(S.room.W / 2, Math.min(60, S.room.H * 0.25), S.room.L / 2);
  const fitDist = () => {
    const { W, L, H } = S.room, rad = Math.hypot(W, L, H) / 2;
    // 直的螢幕（手機）水平視角比較窄，要用比較窄的那個來算距離
    const v = THREE.MathUtils.degToRad(camera.fov / 2), hz = Math.atan(Math.tan(v) * camera.aspect);
    return rad / Math.sin(Math.min(v, hz)) * 0.95;
  };
  function cornerPose(i) {
    const az = THREE.MathUtils.degToRad([45, 135, 225, 315][((i % 4) + 4) % 4]), pol = THREE.MathUtils.degToRad(55);
    const t = center(), dist = fitDist();
    return { p: [t.x + dist * Math.sin(pol) * Math.sin(az), t.y + dist * Math.cos(pol), t.z + dist * Math.sin(pol) * Math.cos(az)], t: [t.x, t.y, t.z] };
  }
  // 照片的角度：從前面（平面圖下方）往正對的牆看
  function frontPose() {
    const t = center(), dist = fitDist() * 0.95, pol = THREE.MathUtils.degToRad(58);
    return { p: [t.x, t.y + dist * Math.cos(pol), t.z + dist * Math.sin(pol)], t: [t.x, t.y, t.z] };
  }
  function topPose() {
    const t = center(), dist = fitDist() * 1.05;
    return { p: [t.x, t.y + dist, t.z + dist * 0.06], t: [t.x, t.y, t.z] };
  }
  const getPose = () => ({ p: camera.position.toArray().map(v => Math.round(v)), t: controls.target.toArray().map(v => Math.round(v)) });
  const poseKey = (pose = getPose()) => [...pose.p, ...pose.t].map(v => Math.round(v / 5) * 5).join(',');
  function setPose(pose) {
    anim = null;
    camera.position.fromArray(pose.p); controls.target.fromArray(pose.t);
    controls.update(); dirty = true;
  }
  let anim = null;
  function animateTo(pose, ms = 500) {
    anim = { from: getPose(), to: pose, t0: performance.now(), ms };
  }
  function stepAnim() {
    const k = Math.min(1, (performance.now() - anim.t0) / anim.ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const lerp = (a, b) => a.map((v, i) => v + (b[i] - v) * e);
    camera.position.fromArray(lerp(anim.from.p, anim.to.p));
    controls.target.fromArray(lerp(anim.from.t, anim.to.t));
    if (k >= 1) anim = null;
  }
  $('#cam90').onclick = () => { corner = (corner + 1) % 4; animateTo(cornerPose(corner)); };
  $('#camTop').onclick = () => animateTo(topPose());
  $('#camReset').onclick = () => { corner = 0; animateTo(cornerPose(0)); };

  /* ---------- 畫面大小 ---------- */
  function resize() {
    const w = host.clientWidth;
    if (!w) return;
    const h = Math.round(Math.max(360, Math.min(620, window.innerHeight - 240, w * 0.85)));
    host.style.height = h + 'px';
    const size = renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) {
      renderer.setSize(w, h);
      camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true;
    }
  }
  new ResizeObserver(resize).observe(host);

  /* ---------- 標籤：選取的家具顯示名稱、尺寸和問題 ---------- */
  function updateTag() {
    const f = S.furn.find(o => o.id === S.selected);
    const it = f && groups.get(f.id);
    if (!it || !host.clientWidth) { tag.hidden = true; return; }
    const p = new THREE.Vector3(it.group.position.x, zOf(f) + Math.max(f.h, 2) + 12, it.group.position.z).project(camera);
    if (p.z > 1) { tag.hidden = true; return; }
    const is = lastIssues[f.id] || [];
    tag.innerHTML = `<b>${esc(f.name)}</b><span>${f.w}×${f.d}×${f.h} cm${zOf(f) ? `・離地 ${zOf(f)}` : ''}</span>${is.map(t => `<em>${esc(t)}</em>`).join('')}`
      + (is.some(t => !/撞在一起|超出/.test(t)) ? `<button class="link-btn ok-btn" type="button" data-ack3d="${f.id}">實際上沒問題，不用再提醒</button>` : '');
    tag.classList.toggle('bad', is.length > 0);
    tag.hidden = false;
    tag.style.left = ((p.x + 1) / 2) * host.clientWidth + 'px';
    tag.style.top = Math.max(tag.offsetHeight + 6, ((1 - p.y) / 2) * host.clientHeight) + 'px';   // 不要超出畫面上緣
  }

  /* ---------- 點選與拖曳 ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const setRay = e => {
    const b = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  };
  function pick(e) {
    setRay(e);
    for (const hit of ray.intersectObjects(furnRoot.children, true)) {
      let o = hit.object;
      while (o && o.userData.fid == null) o = o.parent;
      if (o) return { id: o.userData.fid, point: hit.point };
    }
    return null;
  }
  function planePoint(e, y) {
    setRay(e);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
  }

  let drag = null, down = null, frameReq = 0;
  const canvasEl = renderer.domElement;
  // 用 capture：在 OrbitControls 之前判斷，點到家具就關掉旋轉
  host.addEventListener('pointerdown', e => {
    if (e.target !== canvasEl) return;
    down = { x: e.clientX, y: e.clientY };
    if (e.button !== 0) return;
    const hit = pick(e);
    if (!hit) return;
    const f = S.furn.find(o => o.id === hit.id);
    if (!f) return;
    controls.enabled = false;
    S.selected = f.id; S.dragging = true;
    drag = { f, y: hit.point.y, dx: hit.point.x - f.x, dz: hit.point.z - f.y, moved: false };
    canvasEl.setPointerCapture(e.pointerId);
    host.classList.add('dragging');
    refresh();
  }, true);

  host.addEventListener('pointermove', e => {
    if (e.target !== canvasEl && !drag) return;
    if (!drag) {
      if (e.buttons) return;
      host.classList.toggle('can-grab', !!pick(e));
      return;
    }
    const p = planePoint(e, drag.y);
    if (!p) return;
    drag.moved = true;
    const f = drag.f, { W, L } = S.room;
    if (isHanging(f)) {
      // 吊櫃、層板：沿著牆滑，靠近另一面牆就換過去
      const r0 = rectOf(f), g = furnitureAt(f.name, f.w, f.d, f.h, f.z, p.x - drag.dx + r0.w / 2, p.z - drag.dz + r0.h / 2, f.id);
      f.x = g.x; f.y = g.y; f.rot = g.rot; delete f.face;      // 掛牆的永遠背靠牆
    } else {
      const r = rectOf(f), pos = snapPosition(f, p.x - drag.dx, p.z - drag.dz);
      f.x = Math.min(Math.max(0, pos.x), W - r.w);
      f.y = Math.min(Math.max(0, pos.y), L - r.h);
    }
    if (!frameReq) frameReq = requestAnimationFrame(() => { frameReq = 0; refresh(); });
  });

  const endDrag = e => {
    if (drag) {
      const f = drag.f, moved = drag.moved;
      drag = null; S.dragging = false; controls.enabled = true;
      host.classList.remove('dragging');
      refresh();
      if (moved) { const is = analyze().issues[f.id]; if (is?.length) toast(`${f.name}：${is[0]}`, 'bad'); }
    } else if (down && e.target === canvasEl && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4 && e.button === 0) {
      if (S.selected !== null) { S.selected = null; refresh(); }      // 點空白處：取消選取
    }
    down = null;
  };
  host.addEventListener('pointerup', endDrag);
  host.addEventListener('pointercancel', endDrag);
  canvasEl.addEventListener('dblclick', e => {
    const hit = pick(e);
    if (hit) { rotate(hit.id); S.selected = hit.id; refresh(); }
  });

  /* ---------- 從家具清單拖進來 ---------- */
  const ghost = new THREE.Group();
  const ghostBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#1c1b19', transparent: true, opacity: 0.18, depthWrite: false }));
  const ghostEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#1c1b19' }));
  ghost.add(ghostBox, ghostEdge); ghost.visible = false; noPick(ghost);
  overlayRoot.add(ghost);
  function clearGhost() { if (ghost.visible) { ghost.visible = false; dirty = true; } }

  host.addEventListener('dragover', e => {
    if (window.draggingPreset == null) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    const p = planePoint(e, 0); if (!p) return;
    const [name, w, d, h, z] = PRESETS[window.draggingPreset];
    const f = furnitureAt(name, w, d, h, z, p.x, p.z, -1), r = rectOf(f);
    ghost.scale.set(r.w, Math.max(h, 2), r.h);
    ghost.position.set(r.x + r.w / 2, (f.z || 0) + Math.max(h, 2) / 2, r.y + r.h / 2);
    ghost.visible = true; dirty = true;
  });
  host.addEventListener('dragleave', e => { if (!host.contains(e.relatedTarget)) clearGhost(); });
  host.addEventListener('drop', e => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('text/plain') || '';
    const idx = window.draggingPreset ?? (raw.startsWith('preset:') ? +raw.slice(7) : NaN);
    clearGhost(); window.draggingPreset = null;
    const p = planePoint(e, 0);
    if (p && Number.isInteger(idx) && PRESETS[idx]) dropFurniture(idx, p.x, p.z);
  });

  /* ---------- 拍照：給 AI 的參考圖 ----------
     兩張：一張正常的（顯示在「你的擺法」），一張每件家具上不同顏色（給 AI 對照說明用） */
  let snapRenderer = null;
  async function snapshot({ width = 1024, pose } = {}) {
    if (!snapRenderer) {
      snapRenderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      snapRenderer.shadowMap.enabled = true; snapRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    if (!roomSig) update();
    const h = Math.round(width * 0.75);
    snapRenderer.setSize(width, h, false);
    const cam = camera.clone(); cam.aspect = width / h;
    if (pose) { cam.position.fromArray(pose.p); cam.lookAt(new THREE.Vector3().fromArray(pose.t)); }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    // 拍照時藏起選取框、可走動範圍、拖曳中的影子
    const hidden = [];
    scene.traverse(o => { if ((o.userData.overlay || o === walkMesh || o === ghost) && o.visible) { o.visible = false; hidden.push(o); } });
    updateWalls(cam.position);
    // 畫完馬上同步取圖，中間不 await，兩次拍照同時進行也不會互相蓋掉
    snapRenderer.render(scene, cam);
    const dataUrl = snapRenderer.domElement.toDataURL('image/jpeg', 0.9);

    // 上色版本：每件家具換成單一顏色
    const swapped = [];
    for (const f of S.furn) {
      const it = groups.get(f.id); if (!it || f.fixed) continue;
      const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color().setStyle(aiColorOf(f).top) });
      it.model.traverse(o => { if (o.isMesh) { swapped.push([o, o.material]); o.material = mat; } });
    }
    snapRenderer.render(scene, cam);
    const aiUrl = snapRenderer.domElement.toDataURL('image/jpeg', 0.9);
    swapped.forEach(([o, m]) => { if (o.material !== m) { o.material.dispose?.(); o.material = m; } });
    hidden.forEach(o => { o.visible = true; });
    updateWalls(camera.position);
    dirty = true;
    const blob = await (await fetch(dataUrl)).blob();
    return { blob, dataUrl, b64: aiUrl.split(',')[1], aiUrl, w: width, h };
  }

  /* 給 AI 的位置說明：用目前（或指定）的鏡頭，算每個位置在畫面的左右、前後 */
  function viewInfo(pose) {
    const { W, L } = S.room;
    const cam = camera.clone();
    if (pose) { cam.position.fromArray(pose.p); cam.lookAt(new THREE.Vector3().fromArray(pose.t)); }
    cam.aspect = 4 / 3; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const depth = (x, y) => -new THREE.Vector3(x, 0, y).applyMatrix4(cam.matrixWorldInverse).z;
    const ds = [[0, 0], [W, 0], [0, L], [W, L]].map(([x, y]) => depth(x, y));
    const dMin = Math.min(...ds), dMax = Math.max(...ds);
    const near = { top: cam.position.z < 0, bottom: cam.position.z > L, left: cam.position.x < 0, right: cam.position.x > W };
    return {
      view: (x, y) => ({ sx: Math.max(-1, Math.min(1, new THREE.Vector3(x, 0, y).project(cam).x)), d: 1 - (2 * (depth(x, y) - dMin)) / Math.max(1, dMax - dMin) }),
      near: id => near[id],
    };
  }

  function focusSelected() {
    const f = S.furn.find(o => o.id === S.selected); if (!f) return;
    const r = rectOf(f), t = new THREE.Vector3(r.x + r.w / 2, zOf(f) + f.h / 2, r.y + r.h / 2);
    const off = camera.position.clone().sub(controls.target);
    animateTo({ p: t.clone().add(off).toArray(), t: t.toArray() }, 400);
  }

  /* ---------- 畫面更新：有變化才重畫 ---------- */
  let dirty = true;
  let hold = false;                     // 「幫我排」拍縮圖時暫停，畫面才不會閃
  const setHold = v => { hold = v; if (!v) dirty = true; };
  controls.addEventListener('change', () => { dirty = true; });
  (function tick() {
    requestAnimationFrame(tick);
    if (!host.offsetParent || hold) return;   // 不在畫面上、或正在拍縮圖時就不畫
    if (anim) { stepAnim(); dirty = true; }
    if (controls.update()) dirty = true;
    if (!dirty) return;
    dirty = false;
    updateWalls(camera.position);
    renderer.render(scene, camera);
    updateTag();
  })();

  setTheme(typeof styleIdx === 'number' ? styleIdx : 0);
  window.Room3D = { ok: true, update, snapshot, viewInfo, getPose, setPose, poseKey, cornerPose, frontPose, clearGhost, focusSelected, resize, setTheme, setHold, setRoomColors };
}
