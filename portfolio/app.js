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

  /* ── 데모 ① B2B 세일즈 파이프라인·리드 분류 (가명) ── */
  // 2023년 거래 500여 건의 실패 사유를 나눠 만든 다섯 갈래. 회사 이름과 내용은 모두 예시다.
  var LEADS = [
    {
      key: 'lab', name: '한빛융합연구원', kind: '연구기관',
      size: '연구원 40여 명', next: '관리지침 대조표 회신',
      points: [
        '기관 연구노트 관리지침을 먼저 읽고 조항별로 답을 준비',
        '연구책임자와 전산 담당을 따로 만나 요구가 다른 지점을 정리',
        '도입 뒤 점검 절차를 문서로 남겨 담당자 교체에도 남게'
      ],
      todo: ['관리지침 대조표 만들기', '전산 담당 보안 질의 회신', '기관 예산 주기 확인'],
      draft: '한빛융합연구원 담당자님, 보내주신 연구노트 관리지침과 저희 도입 안내서를 조항별로 대조한 표를 정리했습니다. 보존 기간과 점검 절차는 저희 쪽 설정으로 맞출 수 있습니다. 다음 주 화요일 오전에 전산 담당자분과 30분만 이야기할 수 있을까요?'
    },
    {
      key: 'univ', name: '서해대학교 산학협력단', kind: '대학',
      size: '연구실 12곳', next: '견적서와 규정 답변 발송',
      points: [
        '구매 규정과 예산 집행 시기를 먼저 확인해 일정을 역산',
        '학과별로 쓰는 방식이 달라 공통으로 맞출 항목을 따로 정리',
        '시범 사용 뒤 정식 계약으로 넘어가는 순서를 제안'
      ],
      todo: ['예산 집행 시기 확인', '규정 검토 답변 정리', '학과 공통 항목표 작성'],
      draft: '서해대학교 산학협력단 담당자님, 문의하신 구매 규정 관련해 답변과 견적서를 함께 보내드립니다. 예산 집행 시기가 2월이라고 하셔서, 그 전에 시범 사용으로 검토를 마칠 수 있게 일정을 잡아 두었습니다. 검토에 필요한 서류가 더 있으면 말씀해 주세요.'
    },
    {
      key: 'startup', name: '노바랩스', kind: '스타트업',
      size: '구성원 30여 명', next: '시범 계정 열어 주기',
      points: [
        '팀 단위로 먼저 써 보고 정하겠다는 요구가 많아 시범 계정부터',
        '사용 인원과 권한 설정이 남아 있어 세팅을 먼저 끝내기',
        '도입 사례 한 장으로 대표 결재를 가볍게'
      ],
      todo: ['사용 인원 확정', '권한 설정', '도입 사례 한 장 준비'],
      draft: '노바랩스 담당자님, 말씀하신 사용 인원 기준으로 시범 계정을 열어 두었습니다. 권한 설정에서 막히는 곳이 있으면 알려 주세요. 함께 보낸 도입 사례는 같은 규모 회사 기준이라 대표님께 보고하실 때 쓰기 편하실 겁니다.'
    },
    {
      key: 'voucher', name: '대성정밀', kind: '바우처',
      size: '연구소 8명', next: '공고 일정과 증빙 안내',
      points: [
        '올해 공고 일정과 지원 한도를 먼저 확인해 신청 시기를 맞춤',
        '결제 뒤 이용 실적과 증빙이 남아야 하니 그 절차를 미리 안내',
        '3주가 지나도 쓰지 않으면 따로 연락하는 순서를 붙임'
      ],
      todo: ['공고 일정 확인', '증빙 서류 목록 발송', '이용 실적 점검일 등록'],
      draft: '대성정밀 담당자님, 올해 바우처 공고 일정과 필요 서류를 정리해 보내드립니다. 결제 뒤 1주 안에 계정을 열어 드리고, 이용 실적은 제가 주기적으로 확인해 챙기겠습니다. 신청 마감이 다가오면 따로 연락드리겠습니다.'
    },
    {
      key: 'agency', name: '케이비즈파트너스', kind: '대행사',
      size: '영업 인력 25명', next: '중복 검수 결과 공유',
      points: [
        '파트너가 이미 접촉한 기업과 겹치지 않게 중복을 먼저 검수',
        '수수료와 정산 조건을 문서로 남겨 서로 해석이 갈리지 않게',
        '파트너가 바로 쓸 수 있는 소개 자료와 교육을 함께'
      ],
      todo: ['접촉 이력 대조', '정산 조건서 발송', '파트너 교육 일정 잡기'],
      draft: '케이비즈파트너스 담당자님, 보내주신 접촉 기업 목록을 저희 거래 기록과 대조했습니다. 겹치는 곳은 세 곳이라 그 건은 제가 맡고, 나머지는 파트너 쪽에서 진행하시면 됩니다. 정산 조건서와 소개 자료도 함께 보내드리니 확인 부탁드립니다.'
    }
  ];
  var picked = LEADS[0];

  function setPipe(field, value) {
    var n = $('[data-pipe="' + field + '"]');
    if (n) n.textContent = value;
  }

  function paintProgress() {
    var boxes = $$('[data-pipe="todo"] input');
    var on = boxes.filter(function (b) { return b.checked; }).length;
    setPipe('progress', on + ' / ' + boxes.length + ' 확인');
  }

  function paintLead() {
    setPipe('name', picked.name);
    setPipe('kind', picked.kind);
    setPipe('size', picked.size);
    setPipe('next', picked.next);

    var points = $('[data-pipe="points"]');
    if (points) {
      points.textContent = '';
      picked.points.forEach(function (p) { points.appendChild(node('li', null, p)); });
    }

    var todo = $('[data-pipe="todo"]');
    if (todo) {
      todo.textContent = '';
      picked.todo.forEach(function (item, i) {
        var id = 'pipe-' + picked.key + '-' + i;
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

  if ($('[data-pipe="list"]')) {
    var list = $('[data-pipe="list"]');
    LEADS.forEach(function (c, i) {
      var li = node('li');
      var b = node('button', 'lead');
      b.type = 'button';
      b.setAttribute('data-lead', c.key);
      b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
      b.appendChild(node('span', 'lead-name', c.name));
      b.appendChild(node('span', 'lead-kind', c.kind));
      b.addEventListener('click', function () {
        picked = c;
        $$('[data-lead]').forEach(function (o) {
          o.setAttribute('aria-pressed', o.getAttribute('data-lead') === c.key ? 'true' : 'false');
        });
        paintLead();
      });
      li.appendChild(b);
      list.appendChild(li);
    });
    paintLead();

    var draftBtn = $('[data-pipe-act="draft"]');
    if (draftBtn) {
      draftBtn.addEventListener('click', function () {
        var draft = $('[data-pipe="draft"]');
        setPipe('draftBody', picked.draft);
        if (draft) draft.hidden = false;
      });
    }
  }

  /* ── 데모 ② 세일즈 자동화 7종 작동 흐름 ── */
  // 한 번의 사건이 일곱 도구를 차례로 지나간다. 문구는 구조를 보여 주기 위한 예시다.
  var FLOWS = {
    lead: {
      name: '신규 리드 유입',
      steps: [
        ['리드·콜드메일', '신규 리드 1건을 담당과 유입 경로까지 파이프드라이브에 적었습니다.'],
        ['신규 유입 DB 분석', '기존 고객과 대행사 접촉 이력과 대조했습니다. 겹치는 곳 0건.'],
        ['바우처 공고 수집', '기업마당 공고 중 이 기업 조건에 맞는 2건을 붙여 노션에 정리했습니다.'],
        ['문서 자동화', '도입 안내서와 견적서 초안을 서식으로 만들었습니다.'],
        ['영업 메일', '첫 메일 초안을 만들고 3일 뒤 회신 재촉을 예약했습니다.'],
        ['갱신 안내', '만료일을 계산해 12개월 뒤 갱신 안내 대상으로 등록했습니다.'],
        ['영업 대시보드', '신규 1건, 진행 중 14건으로 현황판을 고치고 슬랙으로 알렸습니다.']
      ],
      draft: '안녕하세요, 레드윗 김성래입니다. 보내주신 도입 검토 건으로 안내서와 견적서를 정리해 보냈습니다. 지금 쓰시는 연구노트 관리 방식과 비교해 어디가 달라지는지 한 장으로 만들어 두었습니다. 다음 주에 15분만 시간을 낼 수 있을까요?'
    },
    renew: {
      name: '갱신 60일 전 알림',
      steps: [
        ['갱신 안내', '만료 60일 전에 들어온 대상 6곳을 추렸습니다.'],
        ['영업 대시보드', '갱신 예정 6건과 예상 금액을 현황판에 올렸습니다.'],
        ['신규 유입 DB 분석', '지난 1년 사용 기록에서 이용 인원 확대 후보 2곳을 찾았습니다.'],
        ['문서 자동화', '갱신 견적서와 조건 비교표를 서식으로 만들었습니다.'],
        ['영업 메일', '담당자별 갱신 안내 메일 초안을 만들었습니다.'],
        ['바우처 공고 수집', '바우처로 결제했던 2곳에는 올해 공고 일정을 함께 붙였습니다.'],
        ['리드·콜드메일', '확대 후보 2곳에 첫 접촉 메일 초안을 준비하고 슬랙으로 알렸습니다.']
      ],
      draft: '한빛융합연구원 담당자님, 이용 기간 만료가 두 달 남아 미리 안내드립니다. 올해 사용 기록을 보니 연구실 두 곳에서 더 쓰실 수 있는 자리가 있었습니다. 갱신 조건과 함께 정리해 보내드리니, 편하실 때 회신 주세요.'
    }
  };
  var runId = 0;
  var flowRunning = false;
  var flowKey = null;
  var flowDone = 0;
  var flowAlert = 0;
  var steps = [];

  function setFlow(field, value) {
    var n = $('[data-flow="' + field + '"]');
    if (n) n.textContent = value;
  }

  function paintSteps() {
    var board = $('[data-flow="steps"]');
    if (!board) return;
    board.textContent = '';
    steps.forEach(function (s, i) {
      var li = node('li', 'step');
      li.appendChild(node('span', 'step-n', String(i + 1)));
      var body = node('span', 'step-body');
      body.appendChild(node('b', null, s.tool));
      body.appendChild(node('span', 'step-t', s.text));
      li.appendChild(body);
      li.appendChild(node('span', 'step-state is-' + (s.state === '진행' ? 'doing' : s.state === '완료' ? 'done' : 'wait'), s.state));
      board.appendChild(li);
    });
    setFlow('done', flowDone + ' / ' + (steps.length || 7));
  }

  function log(text) {
    var board = $('[data-flow="log"]');
    if (!board) return;
    var li = node('li', 'log-line', text);
    board.insertBefore(li, board.firstChild);
    while (board.children.length > 5) board.removeChild(board.lastChild);
  }

  function lockFlow(lock) {
    flowRunning = lock;
    $$('[data-flow-act]').forEach(function (b) {
      if (b.getAttribute('data-flow-act') === 'reset') return;
      b.disabled = lock;
    });
    var panel = $('#panel-flow');
    if (panel) panel.setAttribute('aria-busy', lock ? 'true' : 'false');
  }

  function draftBox(text) {
    var box = $('[data-flow="draftBox"]');
    if (!box) return;
    if (!text) { box.hidden = true; setFlow('draftBody', ''); return; }
    setFlow('draftBody', text);
    box.hidden = false;
  }

  function emptySteps() {
    steps = Array.prototype.map.call(['영업 대시보드', '문서 자동화', '리드·콜드메일', '바우처 공고 수집', '영업 메일', '갱신 안내', '신규 유입 DB 분석'], function (t) {
      return { tool: t, text: '차례를 기다립니다', state: '대기' };
    });
  }

  function startFlow(kind) {
    if (flowRunning) return;
    var flow = FLOWS[kind];
    if (!flow) return;
    flowKey = kind;
    flowDone = 0;
    flowAlert = 0;
    steps = flow.steps.map(function (s) {
      return { tool: s[0], text: s[1], state: '대기' };
    });
    setFlow('run', flow.name);
    setFlow('alert', '0');
    draftBox('');
    var board = $('[data-flow="log"]');
    if (board) board.textContent = '';
    log(flow.name + ' — 큐에 한 건이 들어왔습니다');
    paintSteps();

    var token = ++runId;
    lockFlow(true);
    var i = 0;
    (function step() {
      if (token !== runId) return;
      if (i >= steps.length) {
        setFlow('run', flow.name + ' · 끝');
        draftBox(flow.draft);
        log('후속 메일 초안을 만들었습니다 · 사람이 확인한 뒤 발송');
        lockFlow(false);
        return;
      }
      var idx = i++;
      window.setTimeout(function () {
        if (token !== runId) return;
        steps[idx].state = '진행';
        paintSteps();
        window.setTimeout(function () {
          if (token !== runId) return;
          steps[idx].state = '완료';
          flowDone += 1;
          if (steps[idx].text.indexOf('슬랙') >= 0) flowAlert += 1;
          log(steps[idx].tool + ' — 끝');
          setFlow('alert', String(flowAlert));
          paintSteps();
          step();
        }, pause(520));
      }, pause(idx === 0 ? 120 : 240));
    })();
  }

  function resetFlow() {
    runId += 1;
    lockFlow(false);
    flowKey = null;
    flowDone = 0;
    flowAlert = 0;
    emptySteps();
    setFlow('run', '대기');
    setFlow('alert', '0');
    var board = $('[data-flow="log"]');
    if (board) board.textContent = '';
    log('처음 상태입니다 — 아래 버튼으로 리드 유입이나 갱신 알림을 눌러 보세요');
    draftBox('');
    paintSteps();
  }

  if ($('[data-flow="steps"]')) {
    emptySteps();
    paintSteps();
    log('처음 상태입니다 — 아래 버튼으로 리드 유입이나 갱신 알림을 눌러 보세요');
    $$('[data-flow-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-flow-act');
        if (act === 'reset') resetFlow();
        else startFlow(act);
      });
    });
  }

  /* ── 데모 ③ 영업 성과 비교 ── */
  var RESULT = {
    before: {
      rate: '27%대',
      stages: [['문의', 100], ['상담', 62], ['제안', 34], ['계약', 27]],
      rows: [['공고 확인', '매일 사람이 검색'], ['문서 작성', '서식에 직접 입력'], ['갱신 안내', '기억과 달력에 의존'], ['리드 분류', '담당자마다 다른 기준']]
    },
    after: {
      rate: '40%대',
      stages: [['문의', 100], ['상담', 74], ['제안', 52], ['계약', 40]],
      rows: [['공고 확인', 'AI가 아침 8시에 알림'], ['문서 작성', '서식에 맞춰 자동 생성'], ['갱신 안내', '60·30·7일 전에 자동'], ['리드 분류', '5종 기준으로 자동 분류']]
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
