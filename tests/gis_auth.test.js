// 🔐 GisAuth.gs 단위 시험 — 구글 ID 토큰 판정 · 3일 체험 · 관리자 승인 · 서명 세션
//  서버(Code.gs)와 **같은 모듈**을 그대로 올려서 본다(tests/lib/load_gis.js). 네트워크·드라이브는 쓰지 않는다.
const { load, hmac } = require('./lib/load_gis.js');
const G = load();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };

const CID = '1234567890-abc.apps.googleusercontent.com';
const SECRET = 's'.repeat(48);
const T0 = Date.parse('2026-12-01T04:00:00Z');          // 2026-12-01 13:00 (한국)
const DAY = 86400000, HOUR = 3600000;
const iso = ms => new Date(ms).toISOString();
const mk = over => G.create(Object.assign({
  clientId: CID, sessionSecret: SECRET, adminEmails: ['Owner@Example.com', '  Extra@Example.com '],
  trialDays: 3, now: () => T0, hmac
}, over || {}));
const info = over => Object.assign({
  email: 'Guest@Example.com', email_verified: true, aud: CID, iss: 'https://accounts.google.com',
  exp: Math.floor(T0 / 1000) + 3600, iat: Math.floor(T0 / 1000), sub: 'g-1001',
  name: '게스트', picture: 'https://example.com/p.png'
}, over || {});
const A = mk();
const ident = over => A.checkTokenInfo(info(over), T0).identity;
const user = over => {
  const i = ident(over);
  return A.newUser(i, T0);
};
const adminUser = () => A.newUser(A.checkTokenInfo(info({ email: 'owner@example.com', sub: 'g-admin' }), T0).identity, T0);

console.log('0) 모듈 기본');
ok(typeof G.create === 'function' && G.TRIAL_DAYS === 3 && G.SESSION_TTL_SEC === 12 * 3600, '공개 상수 — 체험 3일 · 세션 12시간');
ok(G.normEmail('  A@B.COM ') === 'a@b.com' && G.normEmail(null) === '', '이메일 정규화(공백·대소문자)');
ok(A.trialDays === 3 && A.sessionTtlSec === 12 * 3600, '인스턴스가 체험일·세션 수명을 들고 있다');
ok(A.adminEmails.join(',') === 'owner@example.com,extra@example.com', '관리자 목록 — 정규화·중복 제거');
ok(A.isAdmin(' OWNER@Example.COM ') === true && A.isAdmin('guest@example.com') === false, '관리자 판정(대소문자·공백 무시)');

console.log('1) 준비 상태 — 클라이언트 ID 가 없으면 GIS 는 조용히 닫힌다');
let r = A.ready(); ok(r.ok === true, '설정되면 ready');
r = mk({ clientId: '' }).ready();
ok(r.ok === false && r.code === 'setup_required' && r.reason === 'client_id_missing', '클라이언트 ID 없음 → setup_required·client_id_missing');
ok(/설정되지 않았어요/.test(r.message), '안내 문구가 한국어로 나온다');
r = mk({ clientId: '   ' }).ready(); ok(r.ok === false && r.reason === 'client_id_missing', '공백만 있는 클라이언트 ID 도 미설정');
r = mk({ hmac: null }).ready(); ok(r.ok === false && r.reason === 'hmac_missing', '서명 도구가 없으면 ready 아님');
r = mk({ clientId: '' }).sessionReady(); ok(r.ok === true, '세션은 클라이언트 ID 없이도 확인 가능(설정을 잠깐 빼도 로그인 유지)');
r = mk({ sessionSecret: '' }).sessionReady();
ok(r.ok === false && r.reason === 'session_secret_missing', '세션 서명 키 없음 → session_secret_missing');
ok(mk({ sessionSecret: 'short' }).sessionReady().ok === false, '32자 미만 서명 키 거절');

console.log('2) 구글 ID 토큰 판정 — email_verified · aud · iss · exp · sub');
let c = A.checkTokenInfo(info(), T0);
ok(c.ok === true && c.identity.email === 'guest@example.com', '정상 토큰 통과 · 이메일 소문자 정규화');
ok(c.identity.sub === 'g-1001' && c.identity.name === '게스트' && c.identity.aud === CID, 'sub·name·aud 실림');
ok(c.identity.exp === iso(Math.floor(T0 / 1000) * 1000 + 3600000), 'exp 를 ISO 로 돌려준다');
ok(c.identity.iat === iso(Math.floor(T0 / 1000) * 1000), 'iat 도 ISO');
ok(A.checkTokenInfo(info({ email_verified: 'true' }), T0).ok === true, "email_verified 가 문자열 'true' 여도 통과(구글 응답 모양)");
r = A.checkTokenInfo(info({ email_verified: false }), T0);
ok(r.ok === false && r.code === 'email_unverified', 'email_verified=false 거절');
r = A.checkTokenInfo(info({ email_verified: undefined }), T0); ok(r.ok === false && r.code === 'email_unverified', 'email_verified 없음 거절');
r = A.checkTokenInfo(info({ email: '' }), T0); ok(r.ok === false && r.code === 'email_missing', '이메일 없음 거절');
r = A.checkTokenInfo(info({ email: undefined }), T0); ok(r.ok === false && r.code === 'email_missing', '이메일 undefined 거절');
for (const bad of ['a b@example.com', '<x>@example.com', 'no-at-sign', 'a@b', 'a@@b.com', 'a@b..com']) {
  r = A.checkTokenInfo(info({ email: bad }), T0);
  ok(r.ok === false && r.code === 'email_invalid', '이상한 이메일 거절: ' + bad);
}
r = A.checkTokenInfo(info({ email: 'a'.repeat(150) + '@example.com' }), T0); ok(r.ok === false && r.code === 'email_invalid', '너무 긴 이메일 거절');
r = A.checkTokenInfo(info({ aud: 'someone-else.apps.googleusercontent.com' }), T0);
ok(r.ok === false && r.code === 'aud_mismatch', '다른 앱(aud) 토큰 거절');
ok(A.checkTokenInfo(info({ aud: ['x', CID] }), T0).ok === true, 'aud 가 배열이고 내 ID 가 들어 있으면 통과');
ok(A.checkTokenInfo(info({ aud: ['x', 'y'] }), T0).ok === false, 'aud 배열에 내 ID 없으면 거절');
ok(A.checkTokenInfo(info({ iss: 'accounts.google.com' }), T0).ok === true, 'iss 짧은 모양도 통과');
ok(A.checkTokenInfo(info({ iss: 'https://evil.example.com' }), T0).ok === false, '다른 발급자 거절');
ok(A.checkTokenInfo(info({ iss: undefined }), T0).code === 'issuer_mismatch', 'iss 없음 거절');
r = A.checkTokenInfo(info({ exp: Math.floor((T0 - 3600000) / 1000) }), T0);
ok(r.ok === false && r.code === 'token_expired', '만료된 토큰 거절');
ok(A.checkTokenInfo(info({ exp: Math.floor(T0 / 1000) }), T0).ok === true, 'exp 가 지금이어도 2분 여유(시계 오차) 안이면 통과');
ok(A.checkTokenInfo(info({ exp: Math.floor((T0 - 121000) / 1000) }), T0).ok === false, '여유(120초)를 넘긴 만료는 거절');
ok(A.checkTokenInfo(info({ exp: undefined }), T0).code === 'bad_token', 'exp 없음 → bad_token');
ok(A.checkTokenInfo(info({ exp: 'abc' }), T0).code === 'bad_token', 'exp 문자열 → bad_token');
ok(A.checkTokenInfo(info({ sub: '' }), T0).code === 'sub_missing', 'sub 없음 거절');
ok(A.checkTokenInfo(info({ sub: undefined }), T0).code === 'sub_missing', 'sub undefined 거절');
ok(A.checkTokenInfo(null, T0).code === 'bad_token' && A.checkTokenInfo('x', T0).code === 'bad_token', '응답이 객체가 아니면 거절');
ok(A.checkTokenInfo([], T0).code === 'bad_token', '배열 응답 거절');
ok(mk({ clientId: '' }).checkTokenInfo(info(), T0).code === 'setup_required', '클라이언트 ID 없으면 판정 자체를 열지 않는다');
ok(A.checkTokenInfo(info({ name: 'x'.repeat(200), picture: 'p'.repeat(500) }), T0).identity.name.length === 80, '이름 80자로 자름');
ok(A.checkTokenInfo(info({ name: 'x'.repeat(200), picture: 'p'.repeat(500) }), T0).identity.picture.length === 300, '사진 주소 300자로 자름');

console.log('3) 첫 로그인 — 3일 체험 / 관리자 정식');
let u = user();
ok(u.status === 'trial' && u.role === 'user', '일반 계정 첫 로그인 → trial·user');
ok(u.created_at === iso(T0) && u.trial_ends_at === iso(T0 + 3 * DAY), 'created_at·trial_ends_at = 3일 뒤');
ok(u.unlimited === false && u.sub === 'g-1001' && u.login_count === 1 && u.last_login_at === iso(T0), 'sub·로그인 횟수·마지막 로그인');
let au = adminUser();
ok(au.status === 'active' && au.role === 'admin' && au.unlimited === true && au.trial_ends_at === '', '관리자는 처음부터 정式·무제한(trial_ends_at 없음)');
let res = A.resolveLogin(null, ident(), T0);
ok(res.ok === true && res.isNew === true && res.access.status === 'trial' && res.access.daysLeft === 3 && res.access.allowed, 'resolveLogin — 신규 체험 3일');
res = A.resolveLogin(u, ident({ name: '새이름' }), T0 + 1000);
ok(res.isNew === false && res.user.name === '새이름' && res.user.login_count === 2, '다시 로그인 — 이름·횟수·시각만 갱신');
ok(res.user.trial_ends_at === u.trial_ends_at && res.access.status === 'trial', '다시 로그인해도 체험 종료일은 그대로');
const blocked = A.setPlan(u, { plan: 'blocked', note: '테스트' }, T0).user;
ok(A.resolveLogin(blocked, ident(), T0 + 1000).access.status === 'blocked', '정지된 계정은 로그인해도 정지');
ok(A.resolveLogin(u, null, T0).code === 'bad_identity', '신원 없는 로그인 거절');
ok(A.resolveLogin(u, { email: '' }, T0).code === 'bad_identity', '이메일 없는 신원 거절');
ok(A.newUser({ email: 'X@Example.com', sub: 'g-9' }, T0).email === 'x@example.com', '새 사용자 이메일도 정규화');
ok(A.newUser(A.checkTokenInfo(info({ email: 'EXTRA@example.com' }), T0).identity, T0).status === 'active', '추가 관리자(속성)도 정식으로 시작');

console.log('4) 체험 만료 판정');
const at = (u2, t) => A.judge(u2, t);
ok(at(u, T0).daysLeft === 3 && at(u, T0).status === 'trial', '시작 직후 3일');
ok(at(u, T0 + 1 * DAY + 1).daysLeft === 2, '하루 지나면 2일 남음(올림)');
ok(at(u, T0 + 3 * DAY - 1).status === 'trial' && at(u, T0 + 3 * DAY - 1).daysLeft === 1, '만료 1ms 전에는 아직 체험');
r = at(u, T0 + 3 * DAY);
ok(r.status === 'expired' && r.expired === true && r.allowed === false, '정확히 만료 시각 → expired');
ok(/무료체험이 끝났어요/.test(A.describe(r).message), '체험 종료 안내 문구');
ok(at(u, T0 + 30 * DAY).status === 'expired', '한참 지나도 expired');
ok(at({ email: 'x@example.com', status: 'trial', trial_ends_at: '' }, T0).status === 'expired', '만료일이 없으면 만료(무기한 체험 방지)');
ok(at({ email: 'x@example.com', status: 'trial', trial_ends_at: 'garbage' }, T0).status === 'expired', '깨진 만료일도 만료로 본다');
r = A.setPlan(u, { plan: 'active', until: '2026-12-20' }, T0).user;
ok(at(r, T0).status === 'active' && at(r, T0).unlimited === false, '정식(기간 한정) 판정');
ok(at(r, T0).daysLeft === 20, '남은 날짜 계산(12/1 13:00 → 12/20 종일 = 20일 올림)');
ok(at(r, T0 + 20 * DAY).status === 'expired' && at(r, T0 + 20 * DAY).plan === 'active', '정식 기간이 끝나면 expired(plan 은 active 로 남아 문구가 다르다)');
ok(/이용 기간이 끝났어요/.test(A.describe(at(r, T0 + 20 * DAY)).message), '기간 종료 안내 문구는 체험 종료와 다르다');
r = A.setPlan(user(), { plan: 'active' }, T0).user;
ok(at(r, T0 + 3650 * DAY).status === 'active' && at(r, T0 + 3650 * DAY).unlimited === true, '정식(무제한)은 10년 뒤에도 active');
ok(at({ email: 'x@example.com', status: 'blocked', trial_ends_at: iso(T0 + 3 * DAY) }, T0).status === 'blocked', '정지 판정');
ok(at({ email: 'x@example.com', status: 'blocked' }, T0).allowed === false, '정지는 allowed=false');
ok(at(null, T0).status === 'none' && at(null, T0).allowed === false, '명단에 없으면 none');
ok(at({ email: 'owner@example.com', status: 'blocked', trial_ends_at: '' }, T0).status === 'active', '관리자는 정지 처리돼 있어도 항상 정식');
ok(at({ email: 'owner@example.com' }, T0).unlimited === true, '관리자 무제한');
ok(at({ email: 'x@example.com', status: 'active', unlimited: true, active_until: iso(T0 - DAY) }, T0).status === 'active', 'unlimited 가 켜져 있으면 기간은 무시');

console.log('5) 관리자 승인 — 정식 · 체험 연장 · 정지');
r = A.setPlan(au, { plan: 'blocked' }, T0);
ok(r.ok === false && r.code === 'admin_immutable', '관리자 계정은 바꿀 수 없다');
ok(A.setPlan(null, { plan: 'active' }, T0).code === 'not_found', '없는 사용자 승인 거절');
ok(A.setPlan(undefined, { plan: 'active' }, T0).code === 'not_found', 'undefined 사용자 거절');
ok(A.setPlan(user(), { plan: 'vip' }, T0).code === 'bad_plan', '모르는 plan 거절');
ok(A.setPlan(user(), {}, T0).code === 'bad_plan', 'plan 없음 거절');
r = A.setPlan(user(), { plan: 'active', until: '2026-12-15', note: '결제 확인', by: 'portal' }, T0);
ok(r.ok === true && r.user.status === 'active' && r.user.unlimited === false, '날짜로 정식 승인');
ok(r.user.active_until === '2026-12-15T23:59:59+09:00', '날짜만 주면 그날 23:59:59(한국)까지');
ok(r.user.note === '결제 확인' && r.user.updated_by === 'portal', '메모·처리자 기록');
ok(r.access.status === 'active' && r.access.daysLeft === 15, '승인 직후 권한 판정 15일(12/1 13:00 → 12/15 종일)');
r = A.setPlan(user(), { plan: 'active', until: '2026-12-15T18:00:00+09:00' }, T0);
ok(r.ok === true && r.user.active_until === '2026-12-15T09:00:00.000Z', 'ISO 시각(18:00+09:00)은 UTC 로 저장');
ok(A.setPlan(user(), { plan: 'active', until: '2026-11-01' }, T0).code === 'until_past', '지난 날짜로는 승인 불가');
ok(A.setPlan(user(), { plan: 'active', until: iso(T0 - DAY) }, T0).code === 'until_past', '이미 지난 ISO 시각 거절');
ok(A.setPlan(user(), { plan: 'active', until: 'tomorrow' }, T0).code === 'bad_until', '이상한 날짜 거절');
ok(A.setPlan(user(), { plan: 'active', until: '내일' }, T0).code === 'bad_until', '한글 날짜 거절');
r = A.setPlan(user(), { plan: 'trial', days: 7 }, T0);
ok(r.ok === true && r.user.status === 'trial' && r.user.trial_ends_at === iso(T0 + 7 * DAY) && r.user.active_until === '', '체험 7일로 연장');
r = A.setPlan(user(), { plan: 'trial' }, T0); ok(r.user.trial_ends_at === iso(T0 + 3 * DAY), '체험 연장은 기본 3일');
ok(A.setPlan(user(), { plan: 'trial', days: 400 }, T0).code === 'bad_days', '체험 365일 초과 거절');
ok(A.setPlan(user(), { plan: 'trial', days: -1 }, T0).user.trial_ends_at === iso(T0 + 3 * DAY), '음수 일수는 기본값');
const beforeBlock = A.setPlan(user(), { plan: 'active', until: '2026-12-15' }, T0).user;
r = A.setPlan(beforeBlock, { plan: 'blocked', note: 'x'.repeat(300) }, T0);
ok(r.ok === true && r.user.status === 'blocked' && r.user.active_until === beforeBlock.active_until, '정지해도 승인 기간 기록은 남긴다');
ok(r.user.note.length === 200, '메모 200자 제한');
ok(r.access.status === 'blocked', '정지 직후 판정도 blocked');
const restored = A.setPlan(r.user, { plan: 'active' }, T0).user;
ok(restored.status === 'active' && restored.unlimited === true, '정지 → 무제한 정식으로 복구');

console.log('6) 세션 토큰 — 서명 · 만료 · 위조');
r = A.issueSession(user(), T0);
ok(r.ok === true && /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(r.token), '세션 발급 — v1.본문.서명(base64url)');
ok(r.exp === iso(T0 + 12 * HOUR) && r.ttl_sec === 12 * 3600, '만료 12시간');
ok(!/[+/=]/.test(r.token), '토큰에 +,/,= 가 없다(base64url)');
const tok = r.token;
let s = A.readSession(tok, T0);
ok(s.ok === true && s.email === 'guest@example.com' && s.isAdmin === false, '세션 확인 — 이메일·관리자 아님');
ok(s.exp === iso(T0 + 12 * HOUR) && s.status === 'trial', '세션에 만료·상태');
ok(A.readSession(tok, T0 + 12 * HOUR - 1000).ok === true, '만료 1초 전까지 유효');
r = A.readSession(tok, T0 + 12 * HOUR);
ok(r.ok === false && r.code === 'expired', '만료 시각 → expired');
r = A.readSession(tok + 'x', T0); ok(r.ok === false && r.code === 'bad_signature', '서명 한 글자 바꾸면 bad_signature');
const parts = tok.split('.');
const flipped = parts[1].slice(0, -1) + (parts[1].slice(-1) === 'A' ? 'B' : 'A');
r = A.readSession(parts[0] + '.' + flipped + '.' + parts[2], T0);
ok(r.ok === false && r.code === 'bad_signature', '본문(이메일) 바꾸면 bad_signature');
const other = mk({ sessionSecret: 'z'.repeat(48) });
ok(other.readSession(tok, T0).code === 'bad_signature', '다른 서명 키로는 못 읽는다');
// 공격자가 자기 키로 만든 세션 — 우리 키로는 서명이 안 맞는다
const evilPayload = Buffer.from(JSON.stringify({ v: 1, e: 'owner@example.com', s: 'active', a: 1, i: Math.floor(T0 / 1000), x: Math.floor(T0 / 1000) + 999999 })).toString('base64url');
const forged = 'v1.' + evilPayload + '.' + hmac('v1.' + evilPayload, 'attacker-secret');
r = A.readSession(forged, T0);
ok(r.ok === false && r.code === 'bad_signature', '공격자가 만든 관리자 세션 거절');
ok(A.readSession('', T0).code === 'bad_token' && A.readSession(null, T0).code === 'bad_token', '토큰 없음 거절');
ok(A.readSession('abc', T0).code === 'bad_token', '형식 아닌 토큰 거절');
ok(A.readSession('v2.' + parts[1] + '.' + parts[2], T0).code === 'bad_token', '다른 버전 거절');
ok(A.readSession('v1..' + parts[2], T0).code === 'bad_token', '빈 본문 거절');
ok(A.readSession('v1.' + parts[1] + '.', T0).code === 'bad_token', '서명 없음 거절');
ok(mk({ sessionSecret: '' }).readSession(tok, T0).reason === 'session_secret_missing', '서명 키가 없으면 세션 확인 불가');
ok(mk({ clientId: '' }).readSession(tok, T0).ok === true, '클라이언트 ID 가 없어도 기존 세션은 확인된다');
r = A.issueSession(A.setPlan(user(), { plan: 'blocked' }, T0).user, T0);
ok(r.ok === false && r.code === 'blocked' && r.access.status === 'blocked', '정지 계정에는 세션을 만들지 않는다');
r = A.issueSession(user(), T0 + 3 * DAY + 1);
ok(r.ok === false && r.code === 'expired' && r.access.status === 'expired', '체험 만료 계정에는 세션을 만들지 않는다');
r = A.issueSession(au, T0);
const as = A.readSession(r.token, T0 + 1000);
ok(r.ok === true && as.isAdmin === true, '관리자 세션에 관리자 표시');
ok(mk({ sessionSecret: '' }).issueSession(user(), T0).reason === 'session_secret_missing', '서명 키 없으면 발급도 불가');
ok(A.issueSession(user(), T0 + 1000).token !== tok, '두 번 발급하면 서명·시각이 달라진다');

console.log('7) 화면 문구(describe) · 공개 정보(publicUser)');
let d = A.describe(A.judge(user(), T0));
ok(d.tone === 'trial' && d.label === '무료체험 3일 남음' && /2026-12-04/.test(d.message), '체험 문구 — 남은 날짜·종료일');
d = A.describe(A.judge(A.setPlan(user(), { plan: 'active' }, T0).user, T0));
ok(d.tone === 'ok' && d.label === '정식 사용' && /기간 제한이 없어요/.test(d.message), '무제한 문구');
d = A.describe(A.judge(A.setPlan(user(), { plan: 'active', until: '2026-12-15' }, T0).user, T0));
ok(d.label === '정식 사용 (15일 남음)' && /2026-12-15까지/.test(d.message), '기간 한정 문구');
d = A.describe(A.judge(A.setPlan(user(), { plan: 'blocked' }, T0).user, T0));
ok(d.tone === 'blocked' && /정지됐어요/.test(d.message), '정지 문구');
d = A.describe(A.judge(null, T0));
ok(d.tone === 'none' && /등록되지 않은 계정/.test(d.message), '미등록 문구');
d = A.describe(null);
ok(d.tone === 'none', 'describe(null) 도 안전');
let p = A.publicUser(user(), T0);
ok(p.email === 'guest@example.com' && p.status === 'trial' && p.days_left === 3 && p.is_admin === false, '공개 정보 — 이메일·상태·남은 날');
ok(p.label === '무료체험 3일 남음' && /무료체험 중이에요/.test(p.message), '공개 정보에 화면 문구 포함');
ok(!Object.prototype.hasOwnProperty.call(p, 'sub'), '공개 정보에 구글 계정 식별자(sub)는 없다');
ok(p.role === 'user' && p.unlimited === false && p.created_at === iso(T0), '역할·무제한·가입 시각');
p = A.publicUser(au, T0);
ok(p.role === 'admin' && p.is_admin === true && p.status === 'active' && p.unlimited === true, '관리자 공개 정보');
ok(A.publicUser(null, T0) === null, '없는 사용자 공개 정보는 null');
ok(A.publicUser({ email: 'x@example.com', name: 'n'.repeat(200), status: 'trial', trial_ends_at: iso(T0 + DAY) }, T0).name.length === 80, '이름 80자 제한');
ok(A.publicUser({ email: 'x@example.com', note: 'n'.repeat(500) }, T0).note.length === 200, '메모 200자 제한');

console.log('8) 경계 — 위조 방지가 실제로 걸리는지');
// 같은 토큰을 두 번 판정해도 결과가 같다(상태 없는 순수 함수)
const i1 = A.checkTokenInfo(info(), T0), i2 = A.checkTokenInfo(info(), T0);
ok(i1.ok && i2.ok && i1.identity.email === i2.identity.email, '판정은 상태가 없다(같은 입력 → 같은 결과)');
// 원본 레코드를 건드리지 않는다
const orig = user(); const copy = JSON.parse(JSON.stringify(orig));
A.judge(orig, T0 + 100 * DAY); A.setPlan(orig, { plan: 'blocked' }, T0); A.touchLogin(orig, ident(), T0);
ok(JSON.stringify(orig) === JSON.stringify(copy), '판정·승인·로그인이 원본 레코드를 바꾸지 않는다');
// 만료 판정은 '지금'에 따라 달라진다 — 저장값을 고쳐도 시간이 이긴다
const trialU = user();
ok(A.judge(trialU, T0 + 2 * DAY).status === 'trial' && A.judge(trialU, T0 + 4 * DAY).status === 'expired', '같은 레코드도 시각에 따라 체험/만료');
// 관리자 이메일은 판정에서 정규화된다
ok(A.judge({ email: ' OWNER@Example.COM ' }, T0).isAdmin === true, '관리자 판정은 이메일 정규화 후');

console.log(fail ? `\n🔐 GisAuth 테스트: ${pass}건 통과, ${fail}건 실패` : `🔐 GisAuth 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
