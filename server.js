/* =========================================================
   房間改造助手：後端伺服器
   - 提供網頁檔案（index.html、css、js）
   - 代替瀏覽器呼叫 OpenAI，API Key 只存在伺服器上
   - 量測 OpenAI 的處理時間，回傳給前端做網路分析
   - 簡單的流量限制，避免被狂按把額度用光
   不需要安裝任何套件，Node.js 20 以上就能跑：npm start
   ========================================================= */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

loadEnv(path.join(__dirname, '.env'));
const PORT = Number(process.env.PORT) || 3000;
const OPENAI_KEY = process.env.OPENAI_API_KEY || '';
const OPENAI_BASE = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
const MAX_BODY = 20 * 1024 * 1024;          // 上傳上限 20 MB（最多 4 張圖）
const MODEL_NAME = /^[\w.\-:]{1,64}$/;       // 模型名稱只允許安全字元
// 放上網路時的保護：
// SITE_CODE：設了的話，要輸入這組使用密碼才能用 AI（沒密碼的人只能用模擬模式）
const SITE_CODE = process.env.SITE_CODE || '';
// 每天全站最多幾次（台灣時間半夜 12 點重算），避免額度被用光
const DAILY = { image: Number(process.env.DAILY_IMAGE_LIMIT) || 60, vision: Number(process.env.DAILY_VISION_LIMIT) || 80, text: 200 };
// 在 Render、Zeabur 這類平台上，連線都先經過平台的轉發，真正的 IP 在 X-Forwarded-For
const TRUST_PROXY = process.env.TRUST_PROXY === '1' || Boolean(process.env.RENDER || process.env.ZEABUR_SERVICE_ID || process.env.RAILWAY_ENVIRONMENT);

/* ---------- 讀取 .env（不用另外裝 dotenv） ---------- */
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

/* ---------- 靜態檔案：只開放網頁需要的檔案，.env 和 server.js 不會被看到 ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveStatic(req, res) {
  let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') url = '/index.html';
  const allowed = url === '/index.html' || url.startsWith('/css/') || url.startsWith('/js/');
  const file = path.normalize(path.join(__dirname, url));
  if (!allowed || !file.startsWith(__dirname + path.sep) || !MIME[path.extname(file)] || !fs.existsSync(file)) {
    return send(res, 404, { error: '找不到這個頁面' });
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

/* ---------- 工具 ---------- */
function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(httpError(413, '照片太大了，請在設定裡把壓縮尺寸調小。')); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(httpError(400, '請求格式錯誤')); } });
    req.on('error', reject);
  });
}
const httpError = (status, message) => Object.assign(new Error(message), { status });

// 把 OpenAI 的錯誤翻成看得懂的中文
function explainOpenAIError(status, text) {
  let msg = text;
  try { msg = JSON.parse(text).error?.message || text; } catch {}
  const why = {
    400: '請求內容被拒絕（模型名稱、畫質設定或照片格式可能不支援）',
    401: 'OpenAI API Key 錯誤，請檢查 .env 裡的 OPENAI_API_KEY',
    403: '這個帳號還不能用這個模型（有些生圖模型要先在 OpenAI 後台完成組織驗證）',
    404: '找不到這個模型，名稱可能打錯或已停用',
    429: '用得太快或額度不足，請稍後再試，或到 OpenAI 後台儲值',
  }[status] || 'OpenAI 伺服器發生錯誤';
  return `${why}\n（OpenAI 回覆：${String(msg).slice(0, 240)}）`;
}

/* ---------- 流量限制：每個 IP 每分鐘最多 N 次 ---------- */
const hits = new Map();
function clientIp(req) {
  const fwd = TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || 'unknown';
}
const daily = { day: '', count: {} };
const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);   // 台灣時間的日期
function rateLimit(req, key, max) {
  const ip = clientIp(req), now = Date.now(), id = `${ip}|${key}`;
  const list = (hits.get(id) || []).filter(t => now - t < 60_000);
  if (list.length >= max) throw httpError(429, `每分鐘最多 ${max} 次，請等一下再試。`);
  if (daily.day !== today()) { daily.day = today(); daily.count = {}; }
  if ((daily.count[key] || 0) >= DAILY[key]) throw httpError(429, `今天全站的 AI 使用次數已經用完了（每天 ${DAILY[key]} 次），明天再試，或先用模擬模式。`);
  list.push(now); hits.set(id, list);
  daily.count[key] = (daily.count[key] || 0) + 1;
}

// 使用密碼：用固定時間比較，不會因為比對速度洩漏密碼
function codeOk(req) {
  if (!SITE_CODE) return true;
  const a = crypto.createHash('sha256').update(String(req.headers['x-site-code'] || '')).digest();
  const b = crypto.createHash('sha256').update(SITE_CODE).digest();
  return crypto.timingSafeEqual(a, b);
}
function requireKey(req) {
  if (!OPENAI_KEY) throw httpError(503, '伺服器還沒設定 OpenAI API Key：請在 .env 填入 OPENAI_API_KEY，再重新啟動 npm start。');
  if (!codeOk(req)) throw httpError(401, '這個網站的 AI 功能要先輸入使用密碼（在「AI 與上傳設定」裡），沒有密碼可以先用模擬模式。');
}

/* ---------- API：照片換風格 ---------- */
async function redesign(req, res) {
  requireKey(req);
  rateLimit(req, 'image', 6);
  const { image, images, prompt, model, quality, fidelity } = await readJson(req);
  const list = (Array.isArray(images) && images.length ? images : image ? [image] : []).slice(0, 4);
  if (!list.length || !prompt) throw httpError(400, '缺少圖片或描述');
  if (!MODEL_NAME.test(model || '')) throw httpError(400, '模型名稱不正確');

  const buildForm = withFidelity => {
    const form = new FormData();
    form.append('model', model);
    form.append('prompt', String(prompt).slice(0, 8000));
    if (['low', 'medium', 'high'].includes(quality)) form.append('quality', quality);
    // input_fidelity=high：盡量保留參考圖的構圖（「照我的擺法」用）
    if (withFidelity) form.append('input_fidelity', 'high');
    // 一張圖用 image；多張圖（例如 3D 擺法圖＋房間照片）用 image[]
    list.forEach((b64, i) => form.append(list.length > 1 ? 'image[]' : 'image', new Blob([Buffer.from(b64, 'base64')], { type: 'image/jpeg' }), `input-${i + 1}.jpg`));
    return form;
  };
  const callOpenAI = form => fetch(`${OPENAI_BASE}/images/edits`, { method: 'POST', headers: { Authorization: `Bearer ${OPENAI_KEY}` }, body: form });

  const t0 = Date.now();
  let r = await callOpenAI(buildForm(fidelity === 'high'));
  let text = await r.text();
  // 有些模型不支援 input_fidelity：拿掉這個參數再試一次
  if (!r.ok && r.status === 400 && fidelity === 'high' && /fidelity/i.test(text)) {
    r = await callOpenAI(buildForm(false));
    text = await r.text();
  }
  const openaiMs = Date.now() - t0;
  if (!r.ok) throw httpError(r.status, explainOpenAIError(r.status, text));

  const data = JSON.parse(text);
  const item = data.data?.[0];
  if (!item) throw httpError(502, 'OpenAI 沒有回傳圖片');
  send(res, 200, {
    image: item.b64_json ? `data:image/png;base64,${item.b64_json}` : item.url,
    openaiMs,
    upstreamBytes: Buffer.byteLength(text),
    usage: data.usage || null,
  });
}

/* ---------- API：推薦家具 ---------- */
async function suggest(req, res) {
  requireKey(req);
  rateLimit(req, 'text', 20);
  const { prompt, model } = await readJson(req);
  if (!prompt) throw httpError(400, '缺少描述');
  if (!MODEL_NAME.test(model || '')) throw httpError(400, '模型名稱不正確');

  const t0 = Date.now();
  const r = await fetch(`${OPENAI_BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: String(prompt).slice(0, 6000) }], response_format: { type: 'json_object' } }),
  });
  const text = await r.text();
  const openaiMs = Date.now() - t0;
  if (!r.ok) throw httpError(r.status, explainOpenAIError(r.status, text));
  const data = JSON.parse(text);
  send(res, 200, { text: data.choices?.[0]?.message?.content || '', openaiMs, upstreamBytes: Buffer.byteLength(text), usage: data.usage || null });
}

/* ---------- API：看照片裡的擺設（照片換風格 → 規劃擺放時，3D 先照照片排） ----------
   回傳 JSON：房間大概大小、門窗和家具靠哪面牆、在牆的哪一段（用拍照的角度描述，前端再換成平面圖的牆） */
const ANALYZE_PROMPT = `You are looking at a photo of a small rented room in Taiwan. Turn it into a simple top-down floor plan as JSON.
Imagine looking down at the room from the ceiling. Use these plan coordinates, as fractions from 0 to 1:
- x: 0 = the left wall in the photo, 1 = the right wall in the photo.
- y: 0 = the wall behind the camera (where the photographer stands), 1 = the wall facing the camera (the far, back wall).
For every piece of furniture give its footprint on the floor: x1 < x2 and y1 < y2. A piece that touches a wall must reach that wall exactly (x1 = 0 for the left wall, x2 = 1 for the right wall, y2 = 1 for the back wall).
Get the orientation right. For every item also give "touches": the walls it is pushed against (e.g. ["back"], ["left","back"] for a corner, [] if free-standing), and "long": "x" if it is longer left-to-right in the plan, "y" if it is longer toward/away from the camera. For a bed also give "headWall": the wall its headboard/pillow end is against.
Examples: a bed with its pillow against the back wall sticking out toward the camera: headWall "back", long "y", y2 = 1. A bed whose long side runs along the right wall: touches ["right"], long "y", x2 = 1. A desk along the left wall: touches ["left"], long "y", x1 = 0.
If the photo is taken diagonally into a corner, still pick ONE wall as "back": the one the camera faces most directly (usually the one you see most of). Keep left/right consistent with it: "left" is the wall on the left side of the photo, which meets the back wall at the far left corner.
Judge depth from perspective: things lower in the photo and larger are nearer the camera (small y). Use the floor lines, ceiling tiles and wall corners to judge positions and the room size.
Only list what you can actually see. Types: bed, desk, chair, wardrobe, rack (open clothes rail), fridge (small fridge), bookshelf, nightstand, drawer (chest of drawers / plastic drawers), cabinet, sofa, armchair, tvstand, table, coffee, rug. Skip fans, air conditioners, boxes, bags and small objects.
Look carefully for EVERY door and window, including ones only partly visible at the edges of the photo or behind curtains. A glass door to a balcony (floor-to-ceiling glass) is a window with "balcony": true. The entrance door is often not visible: then it is usually behind the camera; only list doors you can see.
For doors and windows give the wall ("back", "left", "right", "front" = behind the camera) and "pos", the centre along that wall from 0 to 1, measured in the same plan coordinates (x for the back and front walls, y for the left and right walls).
First, in "observations" (written in Traditional Chinese, short, the user will read it), describe in words where each item is (which wall it touches, near or far from the camera, left or right, which way it is long), then give the numbers so they agree with those words.
Return exactly this shape:
{"observations": "...", "roomWidthCm": number (left wall to right wall, usually 250-400), "roomLengthCm": number (camera wall to back wall, usually 250-450), "hasOwnBathroom": boolean,
 "doors": [{"wall": "...", "pos": 0-1, "widthCm": number}],
 "windows": [{"wall": "...", "pos": 0-1, "widthCm": number, "balcony": boolean}],
 "furniture": [{"type": "...", "x1": 0-1, "x2": 0-1, "y1": 0-1, "y2": 0-1, "touches": [...], "long": "x|y", "headWall": "beds only"}]}`;
// 看圖模型：先試比較會推理空間的，帳號不能用（找不到、沒權限）就換下一個
const VISION_MODELS = process.env.VISION_MODEL ? [process.env.VISION_MODEL] : ['gpt-5.2', 'gpt-5', 'gpt-4.1'];
const CHECK_PROMPT = `The second image is a top-down sketch drawn from your previous answer (shown below). Compare it carefully with the photo, item by item:
- Is each piece against the same wall as in the photo? Near or far from the camera? Left or right?
- Is it turned the right way (which direction is it long)? For the bed, is the headboard against the correct wall?
- Did you miss anything, or invent anything? Is the room size plausible from the floor tiles, doors and furniture sizes?
Fix every mistake and return the full corrected JSON in exactly the same shape (with new "observations").
Previous answer:
`;
async function visionCall(content) {
  let last;
  for (const model of VISION_MODELS) {
    const r = await fetch(`${OPENAI_BASE}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, response_format: { type: 'json_object' }, messages: [{ role: 'user', content }] }),
    });
    const text = await r.text();
    if (r.ok) {
      try { return { layout: JSON.parse(JSON.parse(text).choices?.[0]?.message?.content || '{}'), model }; }
      catch { throw httpError(502, 'AI 回傳的格式看不懂，請再試一次'); }
    }
    last = httpError(r.status, explainOpenAIError(r.status, text));
    if (![400, 403, 404].includes(r.status)) break;      // 額度、金鑰錯誤這類，換模型也沒用
  }
  throw last;
}
async function analyze(req, res) {
  requireKey(req);
  rateLimit(req, 'vision', 10);
  const { image, sketch, previous } = await readJson(req);
  if (!image || typeof image !== 'string') throw httpError(400, '缺少照片');
  const t0 = Date.now();
  const content = [{ type: 'text', text: ANALYZE_PROMPT }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image}`, detail: 'high' } }];
  // 第二次：把第一次的答案畫成平面草圖，請它對照照片自己改錯
  if (typeof sketch === 'string' && sketch && previous) {
    content.push({ type: 'image_url', image_url: { url: `data:image/png;base64,${sketch}`, detail: 'high' } },
      { type: 'text', text: CHECK_PROMPT + JSON.stringify(previous).slice(0, 6000) });
  }
  const { layout, model } = await visionCall(content);
  send(res, 200, { layout, openaiMs: Date.now() - t0, model });
}

/* ---------- 路由 ---------- */
const server = http.createServer(async (req, res) => {
  const route = `${req.method} ${req.url.split('?')[0]}`;
  try {
    if (route === 'GET /api/health') return send(res, 200, { ok: true, hasKey: Boolean(OPENAI_KEY), needCode: Boolean(SITE_CODE), codeOk: codeOk(req) });
    if (route === 'POST /api/redesign') return await redesign(req, res);
    if (route === 'POST /api/suggest') return await suggest(req, res);
    if (route === 'POST /api/analyze') return await analyze(req, res);
    if (req.method === 'GET') return serveStatic(req, res);
    send(res, 405, { error: '不支援這種請求' });
  } catch (err) {
    if (!err.status) console.error(err);
    if (!res.headersSent) send(res, err.status || 500, { error: err.status ? err.message : '伺服器發生錯誤：' + err.message });
  }
});

server.listen(PORT, () => {
  console.log(`房間改造助手已啟動： http://localhost:${PORT}`);
  if (!OPENAI_KEY) console.log('⚠ 還沒設定 OPENAI_API_KEY，AI 功能會無法使用（模擬模式仍可用）。');
});
