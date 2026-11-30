/* =========================================================
   共用小工具
   ========================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const kb = bytes => (bytes / 1024).toFixed(1);
const byteLen = s => new Blob([s]).size;

// 和 CSS 變數一致的顏色（canvas 用）
const C = {
  paper: '#F8F9F6', ink: '#1F3A2E', inkSoft: '#55695E', line: '#C9D2C7',
  sage: '#A9BBA2', oak: '#CDA76C', oakDeep: '#8F6D3A', alert: '#A8344F', glass: '#8DB6C7',
};
const HAND_FONT = '"LXGW WenKai TC", "Kaiti TC", serif';

// 畫面下方的小通知
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').append(el);
  // 最多同時顯示 3 則，太多就把最舊的拿掉
  while ($('#toasts').children.length > 3) $('#toasts').firstElementChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 3200);
}

// 按鈕「處理中」狀態
function setBusy(btn, busy) {
  if (busy) { btn.dataset.label = btn.textContent; btn.innerHTML = '<span class="spin"></span>處理中'; }
  else btn.textContent = btn.dataset.label || btn.textContent;
  btn.disabled = busy;
}
