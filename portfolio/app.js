/* 김성래 포트폴리오 — 테마·읽는 자리 표시와, 프로젝트 절의 예시 데모 세 가지.
   데모에 쓰는 회사 이름·수치·상태는 모두 예시 데이터다. 실제 고객 정보나 실측값은 넣지 않는다. */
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
  function pause(ms) { return calm ? Math.min(ms, 150) : ms; }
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
    showTab('pipeline', false);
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

  /* ── ① 영업 대시보드 · 리드 DB ──────────────────────────────────────── */
  // 2023년 거래 500여 건의 실패 사유를 나눠 만든 다섯 갈래. 기관 이름과 연락 내용은 모두 예시다.
  var LEADS = [
    {
      key: 'lab', name: '한빛융합연구원', group: 'research', kind: '연구기관',
      size: '연구원 40여 명', amount: '2,400만 원', stage: '규정 검토', tone: 'blue',
      next: '관리지침 대조표 회신', date: '12/18', last: '12/16 관리지침 조항별 대조표 발송',
      week: true, renew: false,
      points: [
        '기관 연구노트 관리지침을 먼저 읽고 조항별로 답을 준비',
        '연구책임자와 전산 담당을 따로 만나 요구가 다른 지점을 정리',
        '도입 뒤 점검 절차를 문서로 남겨 담당자가 바뀌어도 남게'
      ],
      todo: ['관리지침 대조표 만들기', '전산 담당 보안 질의 회신', '기관 예산 주기 확인'],
      to: '한빛융합연구원 담당자님',
      subject: '연구노트 관리지침 대조표와 도입 안내',
      draft: '보내주신 연구노트 관리지침과 저희 도입 안내서를 조항별로 대조한 표를 정리했습니다. 보존 기간과 점검 절차는 저희 쪽 설정으로 맞출 수 있습니다. 다음 주 화요일 오전에 전산 담당자분과 30분만 이야기할 수 있을까요?'
    },
    {
      key: 'univ', name: '서해대학교 산학협력단', group: 'univ', kind: '대학',
      size: '연구실 12곳', amount: '3,600만 원', stage: '견적 발송', tone: 'amber',
      next: '규정 검토 답변 발송', date: '12/19', last: '12/15 견적서와 규정 답변 초안 작성',
      week: true, renew: false,
      points: [
        '구매 규정과 예산 집행 시기를 먼저 확인해 일정을 역산',
        '학과별로 쓰는 방식이 달라 공통으로 맞출 항목을 따로 정리',
        '시범 사용 뒤 정식 계약으로 넘어가는 순서를 제안'
      ],
      todo: ['예산 집행 시기 확인', '규정 검토 답변 정리', '학과 공통 항목표 작성'],
      to: '서해대학교 산학협력단 담당자님',
      subject: '구매 규정 답변과 견적서',
      draft: '문의하신 구매 규정 관련해 답변과 견적서를 함께 보내드립니다. 예산 집행 시기가 2월이라고 하셔서, 그 전에 시범 사용으로 검토를 마칠 수 있게 일정을 잡아 두었습니다. 검토에 필요한 서류가 더 있으면 말씀해 주세요.'
    },
    {
      key: 'startup', name: '노바랩스', group: 'startup', kind: '스타트업',
      size: '구성원 30여 명', amount: '900만 원', stage: '시범 사용', tone: 'green',
      next: '시범 계정 권한 설정', date: '12/16', last: '12/16 시범 계정 열어 줌',
      week: true, renew: false,
      points: [
        '팀 단위로 먼저 써 보고 정하겠다는 요구가 많아 시범 계정부터',
        '사용 인원과 권한 설정이 남아 있어 세팅을 먼저 끝내기',
        '도입 사례 한 장으로 대표 결재를 가볍게'
      ],
      todo: ['사용 인원 확정', '권한 설정', '도입 사례 한 장 준비'],
      to: '노바랩스 담당자님',
      subject: '구노 시범 사용 안내와 견적',
      draft: '말씀하신 사용 인원 기준으로 시범 계정을 열어 두었습니다. 권한 설정에서 막히는 곳이 있으면 알려 주세요. 함께 보낸 도입 사례는 같은 규모 회사 기준이라 대표님께 보고하실 때 쓰기 편하실 겁니다.'
    },
    {
      key: 'voucher', name: '대성정밀', group: 'voucher', kind: '바우처',
      size: '연구소 8명', amount: '1,100만 원', stage: '공고 신청', tone: 'violet',
      next: '증빙 서류 목록 발송', date: '12/26', last: '12/11 공고 일정과 서류 안내',
      week: false, renew: true,
      points: [
        '올해 공고 일정과 지원 한도를 먼저 확인해 신청 시기를 맞춤',
        '결제 뒤 이용 실적과 증빙이 남아야 하니 그 절차를 미리 안내',
        '3주가 지나도 쓰지 않으면 따로 연락하는 순서를 붙임'
      ],
      todo: ['공고 일정 확인', '증빙 서류 목록 발송', '이용 실적 점검일 등록'],
      to: '대성정밀 담당자님',
      subject: '바우처 공고 일정과 준비 서류 안내',
      draft: '올해 바우처 공고 일정과 필요 서류를 정리해 보내드립니다. 결제 뒤 1주 안에 계정을 열어 드리고, 이용 실적은 제가 주기적으로 확인해 챙기겠습니다. 신청 마감이 다가오면 따로 연락드리겠습니다.'
    },
    {
      key: 'agency', name: '케이비즈파트너스', group: 'agency', kind: '대행사',
      size: '영업 인력 25명', amount: '2,000만 원', stage: '제휴 협의', tone: 'slate',
      next: '중복 검수 결과 공유', date: '12/22', last: '12/12 접촉 기업 목록 받음',
      week: false, renew: true,
      points: [
        '파트너가 이미 접촉한 기업과 겹치지 않게 중복을 먼저 검수',
        '수수료와 정산 조건을 문서로 남겨 서로 해석이 갈리지 않게',
        '파트너가 바로 쓸 수 있는 소개 자료와 교육을 함께'
      ],
      todo: ['접촉 이력 대조', '정산 조건서 발송', '파트너 교육 일정 잡기'],
      to: '케이비즈파트너스 담당자님',
      subject: '접촉 기업 중복 검수 결과와 정산 조건서',
      draft: '보내주신 접촉 기업 목록을 저희 거래 기록과 대조했습니다. 겹치는 곳은 세 곳이라 그 건은 제가 맡고, 나머지는 파트너 쪽에서 진행하시면 됩니다. 정산 조건서와 소개 자료도 함께 보내드리니 확인 부탁드립니다.'
    }
  ];

  var byKey = {};
  LEADS.forEach(function (l) { byKey[l.key] = l; });

  var filter = 'all';
  var query = '';
  var picked = LEADS[0];

  function setPipe(field, value) {
    var n = $('[data-pipe="' + field + '"]');
    if (n) n.textContent = value;
  }

  function paintRow(btn) {
    var l = byKey[btn.getAttribute('data-lead')];
    if (!l) return;
    var cell = function (name) { return $('[data-cell="' + name + '"]', btn); };
    var name = cell('name'), sub = cell('sub'), kind = cell('kind'), amount = cell('amount'), stage = cell('stage');
    if (name) name.textContent = l.name;
    if (sub) sub.textContent = l.next + ' · ' + l.date;
    if (kind) kind.textContent = l.kind;
    if (amount) amount.textContent = l.amount;
    if (stage) { stage.textContent = l.stage; stage.className = 'badge tone-' + l.tone; }
  }

  function matches(l) {
    if (filter === 'week' && !l.week) return false;
    if (filter === 'renew' && !l.renew) return false;
    if (filter !== 'all' && filter !== 'week' && filter !== 'renew' && l.group !== filter) return false;
    if (query && l.name.indexOf(query) < 0) return false;
    return true;
  }

  function paintProgress() {
    var boxes = $$('[data-pipe="todo"] input');
    var on = boxes.filter(function (b) { return b.checked; }).length;
    setPipe('progress', on + ' / ' + boxes.length + ' 확인');
  }

  function paintDetail() {
    var l = picked;
    setPipe('name', l.name);
    setPipe('kind', l.kind);
    setPipe('size', l.size);
    setPipe('amount', l.amount);
    setPipe('date', l.date);
    setPipe('next', l.next);
    setPipe('last', l.last);
    setPipe('to', l.to);
    setPipe('subject', l.subject);
    var badge = $('[data-pipe="stage"]');
    if (badge) { badge.textContent = l.stage; badge.className = 'badge tone-' + l.tone; }

    var points = $('[data-pipe="points"]');
    if (points) {
      points.textContent = '';
      l.points.forEach(function (p) { points.appendChild(node('li', null, p)); });
    }

    var todo = $('[data-pipe="todo"]');
    if (todo) {
      todo.textContent = '';
      l.todo.forEach(function (item, i) {
        var id = 'todo-' + l.key + '-' + i;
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
        todo.appendChild(li);
      });
    }

    var draft = $('[data-pipe="draft"]');
    if (draft) draft.hidden = true;
    setPipe('draftBody', '');
    paintProgress();
  }

  function paintList() {
    var shown = [];
    $$('[data-lead]').forEach(function (btn) {
      var l = byKey[btn.getAttribute('data-lead')];
      if (!l) return;
      var on = matches(l);
      var li = btn.parentNode;
      if (li) li.hidden = !on;
      if (on) shown.push(l);
      btn.setAttribute('aria-pressed', l === picked ? 'true' : 'false');
    });
    setPipe('count', shown.length + '건 표시');
    var empty = $('[data-pipe="empty"]');
    if (empty) empty.hidden = shown.length > 0;
    if (shown.length && shown.indexOf(picked) < 0) {
      picked = shown[0];
      paintDetail();
    }
  }

  if ($('[data-lead]')) {
    $$('[data-lead]').forEach(function (btn) {
      paintRow(btn);
      btn.addEventListener('click', function () {
        var l = byKey[btn.getAttribute('data-lead')];
        if (!l) return;
        picked = l;
        $$('[data-lead]').forEach(function (o) {
          o.setAttribute('aria-pressed', o === btn ? 'true' : 'false');
        });
        paintDetail();
      });
    });
    paintDetail();

    var sideBtns = $$('[data-filter]');
    sideBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        filter = b.getAttribute('data-filter');
        sideBtns.forEach(function (o) {
          var on = o === b;
          o.classList.toggle('is-on', on);
          o.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        paintList();
      });
    });

    var search = $('[data-pipe="search"]');
    if (search) {
      search.addEventListener('input', function () {
        query = search.value.trim();
        paintList();
      });
    }

    var draftBtn = $('[data-pipe-act="draft"]');
    if (draftBtn) {
      draftBtn.addEventListener('click', function () {
        var draft = $('[data-pipe="draft"]');
        setPipe('draftBody', picked.draft);
        if (draft) {
          draft.hidden = false;
          draft.focus();
        }
      });
    }
  }

  /* ── ② 자동화 7종 실행 ──────────────────────────────────────────────── */
  // 한 번의 사건이 일곱 도구를 자기 순서대로 지나간다. 문구는 구조를 보여 주기 위한 예시다.
  var RUNS = {
    lead: {
      name: '신규 리드 유입',
      steps: [
        { idx: 2, tool: '리드·콜드메일', text: '신규 리드 1건을 담당과 유입 경로까지 파이프드라이브에 적었습니다.', node: 0, msg: 'l1' },
        { idx: 6, tool: '신규 유입 DB 분석', text: '기존 고객과 대행사 접촉 이력과 대조했습니다. 겹치는 곳 0건.', node: 2 },
        { idx: 3, tool: '바우처 공고 수집', text: '기업마당 공고 가운데 조건에 맞는 2건을 골라 노션에 붙였습니다.', node: 1, msg: 'l2' },
        { idx: 1, tool: '문서 자동화', text: '도입 안내서와 견적서 초안을 서식에 맞춰 만들었습니다.', node: 1, msg: 'l3', doc: true },
        { idx: 4, tool: '영업 메일', text: '첫 메일 초안을 만들고 3일 뒤 회신 재촉을 예약했습니다.', node: 3, msg: 'l4' },
        { idx: 5, tool: '갱신 안내', text: '만료일을 계산해 12개월 뒤 갱신 안내 대상으로 등록했습니다.', node: 2 },
        { idx: 0, tool: '영업 대시보드', text: '현황판 금액을 고치고 이번 주 후속을 4건으로 맞췄습니다.', node: 3 }
      ],
      doc: {
        kicker: '견적서', title: '견적서 — 노바랩스', name: '구노 도입 견적서',
        to: '노바랩스 · 스타트업 · 구성원 30여 명',
        items: [['라이선스 30명 · 12개월', '900만 원'], ['도입 교육 1회', '포함'], ['부가세', '별도']],
        total: '900만 원'
      }
    },
    renew: {
      name: '갱신 60일 전 배치',
      steps: [
        { idx: 5, tool: '갱신 안내', text: '만료 60일 전에 들어온 갱신 대상 2곳을 추렸습니다.', node: 0, msg: 'r1' },
        { idx: 0, tool: '영업 대시보드', text: '갱신 예정 2건과 예상 금액을 현황판에 올렸습니다.', node: 2 },
        { idx: 6, tool: '신규 유입 DB 분석', text: '지난 1년 사용 기록에서 인원을 늘릴 만한 곳 2곳을 찾았습니다.', node: 1, msg: 'r2' },
        { idx: 1, tool: '문서 자동화', text: '갱신 견적서와 조건 비교표를 서식에 맞춰 만들었습니다.', node: 1, msg: 'r3', doc: true },
        { idx: 4, tool: '영업 메일', text: '담당자별 갱신 안내 메일 초안을 만들었습니다.', node: 3, msg: 'r4' },
        { idx: 3, tool: '바우처 공고 수집', text: '바우처로 결제했던 곳에는 올해 공고 일정을 함께 붙였습니다.', node: 2 },
        { idx: 2, tool: '리드·콜드메일', text: '인원 확대 후보 2곳에 첫 접촉 메일 초안을 준비했습니다.', node: 3 }
      ],
      doc: {
        kicker: '갱신 견적서', title: '갱신 조건 비교표', name: '갱신 조건 비교표',
        to: '대성정밀 · 케이비즈파트너스',
        items: [['대성정밀 · 12개월', '1,100만 원'], ['케이비즈파트너스 · 12개월', '2,000만 원'], ['인원 확대분', '별도 견적']],
        total: '3,100만 원'
      }
    }
  };

  var runId = 0;
  var running = false;
  var alerts = 0;

  function setFlow(field, value) {
    var n = $('[data-flow="' + field + '"]');
    if (n) n.textContent = value;
  }

  function chipAt(i) { return $('[data-step="' + i + '"]'); }

  function chipState(i, state, label) {
    var c = chipAt(i);
    if (!c) return;
    c.classList.remove('is-doing', 'is-done');
    if (state === 'doing') c.classList.add('is-doing');
    if (state === 'done') c.classList.add('is-done');
    var s = $('.chip7-s', c);
    if (s) s.textContent = label;
  }

  function resetChips() {
    $$('[data-step]').forEach(function (c, i) { chipState(i, 'wait', '대기'); });
  }

  function lightNode(i) {
    $$('[data-node]').forEach(function (n) {
      n.classList.toggle('is-run', Number(n.getAttribute('data-node')) === i);
    });
  }

  function hideMsgs() {
    $$('[data-msg]').forEach(function (m) { m.hidden = true; });
  }

  function showMsg(key) {
    var m = $('[data-msg="' + key + '"]');
    if (!m || !m.hidden) return;
    m.hidden = false;
    alerts += 1;
    setFlow('alert', String(alerts));
    var box = $('[data-flow="msgs"]');
    if (box) box.scrollTop = box.scrollHeight;
  }

  function paintDoc(doc) {
    setFlow('docKicker', doc.kicker);
    setFlow('docTitle', doc.title);
    setFlow('docName', doc.name);
    setFlow('docTo', doc.to);
    setFlow('docTotal', doc.total);
    var list = $('[data-flow="docItems"]');
    if (list) {
      list.textContent = '';
      doc.items.forEach(function (it) {
        var li = node('li');
        li.appendChild(node('span', null, it[0]));
        li.appendChild(node('span', null, it[1]));
        list.appendChild(li);
      });
    }
    var win = $('.win.doc');
    if (win) {
      win.classList.remove('is-fresh');
      window.requestAnimationFrame(function () { win.classList.add('is-fresh'); });
    }
  }

  function resetDoc() {
    setFlow('docKicker', '문서');
    setFlow('docTitle', '문서 초안');
    setFlow('docName', '—');
    setFlow('docTo', '버튼을 누르면 서식에 맞춰 초안을 만듭니다.');
    setFlow('docTotal', '—');
    setFlow('docState', '대기');
    var list = $('[data-flow="docItems"]');
    if (list) list.textContent = '';
    var win = $('.win.doc');
    if (win) win.classList.remove('is-fresh');
  }

  function lockFlow(lock) {
    running = lock;
    $$('[data-flow-act]').forEach(function (b) {
      if (b.getAttribute('data-flow-act') === 'reset') return;
      b.disabled = lock;
    });
    var panel = $('#panel-flow');
    if (panel) panel.setAttribute('aria-busy', lock ? 'true' : 'false');
  }

  function startFlow(kind) {
    if (running) return;
    var run = RUNS[kind];
    if (!run) return;
    var token = ++runId;
    alerts = 0;
    var done = 0;
    setFlow('run', run.name);
    setFlow('alert', '0');
    setFlow('done', '0 / 7');
    setFlow('line', '트리거에서 건을 잡았습니다. 일곱 가지가 차례로 돕니다.');
    resetChips();
    hideMsgs();
    resetDoc();
    var empty = $('[data-flow="empty"]');
    if (empty) empty.hidden = true;
    lightNode(-1);
    lockFlow(true);

    var i = 0;
    (function step() {
      if (token !== runId) return;
      if (i >= run.steps.length) {
        setFlow('run', run.name + ' · 끝');
        setFlow('docState', '초안 완성');
        setFlow('line', '끝났습니다. 초안과 알림은 사람이 읽고 고친 뒤에 나갑니다.');
        lightNode(-1);
        lockFlow(false);
        return;
      }
      var s = run.steps[i];
      i += 1;
      chipState(s.idx, 'doing', '진행');
      lightNode(s.node);
      setFlow('line', i + ' / 7 · ' + s.tool + ' — ' + s.text);
      window.setTimeout(function () {
        if (token !== runId) return;
        chipState(s.idx, 'done', '완료');
        done += 1;
        setFlow('done', done + ' / 7');
        if (s.msg) showMsg(s.msg);
        if (s.doc) {
          setFlow('docState', '생성 중');
          paintDoc(run.doc);
          setFlow('docState', '초안 완성');
        }
        step();
      }, pause(430));
    })();
  }

  function resetFlow() {
    runId += 1;
    lockFlow(false);
    alerts = 0;
    resetChips();
    hideMsgs();
    resetDoc();
    lightNode(-1);
    setFlow('run', '대기');
    setFlow('alert', '0');
    setFlow('done', '0 / 7');
    setFlow('line', '버튼을 누르면 트리거에서 알림과 문서 초안까지 한 번에 흐릅니다.');
    var empty = $('[data-flow="empty"]');
    if (empty) empty.hidden = false;
  }

  if ($('[data-flow="msgs"]')) {
    resetFlow();
    $$('[data-flow-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-flow-act');
        if (act === 'reset') resetFlow();
        else startFlow(act);
      });
    });
  }
})();
