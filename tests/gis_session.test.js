// 🔐 구글 로그인 세션으로 여는 문(SESSION_SCOPE) — 서버 권한 범위 시험 (2026-12-01)
//  · 관리자 역할 세션 → 포털 데이터 + 회원 명단·승인
//  · 정식·체험 세션 → 'me' 범위(ping)만 · 개인 데이터는 trial_limited
//  · 정지·만료는 세션이 살아 있어도 즉시 거절
//  · 세션으로 안 열리는 문(비서 키 발급·짝짓기·세션 키 교체)은 session_scope
//  · 64자 키·비서 발신 키(kr-)는 예전 그대로(하위 호환)
const mk = require('./lib/portal_fake_server.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const S = mk(), K = S.KEY, post = S.post;
const CID = '1234567890-abc.apps.googleusercontent.com';
const ADMIN = 'owner@example.com';                        // 값은 속성으로만(공개 저장소 금지)
const DAY = 86400000;
const sec = s => Math.floor(S.sb.Date.now() / 1000) + s;
const jwt = n => 'eyJ' + n + 'x.bbb' + n + 'y.ccc' + n + 'z';
const claim = (over) => Object.assign({
  email: 'guest@example.com', email_verified: true, aud: CID,
  iss: 'https://accounts.google.com', exp: sec(86400), iat: sec(0), sub: 'g-1001', name: '게스트'
}, over || {});
const login = (tok) => post({ action: 'gis_login', credential: tok });
const authFile = () => { const r = S.ROOT.folders.find(f => f.name === '김성래포털'); return r && r.files.find(f => f.name === '포털_인증.json'); };
const store = () => JSON.parse(authFile().content || '{}');

S.props.AUTH_ADMIN_EMAILS = ADMIN;
S.props.AUTH_ALLOW_TRIAL = '1';                 // 체험 판정 시험은 예전 모드로
S.props.GOOGLE_OAUTH_CLIENT_ID = CID;

console.log('1) 세션이 없거나 틀리면 데이터 문은 그대로 잠겨 있다');
let r = post({ action: 'loadMemos', session: '' });
ok(r.ok === false && r.error === 'unauthorized', '빈 세션 → unauthorized(키 길로 떨어진다)');
r = post({ action: 'loadMemos', key: K });
ok(r.ok === true, '64자 키는 예전 그대로 메모를 읽는다');

console.log('2) 첫 로그인 — 체험 세션은 개인 데이터를 열지 않는다(개인정보)');
S.addTokeninfo(jwt(1), claim());
const guest = login(jwt(1));
ok(guest.ok === true && guest.access.status === 'trial', '게스트 체험 로그인');
r = post({ action: 'loadMemos', session: 'v1.abc.def' });
ok(r.ok === false && r.code === 'bad_signature', '위조 세션 → bad_signature(서명 확인이 먼저)');
r = post({ action: 'ping', session: guest.token });
ok(r.ok === true && r.version === S.run('SERVER_VERSION'), "'me' 범위(ping)는 체험 세션도 열린다 — 배포 확인용");
r = post({ action: 'loadMemos', session: guest.token });
ok(r.ok === false && r.code === 'trial_limited', '체험 세션 → 메모는 trial_limited(개인정보 보호)');
ok(r.access && r.access.status === 'trial' && r.access.is_admin === false, '거절에도 상태를 같이 준다(화면이 배지를 그린다)');
ok(!r.access.sub && !r.access.email === false, 'access 에 구글 식별자(sub)는 없다');
r = post({ action: 'saveMemos', session: guest.token, memos: [] });
ok(r.ok === false && r.code === 'trial_limited', '쓰기도 막힌다(saveMemos)');
r = post({ action: 'queue_list', session: guest.token });
ok(r.ok === false && r.code === 'trial_limited', '오더함도 막힌다');
r = post({ action: 'auth_users_list', session: guest.token });
ok(r.ok === false && r.code === 'trial_limited', '회원 명단은 체험 세션에 안 열린다');

console.log('3) 관리자 세션 — 포털 전체 + 회원 명단·승인');
S.addTokeninfo(jwt(2), claim({ email: ADMIN, sub: 'g-admin', name: '레이' }));
const adm = login(jwt(2));
ok(adm.ok === true && adm.access.is_admin === true, '관리자 로그인');
r = post({ action: 'loadMemos', session: adm.token });
ok(r.ok === true && Array.isArray(r.memos), '관리자 세션으로 메모 읽기');
r = post({ action: 'ping', session: adm.token });
ok(r.ok === true, '관리자 세션 ping');
r = post({ action: 'auth_users_list', session: adm.token });
ok(r.ok === true && r.count === 2 && r.users[0].is_admin === true, '관리자 세션으로 회원 명단(관리자 먼저)');
r = post({ action: 'auth_user_set', session: adm.token, email: 'guest@example.com', plan: 'active', until: '2026-12-31', note: '세션 승인' });
ok(r.ok === true && r.user.status === 'active' && r.user.active_until === '2026-12-31', '관리자 세션으로 정식 승인');
ok(store().users['guest@example.com'].updated_by === ADMIN, '누가 승인했는지 구글 계정 이메일을 남긴다(응답엔 없음)');
ok(JSON.stringify(r).indexOf(ADMIN) < 0, '응답에 승인자 이메일을 싣지 않는다');
r = post({ action: 'auth_user_set', session: adm.token, email: ADMIN, plan: 'blocked' });
ok(r.ok === false && r.code === 'admin_immutable', '관리자 계정은 세션으로도 못 건드린다');
r = post({ action: 'loadMemos', session: guest.token });
ok(r.ok === false && r.code === 'trial_limited', '정식 승인돼도 관리자가 아니면 개인 데이터는 아직 안 열린다(사용자별 분리 전)');

console.log('4) 세션으로 절대 안 열리는 문 — 64자 키(사람)만');
['agent_key_mint', 'agent_key_list', 'agent_key_revoke', 'pair_code', 'webhook_set', 'auth_session_reset'].forEach(a => {
  const x = post({ action: a, session: adm.token });
  ok(x.ok === false && x.code === 'session_scope', `${a} → session_scope(비서 키·세션 관리·열쇠 관리)`);
});
ok(post({ action: 'agent_key_list', key: K }).ok === true, '같은 액션도 64자 키로는 그대로 열린다');
// 열쇠 없는 세 문(auth_config·gis_login·gis_session)은 세션 유무와 무관하게 제 문으로 간다(위에서 먼저 가른다).
ok(post({ action: 'auth_config', session: adm.token }).ok === true, 'auth_config 는 세션이 와도 설정을 돌려준다(공개 값)');

console.log('5) 정지·만료는 세션이 살아 있어도 즉시 거절');
r = post({ action: 'auth_user_set', key: K, email: 'guest@example.com', plan: 'blocked', note: '환불' });
ok(r.ok === true && r.user.status === 'blocked', '관리자가 정지');
r = post({ action: 'loadMemos', session: guest.token });
ok(r.ok === false && r.code === 'blocked' && r.access.status === 'blocked', '살아 있던 세션도 정지 즉시 막힌다');
ok(/정지/.test(r.error), '화면에 그릴 안내 문구도 같이 준다');
r = post({ action: 'auth_user_set', key: K, email: 'guest@example.com', plan: 'trial', days: 3 });
ok(r.ok === true && r.user.status === 'trial', '체험 3일로 다시 열기');
r = post({ action: 'loadMemos', session: guest.token });
ok(r.ok === false && r.code === 'trial_limited', '다시 체험으로 돌리면 개인 데이터는 다시 잠긴다');
S.tick(4 * DAY);
r = post({ action: 'loadMemos', session: guest.token });
ok(r.ok === false && r.code === 'expired', '체험 기간이 지나면 같은 세션도 expired');
r = post({ action: 'ping', session: guest.token });
ok(r.ok === false && r.code === 'expired', "만료는 'me' 범위도 거절한다");

console.log('6) 키와 세션이 같이 오면 키가 이긴다(예전 길 우선)');
S.addTokeninfo(jwt(3), claim({ email: 'other@example.com', sub: 'g-3' }));
const other = login(jwt(3));
r = post({ action: 'loadMemos', key: K, session: other.token });
ok(r.ok === true, '유효한 키 + 남의 세션 → 키(사람 전체)로 처리');
r = post({ action: 'loadMemos', key: 'wrong-key', session: adm.token });
ok(r.ok === false && r.error === 'unauthorized', '틀린 키 + 관리자 세션 → 키가 이겨 unauthorized(세션으로 승격되지 않는다)');
console.log('7) 기존 길 보존 — 비서 발신 키(kr-)·관리 액션');
const minted = post({ action: 'agent_key_mint', key: K, as: 'keyring', note: '시험' });
ok(minted.ok === true && /^kr-/.test(minted.token), '비서 발신 키 발급(사람)');
r = post({ action: 'auth_users_list', key: minted.token });
ok(r.ok === false && r.code === 'scope', '비서 키로는 회원 명단을 못 연다(scope)');
r = post({ action: 'loadMemos', key: minted.token });
ok(r.ok === false && r.code === 'scope', '비서 키로는 메모도 못 연다');
r = post({ action: 'queue_list', key: minted.token, target: 'keyring' });
ok(r.ok === false || r.code !== 'scope', '오더함은 비서 키 허용 목록 그대로(데이터 형식 오류는 따로)');

console.log('8) 세션 응답은 세션을 다시 발급하지 않는다(무상태·수명 고정)');
S.addTokeninfo(jwt(9), claim({ email: ADMIN, sub: 'g-admin' }));
const adm2 = login(jwt(9));
r = post({ action: 'ping', session: adm2.token });
ok(r.ok === true && !r.token && !r.session, '데이터 응답에 새 세션 토큰이 없다');

console.log(fail ? `\n🔐 세션 권한 테스트: ${pass}건 통과, ${fail}건 실패` : `🔐 세션 권한 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
