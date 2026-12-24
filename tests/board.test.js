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
const w = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'board', 'app.js'), 'utf8'), { window: w, Date, isFinite, Number, String, Math, RegExp });
const V = w.BoardView, NOW = nowMs();
const good = { sites: { at: at(0), items: [{ id: 'app', name: '설계사 앱', up: true, code: 200, ms: 120 }] }, board: JSON.parse(portalDir.files.find(f => f.name === '포털_현황판.json').content) };
let h = V.view(good, NOW);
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

h = V.view(Object.assign({}, good, { notes: { shop: { next: [{ t: '<i>고친 일', done: true }], blocked: [], at: 'x' } } }), NOW);
ok(/초안 일/.test(h) && /클로드 초안/.test(h) && /&lt;i&gt;고친 일/.test(h) && !/막힌 일/.test(h) && h.indexOf('<b>x') < 0, '고친 할 일이 초안보다 먼저, 글은 이스케이프');
h = V.view(good, NOW, 'plannermate');
ok(/<textarea data-f="next"[^>]*>초안 일<\/textarea>/.test(h) && (h.match(/<textarea/g) || []).length === 2, '고치기를 누른 카드만 입력칸');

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
ok(JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8')).shortcuts[0].url === './board/', '폰 앱 아이콘을 길게 누르면 현황판');
ok(/<option value="board">/.test(fs.readFileSync(path.join(ROOT, 'room', 'index.html'), 'utf8')), '회의실 열쇠 발급에 노트북 수집기');

console.log(`\n현황판 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(fail ? 1 : 0);
