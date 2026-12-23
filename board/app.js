/* 📡 현황판 (2026-12-15) — AI 한도 · 플래너북 · 노트북을 한 화면에.
   · 값은 전부 서버(board_get)에서 온다. 서버는 관리자에게만 준다.
   · 모르는 값은 '확인 안 됨', 오래된 값은 흐리게, 초기화가 지난 한도는 옛 숫자를 보여 주지 않는다.
   · 밖에서 온 글은 전부 esc() 를 거친다. */
(function (root) {
  'use strict';
  var WATCH_RUNNERS = ['plannerbook-3', 'plannerbook-light'];   // 꺼지면 알릴 러너(office 는 평소에 꺼 둔다)
  var MIN = 60000;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ms(v) { var t = Date.parse(String(v || '')); return isFinite(t) ? t : null; }
  function ago(v, now) {
    var t = ms(v); if (t === null) return '시각 모름';
    var m = Math.max(0, Math.round((now - t) / MIN));
    if (m < 1) return '방금';
    if (m < 60) return m + '분 전';
    if (m < 48 * 60) return Math.round(m / 60) + '시간 전';
    return Math.round(m / 1440) + '일 전';
  }
  /** 초기화 시각 — 한국 시간으로. 오늘이면 시각만. */
  function when(v, now) {
    var t = ms(v); if (t === null) return '';
    var k = new Date(t + 9 * 3600e3), n = new Date(now + 9 * 3600e3);
    var hm = ('0' + k.getUTCHours()).slice(-2) + ':' + ('0' + k.getUTCMinutes()).slice(-2);
    if (k.toISOString().slice(0, 10) === n.toISOString().slice(0, 10)) return '오늘 ' + hm;
    return (k.getUTCMonth() + 1) + '/' + k.getUTCDate() + '(' + '일월화수목금토'.charAt(k.getUTCDay()) + ') ' + hm;
  }
  function clockKst(v) {
    var t = ms(v); if (t === null) return '';
    var k = new Date(t + 9 * 3600e3);
    return ('0' + k.getUTCHours()).slice(-2) + ':' + ('0' + k.getUTCMinutes()).slice(-2);
  }
  function num(n) { return n === null || n === undefined ? '확인 안 됨' : Number(n).toLocaleString('ko-KR'); }
  function tone(used) { return used >= 95 ? 'bad' : used >= 80 ? 'warn' : ''; }
  function isStale(b, now) { var t = ms(b && b.at); return t === null || now - t > Math.max(45, 3 * (b.every_min || 15)) * MIN; }
  function wasReset(w, now) { var t = ms(w.reset_at); return t !== null && t <= now; }

  function runState(r) {
    if (!r) return { cls: 't-na', text: '확인 안 됨' };
    if (r.status !== 'completed') return { cls: 't-warn', text: '진행 중' };
    if (r.conclusion === 'success') return { cls: 't-ok', text: '성공' };
    if (r.conclusion === 'cancelled') return { cls: 't-na', text: '취소됨' };
    if (r.conclusion === 'skipped') return { cls: 't-na', text: '건너뜀' };
    return { cls: 't-bad', text: '실패' };
  }
  /** 취소·건너뜀을 뺀 가장 최근 결과가 실패인가 */
  function lastFailed(list) {
    var r = (list || []).filter(function (x) { return x.status === 'completed' && x.conclusion !== 'cancelled' && x.conclusion !== 'skipped'; })[0];
    return !!r && r.conclusion !== 'success';
  }

  /** 챙길 것 — 근거가 있는 것만. 노트북 보고가 오래됐으면 그 사실만 말하고 옛 값으로 경고하지 않는다. */
  function todo(d, now) {
    var out = [], b = d.board;
    ((d.sites && d.sites.items) || []).forEach(function (s) {
      if (s.db === 'down') out.push(['bad', '플래너북 DB가 응답하지 않아요']);
      else if (!s.up) out.push(['bad', '플래너북 ' + s.name + '에 접속이 안 돼요' + (s.code ? ' (' + s.code + ')' : '')]);
    });
    if (!b) { out.push(['warn', '노트북 보고가 아직 없어요']); return out; }
    if (isStale(b, now)) { out.push(['bad', '노트북 보고가 ' + ago(b.at, now) + '에서 멈췄어요']); return out; }
    (b.ai || []).forEach(function (a) {
      (a.windows || []).forEach(function (w) {
        if (w.used >= 80 && !wasReset(w, now)) out.push([tone(w.used), a.name + ' ' + w.label + ' 한도 ' + w.used + '% 사용']);
      });
    });
    var p = b.planner || {};
    (p.runners || []).forEach(function (r) { if (!r.online && WATCH_RUNNERS.indexOf(r.name) >= 0) out.push(['bad', '러너 ' + r.name + '가 꺼져 있어요']); });
    if (lastFailed(p.deploys)) out.push(['bad', '플래너북 마지막 배포가 실패했어요']);
    if (lastFailed(p.ci)) out.push(['warn', '플래너북 마지막 코드 검사가 실패했어요']);
    var g = b.laptop && b.laptop.disk_free_gb;
    if (typeof g === 'number' && g < 10) out.push([g < 3 ? 'bad' : 'warn', '노트북 C드라이브가 ' + g + 'GB 남았어요']);
    return out;
  }

  function li(a, b, cls, small) {
    return '<li><span>' + a + (small ? '<small>' + small + '</small>' : '') + '</span><span class="' + (cls || '') + '">' + b + '</span></li>';
  }
  function na(x) { return '<p class="t-na">확인 안 됨' + (x && x.note ? ' — ' + esc(x.note) : '') + '</p>'; }

  function aiHtml(a, now) {
    var h = '<div><h3>' + esc(a.name) + '</h3>';
    if (a.state !== 'ok') return h + na(a) + '</div>';
    a.windows.forEach(function (w) {
      if (wasReset(w, now)) {
        h += '<div class="lim"><div class="lim-t"><span>' + esc(w.label) + '</span><b class="t-na">새 값 기다리는 중</b></div><p class="note">' + esc(when(w.reset_at, now)) + '에 초기화됨</p></div>';
        return;
      }
      var used = Math.max(0, Math.min(100, Number(w.used) || 0));
      var rem = Math.round(Math.max(0, 100 - used) * 10) / 10;
      h += '<div class="lim ' + tone(w.used) + '"><div class="lim-t"><span>' + esc(w.label) + '</span><b>' + esc(w.used) + '% 사용</b></div>' +
        '<div class="bar" aria-hidden="true"><i style="width:' + used + '%"></i></div>' +
        '<p class="note">남음 ' + esc(rem) + '%' +
        (w.reset_at ? ' · ' + esc(when(w.reset_at, now)) + ' 초기화' : w.used ? ' · 초기화 시각 확인 안 됨' : '') + '</p></div>';
    });
    return h + '</div>';
  }
  function runsHtml(list, now, kind) {
    if (!list) return na();
    if (!list.length) return '<p class="note">기록 없음</p>';
    return '<ul>' + list.slice(0, 3).map(function (r) {
      var s = runState(r), t = r.manual && kind === 'deploy' ? '직접 누른 배포' : r.title;
      var name = r.url ? '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(t) + '</a>' : esc(t);
      return li(name, s.text, s.cls, esc(ago(r.done_at || r.at, now)));
    }).join('') + '</ul>';
  }

  /** 사람이 고친 할 일이 있으면 그것, 없으면 노트북이 보낸 초안 */
  function noteOf(p, notes) {
    var n = notes && notes[p.id], d = p.draft || {};
    if (n) return { next: n.next || [], blocked: n.blocked || [], at: n.at || '', draft: false };
    return { next: (d.next || []).map(function (t) { return { t: t, done: false }; }), blocked: d.blocked || [], at: '', draft: true };
  }
  function link(url, text) { return url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(text) + '</a>' : esc(text); }
  function projectHtml(p, notes, now, editId) {
    var n = noteOf(p, notes), h = '<article class="pj" data-id="' + esc(p.id) + '"><div class="pj-h"><h3>' + esc(p.name) + '</h3>';
    if (editId === p.id) {
      var open = n.next.filter(function (x) { return !x.done; }).map(function (x) { return x.t; });
      return h + '</div><label>다음 할 일 (한 줄에 하나)<textarea data-f="next" rows="5">' + esc(open.join('\n')) + '</textarea></label>' +
        '<label>막힌 것 (한 줄에 하나)<textarea data-f="blocked" rows="3">' + esc(n.blocked.join('\n')) + '</textarea></label>' +
        '<p class="t-bad" data-f="msg" role="alert"></p><div class="acts"><button type="button" class="btn" data-act="save">저장</button><button type="button" class="lnk" data-act="cancel">취소</button></div></article>';
    }
    h += '<button type="button" class="lnk" data-act="edit" aria-label="' + esc(p.name) + ' 할 일 고치기">고치기</button></div>';
    if (n.blocked.length) h += '<p class="sub">막힌 것</p><ul class="bl">' + n.blocked.map(function (t) { return '<li class="t-warn">' + esc(t) + '</li>'; }).join('') + '</ul>';
    if (n.next.length || !n.blocked.length) h += '<p class="sub">다음 할 일' + (n.draft && n.next.length ? ' (클로드 초안)' : '') + '</p>';
    h += n.next.length ? '<ul class="ck">' + n.next.map(function (x, i) {
      return '<li><label><input type="checkbox" data-act="tick" data-i="' + i + '"' + (x.done ? ' checked' : '') + '><span' + (x.done ? ' class="done"' : '') + '>' + esc(x.t) + '</span></label></li>';
    }).join('') + '</ul>' : n.blocked.length ? '' : '<p class="note">적어 둔 것이 없어요.</p>';
    if (p.state !== 'ok') return h + '<p class="sub">진행 중</p>' + na(p) + '</article>';
    h += '<details data-k="pj-' + esc(p.id) + '"><summary>열린 PR ' + num(p.pr_count) + '개 · 최근 7일 작업 ' + num(p.week) + '건</summary>';
    h += p.prs && p.prs.length ? '<ul>' + p.prs.slice(0, 3).map(function (x) { return li(link(x.url, '#' + x.n + ' ' + x.title), '', '', esc(ago(x.at, now)) + ' 바뀜'); }).join('') + '</ul>' +
      (p.pr_count > 3 ? '<p class="note">외 ' + (p.pr_count - 3) + '개</p>' : '') : '<p class="note">열려 있는 PR이 없어요.</p>';
    return h + '<p class="note">' + (p.last ? '마지막 작업 ' + esc(ago(p.last.at, now)) + ': ' + link(p.last.url, p.last.title) : '') + '</p></details></article>';
  }

  /** 직접 적는 한도 — hours 가 지나면 흐리게. month: 달이 바뀌면 지난달 값이라고 말한다 */
  var MANUAL = [
    { id: 'gemini_app_5h', name: '제미나이 앱 · 5시간', unit: '% 사용', hours: 5, max: 100, url: 'https://gemini.google.com/', where: '제미나이 앱 메뉴의 사용량' },
    { id: 'gemini_app_week', name: '제미나이 앱 · 주간', unit: '% 사용', hours: 48, max: 100, url: 'https://gemini.google.com/', where: '제미나이 앱 메뉴의 사용량' },
    { id: 'flow_credits', name: 'Flow 크레딧', unit: ' 남음', hours: 72, url: 'https://labs.google/flow', where: 'Flow 오른쪽 위 프로필', month: true },
    { id: 'claude_api_usd', name: '클로드 API 이번 달', unit: '달러 사용', hours: 72, url: 'https://platform.claude.com/', where: '클로드 콘솔의 비용', month: true },
    { id: 'gcp_krw', name: 'GCP 이번 달', unit: '원 사용', hours: 72, url: 'https://console.cloud.google.com/billing', where: '구글 클라우드 결제 보고서', month: true }
  ];
  function kstMonth(t) { return new Date(t + 9 * 3600e3).toISOString().slice(0, 7); }
  function manualHtml(list, manual, now, editM) {
    return '<ul class="mn">' + list.map(function (m) {
      var v = manual && manual[m.id], t = v ? ms(v.at) : null, link1 = link(m.url, m.where);
      if (editM === m.id) {
        return '<li data-m="' + m.id + '"><label>' + esc(m.name) + '<input type="number" inputmode="decimal" min="0"' + (m.max ? ' max="' + m.max + '"' : '') + ' step="any" value="' + (v ? esc(v.value) : '') + '"></label>' +
          '<span class="acts"><button type="button" class="btn" data-act="m-save">저장</button><button type="button" class="lnk" data-act="m-cancel">취소</button></span><p class="t-bad" id="m-msg" role="alert"></p></li>';
      }
      var oldMonth = v && m.month && t !== null && kstMonth(t) !== kstMonth(now), old = !v || t === null || oldMonth || now - t > m.hours * 60 * MIN;
      var oldTag = oldMonth ? ' (지난달 값)' : (v && old ? ' (주기 지남 · 다시 확인)' : '');
      return '<li data-m="' + m.id + '"><span>' + esc(m.name) + '<small>' + (v ? esc(ago(v.at, now)) + ' 적음' + oldTag + ' · ' : '') + link1 + '</small></span>' +
        '<span class="mv"><b class="' + (v ? (old ? 'stale' : '') : 't-na') + '">' + (v ? num(v.value) + esc(m.unit) : '확인 안 됨') + '</b><button type="button" class="lnk" data-act="m-edit" aria-label="' + esc(m.name) + ' 적기">적기</button></span></li>';
    }).join('') + '</ul>';
  }

  /** 플래너북 사용자 — 합계 숫자만 온다. 자세한 목록은 판매자 앱에서 본다. */
  function usersHtml(u) {
    var go = '<p class="note">' + link('https://admin.plannerbook.kr/', '사용자 목록 보기') + ' · ' + link('https://admin.plannerbook.kr/funnel', '유입 보기') + '</p>';
    if (!u || u.state !== 'ok') return na(u) + go;
    var n = function (v, unit) { return typeof v === 'number' ? num(v) + unit : '확인 안 됨'; };
    var s = u.users, f = u.funnelWeek, a = u.aiMonth;
    return '<ul>' + li('사용자', n(s.total, '명'), '', '이용 중 ' + n(s.active, '명') + ' · 체험 ' + n(s.trial, '명') + ' · 만료 ' + n(s.expired, '명') + ' · 정지 ' + n(s.blocked, '명')) +
      li('최근 7일 새 가입', n(s.newWeek, '명'), '', '오늘 ' + n(s.newToday, '명') + ' · 로그인 ' + n(s.loginWeek, '명') + ' · 링크 클릭 ' + n(f.click, '번') + ' · 로그인 시작 ' + n(f.login, '번')) +
      li('이번 달 AI 사용', n(a.calls, '번'), '', '실패 ' + n(a.failed, '번') + ' · 어림 비용 ' + n(a.costUsd, '달러')) + '</ul>' + go;
  }

  function view(d, now, editId, editM) {
    var b = d.board, st = isStale(b, now) ? ' stale' : '';
    var t = todo(d, now);
    var h = '<section class="wide todo"><h2>챙길 것</h2>' + (t.length
      ? '<ul>' + t.map(function (x) { return '<li class="t-' + esc(x[0]) + '">' + esc(x[1]) + '</li>'; }).join('') + '</ul>'
      : '<p class="t-ok">지금 챙길 것이 없어요.</p>') + '</section>';
    h += '<section class="wide"><h2>AI 한도</h2><div class="ai' + st + '">' + (b && b.ai && b.ai.length ? b.ai.map(function (a) { return aiHtml(a, now); }).join('') : na()) + '</div></section>';
    var has = function (m) { return !!(d.manual && d.manual[m.id]); };
    var filled = MANUAL.filter(has), empty = MANUAL.filter(function (m) { return !has(m); });
    if (filled.length) h += '<section class="wide"><h2>직접 적은 한도와 요금</h2>' + manualHtml(filled, d.manual, now, editM) + '</section>';

    var sites = (d.sites && d.sites.items) || [], okAll = sites.length && sites.every(function (s) { return s.up && s.db !== 'down'; });
    h += '<section class="wide"><h2>플래너북</h2><ul>' + li('서버', !sites.length ? '확인 안 됨' : okAll ? '정상' : '문제 있음', !sites.length ? 't-na' : okAll ? 't-ok' : 't-bad', esc(ago(d.sites && d.sites.at, now)) + ' 확인') + '</ul>' +
      '<div class="' + st + '">' + usersHtml(b && b.users) + '</div></section>';
    if (b && b.projects && b.projects.length) h += '<section class="wide"><h2>프로젝트</h2><div class="pjs">' + b.projects.map(function (p) { return projectHtml(p, d.notes, now, editId); }).join('') + '</div></section>';

    h += '<details class="wide more" data-k="more"><summary>자세히 보기</summary><div class="more-b">';
    if (empty.length) h += '<section class="wide"><h2>직접 적을 수 있는 한도와 요금</h2><p class="note">자동으로 읽지 못하는 항목이에요. 숫자를 적으면 위 화면에 나와요.</p>' + manualHtml(empty, d.manual, now, editM) + '</section>';
    h += '<section><h2>플래너북 서버</h2><ul>' + sites.map(function (s) {
      return li(esc(s.name), s.up ? '정상' : (s.code ? '오류 ' + esc(s.code) : '접속 안 됨'), s.up ? 't-ok' : 't-bad',
        (s.db ? 'DB ' + (s.db === 'up' ? '정상' : s.db === 'down' ? '응답 없음' : '확인 안 됨') + ' · ' : '') + '응답 ' + num(s.ms) + 'ms');
    }).join('') + '</ul><p class="note">Cloud Run 사용량과 Cloud SQL 용량은 아직 연결 전이에요.</p></section>';

    var p = (b && b.planner) || null;
    h += '<section><h2>플래너북 배포와 러너</h2><div class="' + st + '">';
    if (!p || p.state !== 'ok') h += na(p);
    else {
      h += (p.runners ? '<ul>' + p.runners.map(function (r) {
        return li(esc(r.name), r.online ? (r.busy ? '일하는 중' : '켜짐') : '꺼짐', r.online ? 't-ok' : (WATCH_RUNNERS.indexOf(r.name) >= 0 ? 't-bad' : 't-na'));
      }).join('') + '</ul>' : na()) + '<p class="sub">최근 배포</p>' + runsHtml(p.deploys, now, 'deploy') + '<p class="sub">최근 코드 검사</p>' + runsHtml(p.ci, now, 'ci');
    }
    h += '</div></section>';

    var f = (b && b.freellm) || null;
    h += '<section><h2>FreeLLMAPI</h2><div class="' + st + '">';
    if (!f || f.state !== 'ok') h += na(f);
    else {
      h += '<ul>' + li('오늘 요청', num(f.requests_today) + '건', '', '성공 ' + num(f.success_today) + ' · 실패 ' + num(f.errors_today)) +
        li('쓸 수 있는 키', num(f.keys_healthy) + ' / ' + num(f.keys_enabled)) + '</ul><p class="sub">업체가 알려 준 남은 양</p>' +
        (f.quotas.length ? '<ul>' + f.quotas.map(function (q) {
          var unit = { credits: '크레딧', requests: '요청', tokens: '토큰' }[q.metric] || q.metric;
          if (q.limit === 0 && q.remaining === 0) {
            return li(esc(q.platform) + ' ' + esc(unit), '일시 한도 소진', 't-bad', (q.reset_at ? esc(when(q.reset_at, now)) + ' 해제 · ' : '') + esc(ago(q.seen_at, now)) + ' 확인');
          }
          return li(esc(q.platform) + ' ' + esc(unit), num(q.remaining) + ' / ' + num(q.limit), '', esc(ago(q.seen_at, now)) + ' 확인');
        }).join('') + '</ul>' : '') + '<p class="note">나머지 업체는 남은 양을 알려 주지 않아 확인 안 됨.</p>';
    }
    h += '</div></section>';

    var l = (b && b.laptop) || null;
    h += '<section><h2>집 노트북</h2><div class="' + st + '">' + (l && l.state === 'ok'
      ? '<ul>' + li('C드라이브 남은 공간', num(l.disk_free_gb) + 'GB', l.disk_free_gb < 3 ? 't-bad' : l.disk_free_gb < 10 ? 't-warn' : '', '전체 ' + num(l.disk_total_gb) + 'GB') +
        li('마지막 보고', esc(ago(b.at, now)), st ? 't-bad' : 't-ok') + '</ul>' : na(l)) + '</div></section>';
    return h + '</div></details>';
  }

  var MSG = {
    noconfig: '이 기기에서 포털에 먼저 로그인해 주세요.',
    auth: '로그인이 끝났거나 관리자 계정이 아니에요. 포털에서 다시 로그인해 주세요.',
    old: '서버가 아직 현황판을 몰라요. Apps Script 배포가 필요해요.',
    net: '서버에 연결하지 못했어요. 잠시 뒤 새로고침해 주세요.'
  };
  function gate(kind) {
    return '<section class="wide"><h2>현황을 볼 수 없어요</h2><p>' + esc(MSG[kind] || MSG.net) + '</p>' +
      (kind === 'noconfig' || kind === 'auth' ? '<a class="btn" href="../">포털로 가기</a>' : '') + '</section>';
  }
  function errKind(d) {
    if (d.error === 'unauthorized' || /^(unauthorized|trial_limited|session_scope|expired|blocked|bad_signature|not_registered)$/.test(String(d.code || ''))) return 'auth';
    return /알 수 없는 요청/.test(String(d.error || '')) ? 'old' : 'net';
  }

  root.BoardView = { view: view, todo: todo, noteOf: noteOf, when: when, ago: ago, errKind: errKind, gate: gate, isStale: isStale };
  if (!root.document || !root.document.getElementById('main')) return;

  var $ = function (id) { return root.document.getElementById(id); };
  var busy = false, data = null, lastAt = 0, editId = '', editM = '';
  function ls(k) { try { return String(root.localStorage.getItem(k) || '').trim(); } catch (e) { return ''; } }
  function paint() {
    var now = Date.now(), open = [];
    root.document.querySelectorAll('#main details[open]').forEach(function (x) { open.push(x.dataset.k); });
    $('main').innerHTML = view(data, now, editId, editM);
    root.document.querySelectorAll('#main details').forEach(function (x) { x.open = open.indexOf(x.dataset.k) >= 0; });
    $('stamp').textContent = data.board ? '노트북 보고 ' + (clockKst(data.board.at) ? clockKst(data.board.at) + ' (' + ago(data.board.at, now) + ')' : ago(data.board.at, now)) : '노트북 보고 없음';
  }
  function auth(body) {
    var key = ls('portal_server_key');
    if (key) body.key = key; else body.session = root.GisClient.session();
    return body;
  }
  function saveNote(p, next, blocked, fail) {
    if (busy) { fail('잠시 뒤 다시 눌러 주세요.'); return; }
    busy = true;
    root.GisClient.post(root.GisClient.url(), auth({ action: 'board_note', id: p.id, next: next, blocked: blocked, base: noteOf(p, data.notes).at })).then(function (r) {
      if (!r.ok) { fail(r.code === 'conflict' ? r.error : errKind(r) === 'auth' ? MSG.auth : '저장하지 못했어요. 다시 해 주세요.'); return; }
      data.notes = data.notes || {}; data.notes[p.id] = r.note;
      if (editId === p.id) editId = '';
      paintKeep();
    }).catch(function () { fail('서버에 연결하지 못해 저장하지 않았어요.'); }).then(function () { busy = false; });
  }
  /** 다른 카드를 고치는 중이면 적던 글을 지키고 다시 그린다 */
  function paintKeep() {
    var keep = {}, box = editId && root.document.querySelector('.pj[data-id="' + editId + '"]');
    var mi = editM && root.document.querySelector('[data-m="' + editM + '"] input'), mv = mi ? mi.value : null;
    if (box) box.querySelectorAll('textarea').forEach(function (t) { keep[t.dataset.f] = t.value; });
    paint();
    mi = mv !== null && editM && root.document.querySelector('[data-m="' + editM + '"] input'); if (mi) mi.value = mv;
    box = editId && root.document.querySelector('.pj[data-id="' + editId + '"]');
    if (box) box.querySelectorAll('textarea').forEach(function (t) { if (t.dataset.f in keep) t.value = keep[t.dataset.f]; });
  }
  function lines(v) { return String(v || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean); }
  function manualAct(el, id) {
    var act = el.dataset.act, row = el.closest('[data-m]');
    if (act !== 'm-save') {
      editM = act === 'm-edit' ? id : ''; paintKeep();
      var inp = root.document.querySelector('[data-m="' + id + '"] input'); if (inp) inp.focus();
      return;
    }
    var raw = row.querySelector('input').value.trim(), say = function (m) { $('m-msg').textContent = m; };
    var m = MANUAL.filter(function (x) { return x.id === id; })[0], v = raw === '' ? null : Number(raw);
    if (v !== null && !(v >= 0 && v <= (m.max || 1e10))) { say(m.max ? '0부터 ' + m.max + ' 사이로 적어 주세요.' : '0 이상의 숫자로 적어 주세요.'); return; }
    if (busy) { say('잠시 뒤 다시 눌러 주세요.'); return; }
    busy = true;
    root.GisClient.post(root.GisClient.url(), auth({ action: 'board_manual', id: id, value: v })).then(function (r) {
      if (!r.ok) { say(errKind(r) === 'auth' ? MSG.auth : '저장하지 못했어요. 숫자를 확인하고 다시 해 주세요.'); return; }
      data.manual = r.manual || {}; editM = ''; paintKeep();
    }).catch(function () { say('서버에 연결하지 못해 저장하지 않았어요.'); }).then(function () { busy = false; });
  }
  $('main').addEventListener('keydown', function (e) {
    var row = e.key === 'Enter' && e.target.closest('[data-m]'), b = row && e.target.tagName === 'INPUT' && row.querySelector('[data-act="m-save"]');
    if (b) b.click();
  });
  $('main').addEventListener('click', function (e) {
    var mel = e.target.closest('[data-act^="m-"]');
    if (mel && data) { manualAct(mel, mel.closest('[data-m]').dataset.m); return; }
    var el = e.target.closest('[data-act]'), card = el && el.closest('.pj');
    if (!card || !data) return;
    var p = data.board.projects.filter(function (x) { return x.id === card.dataset.id; })[0], act = el.dataset.act;
    if (!p) return;
    var n = noteOf(p, data.notes);
    if (act === 'edit') {
      if (editId && editId !== p.id && !root.confirm('고치던 내용을 버릴까요?')) return;
      editId = p.id; paintKeep();
      var ta = root.document.querySelector('.pj[data-id="' + p.id + '"] textarea'); if (ta) ta.focus();
    } else if (act === 'cancel') { editId = ''; paintKeep(); }
    else if (act === 'save') {
      var get = function (f) { return card.querySelector('[data-f="' + f + '"]'); };
      saveNote(p, lines(get('next').value).map(function (t) { return { t: t, done: false }; }), lines(get('blocked').value), function (m) { get('msg').textContent = m; });
    } else if (act === 'tick') {
      var i = Number(el.dataset.i);
      saveNote(p, n.next.map(function (x, k) { return { t: x.t, done: k === i ? el.checked : !!x.done }; }), n.blocked, function (m) { el.checked = !el.checked; $('stamp').textContent = m; });
    }
  });
  function load(force) {
    if (busy) return;
    var url = root.GisClient.url(), key = ls('portal_server_key'), session = root.GisClient.session();
    if (!url || (!key && !session)) { $('main').innerHTML = gate('noconfig'); $('stamp').textContent = '로그인 전'; return; }
    busy = true; $('refresh').disabled = true;
    root.GisClient.post(url, auth({ action: 'board_get', force: !!force })).then(function (d) {
      if (!d.ok) { data = null; $('main').innerHTML = gate(errKind(d)); $('stamp').textContent = '불러오지 못함'; return; }
      data = d; lastAt = Date.now(); paintKeep();
    }).catch(function () {
      if (data) { paintKeep(); $('stamp').textContent = '새로고침 실패 · ' + $('stamp').textContent; }
      else { $('main').innerHTML = gate('net'); $('stamp').textContent = '불러오지 못함'; }
    }).then(function () { busy = false; $('refresh').disabled = false; });
  }
  $('refresh').onclick = function () { load(true); };
  root.document.addEventListener('visibilitychange', function () {
    if (!root.document.hidden && Date.now() - lastAt > 5 * MIN) load(false);
  });
  load(false);
})(typeof window !== 'undefined' ? window : this);
