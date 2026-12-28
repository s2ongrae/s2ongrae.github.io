/* 포털 메인 탭 '지금 볼 것'과 프로젝트 탭 '프로젝트별 할 일' (2026-12-28) — 현황판과 같은 값(board_get)과 같은 카드(BoardView)를 쓴다.
   index.html 의 projLoad() 가 부른다. 서버 호출은 포털의 post() 하나로만 한다. */
(function (root) {
  'use strict';
  var V = root.BoardView, box = root.document.getElementById('proj-list'), sum = root.document.getElementById('proj-sum'), msg = root.document.getElementById('proj-msg');
  var focus = root.document.getElementById('focus-list'), focusMsg = root.document.getElementById('focus-msg');
  if (!V || !box) return;
  var data = null, busy = false, at = 0;
  function say(m) { msg.textContent = focusMsg.textContent = m || ''; }
  function plain(t) { box.innerHTML = focus.innerHTML = '<p class="pc-n">' + t + '</p>'; }
  function paint() {
    var h = V.homeView(data, Date.now(), '/board/');
    var f = V.focusView(data, Date.now(), '/board/');
    sum.textContent = h.sum; box.innerHTML = h.html; focus.innerHTML = f.html;
    if (root.ptabCount) root.ptabCount('projects', f.n);
  }
  function load(force) {
    if (busy || note.busy() || (!force && data && Date.now() - at < 5 * 60000)) return Promise.resolve();
    busy = true;
    var saved = note.saved;
    return root.post({ action: 'board_get' }).then(function (d) {
      if (!d || !d.ok) {
        if (d && d.code === 'noconfig') { plain('서버를 연결하면 프로젝트마다 할 일이 보여요.'); return; }
        throw new Error('board_get');
      }
      if (data && (note.busy() || saved !== note.saved)) d.notes = data.notes;   // 읽는 사이에 체크한 것이 되돌아가지 않게
      data = d; at = Date.now(); say(''); if (!note.busy()) paint();
    }).catch(function () {
      if (data) say('새로 불러오지 못했어요. 아까 읽은 값이에요.');
      else plain('할 일을 불러오지 못했어요. 새로고침을 눌러 주세요.');
    }).then(function () { busy = false; });
  }
  var note = V.noteQueue({ data: function () { return data; }, post: function (b) { return root.post(b); }, paint: paint, reload: function () { return load(true); }, say: say });
  function onTick(e) {
    var el = e.target, card = el.closest('[data-id]');
    if (!data || !card || el.dataset.act !== 'tick') return;
    var p = data.board.projects.filter(function (x) { return x.id === card.dataset.id; })[0];
    if (p) { say(''); note(p, V.tickMut(el.dataset.t, el.checked), function (m) { if (!m) say('끝난 일로 옮겼어요. 되돌리려면 대시보드의 끝난 일에서 체크를 풀어 주세요.'); }); }
  }
  box.addEventListener('change', onTick);
  focus.addEventListener('change', onTick);
  root.document.addEventListener('visibilitychange', function () { if (!root.document.hidden && data) load(false); });
  root.ProjHome = { load: load };
  if (root.PROJ_WANT) load(true);
})(window);
