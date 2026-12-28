// 📡 현황판(/board/) — 서버 저장·권한·접속 확인 + 화면 그리기 (2026-12-15)
const fs = require('fs'), path = require('path'), vm = require('vm');
const mk = require('./lib/portal_fake_server.js');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const S = mk(), K = S.KEY, post = S.post;
const HEALTH = 'https://app.plannerbook.kr/api/health';
S.setSite(HEALTH, { code: 200, text: '{"status":"ok","db":"up"}' });
S.setSite('https://admin.plannerbook.kr/', { code: 307 });
const nowMs = () => S.sb.Date.now(), at = min => new Date(nowMs() + min * 60000).toISOString();
const board = () => ({
  v: 1, at: at(-2), every_min: 15, secret: 'NOPE',
  ai: [
    { id: 'claude_max', name: 'Claude Max', state: 'ok', token: 'NOPE', windows: [{ window: '5h', label: '5시간', used: 13, reset_at: at(40) }, { window: 'week', label: '주간 · Fable', used: 85, reset_at: at(6000) }] },
    { id: 'claude_team', name: 'Claude Team', state: 'unknown', note: '노트북에 회사 계정 로그인이 없어요' },
    { id: 'x', name: 'X', state: 'ok', windows: [{ window: '5h', label: 'a', used: 'abc' }, { window: '5h', label: 'b', used: 140 }, { window: '5h', label: 'c', used: null }] }],
  freellm: { state: 'ok', requests_today: 12, success_today: 11, errors_today: 1, keys_enabled: 3, keys_healthy: 2, quotas: [{ platform: 'openrouter', metric: 'credits', limit: 100, remaining: 40, reset_at: null, seen_at: at(-30) }] },
  planner: { state: 'ok', runners: [{ name: 'plannerbook-3', online: true, busy: true }, { name: 'plannerbook-office', online: false }],
    ci: [{ title: '<img src=x onerror=alert(1)>', status: 'completed', conclusion: 'cancelled', at: at(-5), url: 'javascript:alert(1)' }, { title: 'b', status: 'completed', conclusion: 'success', at: at(-9), url: 'https://github.com/o/r/actions/runs/1' }],
    deploys: [{ title: 'Deploy', manual: true, status: 'completed', conclusion: 'success', at: at(-20), done_at: at(-8), url: 'https://github.com/o/r/actions/runs/2' }] },
  projects: [
    { id: 'plannermate', name: '플래너메이트', state: 'ok', pr_count: 4, week: 9, secret: 'NOPE', prs: [{ n: 1, title: '<b>x</b>', url: 'javascript:1', at: at(-9) }], last: { title: '마지막', url: 'https://github.com/o/r/commit/a', at: at(-60) }, draft: { next: ['초안 일'], blocked: [] } },
    { id: 'shop', name: '가게', state: 'unknown', note: 'GitHub 에서 읽지 못했어요', draft: { next: [], blocked: ['막힌 일'] } }, { id: '../x', name: '나쁨' }],
  laptop: { state: 'ok', disk_free_gb: 45.1, disk_total_gb: 254.7 }
});

console.log('A) 권한 — 수집기 열쇠는 쓰기만, 읽기는 사람만');
const nk = post({ action: 'agent_key_mint', key: K, as: 'board' }).token;
const other = post({ action: 'agent_key_mint', key: K, as: 'keyring' }).token;
ok(/^kr-/.test(nk || ''), '노트북 수집기 열쇠를 발급할 수 있다');
ok(post({ action: 'board_push', key: other, board: board() }).code === 'scope', '다른 비서 열쇠로는 못 올린다');
ok(post({ action: 'board_push', board: board() }).error === 'unauthorized', '열쇠 없이는 못 올린다');
let r = post({ action: 'board_push', key: nk, board: board() });
ok(r.ok === true && !!r.at, '노트북 열쇠로 올린다');
ok(post({ action: 'board_get', key: nk }).code === 'scope', '노트북 열쇠로 현황판을 읽지는 못한다');
ok(['loadMemos', 'queue_enqueue', 'queue_list', 'agents_get', 'usage_report', 'report_list'].every(a => post({ action: a, key: nk }).code === 'scope'), '노트북 열쇠로 메모·오더함·명부는 안 열린다');
ok(post({ action: 'ping', key: nk }).ok === true, '연결 확인은 된다');
const T = S.run('({ SESSION_SCOPE, GET_ACTIONS, GET_WRITE_ACTIONS })');
ok(T.SESSION_SCOPE.board_get === 'owner' && !T.SESSION_SCOPE.board_push, '로그인 세션: 읽기는 관리자만, 올리기는 없음');
ok(T.GET_ACTIONS.concat(T.GET_WRITE_ACTIONS).every(a => !/^board_/.test(a)), '주소창(GET)으로는 열리지 않는다');
ok(post({ action: 'board_push', key: nk }).code === 'bad_request', '빈 보고는 거절');

console.log('B) 저장 — 아는 칸만, 거짓 숫자 없음');
r = post({ action: 'board_get', key: K });
ok(r.ok === true && r.board.ai.length === 3 && r.board.ai[0].windows[1].used === 85, '관리자 키로 읽는다');
ok(JSON.stringify(r).indexOf('NOPE') < 0, '모르는 칸은 저장하지 않는다');
ok(r.board.ai[2].state === 'unknown' && !r.board.ai[2].windows, '숫자가 아니거나 범위를 넘으면 확인 안 됨');
ok(r.board.planner.ci[0].url === '' && r.board.planner.ci[1].url.indexOf('https://github.com/') === 0, '링크는 github.com 만');
const portalDir = S.ROOT.folders.find(f => f.name === '김성래포털');
post({ action: 'board_push', key: nk, board: board() });
ok(portalDir.files.filter(f => f.name === '포털_현황판.json').length === 1, '파일은 하나만 쓴다(덮어쓰기)');

console.log('B2) 프로젝트 할 일');
ok(r.board.projects.length === 2 && r.board.projects[0].prs[0].url === '' && r.board.projects[0].pr_count === 4, '프로젝트는 아는 칸만, 이상한 id·링크는 뺀다');
ok(post({ action: 'board_note', key: nk, id: 'shop', next: [], blocked: [] }).code === 'scope' && T.SESSION_SCOPE.board_note === 'owner', '할 일은 사람만 고친다');
let nt = post({ action: 'board_note', key: K, id: 'shop', base: '', next: [{ t: ' 재오픈\n준비 ', done: false }, { t: '' }, { t: '끝', done: true }], blocked: ['IP 등록', ''] });
ok(nt.ok && nt.note.next.length === 2 && nt.note.next[0].t === '재오픈 준비' && nt.note.next[1].done === true && nt.note.blocked.length === 1, '할 일을 저장한다(빈 줄은 뺀다)');
ok(post({ action: 'board_note', key: K, id: 'shop', base: '', next: [], blocked: [] }).code === 'conflict', '다른 기기에서 먼저 고쳤으면 덮지 않는다');
ok(post({ action: 'board_note', key: K, id: 'plannermate', base: '', next: [{ t: 'a' }], blocked: [] }).ok && post({ action: 'board_get', key: K }).notes.shop.next.length === 2, '다른 프로젝트 할 일은 그대로');
ok(post({ action: 'board_note', key: K, id: '__proto__', next: [], blocked: [] }).code === 'bad_request', '이상한 id 는 거절');
r = post({ action: 'board_push', key: nk, board: board() });
ok(r.ok && r.notes.shop.blocked[0] === 'IP 등록', '수집기가 다시 올려도 할 일은 남고, 위젯용으로 돌려준다');
const nf = portalDir.files.find(f => f.name === '포털_현황판_할일.json'), keepNote = nf.content;
nf.content = '{깨짐'; ok(post({ action: 'board_note', key: K, id: 'shop', base: '', next: [], blocked: [] }).ok !== true && nf.content === '{깨짐', '할 일 파일을 못 읽으면 빈 값으로 덮어쓰지 않는다'); nf.content = keepNote;
r = post({ action: 'board_get', key: K });

console.log('B5) 끝난 일·소식·아이디어');
{
  const b5 = board();
  Object.assign(b5.projects[0], { done: [{ n: 7, title: 'feat(x): 합친 일', url: 'https://github.com/o/r/pull/7', at: at(-100), secret: 'NOPE' }], done_week: 1 });
  b5.projects[0].prs = [{ n: 1, title: 'a', url: 'https://github.com/o/r/pull/1', at: at(-9), draft: true }, { n: 2, title: 'b', url: '', at: at(-9), draft: false }, { n: 3, title: 'c', url: '', at: at(-9) }];
  post({ action: 'board_push', key: nk, board: b5 });
  let g = post({ action: 'board_get', key: K });
  const p0 = g.board.projects[0];
  ok(p0.done.length === 1 && p0.done[0].n === 7 && p0.done_week === 1 && !/NOPE/.test(JSON.stringify(g)), '합쳐진 PR 을 저장한다(아는 칸만)');
  ok(p0.prs.map(x => x.draft).join() === 'true,false,' && p0.prs[2].draft === null, '작업 중·병합 기다림을 구분하고, 모르면 null');

  // 끝낸 시각
  let n1 = post({ action: 'board_note', key: K, id: 'plannermate', base: g.notes.plannermate.at, next: [{ t: '끝낸 일', done: true }, { t: '남은 일' }], blocked: [] }).note;
  ok(n1.next[0].t === '남은 일' && n1.next[1].done_at, '남은 일이 앞, 끝난 일에는 끝낸 시각');
  S.tick(5000);
  const n2 = post({ action: 'board_note', key: K, id: 'plannermate', base: n1.at, next: n1.next.concat([{ t: '새 일' }]), blocked: [] }).note;
  ok(n2.next.find(x => x.done).done_at === n1.next[1].done_at, '다시 저장해도 끝낸 시각은 그대로');
  S.tick(5000);
  const many = post({ action: 'board_note', key: K, id: 'plannermate', base: n2.at, next: n2.next.filter(x => x.done).concat(Array.from({ length: 30 }, (_, i) => ({ t: '일' + i }))), blocked: [] }).note;
  ok(many.next.filter(x => !x.done).length === 30 && many.next.filter(x => x.done).length === 1, '끝난 일이 남은 일 자리를 밀어내지 않는다');

  // 비서 소식
  ok(post({ action: 'board_share', key: nk, project: 'shop', text: 'x' }).code === 'scope' && post({ action: 'board_share', project: 'shop', text: 'x' }).error === 'unauthorized', '수집기 열쇠·열쇠 없이는 소식을 못 남긴다');
  let s1 = post({ action: 'board_share', key: other, source: 'portal', project: '플래너북 상세', kind: 'done', text: ' 후기\n정리 010-1234-5678 ', url: 'javascript:1' });
  ok(s1.ok && s1.project === 'plannermate' && s1.item.by === 'keyring' && s1.item.who === '키링', '비서가 이름으로 프로젝트를 짚고, 작성자는 열쇠가 정한다');
  ok(s1.item.t === '후기 정리 [REDACTED]' && !s1.item.url, '전화번호는 가리고 이상한 링크는 버린다');
  ok(post({ action: 'board_share', key: other, project: 'plannermate', kind: 'done', text: '후기 정리 010-1234-5678' }).duplicate === true, '같은 글은 두 번 쌓지 않는다');
  ok(['없는것', '__proto__', '', undefined].every(x => post({ action: 'board_share', key: other, project: x, text: 'a' }).code === 'bad_request') && post({ action: 'board_share', key: other, project: 'shop', kind: 'constructor', text: 'a' }).code === 'bad_request', '모르는 프로젝트·종류는 거절');
  ok(post({ action: 'board_news_act', key: other, project: 'shop', id: 'x', to: 'drop' }).code === 'scope' && post({ action: 'board_note', key: other, id: 'shop', next: [], blocked: [] }).code === 'scope' && post({ action: 'board_get', key: other }).code === 'scope', '비서는 할 일 고치기·지우기·현황판 전체 읽기는 못 한다');
  ok(['board_projects', 'board_share', 'board_news_act'].every(a => T.SESSION_SCOPE[a] === 'owner'), '로그인 세션은 관리자만');

  // 아이디어 → 할 일
  const idea = post({ action: 'board_share', key: K, project: 'plannermate', kind: 'idea', text: '<b>새 기획' });
  ok(idea.ok && idea.item.by === 'portal' && idea.item.who === '레이 님', '사람이 적으면 레이 님 이름으로');
  ok(post({ action: 'board_news_act', key: K, project: 'plannermate', id: idea.item.id, to: 'next' }).code === 'full' && post({ action: 'board_get', key: K }).news.plannermate.some(x => x.id === idea.item.id), '할 일이 차면 옮기지 않고 아이디어를 남긴다');
  S.tick(5000);
  post({ action: 'board_note', key: K, id: 'plannermate', base: many.at, next: [{ t: '남은 일' }], blocked: ['막힘'] });
  let mv = post({ action: 'board_news_act', key: K, project: 'plannermate', id: idea.item.id, to: 'next' });
  ok(mv.ok && mv.note.next.map(x => x.t).join() === '남은 일,<b>새 기획' && mv.note.blocked[0] === '막힘' && !mv.news.some(x => x.id === idea.item.id), '아이디어를 할 일로 옮기고 나머지는 그대로');
  ok(post({ action: 'board_news_act', key: K, project: 'plannermate', id: idea.item.id, to: 'next' }).code === 'conflict', '두 번 누르면 한 번만 옮긴다');

  // 소식이 많아도 아이디어는 남는다
  const keepIdea = post({ action: 'board_share', key: K, project: 'shop', kind: 'idea', text: '남길 아이디어' }).item.id;
  for (let i = 0; i < 45; i++) post({ action: 'board_share', key: K, project: 'shop', kind: 'note', text: '소식 ' + i });
  g = post({ action: 'board_get', key: K });
  ok(g.news.shop.filter(x => x.kind === 'note').length === 40 && g.news.shop[0].t === '소식 44' && g.news.shop.some(x => x.id === keepIdea), '소식은 최근 40줄, 아이디어는 저절로 지우지 않는다');

  // 사람이 고친 적 없는 프로젝트는 초안에서 이어 간다
  const nf2 = portalDir.files.find(f => f.name === '포털_현황판_할일.json'), keep2 = nf2.content;
  nf2.content = '{}';
  const id3 = post({ action: 'board_share', key: K, project: 'plannermate', kind: 'idea', text: '초안 뒤에' }).item.id;
  mv = post({ action: 'board_news_act', key: K, project: 'plannermate', id: id3, to: 'next' });
  ok(mv.note.next[0].t === '초안 일' && mv.note.next.some(x => x.t === '초안 뒤에'), '초안만 있던 프로젝트로 옮겨도 초안이 사라지지 않는다');
  nf2.content = keep2;

  // 비서가 읽는 현황
  const bp = post({ action: 'board_projects', key: other });
  ok(bp.ok && bp.projects[0].merged[0].n === 7 && bp.projects[0].news.length === 1 && bp.projects[1].merged === undefined && !/Claude Max|disk_free|"users"/.test(JSON.stringify(bp)), '비서는 프로젝트 현황만 읽는다(한도·사용자·노트북 제외)');
  ok(post({ action: 'board_projects', key: nk }).code === 'scope', '수집기 열쇠로는 못 읽는다');

  // 보고자료 → 소식 자동
  S.addFolder(S.run('REPORT_FOLDER_DEFAULT'), 'AI비서실_보고자료');
  let rp = post({ action: 'report_upload', key: other, title: '플래너북 후기 조사', content: '내용' });
  g = post({ action: 'board_get', key: K });
  ok(rp.ok && rp.board_project === 'plannermate' && /^보고서: .*플래너북 후기 조사/.test(g.news.plannermate[0].t) && g.news.plannermate[0].by === 'keyring', '보고자료를 올리면 그 프로젝트 소식에 남는다');
  rp = post({ action: 'report_upload', key: other, title: '점심 추천', content: '내용' });
  ok(rp.ok && !rp.board_project, '어느 프로젝트인지 모르면 짐작하지 않는다');
  const wf = portalDir.files.find(f => f.name === '포털_현황판_소식.json'), keepN = wf.content;
  wf.content = '{깨짐';
  ok(post({ action: 'report_upload', key: other, title: '플래너북 둘째', content: '내용' }).ok === true && post({ action: 'board_share', key: K, project: 'shop', text: 'a' }).ok !== true && wf.content === '{깨짐', '소식 파일이 깨져도 보고서는 올라가고, 파일을 덮지 않는다');
  wf.content = keepN;
  post({ action: 'board_push', key: nk, board: board() });
}
r = post({ action: 'board_get', key: K });

console.log('B3) 직접 적는 한도');
ok(post({ action: 'board_manual', key: nk, id: 'flow_credits', value: 1 }).code === 'scope' && T.SESSION_SCOPE.board_manual === 'owner', '직접 적기는 사람만');
ok(post({ action: 'board_manual', key: K, id: 'flow_credits', value: 640 }).manual.flow_credits.value === 640 && post({ action: 'board_get', key: K }).manual.flow_credits.value === 640, '적은 숫자와 시각을 저장한다');
ok([['gemini_app_week', 101], ['gemini_app_week', '50'], ['constructor', 1], ['flow_credits', undefined]].every(x => post({ action: 'board_manual', key: K, id: x[0], value: x[1] }).code === 'bad_request'), '범위 밖·글자·모르는 항목은 거절');
ok(!post({ action: 'board_manual', key: K, id: 'flow_credits', value: null }).manual.flow_credits, '비우면 확인 안 됨으로 돌아간다');

console.log('C) 플래너북 접속 — 서버가 직접');
const site = (d, id) => d.sites.items.find(x => x.id === id);
ok(r.sites.items.length === 4 && site(r, 'admin').up === true && site(r, 'server').db === 'up', '4곳 정상(로그인으로 넘기는 307 도 정상) · DB up');
const hits = () => S.fetchCalls.filter(c => /plannerbook/.test(c.url)).length;
let n = hits(); post({ action: 'board_get', key: K, force: true });
ok(hits() === n, '1분 안에는 새로고침해도 다시 접속하지 않는다');
S.tick(61000); S.setSite('https://app.plannerbook.kr/login', { down: true }); S.setSite(HEALTH, { code: 200, text: '{"status":"ok","db":"down"}' });
post({ action: 'board_get', key: K }); ok(hits() === n, '그냥 열면 5분 캐시');
r = post({ action: 'board_get', key: K, force: true });
ok(site(r, 'app').up === false && site(r, 'app').code === 0 && site(r, 'server').db === 'down', '접속 실패와 DB 멈춤을 구분해 알린다');
S.setSite(HEALTH, { code: 200, text: '<html>' }); S.tick(61000);
r = post({ action: 'board_get', key: K, force: true });
ok(site(r, 'server').up === false && site(r, 'server').db === 'unknown', '엉뚱한 200 응답은 정상으로 치지 않는다');

console.log('D) 화면');
const w = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'board', 'app.js'), 'utf8'), { window: w, Date, isFinite, Number, String, Math, RegExp, Promise });
const V = w.BoardView, NOW = nowMs();
const one = (d, id, edit, add) => V.view(d, NOW, edit, '', add, id);   // 프로젝트 대시보드
const good = { sites: { at: at(0), items: [{ id: 'app', name: '설계사 앱', up: true, code: 200, ms: 120 }] }, board: JSON.parse(portalDir.files.find(f => f.name === '포털_현황판.json').content) };
let h = V.view(good, NOW) + one(good, 'plannermate');
ok(h.indexOf('<img') < 0 && h.indexOf('&lt;img') >= 0 && h.indexOf('javascript:') < 0, '밖에서 온 글은 전부 이스케이프');
ok(/남음 87%/.test(h) && /남음 15%/.test(h), 'AI 한도에 사용 %와 함께 남음 %도 표시');
ok(/확인 안 됨 — 노트북에 회사 계정/.test(h), '모르는 한도는 확인 안 됨 + 이유');
let t = V.todo(good, NOW).map(x => x[1]);
ok(t.length === 1 && /Fable 한도 85% 사용/.test(t[0]), '80% 넘은 한도만 챙길 것에(취소된 검사·꺼 둔 office 는 빼고): ' + t.join(' / '));
h = V.view(good, NOW + 41 * 60000);
ok(/새 값 기다리는 중/.test(h) && !/13% 사용/.test(h), '초기화가 지난 한도는 옛 숫자를 보여 주지 않는다');
t = V.todo(good, NOW + 3 * 3600e3).map(x => x[1]);
ok(t.length === 1 && /노트북 보고가 3시간 전에서 멈췄어요/.test(t[0]), '보고가 오래되면 그 사실만 말한다: ' + t.join(' / '));
ok(/class="ai stale"/.test(V.view(good, NOW + 3 * 3600e3)), '오래된 값은 흐리게');
const bad = JSON.parse(JSON.stringify(good));
bad.board.planner.runners[0].online = false; bad.board.planner.deploys[0].conclusion = 'failure'; bad.board.laptop.disk_free_gb = 0.3;
bad.sites.items = [{ id: 'server', name: '서버·DB', up: true, db: 'down', code: 200, ms: 1 }];
t = V.todo(bad, NOW).map(x => x[1]).join(' / ');
ok(/DB가 응답하지/.test(t) && /plannerbook-3/.test(t) && /배포가 실패/.test(t) && /0\.3GB/.test(t), '서버·러너·배포·공간 문제를 알린다: ' + t);
h = V.view({ sites: { at: at(0), items: [] }, board: null }, NOW);
ok(/노트북 보고가 아직 없어요/.test(h) && !/NaN|undefined|null/.test(h), '첫 보고 전에도 깨지지 않는다');
ok(V.when('2026-12-20T22:00:00Z', Date.parse('2026-12-15T13:00:00Z')) === '12/21(월) 07:00', '초기화 시각은 한국 시간');
ok(V.errKind({ code: 'trial_limited' }) === 'auth' && V.errKind({ error: '알 수 없는 요청이에요.' }) === 'old', '로그인 문제와 예전 배포를 구분');

h = one(good, 'plannermate') + one(Object.assign({}, good, { notes: { shop: { next: [{ t: '<i>고친 일', done: true }], blocked: [], at: 'x' } } }), 'shop');
ok(/초안 일/.test(h) && /클로드 초안/.test(h) && /&lt;i&gt;고친 일/.test(h) && !/막힌 일/.test(h) && h.indexOf('<b>x') < 0, '고친 할 일이 초안보다 먼저, 글은 이스케이프');
{
  const g5 = JSON.parse(JSON.stringify(good)), P0 = g5.board.projects[0];
  ok(/합쳐진 작업은 확인 안 됨/.test(one(good, 'plannermate')), '예전 수집기가 보낸 값이면 끝난 작업은 확인 안 됨');
  P0.done = []; P0.prs = [];
  ok(/최근 30일에 끝난 일이 없어요/.test(one(g5, 'plannermate')), '끝난 일이 정말 없으면 없다고 한다');
  P0.done = [1, 2, 3, 4, 5].map(i => ({ n: i, title: 'feat(x): 합친 <u>일' + i, url: 'https://github.com/o/r/pull/' + i, at: at(-60 * i) })); P0.done_week = 5;
  P0.prs = [{ n: 9, title: 'docs: 쓰는 글', url: '', at: at(-1), draft: true }, { n: 8, title: '다 된 일', url: '', at: at(-1), draft: false }]; P0.pr_count = 2;
  g5.notes = { plannermate: { next: [{ t: '남은 일', done: false }, { t: '체크한 일', done: true, done_at: at(-1) }], blocked: [], at: 'x' } };
  g5.news = { plannermate: [{ id: 'a1', kind: 'blocked', t: '<i>소식', by: 'pi1', who: '피원', at: at(-5) }, { id: 'a2', kind: 'idea', t: '새 생각', by: 'portal', who: '레이 님', at: at(-20000) }] };
  const h5 = V.view(g5, NOW), card = one(g5, 'plannermate').split('data-id="plannermate"')[1].split('</article>')[0];
  const doneTop = card.split('끝난 일 · 최근 7일 5건')[1].split('<details')[0];
  ok(/체크한 일/.test(doneTop) && /합친 &lt;u&gt;일1/.test(doneTop) && !/일5/.test(doneTop) && /끝난 일 1개 더 보기/.test(card), '끝난 일은 최근 5개만 바로, 나머지는 접는다');
  ok(card.split('<h2>할 일')[1].split('끝난 일')[0].indexOf('체크한 일') < 0, '체크한 일은 할 일에서 끝난 일로 옮겨 보인다');
  ok(/작업 중/.test(card) && /병합 기다림/.test(card) && !/feat\(x\)|docs:/.test(card), '하는 중 구분 · 개발자용 앞머리는 뗀다');
  ok(/최근 소식/.test(h5) && /&lt;i&gt;소식/.test(h5) && h5.split('<h2>최근 소식')[1].split('</section>')[0].indexOf('새 생각') < 0, '최근 소식에는 7일 안의 것만, 이스케이프');
  ok(/data-n="a2"/.test(card) && /할 일로/.test(card), '아이디어를 할 일로 옮기는 단추');
  ok(/data-act="add-save"/.test(one(g5, 'plannermate', '', 'plannermate')) && !/data-act="add-save"/.test(card), '적기를 누른 때만 입력칸');
}
h = one(good, 'plannermate', 'plannermate');
ok(/<textarea data-f="next"[^>]*>초안 일<\/textarea>/.test(h) && (h.match(/<textarea/g) || []).length === 2, '고치기를 누른 때만 입력칸');

console.log('E) 프로젝트별 할 일·대시보드 (2026-12-28)');
{
  const g = JSON.parse(JSON.stringify(good)), P = g.board.projects[0];
  P.prs = [{ n: 1, title: 'a', url: '', at: at(-1), draft: false }, { n: 2, title: 'b', url: '', at: at(-1), draft: true }];
  g.notes = { plannermate: { next: ['하나', '둘', '셋', '★ <i>급한 일'].map(t => ({ t, done: false })).concat([{ t: '지난 일', done: true }]), blocked: ['막힌 <b>것'], at: 'x' } };
  const H = V.homeView(g, NOW, '/board/'), c = H.html.split('data-id="plannermate"')[1].split('</article>')[0];
  ok(H.sum === '중요 1 · 막힘 2 · 병합 기다림 1', '머리 숫자는 모든 프로젝트를 센다: ' + H.sum);
  ok(c.indexOf('급한 일') < c.indexOf('하나') && /중요<\/b> &lt;i&gt;급한 일/.test(c) && !/셋|지난 일/.test(c) && /할 일 1개 더/.test(c), '중요한 일이 맨 앞, 3개까지만, 끝난 일은 빼고, 이스케이프');
  ok(/막힘<\/b> 막힌 &lt;b&gt;것/.test(c) && /병합 기다림 1/.test(c) && /href="\/board\/#plannermate"/.test(c), '막힌 것·병합 기다림·대시보드 링크');
  ok(/진행 상황 확인 안 됨/.test(H.html) && !/병합 기다림 0/.test(H.html), '못 읽은 프로젝트는 0 이 아니라 확인 안 됨');
  ok(/옛 값/.test(V.homeView(g, NOW + 3 * 3600e3, '').html) && V.homeView({ board: null }, NOW, '').sum === '', '보고가 멈추면 말해 주고, 첫 보고 전에도 깨지지 않는다');
  // 포털 메인 탭 '지금 볼 것' — 막힘 → 중요 → 병합 기다림만. 보통 할 일은 프로젝트 탭에 둔다
  const F = V.focusView(g, NOW, '/board/'), fh = F.html;
  ok(fh.indexOf('막힌 &lt;b&gt;것') >= 0 && fh.indexOf('막힌 &lt;b&gt;것') < fh.indexOf('&lt;i&gt;급한 일') && fh.indexOf('급한 일') < fh.indexOf('병합 기다림 1'), '메인: 막힘 → 중요 → 병합 기다림 순서, 이스케이프');
  ok(!/하나|둘|셋|지난 일/.test(fh), '메인에는 보통 할 일과 끝난 일을 싣지 않는다');
  ok(/data-id="plannermate"[^>]*>(?:(?!<\/li>)[\s\S])*data-act="tick"/.test(fh) && /href="\/board\/#plannermate"/.test(fh), '중요한 일은 메인에서 바로 체크, 프로젝트 이름은 대시보드로');
  ok((fh.match(/>병합</g) || []).length === 1 && /병합 기다림 1개 <a href="\/board\/#plannermate">플래너메이트 1<\/a>/.test(fh), '병합 기다림은 프로젝트가 여럿이어도 한 줄로 모은다');
  ok(F.n === 4, '프로젝트 탭 숫자 = 막힘 2 + 중요 1 + 병합 기다림 1: ' + F.n);
  const many = JSON.parse(JSON.stringify(g)); many.notes.plannermate.blocked = Array.from({ length: 12 }, (_, i) => '막힘' + i);
  ok((V.focusView(many, NOW, '').html.match(/class="fc-r/g) || []).length === 7 && /개 더/.test(V.focusView(many, NOW, '').html), '메인에는 7줄까지만, 나머지는 몇 개인지 말한다');
  const calm = JSON.parse(JSON.stringify(good)); calm.board.ai = []; calm.board.projects.forEach(p => { p.draft = { next: ['보통 일'], blocked: [] }; p.prs = []; }); calm.notes = {};
  ok(/급한 것은 없어요/.test(V.focusView(calm, NOW, '').html) && V.focusView(calm, NOW, '').n === 0, '급한 것이 없으면 없다고 말한다');
  const old = V.focusView(g, NOW + 3 * 3600e3, '').html;
  ok(/멈췄어요/.test(old) && !/병합 기다림/.test(old) && /급한 일/.test(old), '보고가 멈추면 옛 병합 숫자는 빼고, 사람이 적은 할 일은 남긴다');
  ok(/보고가 아직/.test(V.focusView({ board: null }, NOW, '').html), '첫 보고 전에도 깨지지 않는다');
  const D1 = one(g, 'plannermate'), D2 = one(g, 'shop');
  ok(/플래너북 사용자/.test(D1) && /플래너북 배포와 러너/.test(D1) && !/플래너북 사용자/.test(D2) && !/AI 한도/.test(D1), '대시보드에는 그 프로젝트 정보만');
  ok(/aria-current="page">플래너메이트/.test(D1) && /<h2>프로젝트<\/h2>/.test(V.view(g, NOW, '', '', '', '__proto__')), '고른 프로젝트 표시 · 모르는 주소면 전체');
  const n0 = { next: [{ t: 'a' }, { t: 'a' }, { t: '★ b' }], blocked: ['z'] }, J = x => x.next.map(y => y.t + (y.done ? '✓' : '')).join();
  ok(J(V.tickMut('a', true)(n0)) === 'a✓,a,★ b' && J(V.starMut('★ b')(n0)) === 'a,a,b' && J(V.starMut('a')(n0)) === '★ a,a,★ b' && V.tickMut('없음', true)(n0).blocked[0] === 'z', '같은 글이 둘이어도 하나만 바꾼다 · 중요 표시 켜고 끄기');
}

h = V.view(Object.assign({}, good, { manual: { flow_credits: { value: 640, at: at(-60) }, gemini_app_5h: { value: 30, at: at(-400) } } }), NOW);
ok(/<b class="">640 남음/.test(h) && /<b class="stale">30% 사용/.test(h) && /\(주기 지남 · 다시 확인\)/.test(h) && (h.match(/<b class="t-na">확인 안 됨/g) || []).length === 3, '직접 적은 값 — 오래되면 흐리게+안내, 안 적은 것은 확인 안 됨');
h = V.view(Object.assign({}, good, { manual: { gcp_krw: { value: 1000, at: '2026-11-30T14:00:00Z' } } }), Date.parse('2026-11-30T16:00:00Z'));
ok(/지난달 값/.test(h), '달이 바뀌면 지난달 요금이라고 말한다(한국 시간)');

h = V.view(Object.assign({}, good, { board: Object.assign({}, good.board, { freellm: { state: 'ok', requests_today: 5, success_today: 3, errors_today: 2, keys_enabled: 2, keys_healthy: 1, quotas: [{ platform: 'ainative', metric: 'requests', limit: 0, remaining: 0, reset_at: at(120), seen_at: at(-5) }] } }) }), NOW);
ok(/일시 한도 소진/.test(h) && /해제/.test(h) && !/0 \/ 0/.test(h), 'FreeLLMAPI 0/0 한도 소진 행은 일시 한도 소진+해제 시각 표시');
h = V.view(Object.assign({}, good, { board: Object.assign({}, good.board, { users: { state: 'ok', users: { total: 12, newToday: 1, newWeek: 3, loginWeek: 0, active: null }, funnelWeek: { click: 5 }, aiMonth: {} } }) }), NOW);
ok(/12명/.test(h) && /최근 7일 새 가입/.test(h) && /3명/.test(h) && /이용 중 확인 안 됨/.test(h) && /로그인 0명/.test(h), '사용자 숫자 — 0 은 0, 없는 값은 확인 안 됨');

h = V.view(good, NOW);
let top = h.split('data-k="more"')[0];
ok(!/제미나이 앱|FreeLLMAPI|plannerbook-3|C드라이브 남은/.test(top) && /제미나이 앱/.test(h) && /FreeLLMAPI/.test(h), '안 적은 한도·러너·디스크는 자세히 보기 안에만');
top = V.view(Object.assign({}, good, { manual: { flow_credits: { value: 640, at: at(-60) } } }), NOW).split('data-k="more"')[0];
ok(/Flow 크레딧/.test(top) && !/제미나이 앱/.test(top), '적어 둔 한도는 바로 보인다');

console.log('B4) 플래너북 사용자 합계');
post({ action: 'board_push', key: nk, board: { users: { state: 'ok', at: '2026-12-16T00:00:00Z', users: { total: 12, newToday: 1, email: 'a@b.kr', active: '3' }, recent: [{ name: '홍길동' }] } } });
let us = post({ action: 'board_get', key: K }).board.users;
ok(us.users.total === 12 && us.users.active === null && !/a@b|홍길동|recent|email/.test(JSON.stringify(us)), '아는 숫자 칸만 저장한다(이름·메일·글자는 버림)', us);
post({ action: 'board_push', key: nk, board: {} });
ok(post({ action: 'board_get', key: K }).board.users.state === 'unknown', '안 보내면 확인 안 됨');

console.log('E) 배선');
const html = fs.readFileSync(path.join(ROOT, 'board', 'index.html'), 'utf8');
ok(/auth-client\.js/.test(html) && !/script\.google\.com/.test(html), '서버 주소를 적지 않고 공용 로그인 도우미를 쓴다');
ok(/href="board\/"/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')), '포털 상단에 현황판 링크');
// 2026-12-27: 홈 화면 아이콘 길게 누르기(manifest shortcuts)는 통합 5탭(포털·비서실·콘텐츠·스토어·가계부)으로 바뀌었다 — 현황판은 포털 상단 링크로 남는다(docs/rules/shell.md).
const mf = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
ok(Array.isArray(mf.shortcuts) && mf.shortcuts.length === 5 && mf.shortcuts.every(s => s && s.url), '폰 앱 아이콘 길게 누르기 = 통합 5탭(현황판은 포털 상단 링크로)');
ok(/<option value="board">/.test(fs.readFileSync(path.join(ROOT, 'room', 'index.html'), 'utf8')), '회의실 열쇠 발급에 노트북 수집기');

console.log('F) 이어서 체크하기 — 실제 서버 코드로');
(async () => {
  const get = () => post({ action: 'board_get', key: K }); let d, said = [], reloads = 0;
  post({ action: 'board_push', key: nk, board: board() });
  post({ action: 'board_note', key: K, id: 'plannermate', base: get().notes.plannermate.at, next: ['가', '나', '다'].map(x => ({ t: x })), blocked: ['막힘'] });
  d = get(); S.tick(1000);
  const note = V.noteQueue({ data: () => d, post: async b => { S.tick(1000); return post(Object.assign({ key: K }, b)); }, paint() {}, reload: async () => { if (note.busy()) return; reloads++; d = get(); }, say: m => said.push(m) });
  const p = d.board.projects[0], left = () => get().notes.plannermate.next.map(x => x.t + (x.done ? '✓' : '')).sort().join();
  note(p, V.tickMut('가', true)); note(p, V.tickMut('다', true)); await note(p, V.starMut('나'));
  ok(left() === '★ 나,가✓,다✓' && !said.length && get().notes.plannermate.blocked[0] === '막힘', '기다리지 않고 이어 눌러도 전부 저장된다: ' + left());
  S.tick(1000); post({ action: 'board_note', key: K, id: 'plannermate', base: get().notes.plannermate.at, next: [{ t: '다른 기기' }], blocked: [] });
  await note(p, V.tickMut('★ 나', true));
  ok(left() === '다른 기기' && reloads === 1 && /다른 기기에서 먼저/.test(said[0]), '다른 기기에서 먼저 고쳤으면 덮지 않고 다시 읽는다');
  await note(p, V.tickMut('다른 기기', true));
  ok(left() === '다른 기기✓' && note.busy() === false, '다시 읽은 뒤에는 이어서 된다');

  S.tick(1000); post({ action: 'board_note', key: K, id: 'plannermate', base: get().notes.plannermate.at, next: [{ t: '또 다른 기기' }], blocked: [] });
  const p2 = d.board.projects[1]; let sure = 0; reloads = 0; said = [];
  note(p, V.tickMut('다른 기기', false)); await note(p2, n => ({ blocked: n.blocked, next: [{ t: '둘째 일' }] }), m => { if (!m) sure++; });
  ok(reloads === 1 && sure === 1 && d.notes.plannermate.next[0].t === '또 다른 기기' && /다른 기기에서 먼저/.test(said[0]), '앞 건만 충돌해도 뒤 건은 저장되고, 끝난 뒤 한 번 다시 읽는다');

  console.log(`\n현황판 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  ❌', e); process.exit(1); });
