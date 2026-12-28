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
      if (s.db === 'down') out.push(['bad', '플래너북 DB가 응답하지 않아요', 'plannermate']);
      else if (!s.up) out.push(['bad', '플래너북 ' + s.name + '에 접속이 안 돼요' + (s.code ? ' (' + s.code + ')' : ''), 'plannermate']);
    });
    if (!b) { out.push(['warn', '노트북 보고가 아직 없어요', 'hub-agent']); return out; }
    if (isStale(b, now)) { out.push(['bad', '노트북 보고가 ' + ago(b.at, now) + '에서 멈췄어요', 'hub-agent']); return out; }
    (b.ai || []).forEach(function (a) {
      (a.windows || []).forEach(function (w) {
        if (w.used >= 80 && !wasReset(w, now)) out.push([tone(w.used), a.name + ' ' + w.label + ' 한도 ' + w.used + '% 사용']);
      });
    });
    var p = b.planner || {};
    (p.runners || []).forEach(function (r) { if (!r.online && WATCH_RUNNERS.indexOf(r.name) >= 0) out.push(['bad', '러너 ' + r.name + '가 꺼져 있어요', 'plannermate']); });
    if (lastFailed(p.deploys)) out.push(['bad', '플래너북 마지막 배포가 실패했어요', 'plannermate']);
    if (lastFailed(p.ci)) out.push(['warn', '플래너북 마지막 코드 검사가 실패했어요', 'plannermate']);
    var g = b.laptop && b.laptop.disk_free_gb;
    if (typeof g === 'number' && g < 10) out.push([g < 3 ? 'bad' : 'warn', '노트북 C드라이브가 ' + g + 'GB 남았어요', 'hub-agent']);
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
  /** ★ 로 시작하는 할 일 = 중요한 일. 글에 그대로 저장해서 서버를 바꾸지 않아도 되고, 비서도 같은 표시를 읽는다. */
  function isStar(t) { return /^★/.test(String(t || '')); }
  function bare(t) { return String(t == null ? '' : t).replace(/^★\s*/, ''); }
  /** 남은 할 일 — 중요한 것 먼저, 나머지는 적은 순서대로 */
  function openOf(n) {
    var o = n.next.filter(function (x) { return !x.done; });
    return o.filter(function (x) { return isStar(x.t); }).concat(o.filter(function (x) { return !isStar(x.t); }));
  }
  function waiting(p) { return p.state === 'ok' ? (p.prs || []).filter(function (x) { return x.draft === false; }).length : 0; }

  /** 프로젝트마다 바로 갈 곳. 가계부는 링크만 둔다(금액·계좌는 이 화면에 싣지 않는다). */
  var LINKS = {
    plannermate: [['플래너북 열기', 'https://plannerbook.kr/'], ['판매자 관리', 'https://admin.plannerbook.kr/'], ['저장소', 'https://github.com/PlannerBook/plannermate-app']],
    portal: [['포털', '../'], ['비서실', '../room/'], ['저장소', 'https://github.com/s2ongrae/s2ongrae.github.io']],
    'hub-agent': [['비서실', '../room/'], ['저장소', 'https://github.com/s2ongrae/hub-agent']],
    smartstore: [['관리 화면', '../smartstore/'], ['저장소', 'https://github.com/s2ongrae/smartstore-hub']],
    'content-hub': [['콘텐츠 허브', '../content-hub/'], ['저장소', 'https://github.com/s2ongrae/content-hub']],
    gaegyebu: [['가계부 열기', 'https://gaegyebu.s2ongrae.workers.dev/'], ['저장소', 'https://github.com/s2ongrae/gaegyebu']]
  };
  function linksHtml(id) {
    var l = Object.prototype.hasOwnProperty.call(LINKS, id) ? LINKS[id] : [];
    return l.length ? '<nav class="go" aria-label="바로 가기">' + l.map(function (x) {
      return '<a href="' + esc(x[1]) + '"' + (/^https:/.test(x[1]) ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + esc(x[0]) + '</a>';
    }).join('') + '</nav>' : '';
  }

  /** 요약 카드 — 포털 첫 화면과 현황판 '전체'가 같은 것을 쓴다. 막힌 것과 할 일 3개까지만, 나머지는 대시보드에서. */
  function cardHtml(p, notes, now, base, stale) {
    var n = noteOf(p, notes), open = openOf(n), href = esc(base) + '#' + esc(p.id), bits = [];
    var h = '<article class="pc" data-id="' + esc(p.id) + '"><h3><a href="' + href + '">' + esc(p.name) + '<span aria-hidden="true"> ›</span></a></h3>';
    if (n.blocked.length) h += '<p class="pc-b"><b>막힘</b> ' + esc(n.blocked[0]) + (n.blocked.length > 1 ? ' 외 ' + (n.blocked.length - 1) + '개' : '') + '</p>';
    h += open.length ? '<ul class="ck">' + open.slice(0, 3).map(tickHtml).join('') + '</ul>' : '<p class="pc-n">적어 둔 할 일이 없어요.</p>';
    if (open.length > 3) bits.push('<a href="' + href + '">할 일 ' + (open.length - 3) + '개 더</a>');
    if (p.state !== 'ok') bits.push('진행 상황 확인 안 됨');
    else {
      var w = waiting(p), d = (p.prs || []).filter(function (x) { return x.draft === true; }).length;
      if (w) bits.push('<b class="t-warn">병합 기다림 ' + w + '</b>');
      if (d) bits.push('작업 중 ' + d);
      if (p.done && p.done_week) bits.push('7일간 끝낸 일 ' + num(p.done_week));
    }
    return h + (bits.length ? '<p class="pc-f' + (stale ? ' stale' : '') + '">' + bits.join(' · ') + '</p>' : '') + '</article>';
  }
  function cardsHtml(d, now, base) {
    var st = isStale(d.board, now);
    return '<div class="pcs">' + d.board.projects.map(function (p) { return cardHtml(p, d.notes, now, base, st); }).join('') + '</div>';
  }
  /** 포털 첫 화면 '프로젝트별 할 일' — 머리 숫자와 카드 */
  function homeView(d, now, base) {
    var ps = (d.board && d.board.projects) || [];
    if (!ps.length) return { sum: '', html: '<p class="pc-n">노트북 보고가 아직 없어요.</p>' };
    var star = 0, blocked = 0, wait = 0, st = isStale(d.board, now);
    ps.forEach(function (p) {
      var n = noteOf(p, d.notes);
      star += openOf(n).filter(function (x) { return isStar(x.t); }).length; blocked += n.blocked.length; wait += waiting(p);
    });
    return {
      sum: [star ? '중요 ' + star : '', blocked ? '막힘 ' + blocked : '', wait ? '병합 기다림 ' + wait : ''].filter(Boolean).join(' · '),
      html: (st ? '<p class="pc-n t-warn">노트북 보고가 ' + esc(ago(d.board.at, now)) + '에서 멈춰 진행 상황은 옛 값이에요. 할 일은 그대로 맞아요.</p>' : '') + cardsHtml(d, now, base)
    };
  }

  /** 포털 메인 탭 '지금 볼 것' — 모든 프로젝트에서 급한 것만: 고장 → 막힘 → 중요 → 병합 기다림 → 주의. 보통 할 일은 프로젝트 탭에 둔다 */
  function focusView(d, now, base) {
    var MAX = 7, ps = (d.board && d.board.projects) || [], st = isStale(d.board, now), al = todo(d, now), n = 0, wn = 0;
    var name = {}, bad = [], block = [], star = [], wait = [], warn = [];
    ps.forEach(function (p) { name[p.id] = p.name; });
    var row = function (id, cls, tag, body) {
      var known = Object.prototype.hasOwnProperty.call(name, id);
      return '<li class="fc-r ' + cls + '"' + (known ? ' data-id="' + esc(id) + '"' : '') + '><b class="fc-t">' + tag + '</b><div class="fc-b">' + body + '</div>' +
        '<a class="fc-p" href="' + esc(base) + (known ? '#' + esc(id) : '') + '">' + esc(known ? name[id] : '현황판') + '</a></li>';
    };
    al.forEach(function (x) { (x[0] === 'bad' ? bad : warn).push(row(x[2], 'fc-' + (x[0] === 'bad' ? 'bad' : 'warn'), x[0] === 'bad' ? '고장' : '주의', esc(x[1]))); });
    ps.forEach(function (p) {
      var o = noteOf(p, d.notes), w = st ? 0 : waiting(p);
      o.blocked.forEach(function (t) { n++; block.push(row(p.id, 'fc-bad', '막힘', esc(t))); });
      openOf(o).filter(function (x) { return isStar(x.t); }).forEach(function (x) {
        n++; star.push(row(p.id, 'fc-star', '중요', '<label><input type="checkbox" data-act="tick" data-t="' + esc(x.t) + '"><span>' + esc(bare(x.t)) + '</span></label>'));
      });
      if (w) { n += w; wn += w; wait.push('<a href="' + esc(base) + '#' + esc(p.id) + '">' + esc(p.name) + ' ' + w + '</a>'); }
    });
    if (wn) wait = ['<li class="fc-r fc-warn fc-w"><b class="fc-t">병합</b><div class="fc-b">병합 기다림 ' + wn + '개 ' + wait.join(' ') + '</div></li>'];
    var all = bad.concat(block, star, wait, warn), more = all.length - MAX;
    return {
      n: n,
      html: (all.length ? '<ul class="fc">' + all.slice(0, MAX).join('') + '</ul>' : '<p class="pc-n">급한 것은 없어요.</p>') +
        (more > 0 ? '<p class="pc-n">' + more + '개 더 있어요. 프로젝트 탭에서 볼 수 있어요.</p>' : '') +
        (ps.length && !star.length ? '<p class="pc-n">프로젝트 이름을 눌러 할 일에 별을 달면 여기에 먼저 보여요.</p>' : '')
    };
  }

  /** 프로젝트 하나의 대시보드 — 숫자 → 지금 볼 것 → 할 일 → 하는 중 → 그 프로젝트만의 정보 → 끝난 일 → 소식 */
  function projectHtml(p, d, now, editId, addId) {
    var n = noteOf(p, d.notes), ok = p.state === 'ok', open = openOf(n), stars = open.filter(function (x) { return isStar(x.t); }).length;
    var st = isStale(d.board, now) ? ' stale' : '', news = (d.news && d.news[p.id]) || [];
    var alerts = todo(d, now).filter(function (x) { return x[2] === p.id; });
    var stat = function (label, v, cls) { return '<div class="st"><span>' + label + '</span><b class="' + (cls || '') + '">' + v + '</b></div>'; };
    var h = '<article class="pj wide" data-id="' + esc(p.id) + '"><section class="wide top"><h2 class="big">' + esc(p.name) + '</h2>' + linksHtml(p.id) + '<div class="sts">' +
      stat('할 일', open.length) + stat('중요', stars, stars ? 't-warn' : '') + stat('막힘', n.blocked.length, n.blocked.length ? 't-bad' : '') +
      stat('병합 기다림', ok ? waiting(p) : '확인 안 됨', !ok ? 't-na' : waiting(p) ? 't-warn' : '') +
      stat('7일간 끝낸 일', ok && p.done && p.done_week !== null && p.done_week !== undefined ? num(p.done_week) : '확인 안 됨', ok && p.done ? '' : 't-na') + '</div>' +
      (alerts.length ? '<ul class="al">' + alerts.map(function (x) { return '<li class="t-' + esc(x[0]) + '">' + esc(x[1]) + '</li>'; }).join('') + '</ul>' : '') + '</section>';

    h += '<section class="todo-s"><div class="pj-h"><h2>할 일' + (n.draft && open.length ? ' (클로드 초안)' : '') + '</h2>';
    if (editId === p.id) {
      h += '</div><label>다음 할 일 (한 줄에 하나, 앞에 ★ 를 붙이면 중요)<textarea data-f="next" rows="6">' + esc(open.map(function (x) { return x.t; }).join('\n')) + '</textarea></label>' +
        '<label>막힌 것 (한 줄에 하나)<textarea data-f="blocked" rows="3">' + esc(n.blocked.join('\n')) + '</textarea></label>' +
        '<p class="t-bad" data-f="msg" role="alert"></p><div class="acts"><button type="button" class="btn" data-act="save">저장</button><button type="button" class="lnk" data-act="cancel">취소</button></div>';
    } else {
      h += '<button type="button" class="lnk" data-act="edit" aria-label="' + esc(p.name) + ' 할 일 고치기">고치기</button></div>';
      if (n.blocked.length) h += '<p class="sub">막힌 것</p><ul class="bl">' + n.blocked.map(function (t) { return '<li class="t-bad">' + esc(t) + '</li>'; }).join('') + '</ul>';
      h += open.length ? '<ul class="ck">' + open.map(function (x) {
        var s = isStar(x.t);
        return tickHtml(x).replace('</li>', '<button type="button" class="star' + (s ? ' on' : '') + '" data-act="star" data-t="' + esc(x.t) + '" aria-pressed="' + s + '" aria-label="중요 표시: ' + esc(bare(x.t)) + '">' + (s ? '★' : '☆') + '</button></li>');
      }).join('') + '</ul>' : '<p class="note">적어 둔 것이 없어요.</p>';
      h += '<div class="addr"><input type="text" data-f="new" maxlength="150" placeholder="할 일 추가" aria-label="' + esc(p.name) + ' 할 일 추가"><button type="button" class="btn" data-act="todo-add">추가</button></div><p class="t-bad" data-f="addmsg" role="alert"></p>';
    }
    h += '</section><section><h2>하는 중</h2><div class="' + st + '">';
    if (!ok) h += na(p);
    else if (p.prs && p.prs.length) {
      h += '<ul>' + p.prs.map(function (x) {
        return li(link(x.url, plain(x.title)), x.draft === true ? '작업 중' : x.draft === false ? '병합 기다림' : '', x.draft === false ? 't-warn' : '', esc(ago(x.at, now)) + ' 바뀜');
      }).join('') + '</ul>' + (p.pr_count > p.prs.length ? '<p class="note">외 ' + (p.pr_count - p.prs.length) + '개</p>' : '');
    } else h += '<p class="note">열린 작업이 없어요.</p>';
    h += '</div></section>' + extraHtml(p.id, d, now);
    h += '<section>' + doneHtml(p, n, now) + '</section><section><h2>소식과 아이디어</h2>' + newsHtml(p, news, now, addId === p.id) + '</section>';
    return h + '</article>';
  }
  /** 그 프로젝트에만 있는 숫자 — 플래너메이트는 사용자·서버·배포, hub-agent 는 노트북 */
  function extraHtml(id, d, now) {
    if (id === 'plannermate') return plannerHtml(d, now) + sitesHtml(d) + runnersHtml(d, now);
    if (id === 'hub-agent') return laptopHtml(d, now) + freellmHtml(d, now);
    return '';
  }
  /** 'feat(board): 제목' 의 앞머리는 개발자용이라 뗀다 */
  function plain(t) { return String(t == null ? '' : t).replace(/^(feat|fix|docs|chore|refactor|test|perf|ci|style|build)(\([^)]*\))?!?:\s*/i, ''); }
  /** 체크 칸 — 번호가 아니라 글로 짚는다. 여러 개를 이어서 눌러 순서가 바뀌어도 엉뚱한 것이 체크되지 않는다. */
  function tickHtml(x) {
    var s = isStar(x.t);
    return '<li' + (s && !x.done ? ' class="imp"' : '') + '><label><input type="checkbox" data-act="tick" data-t="' + esc(x.t) + '"' + (x.done ? ' checked' : '') + '><span' + (x.done ? ' class="done"' : '') + '>' +
      (s && !x.done ? '<b class="tag">중요</b> ' : '') + esc(bare(x.t)) + '</span></label></li>';
  }
  /** 끝난 일 — 합쳐진 PR 과 체크한 할 일을 최근 것부터. 3개만 바로 보이고 나머지는 접는다. */
  function doneHtml(p, n, now) {
    var merged = p.state === 'ok' && p.done ? p.done : null;
    var rows = (merged || []).map(function (x) { return { at: ms(x.at) || 0, h: li(link(x.url, plain(x.title)), esc(ago(x.at, now)), 't-na') }; });
    n.next.forEach(function (x) {
      if (x.done) rows.push({ at: ms(x.done_at) || 0, h: tickHtml(x).replace('</label>', '</label>' + (x.done_at ? '<span class="t-na">' + esc(ago(x.done_at, now)) + '</span>' : '')) });
    });
    rows.sort(function (a, b) { return b.at - a.at; });
    var h = '<h2>끝난 일' + (merged && p.done_week ? ' · 최근 7일 ' + num(p.done_week) + '건' + (p.done_week >= 100 ? ' 이상' : '') : '') + '</h2>';
    if (rows.length) h += '<ul class="dn">' + rows.slice(0, 5).map(function (r) { return r.h; }).join('') + '</ul>';
    if (rows.length > 5) h += '<details data-k="dn-' + esc(p.id) + '"><summary>끝난 일 ' + (rows.length - 5) + '개 더 보기</summary><ul class="dn">' + rows.slice(5).map(function (r) { return r.h; }).join('') + '</ul></details>';
    if (!merged) h += '<p class="t-na">합쳐진 작업은 확인 안 됨</p>';
    else if (!rows.length) h += '<p class="note">최근 30일에 끝난 일이 없어요.</p>';
    return h;
  }
  var KIND = { done: '끝냄', doing: '하는 중', blocked: '막힘', note: '소식', idea: '아이디어' };
  function newsLi(x, now, name) {
    return li((x.url ? link(x.url, x.t) : esc(x.t)), esc(KIND[x.kind] || '소식'), x.kind === 'blocked' ? 't-warn' : x.kind === 'done' ? 't-ok' : 't-na',
      (name ? esc(name) + ' · ' : '') + esc(x.who || x.by) + ' · ' + esc(ago(x.at, now)));
  }
  function newsHtml(p, list, now, adding) {
    var ideas = list.filter(function (x) { return x.kind === 'idea'; }), news = list.filter(function (x) { return x.kind !== 'idea'; }), h = '';
    if (ideas.length) h += '<details data-k="id-' + esc(p.id) + '"><summary>아이디어 ' + ideas.length + '개</summary><ul class="idea">' + ideas.map(function (x) {
      return '<li><span>' + (x.url ? link(x.url, x.t) : esc(x.t)) + '<small>' + esc(x.who || x.by) + ' · ' + esc(ago(x.at, now)) + '</small></span><span class="acts" data-n="' + esc(x.id) + '">' +
        '<button type="button" class="lnk" data-act="n-next">할 일로</button><button type="button" class="lnk" data-act="n-drop">지우기</button></span></li>';
    }).join('') + '</ul></details>';
    if (news.length) h = '<ul>' + news.slice(0, 5).map(function (x) { return newsLi(x, now); }).join('') + '</ul>' + (news.length > 5 ? '<details data-k="nw-' + esc(p.id) + '"><summary>소식 ' + (news.length - 5) + '개 더 보기</summary><ul>' + news.slice(5).map(function (x) { return newsLi(x, now); }).join('') + '</ul></details>' : '') + h;
    if (!adding) return h + '<button type="button" class="lnk add" data-act="add" aria-label="' + esc(p.name) + ' 소식이나 아이디어 적기">+ 소식·아이디어 적기</button>';
    return h + '<label>종류<select data-f="kind">' + ['idea', 'note', 'doing', 'done', 'blocked'].map(function (k) { return '<option value="' + k + '">' + KIND[k] + '</option>'; }).join('') + '</select></label>' +
      '<label>내용 (200자까지)<textarea data-f="text" rows="3" maxlength="200"></textarea></label><p class="t-bad" data-f="msg" role="alert"></p>' +
      '<div class="acts"><button type="button" class="btn" data-act="add-save">저장</button><button type="button" class="lnk" data-act="add-cancel">취소</button></div>';
  }
  /** 최근 7일 소식을 프로젝트 구분 없이 최근 것부터 5개 */
  function shareHtml(projects, news, now) {
    var rows = [];
    projects.forEach(function (p) {
      ((news && news[p.id]) || []).forEach(function (x) { var t = ms(x.at); if (t !== null && now - t < 7 * 1440 * MIN) rows.push({ at: t, x: x, name: p.name }); });
    });
    if (!rows.length) return '';
    rows.sort(function (a, b) { return b.at - a.at; });
    return '<section class="wide"><h2>최근 소식</h2><ul>' + rows.slice(0, 5).map(function (r) { return newsLi(r.x, now, r.name); }).join('') + '</ul></section>';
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

  function plannerHtml(d, now) {
    var b = d.board, st = isStale(b, now) ? ' stale' : '', sites = (d.sites && d.sites.items) || [], okAll = sites.length && sites.every(function (s) { return s.up && s.db !== 'down'; });
    return '<section><h2>플래너북 사용자</h2><ul>' + li('서버', !sites.length ? '확인 안 됨' : okAll ? '정상' : '문제 있음', !sites.length ? 't-na' : okAll ? 't-ok' : 't-bad', esc(ago(d.sites && d.sites.at, now)) + ' 확인') + '</ul>' +
      '<div class="' + st + '">' + usersHtml(b && b.users) + '</div></section>';
  }
  function sitesHtml(d) {
    return '<section><h2>플래너북 서버</h2><ul>' + ((d.sites && d.sites.items) || []).map(function (s) {
      return li(esc(s.name), s.up ? '정상' : (s.code ? '오류 ' + esc(s.code) : '접속 안 됨'), s.up ? 't-ok' : 't-bad',
        (s.db ? 'DB ' + (s.db === 'up' ? '정상' : s.db === 'down' ? '응답 없음' : '확인 안 됨') + ' · ' : '') + '응답 ' + num(s.ms) + 'ms');
    }).join('') + '</ul><p class="note">Cloud Run 사용량과 Cloud SQL 용량은 아직 연결 전이에요.</p></section>';

  }
  function runnersHtml(d, now) {
    var b = d.board, st = isStale(b, now) ? ' stale' : '', h = '';
    var p = (b && b.planner) || null;
    h += '<section><h2>플래너북 배포와 러너</h2><div class="' + st + '">';
    if (!p || p.state !== 'ok') h += na(p);
    else {
      h += (p.runners ? '<ul>' + p.runners.map(function (r) {
        return li(esc(r.name), r.online ? (r.busy ? '일하는 중' : '켜짐') : '꺼짐', r.online ? 't-ok' : (WATCH_RUNNERS.indexOf(r.name) >= 0 ? 't-bad' : 't-na'));
      }).join('') + '</ul>' : na()) + '<p class="sub">최근 배포</p>' + runsHtml(p.deploys, now, 'deploy') + '<p class="sub">최근 코드 검사</p>' + runsHtml(p.ci, now, 'ci');
    }
    return h + '</div></section>';
  }
  function freellmHtml(d, now) {
    var b = d.board, st = isStale(b, now) ? ' stale' : '', h = '';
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
    return h + '</div></section>';
  }
  function laptopHtml(d, now) {
    var b = d.board, st = isStale(b, now) ? ' stale' : '';
    var l = (b && b.laptop) || null;
    return '<section><h2>집 노트북</h2><div class="' + st + '">' + (l && l.state === 'ok'
      ? '<ul>' + li('C드라이브 남은 공간', num(l.disk_free_gb) + 'GB', l.disk_free_gb < 3 ? 't-bad' : l.disk_free_gb < 10 ? 't-warn' : '', '전체 ' + num(l.disk_total_gb) + 'GB') +
        li('마지막 보고', esc(ago(b.at, now)), st ? 't-bad' : 't-ok') + '</ul>' : na(l)) + '</div></section>';
  }
  function findProject(d, pid) { return pid ? ((d.board && d.board.projects) || []).filter(function (p) { return p.id === pid; })[0] || null : null; }
  /** 위쪽 고르기 줄 — 전체와 프로젝트마다 하나씩. 막힌 것·중요한 일이 있으면 점을 찍는다. */
  function tabsHtml(d, pid) {
    var ps = (d.board && d.board.projects) || [];
    if (!ps.length) return '';
    var tab = function (id, name, dot) { return '<a href="#' + esc(id) + '"' + (id === (pid || 'all') ? ' aria-current="page"' : '') + '>' + esc(name) + (dot ? '<i role="img" aria-label="챙길 것 있음"></i>' : '') + '</a>'; };
    return '<nav class="tabs wide" aria-label="프로젝트 고르기">' + tab('all', '전체') + ps.map(function (p) {
      var n = noteOf(p, d.notes);
      return tab(p.id, p.name, n.blocked.length || openOf(n).some(function (x) { return isStar(x.t); }));
    }).join('') + '</nav>';
  }

  function view(d, now, editId, editM, addId, pid) {
    var b = d.board, st = isStale(b, now) ? ' stale' : '', one = findProject(d, pid);
    if (one) return tabsHtml(d, one.id) + projectHtml(one, d, now, editId, addId);
    var t = todo(d, now);
    var h = tabsHtml(d, '') + '<section class="wide todo"><h2>챙길 것</h2>' + (t.length
      ? '<ul>' + t.map(function (x) { return '<li class="t-' + esc(x[0]) + '">' + esc(x[1]) + '</li>'; }).join('') + '</ul>'
      : '<p class="t-ok">지금 챙길 것이 없어요.</p>') + '</section>';
    if (b && b.projects && b.projects.length) h += '<section class="wide"><h2>프로젝트</h2>' + cardsHtml(d, now, '') + '</section>' + shareHtml(b.projects, d.news, now);
    h += '<section class="wide"><h2>AI 한도</h2><div class="ai' + st + '">' + (b && b.ai && b.ai.length ? b.ai.map(function (a) { return aiHtml(a, now); }).join('') : na()) + '</div></section>';
    var has = function (m) { return !!(d.manual && d.manual[m.id]); };
    var filled = MANUAL.filter(has), empty = MANUAL.filter(function (m) { return !has(m); });
    if (filled.length) h += '<section class="wide"><h2>직접 적은 한도와 요금</h2>' + manualHtml(filled, d.manual, now, editM) + '</section>';
    h += '<details class="wide more" data-k="more"><summary>자세히 보기</summary><div class="more-b">';
    if (empty.length) h += '<section class="wide"><h2>직접 적을 수 있는 한도와 요금</h2><p class="note">자동으로 읽지 못하는 항목이에요. 숫자를 적으면 위 화면에 나와요.</p>' + manualHtml(empty, d.manual, now, editM) + '</section>';
    return h + plannerHtml(d, now) + sitesHtml(d) + runnersHtml(d, now) + freellmHtml(d, now) + laptopHtml(d, now) + '</div></details>';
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

  /** 할 일 저장 — 이어서 누르면 차례로 보낸다. mut 는 그때의 할 일을 받아 새 할 일을 돌려준다.
      o: { data(), post(body), paint(), reload(), say(글) }. 실패하면 화면을 서버 값으로 되돌린다. */
  function noteQueue(o) {
    var wait = 0, chain = Promise.resolve(), clashed = '';
    // 줄이 다 빈 뒤에 한 번만 다시 읽는다 — 저장 중에 읽으면 아직 안 보낸 체크가 되돌아가 보인다
    function fresh() { var m = clashed; clashed = ''; return Promise.resolve(o.reload()).then(function () { o.say(m); }); }
    var q = function (p, mut, after) {
      wait++;
      chain = chain.then(function () {
        var cur = noteOf(p, o.data().notes), nx = mut(cur);
        return o.post({ action: 'board_note', id: p.id, next: nx.next.map(function (x) { return { t: x.t, done: !!x.done }; }), blocked: nx.blocked, base: cur.at });
      }).then(function (r) {
        wait--; q.saved++;
        if (r && r.ok) { var d = o.data(); d.notes = d.notes || {}; d.notes[p.id] = r.note; if (after) after(''); if (!wait) { if (clashed) return fresh(); o.paint(); } return; }
        var clash = r && r.code === 'conflict', m = clash ? '다른 기기에서 먼저 고쳤어요. 새로 불러왔으니 다시 해 주세요.' : r && errKind(r) === 'auth' ? MSG.auth : '저장하지 못했어요. 다시 해 주세요.';
        if (after) after(m);
        if (clash) clashed = m;
        if (clashed && !wait) return fresh();
        if (!clash) { o.paint(); o.say(m); }
      }, function () {
        var m = '서버에 연결하지 못해 저장하지 않았어요.';
        wait--; if (after) after(m);
        if (clashed && !wait) return fresh();
        o.paint(); o.say(m);
      });
      return chain;
    };
    q.saved = 0; q.busy = function () { return wait > 0; };
    return q;
  }
  /** 글이 t 이고 체크 상태가 was 인 첫 할 일만 바꾼다 */
  function change(t, was, fn) {
    return function (n) {
      var hit = false;
      return { blocked: n.blocked, next: n.next.map(function (x) { if (hit || x.t !== t || !!x.done !== was) return x; hit = true; return fn(x); }) };
    };
  }
  function tickMut(t, on) { return change(t, !on, function (x) { return { t: x.t, done: on }; }); }
  function starMut(t) { return change(t, false, function (x) { return { t: isStar(x.t) ? bare(x.t) : '★ ' + x.t, done: false }; }); }

  root.BoardView = { homeView: homeView, focusView: focusView, noteQueue: noteQueue, tickMut: tickMut, starMut: starMut, view: view, todo: todo, noteOf: noteOf, when: when, ago: ago, errKind: errKind, gate: gate, isStale: isStale };
  if (!root.document || !root.document.getElementById('main')) return;

  var $ = function (id) { return root.document.getElementById(id); };
  var busy = false, data = null, lastAt = 0, editId = '', editM = '', addId = '', pid = '';
  function ls(k) { try { return String(root.localStorage.getItem(k) || '').trim(); } catch (e) { return ''; } }
  /** 주소 끝(#smartstore)이 고른 프로젝트 — 뒤로 가기와 즐겨찾기가 그대로 된다 */
  function hashId() { var h = ''; try { h = decodeURIComponent(String(root.location.hash || '').slice(1)); } catch (e) { h = ''; } return h === 'all' ? '' : h; }
  function paint() {
    var now = Date.now(), open = [];
    root.document.querySelectorAll('#main details[open]').forEach(function (x) { open.push(x.dataset.k); });
    $('main').innerHTML = view(data, now, editId, editM, addId, pid);
    var one = findProject(data, pid), cur = root.document.querySelector('.tabs [aria-current]');
    root.document.title = (one ? one.name + ' · ' : '') + '현황판';
    if (cur) cur.parentNode.scrollLeft = cur.offsetLeft - 60;
    root.document.querySelectorAll('#main details').forEach(function (x) { x.open = open.indexOf(x.dataset.k) >= 0; });
    $('stamp').textContent = data.board ? '노트북 보고 ' + (clockKst(data.board.at) ? clockKst(data.board.at) + ' (' + ago(data.board.at, now) + ')' : ago(data.board.at, now)) : '노트북 보고 없음';
  }
  function auth(body) {
    var key = ls('portal_server_key');
    if (key) body.key = key; else body.session = root.GisClient.session();
    return body;
  }
  function call(body) { return root.GisClient.post(root.GisClient.url(), auth(body)); }
  var note = noteQueue({ data: function () { return data; }, post: call, paint: function () { paintKeep(); }, reload: function () { return load(false); }, say: function (m) { $('stamp').textContent = m; } });
  /** 다른 카드를 고치는 중이면 적던 글을 지키고 다시 그린다 */
  function paintKeep() {
    var keep = {}, FIELDS = '.pj textarea, .pj select, .pj input[type="text"]', idOf = function (t) { return t.closest('.pj').dataset.id + '/' + t.dataset.f; };
    var mi = editM && root.document.querySelector('[data-m="' + editM + '"] input'), mv = mi ? mi.value : null;
    root.document.querySelectorAll(FIELDS).forEach(function (t) { keep[idOf(t)] = t.value; });
    paint();
    mi = mv !== null && editM && root.document.querySelector('[data-m="' + editM + '"] input'); if (mi) mi.value = mv;
    root.document.querySelectorAll(FIELDS).forEach(function (t) { if (idOf(t) in keep) t.value = keep[idOf(t)]; });
  }
  /** 소식·아이디어 보내기 — 답으로 온 목록으로 그 카드만 바꾼다 */
  function newsCall(p, body, fail, after) {
    if (busy) { fail('잠시 뒤 다시 눌러 주세요.'); return; }
    busy = true;
    root.GisClient.post(root.GisClient.url(), auth(Object.assign({ project: p.id }, body))).then(function (r) {
      if (!r.ok) {
        fail(r.code === 'conflict' || r.code === 'full' ? r.error : errKind(r) === 'auth' ? MSG.auth : errKind(r) === 'old' ? MSG.old : '저장하지 못했어요. 다시 해 주세요.');
        return;
      }
      data.news = data.news || {}; data.news[p.id] = r.news;
      if (r.note) { data.notes = data.notes || {}; data.notes[p.id] = r.note; }
      if (after) after();
      paintKeep();
    }).catch(function () { fail('서버에 연결하지 못해 저장하지 않았어요.'); }).then(function () { busy = false; });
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
    if (e.key === 'Enter' && !e.isComposing && e.target.dataset.f === 'new') e.target.parentNode.querySelector('[data-act="todo-add"]').click();
  });
  $('main').addEventListener('click', function (e) {
    var mel = e.target.closest('[data-act^="m-"]');
    if (mel && data) { manualAct(mel, mel.closest('[data-m]').dataset.m); return; }
    var el = e.target.closest('[data-act]'), card = el && el.closest('.pj, .pc');
    if (!card || !data) return;
    var p = data.board.projects.filter(function (x) { return x.id === card.dataset.id; })[0], act = el.dataset.act;
    if (!p) return;
    var n = noteOf(p, data.notes), stampMsg = function (m) { $('stamp').textContent = m; };
    if (act === 'add') {
      if (addId && addId !== p.id) {
        var other = root.document.querySelector('.pj[data-id="' + addId + '"] [data-f="text"]');
        if (other && other.value.trim() && !root.confirm('적던 내용을 버릴까요?')) return;
      }
      addId = p.id; paintKeep();
      var tx = root.document.querySelector('.pj[data-id="' + p.id + '"] [data-f="text"]'); if (tx) tx.focus();
    } else if (act === 'add-cancel') { addId = ''; paintKeep(); }
    else if (act === 'add-save') {
      var f = function (k) { return card.querySelector('[data-f="' + k + '"]'); }, text = f('text').value.trim();
      if (!text) { f('msg').textContent = '내용을 적어 주세요.'; return; }
      newsCall(p, { action: 'board_share', kind: f('kind').value, text: text }, function (m) { f('msg').textContent = m; }, function () { addId = ''; });
    } else if (act === 'n-next' || act === 'n-drop') {
      if (act === 'n-drop' && !root.confirm('이 아이디어를 지울까요?')) return;
      if (act === 'n-next' && editId === p.id) { stampMsg('고치던 할 일을 먼저 저장해 주세요.'); return; }
      newsCall(p, { action: 'board_news_act', id: el.closest('[data-n]').dataset.n, to: act === 'n-next' ? 'next' : 'drop' }, stampMsg);
    } else if (act === 'edit') {
      if (editId && editId !== p.id && !root.confirm('고치던 내용을 버릴까요?')) return;
      editId = p.id; paintKeep();
      var ta = root.document.querySelector('.pj[data-id="' + p.id + '"] textarea'); if (ta) ta.focus();
    } else if (act === 'cancel') { editId = ''; paintKeep(); }
    else if (act === 'save') {
      var get = function (f) { return card.querySelector('[data-f="' + f + '"]'); }, nx = lines(get('next').value), bl = lines(get('blocked').value);
      if (nx.length > 30) { get('msg').textContent = '할 일은 30개까지 적을 수 있어요.'; return; }
      note(p, function (c) { return { next: nx.map(function (t) { return { t: t, done: false }; }).concat(c.next.filter(function (x) { return x.done; })), blocked: bl }; },
        function (m) { if (!m) editId = ''; });
    } else if (act === 'todo-add') {
      var inp = card.querySelector('[data-f="new"]'), v = inp.value.trim(), say = function (m) { var e2 = card.querySelector('[data-f="addmsg"]'); if (e2) e2.textContent = m; };
      if (!v) { inp.focus(); return; }
      if (openOf(n).length >= 30) { say('할 일이 30개 찼어요. 끝난 것을 체크한 뒤 적어 주세요.'); return; }
      el.disabled = true;
      note(p, function (c) { return { next: c.next.concat([{ t: v, done: false }]), blocked: c.blocked }; }, function (m) {
        el.disabled = false; if (!m && inp.value.trim() === v) { inp.value = ''; var again = root.document.querySelector('.pj [data-f="new"]'); if (again) again.value = ''; }
      });
    } else if (act === 'star') { el.disabled = true; note(p, starMut(el.dataset.t)); }
    else if (act === 'tick') note(p, tickMut(el.dataset.t, el.checked));
  });
  function load(force) {
    if (busy || note.busy()) return;
    var saved = note.saved;
    var url = root.GisClient.url(), key = ls('portal_server_key'), session = root.GisClient.session();
    if (!url || (!key && !session)) { $('main').innerHTML = gate('noconfig'); $('stamp').textContent = '로그인 전'; return; }
    busy = true; $('refresh').disabled = true;
    return root.GisClient.post(url, auth({ action: 'board_get', force: !!force })).then(function (d) {
      if (!d.ok) { data = null; $('main').innerHTML = gate(errKind(d)); $('stamp').textContent = '불러오지 못함'; return; }
      if (data && (note.busy() || saved !== note.saved)) d.notes = data.notes;   // 읽는 사이에 저장한 할 일이 옛 값으로 돌아가지 않게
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
  root.addEventListener('hashchange', function () {
    var next = hashId();
    if (next === pid) return;
    var t = editId && root.document.querySelector('.pj textarea[data-f="next"]');
    if (t && t.value !== t.defaultValue && !root.confirm('고치던 내용을 버릴까요?')) { root.history.replaceState(null, '', '#' + (pid || 'all')); return; }
    pid = next; editId = ''; addId = '';
    if (data) { paint(); root.scrollTo(0, 0); }
  });
  pid = hashId();
  load(false);
})(typeof window !== 'undefined' ? window : this);
