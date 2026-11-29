/* =========================================================
   紀錄：每次呼叫 AI 的傳輸量與時間
   總等待時間 = OpenAI 處理時間 + 網路與伺服器的額外時間
   ========================================================= */
const LOG = [];

function addLog(task, r, ms, ok, note = '') {
  const mock = provider() === 'mock';
  const sec = ms / 1000;
  const aiSec = r && r.openaiMs != null ? r.openaiMs / 1000 : null;
  LOG.push({
    time: new Date().toLocaleTimeString('zh-TW', { hour12: false }),
    task,
    model: mock ? '模擬模式' : (task.startsWith('改造圖') ? `${$('#imgModel').value}（${$('#imgQuality').value}）` : $('#txtModel').value),
    res: r?.res || '–',
    up: r?.up != null ? +kb(r.up) : null,
    down: r?.down != null ? +kb(r.down) : null,
    sec: +sec.toFixed(2),
    aiSec: aiSec != null ? +aiSec.toFixed(2) : null,
    netSec: aiSec != null ? +(sec - aiSec).toFixed(2) : null,
    ok,
    note: ok ? '' : note.split('\n')[0],
  });
  renderLog();
}

function renderLog() {
  const avg = arr => arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;
  const fmt = (arr, d = 2) => arr.length ? avg(arr).toFixed(d) : '–';

  // 各模型平均
  const groups = {};
  LOG.forEach(l => (groups[`${l.task}｜${l.model}`] ||= []).push(l));
  const rows = Object.entries(groups).map(([k, arr]) => {
    const ok = arr.filter(l => l.ok), [task, model] = k.split('｜');
    const ai = ok.filter(l => l.aiSec != null);
    return `<tr><td>${esc(task)}</td><td>${esc(model)}</td><td class="num">${arr.length}</td>
      <td class="num">${Math.round(ok.length / arr.length * 100)}%</td>
      <td class="num">${fmt(ok.map(l => l.sec))}</td>
      <td class="num">${fmt(ai.map(l => l.aiSec))}</td>
      <td class="num">${fmt(ai.map(l => l.netSec))}</td>
      <td class="num">${fmt(ok.map(l => l.up), 1)}</td>
      <td class="num">${fmt(ok.map(l => l.down), 1)}</td></tr>`;
  });
  $('#summary').innerHTML = `<thead><tr><th>任務</th><th>模型（畫質）</th><th>次數</th><th>成功率</th><th>平均總等待（秒）</th><th>OpenAI 處理（秒）</th><th>網路＋伺服器（秒）</th><th>平均上傳 KB</th><th>平均下載 KB</th></tr></thead>
    <tbody>${rows.join('') || '<tr><td class="empty" colspan="9">還沒有紀錄。到「換風格」產生一張改造圖或推薦家具，這裡就會出現數據。</td></tr>'}</tbody>`;

  // 全部紀錄（等待時間附長條）
  const maxSec = Math.max(1, ...LOG.map(l => l.sec));
  $('#logTable').innerHTML = `<thead><tr><th>時間</th><th>任務</th><th>模型（畫質）</th><th>圖片解析度</th><th>上傳 KB</th><th>下載 KB</th><th>總等待（秒）</th><th>OpenAI（秒）</th><th>網路＋伺服器（秒）</th><th>結果</th></tr></thead>
    <tbody>${[...LOG].reverse().map(l => `<tr>
      <td>${l.time}</td><td>${esc(l.task)}</td><td>${esc(l.model)}</td><td>${l.res}</td>
      <td class="num">${l.up ?? '–'}</td><td class="num">${l.down ?? '–'}</td>
      <td class="num"><span class="bar" style="width:${Math.round(l.sec / maxSec * 80)}px"></span>${l.sec}</td>
      <td class="num">${l.aiSec ?? '–'}</td><td class="num">${l.netSec ?? '–'}</td>
      <td class="${l.ok ? '' : 'fail'}">${l.ok ? '成功' : '失敗：' + esc(l.note)}</td></tr>`).join('')
      || '<tr><td class="empty" colspan="10">還沒有紀錄。</td></tr>'}</tbody>`;
}

function exportCsv() {
  if (!LOG.length) { toast('還沒有紀錄可以匯出', 'bad'); return; }
  const head = ['時間', '任務', '模型（畫質）', '圖片解析度', '上傳KB', '下載KB', '總等待秒', 'OpenAI處理秒', '網路與伺服器秒', '成功', '錯誤訊息'];
  const lines = [head, ...LOG.map(l => [l.time, l.task, l.model, l.res, l.up ?? '', l.down ?? '', l.sec, l.aiSec ?? '', l.netSec ?? '', l.ok ? '是' : '否', l.note])];
  const csv = '﻿' + lines.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'ai-network-log.csv';
  a.click();
  toast('已匯出 CSV');
}

function bindLog() {
  $('#exportCsv').onclick = exportCsv;
  $('#clearLog').onclick = () => { LOG.length = 0; renderLog(); toast('紀錄已清除'); };
}
