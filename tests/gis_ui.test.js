// 🔐 구글 로그인 화면 연결(auth-client.js) + 포털/회의실 배선 시험 (2026-12-01)
//  1) auth-client.js — 서버 답을 화면 판정으로 옮기는 규칙(관리자·체험·만료·정지)
//  2) 세션 저장 — 이 기기에 이메일·이름을 남기지 않는다
//  3) 열쇠 없는 세 문(auth_config·gis_login·gis_session) 호출 모양
//  4) GIS 버튼 — 클라이언트 ID 는 서버가 준 값만 쓴다(코드·마크업에 값 없음)
//  5) index.html · room/ 배선 — 로그인 문(키는 접힌 폴백) · 세션 전송 · 권한 화면
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), ROOM = path.join(ROOT, 'room');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const SRC = fs.readFileSync(path.join(ROOT, 'auth-client.js'), 'utf8');

function makeWin(reply) {
  const store = {};
  const win = {
    localStorage: {
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    _store: store,
    calls: [],
    reply: reply || { ok: true, gis: { ready: true, client_id: 'cid.apps.googleusercontent.com' } },
    setTimeout: (fn) => setTimeout(fn, 1),
    document: null
  };
  win.fetch = (url, opts) => {
    win.calls.push({ url: url, opts: opts, body: JSON.parse(opts.body) });
    return Promise.resolve({ json: () => Promise.resolve(win.reply) });
  };
  return win;
}
function load(win) {
  const sb = { window: win, console: console, Promise: Promise, JSON: JSON, Date: Date, Math: Math,
    isFinite: isFinite, Number: Number, String: String, Object: Object, Array: Array, Error: Error, setTimeout: setTimeout };
  vm.createContext(sb);
  vm.runInContext(SRC, sb, { filename: 'auth-client.js' });
  return sb.window.GisClient;
}

const ADMIN_ACCESS = {
  email: 'owner@example.com', name: '레이', role: 'admin', status: 'active', plan: 'active',
  allowed: true, is_admin: true, unlimited: true, days_left: 0,
  label: '정식 사용', message: '정식 사용 중이에요 — 기간 제한이 없어요.'
};
const TRIAL_ACCESS = {
  email: 'guest@example.com', name: '게스트', role: 'user', status: 'trial', plan: 'trial',
  allowed: true, is_admin: false, unlimited: false, days_left: 3, trial_ends_at: '2026-12-04',
  label: '무료체험 3일 남음', message: '무료체험 중이에요 — 2026-12-04까지 3일 남았어요.'
};
const EXPIRED_ACCESS = Object.assign({}, TRIAL_ACCESS, { status: 'expired', allowed: false, days_left: 0,
  label: '무료체험 종료', message: '무료체험이 끝났어요 — 계속 쓰려면 관리자 승인이 필요해요.' });
const BLOCKED_ACCESS = Object.assign({}, TRIAL_ACCESS, { status: 'blocked', allowed: false,
  label: '이용 정지', message: '이용이 정지됐어요 — 관리자에게 문의해 주세요.' });

async function main() {
  console.log('1) 서버 access → 화면 판정(state)');
  const G = load(makeWin());
  let v = G.state(ADMIN_ACCESS);
  ok(v.tone === 'admin' && v.isAdmin === true && v.canApprove === true, '관리자 → tone admin · 승인 패널 가능');
  ok(v.dataScope === 'all', '관리자 → dataScope all(포털 전체)');
  ok(v.badge === '관리자', '관리자 배지');
  v = G.state(TRIAL_ACCESS);
  ok(v.tone === 'trial' && v.dataScope === 'none' && v.canApprove === false, '체험 → 로그인은 됐지만 데이터 화면은 아직 안 열림');
  ok(v.badge === '무료체험 3일 남음' && v.daysLeft === 3, '체험 배지 = 서버 라벨(D-day) 그대로');
  ok(/2026-12-04/.test(G.notice(v)), '체험 안내 문구는 서버가 준 것을 쓴다');
  v = G.state(EXPIRED_ACCESS);
  ok(v.tone === 'expired' && v.dataScope === 'locked', '체험 만료 → 잠금');
  ok(/끝났어요/.test(G.notice(v)), '만료 안내 문구');
  v = G.state(BLOCKED_ACCESS);
  ok(v.tone === 'blocked' && v.dataScope === 'locked', '정지 → 잠금');
  v = G.state(null);
  ok(v.tone === 'none' && v.dataScope === 'locked' && v.allowed === false, '권한 없음 → 잠금');
  v = G.state({ status: 'active', allowed: true, is_admin: false, label: '정식 사용' });
  ok(v.dataScope === 'none', '정식(비관리자)도 포털 데이터는 아직 안 열린다(사용자별 분리 전)');

  console.log('2) 세션 저장 — 이 기기에는 화면 값만 남긴다');
  const w2 = makeWin();
  const G2 = load(w2);
  G2.setUrl('https://script.google.com/macros/s/AAAA/exec');
  ok(G2.url() === 'https://script.google.com/macros/s/AAAA/exec', '서버 주소 저장·읽기');
  G2.saveSession('v1.payload.sig', TRIAL_ACCESS);
  ok(G2.session() === 'v1.payload.sig', '세션 토큰 저장(portal_session)');
  const saved = w2._store['portal_access'] || '';
  ok(saved.length > 0 && saved.indexOf('guest@example.com') < 0 && saved.indexOf('게스트') < 0,
    '이 기기 권한 기록에 이메일·이름을 남기지 않는다');
  const c = G2.cached();
  ok(c && c.tone === 'trial' && c.daysLeft === 3 && c.badge === '무료체험 3일 남음', '캐시에서 배지를 다시 그릴 수 있다');
  G2.clearSession();
  ok(G2.session() === '' && G2.cached() === null, '로그아웃하면 세션·캐시가 함께 지워진다');

  console.log('3) 열쇠 없는 세 문 — text/plain POST(사전 요청 없음)');
  const w3 = makeWin({ ok: true, gis: { ready: false, reason: 'client_id_missing', message: '설정 필요' }, trial_days: 3, session_hours: 12 });
  const G3 = load(w3);
  let cfg = await G3.config('https://script.google.com/macros/s/AAAA/exec');
  ok(w3.calls[0].body.action === 'auth_config' && !('key' in w3.calls[0].body), 'auth_config — 키 없이 부른다');
  ok(w3.calls[0].opts.headers['Content-Type'] === 'text/plain', 'GAS 와 같은 방식(text/plain)');
  ok(G3.gis(cfg).ready === false && G3.gis(cfg).reason === 'client_id_missing', '준비 안 됐으면 ready=false');
  ok(G3.gis(cfg).trialDays === 3 && G3.gis(cfg).sessionHours === 12, '체험 3일 · 세션 12시간을 읽는다');
  w3.reply = { ok: false, code: 'invalid_token', error: '확인 실패' };
  const bad = await G3.login('https://script.google.com/macros/s/AAAA/exec', 'eyJ.a.b');
  ok(w3.calls[1].body.action === 'gis_login' && w3.calls[1].body.credential === 'eyJ.a.b', 'gis_login — credential 을 그대로 보낸다');
  ok(bad.code === 'invalid_token', '실패 코드를 그대로 화면에 돌려준다');
  w3.reply = { ok: true, access: TRIAL_ACCESS };
  await G3.check('https://script.google.com/macros/s/AAAA/exec', 'v1.p.s');
  ok(w3.calls[2].body.action === 'gis_session' && w3.calls[2].body.token === 'v1.p.s', 'gis_session — 토큰을 보낸다');
  let threw = '';
  try { await G3.post('', { action: 'ping' }); } catch (e) { threw = e.code; }
  ok(threw === 'noconfig', '주소가 없으면 noconfig');

  console.log('4) GIS 버튼 — 클라이언트 ID 는 서버가 준 값만');
  const w4 = makeWin();
  const G4 = load(w4);
  const el = { id: 'gsi-btn', textContent: '' };
  let got = null;
  let r = G4.render(el, { gis: { ready: false, message: '설정 필요' } }, (c2) => { got = c2; });
  ok(r.ok === false && r.code === 'setup_required', '준비 안 됐으면 버튼을 그리지 않고 안내');
  ok(w4.google === undefined && got === null, '구글 스크립트를 건드리지 않는다');
  let initArg = null, btnArg = null;
  w4.google = { accounts: { id: {
    initialize: (o) => { initArg = o; },
    renderButton: (e2, o2) => { btnArg = { e2: e2, o2: o2 }; }
  } } };
  r = G4.render(el, { gis: { ready: true, client_id: 'cid-from-server' } }, (c2) => { got = c2; });
  ok(r.ok === true, '준비됐으면 버튼을 그린다');
  ok(initArg && initArg.client_id === 'cid-from-server', 'client_id 는 auth_config 가 준 값');
  ok(btnArg && btnArg.e2 === el && btnArg.o2.locale === 'ko', '한국어 버튼을 그 자리에');
  initArg.callback({ credential: 'eyJ.google.token' });
  ok(got === 'eyJ.google.token', 'ID 토큰이 콜백으로 넘어온다');
  initArg.callback({});
  ok(got === '', '토큰이 없으면 빈 값(화면이 안내)');
  const w5 = makeWin();
  const G5 = load(w5);
  r = G5.render(el, { gis: { ready: true, client_id: 'x' } }, () => {});
  ok(r.ok === false && r.code === 'gis_unavailable', '구글 스크립트가 없으면 gis_unavailable(예전 키 길은 살아 있다)');

  console.log('5) 포털(index.html) 배선');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok(/<script src="https:\/\/accounts\.google\.com\/gsi\/client"[^>]*>/.test(html), 'gsi/client 스크립트를 불러온다');
  ok(/<script src="auth-client\.js\?v=\d+"><\/script>/.test(html), 'auth-client.js 를 포털보다 먼저 불러온다');
  ['login-gate', 'gsi-btn', 'gate-key', 'gate-url', 'auth-lock', 'auth-users-wrap', 'auth-users-list', 'access-chip']
    .forEach(id => ok(new RegExp('id="' + id + '"').test(html), `#${id} 요소 있음`));
  ok(/<details class="gate-key" id="gate-key">/.test(html), "관리자 키는 '접힌 토글'(details) — 폴백");
  ok(/id="gate-url"[^>]*onchange="gateAuthConfig\(\)"/.test(html), '주소를 넣고 Enter/포커스 아웃하면 바로 설정을 읽는다');
  ok(/body\.key = PORTAL_KEY/.test(html) && /body\.session = PORTAL_SESSION/.test(html), '키가 있으면 키, 없으면 세션으로 보낸다');
  ok(!/action: action, key: PORTAL_KEY/.test(html), '예전처럼 세션 없는 요청에 키를 박아 넣지 않는다(둘 중 하나)');
  ok(/function serverConfigured\(\)\{ return !!\(PORTAL_URL && \(PORTAL_KEY \|\| PORTAL_SESSION\)\)/.test(html),
    '연결 판정 = 주소 + (키 또는 세션)');
  ok(/window\.GisClient\.config\(/.test(html) && /window\.GisClient\.login\(/.test(html) && /window\.GisClient\.check\(/.test(html),
    '설정·로그인·세션 확인을 모두 auth-client 로 한다(한 곳)');
  ok(!/google\.accounts\.id\.initialize/.test(html), 'GIS 초기화는 auth-client.js 한 곳에만 있다');
  ok(/code === 'expired' \|\| .*code === 'blocked'/.test(html) || /d\.code === 'expired' \|\| d\.code === 'blocked'/.test(html),
    '정지·만료 응답을 화면에 바로 반영한다');
  ok(/auth_users_list/.test(html) && /auth_user_set/.test(html), '관리자 회원 승인 패널이 두 액션을 쓴다');
  ok(/GisClient\.cached\(\)/.test(html), '앱을 열 때 마지막 권한으로 배지를 먼저 그린다');
  ok(!/apps\.googleusercontent\.com/.test(html), '클라이언트 ID 모양의 값이 마크업·코드에 없다');
  ok(!/AUTH_ADMIN_EMAILS\s*=/.test(html), '관리자 이메일을 코드에 두지 않는다');

  console.log('6) 회의실(room/) 배선');
  const rHtml = fs.readFileSync(path.join(ROOM, 'index.html'), 'utf8');
  const rJs = fs.readFileSync(path.join(ROOM, 'app.js'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOM, 'sw.js'), 'utf8');
  ok(rHtml.indexOf('accounts.google.com/gsi/client') > 0, '회의실도 gsi/client 스크립트를 불러온다');
  ok(/<script src="\.\.\/auth-client\.js\?v=\d+"><\/script>/.test(rHtml), '포털과 같은 auth-client.js 를 쓴다');
  ['gsi-btn', 'g-msg', 'kfall', 'lock', 'lock-msg', 'lock-recheck', 'acc'].forEach(id =>
    ok(new RegExp('id="' + id + '"').test(rHtml), `#${id} 요소 있음`));
  ok(/<details class="kfall" id="kfall">/.test(rHtml), '관리자 키는 접힌 토글');
  ok(!/onclick=/.test(rHtml), '인라인 onclick 없음(회의실 규칙)');
  ok(/payload\.session = serverSession\(\)/.test(rJs), '회의실도 세션으로 보낸다(키가 없을 때)');
  ok(/function accessOk\(\)/.test(rJs) && /if\(!accessOk\(\)\)/.test(rJs), '권한이 없으면 데이터를 부르지 않는다(폴링 포함)');
  ok(/code === 'trial_limited' \|\| d\.code === 'session_scope'/.test(rJs), '서버의 범위 거절을 화면 오류로 바꾼다');
  ok(/room-v11/.test(sw), 'Service Worker 캐시 버전을 올렸다(예전 화면 방지 — v11 · 2026-12-03 원 요청자 칩)');

  console.log('7) 가짜 브라우저에서 실제로 돌려 보기 — 로그인 문 → 구글 로그인 → 포털 열림');
  const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const SCRIPT = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n;\n');
  const URL_OK = 'https://script.google.com/macros/s/AKfycbTESTTESTTEST1234/exec';

  function device(reply, seed) {
    const store = new Map(Object.entries(seed || {}));
    const cls = () => { const s = new Set(); return { add: v => s.add(v), remove: v => s.delete(v),
      toggle: (v, on) => { if (on === undefined ? s.has(v) : !on) s.delete(v); else s.add(v); }, contains: v => s.has(v) }; };
    const els = {};
    const mkEl = () => ({ value: '', textContent: '', innerHTML: '', placeholder: '', hidden: false, title: '', className: '',
      style: {}, dataset: {}, classList: cls(), appendChild() {}, focus() {}, setAttribute() {},
      getAttribute() { return null; }, scrollIntoView() {}, onclick: null, addEventListener() {} });
    const el = id => els[id] || (els[id] = mkEl());
    const calls = [];
    const win = {
      localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
      addEventListener() {}, open() {},
      setTimeout: (fn) => setTimeout(fn, 1),
      fetch: (u, opts) => { const body = JSON.parse(opts.body); calls.push({ u: u, body: body });
        return Promise.resolve({ json: () => Promise.resolve(reply(body)) }); },
      document: { getElementById: el, querySelectorAll: () => [], querySelector: () => null, createElement: mkEl,
        addEventListener() {}, activeElement: null, head: { appendChild() {} } }
    };
    win.google = { accounts: { id: {
      initialize: (o) => { win.__gisInit = o; },
      renderButton: () => { win.__gisBtn = true; }
    } } };
    win.window = win;
    const sb = { window: win, document: win.document, localStorage: win.localStorage, console: console, Promise: Promise,
      JSON: JSON, Date: Date, Math: Math, isFinite: isFinite, Number: Number, String: String, Object: Object,
      Array: Array, Error: Error, setTimeout: setTimeout, clearTimeout: clearTimeout, fetch: win.fetch,
      alert: () => {}, confirm: () => true, prompt: () => '', URLSearchParams: URLSearchParams };
    vm.createContext(sb);
    vm.runInContext(SRC, sb, { filename: 'auth-client.js' });
    vm.runInContext(SCRIPT, sb, { filename: 'index.html' });
    return { sb: sb, els: el, store: store, calls: calls, win: win, run: (c) => vm.runInContext(c, sb) };
  }

  // ① 관리자 — 로그인 문 → 구글 버튼 → 세션 저장 → 포털 열림
  let D = device((body) => {
    if (body.action === 'auth_config') return { ok: true, gis: { ready: true, client_id: 'cid.apps.googleusercontent.com' }, trial_days: 3, session_hours: 12 };
    if (body.action === 'gis_login') return { ok: true, token: 'v1.admin.sig', exp: '2026-12-01T12:00:00Z', access: ADMIN_ACCESS };
    if (body.action === 'gis_session') return { ok: true, email: 'owner@example.com', access: ADMIN_ACCESS };
    return { ok: false, error: '시험용 응답 없음' };
  });
  await new Promise(r => setTimeout(r, 30));
  ok(D.els('login-gate').classList.contains('on'), '설정이 없으면 앱을 열자 로그인 문이 뜬다');
  D.els('gate-url').value = URL_OK;
  await D.run('gateAuthConfig()');
  ok(D.calls.some(c => c.body.action === 'auth_config' && !c.body.key), '주소를 넣으면 열쇠 없이 auth_config 를 부른다');
  ok(D.win.google && typeof D.win.google.accounts.id.initialize === 'function', 'auth_config 가 준비되면 GIS 버튼을 그린다');
  ok(D.win.__gisBtn === true && D.win.__gisInit && D.win.__gisInit.client_id === 'cid.apps.googleusercontent.com', '클라이언트 ID 는 서버가 준 값으로 초기화');
  await D.run("gateCredential('eyJ.google.token','')");
  ok(D.store.get('portal_session') === 'v1.admin.sig', '로그인 후 세션을 이 기기에만 둔다');
  ok(!D.els('auth-lock').classList.contains('on'), '관리자는 잠금 화면 없이 바로 들어간다');
  ok(D.els('access-chip').hidden === false && /관리자/.test(D.els('access-chip').textContent), '상단에 관리자 배지');
  ok(/acc-chip admin/.test(D.els('access-chip').className), '배지 색·문구가 관리자 상태(tone=admin)');
  ok(D.calls.filter(c => c.body.action !== 'auth_config' && c.body.action !== 'gis_login').every(c => c.body.session && !c.body.key),
    '이후 데이터 요청은 키가 아니라 세션으로 나간다');
  ok(D.els('login-gate').classList.contains('on') === false, '로그인 성공하면 문을 닫는다');
  D.run('openSettings()');
  ok(D.els('auth-users-wrap').hidden === false, '관리자에게는 ⚙️ 설정 안에 승인 패널이 보인다');
  ok(D.calls.some(c => c.body.action === 'auth_users_list' && c.body.session === 'v1.admin.sig'), '승인 패널이 세션으로 명단을 읽는다');

  // ② 체험 계정 — 들어오지만 데이터 화면은 잠금 + D-day 안내
  D = device((body) => {
    if (body.action === 'auth_config') return { ok: true, gis: { ready: true, client_id: 'cid.apps.googleusercontent.com' } };
    if (body.action === 'gis_login') return { ok: true, token: 'v1.trial.sig', access: TRIAL_ACCESS };
    if (body.action === 'gis_session') return { ok: true, access: TRIAL_ACCESS };
    return { ok: false, code: 'trial_limited', error: '아직 열리지 않은 화면이에요', access: TRIAL_ACCESS };
  }, { portal_server_url: URL_OK, portal_session: 'v1.trial.sig' });
  await new Promise(r => setTimeout(r, 40));
  ok(D.els('auth-lock').classList.contains('on'), '체험 계정은 안내(잠금) 화면을 본다');
  ok(/무료체험 3일 남음/.test(D.els('lock-title').textContent), '남은 날(D-day)을 제목에 그린다');
  ok(/관리자만 볼 수 있어요/.test(D.els('lock-msg').textContent), '왜 안 열리는지 안내한다');
  ok(D.els('access-chip').hidden === false && /3일 남음/.test(D.els('access-chip').textContent), '상단 배지에도 D-day');
  ok(/acc-chip trial/.test(D.els('access-chip').className), '체험 배지는 trial 색(관리자와 구분)');
  D.run('openSettings()');
  ok(D.els('auth-users-wrap').hidden === true, '체험 계정이 ⚙️ 설정을 열어도 승인 패널은 숨는다');

  // ③ 정지 계정 — 잠금 화면
  D = device((body) => {
    if (body.action === 'gis_session') return { ok: true, access: BLOCKED_ACCESS };
    return { ok: false, code: 'blocked', error: BLOCKED_ACCESS.message, access: BLOCKED_ACCESS };
  }, { portal_server_url: URL_OK, portal_session: 'v1.blocked.sig' });
  await new Promise(r => setTimeout(r, 40));
  ok(D.els('auth-lock').classList.contains('on') && /이용 정지/.test(D.els('lock-title').textContent), '정지 계정은 잠금 화면');
  ok(/정지/.test(D.els('lock-msg').textContent), '정지 안내 문구는 서버 것을 그대로');

  // ④ 64자 키가 이미 있으면 예전처럼 바로 열린다(로그인 문을 띄우지 않는다)
  D = device((body) => {
    if (body.action === 'loadMemos') return { ok: true, memos: [], rev: 1 };
    return { ok: true };
  }, { portal_server_url: URL_OK, portal_server_key: 'K'.repeat(64) });
  await new Promise(r => setTimeout(r, 40));
  ok(D.els('login-gate').classList.contains('on') === false, '키가 있으면 로그인 문을 띄우지 않는다(기존 사용자 그대로)');
  ok(D.calls.length > 0 && D.calls.every(c => c.body.key === 'K'.repeat(64) && !c.body.session), '요청은 전부 키로 나간다(세션 없음)');

  console.log(fail ? `\n🔐 로그인 화면 테스트: ${pass}건 통과, ${fail}건 실패` : `🔐 로그인 화면 테스트: ${pass}건 통과, ${fail}건 실패`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.log('  ❌ 시험 중 예외:', e && e.message); process.exit(1); });
