/* =========================================================
   房間主題（給小資租屋族）：一進「規劃擺放」先選雅房或套房
   - 雅房：共用衛浴，房間小；套房：有自己的衛浴（多一扇浴室門）
   - 房東附了哪些家具：先放進房間、標成「房東附的」，不列入購物清單，「幫我挑家具」只補缺的
   - 房東不給釘牆：吊櫃、層板、壁掛電視會提醒，收納改推落地的
   ========================================================= */
const ROOM_INFO = {
  yafang: { size: [270, 300], desc: '共用衛浴、房間小，床＋衣櫃＋書桌就差不多滿了',
    common: ['單人床', '衣櫃', '書桌', '椅子', '吊衣架', '三層櫃', '床頭櫃', '抽屜櫃', '收納櫃', '書櫃', '穿衣鏡', '地毯'] },
  studio: { size: [330, 380], desc: '有自己的衛浴（多一扇浴室門），可以多一點生活空間',
    common: ['單人床', '雙人床', '衣櫃', '書桌', '椅子', '吊衣架', '三層櫃', '床頭櫃', '單人沙發', '電視櫃', '書櫃', '收納櫃', '地毯'] },
};
// 房東常附的家具：[代號, 名稱, 寬, 深, 高, 離地]
const LANDLORD_ITEMS = {
  bed: room => room === 'studio' ? ['單人床', 105, 188, 45, 0] : ['單人床', 90, 188, 45, 0],
  wardrobe: () => ['衣櫃', 90, 60, 200, 0],
  desk: () => ['書桌', 100, 50, 75, 0],
  chair: () => ['椅子', 45, 50, 85, 0],
};
const LANDLORD_KIND = { bed: 'bed', wardrobe: 'wardrobe', desk: 'desk', chair: 'chair' };
const roomName = id => ROOM_TYPES.find(t => t.id === id)?.zh || '房間';
let pickerSel = null;

function openRoomPicker() {
  pickerSel = S.roomType || 'yafang';
  $('#roomCards').innerHTML = ROOM_TYPES.map((t, i) => `
    <button class="room-card" role="radio" aria-checked="${t.id === pickerSel}" data-room="${t.id}">
      <span class="room-no">${String(i + 1).padStart(2, '0')}</span>
      <b>${t.zh}</b>
      <span>${ROOM_INFO[t.id].desc}</span>
      <small>預設 ${ROOM_INFO[t.id].size.join(' × ')} cm（約 ${(ROOM_INFO[t.id].size[0] * ROOM_INFO[t.id].size[1] / 33058).toFixed(1)} 坪）</small>
    </button>`).join('');
  fillPickerSize(!S.roomType);
  const loose = S.furn.filter(f => !f.fixed && !f.owned);
  $('#pickerClearWrap').hidden = !loose.length;
  $('#pickerClear').checked = false;
  $('#pickerClearText').textContent = loose.length ? `清空房間裡其他的家具，重新開始（目前有：${[...new Set(loose.map(f => f.name))].join('、')}）` : '';
  $('#pickerNoDrill').checked = S.noDrill;
  // 房東附的家具：勾選狀態 = 房間裡實際有的（一開始都沒勾，勾了才放）
  $$('#landlordChips input').forEach(c => { c.checked = S.furn.some(f => f.owned && furnKind(f) === LANDLORD_KIND[c.value]); });
  $('#pickerSkip').hidden = !!S.roomType;
  $('#pickerClose').hidden = !S.roomType;
  $('#roomPicker').hidden = false;
  document.body.classList.add('modal-open');
}
// 第一次選：填這類房間的預設尺寸；之後換類型：保留目前房間的尺寸
function fillPickerSize(useDefault) {
  const [w, l] = useDefault ? ROOM_INFO[pickerSel].size : [S.room.W, S.room.L];
  $('#pickerW').value = w; $('#pickerL').value = l; $('#pickerH').value = S.room.H;
}
function closeRoomPicker() {
  $('#roomPicker').hidden = true;
  document.body.classList.remove('modal-open');
}

function startRoom(type) {
  const first = !S.roomType;
  S.roomType = type;
  S.noDrill = $('#pickerNoDrill').checked;
  $('#noDrill').checked = S.noDrill;
  S.room.W = Math.max(100, +$('#pickerW').value || ROOM_INFO[type].size[0]);
  S.room.L = Math.max(100, +$('#pickerL').value || ROOM_INFO[type].size[1]);
  S.room.H = Math.max(180, +$('#pickerH').value || 260);
  $('#roomW').value = S.room.W; $('#roomL').value = S.room.L; $('#roomH').value = S.room.H;
  if ($('#pickerClear').checked) { S.furn = S.furn.filter(f => f.fixed || f.owned); S.selected = null; }
  // 套房多一扇浴室門；雅房沒有
  S.doors = S.doors.filter(d => !d.bath);
  if (type === 'studio') S.doors.push({ wall: 'right', pos: 30, width: 70, dh: 200, bath: true, out: true });   // 浴室門通常往浴室裡開，不佔房間
  renderOpenings();
  // 房東附的家具：照勾選同步——沒勾的拿掉，勾了、房間裡還沒有的放進去
  const added = [];
  $$('#landlordChips input').forEach(c => {
    const kind = LANDLORD_KIND[c.value];
    if (!c.checked) { S.furn = S.furn.filter(f => !(f.owned && furnKind(f) === kind)); return; }
    const [name, w, d, h, z] = LANDLORD_ITEMS[c.value](type);
    if (S.furn.some(f => f.owned && furnKind(f) === kind)) return;
    S.furn = S.furn.filter(f => furnKind(f) !== kind || f.fixed);   // 原本自己放的同一種，換成房東附的
    const f = addFurniture(name, w, d, h, z);
    if (f) { f.owned = true; added.push(name); }
  });
  S.selected = null;
  // 換風格頁的「這是什麼房間」也跟著選
  roomTypeId = type; renderRoomTypes();
  renderPresets(); updateRoomBadge();
  closeRoomPicker();
  refresh();
  if (typeof PENDING_NEEDS === 'string' && PENDING_NEEDS) { const t = PENDING_NEEDS; PENDING_NEEDS = null; setTimeout(() => runPendingNeeds(t), 50); }
  toast(first
    ? `開始設計${roomName(type)}${added.length ? `：房東附的 ${added.join('、')} 已經放進去了` : ''}。接著可以按「幫我挑家具＋排好」補齊缺的`
    : `已換成${roomName(type)}`);
}
function updateRoomBadge() {
  const t = S.roomType;
  $('#roomBadgeText').textContent = t ? `${roomName(t)}・${S.room.W} × ${S.room.L} cm（約 ${(S.room.W * S.room.L / 33058).toFixed(1)} 坪）` : '還沒選房間類型';
  $('#pickRoomName').textContent = t ? roomName(t) : '雅房';
}

function bindRooms() {
  $('#roomCards').onclick = e => {
    const b = e.target.closest('[data-room]'); if (!b) return;
    pickerSel = b.dataset.room;
    $$('#roomCards .room-card').forEach(c => c.setAttribute('aria-checked', c.dataset.room === pickerSel));
    if (!S.roomType) fillPickerSize(true);
  };
  $('#pickerStart').onclick = () => startRoom(pickerSel);
  $('#pickerSkip').onclick = () => { pickerSel = 'yafang'; fillPickerSize(true); startRoom('yafang'); };
  $('#pickerClose').onclick = closeRoomPicker;
  $('#changeRoom').onclick = openRoomPicker;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#roomPicker').hidden && S.roomType) closeRoomPicker(); });
  // 房間尺寸改了，標題上的尺寸也要跟著變
  ['#roomW', '#roomL'].forEach(s => $(s).addEventListener('change', updateRoomBadge));
  $('#noDrill').onchange = e => { S.noDrill = e.target.checked; refresh(); if (typeof renderShop === 'function') renderShop(); };
}
