/* 김성래 포트폴리오 — 테마·읽는 자리 표시와, 프로젝트 절의 예시 데모 세 가지.
   데모에 쓰는 이름·수치·상태는 모두 예시 데이터다. 실제 고객 정보나 실측값은 넣지 않는다. */
(function () {
  'use strict';

  var root = document.documentElement;
  var button = document.getElementById('theme');
  var colorMeta = document.getElementById('themeColor');
  var LABEL = { light: '화면을 어둡게 바꾸기', dark: '화면을 밝게 바꾸기' };
  var COLOR = { light: '#FAF9F6', dark: '#111318' };

  function current() { return root.dataset.theme === 'dark' ? 'dark' : 'light'; }

  function paint() {
    var now = current();
    if (colorMeta) colorMeta.setAttribute('content', COLOR[now]);
    if (button) {
      button.setAttribute('aria-label', LABEL[now]);
      button.setAttribute('title', LABEL[now]);
      button.setAttribute('aria-pressed', now === 'dark' ? 'true' : 'false');
    }
  }

  function remember() {
    try { localStorage.setItem('portfolio-theme', current()); } catch (e) { /* 저장 못 해도 이번 화면은 바뀐다 */ }
  }

  paint();

  if (button) {
    button.addEventListener('click', function () {
      root.dataset.theme = current() === 'dark' ? 'light' : 'dark';
      paint();
      remember();
    });
  }

  // 저장해 둔 선택이 없을 때만 기기 설정을 따라간다.
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var follow = function (e) {
      var saved = null;
      try { saved = localStorage.getItem('portfolio-theme'); } catch (err) { /* 무시 */ }
      if (saved === 'dark' || saved === 'light') return;
      root.dataset.theme = e.matches ? 'dark' : 'light';
      paint();
    };
    if (mq.addEventListener) mq.addEventListener('change', follow);
    else if (mq.addListener) mq.addListener(follow);
  }

  // 지금 읽고 있는 마디를 위쪽 메뉴에 표시한다. (맨 위에서는 아무것도 표시하지 않는다)
  var links = [].slice.call(document.querySelectorAll('#nav a'));
  var sections = links.map(function (a) {
    var id = a.getAttribute('href');
    return id && id.charAt(0) === '#' ? document.querySelector(id) : null;
  }).filter(Boolean);

  var mark = function (id) {
    links.forEach(function (a) {
      if (id && a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  };

  if (sections.length) {
    var line = 0, waiting = false;
    var update = function () {
      waiting = false;
      var now = null;
      sections.forEach(function (s) { if (s.getBoundingClientRect().top <= line) now = s.id; });
      mark(now);
    };
    var queue = function () {
      line = window.innerHeight * 0.4;
      if (waiting) return;
      waiting = true;
      window.requestAnimationFrame(update);
    };
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue, { passive: true });
    queue();
  }
})();

/* ── 프로젝트 절의 예시 데모 ───────────────────────────────────────────── */
(function () {
  'use strict';

  var root = document.documentElement;
  root.classList.add('has-js');

  var calm = false;
  try { calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { calm = false; }
  function pause(ms) { return calm ? Math.min(ms, 160) : ms; }
  function $(sel, base) { return (base || document).querySelector(sel); }
  function $$(sel, base) { return Array.prototype.slice.call((base || document).querySelectorAll(sel)); }
  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* 탭 — 좌우 방향키와 Home·End 로도 옮길 수 있게 한다. */
  var tabs = $$('[data-demo-tab]');
  var panels = $$('[data-demo-panel]');

  function showTab(name, moveFocus) {
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-demo-tab') === name;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.setAttribute('tabindex', on ? '0' : '-1');
      if (on && moveFocus) t.focus();
    });
    panels.forEach(function (p) {
      p.classList.toggle('is-on', p.getAttribute('data-demo-panel') === name);
    });
  }

  if (tabs.length) {
    showTab('office', false);
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { showTab(t.getAttribute('data-demo-tab'), false); });
      t.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        if (next === null) return;
        e.preventDefault();
        showTab(tabs[next].getAttribute('data-demo-tab'), true);
      });
    });
  }

  /* ── 데모 ① AI 비서실 관제 ── */
  var START = [
    { name: '총괄', role: '오더를 쪼개 배분', state: '진행', task: '오늘 오더 2건 나누는 중', q: 0 },
    { name: '코드', role: '화면·PR', state: '진행', task: 'PR #12 마무리', q: 2 },
    { name: '리서치', role: '자료 찾기', state: '완료', task: '어제 자료 12건 정리', q: 0 },
    { name: '팩트체크', role: '숫자·출처 확인', state: '대기', task: '다음 오더 기다리는 중', q: 0 },
    { name: '콘텐츠', role: '글·카드뉴스', state: '진행', task: '카드뉴스 3장 쓰는 중', q: 1 },
    { name: '검수', role: '교차 검토', state: '대기', task: '검토할 결과 기다리는 중', q: 1 }
  ];
  var agents = JSON.parse(JSON.stringify(START));
  var ORDERS = ['주간 보고 정리', '카드뉴스 문구 다시 쓰기'];
  var orders = ORDERS.slice();
  var prCount = 1;
  var runId = 0;
  var running = false;

  function agent(name) {
    for (var i = 0; i < agents.length; i++) if (agents[i].name === name) return agents[i];
    return null;
  }

  function count(field, value) {
    var n = $('[data-office="' + field + '"]');
    if (n) n.textContent = String(value);
  }

  function paintOffice() {
    var board = $('[data-office="agents"]');
    if (!board) return;
    board.textContent = '';
    agents.forEach(function (a) {
      var li = node('li', 'agent');
      li.appendChild(node('span', 'agent-name', a.name));
      li.appendChild(node('span', 'agent-state is-' + (a.state === '진행' ? 'doing' : a.state === '완료' ? 'done' : 'wait'), a.state));
      li.appendChild(node('span', 'agent-role', a.role + (a.q > 0 ? ' · 대기 ' + a.q + '건' : '')));
      li.appendChild(node('span', 'agent-task', a.task));
      board.appendChild(li);
    });

    var doing = 0, done = 0;
    agents.forEach(function (a) {
      if (a.state === '진행') doing++;
      if (a.state === '완료') done++;
    });
    count('queue', orders.length);

    var queueList = $('[data-office="orders"]');
    if (queueList) {
      queueList.textContent = '';
      if (!orders.length) queueList.appendChild(node('li', 'order-empty', '큐가 비었습니다'));
      orders.forEach(function (o) {
        queueList.appendChild(node('li', 'order', o));
      });
    }
    count('doing', doing);
    count('done', done);
    count('pr', prCount);
  }

  function log(text) {
    var list = $('[data-office="log"]');
    if (!list) return;
    var li = node('li', 'log-line', text);
    list.insertBefore(li, list.firstChild);
    while (list.children.length > 5) list.removeChild(list.lastChild);
  }

  function buttonsLock(lock) {
    running = lock;
    $$('[data-office-act]').forEach(function (b) {
      if (b.getAttribute('data-office-act') === 'reset') return;
      b.disabled = lock;
    });
    var panel = $('#panel-office');
    if (panel) panel.setAttribute('aria-busy', lock ? 'true' : 'false');
  }

  function play(steps) {
    var token = ++runId;
    buttonsLock(true);
    var i = 0;
    (function step() {
      if (token !== runId) return;
      if (i >= steps.length) { buttonsLock(false); return; }
      var s = steps[i++];
      window.setTimeout(function () {
        if (token !== runId) return;
        s();
        paintOffice();
        step();
      }, pause(i === 1 ? 120 : 820));
    })();
  }

  function setAgent(name, state, task) {
    var a = agent(name);
    if (!a) return;
    a.state = state;
    if (task) a.task = task;
  }

  function clearQueue(name) {
    var a = agent(name);
    if (a) a.q = 0;
  }

  function orderFlow() {
    if (running) return;
    orders.unshift('데모 문구 다시 쓰기');
    paintOffice();
    play([
      function () { log('새 오더 — "데모 문구 다시 쓰기" 큐에 들어왔습니다'); },
      function () { setAgent('총괄', '진행', '오더를 여섯 갈래로 쪼개는 중'); log('총괄 — 오더를 여섯 갈래로 쪼개 배분했습니다'); },
      function () { setAgent('리서치', '진행', '쓸 자료 다시 찾는 중'); setAgent('콘텐츠', '진행', '새 문구 쓰는 중'); log('리서치·콘텐츠 — 동시에 시작했습니다'); },
      function () { setAgent('리서치', '완료', '자료 12건 정리'); log('리서치 — 자료 12건을 정리해 넘겼습니다'); },
      function () { setAgent('콘텐츠', '완료', '문구 3벌 작성'); setAgent('팩트체크', '진행', '숫자와 출처 12건 확인 중'); log('콘텐츠 — 문구 3벌 완료, 팩트체크로 넘겼습니다'); },
      function () { setAgent('팩트체크', '완료', '12건 확인'); setAgent('코드', '진행', '화면에 반영하고 PR 올리는 중'); log('팩트체크 — 숫자와 출처 12건을 확인했습니다'); },
      function () { log('코드 — 화면에 반영하고 PR을 올렸습니다'); },
      function () { setAgent('검수', '진행', '결과를 다시 읽는 중'); log('검수 — 다른 역할이 결과를 다시 읽었습니다'); },
      function () {
        setAgent('총괄', '진행', '남은 오더 2건 확인 중');
        setAgent('코드', '완료', 'PR #13 열림');
        setAgent('콘텐츠', '완료', '문구 3벌 작성');
        setAgent('검수', '완료', '검토 마침');
        clearQueue('코드');
        clearQueue('콘텐츠');
        clearQueue('검수');
        clearQueue('팩트체크');        prCount += 1;
        orders.shift();
        log('PR #13 열림 · 슬랙 보고 완료 · 오더 대기 ' + orders.length + '건');
      }
    ]);
  }

  function rebalance() {
    if (running) return;
    var workers = agents.filter(function (a) { return a.name !== '총괄'; });
    var max = null, min = null;
    workers.forEach(function (a) {
      if (!max || a.q > max.q) max = a;
      if (!min || a.q < min.q) min = a;
    });
    if (!max || !min || max.q - min.q < 1) {
      log('병목 없음 — 다섯 역할에 일이 고르게 나뉘어 있습니다');
      return;
    }
    var moved = max.q;
    max.q -= 1;
    min.q += 1;
    max.state = max.q > 0 ? '진행' : '대기';
    min.state = min.q > 0 ? '진행' : min.state;
    log('병목 자동 재배분 — ' + max.name + '에 몰린 ' + moved + '건 중 1건을 ' + min.name + '으로 넘겼습니다');
    paintOffice();
  }

  function resetOffice() {
    runId += 1;
    buttonsLock(false);
    agents = JSON.parse(JSON.stringify(START));
    orders = ORDERS.slice();
    prCount = 1;
    var list = $('[data-office="log"]');
    if (list) list.textContent = '';
    log('처음 상태로 돌아왔습니다 — 오더 대기 2건, 진행 3건');
    paintOffice();
  }

  if ($('[data-office="agents"]')) {
    paintOffice();
    log('지금 도는 일 — 코드에 일이 2건 몰려 있습니다');
    $$('[data-office-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-office-act');
        if (act === 'order') orderFlow();
        else if (act === 'rebalance') rebalance();
        else if (act === 'reset') resetOffice();
      });
    });
  }

  /* ── 데모 ② 세일즈·고객관리 화면 (가명) ── */
  var CLIENTS = [
    {
      key: 'minjun', name: '김민준', state: '가망 고객',
      last: '3일 전', next: '견적 회신 확인', due: '12월 22일',
      sum: '서른 명 규모 회사의 운영 담당. 지난 상담에서 예산 시기와 결재선을 확인했습니다. 담당자 한 명을 거쳐 대표 결재만 남아 있습니다.',
      todo: ['예산 시기 확인', '결재선 정리', '도입 사례 한 장 준비'],
      draft: '김민준 님, 지난 상담에서 말씀하신 예산 시기와 결재선 기준으로 견적을 다시 정리했습니다. 12월 22일까지 회신 주시면 이번 달 안에 도입 일정을 잡을 수 있습니다.'
    },
    {
      key: 'seoyeon', name: '박서연', state: '진행 중',
      last: '오늘 오전', next: '시범 계정 열어 주기', due: '12월 19일',
      sum: '팀 단위로 먼저 써 보고 정하겠다고 한 고객. 사용 인원과 권한 설정이 남아 있어 시범 계정 세팅을 기다리고 있습니다.',
      todo: ['사용 인원 확정', '권한 설정', '첫 사용 안내 보내기'],
      draft: '박서연 님, 말씀하신 사용 인원 기준으로 시범 계정을 열어 두었습니다. 12월 19일까지 한 번 써 보시고, 권한 설정에서 막히는 곳이 있으면 알려 주세요.'
    },
    {
      key: 'dohyun', name: '이도현', state: '기존 고객',
      last: '2주 전', next: '갱신 안내 발송', due: '1월 10일',
      sum: '지난해 도입해 지금까지 쓰는 고객. 만료가 1월 중순이라 60일 전 안내를 보낸 상태이고, 이용 인원 확대 여지를 함께 보고 있습니다.',
      todo: ['사용 현황 정리', '갱신 조건 확인', '인원 확대 제안'],
      draft: '이도현 님, 이용 기간 만료가 1월 10일이라 미리 안내드립니다. 올해 사용 기록을 보니 팀 두 곳에서 더 쓰실 수 있는 자리가 있었습니다. 갱신 조건과 함께 정리해 보내드리겠습니다.'
    }
  ];
  var picked = CLIENTS[0];

  function setSales(field, value) {
    var n = $('[data-sales="' + field + '"]');
    if (n) n.textContent = value;
  }

  function paintProgress() {
    var boxes = $$('[data-sales="todo"] input');
    var on = boxes.filter(function (b) { return b.checked; }).length;
    setSales('progress', on + ' / ' + boxes.length + ' 확인');
  }

  function paintClient() {
    setSales('name', picked.name);
    setSales('state', picked.state);
    setSales('last', picked.last);
    setSales('next', picked.next);
    setSales('due', picked.due);
    setSales('sum', picked.sum);

    var ul = $('[data-sales="todo"]');
    if (ul) {
      ul.textContent = '';
      picked.todo.forEach(function (item, i) {
        var id = 'todo-' + picked.key + '-' + i;
        var li = node('li');
        var box = document.createElement('input');
        box.type = 'checkbox';
        box.id = id;
        box.addEventListener('change', paintProgress);
        var label = document.createElement('label');
        label.setAttribute('for', id);
        label.textContent = item;
        li.appendChild(box);
        li.appendChild(label);
        ul.appendChild(li);
      });
    }

    var draft = $('[data-sales="draft"]');
    if (draft) draft.hidden = true;
    setSales('draftBody', '');
    paintProgress();
  }

  if ($('[data-sales="list"]')) {
    var list = $('[data-sales="list"]');
    CLIENTS.forEach(function (c, i) {
      var li = node('li');
      var b = node('button', 'client');
      b.type = 'button';
      b.setAttribute('data-client', c.key);
      b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
      b.appendChild(node('span', 'client-name', c.name));
      b.appendChild(node('span', 'client-state', c.state));
      b.addEventListener('click', function () {
        picked = c;
        $$('[data-client]').forEach(function (o) {
          o.setAttribute('aria-pressed', o.getAttribute('data-client') === c.key ? 'true' : 'false');
        });
        paintClient();
      });
      li.appendChild(b);
      list.appendChild(li);
    });
    paintClient();

    var draftBtn = $('[data-sales-act="draft"]');
    if (draftBtn) {
      draftBtn.addEventListener('click', function () {
        var draft = $('[data-sales="draft"]');
        setSales('draftBody', picked.draft);
        if (draft) draft.hidden = false;
      });
    }
  }

  /* ── 데모 ③ 영업 성과 비교 ── */
  var RESULT = {
    before: {
      rate: '27%대',
      stages: [['문의', 100], ['상담', 62], ['제안', 34], ['계약', 27]],
      rows: [['공고 확인', '매일 사람이 검색'], ['문서 작성', '서식에 직접 입력'], ['갱신 안내', '기억과 달력에 의존']]
    },
    after: {
      rate: '40%대',
      stages: [['문의', 100], ['상담', 74], ['제안', 52], ['계약', 40]],
      rows: [['공고 확인', 'AI가 아침 8시에 알림'], ['문서 작성', '서식에 맞춰 자동 생성'], ['갱신 안내', '60·30·7일 전에 자동']]
    }
  };

  function paintResult(which) {
    var d = RESULT[which];
    var rate = $('[data-result="rate"]');
    if (rate) rate.textContent = d.rate;

    var funnel = $('[data-result="funnel"]');
    if (funnel) {
      funnel.textContent = '';
      d.stages.forEach(function (s) {
        var row = node('div', 'funnel-row');
        row.appendChild(node('span', 'funnel-k', s[0]));
        var track = node('span', 'funnel-bar');
        var fill = node('i');
        fill.style.width = s[1] + '%';
        track.appendChild(fill);
        row.appendChild(track);
        row.appendChild(node('b', 'funnel-v', String(s[1])));
        funnel.appendChild(row);
      });
    }

    var rows = $('[data-result="rows"]');
    if (rows) {
      rows.textContent = '';
      d.rows.forEach(function (r) {
        var li = node('li');
        li.appendChild(node('span', null, r[0]));
        li.appendChild(node('b', null, r[1]));
        rows.appendChild(li);
      });
    }
  }

  if ($('[data-seg]')) {
    paintResult('before');
    $$('[data-seg]').forEach(function (b) {
      b.addEventListener('click', function () {
        var which = b.getAttribute('data-seg');
        $$('[data-seg]').forEach(function (o) {
          var on = o === b;
          o.classList.toggle('is-on', on);
          o.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        paintResult(which);
      });
    });
  }
})();
