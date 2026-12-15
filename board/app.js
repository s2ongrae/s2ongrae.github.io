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
      h += '<div class="lim ' + tone(w.used) + '"><div class="lim-t"><span>' + esc(w.label) + '</span><b>' + esc(w.used) + '% 사용</b></div>' +
        '<div class="bar" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, Number(w.used) || 0)) + '%"></i></div>' +
        '<p class="note">' + (w.reset_at ? esc(when(w.reset_at, now)) + ' 초기화' : '초기화 시각 확인 안 됨') + '</p></div>';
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

  function view(d, now) {
    var b = d.board, st = isStale(b, now) ? ' stale' : '';
    var t = todo(d, now);
    var h = '<section class="wide todo"><h2>챙길 것</h2>' + (t.length
      ? '<ul>' + t.map(function (x) { return '<li class="t-' + esc(x[0]) + '">' + esc(x[1]) + '</li>'; }).join('') + '</ul>'
      : '<p class="t-ok">지금 챙길 것이 없어요.</p>') + '</section>';
    h += '<section class="wide"><h2>AI 한도</h2><div class="ai' + st + '">' + (b && b.ai && b.ai.length ? b.ai.map(function (a) { return aiHtml(a, now); }).join('') : na()) + '</div></section>';

    var sites = (d.sites && d.sites.items) || [];
    h += '<section><h2>플래너북 서버</h2><ul>' + sites.map(function (s) {
      return li(esc(s.name), s.up ? '정상' : (s.code ? '오류 ' + esc(s.code) : '접속 안 됨'), s.up ? 't-ok' : 't-bad',
        (s.db ? 'DB ' + (s.db === 'up' ? '정상' : s.db === 'down' ? '응답 없음' : '확인 안 됨') + ' · ' : '') + '응답 ' + num(s.ms) + 'ms');
    }).join('') + '</ul><p class="note">' + esc(ago(d.sites && d.sites.at, now)) + ' 서버가 직접 확인. Cloud Run 사용량과 Cloud SQL 용량은 아직 연결 전이에요.</p></section>';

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
          return li(esc(q.platform) + ' ' + esc(unit), num(q.remaining) + ' / ' + num(q.limit), '', esc(ago(q.seen_at, now)) + ' 확인');
        }).join('') + '</ul>' : '') + '<p class="note">나머지 업체는 남은 양을 알려 주지 않아 확인 안 됨.</p>';
    }
    h += '</div></section>';

    var l = (b && b.laptop) || null;
    h += '<section><h2>집 노트북</h2><div class="' + st + '">' + (l && l.state === 'ok'
      ? '<ul>' + li('C드라이브 남은 공간', num(l.disk_free_gb) + 'GB', l.disk_free_gb < 3 ? 't-bad' : l.disk_free_gb < 10 ? 't-warn' : '', '전체 ' + num(l.disk_total_gb) + 'GB') +
        li('마지막 보고', esc(ago(b.at, now)), st ? 't-bad' : 't-ok') + '</ul>' : na(l)) + '</div></section>';
    return h;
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

  root.BoardView = { view: view, todo: todo, when: when, ago: ago, errKind: errKind, gate: gate, isStale: isStale };
  if (!root.document || !root.document.getElementById('main')) return;

  var $ = function (id) { return root.document.getElementById(id); };
  var busy = false, data = null, lastAt = 0;
  function ls(k) { try { return String(root.localStorage.getItem(k) || '').trim(); } catch (e) { return ''; } }
  function paint() {
    var now = Date.now();
    $('main').innerHTML = view(data, now);
    $('stamp').textContent = data.board ? '노트북 보고 ' + ago(data.board.at, now) : '노트북 보고 없음';
  }
  function load(force) {
    if (busy) return;
    var url = root.GisClient.url(), key = ls('portal_server_key'), session = root.GisClient.session();
    if (!url || (!key && !session)) { $('main').innerHTML = gate('noconfig'); $('stamp').textContent = '로그인 전'; return; }
    busy = true; $('refresh').disabled = true;
    var body = { action: 'board_get', force: !!force };
    if (key) body.key = key; else body.session = session;
    root.GisClient.post(url, body).then(function (d) {
      if (!d.ok) { data = null; $('main').innerHTML = gate(errKind(d)); $('stamp').textContent = '불러오지 못함'; return; }
      data = d; lastAt = Date.now(); paint();
    }).catch(function () {
      if (data) { paint(); $('stamp').textContent = '새로고침 실패 · ' + $('stamp').textContent; }
      else { $('main').innerHTML = gate('net'); $('stamp').textContent = '불러오지 못함'; }
    }).then(function () { busy = false; $('refresh').disabled = false; });
  }
  $('refresh').onclick = function () { load(true); };
  root.document.addEventListener('visibilitychange', function () {
    if (!root.document.hidden && Date.now() - lastAt > 5 * MIN) load(false);
  });
  load(false);
})(typeof window !== 'undefined' ? window : this);
