/* =========================================================
   房間主題：一進「規劃擺放」先選要設計哪種房間（臥室、套房、客廳…）
   - 房間一開始是空的，不會預設放一張床
   - 「加入家具」把這類房間常用的排前面
   - 「幫我挑家具」、換風格頁的房間類型都跟著這個主題
   ========================================================= */
const ROOM_INFO = {
  bedroom: { size: [350, 300], desc: '睡覺、收納為主', common: ['單人床', '雙人床', '床頭櫃', '衣櫃', '書桌', '椅子', '穿衣鏡', '地毯', '吊櫃', '冷氣'] },
  studio:  { size: [420, 350], desc: '睡覺、工作、生活都在同一間', common: ['單人床', '雙人床', '衣櫃', '書桌', '椅子', '單人沙發', '電視櫃', '壁掛電視', '床頭櫃', '冷氣'] },
  living:  { size: [420, 360], desc: '沙發、電視、聊天', common: ['雙人沙發', '單人沙發', '茶几', '電視櫃', '壁掛電視', '書櫃', '收納櫃', '地毯', '冷氣'] },
  study:   { size: [300, 280], desc: '書桌、書櫃、專心工作', common: ['書桌', '椅子', '書櫃', '牆面層板', '吊櫃', '單人沙發', '地毯'] },
  kids:    { size: [320, 300], desc: '床、書桌、玩具收納', common: ['單人床', '書桌', '椅子', '書櫃', '衣櫃', '收納櫃', '地毯', '床頭櫃'] },
  dining:  { size: [360, 300], desc: '餐桌、餐椅、餐櫃', common: ['餐桌', '椅子', '收納櫃', '電視櫃', '地毯'] },
};
const roomName = id => ROOM_TYPES.find(t => t.id === id)?.zh || '房間';
let pickerSel = null;

function openRoomPicker() {
  pickerSel = S.roomType || 'bedroom';
  $('#roomCards').innerHTML = ROOM_TYPES.map((t, i) => `
    <button class="room-card" role="radio" aria-checked="${t.id === pickerSel}" data-room="${t.id}">
      <span class="room-no">${String(i + 1).padStart(2, '0')}</span>
      <b>${t.zh}</b>
      <span>${ROOM_INFO[t.id].desc}</span>
      <small>預設 ${ROOM_INFO[t.id].size.join(' × ')} cm</small>
    </button>`).join('');
  fillPickerSize(!S.roomType);
  $('#pickerClearWrap').hidden = !S.furn.length;
  $('#pickerClear').checked = false;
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
  S.room.W = Math.max(100, +$('#pickerW').value || ROOM_INFO[type].size[0]);
  S.room.L = Math.max(100, +$('#pickerL').value || ROOM_INFO[type].size[1]);
  S.room.H = Math.max(180, +$('#pickerH').value || 260);
  $('#roomW').value = S.room.W; $('#roomL').value = S.room.L; $('#roomH').value = S.room.H;
  if ($('#pickerClear').checked) { S.furn = []; S.selected = null; }
  // 換風格頁的「這是什麼房間」也跟著選
  roomTypeId = type; renderRoomTypes();
  renderPresets(); updateRoomBadge();
  closeRoomPicker();
  refresh();
  toast(first ? `開始設計${roomName(type)}：可以點「幫我挑家具＋排好」，或從右邊把家具拖進房間` : `已換成${roomName(type)}`);
}
function updateRoomBadge() {
  const t = S.roomType;
  $('#roomBadgeText').textContent = t ? `${roomName(t)}・${S.room.W} × ${S.room.L} cm` : '還沒選房間類型';
  $('#pickRoomName').textContent = t ? roomName(t) : '臥室';
}

function bindRooms() {
  $('#roomCards').onclick = e => {
    const b = e.target.closest('[data-room]'); if (!b) return;
    pickerSel = b.dataset.room;
    $$('#roomCards .room-card').forEach(c => c.setAttribute('aria-checked', c.dataset.room === pickerSel));
    if (!S.roomType) fillPickerSize(true);
  };
  $('#pickerStart').onclick = () => startRoom(pickerSel);
  $('#pickerSkip').onclick = () => { pickerSel = 'bedroom'; fillPickerSize(true); startRoom('bedroom'); };
  $('#pickerClose').onclick = closeRoomPicker;
  $('#changeRoom').onclick = openRoomPicker;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#roomPicker').hidden && S.roomType) closeRoomPicker(); });
  // 房間尺寸改了，標題上的尺寸也要跟著變
  ['#roomW', '#roomL'].forEach(s => $(s).addEventListener('change', updateRoomBadge));
}
