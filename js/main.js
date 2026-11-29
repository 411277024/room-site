/* =========================================================
   進入點：切換頁面、兩個功能之間的連結、初始化
   ========================================================= */
function showView(name) {
  $$('.rail-nav button').forEach(b => b.classList.toggle('is-active', b.dataset.view === name));
  $$('.view').forEach(v => v.classList.toggle('is-active', v.id === 'view-' + name));
  if (name === 'plan') refresh();
  if (name === 'ai') updateModeUI();      // 「照我的擺法」要重畫最新的平面圖
  window.scrollTo({ top: 0 });
}

document.addEventListener('DOMContentLoaded', () => {
  $$('[data-view]').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));
  // 首頁的兩張大卡片
  $$('[data-go]').forEach(b => b.addEventListener('click', () => showView(b.dataset.go)));
  // 頁面裡互相連結的按鈕（例如「到規劃擺放查看」）
  document.addEventListener('click', e => { const b = e.target.closest('[data-view-link]'); if (b) showView(b.dataset.viewLink); });
  // 規劃擺放 → 用這個擺法生成風格圖
  $('#toStyle').onclick = () => {
    if (!S.furn.length) { toast('先放幾件家具，再生成風格圖', 'bad'); return; }
    setMode('plan'); showView('ai');
  };

  bindPlan(); bindAI(); bindLog();
  renderOpenings(); renderPresets(); renderModes(); renderRoomTypes(); renderStyles(); renderCompare(); renderLog();
  checkServer();

  // 預設放一張床，讓第一次打開就看得到效果
  addFurniture('單人床', 90, 188, 40, 0);
  S.selected = null;
  refresh();

  // 手寫字型載入後重畫平面圖上的文字
  document.fonts?.ready.then(() => { if ($('#view-plan').classList.contains('is-active')) refresh(); });
});
