/* =========================================================
   進入點：切換頁面、兩個功能之間的連結、初始化
   ========================================================= */
function showView(name) {
  $$('.rail-nav button').forEach(b => b.classList.toggle('is-active', b.dataset.view === name));
  $$('.view').forEach(v => v.classList.toggle('is-active', v.id === 'view-' + name));
  if (name === 'plan') { refresh(); if (!S.roomType) openRoomPicker(); }
  if (name === 'ai') updateModeUI();      // 「照我的擺法」要重畫最新的平面圖
  window.scrollTo({ top: 0 });
}

document.addEventListener('DOMContentLoaded', () => {
  $$('[data-view]').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));
  // 首頁的兩張大卡片
  $$('[data-go]').forEach(b => b.addEventListener('click', () => showView(b.dataset.go)));
  // 頁面裡互相連結的按鈕（例如「到規劃擺放查看」）
  document.addEventListener('click', e => { const b = e.target.closest('[data-view-link]'); if (b) showView(b.dataset.viewLink); });
  // 規劃擺放 → 用這個角度生成氛圍圖
  $('#toStyle').onclick = () => {
    if (!S.furn.length) { toast('先放幾件家具，再生成風格圖', 'bad'); return; }
    setMode('plan'); showView('ai');
  };

  bindPlan(); bindAI(); bindLog(); bindArrange(); bindShop(); bindRooms();
  renderOpenings(); renderPresets(); renderModes(); renderRoomTypes(); renderStyles(); renderPlanStyles(); renderCompare(); renderLog();
  // 3D 左下角的風格按鈕：和「換風格」頁共用
  $('#styleTools').onclick = e => { const b = e.target.closest('[data-i]'); if (b) setStyle(+b.dataset.i); };
  checkServer();

  // 房間一開始是空的：第一次進「規劃擺放」會先問要設計什麼房間
  updateRoomBadge();
  refresh();

  // 手寫字型載入後重畫平面圖上的文字
  document.fonts?.ready.then(() => { if ($('#view-plan').classList.contains('is-active')) refresh(); });
});
