// 🔐 구글 원클릭 로그인(GIS) — 서버(Code.gs) 연동 시험
//  · auth_config / gis_login / gis_session (열쇠 없는 문) · auth_users_list·auth_user_set·auth_session_reset (사람만)
//  · 기존 64자 비밀 키 로그인이 **그대로** 도는지(폴백)도 같이 지킨다.
const mk = require('./lib/portal_fake_server.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const S = mk(), K = S.KEY, post = S.post;
const CID = '1234567890-abc.apps.googleusercontent.com';
const ADMIN = 'owner@example.com';                       // 관리자 이메일은 속성으로 넣는다(공개 저장소엔 실제 이메일 금지)
const NOW = Date.parse('2026-10-13T03:00:00Z');           // 가짜 서버의 시계
const sec = s => Math.floor(S.sb.Date.now() / 1000) + s;   // 가짜 서버의 '지금' 기준
const DAY = 86400000;
const jwt = n => 'eyJ' + n + 'x.bbb' + n + 'y.ccc' + n + 'z';   // 모양만 JWT (검증은 tokeninfo 가 한다)
const claim = (over) => Object.assign({
  email: 'guest@example.com', email_verified: true, aud: CID,
  iss: 'https://accounts.google.com', exp: sec(3600), iat: sec(0), sub: 'g-1001', name: '게스트'
}, over || {});
const login = (tok) => post({ action: 'gis_login', credential: tok });
const session = (tok) => post({ action: 'gis_session', token: tok });
const authFile = () => { const r = S.ROOT.folders.find(f => f.name === '김성래포털'); return r && r.files.find(f => f.name === '포털_인증.json'); };
const store = () => JSON.parse(authFile().content || '{}');

// 관리자 이메일은 코드가 아니라 속성으로 들어온다(공개 저장소 정책 — privacy-guard)
S.props.AUTH_ADMIN_EMAILS = ADMIN;
S.props.AUTH_ALLOW_TRIAL = '1';                 // 체험 판정 시험은 예전 모드로

console.log('1) auth_config — 열쇠 없이 읽는 설정(공개 값만)');
let r = post({ action: 'auth_config' });
ok(r.ok === true, '열쇠 없이 auth_config 성공');
ok(r.gis && r.gis.ready === false && r.gis.reason === 'client_id_missing' && r.gis.client_id === '', '클라이언트 ID 없으면 ready=false — GIS 는 닫혀 있다');
ok(/설정되지 않았어요/.test(r.gis.message), '무엇이 필요한지 한국어로 안내');
ok(r.trial_days === 3 && r.session_hours === 12, '체험 3일 · 세션 12시간');
ok(r.admin_configured === true && r.admin_hint === '', '관리자 이메일이 설정됐다고만 알린다(값은 안 싣는다)');
const blob = JSON.stringify(r);
ok(!/AUTH_SESSION_SECRET|GOOGLE_OAUTH|owner@example\.com|SECRET_KEY/.test(blob), '설정 키 이름·관리자 이메일·비밀 키는 싣지 않는다');
ok(S.fetchCalls.length === 0, 'auth_config 는 바깥 요청을 하지 않는다');

delete S.props.AUTH_ADMIN_EMAILS;
r = post({ action: 'auth_config' });
ok(r.admin_configured === false && /AUTH_ADMIN_EMAILS/.test(r.admin_hint), '관리자 이메일이 없으면 없음으로 알리고 넣는 자리를 알려 준다');
S.props.AUTH_ADMIN_EMAILS = ADMIN;

console.log('2) 클라이언트 ID 미설정 — GIS 로그인은 안전하게 "설정 필요"');
r = login(jwt(1));
ok(r.ok === false && r.code === 'setup_required' && r.reason === 'client_id_missing', '설정 없으면 setup_required');
ok(S.fetchCalls.length === 0, '설정 없을 때는 tokeninfo 를 부르지 않는다');
ok(!authFile(), '로그인 시도만으로 인증 명단 파일을 만들지 않는다');

// 이제 클라이언트 ID 를 넣는다(스크립트 속성 — 실제 운영과 같은 자리)
S.props.GOOGLE_OAUTH_CLIENT_ID = CID;
r = post({ action: 'auth_config' });
ok(r.gis.ready === true && r.gis.client_id === CID && r.gis.reason === '', '클라이언트 ID 를 넣으면 ready — 화면이 GIS 를 켠다');

console.log('3) gis_login — 토큰 형식·구글 검증');
r = login('');
ok(r.ok === false && r.code === 'bad_request', '토큰 없음 거절');
r = login('not-a-jwt');
ok(r.ok === false && r.code === 'invalid_token', 'JWT 모양이 아니면 거절(tokeninfo 안 부름)');
r = login('a.'.repeat(3000) + 'b.c');
ok(r.ok === false && r.code === 'bad_request', '너무 긴 토큰 거절');
r = login(jwt(2));
ok(r.ok === false && r.code === 'invalid_token', '구글이 모르는 토큰 → invalid_token');
ok(S.fetchCalls.length === 1 && /^https:\/\/oauth2\.googleapis\.com\/tokeninfo\?id_token=/.test(S.fetchCalls[0].url), 'tokeninfo 주소로 HTTPS 조회(등록된 앱 키 불필요)');
ok(S.fetchCalls[0].url.indexOf(encodeURIComponent(jwt(2))) > 0, '토큰은 쿼리로 인코딩해 보낸다');
S.setFetchCode(400);
r = login(jwt(3));
ok(r.ok === false && r.code === 'invalid_token', '구글이 400 이면 invalid_token');
S.setFetchCode(200);

S.addTokeninfo(jwt(4), claim({ email_verified: false }));
r = login(jwt(4));
ok(r.ok === false && r.code === 'email_unverified', 'email_verified=false 거절');
S.addTokeninfo(jwt(5), claim({ aud: 'other.apps.googleusercontent.com' }));
ok(login(jwt(5)).code === 'aud_mismatch', '다른 앱(aud) 토큰 거절');
S.addTokeninfo(jwt(6), claim({ iss: 'https://evil.example.com' }));
ok(login(jwt(6)).code === 'issuer_mismatch', '다른 발급자 토큰 거절');
S.addTokeninfo(jwt(7), claim({ exp: sec(-3600) }));
ok(login(jwt(7)).code === 'token_expired', '만료된 토큰 거절');
ok(!authFile(), '검증 실패만으로는 사용자를 만들지 않는다');

console.log('4) 첫 로그인 — 3일 체험 자동 부여');
S.addTokeninfo(jwt(10), claim());
r = login(jwt(10));
ok(r.ok === true && r.is_new === true, '처음 온 구글 계정 — 로그인 성공·신규');
ok(typeof r.token === 'string' && /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(r.token), '서명 세션 토큰 발급');
ok(r.exp && r.access && r.access.status === 'trial' && r.access.days_left === 3, '체험 3일·남은 날 3');
ok(r.access.trial_ends_at === '2026-10-16' && r.access.label === '무료체험 3일 남음', '체험 종료일·화면 라벨');
ok(r.access.email === 'guest@example.com' && r.access.is_admin === false && r.access.allowed === true, '이메일·관리자 아님·사용 가능');
ok(authFile() && authFile().name === '포털_인증.json', '인증 명단 파일을 드라이브에 만든다');
let d = store();
ok(d.version === 1 && d.rev === 1 && d.users['guest@example.com'], '명단 구조 — version·rev·users');
const rec = d.users['guest@example.com'];
ok(rec.status === 'trial' && rec.sub === 'g-1001' && rec.role === 'user', '레코드 — trial·sub·user');
ok(rec.trial_ends_at === '2026-10-16T03:00:00.000Z' && rec.created_at === '2026-10-13T03:00:00.000Z', 'created_at + 3일 = trial_ends_at');
ok(rec.login_count === 1 && rec.last_login_at === '2026-10-13T03:00:00.000Z', '로그인 횟수·마지막 로그인');
ok(!/key|secret|token/i.test(JSON.stringify(rec)), '레코드에 열쇠·토큰은 저장하지 않는다');

console.log('5) 다시 로그인 — 권한은 그대로, 마지막 로그인만 갱신');
S.tick(2 * 3600 * 1000);
S.addTokeninfo(jwt(11), claim({ name: '새이름' }));
r = login(jwt(11));
ok(r.ok === true && r.is_new === false, '같은 이메일 — 기존 사용자로 로그인');
ok(r.access.name === '새이름' && r.access.status === 'trial' && r.access.trial_ends_at === '2026-10-16', '이름만 갱신, 체험 종료일 유지');
ok(store().rev === 2 && store().users['guest@example.com'].login_count === 2, 'rev 증가·로그인 횟수 2');
ok(store().users['guest@example.com'].last_login_at === '2026-10-13T05:00:00.000Z', '마지막 로그인 시각 갱신');
S.addTokeninfo(jwt(12), claim({ sub: 'g-9999' }));
r = login(jwt(12));
ok(r.ok === false && r.code === 'account_conflict', '같은 이메일·다른 구글 계정 → 합치지 않고 거절');

console.log('6) 관리자 — 키 입력 없이 정식·무제한');
S.addTokeninfo(jwt(20), claim({ email: ADMIN, sub: 'g-admin', name: '레이' }));
r = login(jwt(20));
ok(r.ok === true && r.access.status === 'active' && r.access.unlimited === true && r.access.is_admin === true, '관리자는 첫 로그인부터 정식·무제한');
ok(r.access.trial_ends_at === '' && r.access.role === 'admin', '관리자는 체험 종료일이 없다');
ok(store().users[ADMIN].status === 'active' && store().users[ADMIN].unlimited === true, '명단에도 정식·무제한으로 기록');
const adminTok = r.token;

console.log('7) gis_session — 세션 확인(명단을 다시 본다)');
r = session('');
ok(r.ok === false && r.code === 'bad_request', '토큰 없음 거절');
r = session('v1.abc.def');
ok(r.ok === false && r.code === 'bad_signature', '위조 서명 거절');
r = session(adminTok);
ok(r.ok === true && r.email === ADMIN && r.access.is_admin === true && r.access.unlimited === true, '관리자 세션 확인');
S.addTokeninfo(jwt(15), claim());                          // 시계가 흘렀으니 새 토큰으로
const guestTok = login(jwt(15)).token;                    // 게스트 세션 다시 발급
r = session(guestTok);
ok(r.ok === true && r.email === 'guest@example.com' && r.access.status === 'trial', '게스트 세션 확인');
// 위조: 서명 한 글자 바꾸기
const parts = guestTok.split('.');
const bad = parts[0] + '.' + parts[1] + '.' + (parts[2].slice(0, -1) + (parts[2].slice(-1) === 'A' ? 'B' : 'A'));
ok(session(bad).code === 'bad_signature', '세션 서명 변조 거절');

console.log('8) 3일 만료 — 체험 종료 상태·안내');
S.tick(3 * DAY - 3 * 3600 * 1000);                        // 체험 끝나기 1시간 전
S.addTokeninfo(jwt(18), claim());
const near = login(jwt(18));
ok(near.ok === true && near.access.status === 'trial' && near.access.days_left === 1, '체험 마지막 날 — 1일 남음');
S.tick(3600 * 1000 + 1000);                               // 만료 직후(세션은 아직 살아 있다)
r = session(near.token);
ok(r.ok === true && r.access.status === 'expired' && r.access.allowed === false, '세션이 살아 있어도 명단 판정이 expired');
ok(/무료체험이 끝났어요/.test(r.access.message), '체험 종료 안내 문구를 같이 준다');
S.addTokeninfo(jwt(13), claim());
r = login(jwt(13));
ok(r.ok === false && r.code === 'expired' && !r.token, '만료된 계정에는 새 세션을 주지 않는다');
ok(r.access.status === 'expired' && r.access.days_left === 0, '만료 응답에 상태·남은 날 0');
ok(store().users['guest@example.com'].status === 'trial', '저장값은 trial 그대로(시간이 판정한다)');

console.log('9) 관리자 승인 — auth_user_set · auth_users_list (사람만)');
r = post({ action: 'auth_users_list' });
ok(r.ok === false && r.error === 'unauthorized', '열쇠 없이 명단 조회 거절');
r = post({ action: 'auth_users_list', key: 'kr-' + 'x'.repeat(40) });
ok(r.ok === false && r.error === 'unauthorized', '모르는 비서 키로 명단 조회 거절');
r = post({ action: 'auth_user_set', key: K, email: 'nobody@example.com', plan: 'active' });
ok(r.ok === false && r.code === 'not_found', '명단에 없는 이메일 승인 거절');
r = post({ action: 'auth_user_set', key: K, plan: 'active' });
ok(r.ok === false && r.code === 'bad_request', 'email 없는 승인 거절');
r = post({ action: 'auth_user_set', key: K, email: ADMIN, plan: 'blocked' });
ok(r.ok === false && r.code === 'admin_immutable', '관리자는 정지·변경 불가');
r = post({ action: 'auth_user_set', key: K, email: 'guest@example.com', plan: 'active', until: '2026-10-01' });
ok(r.ok === false && r.code === 'until_past', '지난 날짜 승인 거절');
r = post({ action: 'auth_user_set', key: K, email: 'guest@example.com', plan: 'vip' });
ok(r.ok === false && r.code === 'bad_plan', '모르는 plan 거절');
r = post({ action: 'auth_user_set', key: K, email: 'guest@example.com', plan: 'active', until: '2026-12-31', note: '결제 확인' });
ok(r.ok === true && r.user.status === 'active' && r.user.unlimited === false, '관리자가 정식 승인(기간 한정)');
ok(r.user.active_until === '2026-12-31' && r.user.note === '결제 확인', '승인 기간·메모 기록');
ok(/정식 사용 중이에요/.test(r.user.message), '승인 응답에 화면 문구');
ok(r.user.days_left > 70, '남은 날 계산(10/16 → 12/31)');
ok(store().users['guest@example.com'].status === 'active' && store().users['guest@example.com'].updated_by === 'portal', '명단에도 반영·처리자 기록');
r = login(jwt(13));
ok(r.ok === true && r.access.status === 'active' && r.access.unlimited === false, '승인 뒤에는 같은 계정이 정식으로 로그인');
const paidTok = r.token;
r = session(paidTok);
ok(r.ok === true && r.access.status === 'active', '정식 세션 확인');
r = post({ action: 'auth_users_list', key: K });
ok(r.ok === true && r.count === 2 && Array.isArray(r.users), '명단 조회 — 2명');
ok(r.users[0].is_admin === true && r.users[1].email === 'guest@example.com', '관리자 먼저, 그다음 최근 가입 순');
ok(!Object.prototype.hasOwnProperty.call(r.users[0], 'sub') && !Object.prototype.hasOwnProperty.call(r.users[1], 'sub'), '명단에 구글 계정 식별자·토큰은 없다');
ok(r.users[0].label === '정식 사용' && r.users[1].status === 'active', '명단에 화면 라벨·상태');
r = post({ action: 'auth_users_list', key: K, limit: 1 });
ok(r.ok === true && r.count === 2 && r.users.length === 1, 'limit 으로 자를 수 있다');
r = post({ action: 'auth_users_list', key: K, limit: 9999 });
ok(r.users.length === 2, 'limit 상한(200)은 넘겨도 안전');

console.log('10) 정지 · 무제한 · 체험 연장');
r = post({ action: 'auth_user_set', key: K, email: 'guest@example.com', plan: 'blocked', note: '환불' });
ok(r.ok === true && r.user.status === 'blocked' && r.user.allowed === false, '정지 처리');
r = login(jwt(13));
ok(r.ok === false && r.code === 'blocked' && !r.token, '정지된 계정은 로그인해도 세션 없음');
r = session(paidTok);
ok(r.ok === true && r.access.status === 'blocked', '살아 있던 세션도 정지가 먼저 반영된다');
r = post({ action: 'auth_user_set', key: K, email: 'guest@example.com', plan: 'active' });
ok(r.ok === true && r.user.unlimited === true && r.user.active_until === '', '무제한 정식으로 복구');
r = post({ action: 'auth_user_set', key: K, email: 'guest@example.com', plan: 'trial', days: 7 });
ok(r.ok === true && r.user.status === 'trial' && r.user.days_left === 7, '체험 7일로 다시 열기');
ok(store().users['guest@example.com'].active_until === '', '체험으로 돌리면 승인 기간은 비운다');

console.log('11) 세션 키 교체 — 모든 세션 무효, 명단은 그대로');
r = post({ action: 'auth_session_reset', key: K });
ok(r.ok === true && /다시 구글 로그인/.test(r.note), '세션 서명 키 교체');
ok(session(adminTok).code === 'bad_signature', '교체 전 세션은 거절');
ok(session(paidTok).code === 'bad_signature', '교체 전 일반 세션도 거절');
ok(store().users[ADMIN] && store().users[ADMIN].email === ADMIN, '명단·권한은 그대로(다시 로그인만 하면 된다)');
S.addTokeninfo(jwt(14), claim({ email: ADMIN, sub: 'g-admin' }));
r = login(jwt(14));
ok(r.ok === true && r.access.is_admin === true, '키 교체 뒤 다시 로그인은 정상');

console.log('12) 기존 길(64자 비밀 키)은 그대로 — 세션은 정해진 자리(session)로만');
r = post({ action: 'loadMemos', key: K });
ok(r.ok === true, '비밀 키로 메모 읽기 그대로 동작');
S.addTokeninfo(jwt(16), claim());
const sess = login(jwt(16)).token || '';
r = post({ action: 'loadMemos', token: sess, key: 'v1.' + 'x'.repeat(20) + '.y' });
ok(r.ok === false && r.error === 'unauthorized', '토큰을 token 필드에 넣고 엉뚱한 키를 같이 보내면 그대로 거절(세션은 session 필드 전용)');
r = post({ action: 'loadMemos', session: sess });
ok(r.ok === false && r.code === 'trial_limited', 'session 필드라도 허용 범위 밖(개인 데이터·비관리자)은 거절 — 상세는 gis_session 시험');
r = post({ action: 'ping', key: K });
ok(r.ok === true && r.version === S.run('SERVER_VERSION') && /^20\d{2}-\d{2}-\d{2}\./.test(r.version), 'ping 버전 = Code.gs SERVER_VERSION(' + r.version + ')');

console.log('13) 명단 파일이 깨졌을 때 — 덮어쓰지 않고 멈춘다');
const good = authFile().content;
authFile().content = '{"users": {Broken';
S.addTokeninfo(jwt(17), claim());
r = login(jwt(17));
ok(r.ok === false && r.code === 'store_error', '깨진 명단이면 로그인을 멈춘다(빈 명단으로 덮어쓰지 않음)');
r = post({ action: 'auth_users_list', key: K });
ok(r.ok === false && r.code === 'store_error', '명단 조회도 같은 이유로 멈춘다');
ok(authFile().content === '{"users": {Broken', '깨진 내용을 그대로 보존한다');
authFile().content = good;
ok(post({ action: 'auth_users_list', key: K }).ok === true, '파일을 되돌리면 다시 동작');

console.log('14) tokeninfo 캐시 — 같은 토큰은 6시간 다시 묻지 않는다');
S.addTokeninfo(jwt(500), claim({ email: 'cache@example.com', sub: 'g-500' }));
const c0 = S.fetchCalls.length;
r = login(jwt(500));
ok(r.ok === true && S.fetchCalls.length === c0 + 1, '처음에는 tokeninfo 를 부른다');
r = login(jwt(500));
ok(r.ok === true && S.fetchCalls.length === c0 + 1, '두 번째는 캐시로 답한다(바깥 요청 0)');
ok(r.access.status === 'trial', '캐시로도 판정은 명단 기준 그대로');

console.log('15) 로그인 시도 제한 — tokeninfo 남용 막기');
let last = null, codes = [];
for (let i = 0; i < 66; i++) { last = login(jwt(900 + i)); codes.push(last.code || ''); }
ok(codes.indexOf('too_many') > 0, '10분에 60번을 넘기면 too_many');
ok(last.ok === false && last.code === 'too_many', '넘긴 뒤에는 거절');
ok(/너무 많아요/.test(last.error), '안내 문구');

console.log('6-2) 기본 모드 — 관리자 아닌 새 계정은 체험 없이 막는다');
delete S.props.AUTH_ALLOW_TRIAL;
S.addTokeninfo(jwt(30), claim({ email: 'stranger@example.com', sub: 'g-stranger' }));
r = login(jwt(30));
ok(!(r.access && r.access.allowed === true), '체험 없이 막힘 — 데이터 접근 불가');
ok(!r.access || r.access.status !== 'trial', '체험 상태를 만들지 않는다');
ok(!store().users['stranger@example.com'] || store().users['stranger@example.com'].trial_ends_at === '', '체험 종료일을 기록하지 않는다');
S.props.AUTH_ALLOW_TRIAL = '1';

console.log(fail ? `\n🔐 GIS 서버 테스트: ${pass}건 통과, ${fail}건 실패` : `🔐 GIS 서버 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
