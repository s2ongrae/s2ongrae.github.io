/* ═══════════════════════════════════════════════════════════
   💬 AI 비서 회의실 — 전용 PWA (room/app.js)
   · 포털 회의실과 **같은 큐**(Apps Script Command_Queue)를 카톡처럼 씁니다.
   · 읽기: queue_list · usage_get · queue_status / 쓰기: queue_enqueue(kind:'chat')
   · 인증: 포털과 같은 localStorage 키 (portal_server_url) + 64자 키(portal_server_key) 또는
     구글 로그인 세션(portal_session·12시간) — auth-client.js 가 auth_config·gis_login·gis_session 을 맡는다
   · 이 파일의 <ROOM_CORE> 구간은 순수 함수예요 — tests/room.test.js 가 뽑아 검증합니다.
   ═══════════════════════════════════════════════════════════ */
'use strict';

/* ─────────────────────────────────────────────────────────
   순수 로직 (DOM 없음) — 표시를 지우면 테스트가 못 찾아요
   ───────────────────────────────────────────────────────── */
// <ROOM_CORE>
/** 편대(인원은 ROOM_AGENTS.length — 정본 agents.json) — 순서는 사용자 확정(머리말·서랍·멘션 칩이 같은 순서). 뮤원·뮤투는 2026-12-10, 클로드(듀엣)·안티(Antigravity)는 2026-12-14, 제미니(gemini2)·버드(bird)는 2026-12-16 합류해 맨 뒤 */
// <AGENTS_SYNC:room_agents>
const ROOM_TRACKS = [
  {id: 'ops', name: '총괄·유튜브', icon: '🧭', desc: '일상 오더 창구 · 팀 배분 · 유튜브 전권'},
  {id: 'dev', name: '개발·설계·QA', icon: '🛠️', desc: 'SaaS 기획·코딩·보안·UI/UX·원격 실행'},
  {id: 'sns', name: 'SNS·발행', icon: '📱', desc: '인스타·스레드 업로드 전권 · 생활 대행'},
  {id: 'research', name: '일정·리서치·정리', icon: '🔍', desc: '캘린더 전담 · 최신 조사 · PDF/문서 정리'},
  {id: 'local', name: '생활·예약·커머스', icon: '🔑', desc: '전화 검증 · 예약 · 로컬/커머스 · 숏폼 대본'}
];
const ROOM_AGENTS = [
  {id: 'pi1', name: '피원', icon: '🍋', color: 'pi1', track: 'ops', role: '지휘(평소)', duty: '레이 님 오더 나누기·결과 합치기·하루 두 번 보고·플래너북 정리본·유튜브 운영', quota: true, cycle: 'webhook', strengths: ['오더 나누기·취합', '아침·저녁 보고', '플래너북 정리본', '유튜브 운영'], autoApproved: ['youtube_upload']},
  {id: 'pi2', name: '피투', icon: '🥒', color: 'pi2', track: 'dev', role: '지휘 대신', duty: '피원이 한도 끝·멈춤이면 같은 일을 이어받음 · 깃허브 이슈 · 유튜브 보조', quota: true, cycle: 'webhook', strengths: ['지휘 인계', 'GitHub 이슈', '유튜브 보조'], autoApproved: ['youtube_upload']},
  {id: 'notebook', name: '노트북', icon: '🖥️', color: 'nb', track: 'dev', role: '실행 엔진', duty: '24시간 즉답·코드 실행·숏폼 무토큰 렌더', quota: false, cycle: '1m(daemon)', strengths: ['24h 원격 실행', '토스 동기화', '숏폼 렌더']},
  {id: 'cue', name: '큐', icon: '🌀', color: 'cue', track: 'research', role: '일정 전담 · 리서처', duty: '레이 님 일정 관리 전담 · 최신 정보 리서치·팩트체크', quota: true, cycle: 'webhook+30m', strengths: ['일정 전담', '최신 리서치'], autoApproved: ['calendar_create', 'calendar_update']},
  {id: 'cue2', name: '큐투', icon: '🌀', color: 'cue', track: 'research', role: '리서처 · 부계정', duty: '큐의 부계정 — 리서치·팩트체크 보조', quota: true, cycle: 'webhook+30m', strengths: ['팩트체크', '조사 검토'], autoApproved: ['calendar_create', 'calendar_update']},
  {id: 'vooy', name: '부이', icon: '🫛', color: 'vooy', track: 'research', role: '정리 담당', duty: '후보 비교·체크리스트·채용 리서치·PDF/HWP 문서 읽기', quota: true, cycle: '10m', strengths: ['PDF/HWP 읽기', '후보 비교', '체크리스트']},
  {id: 'vooy2', name: '뷔투', icon: '🫛', color: 'vooy', track: 'research', role: '정리 담당 · 부계정', duty: '부이의 부계정 — 비교·정리 보조', quota: true, cycle: '10m', strengths: ['일반 문서 정리', '기획안 검토']},
  {id: 'keyring', name: '키링', icon: '🔑', color: 'key', track: 'local', role: '생활 예약', duty: '전화·KTX/예약·대전 밥집/쇼핑커넥트 발굴', quota: true, cycle: '10m(browser)', strengths: ['전화 검증', '예약', '대전 로컬']},
  {id: 'muse', name: '뮤원', icon: '🎵', color: 'muse', track: 'sns', role: '개인 에이전트', duty: '메타 뮤즈(Muse) — 인스타·스레드 전권 · 생활 대행', quota: true, cycle: '10m', strengths: ['메타 앱 연동', '인스타·스레드', '생활 대행'], autoApproved: ['instagram_upload', 'threads_upload']},
  {id: 'muse2', name: '뮤투', icon: '🎵', color: 'muse', track: 'sns', role: '개인 에이전트 · 쌍둥이', duty: '뮤원의 쌍둥이(두 번째 계정) — 인스타·스레드 전권 · 생활 대행', quota: true, cycle: '10m', strengths: ['뮤원 쌍둥이', '인스타·스레드', '생활 대행'], autoApproved: ['instagram_upload', 'threads_upload']},
  {id: 'claude_duet', name: '듀엣', icon: '⚡', color: 'nb', track: 'dev', role: '듀엣 · 외부일 때 지휘', duty: '레이 님이 밖에 있을 때만 — 오더 나누기·보고 읽기(폰 앱, 파일·코드 도구 없음)', quota: true, cycle: 'sheet(5m)'},
  {id: 'gemini_agent', name: '안티', icon: '✨', color: 'nb', track: 'dev', role: '안티 · 설계/보안/UI', duty: '안티(Antigravity) — 설계·보안·UI/UX·QA 전담, 비서실 요청은 피원 경유', quota: true, cycle: 'on-demand', strengths: ['SPEC 설계', '보안·코드 리뷰', 'Chrome DevTools UI/UX·QA']},
  {id: 'gemini2', name: '제미니', icon: '✨', color: 'nb', track: 'research', role: '제미니 · 심층 리서치/교차검증', duty: '제미니(Gemini) — 구글 워크스페이스·심층 리서치·교차검증·보고서/차트/이미지', quota: true, cycle: '10m', strengths: ['심층 리서치', '교차검증', '보고서·차트·이미지', '구글 워크스페이스']},
  {id: 'bird', name: '버드', icon: '🐦', color: 'bird', track: 'local', role: '버드 · 네이버 전담', duty: '버드(Bird) — 네이버 생태계 전담: 쇼핑·스마트스토어·플레이스·예약·지도·네이버페이 조회·비교', quota: true, cycle: '15m(drive)', strengths: ['네이버 생태계', '쇼핑·스마트스토어', '플레이스·예약·지도', '네이버페이 조회']}
];
// </AGENTS_SYNC:room_agents>
/** 입력바 빠른 멘션 칩 — agents.json 기준으로 자동 동기화 */
// <AGENTS_SYNC:room_chips>
const ROOM_CHIPS = ['@전체', '@피원', '@피투', '@노트북', '@노트북제미나이', '@정품클로드', '@큐', '@큐투', '@부이', '@뷔투', '@키링', '@뮤원', '@뮤투', '@듀엣', '@안티', '@제미니', '@버드'];
// </AGENTS_SYNC:room_chips>
/* 🏷️ 역할 칩 (2026-12-14 지휘 구조 확정, 레이 님 지시) — 받는 사람을 **역할**로 부른다.
 *  · 맨 앞 5개: @총괄보조(pi1·pi2) @조사(cue·cue2) @비교문서(vooy·vooy2) @생활(keyring) @홍보(muse·muse2).
 *  · 개인 이름 칩(피원·큐 …)은 「더 보기」 뒤로 접는다 — 칩이 많아 폰에서 읽기 어려워서.
 *  · 서버가 접수 때 두 계정 중 한가한 쪽에 놓는다(payload.role 에 역할 이름 남김) — 화면은 역할 이름만 실어 보낸다. */
const ROOM_ROLE_CHIPS = ['@총괄보조', '@조사', '@비교문서', '@생활', '@홍보'];
const ROOM_ROLE_MAP = { '@총괄보조': ['pi1', 'pi2'], '@조사': ['cue', 'cue2'], '@비교문서': ['vooy', 'vooy2'], '@생활': ['keyring'], '@홍보': ['muse', 'muse2'] };
/** 개인 칩은 「더 보기」 뒤 — 처음엔 이 개수만 보인다(@전체 + 듀엣·제미니·엔진 제외한 나머지는 접힌다). */
const ROOM_CHIPS_VISIBLE = 6;   // @전체·@피원·@피투·@노트북·@노트북제미나이·@정품클로드
const ROOM_CHIPS_MORE = '더 보기';
/* 🧩 엔진 이름으로 부르는 대상 — @노트북제미나이 · @정품클로드 (2026-12-06 통합 비서실 1단계 · 2026-12-14 이름표)
 *  · 2026-12-14 — 새 비서 듀엣(claude_duet, 2026-12-15 표시 이름 '듀엣')이 합류하고, Antigravity 비서(gemini_agent)가 @안티 를(2026-12-16 표시명 안티), 새 제미니(gemini2)가 @제미니 를 가져가
 *    엔진 칩은 @정품클로드 · @노트북제미나이 로 이름표만 바꿨다. @클로드 별칭은 2026-12-15 제거(@듀엣·@클로드듀엣만 claude_duet).
 *  · 이름이 곧 엔진이다. 둘 다 **집 노트북**에서 돌기 때문에 target 은 gemini·claude 로 보내고
 *    노트북이 agy·claude 를 그 하나로만 돌린다(다른 엔진으로 대신 답하지 않음 — 워커 lib/chat.js).
 *  · 포털(index.html)의 ORD_ENGINE_TARGETS 와 같은 id·같은 이름을 유지한다(다른 쪽만 고치면 이름이 갈라진다).
 *  · 비서가 아니라 엔진이라 편대 명부(ROOM_AGENTS)·사용량에는 넣지 않는다(열쇠·편지함이 없다). */
const ROOM_ENGINE_TARGETS = [
  {id: 'gemini', label: '@노트북제미나이', name: '노트북제미나이', icon: '✨', engine: 'agy',    names: ['노트북제미나이', '제미나이', '제미나이agy', 'gemini', 'agy']},
  {id: 'claude', label: '@정품클로드', name: '정품클로드', icon: '⚡', engine: 'claude', names: ['정품클로드', '정품claude', 'claude']}
];
/** 대상 id → 엔진 대상 정의(아니면 null) */
function roomEngineTarget(id){
  const k = String(id == null ? '' : id).trim().toLowerCase();
  if(!k) return null;
  for(let i = 0; i < ROOM_ENGINE_TARGETS.length; i++) if(ROOM_ENGINE_TARGETS[i].id === k) return ROOM_ENGINE_TARGETS[i];
  return null;
}
/* 옛 부름·영문 id·줄인 이름도 같은 사람으로 (2026-11-26 사용자 확정 — 한 비서를 여러 이름으로 부른다)
 *  · 포털 화면(index.html)의 AGENT_ALIASES 와 같은 목록을 유지합니다. 다른 쪽만 고치면 이름이 갈라집니다.
 *  · '레이'·'포털'처럼 나를 부르는 이름은 'portal' — 대상으로는 잡지 않습니다(roomTargetFromText). */
// <AGENTS_SYNC:room_aliases>
const ROOM_ALIASES = {
  '피원': 'pi1', '피클1': 'pi1', '레이의피클': 'pi1', 'pickle1': 'pi1', 'pickle-pi1': 'pi1', 'pickle': 'pi1', 'pk': 'pi1', 'pi1': 'pi1',
  '피투': 'pi2', '피클2': 'pi2', 'pickle2': 'pi2', 'pickle-pi2': 'pi2', 'pi2': 'pi2',
  '큐': 'cue', 'cue': 'cue',
  '큐투': 'cue2', '큐2': 'cue2', 'cue2': 'cue2',
  '부이': 'vooy', 'vooy': 'vooy',
  '뷔투': 'vooy2', '부이2': 'vooy2', '부이투': 'vooy2', 'vooy2': 'vooy2',
  '키링': 'keyring', 'keyring': 'keyring',
  '뮤원': 'muse', '뮤즈': 'muse', 'muse': 'muse',
  '뮤투': 'muse2', '뮤즈2': 'muse2', '뮤즈투': 'muse2', 'muse2': 'muse2',
  '듀엣': 'claude_duet', '클로드듀엣': 'claude_duet', 'claude_duet': 'claude_duet',
  '안티': 'gemini_agent', '안티그래비티': 'gemini_agent', 'gemini_agent': 'gemini_agent', 'gemini-agent': 'gemini_agent',
  '제미니': 'gemini2', 'gemini2': 'gemini2', 'gemini-2': 'gemini2',
  '버드': 'bird', 'bird': 'bird',
  '레이': 'portal', '포털': 'portal', 'portal': 'portal', 'me': 'portal',
  '집노트북': 'notebook', '노트북': 'notebook', 'notebook': 'notebook', 'hub-agent': 'notebook', 'nb': 'notebook'
};
// </AGENTS_SYNC:room_aliases>
const ROOM_STATUS = {
  PENDING:           {t: '대기',      c: ''},
  SENDING:           {t: '보내는 중',  c: 'wait'},   // 🚀 낙관적 전송(2026-12-03) — 서버 응답 전의 내 말
  FAILED_LOCAL:      {t: '전송 실패',  c: 'bad'},    // 🚀 서버에 닿지 못한 내 말 — 말풍선에서 다시 보내기
  WAITING_APPROVAL:  {t: '승인 대기',  c: 'wait'},
  RUNNING:           {t: '실행 중',    c: 'run'},
  DONE:              {t: '완료',      c: 'ok'},
  FAILED:            {t: '실패',      c: 'bad'},
  REJECTED:          {t: '거절',      c: 'sys'},
  EXPIRED:           {t: '만료',      c: 'sys'},
  REVIEW_NEEDED:     {t: '검토 필요',  c: 'wait'},
  TIMEOUT_REVIEW:    {t: '확인 필요',  c: 'bad'}
};
const ROOM_ANSWERED = {RUNNING: 1, DONE: 1, FAILED: 1, REVIEW_NEEDED: 1, TIMEOUT_REVIEW: 1};
const ROOM_ME = {id: 'portal', name: '레이 님', icon: '🌐', color: 'me', duty: '나 (포털)'};
/* 2026-12-13 A-5(회의실 정비안) — 말 걸기 버튼·현황판에서 숨길 계정.
 *  시험 발신자(audit·zztest)와 무료 게이트웨이(freellmapi — 엔진이라 비서가 아니다)는
 *  편대 명부·방 탭·현황판에 나오지 않는다. 데이터(말·반응)는 그대로 남는다. */
const ROOM_HIDE = ['audit', 'zztest', 'freellmapi'];
function roomHidden(id){ return ROOM_HIDE.indexOf(String(id == null ? '' : id).toLowerCase().trim()) >= 0; }
/* 2026-12-17 — 명단에서 뺸 비서(레이 님 결정: 키투)의 **옛 기록 표시**만 남긴다.
 *  왜: 지난 말·오더의 source·target 이 'keyring2' 라, 그냥 지우면 그 글이 레이 님 말(오른쪽)로 뒤바뀐다.
 *  · 명단·멘션 칩·배분에는 넣지 않는다 — 새 글은 이 id 로 갈 수 없다. */
const ROOM_RETIRED = {
  keyring2: {id: 'keyring2', name: '키투', icon: '🔑', color: 'key', retired: true,
    duty: '명단에서 빠짐(2026-12-17) — 옛 기록 표시용', mark: {c: 'mk-key2', g: 'key', n: 2}}
};
function roomRetired(id){ const r = ROOM_RETIRED[String(id == null ? '' : id).toLowerCase().trim()]; return r || null; }

/** @멘션으로 고를 수 있는 참여자(전체 제외) — quota가 true인 비서만 */
function roomAgentMentions(){ return ROOM_AGENTS.filter(a => a.quota); }

function roomPad(n){ return String(n).padStart(2, '0'); }
function roomNum(v){ return (typeof v === 'number' && isFinite(v)) ? v : null; }
function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
}
/* ── 🎨 비서 마크 (2026-11-26) — 아이콘만으로 편대가 안 구분돼서 (포털 index.html 과 같은 규칙)
 *  계열 = 글리프 + 색(피클 오이·초록 / 큐 손·슬레이트 / 부이 V·보라 / 키링 열쇠·앰버 / 뮤즈 음표·핑크 / 노트북 모니터·블루)
 *   호기 = 1호기 채움 / 2호기 밝은 바탕 + 계열 테두리 + 숫자 배지 — 작은 폰 화면에서도 모양으로 읽힌다. */
const ROOM_MARKS = {
  // <AGENTS_SYNC:room_marks>
  pi1: {c: 'mk-pi1', g: 'pi', n: 1},
  pi2: {c: 'mk-pi2', g: 'pi', n: 2},
  cue: {c: 'mk-cue', g: 'cue', n: 1},
  cue2: {c: 'mk-cue2', g: 'cue', n: 2},
  vooy: {c: 'mk-vooy', g: 'vooy', n: 1},
  vooy2: {c: 'mk-vooy2', g: 'vooy', n: 2},
  keyring: {c: 'mk-key', g: 'key', n: 1},
  muse: {c: 'mk-muse', g: 'muse', n: 1},
  muse2: {c: 'mk-muse2', g: 'muse', n: 2},
  claude_duet: {c: 'mk-cla2', g: 'cla', n: 2},
  gemini_agent: {c: 'mk-gem2', g: 'gem', n: 2},
  gemini2: {c: 'mk-gem', g: 'gem', n: 1},
  notebook: {c: 'mk-nb', g: 'nb', n: 0},
  bird: {c: 'mk-bird', g: 'bird', n: 1},
  // </AGENTS_SYNC:room_marks>
  gemini:   {c: 'mk-gem',   g: 'gem',  n: 0},
  claude:   {c: 'mk-cla',   g: 'cla',  n: 0},
  portal:   {c: 'mk-me',    g: 'me',   n: 0},
  all:      {c: 'mk-all',   g: 'all',  n: 0}
};
const ROOM_MARK_BASE = {pi: 'pi', cue: 'cue', vooy: 'vooy', buy: 'vooy', key: 'key', keyring: 'key', muse: 'muse', nb: 'nb', notebook: 'nb', portal: 'me', gemini: 'gem', agy: 'gem', claude: 'cla', bird: 'bird'};
const ROOM_GLYPH = {
  pi: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor">' +
    '<path d="M12 4.1c1.5 0 2.5.8 3.1 2 1.4.3 2.3 1.4 2.5 2.7 1 .6 1.6 1.7 1.6 2.9 0 .9-.4 1.8-1 2.4.5.6.8 1.3.8 2.1 0 1.7-1.3 3-3 3-.6 0-1.2-.2-1.6-.5-.6.6-1.5 1-2.4 1s-1.8-.4-2.4-1c-.5.3-1 .5-1.6.5-1.7 0-3-1.3-3-3 0-.8.3-1.5.8-2.1-.6-.6-1-1.5-1-2.4 0-1.2.6-2.3 1.6-2.9.2-1.3 1.1-2.4 2.5-2.7C9.5 4.9 10.5 4.1 12 4.1z"/>' +
    '<path d="M12.4 4.4c-.1-1.1.3-1.9 1.2-2.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
    '</g></svg>',
  cue: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor">' +
    '<rect x="7.4" y="10.2" width="9.4" height="9" rx="3.4"/>' +
    '<rect x="8.2" y="5.8" width="2.4" height="6.6" rx="1.2"/>' +
    '<rect x="10.9" y="4.2" width="2.4" height="8.2" rx="1.2"/>' +
    '<rect x="13.6" y="6.2" width="2.4" height="6.2" rx="1.2"/>' +
    '<rect x="4.6" y="11.8" width="2.4" height="5.4" rx="1.2" transform="rotate(-20 5.8 14.5)"/>' +
    '</g></svg>',
  vooy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.2 8 12 17.8l5.8-9.8" fill="none" stroke="currentColor" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="5.2" r="1.7" fill="currentColor"/></svg>',
  key: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="8.2" cy="8.8" r="3.9" stroke-width="2.9"/>' +
    '<path d="M10.9 11.6 19.4 20.1M16.2 16.9l2.2-2.2M18.6 19.3l2-2" stroke-width="2.7"/>' +
    '</g></svg>',
  // 뮤즈(Muse) — 음표 둘 (포털 index.html 과 같은 그림)
  muse: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor">' +
    '<ellipse cx="7.6" cy="17.4" rx="3.2" ry="2.7" transform="rotate(-20 7.6 17.4)"/>' +
    '<ellipse cx="16.5" cy="15.4" rx="3.2" ry="2.7" transform="rotate(-20 16.5 15.4)"/>' +
    '<path d="M10 17.4V6.2l9-1.9v11.1h-2.1V7L12.1 8.1v9.3z"/>' +
    '</g></svg>',
  nb: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="4.4" y="5.4" width="15.2" height="9.8" rx="1.9" stroke-width="2.6"/>' +
    '<path d="M2.6 18.8h18.8" stroke-width="2.6"/></g></svg>',
  me: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.8" fill="currentColor"/></svg>',
  all: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor">' +
    '<circle cx="12" cy="8.6" r="2.6"/><circle cx="6.2" cy="13.4" r="2"/><circle cx="17.8" cy="13.4" r="2"/>' +
    '<path d="M7.6 20c0-2.4 2-4.4 4.4-4.4s4.4 2 4.4 4.4z"/></g></svg>',
  // 제미나이 — 네 꼭지 반짝이 (포털 index.html 과 같은 그림)
  gem: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor">' +
    '<path d="M10.2 2.8c.5 4 1.9 5.4 5.9 5.9-4 .5-5.4 1.9-5.9 5.9-.5-4-1.9-5.4-5.9-5.9 4-.5 5.4-1.9 5.9-5.9z"/>' +
    '<path d="M17.4 13.4c.3 2.2 1 2.9 3.2 3.2-2.2.3-2.9 1-3.2 3.2-.3-2.2-1-2.9-3.2-3.2 2.2-.3 2.9-1 3.2-3.2z"/></g></svg>',
  // 클로드 — 번개
  cla: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.4 2.4 5.4 13.6h4.9l-1.2 8 8.5-11.4h-5.2z" fill="currentColor"/></svg>',
  // 버드 — 작은 새 (포털 index.html 과 같은 그림)
  bird: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.4 6.6c-.7.3-1.4.5-2.1.6.8-.5 1.3-1.2 1.6-2.1-.7.4-1.5.7-2.3.9A3.6 3.6 0 0 0 11.5 9c0 .3 0 .6.1.8-3-.2-5.7-1.6-7.5-3.9-.3.6-.5 1.2-.5 1.9 0 1.3.6 2.4 1.7 3-.6 0-1.1-.2-1.6-.4v.1c0 1.7 1.2 3.2 2.9 3.5-.3.1-.7.1-1 .1-.2 0-.5 0-.7-.1.5 1.4 1.8 2.5 3.4 2.5A7.2 7.2 0 0 1 3 18.2a10.2 10.2 0 0 0 5.5 1.6c6.6 0 10.2-5.5 10.2-10.2v-.5c.7-.5 1.3-1.1 1.7-1.8z" fill="currentColor"/></svg>'
};
/** id → {c: 색 클래스, g: 글리프, n: 호기} — 모르는 id 는 별명표를 거쳐 같은 계열로 */
function roomMarkInfo(id){
  const k = String(id == null ? '' : id).toLowerCase().trim();
  const ret = roomRetired(k);                                // 2026-12-17 — 명단에서 뺸 비서의 옛 말은 그 마크 그대로
  if(ret) return ret.mark;
  const al = ROOM_ALIASES[k];
  const key = al || k;
  if(ROOM_MARKS[key]) return ROOM_MARKS[key];
  const m = /^([a-z][a-z_]*?)_?(\d{1,2})$/.exec(key);
  const base = m ? m[1] : key;
  const no = m ? Number(m[2]) : 0;
  const fam = ROOM_MARK_BASE[base];
  if(!fam) return {c: 'mk-me', g: 'me', n: 0};
  const unit = ROOM_MARKS[fam + (no === 2 ? '2' : '')] || ROOM_MARKS[fam + '1'] || ROOM_MARKS.portal;
  return {c: unit.c, g: unit.g, n: no};
}
/** 비서 마크 HTML — 타임라인 아바타·이름·빠른 멘션 칩·지금 작업 중·편대 서람이 같이 쓴다 */
function roomMark(id, opt){
  const o = opt || {};
  const k = String(id == null ? '' : id).toLowerCase().trim();
  const info = roomMarkInfo(k);
  const badge = (!o.mini && info.n) ? '<span class="mk-b">' + info.n + '</span>' : '';
  return '<span class="mk ' + info.c + (info.n >= 2 ? ' v2' : '') + (o.mini ? ' mini' : '') + '"' +
    ' data-mark="' + esc(k) + '"' + (o.title ? ' title="' + esc(o.title) + '"' : '') + ' aria-hidden="true">' +
    (ROOM_GLYPH[info.g] || ROOM_GLYPH.me) + badge + '</span>';
}
function roomAgentById(id){
  const k = String(id == null ? '' : id).toLowerCase().trim();
  if(!k) return null;
  if(k === 'portal' || k === 'me' || k === 'phone' || k === 'telegram') return ROOM_ME;
  for(let i = 0; i < ROOM_AGENTS.length; i++) if(ROOM_AGENTS[i].id === k) return ROOM_AGENTS[i];
  const al = ROOM_ALIASES[k];
  if(al === 'portal') return ROOM_ME;
  if(al) for(let i = 0; i < ROOM_AGENTS.length; i++) if(ROOM_AGENTS[i].id === al) return ROOM_AGENTS[i];
  return roomRetired(k);              // 2026-12-17 — 명단에서 뺸 비서의 옛 말·옛 대상 표시(새 글·멘션 대상은 아니다)
}
/** @이름 → id 표 (명부 이름이 먼저, 빈 부름말만 옛 이름으로 채움) */
function roomMentionMap(){
  const map = {'@전체': 'all'};
  ROOM_AGENTS.forEach(a => { map['@' + a.name] = a.id; map['@' + a.id] = a.id; });
  Object.keys(ROOM_ALIASES).forEach(k => { if(!map['@' + k]) map['@' + k] = ROOM_ALIASES[k]; });
  // 2026-12-06 — 엔진 이름(@제미나이·@정품클로드)도 멘션으로 읽는다. 본문에만 적어도 그 엔진 앞으로 간다.
  //  · ROOM_ALIASES 가 아니라 여기에만 넣는다 — 발신자 판정(roomSenderKey)이 이 이름을 '나'로 오해하지 않게.
  //  · 2026-12-14 — @클로드·@클로드듀엣·@듀엣 은 ROOM_AGENTS(비서) 가 먼저 잡는다(엔진은 @정품클로드).
  ROOM_ENGINE_TARGETS.forEach(t => {
    if(!map['@' + t.id]) map['@' + t.id] = t.id;
    (t.names || []).forEach(nm => { if(!map['@' + nm]) map['@' + nm] = t.id; });
  });
  // 🏷️ 역할 칩(2026-12-14) — @조사 등은 역할 이름 그대로를 값으로 남긴다. 서버가 접수 때 두 계정 중
  //  한가한 쪽으로 배정한다(qqRoleAssign_). 개인 이름과 겹치지 않게 명부(위 루프)가 이긴다면 그 값을 쓴다.
  Object.keys(ROOM_ROLE_MAP).forEach(k => { if(!map[k]) map[k] = k.slice(1); });
  return map;
}
/** 이름 뒤에 글자가 붙으면(@피원님 은 되고 @피원2 는 다른 사람) 멘션 경계 판정 */
function roomMentionBoundary(txt, at){
  const next = txt.charAt(at);
  if(!next) return true;
  if(!/[A-Za-z0-9_-]/.test(next)) return true;
  return /^\d{1,2}(?![A-Za-z0-9_-])/.test(txt.substr(at, 3));
}
/** 본문에 적힌 @이름 → 대상 id. 없으면 '' (긴 이름부터 찾아 @큐투 가 @큐 로 새지 않게) */
function roomTargetFromText(text){
  const s = String(text == null ? '' : text);
  if(s.indexOf('@') < 0) return '';
  const map = roomMentionMap();
  const labels = Object.keys(map).sort((a, b) => b.length - a.length);
  for(let i = 0; i < s.length; i++){
    if(s.charAt(i) !== '@') continue;
    for(let j = 0; j < labels.length; j++){
      const l = labels[j];
      if(s.substr(i, l.length) !== l) continue;
      if(!roomMentionBoundary(s, i + l.length)) continue;
      // 나를 부르는 말(@레이)은 '나'로 읽고 대상은 그대로 둡니다 — 비서 앞으로 보내지 않습니다
      return map[l] === 'portal' ? '' : map[l];
    }
  }
  return '';
}
/** 시트 source → 발신자 키 */
function roomSenderKey(it){
  const s = String((it && it.source) || '').toLowerCase().trim();
  if(s === 'pi1' || s === 'pickle-pi1' || s === 'pickle' || s === 'pk') return 'pi1';
  if(s === 'pi2' || s === 'pickle-pi2') return 'pi2';
  if(s === 'notebook' || s === 'hub-agent' || s === 'nb') return 'notebook';
  if(s === 'telegram' || s === 'tg') return 'telegram';
  if(s === 'phone' || s === 'mobile') return 'phone';
  if(s && s !== 'portal' && roomAgentById(s)) return roomAgentById(s).id;
  return 'portal';
}
/** 나(레이 님)가 보낸 말인가 — 포털·폰·텔레그램은 오른쪽 */
function roomIsMine(it){ const k = roomSenderKey(it); return k === 'portal' || k === 'phone' || k === 'telegram'; }
function roomIsChat(it){ const k = String((it && it.kind) || '').toLowerCase(); return k === 'chat' || k === 'approval'; }
/** 🔔 승인 요청 표시 — 결정 대기 / ✅ 승인됨 / ⏸ 보류 / 🚫 거절됨 (포털 ordApprovalChip 과 같은 말) */
function roomApprovalChip(it){
  const a = it && it.approval;
  const isReq = String((it && it.kind) || '').toLowerCase() === 'approval';
  if(!isReq && !(a && a.decision)) return null;
  const d = a && a.decision;
  if(d === 'approve') return {t: '✅ 승인됨', c: 'ok'};
  if(d === 'reject') return {t: '🚫 거절됨', c: 'bad'};
  if(d === 'hold') return {t: '⏸ 보류', c: ''};
  return {t: '🔔 승인 요청 · 결정 대기', c: 'warn'};
}
/** 머리 아래 배너 — 승인 대기 N건 + 위 3건 제목. 결정은 포털 승인함에서(앱은 대화 전용) */
function roomApprovalBanner(d){
  const items = d && Array.isArray(d.items) ? d.items.filter(x => x && !x.held) : [];
  const n = d && typeof d.count === 'number' ? d.count : items.length;
  if(!n) return '';
  const top = items.slice(0, 3).map(x => {
    const src = String(x.source || '').toLowerCase();
    const a = roomAgentById(src);
    const who = x.approval_kind === 'order' ? '실행 승인' : (a ? a.name : src || '비서');
    const t = (x.approval && x.approval.title) || String(x.summary || '').split('\n')[0];
    return '<li>' + esc(who + ' · ' + roomShort(t, 46)) + '</li>';
  }).join('');
  return '<b>🔔 승인 대기 ' + n + '건</b><span class="apprb-go">포털 승인함에서 결정 ↗</span>' + (top ? '<ul>' + top + '</ul>' : '');
}
/** 대상 — all · 비서 id · portal */
function roomTargetKey(it){
  const t = String((it && it.target) || '').toLowerCase().trim();
  if(t === 'all') return 'all';
  if(t === 'portal' || t === 'phone' || t === 'telegram') return 'portal';
  const a = t ? roomAgentById(t) : null;
  if(a) return a.id;
  return 'notebook';
}
function roomTargetLabel(k){
  if(k === 'all') return {id: 'all', label: '@전체', name: '전체 비서', icon: '👥'};
  if(k === 'portal') return {id: 'portal', label: '@레이', name: '레이 님', icon: '🌐'};
  const et = roomEngineTarget(k);                       // 2026-12-06 — @제미나이·@정품클로드
  if(et) return {id: et.id, label: et.label, name: et.name, icon: et.icon, engine: et.engine};
  const a = roomAgentById(k) || roomAgentById('notebook');
  return {id: a.id, label: '@' + a.name, name: a.name, icon: a.icon};
}
/** 말풍선에 보일 대상 — 엔진 이름으로 부른 줄은 그 이름 그대로(노트북으로 바꿔 쓰지 않는다). */
function roomTargetView(it){
  const raw = String((it && it.target) || '').trim().toLowerCase();
  return roomEngineTarget(raw) ? raw : roomTargetKey(it);
}
/** 답장 말풍선의 주인 — 실제로 답한 비서(replied_by·claimed_by) */
function roomReplyKey(it){
  const st = String((it && it.status) || '').toUpperCase();
  const by = String((it && (it.replied_by || it.claimed_by)) || '').trim();
  const key = by ? roomSenderKey({source: by}) : '';
  if(ROOM_ANSWERED[st] && key && key !== 'portal' && roomAgentById(key)) return key;
  return roomSenderKey(it);
}
function roomReplyWhoKey(it){
  const st = String((it && it.status) || '').toUpperCase();
  if(ROOM_ANSWERED[st]){
    const k = roomReplyKey(it);
    if(k !== 'portal') return k;            // 실제로 답한 비서
    // 답한 사람 기록이 없는 오래된 줄은 "나"가 아니라 **시킨 상대**가 답한 것으로 그린다
    const tg = roomTargetKey(it);
    return tg === 'portal' ? k : (tg === 'all' ? 'notebook' : tg);
  }
  const tg = roomTargetKey(it);
  return (tg === 'all' || tg === 'portal') ? roomSenderKey(it) : tg;
}
/** ↩ 답장을 쓸 때의 대상 — 본문에 @이름이 없으면 '그 원문을 쓴 비서' 앞으로 보낸다(2026-12-02).
 *  · 예전엔 답장에 @를 안 적으면 target='all' 이 되어, 원문을 쓴 비서는 '참고용으로 한 번'만 받고
 *    다른 비서들이 전부 깨어났다 — 답장이 엉뚱한 곳으로 퍼지고 정작 받을 비서는 놓쳤다.
 *  · 레이 님이 쓴 원문(portal)·찾을 수 없는 원문이면 '' — 예전처럼 @전체.
 */
function roomReplyTargetOf(items, replyId){
  const id = String(replyId == null ? '' : replyId).trim();
  if(!id) return '';
  const it = (Array.isArray(items) ? items : []).filter(x => x && String(x.id) === id)[0];
  if(!it) return '';
  const k = roomSenderKey(it);
  const a = (k && k !== 'portal') ? roomAgentById(k) : null;
  return (a && a.id && a.id !== 'portal') ? a.id : '';
}
/** 이 말을 집어 답할 사람이 있는가 (노트북은 실행 오더면 notebook·all, 대화면 notebook 일 때만 — 2026-11-26) */
function roomNeedsWorker(it){
  if(!it) return false;
  const tg = roomTargetKey(it);
  if(tg === 'notebook') return true;
  if(tg === 'all') return !roomIsChat(it);     // @전체 대화는 노트북 몫이 아니다(토큰 절약)
  if(!roomIsChat(it)) return true;
  return roomIsMine(it);
}
/** 비서가 남긴 순수 답장 — 그 말 자체가 내용이라 대기·진행 뱃지를 붙이지 않는다 */
function roomIsPlainReply(it){ return roomIsChat(it) && !roomIsMine(it) && !roomNeedsWorker(it); }
/* ── 🙋 '내 것' 탭 (2026-12-13 A-1/A-2, 회의실 정비안) ─────────────────────
 *  대표가 회의실을 열면 **내가 보낸 일과 그 결과, 내가 고를 것만** 바로 보이게.
 *  보이는 것:
 *   · 내가 보낸 말(portal·phone·telegram)과 그 말의 답장(스레드)
 *   · 대표가 결정할 것(kind:'approval' · WAITING_APPROVAL)
 *   · 대표 앞 보고(target=portal — 비서가 보고로 남긴 말)
 *  안 보이는 것('비서끼리' 탭으로):
 *   · 비서끼리 지시·'편대 감시'(pi2 주기 보고) 같은 비서 간 말
 *   · 서버 자동 경고(payload.notice:true — '[자동 경고] 안 처리한 말이 쌓여 있어요')
 *   · 결과 없는 '✅ 완료' 확인 답장
 *  감시·자동 경고는 상단 챙길 것(#attn)·편대 현황(서랍)의 숫자로만 본다(2026-12-13 A-2). */
function roomIsNotice(it){
  if(!it) return false;
  if(String(it.notice != null ? it.notice : '') === 'true') return true;
  const p = it.payload;
  if(p && typeof p === 'object' && p.notice === true) return true;
  // payload 는 문자열로 오는 게 원칙 — 서버 queue_list 는 파싱한 칸만 준다. 문자열이면 싸게 본다.
  if(typeof p === 'string' && /"notice"\s*:\s*true/.test(p)) return true;
  return false;
}
/** 자동 경고 머리글 — 서버가 notice:true 로 싣지만, 옛 배포 줄은 본문 머리로 알아본다 */
const ROOM_AUTO_WARN_RE = /^\[자동 경고\]/;
function roomIsAutoWarn(it){
  if(roomIsNotice(it)) return true;
  return ROOM_AUTO_WARN_RE.test(String(roomMsgText(it) || '').trim());
}
/** '편대 감시' — 피투(pi2)가 주기적으로 남기는 상황 보고. 본문 꼬리표로 알아본다 */
const ROOM_WATCH_RE = /【?\s*편대\s*감시\s*】?/;
function roomIsWatch(it){
  if(roomSenderKey(it) !== 'pi2') return false;
  return ROOM_WATCH_RE.test(String(roomMsgText(it) || '')) || ROOM_WATCH_RE.test(String(it.summary || ''));
}
/** 이 말이 '내 것'(레이 님 화면 첫 탭)에 보이는가 */
function roomIsMyThing(it, items){
  if(!it || !it.id) return false;
  if(roomIsMine(it)) return true;                                  // 내가 보낸 말 전부
  const st = String((it && it.status) || '').toUpperCase();
  if(String((it && it.kind) || '').toLowerCase() === 'approval') return true;   // 결정할 것
  if(st === 'WAITING_APPROVAL') return true;                       // 실행 승인 대기
  if(roomTargetKey(it) === 'portal') return true;                  // 내 앞 보고
  // 내 말에 달린 답장(스레드) — 내가 시킨 일의 결과다
  const rid = roomReplyToId(it);
  if(rid && (Array.isArray(items) ? items : []).some(x => x && x.id === rid && roomIsMine(x))) return true;
  return false;
}
function roomShowReply(it){
  // 나(portal)에게 온 오더를 내가 답한 것처럼 그리지 않는다 — 답한 주체를 모를 때의 자리표시
  if(roomIsMine(it) && roomReplyWhoKey(it) === 'portal') return false;
  if(!roomIsPlainReply(it)) return true;
  if(String((it && it.status) || '').toUpperCase() === 'PENDING') return false;
  const t = String((it && (it.result || it.error)) || '').trim();
  return !!t && t !== roomMsgText(it);
}
const ROOM_NOTE_RE = /\s*\[워커 규칙\][\s\S]*$/;
function roomStripNote(s){ return String(s == null ? '' : s).replace(ROOM_NOTE_RE, '').trim(); }
function roomSumLine(it){ return roomStripNote(it && it.summary).replace(/^(?:클로드|프롬프트):\s*/, ''); }
/** 말풍선 본문 — 큐가 붙인 머리말·규칙 문구를 덜어낸다 */
function roomMsgText(it){
  let s = roomSumLine(it);
  if(roomIsChat(it)) return s;
  // 꼬리표는 순서가 바뀌어 와도(“… (파일 수정) · 엔진 claude”) 둘 다 떼어낸다
  s = s.replace(/[ \t]*·[ \t]*엔진[ \t]+[A-Za-z]+[ \t]*$/, '');
  s = s.replace(/[ \t]*\(파일 수정\)[ \t]*$/, '');
  s = s.replace(/[ \t]*·[ \t]*엔진[ \t]+[A-Za-z]+[ \t]*$/, '');
  return s.trim();
}
function roomStatus(it){
  const st = String((it && it.status) || '').toUpperCase();
  return ROOM_STATUS[st] || {t: st || '—', c: 'sys'};
}
function roomReplyAt(it){
  const st = String((it && it.status) || '').toUpperCase();
  if(st === 'DONE' || st === 'FAILED' || st === 'REJECTED' || st === 'EXPIRED' || st === 'REVIEW_NEEDED' || st === 'TIMEOUT_REVIEW')
    return it.finished_at || it.started_at || it.claimed_at || it.created_at || '';
  return it.beat_at || it.started_at || it.claimed_at || it.created_at || '';
}
function roomSameDay(a, b){ return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
/** 시각 — 오늘이면 20:46, 아니면 11/24 20:46 */
function roomWhen(iso, now){
  const t = Date.parse(String(iso || ''));
  if(!isFinite(t)) return '';
  const d = new Date(t), n = new Date(isFinite(now) ? now : Date.now());
  const hm = roomPad(d.getHours()) + ':' + roomPad(d.getMinutes());
  return roomSameDay(d, n) ? hm : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
}
function roomClock(iso){ return roomWhen(iso); }
/** 날짜 구분선 — 오늘 · 어제 · 11월 24일 */
function roomDay(iso, now){
  const t = Date.parse(String(iso || ''));
  if(!isFinite(t)) return '';
  const d = new Date(t), n = new Date(isFinite(now) ? now : Date.now());
  if(roomSameDay(d, n)) return '오늘';
  const y = new Date(n.getTime() - 86400000);
  if(roomSameDay(d, y)) return '어제';
  return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
}
function roomAgo(min){
  const n = roomNum(min);
  if(n === null) return '';
  if(n < 1) return '방금';
  if(n < 60) return Math.round(n) + '분 전';
  const h = Math.floor(n / 60), m = Math.round(n % 60);
  if(h < 24) return m ? h + '시간 ' + m + '분 전' : h + '시간 전';
  return Math.floor(h / 24) + '일 전';
}
/** 받침에 맞는 조사 — '부이'→가, '노트북'→이, 모르는 글자(영문)는 '이(가)' */
function roomJosa(word, withBatchim, noBatchim){
  const s = String(word || '').trim();
  const last = s.charCodeAt(s.length - 1);
  if(last >= 0xAC00 && last <= 0xD7A3) return ((last - 0xAC00) % 28) ? (withBatchim || '이') : (noBatchim || '가');
  return (withBatchim || '이') + '(' + (noBatchim || '가') + ')';
}
/** 잔여 % → 상태 (포털과 같은 기준: 위험 <10 · 임박 <30) */
function roomUseState(pct){
  const n = roomNum(pct);
  if(n === null) return 'unknown';
  if(n < 10) return 'danger';
  if(n < 30) return 'soon';
  return 'ok';
}
const ROOM_WS_LABEL = {'gaegyebu': '가계부', 'content-hub': '콘텐츠 허브', 'smartstore-hub': '스마트스토어', 'plannermate-app': '플래너메이트', 's2ongrae.github.io': '포털', 'hub-agent': '허브 에이전트 (노트북)'};
function roomWsName(w){ return ROOM_WS_LABEL[w] || String(w || '기본'); }
/** 보낼 작업 위치 — 저장값이 허용 목록에 있으면 그것, 없으면 hub-agent, 그것도 없으면 첫 번째 */
function roomWsPick(list, saved){
  const arr = (Array.isArray(list) ? list : []).map(String).filter(Boolean);
  const s = String(saved || '');
  if(s && arr.indexOf(s) >= 0) return s;
  if(arr.indexOf('hub-agent') >= 0) return 'hub-agent';
  return arr[0] || '';
}
/* ─────────────────────────────────────────────────────────
   📊 사용량 표시 — 포털 PR #4(비서 사용량 자동 연동)와 같은 규칙
   · 카드 하나의 상태 = ① 이번 주기에 들어온 숫자 → ② 가동 신호 → ③ 미확인
   · 04:00(일일) · 월요일 09:00(주간) 리셋이 지나면 지난 %는 화면이 스스로 내린다
     (어제 숫자가 오늘 것처럼 남지 않게).
   · 숫자를 안 내는 계정(피클 무료 등)은 살아 있다는 신호만으로 '가동 중 · 잔여 비공개'.
   · 숫자를 지어내지 않는다 — %는 비서의 usage_report 또는 사람의 '잔여 입력'만 채운다.
   ───────────────────────────────────────────────────────── */
const ROOM_USE_TXT = {danger: '위험', soon: '임박', ok: '정상', na: '비공개', unknown: '미확인'};
const ROOM_USE_ALIVE_MIN = 24 * 60;   // 하루 넘게 신호가 없으면 '가동 중'이라 말하지 않는다
/** 리셋 주기 — 피클 크레딧은 매일 04:00, 회사 PC 주간 한도만 월요일 09:00 */
function roomResetOf(id){ return String(id) === 'pc' ? 'weekly' : 'daily04'; }
/** 이번 주기의 시작(ms) — 일일 04:00 · 주간 월요일 09:00 (포털 useCycleStart 와 같은 셈) */
function roomCycleStart(id, now){
  const t = new Date(roomNum(now) === null ? Date.now() : roomNum(now));
  if(roomResetOf(id) === 'weekly'){
    const at = new Date(t.getTime());
    at.setHours(9, 0, 0, 0);
    let back = (at.getDay() - 1 + 7) % 7;                  // 이번 주 월요일까지 거슬러
    if(back === 0 && t.getTime() < at.getTime()) back = 7; // 월요일 09:00 전이면 지난 월요일
    at.setDate(at.getDate() - back);
    return at.getTime();
  }
  const at = new Date(t.getTime());
  at.setHours(4, 0, 0, 0);
  if(at.getTime() > t.getTime()) at.setDate(at.getDate() - 1);
  return at.getTime();
}
/** 이번 주기에 들어온 보고인가 — 리셋 전에 받은 %는 이미 무효라 '지난 값'으로 본다 */
function roomUseFresh(id, x, now){
  if(!x || roomNum(x.pct) === null) return false;
  const at = Date.parse(String(x.at || ''));
  if(!isFinite(at)) return false;                        // 시각 없는 옛 기록은 믿지 않는다
  return at >= roomCycleStart(id, now);
}
/** 다음 리셋 시각(ms) — 일일 04:00 · 주간 월요일 09:00 */
function roomResetAt(id, now){
  const t = new Date(roomNum(now) === null ? Date.now() : roomNum(now));
  if(roomResetOf(id) === 'weekly'){
    const at = new Date(t.getTime());
    at.setHours(9, 0, 0, 0);
    let add = (1 - at.getDay() + 7) % 7;                    // 1 = 월요일
    if(add === 0 && t.getTime() >= at.getTime()) add = 7;
    at.setDate(at.getDate() + add);
    return at.getTime();
  }
  const at = new Date(t.getTime());
  at.setHours(4, 0, 0, 0);
  if(at.getTime() <= t.getTime()) at.setDate(at.getDate() + 1);
  return at.getTime();
}
/** '리셋 5시간 31분 후' */
function roomResetText(id, now){
  const t = roomNum(now) === null ? Date.now() : roomNum(now);
  const left = roomResetAt(id, t) - t;
  if(!(left > 0)) return '곧 리셋';
  const m = Math.ceil(left / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if(d > 0) return '리셋 ' + d + '일 ' + (h % 24) + '시간 후';
  if(h > 0) return '리셋 ' + h + '시간 ' + (m % 60) + '분 후';
  return '리셋 ' + Math.max(1, m) + '분 후';
}
/**
 * 상태 파일/서버 응답 → 비서 신호 {at, state} (없으면 null).
 *  · 서버 agent_status: {agent, updated_at} · {pi2:{agent,updated_at}} · {pc:{state,updated_at}}
 *  · 저장소 status/agent.json 도 같은 모양이라 그대로 읽힌다.
 */
function roomSignalOf(d, id){
  if(!d || !id) return null;
  const of = (o, at) => {
    if(!o || !at) return null;
    return {at: String(at), state: String(o.state || (o.agent && o.agent.state) || '')};
  };
  if(id === 'pi1') return of(d.agent, d.updated_at);
  if(id === 'pi2'){
    if(d.pi2 && d.pi2.agent) return of(d.pi2.agent, d.pi2.updated_at);  // 저장소 파일 모양
    if(d.pi2 && d.pi2.updated_at) return {at: String(d.pi2.updated_at), state: String(d.pi2.state || '')};  // agent_beat 모양
    return null;
  }
  if(id === 'pc') return (d.pc && d.pc.updated_at) ? {at: String(d.pc.updated_at), state: String(d.pc.state || '')} : null;
  if(id === 'notebook') return (d.direct && d.direct.updated_at) ? {at: String(d.direct.updated_at), state: String(d.direct.state || '')} : null;
  return null;
}
/** 상태 파일 하나에서 id 별 신호를 뽑는다 — 파일마다 모양이 달라서(as) 여기서 맞춘다 */
function roomSignalsFrom(d, as){
  const out = {};
  if(!d) return out;
  if(as === 'pi2'){                       // status/pi2.json 은 {agent, updated_at} 한 사람 모양
    if(d.agent && d.updated_at) out.pi2 = {at: String(d.updated_at), state: String(d.agent.state || '')};
    return out;
  }
  ['pi1', 'pi2', 'pc', 'notebook'].forEach(id => {
    const sig = roomSignalOf(d, id);
    if(sig) out[id] = sig;
  });
  return out;
}
/** 신호가 몇 분 전인가 (모르면 null) */
function roomSignalMin(sig, now){
  const t = Date.parse(String((sig && sig.at) || ''));
  if(!isFinite(t)) return null;
  const n = roomNum(now) === null ? Date.now() : roomNum(now);
  return Math.max(0, Math.round((n - t) / 60000));
}
/** 하루 넘게 소식이 없으면 살아 있다고 말하지 않는다(쉬는 중일 수도, 한도가 끝났을 수도) */
function roomSignalLive(sig, now){
  const m = roomSignalMin(sig, now);
  return m !== null && m <= ROOM_USE_ALIVE_MIN;
}
/** 기기 신호(sigs)에 회의실 최근 활동(act)·노트북 하트비트(hb)를 더 최신인 쪽으로 합친다(원본 불변) */
function roomMergeActivitySignals(sigs, act, hb, now){
  const t = roomNum(now) === null ? Date.now() : roomNum(now);
  const out = Object.assign({}, sigs && typeof sigs === 'object' ? sigs : {});
  const take = (id, min, state) => {
    if(!id || typeof min !== 'number' || !isFinite(min) || min < 0) return;
    const cur = roomSignalMin(out[id], t);
    if(cur === null || min < cur){
      out[id] = {at: new Date(t - min * 60000).toISOString(), state: state || 'active'};
    }
  };
  if(act && typeof act === 'object'){
    Object.keys(act).forEach(id => take(id, roomNum(act[id]), 'active'));
  }
  const h = hb && hb.heartbeat;
  if(h && h.state && h.state !== 'unknown') take('notebook', roomNum(h.min), String(h.state));
  return out;
}
/** 카드 하나의 상태 — 이번 주기 숫자 → 가동 신호 → 미확인 순으로 본다 */
function roomStateOf(id, x, sig, now){
  if(roomUseFresh(id, x, now)) return roomUseState(x.pct);
  if(roomSignalLive(sig, now)) return 'na';
  return 'unknown';
}
/**
 * 한 줄에 그릴 것 — 상태·숫자·설명. 숫자는 지어내지 않고, 지난 값은 지웠다고 말한다.
 *  · 잔여 N%      (이번 주기 보고)          · 보고 11분 전
 *  · 잔여 비공개  (가동 신호만 있을 때)     · 가동 중 · 신호 3시간 전
 *  · — 새 보고 대기 (리셋 지난 값)          · 리셋 지남 · 지난 값 85%는 지웠어요
 *  · — 미확인     (아무 신호도 없음)
 */
function roomUseView(id, x, sig, now){
  const t = roomNum(now) === null ? Date.now() : roomNum(now);
  const st = roomStateOf(id, x, sig, t);
  const fresh = roomUseFresh(id, x, t);
  const pct = fresh ? Math.max(0, Math.min(100, Number(x.pct))) : null;
  const m = roomSignalMin(sig, t);
  let label, note = '';
  if(pct !== null){
    label = '잔여 ' + (Math.round(pct * 10) / 10) + '%';
    const at = Date.parse(String(x.at || ''));
    if(isFinite(at)) note = '보고 ' + roomAgo(Math.max(0, (t - at) / 60000));
    if(x && x.note) note += (note ? ' · ' : '') + String(x.note);
  } else if(st === 'na'){
    label = '잔여 비공개';
    note = (String((sig && sig.state) || '').toLowerCase() === 'working' ? '작업 중' : '가동 중') +
      (m !== null ? ' · 신호 ' + roomAgo(m) : '');
    if(x && roomNum(x.pct) !== null) note += ' · 지난 값 ' + (Math.round(Number(x.pct) * 10) / 10) + '% 지움';
  } else if(x){
    label = '— 새 보고 대기';
    note = '리셋 지남 · 지난 값 ' + (Math.round(Number(x.pct) * 10) / 10) + '%는 지웠어요';
  } else {
    label = '— 미확인';
  }
  return {state: st, pct: pct, label: label, note: note, stale: !fresh && !!x && roomNum(x.pct) !== null};
}
/** 요약 알약 — 위험·임박·정상·비공개·미확인 (포털 사용량판과 같은 다섯 칸) */
function roomUseSummary(ids, usage, sigs, now){
  const c = {danger: 0, soon: 0, ok: 0, na: 0, unknown: 0};
  (Array.isArray(ids) ? ids : []).forEach(id => {
    c[roomStateOf(id, usage && usage[id], sigs && sigs[id], now)]++;
  });
  return c;
}

/** 보고서 '협업 필요' 줄 — @ 없이 적은 이름도 칩으로(2026-11-26, 포털·서버와 같은 규칙) */
const ROOM_COLLAB_HEAD_RE = /^[ \t]*(?:[-*•·][ \t]*)?[*_]{0,2}(?:\[?\d{1,2}\]?[.)]?[ \t]*)?[*_]{0,2}협업[ \t]*필요[*_]{0,2}[ \t]*[:：][*_]{0,2}[ \t]*/;
const ROOM_COLLAB_STOP_RE = /^[ \t]*[*_]{0,2}(?:\d{1,2}[.)][ \t]*\S|#{1,6}[ \t]*\S)/;
const ROOM_COLLAB_NONE_RE = /^(?:[-–—·]|없음|없슴|없어|없어요|없다|없습니다|해당\s*없음|none|n\/a|n\.a\.?)$/i;
const ROOM_JOSA = ['에서','에게','한테','으로','부터','까지','처럼','보다','만큼','조차','마저','님','이','가','은','는','을','를','의','에','께','도','만','과','와','랑','로'];
function roomCollabHit(s, i, len){
  if(i > 0 && /[가-힣A-Za-z0-9_@-]/.test(s.charAt(i - 1))) return false;
  const j = i + len;
  if(j >= s.length) return true;
  const c = s.charAt(j);
  if(/[A-Za-z0-9_-]/.test(c)) return false;
  if(!/[가-힣]/.test(c)) return true;
  for(let k = 0; k < ROOM_JOSA.length; k++){
    const jo = ROOM_JOSA[k];
    if(s.substr(j, jo.length) !== jo) continue;
    const n = j + jo.length;
    if(n >= s.length) return true;
    if(!/[가-힣A-Za-z0-9_-]/.test(s.charAt(n))) return true;
  }
  return false;
}
/** 본문 속 @이름 → 칩 (이미 esc() 한 문자열에만 적용) */
function roomMentionHtml(s){
  const txt = String(s == null ? '' : s);
  const map = roomMentionMap();
  const labels = Object.keys(map).sort((a, b) => b.length - a.length);
  if(!labels.length) return txt;
  const bare = {};
  const bareLabels = [];
  labels.forEach(l => { if(l.charAt(0) !== '@') return; const nm = l.slice(1); if(!nm || map[l] === 'all') return; bare[nm] = map[l]; bareLabels.push(nm); });
  bareLabels.sort((a, b) => b.length - a.length);
  const chip = (hit, id) => {
    const a = id === 'all' ? null : roomAgentById(id);
    return '<b class="mt w-' + esc(a ? a.color : 'all') + '" title="협업 줄에서 알아본 이름">' + hit + '</b>';
  };
  const lines = txt.split('\n');
  let collab = false;
  return lines.map(line => {
    const head = ROOM_COLLAB_HEAD_RE.exec(line);
    if(head) collab = true;
    else if(!line.trim()) collab = false;
    else if(collab && ROOM_COLLAB_STOP_RE.test(line)) collab = false;
    const skipBare = !collab || (head && ROOM_COLLAB_NONE_RE.test(line.slice(head[0].length).trim()));
    let out = '', i = 0;
    while(i < line.length){
      if(line.charAt(i) === '@'){
        let hit = '';
        for(let j = 0; j < labels.length; j++){
          const l = labels[j];
          if(line.substr(i, l.length) !== l) continue;
          if(!roomMentionBoundary(line, i + l.length)) continue;
          hit = l; break;
        }
        if(hit){
          const id = map[hit];
          const a = id === 'all' ? null : roomAgentById(id);
          out += '<b class="mt w-' + esc(a ? a.color : 'all') + '">' + hit + '</b>';
          i += hit.length;
          continue;
        }
      }
      if(!skipBare && bareLabels.length){
        const b = bareLabels.filter(l => line.substr(i, l.length) === l)[0];
        if(b && roomCollabHit(line, i, b.length)){
          out += chip(b, bare[b]);
          i += b.length;
          continue;
        }
      }
      out += line.charAt(i);
      i++;
    }
    return out;
  }).join('\n');
}
/** 🤝 답장이 부른 스레드 참여자 — 서버가 payload.notify 로 내려준 id 배열(2026-12-03 → 2026-12-08)
 *  2026-12-03: "협업 요청 후 답장을 남길 때 … 원 요청자도 @멘션 태그가 달려 알림을 받고 내용을 바로 볼 수 있게".
 *  2026-12-08: 원 요청자 한 명이 아니라 **reply_to 스레드에 참여한 비서 전부**가 알림을 받는다
 *   (레이 님 Q-20261208-115638-7ycm) — 본문에 @를 다시 쓰지 않아도 서버가 참여자를 실어 보낸다. */
function roomNotifyIds(it){
  const raw = it && it.notify;
  const m = Array.isArray(raw) ? raw : (raw == null || raw === '' ? [] : [raw]);   // 문자 하나로 와도 읽는다(모양 방어)
  const out = [];
  m.forEach(x => {
    const k = String(x == null ? '' : x).trim().toLowerCase();
    if(!k || k === 'portal' || k === 'all' || k === 'notebook') return;
    if(out.indexOf(k) < 0) out.push(k);
  });
  return out.slice(0, 5);   // 서버 QQ_NOTIFY_MAX 와 같은 상한
}
/** 답장 말풍선 아래 `@부이 스레드 알림` 칩 — 알림이 간 사람을 보이게(없으면 빈 문자열) */
function roomNotifyHtml(it){
  const list = roomNotifyIds(it);
  if(!list.length) return '';
  return '<div class="ntf" aria-label="스레드 참여자 알림">' + list.map(id => {
    const a = roomAgentById(id);
    const nm = a ? a.name : id;
    return '<span class="ntf-c" title="이 답장이 그 스레드에 참여한 비서에게 바로 알려졌어요"><b class="mt">@' + esc(nm) + '</b> 스레드 알림</span>';
  }).join('') + '</div>';
}
/** 🔐 안전한 외부 링크 검증 — http(s) 만 허용, 따옴표·꺾쇠·위험 스킴 차단 */
function roomSafeUrl(u){
  const raw = String(u == null ? '' : u).trim();
  const decoded = raw.replace(/&amp;/g, '&');
  if(!/^https?:\/\/[^\s"'<>]{3,1000}$/i.test(decoded)) return '';
  if(/&quot;|&#39;|&lt;|&gt;/i.test(raw)) return '';
  return decoded;
}
/** 🔐 안전한 MIME 검증 — inline 실행 가능(HTML·SVG) 여부 판별 */
function roomSafeMime(m){
  const raw = String(m == null ? '' : m).trim().toLowerCase().split(';')[0].trim();
  const ok = /^[a-z0-9][a-z0-9.+-]{0,40}\/[a-z0-9][a-z0-9.+-]{0,60}$/.test(raw);
  const mime = ok ? raw : 'application/octet-stream';
  const inlineUnsafe = mime === 'text/html' || mime === 'image/svg+xml' || mime === 'application/xhtml+xml';
  return {mime: mime, safe: ok && !inlineUnsafe, inlineUnsafe: inlineUnsafe};
}
/** 링크 — [이름](주소) 과 맨 주소를 둘 다 <a> 로. 두 번 감싸지 않게 자리표시자를 거친다 */
function roomLinks(s){
  const links = [];
  let h = String(s).replace(/\[([^\]\n]{1,80})\]\((https?:\/\/[^\s)]+)\)/g, (m, label, url) => {
    const safe = roomSafeUrl(url);
    if(!safe) return m;
    links.push('<a href="' + esc(safe) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>');
    return '\u0001' + (links.length - 1) + '\u0001';
  });
  h = h.replace(/https?:\/\/[^\s<]+/g, (m) => {
    const clean = m.replace(/[),.!?]+$/, '');          // 문장 끝 구두점은 링크 밖으로
    const tail = m.slice(clean.length);
    const safe = roomSafeUrl(clean);
    if(!safe) return m;
    links.push('<a href="' + esc(safe) + '" target="_blank" rel="noopener noreferrer">' + esc(safe) + '</a>');
    return '\u0001' + (links.length - 1) + '\u0001' + tail;
  });
  return h.replace(/\u0001(\d+)\u0001/g, (m, i) => links[Number(i)] || '');
}
function roomMdInline(t){
  return String(t).split('\n').map(line => {
    let h = line;
    h = h.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    h = h.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/^#{1,3}\s+(.*)$/, '<b class="h3">$1</b>');
    const li = /^([ \t]*)[-*•]\s+(.*)$/.exec(h);
    if(li) h = li[1] + '<span class="li">•</span> ' + li[2];
    h = roomLinks(h);
    return roomMentionHtml(h);
  }).join('\n');
}
/** 아주 작은 마크다운 — 먼저 전부 escape 하고, 코드블록·굵게·목록·링크·멘션만 */
/** 비서가 줄바꿈을 두 번 이스케이프해 보낸 글(`\\n` 이 글자로 남음)을 되살린다 — 진짜 줄바꿈이 하나도 없을 때만
 *  (2026-12-03 실측: 큐투 답장이 "…입니다.\n\n1) 보안" 으로 찍혔다). 진짜 줄바꿈이 섞인 글은 코드·경로일 수 있어 건드리지 않는다. */
function roomUnescapeNl(t){
  const s = String(t == null ? '' : t);
  if(/[\r\n]/.test(s) || s.indexOf('\\n') < 0) return s;
  return s.replace(/\\r\\n|\\n/g, '\n');
}
function roomMd(raw){
  const s = esc(roomUnescapeNl(raw)).replace(/\r\n?/g, '\n');
  const parts = s.split('```');
  let out = '';
  for(let i = 0; i < parts.length; i++){
    if(i % 2 === 1){
      out += '<pre class="code">' + parts[i].replace(/^\n/, '').replace(/\n$/, '') + '</pre>';
      continue;
    }
    out += roomMdInline(parts[i]);
  }
  return out;
}
/** 최근 활동 지도 — id → 몇 분 전 (말한 사람 · 실제로 답한 비서만) */
function roomLastActivity(items, now){
  const at = isFinite(now) ? now : Date.now();
  const out = {};
  (Array.isArray(items) ? items : []).forEach(it => {
    if(!it) return;
    const keys = [roomSenderKey(it)];
    const st = String(it.status || '').toUpperCase();
    // 대상을 활동으로 세지 않는다 — "@큐 앞에 남긴 말"은 큐가 말한 게 아니다
    if(ROOM_ANSWERED[st] && (it.replied_by || it.claimed_by)) keys.push(roomReplyKey(it));
    const t = Date.parse(String(it.created_at || '')) || 0;
    const rt = Date.parse(String(roomReplyAt(it) || '')) || 0;
    keys.forEach(k => {
      if(!k || k === 'portal') return;
      const best = Math.max(t, rt);
      if(!best) return;
      const prev = out[k];
      const cur = Math.max(0, (at - best) / 60000);
      if(prev === undefined || cur < prev) out[k] = cur;
    });
  });
  return out;
}
/** 머리말 온라인 수 — 노트북은 하트비트 10분, 비서는 최근 30분 활동 */
function roomOnlineCount(items, hb, now){
  const act = roomLastActivity(items, now);
  let n = 0;
  ROOM_AGENTS.forEach(a => {
    if(a.id === 'notebook') return;
    const m = act[a.id];
    if(m !== undefined && m <= 30) n++;
  });
  const h = hb && hb.heartbeat;
  if(h && roomNum(h.min) !== null && h.min < 10 && h.state && h.state !== 'unknown') n++;
  return n;
}

/* ─────────────────────────────────────────────────────────
   🔴 지금 작업 중 · 누가 일하는지 (2026-11-26)
   · "작업중인 리스트" = 처리할 사람이 있는 오더(대기·실행·승인·검토).
     순수 답장은 일이 아니므로 뺀다(포털 ordLiveList 와 같은 규칙).
   · “누가 일하나” = ① 그 일을 잡고 있나 → ② 한도 0 인가 → ③ 최근 30분 신호/활동
     → ④ 하루 안 신호(쉬는 중) → ⑤ 하루 넘음(응답 없음) → ⑥ 신호 없음(미확인)
   · 숫자·상태를 지어내지 않는다. 근거가 없으면 '미확인'으로 남긴다.
   ───────────────────────────────────────────────────────── */
const ROOM_LIVE_ST = {RUNNING: '실행 중', WAITING_APPROVAL: '승인 대기', REVIEW_NEEDED: '검토 필요', PENDING: '차례 대기'};
const ROOM_LIVE_CLS = {RUNNING: 'run', WAITING_APPROVAL: 'wait', REVIEW_NEEDED: 'wait', PENDING: 'pend'};
const ROOM_LIVE_RANK = {RUNNING: 0, WAITING_APPROVAL: 1, REVIEW_NEEDED: 2, PENDING: 3};
const ROOM_ACT_TXT = {work: '작업 중', limit: '한도 소진', wait: '대기', idle: '쉬는 중', out: '응답 없음', unknown: '미확인'};
const ROOM_ACT_WAIT_MIN = 30;      // 30분 안에 신호·말이 있으면 곁에 있는 것(=대기)
const ROOM_LIVE_MAX = 3;           // 판에 보이는 작업 줄은 3개까지 — 나머지는 타임라인에서

/** 이 오더를 지금 누가 하고 있나 — 실행 중이면 잡은 사람(claimed_by), 아니면 받을 사람. @전체는 주인 없음 */
function roomLiveOwner(it){
  const st = String((it && it.status) || '').toUpperCase();
  if(!ROOM_LIVE_ST[st]) return '';
  if(st === 'RUNNING' && it.claimed_by) return roomSenderKey({source: it.claimed_by});
  const k = roomTargetKey(it);
  if(k === 'all') return '';
  if(!String((it && it.target) || '').trim()){          // 대상 칸이 빈 옛 줄 — 본문 @이름으로 한 번 더
    const m = roomTargetFromText(roomMsgText(it));
    if(m && m !== 'all') return m;
  }
  return k;
}
/** 지금 도는 일 — 실행 중 → 승인·검토 → 차례 대기 순, 같은 상태면 먼저 접수된 것부터 */
function roomLiveItems(items){
  const out = [];
  (Array.isArray(items) ? items : []).forEach(it => {
    const st = String((it && it.status) || '').toUpperCase();
    // 🔔 승인 요청은 레이 님 결정 대기 — 작업 리스트가 아니라 승인 배너로(2026-11-27)
    if(!it || !ROOM_LIVE_ST[st] || roomIsPlainReply(it) || String(it.kind || '').toLowerCase() === 'approval') return;
    out.push({it: it, state: st, owner: roomLiveOwner(it)});
  });
  out.sort((a, b) => (ROOM_LIVE_RANK[a.state] - ROOM_LIVE_RANK[b.state]) ||
    (String(a.it.created_at || '') < String(b.it.created_at || '') ? -1 : 1));
  return out;
}
/** 실행은 시작 시각부터, 대기는 접수 시각부터 잰다 */
function roomLiveSince(it){
  const st = String((it && it.status) || '').toUpperCase();
  if(st === 'RUNNING'){
    const t = Date.parse(String((it && (it.started_at || it.claimed_at)) || ''));
    if(isFinite(t)) return t;
  }
  const c = Date.parse(String((it && it.created_at) || ''));
  return isFinite(c) ? c : 0;
}
/** 카드에 쓸 한 줄 — 워커 규칙 문구·'클로드:' 머리말을 뗄 본문(포털과 같은 규칙) */
function roomLiveWhat(it){
  const s = String(roomMsgText(it) || '').replace(/\s+/g, ' ').trim();
  return s.length > 70 ? s.slice(0, 70) + '…' : s;
}
/** 경과를 짧게 — 12초 · 3분 · 1시간 5분 */
function roomDur(ms){
  const n = roomNum(ms);
  if(n === null || n < 0) return '';
  const s = Math.max(0, Math.round(n / 1000));
  if(s < 60) return s + '초';
  const m = Math.floor(s / 60);
  if(m < 60) return m + '분';
  const h = Math.floor(m / 60);
  return h + '시간' + (m % 60 ? ' ' + (m % 60) + '분' : '');
}
/** 비서 한 명의 지금 — 작업 중 → 한도 소진 → 대기 → 쉬는 중 → 응답 없음/미확인 */
function roomAgentAct(id, items, sigs, usage, hb, now){
  const k = String(id || '');
  const t = roomNum(now) === null ? Date.now() : now;
  if(!k) return {state: 'unknown', n: 0, min: null};
  const live = roomLiveItems(items).filter(x => x.owner === k);
  if(live.length) return {state: 'work', n: live.length, min: null};
  let min = roomSignalMin(sigs && sigs[k], t);
  const act = roomLastActivity(items, t)[k];
  if(act !== undefined && (min === null || act < min)) min = act;
  if(k === 'notebook'){                            // 노트북은 하트비트가 살아 있는 신호
    const h = hb && hb.heartbeat;
    const hm = (h && h.state && h.state !== 'unknown') ? roomNum(h.min) : null;
    if(hm !== null && (min === null || hm < min)) min = hm;
  }
  const x = usage && usage[k];
  if(roomUseFresh(k, x, t) && roomNum(x.pct) !== null && Number(x.pct) <= 0) return {state: 'limit', n: 0, min: min};
  if(min === null) return {state: 'unknown', n: 0, min: null};
  if(min <= ROOM_ACT_WAIT_MIN) return {state: 'wait', n: 0, min: min};
  if(min <= ROOM_USE_ALIVE_MIN) return {state: 'idle', n: 0, min: min};
  return {state: 'out', n: 0, min: min};
}
/** 작업 중/한도/대기/쉬는 중/응답 없음/미확인 몇 명인가 */
function roomActCounts(ids, items, sigs, usage, hb, now){
  const c = {work: 0, limit: 0, wait: 0, idle: 0, out: 0, unknown: 0};
  (Array.isArray(ids) ? ids : []).forEach(id => { c[roomAgentAct(id, items, sigs, usage, hb, now).state]++; });
  return c;
}

/* ─────────────────────────────────────────────────────────
   🧭 비서별 1:1 방 (2026-12-03)
   레이 님: "내가 어떤 ai 누르면 걔랑 1:1 채팅방 처럼 보여줘 … 그 채팅방에선 걔가 한 일
            진행중인 일 같은거 볼수있게"
   · 방(DM)을 고르면 타임라인은 **그 비서와 얽힌 말만** — 내가 걔에게 한 말 · 걔가 한 말 ·
     나를 멘션한 말 · 걔가 맡아 처리한 말. 다른 비서끼리 오간 말은 이 방에 오지 않는다.
   · 보내기 대상은 그 비서로 고정(본문에 다른 @이름을 적으면 그쪽이 이긴다 — 실수로 못 바꾸는 것보다 낫다).
   · 방 안의 '한 일·진행 중인 일'은 실행 중 / 승인·검토 / 차례 대기 / 최근 완료 네 칸으로 센다.
     순수 답장(그 비서가 나에게 건 잡담)은 '일'이 아니므로 뺀다 — roomLiveItems 와 같은 규칙.
   ───────────────────────────────────────────────────────── */
const ROOM_DM_DONE_MAX = 6;      // 완료 칸에 보이는 최근 건수(나머지는 타임라인에서)
/** 방으로 고를 수 있는 비서인가 — 나(portal)·전체(all)는 방이 아니다 */
function roomDmValid(id){
  const k = String(id == null ? '' : id).toLowerCase().trim();
  if(!k || k === 'all' || k === 'portal' || k === 'me') return false;
  const a = roomAgentById(k);
  return !!(a && a.id && a.id !== 'portal');
}
/** 방 이름 — 머리말에 쓸 {title, name, icon} */
function roomDmTitle(id){
  const a = roomDmValid(id) ? roomAgentById(id) : null;
  if(!a) return {title: '💬 AI 비서 회의실', name: '전체 회의실', icon: '🏠'};
  return {title: '💬 ' + a.name + ' 1:1', name: a.name, icon: a.icon || '🤖'};
}
/** 이 말이 그 비서와 얽혔나 — 보냄 · 받음 · 처리 · 답장 · 멘션 */
function roomDmVisible(it, id){
  const k = String(id == null ? '' : id).trim();
  if(!k) return true;
  if(!it) return false;
  if(roomSenderKey(it) === k) return true;
  if(roomTargetKey(it) === k) return true;
  if(['claimed_by', 'replied_by', 'answer_by'].some(f => String(it[f] || '').trim() && roomSenderKey({source: it[f]}) === k)) return true;
  const m = Array.isArray(it.mentions) ? it.mentions : [];
  return m.indexOf(k) >= 0;
}
/** 그 비서의 일 — 실행 중 · 승인·검토 · 차례 대기 · 최근 완료(최신순) */
function roomDmWork(items, id, now){
  const k = String(id == null ? '' : id).trim();
  const out = {run: [], wait: [], pend: [], done: []};
  if(!k) return out;
  const bySince = (a, b) => (roomLiveSince(a) || 0) - (roomLiveSince(b) || 0);
  const doneAt = x => Date.parse(String(roomReplyAt(x) || x.created_at || '')) || 0;
  const byDone = (a, b) => doneAt(b) - doneAt(a);
  (Array.isArray(items) ? items : []).forEach(it => {
    if(!it || !it.id) return;
    const st = String(it.status || '').toUpperCase();
    if(ROOM_LIVE_ST[st]){
      // 승인 요청·순수 답장은 작업이 아니다(레이 님 결정 대기 / 잡담) — '지금 작업 중' 판과 같은 규칙
      if(roomIsPlainReply(it) || String(it.kind || '').toLowerCase() === 'approval') return;
      if(roomLiveOwner(it) !== k) return;
      if(st === 'RUNNING') out.run.push(it);
      else if(st === 'PENDING') out.pend.push(it);
      else out.wait.push(it);                       // WAITING_APPROVAL · REVIEW_NEEDED
      return;
    }
    if(st !== 'DONE' && st !== 'FAILED') return;
    if(roomIsPlainReply(it)) return;
    if(roomReplyWhoKey(it) !== k) return;
    out.done.push(it);
  });
  out.run.sort(bySince); out.wait.sort(bySince); out.pend.sort(bySince);
  out.done.sort(byDone);                             // 완료 시각 최신순
  out.done = out.done.slice(0, ROOM_DM_DONE_MAX);
  return out;
}
/** 방 배지에 쓸 건수 */
function roomDmShort(w){
  const x = w || {};
  const n = a => (Array.isArray(a) ? a.length : 0);
  return {run: n(x.run), wait: n(x.wait), pend: n(x.pend), done: n(x.done), live: n(x.run) + n(x.wait) + n(x.pend)};
}
/** 보낼 대상 — 본문 @이름 → 답장 원문의 주인 → 1:1 방 주인 → @전체 */
function roomSendTarget(text, dm, replyId, items){
  const t = roomTargetFromText(text);
  if(t) return t;
  const r = roomReplyTargetOf(items, replyId);
  if(r) return r;
  return roomDmValid(dm) ? String(dm).trim() : 'all';
}
/** 방 칩 한 줄 — 진행 중 건수 배지에 쓸 값(방마다 몇 건 도는지) */
function roomDmLiveCount(items, id){
  return roomDmShort(roomDmWork(items, id, Date.now())).live;
}

/* ─────────────────────────────────────────────────────────
   🧵 스레드 모아보기 (2026-12-03)
   · 답장 사슬(reply_to)로 이어진 말이 2개 이상인 줄만 모아 최근 순으로.
   · 1:1 방·전체 회의실 어디서든 같은 목록을 쓰고, 줄을 누르면 그 스레드만 펼친다.
   ───────────────────────────────────────────────────────── */
function roomThreadList(items){
  const list = Array.isArray(items) ? items : [];
  const byId = {};
  list.forEach(x => { if(x && x.id) byId[x.id] = x; });
  const groups = {};
  list.forEach(x => {
    if(!x || !x.id) return;
    const root = roomThreadRoot(list, x.id);
    if(!root) return;
    (groups[root] = groups[root] || []).push(x);
  });
  const at = x => Date.parse(String((x && x.created_at) || '')) || 0;
  const out = Object.keys(groups).map(root => {
    const arr = groups[root].slice().sort((a, b) => at(a) - at(b));
    const last = arr[arr.length - 1];
    return {root: byId[root] || arr[0], n: arr.length, last_at: String((last && last.created_at) || ''),
      who: roomReplyWhoKey(last), last: last};
  }).filter(t => t.root && t.root.id && t.n >= 2);
  out.sort((a, b) => (Date.parse(b.last_at) || 0) - (Date.parse(a.last_at) || 0));
  return out;
}

/* ── ✅ 완료 보고 · 지연(15분+) · 💬 스레드 · 🔎 검색 (2026-11-26) — 포털 index.html 과 같은 규칙 ──
 *  · 보고 = 끝난 오더에 달린 후속 말(reply_to = 그 오더) 또는 결과 글(result).
 *  · 보고누락 = 끝났는데 후속 말도 결과 글도 없는 경우 — 화면에 경고 카드로 남긴다.
 *  · 끝나지 않은 말이 15분을 넘으면 '지연(15분+)' — 답장만 남기고 queue_done 을 안 찍은 줄이 여기서 보인다.
 */
const ROOM_FIN_ST = {DONE: 1, FAILED: 1, TIMEOUT_REVIEW: 1, REVIEW_NEEDED: 1};
const ROOM_REP = {
  ok:   {t: '완료·보고됨',   c: 'ok'},
  auto: {t: '완료·보고됨',   c: 'ok'},
  miss: {t: '완료·보고누락', c: 'bad'},
  late: {t: '지연(15분+)',   c: 'wait'}
};
const ROOM_LATE_MIN = 15;      // 차례·실행이 이만큼 지나면 지연
const ROOM_REPORT_MIN = 12;    // 결과 글이 이보다 짧으면('완료'·'Done') 보고로 보지 않는다
function roomReplyToId(it){ return String((it && it.reply_to) || '').trim(); }
function roomFinished(it){ return !!ROOM_FIN_ST[String((it && it.status) || '').toUpperCase()]; }
function roomWantsReport(it){
  if(!it || !it.id) return false;
  if(String(it.type || '') !== 'claude_prompt') return false;   // git_pull·toss_sync 는 결과 카드가 곧 보고
  return !roomReplyToId(it);
}
function roomChildren(items, id){
  const k = String(id || '');
  if(!k) return [];
  return (Array.isArray(items) ? items : []).filter(x => x && x.id && roomReplyToId(x) === k);
}
function roomReportOf(it, items){
  if(!it || !it.id) return null;
  const by = String(it.answer_by || '').trim();
  if(by) return {by: roomSenderKey({source: by}), at: String(it.answered_at || '')};
  const kids = roomChildren(items, it.id);
  if(kids.length){
    const k = kids[kids.length - 1];
    return {by: roomReplyKey(k), at: String(k.created_at || '')};
  }
  return null;
}
function roomHasResult(it){
  return String(roomStripNote(it && (it.result || it.error))).replace(/\s+/g, ' ').trim().length >= ROOM_REPORT_MIN;
}
/** 'ok' 보고 있음 · 'auto' 결과 글로 대신 · 'miss' 보고누락 · '' 해당 없음 */
function roomReportState(it, items){
  if(!it || !it.id) return '';
  if(!roomFinished(it) || !roomWantsReport(it) || roomIsPlainReply(it)) return '';
  if(roomReportOf(it, items)) return 'ok';
  return roomHasResult(it) ? 'auto' : 'miss';
}
function roomLateMin(it, now){
  const st = String((it && it.status) || '').toUpperCase();
  if(st !== 'PENDING' && st !== 'RUNNING') return 0;
  const t = Date.parse(String((it && (it.claimed_at || it.created_at)) || ''));
  if(!isFinite(t)) return 0;
  const n = roomNum(now) === null ? Date.now() : now;
  return Math.floor(Math.max(0, n - t) / 60000);
}
function roomReportChip(it, items, now){
  if(roomIsPlainReply(it)) return null;      // 순수 답장은 아무도 집지 않는다 — '지연'이 아니다
  const st = String((it && it.status) || '').toUpperCase();
  if(st === 'PENDING' || st === 'RUNNING') return roomLateMin(it, now) >= ROOM_LATE_MIN ? ROOM_REP.late : null;
  const r = roomReportState(it, items);
  return r ? ROOM_REP[r] : null;
}
/** 💬 스레드 — reply_to 사슬을 거슬러 첫 말을 찾고, 거기 이어진 답장을 오래된 순으로 */
function roomThreadRoot(items, id){
  const byId = {};
  (Array.isArray(items) ? items : []).forEach(x => { if(x && x.id) byId[x.id] = x; });
  let cur = String(id || '').trim(), guard = 0;
  const seen = {};
  while(cur && !seen[cur] && guard++ < 40){
    seen[cur] = 1;
    const it = byId[cur];
    const p = it ? roomReplyToId(it) : '';
    if(!p || p === cur || !byId[p]) break;
    cur = p;
  }
  return cur;
}
function roomThreadItems(items, id){
  const list = Array.isArray(items) ? items : [];
  const root = roomThreadRoot(list, id);
  if(!root) return [];
  const byId = {}, kids = {};
  list.forEach(x => { if(x && x.id) byId[x.id] = x; });
  list.forEach(x => {
    const p = x && roomReplyToId(x);
    if(!p || !byId[p]) return;
    (kids[p] = kids[p] || []).push(x);
  });
  const out = [], seen = {}, queue = [byId[root] || {id: root}];
  while(queue.length){
    const x = queue.shift();
    if(!x || !x.id || seen[x.id]) continue;
    seen[x.id] = 1; out.push(x);
    (kids[x.id] || []).slice()
      .sort((a, b) => String(a.created_at || '') < String(b.created_at || '') ? -1 : 1)
      .forEach(k => queue.push(k));
  }
  return out;
}
function roomThreadCount(items, id){ return roomThreadItems(items, id).length; }
/** 인용 박스에 보일 원문 한 줄·이름 */
function roomQuoteText(it){
  if(!it) return '';
  return roomSumLine(it) || String(it.result || it.error || '') || String(it.id || '');
}
function roomShort(t, n){
  const s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, Math.max(0, n - 1)) + '…' : s;
}
function roomQuoteAuthor(it){
  const a = roomAgentById(roomSenderKey(it)) || ROOM_ME;
  return (a.icon || '🤖') + ' ' + a.name;
}
/** 🔎 키워드 검색 — 말·결과·오더 id·대상(공백으로 여러 낱말을 모두 만족해야 함) */
function roomSearchHit(it, q){
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if(!words.length) return true;
  const s = [roomMsgText(it), it && it.summary, it && it.result, it && it.error, it && it.id,
    it && it.source, it && it.claimed_by, it && it.replied_by, it && it.answer_by,
    roomTargetLabel(roomTargetView(it)).label]
    .map(x => String(x == null ? '' : x).toLowerCase()).join(' ');
  return words.every(w => s.indexOf(w) >= 0);
}
/** 이 말이 그 비서와 얽혔는가 — 보냄·받음·처리·답장·멘션 (명시된 대상만) */
function roomAgentHit(it, key){
  const k = String(key || 'all');
  if(k === 'all') return true;
  if(!it) return false;
  if(roomSenderKey(it) === k) return true;
  if(k !== 'portal' && ['claimed_by', 'replied_by', 'answer_by'].some(f => roomSenderKey({source: it[f]}) === k)) return true;
  const t = String((it && it.target) || '').trim().toLowerCase();
  if(k !== 'portal' && t && roomTargetKey(it) === k) return true;
  const m = Array.isArray(it.mentions) ? it.mentions : [];
  return m.indexOf(k) >= 0;
}
/** 필터 한 벌 — {who, st, q}. st: all|live|miss|wait|done */
function roomVisible(it, f, items, now){
  if(!it || !it.id) return false;
  const st = String(it.status || '').toUpperCase();
  const x = f || {};
  if(x.st === 'live' && !((st === 'PENDING' || st === 'RUNNING') && !roomIsPlainReply(it))) return false;
  if(x.st === 'miss' && roomReportState(it, items) !== 'miss') return false;
  if(x.st === 'wait' && st !== 'WAITING_APPROVAL') return false;
  if(x.st === 'done' && !roomFinished(it)) return false;
  if(!roomAgentHit(it, x.who || 'all')) return false;
  if(x.q && !roomSearchHit(it, x.q)) return false;
  return true;
}
/* ── 👀 이모지 반응 (2026-11-26) — 포털 ordReactTop/ordReactHtml 와 같은 규칙 ──
 *  ✓ 전달됨(서버가 자동 — 비서가 가져간 순간) · 👀 접수 · 🔧 진행 중 · ✅ 완료 · 🙅 내 일 아님.
 *  '읽음'이라고 쓰지 않는다 — 가져간 것만 확실하고 이해했는지는 서버가 모른다. */
const ROOM_RX_RANK = {'✅': 5, '🙅': 4, '🔧': 3, '👀': 2, '✓': 1};
const ROOM_RX_TXT = {'✓': '전달됨', '👀': '접수', '🔧': '진행 중', '✅': '완료', '🙅': '내 일 아님'};
const ROOM_RX_CLS = {'✓': 'dv', '👀': 'sn', '🔧': 'wk', '✅': 'dn', '🙅': 'na'};
function roomReactTop(it){
  const best = {};
  (Array.isArray(it && it.reactions) ? it.reactions : []).forEach(x => {
    if(!x || !x.by || !ROOM_RX_RANK[x.e]) return;
    const k = String(x.by).toLowerCase();
    if(!best[k] || ROOM_RX_RANK[x.e] > ROOM_RX_RANK[best[k].e]) best[k] = {by: k, e: x.e, at: x.at};
  });
  return Object.keys(best).sort().map(k => best[k]);
}
function roomReactHtml(it){
  const list = roomReactTop(it);
  if(!list.length) return '';
  //  2026-12-03 — 비서 반응이 4명 넘게 쌓이면(@전체 공지 등) 이름 칩이 줄을 채운다 → 이모지별 인원수로 묶고 이름은 title 에
  if(list.length > 3){
    const by = {};
    list.forEach(x => { (by[x.e] = by[x.e] || []).push(x); });
    return '<div class="rx grp" aria-label="비서 반응">' + Object.keys(by).sort((a, b) => ROOM_RX_RANK[b] - ROOM_RX_RANK[a]).map(e => {
      const names = by[e].map(x => { const a = roomAgentById(x.by); return a ? a.name : x.by; }).join(', ');
      return '<span class="rxc rx-' + ROOM_RX_CLS[e] + '" title="' + esc(names + ' · ' + ROOM_RX_TXT[e]) + '">' + esc(e) + '<i>' + by[e].length + '</i></span>';
    }).join('') + '</div>';
  }
  return '<div class="rx" aria-label="비서 반응">' + list.map(x => {
    const a = roomAgentById(x.by);
    const nm = a ? a.name : x.by;
    return '<span class="rxc rx-' + ROOM_RX_CLS[x.e] + '" title="' + esc(nm + ' · ' + ROOM_RX_TXT[x.e]) + '">' + esc(x.e) + '<i>' + esc(nm) + '</i></span>';
  }).join('') + '</div>';
}
/** 긴 말은 접어 보여 준다(2026-12-03 "보는 게 너무 복잡") — 글자 수 또는 줄 수가 넘으면 true */
const ROOM_LONG_CHARS = 280;
const ROOM_LONG_LINES = 7;
function roomIsLong(s){
  const t = String(s == null ? '' : s);
  return t.length > ROOM_LONG_CHARS || t.split('\n').length > ROOM_LONG_LINES;
}
/* ── 📎 파일·이미지 공유 (2026-11-27) — 순수 부분 ─────────────────────────────
 *  포털과 같은 규칙: 파일은 서버(Drive 의 포털_공유 폴더)에 올리고 말에는 {id,n,s,m} 만.
 *  여기에는 DOM 없이 셀 수 있는 것만 둔다(검사·표시 문구·말풍선 HTML).
 */
const ROOM_FILE_MAX = 4;
const ROOM_FILE_BYTES = 4 * 1024 * 1024;
const ROOM_FILE_MIME = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/heic': 'heic',
  'application/pdf': 'pdf', 'text/plain': 'txt', 'text/csv': 'csv', 'text/markdown': 'md',
  'application/zip': 'zip', 'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/haansofthwp': 'hwp', 'application/x-hwp': 'hwp',
  'application/haansofthwpx': 'hwpx', 'application/x-hwpx': 'hwpx', 'application/vnd.hancom.hwp': 'hwp'
};
function roomFileSize(n){
  const v = Math.max(0, roomNum(n) || 0);
  if (v < 1024) return v + 'B';
  if (v < 1048576) return Math.round(v / 1024) + 'KB';
  return (Math.round(v / 104857.6) / 10) + 'MB';
}
function roomFileIcon(mime){
  const m = String(mime == null ? '' : mime).toLowerCase();
  if (/^image\//.test(m)) return '🖼️';
  if (/pdf$/.test(m)) return '📕';
  if (/hwp/.test(m)) return '📝';
  if (/sheet|excel|csv/.test(m)) return '📊';
  if (/word|document|text/.test(m)) return '📄';
  if (/presentation|powerpoint/.test(m)) return '📽️';
  if (/zip/.test(m)) return '🗜️';
  return '📎';
}
/** 못 붙이는 이유(없으면 '') — 포털·서버와 같은 규칙 */
function roomFileWhy(mime, size, count){
  const m = String(mime == null ? '' : mime).toLowerCase().split(';')[0].trim();
  if (!ROOM_FILE_MIME[m]) return '이 종류는 못 붙여요 — 사진·PDF·문서·압축 파일만 돼요';
  if ((roomNum(size) || 0) > ROOM_FILE_BYTES) return '한 개 ' + roomFileSize(ROOM_FILE_BYTES) + ' 까지예요(' + roomFileSize(size) + ')';
  if ((roomNum(count) || 0) >= ROOM_FILE_MAX) return '한 번에 ' + ROOM_FILE_MAX + '개까지 붙일 수 있어요';
  return '';
}
/** 말풍선 안의 첨부 — 사진은 그림(그린 뒤에 채운다) · 서류는 칩(누르면 내려받기) */
function roomFilesHtml(it){
  const list = Array.isArray(it && it.files) ? it.files : [];
  if (!list.length) return '';
  const rows = list.map(f => {
    const id = String((f && f.id) || '');
    if (!id) return '';
    const name = String((f && f.n) || '파일'), size = roomFileSize(f && f.s), mime = String((f && f.m) || '');
    const d = ' data-file="' + esc(id) + '" data-fname="' + esc(name) + '"';
    if (/^image\//i.test(mime)) {
      return '<button type="button" class="cimg-b"' + d + ' title="' + esc(name + ' · ' + size + ' — 눌러서 크게 보기') + '">' +
        '<img class="cimg" data-fid="' + esc(id) + '" data-fname="' + esc(name) + '" alt="' + esc(name) + '"></button>';
    }
    return '<button type="button" class="cfl"' + d + ' title="' + esc(name + ' — 눌러서 열기') + '">' +
      '<span>' + esc(roomFileIcon(mime)) + '</span><span>' + esc(name) + '</span><small>' + esc(size) + '</small></button>';
  }).join('');
  return rows ? '<div class="cfs">' + rows + '</div>' : '';
}
/* ── 📁 보고자료(드라이브) 링크 (2026-12-07) — 순수 부분 ──────────────────────────
 *  AI 가 끝낸 일의 보고서는 서버(report_upload)가 드라이브 「AI비서실_보고자료」에 올리고,
 *  말에는 payload.report_links([{id,n,url,author,at}]) 만 실린다. 여기서는 그 링크를 칩으로 그린다.
 *  · 외부에서 온 이름·주소다 — 반드시 esc(), 링크는 https 만(javascript:·data: 는 그리지 않는다).
 *  · 새 탭으로 드라이브에서 연다(rel=noopener noreferrer).
 */
const ROOM_REPORT_MAX = 4;
/** 링크로 쓸 수 있는 주소(https 만) — 아니면 ''. */
function roomReportUrl(u){
  const s = String(u == null ? '' : u).trim();
  return /^https:\/\/[^\s"'<>]{4,300}$/i.test(s) ? s : '';
}
/** 말풍선 안의 보고자료 — 누르면 드라이브에서 열리는 칩 */
function roomReportLinksHtml(it){
  const list = Array.isArray(it && it.report_links) ? it.report_links : [];
  const rows = list.slice(0, ROOM_REPORT_MAX).map(x => {
    const u = roomReportUrl(x && (x.url || x.u));
    if(!u) return '';
    const name = String((x && (x.n || x.name)) || '보고자료');
    const who = String((x && (x.author || x.a)) || '');
    return '<a class="crl" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" title="' +
      esc(name + (who ? ' · ' + who : '') + ' — 드라이브에서 열기') + '">' +
      '<span aria-hidden="true">📁</span><span class="crl-n">' + esc(name) + '</span>' +
      (who ? '<small>' + esc(who) + '</small>' : '') + '</a>';
  }).join('');
  return rows ? '<div class="crs" aria-label="보고자료">' + rows + '</div>' : '';
}
/** 📋 작업·완료 보드 모델 (2026-12-14 UX 개선) — 진행 중 / 대기·승인 / 최근 완료 3분류 */
function roomBoardModel(items){
  const list = Array.isArray(items) ? items : [];
  const live = roomLiveItems(list);
  const running = live.filter(x => x.state === 'RUNNING');
  const waiting = live.filter(x => x.state === 'WAITING_APPROVAL' || x.state === 'PENDING');
  const done = [];
  for(let i = 0; i < list.length && done.length < 20; i++){
    const it = list[i];
    if(!it || roomIsWatch(it) || roomIsAutoWarn(it)) continue;
    const st = String(it.status || '').toUpperCase();
    if(st !== 'DONE' && st !== 'FAILED') continue;
    const owner = roomReplyWhoKey(it) || roomSenderKey(it);
    const what = roomLiveWhat(it);
    const rawRes = String(it.result || it.error || '').trim();
    const res = rawRes && rawRes !== what ? roomShort(rawRes.replace(/\s+/g, ' '), 140) : '';
    done.push({it: it, owner: owner, what: what, res: res, when: roomReplyAt(it) || it.created_at || '', failed: st === 'FAILED'});
  }
  return {running: running, waiting: waiting, done: done};
}
/** 🧭 AI 역할군 조회 · 주기/전권 라벨 · 역할군별 묶기 (2026-12-14) */
function roomTrackOf(a){
  const tid = String((a && a.track) || '');
  for(let i = 0; i < ROOM_TRACKS.length; i++) if(ROOM_TRACKS[i].id === tid) return ROOM_TRACKS[i];
  return null;
}
function roomCycleLabel(cycle){
  const c = String(cycle || '').trim();
  if(!c) return '';
  if(c === 'webhook') return '⚡ 즉시';
  if(c === 'webhook+30m') return '⚡ 즉시+30분';
  if(c === '10m' || c === '10m(browser)') return '🔄 10분';
  if(c === 'sheet(5m)') return '📋 시트(5분)';
  if(c === '15m(drive)') return '🐦 드라이브 15분';
  if(c === 'on-demand') return '✨ 호출';
  if(c === '1m(daemon)') return '🖥️ 상주';
  return c;
}
function roomAuthLabels(autoApproved){
  const xs = Array.isArray(autoApproved) ? autoApproved : [];
  const out = [];
  if(xs.indexOf('youtube_upload') >= 0) out.push('유튜브 전권');
  if(xs.indexOf('instagram_upload') >= 0 || xs.indexOf('threads_upload') >= 0) out.push('인스타·스레드 전권');
  if(xs.indexOf('calendar_create') >= 0 || xs.indexOf('calendar_update') >= 0) out.push('일정 전권');
  return out;
}
function roomGroupedAgents(agents, tracks){
  const list = Array.isArray(agents) ? agents : ROOM_AGENTS;
  const defs = Array.isArray(tracks) ? tracks : ROOM_TRACKS;
  const byId = {};
  defs.forEach(t => { byId[t.id] = {track: t, agents: []}; });
  const other = {track: {id: 'other', name: '기타', icon: '🤖', desc: ''}, agents: []};
  list.forEach(a => {
    const tid = String((a && a.track) || '');
    if(byId[tid]) byId[tid].agents.push(a);
    else other.agents.push(a);
  });
  const out = defs.map(t => byId[t.id]).filter(g => g.agents.length > 0);
  if(other.agents.length) out.push(other);
  return out;
}
/** 📊 3초 스캔 KPI 요약 모델 (2026-12-16) — 가동/유휴 비서 · 실행 · 대기 · 승인 · 멈춤/검토 */
function roomKpiSummary(items, sum, hb, sigs, usage, now){
  const list = Array.isArray(items) ? items : [];
  const at = isFinite(now) ? now : Date.now();
  const c = sum || {};
  const agentsTotal = ROOM_AGENTS.length;
  const agentsActive = roomOnlineCount(list, hb, at);
  const agentsIdle = Math.max(0, agentsTotal - agentsActive);
  const live = roomLiveItems(list);
  const running = Math.max(Number(c.running) || 0, live.filter(x => x.state === 'RUNNING').length);
  const pending = Math.max(Number(c.pending) || 0, live.filter(x => x.state === 'PENDING').length);
  const apprFromItems = list.filter(it => it && String(it.status || '').toUpperCase() === 'WAITING_APPROVAL').length;
  const approval = Math.max(Number(c.waiting) || 0, apprFromItems);
  const stalledItems = list.filter(it => {
    if(!it || roomIsWatch(it) || roomIsAutoWarn(it)) return false;
    const st = String(it.status || '').toUpperCase();
    return st === 'REVIEW_NEEDED' || st === 'TIMEOUT_REVIEW' || roomReportState(it, list) === 'miss';
  }).length;
  return {
    agentsTotal: agentsTotal,
    agentsActive: agentsActive,
    agentsIdle: agentsIdle,
    running: running,
    pending: pending,
    approval: approval,
    stalled: stalledItems
  };
}
/** 🚨 우선 확인 카드 모델 (2026-12-16) — 승인 대기(1순위) → 검토·응답없음·보고누락(2순위), 최대 5건 */
function roomPriorityItems(items, now){
  const list = Array.isArray(items) ? items : [];
  const appr = [], stalled = [];
  list.forEach(it => {
    if(!it || !it.id || roomIsWatch(it) || roomIsAutoWarn(it)) return;
    const st = String(it.status || '').toUpperCase();
    const owner = roomReplyWhoKey(it) || roomTargetKey(it) || roomSenderKey(it);
    const summary = roomShort(String(it.title || roomLiveWhat(it) || roomMsgText(it) || '').replace(/\s+/g, ' ').trim(), 90);
    const when = roomReplyAt(it) || it.created_at || '';
    if(st === 'WAITING_APPROVAL'){
      appr.push({it: it, kind: 'approval', badge: '🔔 승인 대기', owner: owner, summary: summary, when: when});
    } else if(st === 'REVIEW_NEEDED'){
      stalled.push({it: it, kind: 'review', badge: '🔍 검토 필요', owner: owner, summary: summary, when: when});
    } else if(st === 'TIMEOUT_REVIEW'){
      stalled.push({it: it, kind: 'stalled', badge: '⏱ 응답 없음', owner: owner, summary: summary, when: when});
    } else if(roomReportState(it, list) === 'miss'){
      stalled.push({it: it, kind: 'miss', badge: '⚠ 보고 누락', owner: owner, summary: summary, when: when});
    }
  });
  return appr.concat(stalled).slice(0, 5);
}
/** 📄 상세 드로어/모달 모델 (2026-12-16) — 전체 원문·결과·메타·비밀필드 제거된 JSON */
function roomDetailModel(it, items){
  if(!it) return null;
  const id = String(it.id || '');
  const senderKey = roomSenderKey(it);
  const targetKey = roomTargetView(it);
  const st = roomStatus(it);
  const rawSt = String(it.status || '').toUpperCase();
  const prompt = roomMsgText(it) || '';
  const result = String(it.result || '').trim();
  const error = String(it.error || it.block_reason || '').trim();
  const redact = obj => {
    if(!obj || typeof obj !== 'object') return obj;
    if(Array.isArray(obj)) return obj.map(redact);
    const out = {};
    Object.keys(obj).forEach(k => {
      if(/^(key|session|token|secret|password|auth)$/i.test(k)) return;
      out[k] = redact(obj[k]);
    });
    return out;
  };
  let rawJson = '';
  try { rawJson = JSON.stringify(redact(it), null, 2); } catch(_) { rawJson = '{}'; }
  return {
    id: id,
    senderKey: senderKey,
    senderName: (roomAgentById(senderKey) || ROOM_ME).name,
    targetKey: targetKey,
    targetLabel: roomTargetLabel(targetKey).label,
    status: st,
    rawStatus: rawSt,
    created_at: String(it.created_at || ''),
    finished_at: String(roomReplyAt(it) || ''),
    duration_ms: roomNum(it.duration_ms),
    workspace: String(it.workspace || ''),
    prompt: prompt,
    result: result,
    error: error,
    threadCount: id ? roomThreadCount(Array.isArray(items) ? items : [], id) : 0,
    needsApproval: rawSt === 'WAITING_APPROVAL',
    rawJson: rawJson
  };
}
// </ROOM_CORE>

/* ─────────────────────────────────────────────────────────
   화면 (DOM)
   ───────────────────────────────────────────────────────── */
(function(){
  const $ = id => document.getElementById(id);
  const POLL_MS = 20000;
  const ROOM_TEXT_MAX = 10000;        // 서버 QQ_MAX_PROMPT_CHAT 와 같은 값(2026-12-03 — 길게 쓰는 말·보고)
  const STATUS_EVERY = 4 * 60000;
  const S = {
    items: [], at: '', sum: {}, hb: null, usage: {}, sigs: {},
    busy: false, sending: false, err: '', sig: '', painted: false,
    loaded: false,     // 첫 목록을 한 번이라도 받아 봤나 — 그 전엔 '빈 방'이 아니라 '불러오는 중'(첫 호출이 10초를 넘기도 한다)
    lastFetch: 0, statusAt: 0, usageAt: 0, sigAt: 0, chatOk: null,
    reports: null,          // 📁 보고자료함 — report_list 결과(열 때 한 번, ⟳ 로 새로)
    wss: [], ws: lsGet('room_ws')
  };
  let pinned = true, toastTimer = null;
  /* 🧭 1:1 방 (2026-12-03) — '' 이면 전체 회의실. DMW 는 '이 비서가 한 일' 판을 펼쳤는지(이 기기에 기억) */
  let DM = lsGet('room_dm') || '';
  if(!roomDmValid(DM)) DM = '';
  let DMW = lsGet('room_dmw') === '1';
  /* 🙋 '내 것' / 📋 '작업·완료' / 👥 '비서끼리' 탭 (2026-12-13 A-1 · 2026-12-14 작업보드 추가) */
  let TAB = ['mine', 'board', 'team'].indexOf(lsGet('room_tab')) >= 0 ? lsGet('room_tab') : 'mine';
  let CMP_OPTS = false;                          // ⚙️ 입력바 보낸이·모드 패널 (기본 접힘)
  // 🔐 구글 로그인 권한(배지·잠금 화면용) — 마지막으로 서버가 준 판정. auth-client.js 가 계산한다.
  let ACC = (window.GisClient && window.GisClient.cached) ? window.GisClient.cached() : null;
  let GATE_BUSY = false;
  /* 🔎 히스토리 필터 · ↩ 답장 · 💬 스레드 (2026-11-26) */
  const F = {who: 'all', st: 'all', q: ''};     // 비서 · 상태 · 키워드
  const ROOM_FILT_ST = {all: '전체', live: '진행', miss: '보고누락', wait: '승인', done: '끝남'};
  const EXP = {};                                // 「더 보기」로 펼친 말 id — 다시 그려도 펼친 채 유지
  let FOLD = lsGet('room_fold') === '1';         // 현황·필터 판 — 기본은 접힘(2026-11-28). 한 번 펴 두면 이 기기에서 기억
  let REPLY = null;                              // {id, text, who} — 지금 답장 중인 원문
  let THREAD = '';                               // 펼친 스레드의 첫 말 id
  const SEND_ICON = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 20V5M12 5l-6.6 6.6M12 5l6.6 6.6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  /* 🎭 보낸이·모드 (2026-12-14 B-1) — 포털처럼 보낸이 선택 + 5개 역할(대화·오더·수정·보고·요청) */
  let ROOM_WHO = 'portal';                       // 보낸이: portal(기본) · 비서 id(보낸이 필터 목록에서 고름)
  let ROOM_MODE = 'chat';                        // 모드: chat(대화) · ask(오더) · edit(수정) · report(보고) · request(요청)
  const ROOM_WHO_KEY = 'room_who';
  const ROOM_MODE_KEY = 'room_mode';

  /* ── 저장소 ── */
  function lsGet(k){ try { return localStorage.getItem(k) || ''; } catch(e) { return ''; } }
  function lsSet(k, v){ try { localStorage.setItem(k, v); } catch(e) {} }
  function serverUrl(){ return lsGet('portal_server_url').trim(); }
  function serverKey(){ return lsGet('portal_server_key').trim(); }
  // 🔐 구글 로그인 세션(12시간) — 64자 키가 없는 기기(새 폰)는 이 증표로 들어온다. 판정은 서버가 한다.
  function serverSession(){ return lsGet('portal_session').trim(); }
  function configured(){ return !!(serverUrl() && (serverKey() || serverSession())); }

  /* ── 서버 ── */
  /** key 또는 session 중 **하나**를 실어 보낸다 — 키가 있으면 예전 길 그대로(키가 이긴다). */
  async function apiRaw(url, key, action, body){
    const payload = Object.assign({}, body || {}, {action: action});
    if(key) payload.key = key; else payload.session = serverSession();
    const r = await fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'text/plain'},
      body: JSON.stringify(payload)
    });
    let d;
    try { d = await r.json(); } catch(_) { throw new Error('서버 응답을 읽을 수 없어요'); }
    if(d && d.error === 'unauthorized'){ const e = new Error('비밀 키가 맞지 않아요'); e.code = 'unauthorized'; throw e; }
    // 🔐 세션이 살아 있어도 명단 판정이 먼저다 — 정지·만료는 그 자리에서 화면을 잠근다
    if(d && !d.ok && d.access && (d.code === 'expired' || d.code === 'blocked')) accApply(d.access);
    if(d && d.code === 'bad_signature') sessionDrop();
    if(d && (d.code === 'trial_limited' || d.code === 'session_scope')){
      const e = new Error(d.error || '이 화면은 아직 열리지 않았어요'); e.code = d.code; throw e;
    }
    return d;
  }
  function api(action, body){
    const url = serverUrl(), key = serverKey();
    if(!url || !key){ const e = new Error('서버 설정이 없어요'); e.code = 'noconfig'; return Promise.reject(e); }
    return apiRaw(url, key, action, body);
  }

  /* ── 토스트 ── */
  function toast(msg){
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
  }

  /* ── 머리말 ── */
  /** 접힌 채로도 걸린 필터가 보이게 — 짧은 이름으로 */
  function foldLabel(){
    const out = [];
    if(F.q) out.push('"' + roomShort(F.q, 12) + '"');
    if(F.st !== 'all') out.push(ROOM_FILT_ST[F.st] || F.st);
    if(F.who !== 'all'){
      const a = roomAgentById(F.who);
      out.push(a ? a.name : (F.who === 'portal' ? '레이 님' : F.who));
    }
    return out.join(' · ');
  }
  function foldCount(){ return (F.q ? 1 : 0) + (F.st !== 'all' ? 1 : 0) + (F.who !== 'all' ? 1 : 0); }
  /** 현황·필터 판을 접고 편다 — 기본은 접힘(채팅이 화면을 다 쓰게). 고른 상태는 이 기기에 남긴다 */
  function applyFold(open, save){
    FOLD = !!open;
    const app = $('app'), btn = $('fold'), ic = $('fold-i');
    if(app) app.classList.toggle('fold-open', FOLD);
    if(btn){
      btn.classList.toggle('on', FOLD);
      btn.setAttribute('aria-expanded', FOLD ? 'true' : 'false');
      const t = FOLD ? '현황·필터 접기' : '현황·필터 펼치기';
      btn.title = t; btn.setAttribute('aria-label', t);
    }
    if(ic) ic.textContent = FOLD ? '▴' : '▾';
    if(save) lsSet('room_fold', FOLD ? '1' : '0');
    renderFoldBadge();
    if(FOLD){
      renderLive(); renderFilters();
      const f = $('feed'); if(f && S.painted) f.scrollTop = f.scrollHeight;   // 펼쳐도 마지막 말이 가려지지 않게
    }
  }
  function renderFoldBadge(){
    const n = foldCount(), el = $('fold-n');
    if(el){ el.hidden = !n; el.textContent = n ? String(n) : ''; }
  }
  /** 🎯 챙길 것 한 줄(전체 방 맨 위) — 결정할 것 · 보고 누락 · 진행·대기. 누르면 그것만 걸러 보고, 다시 누르면 풀린다 */
  function renderAttn(){
    const box = $('attn');
    if(!box) return;
    if(!configured() || DM || !S.loaded){ box.hidden = true; box.innerHTML = ''; return; }
    const miss = S.items.filter(it => roomReportState(it, S.items) === 'miss').length;
    const live = roomLiveItems(S.items).length;
    const appr = Number((S.sum || {}).waiting) || 0;
    // 🙋 2026-12-13 A-2 — 감시·자동 경고는 회의실 글로 쌓지 않는다. 대신 상단에 '멈춤 N'(2시간 넘게
    //    접수 없는 말을 가진 비서 수)으로 — 편대 현황 서랍의 상태등과 같은 근거(회의실 활동 기준).
    const stall = (function(){
      const now = Date.now();
      const act = roomLastActivity(S.items, now);
      let n = 0;
      ROOM_AGENTS.forEach(a => {
        const m = act[a.id];
        if(m !== undefined && m >= 120) n++;               // 2시간 넘게 소식 없는 비서
      });
      return n;
    })();
    const on = k => F.st === k ? ' on' : '';
    const bits = [];
    if(appr) bits.push('<a class="ac wait" href="../#approval-card" target="_blank" rel="noopener" title="포털 승인함에서 결정해요">🔔 결정할 것 <b>' + appr + '</b></a>');
    if(miss) bits.push('<button type="button" class="ac bad' + on('miss') + '" data-af="miss" title="끝났다고만 하고 결과 보고가 없는 말">⚠ 보고 누락 <b>' + miss + '</b></button>');
    if(live) bits.push('<button type="button" class="ac run' + on('live') + '" data-af="live" title="실행 중이거나 차례를 기다리는 일">진행·대기 <b>' + live + '</b></button>');
    if(stall) bits.push('<button type="button" class="ac out" data-af="live" title="2시간 넘게 소식 없는 비서 — 편대 현황(👥)에서 누구인지 봐요">멈춤 <b>' + stall + '</b></button>');
    if(!bits.length) bits.push('<span class="ac ok">✅ 지금 챙길 것 없어요</span>');
    box.hidden = false;
    box.innerHTML = bits.join('');
  }
  /* 🙋 내 것 / 비서끼리 탭 (2026-12-13 A-1) — 전체 방에서만 보인다. 기본 '내 것'. */
  function renderTabs(){
    const box = $('mytabs');
    if(!box) return;
    if(!configured() || DM){ box.hidden = true; return; }
    box.hidden = false;
    const on = (id, sel) => {
      const b = $(id);
      if(!b) return;
      b.classList.toggle('on', sel);
      b.setAttribute('aria-selected', sel ? 'true' : 'false');
    };
    on('tab-mine', TAB === 'mine');
    on('tab-board', TAB === 'board');
    on('tab-team', TAB === 'team');
    const bn = $('tab-board-n');
    if(bn){
      const liveN = roomLiveItems(S.items).length;
      bn.textContent = liveN ? String(liveN) : '';
      bn.hidden = !liveN;
    }
  }
  function setTab(v){
    const next = ['mine', 'board', 'team'].indexOf(v) >= 0 ? v : 'mine';
    if(next === TAB) return;
    TAB = next;
    lsSet('room_tab', TAB);
    S.sig = '';                       // 탭이 바뀌면 목록을 다시 그린다
    renderTabs(); renderFeed(true);
    const msg = TAB === 'board' ? '작업 중과 최근 완료한 일을 한눈에 모아봐요'
      : TAB === 'mine' ? '내 것만 보여요 — 내가 보낸 일·결정할 것·내 앞 보고'
      : '비서들이 주고받는 말까지 전부 보여요';
    toast(msg);
  }
  /** 📊 3초 스캔 KPI 바 — 가동 비서 · 실행 · 대기 · 승인/주의 */
  function renderKpiBar(){
    const box = $('kpi-bar');
    if(!box) return;
    if(!configured() || !S.loaded){ box.hidden = true; box.innerHTML = ''; return; }
    const k = roomKpiSummary(S.items, S.sum, S.hb, S.sigs, S.usage, Date.now());
    const attnN = k.approval + k.stalled;
    box.hidden = false;
    box.innerHTML =
      '<button type="button" class="kpi-tile ag" data-kpi="agents" title="편대 ' + ROOM_AGENTS.length + '명 가동 현황 보기">' +
        '<span class="kpi-l">가동 비서</span>' +
        '<strong class="kpi-v">' + k.agentsActive + '<small>/' + k.agentsTotal + '</small></strong>' +
        '<span class="kpi-s">유휴 ' + k.agentsIdle + '</span>' +
      '</button>' +
      '<button type="button" class="kpi-tile run' + (k.running ? ' on' : '') + '" data-kpi="running" title="실행 중인 작업 보기">' +
        '<span class="kpi-l">실행 중</span>' +
        '<strong class="kpi-v">' + k.running + '</strong>' +
        '<span class="kpi-s">' + (k.running ? '진행 중' : '한가함') + '</span>' +
      '</button>' +
      '<button type="button" class="kpi-tile pend' + (k.pending ? ' on' : '') + '" data-kpi="pending" title="대기 중인 작업 보기">' +
        '<span class="kpi-l">대기</span>' +
        '<strong class="kpi-v">' + k.pending + '</strong>' +
        '<span class="kpi-s">' + (k.pending ? '차례 대기' : '밀림 없음') + '</span>' +
      '</button>' +
      '<button type="button" class="kpi-tile warn' + (attnN ? ' alert' : '') + '" data-kpi="approval" title="승인 대기 및 멈춤·검토 필요">' +
        '<span class="kpi-l">승인·주의</span>' +
        '<strong class="kpi-v">' + attnN + '</strong>' +
        '<span class="kpi-s">' + (k.approval ? '승인 ' + k.approval : (k.stalled ? '주의 ' + k.stalled : '이상 없음')) + '</span>' +
      '</button>';
  }
  /** 🚨 우선 확인 카드 — 승인 대기 · 멈춤/검토 항목을 맨 앞에 노출(탭하면 상세 드로어) */
  function renderPriority(){
    const box = $('prio-strip');
    if(!box) return;
    if(!configured() || DM || !S.loaded){ box.hidden = true; box.innerHTML = ''; return; }
    const list = roomPriorityItems(S.items, Date.now());
    if(!list.length){ box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    const shown = list.slice(0, 3);
    box.innerHTML =
      '<div class="prio-h"><span class="prio-t">🚨 우선 확인 <b>' + list.length + '</b></span>' +
      '<span class="prio-sub">누르면 상세·원문·제어 열림</span></div>' +
      '<div class="prio-list">' + shown.map(p => {
        const who = liveWho(p.owner);
        const cls = p.kind === 'approval' ? 'appr' : 'stall';
        return '<button type="button" class="prio-card ' + cls + '" data-det="' + esc(p.it.id) + '">' +
          '<div class="prio-top"><span class="prio-b">' + esc(p.badge) + '</span>' +
          '<span class="prio-who">' + roomMark(p.owner || 'all', {mini: true}) + esc(who.name) + '</span>' +
          '<span class="prio-tm">' + esc(roomWhen(p.when)) + '</span></div>' +
          '<div class="prio-sum">' + esc(p.summary || '(내용 없음)') + '</div></button>';
      }).join('') + '</div>';
  }
  function renderHead(){
    const sub = $('hd-s'), ppl = $('ppl'), pt = $('ppl-t'), tl = $('ttl');
    if(tl) tl.textContent = roomDmTitle(DM).title;   // 🧭 1:1 방이면 제목도 그 비서
    renderKpiBar();                                  // 📊 3초 스캔 KPI 바
    renderPriority();                                // 🚨 우선 승인·멈춤 카드
    renderLive();                                    // 🔴 지금 작업 중도 같이 산다(설정 전엔 스스로 숨김)
    renderAttn();                                    // 🎯 챙길 것 한 줄
    renderTabs();                                    // 🙋 내 것 / 비서끼리 탭
    const online = roomOnlineCount(S.items, S.hb, Date.now());
    pt.textContent = '👥 ' + ROOM_AGENTS.length + '명' + (online ? ' · 🟢 ' + online : '');
    ppl.dataset.on = online ? '1' : '0';
    ppl.title = '편대 ' + ROOM_AGENTS.length + '명 · 최근 30분 활동 ' + online + '명 — 눌러서 사용량·역할 보기';
    renderFoldBadge();
    if(!sub) return;
    // 둘째 줄 = 접힌 뒤에도 남는 요약: 작업 중 · 대기 · 승인 · 걸린 필터 · 노트북 · 확인 시각
    if(!configured()){ sub.innerHTML = '<span class="b quiet"><i></i>⚙️ 서버 연결 전 — 눌러서 설정</span>'; return; }
    if(S.err){ sub.innerHTML = '<span class="b bad"><i></i>⚠️ ' + esc(S.err) + '</span>'; return; }
    const c = S.sum || {};
    const work = Number(c.running) || 0, wait = Number(c.pending) || 0, appr = Number(c.waiting) || 0;
    const bits = [];
    if(work) bits.push('<span class="b work" title="지금 실행 중인 오더"><i></i>작업 중 ' + work + '</span>');
    if(wait) bits.push('<span class="b wait" title="비서 차례를 기다리는 말"><i></i>대기 ' + wait + '</span>');
    if(!work && !wait) bits.push('<span class="b quiet"><i></i>도는 일 없음</span>');
    if(appr) bits.push('<span class="b bad" title="포털에서 결정을 기다리는 승인"><i></i>승인 ' + appr + '</span>');
    const fl = foldLabel();
    if(fl) bits.push('<span class="b f" title="지금 걸린 필터 — ▾ 현황·필터에서 바꿔요">🔎 ' + esc(fl) + '</span>');
    bits.push('<span class="sep" aria-hidden="true"></span>');
    const hb = S.hb && S.hb.heartbeat;
    bits.push('<span class="b nb" title="집 노트북 마지막 신호">📡 ' +
      esc((hb && roomNum(hb.min) !== null) ? '노트북 ' + roomAgo(hb.min) : '노트북 신호 없음') + '</span>');
    if(S.at) bits.push('<span class="tm">' + esc(roomClock(S.at)) + ' 확인</span>');
    sub.innerHTML = bits.join('');
  }
  function showStrip(msg, bad){
    const el = $('strip');
    $('strip-t').textContent = msg;
    el.classList.toggle('bad', !!bad);
    el.classList.add('on');
  }
  function hideStrip(){ $('strip').classList.remove('on'); }

  /* ── 피드 ── */
  function nearBottom(){
    const b = $('feed');
    return b.scrollHeight - b.scrollTop - b.clientHeight < 90;
  }
  function jumpOn(){ $('jump').classList.add('on'); }
  function jumpOff(){ $('jump').classList.remove('on'); }

  function emptySetup(){
    return '<div class="empty"><div class="big">🔑</div><h3>서버를 연결하면 대화가 열려요</h3>' +
      '<p>포털과 같은 Apps Script 주소·비밀 키를 씁니다.<br>이 기기에서 포털에 이미 넣었다면 자동으로 인식돼요.</p>' +
      '<div class="eg"><button type="button" data-act="settings">⚙️ 서버 설정 열기<i>주소와 키는 이 기기에만 저장돼요</i></button></div></div>';
  }
  /** 첫 목록을 받기 전 — '아무 말도 없다'로 보이면 대화가 사라진 줄 안다(2026-12-03 실측: 첫 queue_list 17.5초) */
  function emptyLoading(){
    return '<div class="empty" aria-busy="true"><div class="big">⏳</div><h3>대화를 불러오는 중이에요</h3>' +
      '<p>서버가 잠들어 있으면 처음 한 번은 10~20초 걸려요.</p></div>';
  }
  function emptyChat(){
    return '<div class="empty"><div class="big">💬</div><h3>AI 비서 ' + ROOM_AGENTS.length + '명이 기다리고 있어요</h3>' +
      '<p>아래에 말을 걸면 등록된 비서들이 다음 확인 때 답하고,<br>@노트북 을 부르면 집 노트북이 바로 실행해요.</p>' +
      '<div class="eg">' +
      '<button type="button" data-fill="@노트북 지금 큐에 밀린 것 3줄로 알려줘"><b>지금 상황 3줄로</b><i>@노트북 · 바로 답해요</i></button>' +
      '<button type="button" data-fill="@큐 이번 주 대전 로컬 맛집 후보 3곳만 근거랑 같이"><b>맛집 후보 3곳</b><i>@큐 · 리서치</i></button>' +
      '<button type="button" data-fill="@전체 오늘 할 일 우선순위만 정해줘 — 돈 되는 것부터"><b>오늘 우선순위</b><i>@전체 · 모두에게</i></button>' +
      '</div></div>';
  }
  /** 🧭 1:1 방의 첫 화면 — 그 비서에게 바로 말을 걸 수 있게 */
  function emptyDm(){
    const a = roomAgentById(DM);
    if(!a) return emptyChat();
    const nm = esc(a.name);
    return '<div class="empty"><div class="big">' + esc(a.icon || '🤖') + '</div>' +
      '<h3>' + nm + '와 1:1 방</h3>' +
      '<p>' + esc(a.role || '') + (a.duty ? ' · ' + esc(a.duty) : '') + '<br>' +
      '여기서 보내는 말은 ' + nm + ' 앞으로 가요. 위 칸에서 ' + nm + '가 한 일도 볼 수 있어요.</p>' +
      '<div class="eg">' +
      '<button type="button" data-fill="@' + nm + ' 지금 맡은 일 진행 상황만 3줄로 알려줘"><b>진행 상황 3줄로</b><i>@' + nm + ' · 바로 답해요</i></button>' +
      '<button type="button" data-fill="@' + nm + ' 다음에 할 일 하나만 골라서 제안해줘"><b>다음 할 일 하나</b><i>@' + nm + '</i></button>' +
      '</div></div>';
  }
  function agentCls(key){
    const a = roomAgentById(key);
    return 'w-' + ((a && a.color) || 'me');
  }
  /** ↩ 인용 박스 — 이 말이 답장이면 원 작성자·원문을 보여주고, 누르면 그 말로 간다 */
  function quoteBox(it){
    const rid = roomReplyToId(it);
    if(!rid || rid === String((it && it.id) || '')) return '';
    const orig = (S.items || []).filter(x => x && x.id === rid)[0];
    if(!orig){
      return '<button type="button" class="q miss" data-go="' + esc(rid) + '" title="원문이 지금 목록에 없어요">' +
        '<span class="q-w">↩ 원문 · 지금 목록에 없어요</span><span class="q-t">' + esc(rid) + '</span></button>';
    }
    return '<button type="button" class="q" data-go="' + esc(rid) + '" title="누르면 원문으로 이동해요">' +
      '<span class="q-w">' + esc(roomQuoteAuthor(orig)) + '</span>' +
      '<span class="q-t">' + esc(roomShort(roomQuoteText(orig), 90)) + '</span></button>';
  }
  /** 말풍선 버튼 — ↩ 답장 · 💬 스레드 N (버튼은 data-속성만 두고 app.js 가 붙인다) */
  function bubbleActs(it){
    const id = String((it && it.id) || '');
    if(!id) return '';
    const n = roomThreadCount(S.items, id);
    return '<div class="acts">' +
      '<button type="button" class="act" data-det="' + esc(id) + '" title="전체 원문·결과·JSON 로그·제어 보기">📄 상세</button>' +
      '<button type="button" class="act" data-rep="' + esc(id) + '" title="이 말에 답장하며 원문을 인용해요">↩ 답장</button>' +
      (n >= 2 ? '<button type="button" class="act" data-th="' + esc(id) + '" title="원문과 거기 이어진 답장·보고만 모아 보기">💬 스레드 ' + n + '</button>' : '') +
      '</div>';
  }
  /** 본문 칸 — 긴 말은 몇 줄만 보이게 접고 「더 보기」를 단다(펼친 말은 EXP 에 남아 다시 그려도 유지) */
  function longTxt(id, html){
    const plain = String(html || '').replace(/<[^>]*>/g, '');
    if(!id || !roomIsLong(plain)) return '<div class="txt">' + html + '</div>';
    const open = !!EXP[id];
    return '<div class="txt long' + (open ? '' : ' clamp') + '" id="t-' + esc(id) + '">' + html + '</div>' +
      '<button type="button" class="more" data-more="' + esc(id) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
      (open ? '접기 ▴' : '더 보기 ▾') + '</button>';
  }
  function bubbleMsg(it){
    const mine = roomIsMine(it);
    const key = roomSenderKey(it);
    const who = roomAgentById(key) || ROOM_ME;
    const st = roomStatus(it);
    const opt = !!(it && it.opt);
    const failed = opt && String(it.status || '').toUpperCase() === 'FAILED_LOCAL';
    const tg = roomTargetLabel(roomTargetView(it));
    const body = roomMsgText(it) || (mine ? '' : String((it && (it.result || it.error)) || '').trim()) || '(내용 없음)';
    const plain = roomIsPlainReply(it);
    const rep = roomReportChip(it, S.items, Date.now());
    const aid = String((it && it.id) || '');
    const meta = [
      '<span class="nm">' + (mine ? '레이 님' : roomMark(key, {mini: true}) + esc(who.name)) + '</span>',
      (mine && tg.id === 'portal') ? '' : '<span class="to">→ ' + esc(tg.label) + '</span>',
      (opt || plain) ? '' : '<span class="chip ' + st.c + '">' + esc(st.t) + '</span>',
      opt ? '<span class="chip ' + st.c + '">' + (failed ? '⚠️ 전송 실패' : '↗ 보내는 중') + '</span>' : '',
      rep ? '<span class="chip ' + rep.c + '">' + esc(rep.t) + '</span>' : '',
      (function(){ const ac = roomApprovalChip(it); return ac ? '<span class="chip ' + ac.c + '">' + esc(ac.t) + '</span>' : ''; })(),
      it.auto_approved ? '<span class="chip">자동(위임)</span>' : '',
      failed ? '<button type="button" class="act retry" data-retry="' + esc(aid) + '" title="같은 글을 다시 보냅니다">↻ 다시 보내기</button>' : '',
      '<span class="tm">' + esc(roomWhen(it.created_at)) + '</span>'
    ].join('');
    const av = mine ? '' : '<div class="av" role="img" aria-label="' + esc(who.name) + '">' + roomMark(key, {title: who.name}) + '</div>';
    const err = failed ? '<div class="op-err">' + esc(it.error || '보내지 못했어요') + '</div>' : '';
    return '<div class="msg ' + (mine ? 'me' : 'them') + (opt ? ' op' : '') + (failed ? ' bad' : '') + '"' + (aid ? ' id="m-' + esc(aid) + '"' : '') + '>' + av +
      '<div class="bwrap ' + agentCls(key) + '"><div class="meta">' + meta + '</div>' +
      '<div class="bub">' + quoteBox(it) + longTxt(aid, roomMd(body)) + roomNotifyHtml(it) + roomFilesHtml(it) + roomReportLinksHtml(it) + err + '</div>' +
      roomReactHtml(it) + (opt ? '' : bubbleActs(it)) + '</div></div>';
  }
  function bubbleReply(it){
    const st = String((it && it.status) || '').toUpperCase();
    const s = roomStatus(it);
    const key = roomReplyWhoKey(it);
    const who = roomAgentById(key) || roomAgentById('notebook');
    const bot = roomReplyAt(it);
    const chat = roomIsChat(it);
    let cls = '', inner = '';
    if(st === 'PENDING'){
      cls = 'sys';
      const tg = roomTargetKey(it);
      const tl = roomTargetLabel(tg);
      const alias = roomEngineTarget(String((it && it.target) || ''));
      const wait = alias
        ? alias.label + ' 차례예요 — 노트북이 ' + alias.engine + ' 로 답해요'
        : (tg === 'notebook')
        ? '노트북이 60초마다 확인해요'
        : (chat && tg === 'all') ? '등록된 비서들이 다음 확인 때 읽어요'
        : tl.label + roomJosa(tl.name, '이', '가') + ' 다음 확인 때 읽어요';
      inner = '<span class="typing"><i></i><i></i><i></i></span>차례를 기다려요 — ' + esc(wait);
    } else if(st === 'WAITING_APPROVAL'){
      inner = (chat ? '이건 실행이 필요해 보여요. ' : '') + '승인은 포털 회의실에서 해주세요 (15분 안에).';
    } else if(st === 'RUNNING'){
      inner = chat ? '답장 쓰는 중이에요…' : '실행 중이에요…';
    } else if(st === 'DONE'){
      if(roomReportState(it, S.items) === 'miss'){
        cls = 'err';
        inner = '⚠️ 끝났다고만 남기고 회의실에 결과 보고가 없어요 — 무엇을 했고 결과가 어떤지 물어볼까요?';
      } else {
        inner = chat ? roomMd(String(it.result || '네, 알겠습니다.'))
          : roomMd('✅ ' + String(it.result || '완료'));
      }
    } else if(st === 'FAILED' || st === 'TIMEOUT_REVIEW'){
      cls = 'err';
      inner = esc(it.error ? '⚠️ ' + it.error : '⚠️ 답장을 만들지 못했어요');
    } else if(st === 'REVIEW_NEEDED'){
      inner = esc(it.block_reason || it.error || '검토가 필요해요');
    } else if(st === 'REJECTED'){
      cls = 'sys'; inner = '승인되지 않았어요';
    } else if(st === 'EXPIRED'){
      cls = 'sys'; inner = '승인 시간이 지나 실행하지 않았어요';
    } else {
      inner = roomMd(String(it.result || it.error || roomMsgText(it)));
    }
    const badge = (st !== 'RUNNING' && st !== 'PENDING') &&
      ''.concat('<span class="chip rep">답장</span><span class="chip ' + s.c + '">' + esc(s.t) + '</span>');
    const rep = roomReportChip(it, S.items, Date.now());
    const av = '<div class="av" role="img" aria-label="' + esc((who && who.name) || '노트북') + '">' + roomMark(key, {title: (who && who.name) || '노트북'}) + '</div>';
    const aid = String((it && it.id) || '');
    //  '차례를 기다려요' 같은 대기 안내는 말풍선이 아니라 작은 한 줄로(아바타·머리줄 없이) — 대화가 안내문으로 부풀지 않게
    const tiny = st === 'PENDING';
    return '<div class="msg them' + (tiny ? ' tiny' : '') + '"' + (aid ? ' id="r-' + esc(aid) + '"' : '') + '>' + av +
      '<div class="bwrap ' + agentCls(key) + '">' +
      '<div class="meta"><span class="nm">' + roomMark(key, {mini: true}) + esc((who && who.name) || '노트북') + '</span>' +
      (badge || '') + (rep ? '<span class="chip ' + rep.c + '">' + esc(rep.t) + '</span>' : '') +
      '<span class="tm">' + esc(roomWhen(bot)) + '</span></div>' +
      '<div class="bub ' + cls + '">' + quoteBox(it) + longTxt(aid ? 'r-' + aid : '', inner) + roomFilesHtml(it) + roomReportLinksHtml(it) + '</div>' +
      bubbleActs(it) + '</div></div>';
  }
  function sigOf(){
    return S.items.map(i => [i.id, i.status, String(i.result || '').length, i.replied_by || '', i.beat_at || '',
      i.answer_by || '', i.finished_at || '',
      (Array.isArray(i.reactions) ? i.reactions.map(x => x.by + x.e).join(',') : '')].join('~')).join('|') +
      '#opt:' + OPT.map(x => x.id + x.status).join(',') +
      '#' + F.who + '/' + F.st + '/' + F.q + '/' + DM + '/' + (DM ? '' : TAB);   // 🧭 방·탭·낙관적 전송을 바꾸면 다시 그린다(2026-12-13 A-1)
  }
  function renderFeed(force){
    const box = $('feed');
    if(!configured()){ box.innerHTML = emptySetup(); S.sig = ''; bindFeedButtons(); return; }
    if(S.err && !S.items.length){
      box.innerHTML = '<div class="empty"><div class="big">📡</div><h3>' + esc(S.err) + '</h3>' +
        '<p>잠시 뒤 ⟳ 로 다시 확인해 주세요.<br>계속 그러면 서버 설정의 주소·키를 확인해 주세요.</p></div>';
      S.sig = ''; return;
    }
    if(!S.items.length && !S.loaded && !OPT.length){ box.innerHTML = emptyLoading(); S.sig = ''; return; }
    if(!S.items.length && !OPT.length){
      if(DM){ box.innerHTML = emptyDm(); S.sig = ''; bindFeedButtons(); jumpOff(); return; }   // 🧭 1:1 방 첫 화면은 그 비서에게 말 거는 카드
      box.innerHTML = emptyChat(); S.sig = ''; bindFeedButtons(); return;
    }
    const sig = sigOf();
    if(!force && sig === S.sig) return;
    S.sig = sig;
    if(!DM && TAB === 'board'){
      box.innerHTML = renderBoardHtml();
      bindFeedButtons();
      box.scrollTop = 0; jumpOff();
      return;
    }
    const near = nearBottom(), keep = box.scrollTop;
    const all = OPT.concat(S.items);          // 🚀 보내는 중·실패한 내 말을 맨 끝(최신)에
    // 🙋 2026-12-13 A-1/A-2 — 전체 방에서는 '내 것' 탭이 기본. 비서끼리 지시·감시·자동 경고는 '비서끼리' 탭으로.
    const tab = (!DM && TAB === 'mine') ? 'mine' : '';
    const list = all.filter(it =>
      roomVisible(it, F, S.items, Date.now()) && (!DM || roomDmVisible(it, DM)) &&
      !roomIsWatch(it) && !roomIsAutoWarn(it) &&                 // A-2 — 감시·자동 경고는 대화에 안 올린다(상단 현황 숫자로만)
      (!tab || (tab === 'mine' ? roomIsMyThing(it, S.items) : true)));
    if(!list.length){
      if(DM){ box.innerHTML = emptyDm(); bindFeedButtons(); jumpOff(); return; }
      if(tab === 'mine'){
        box.innerHTML = '<div class="empty"><div class="big">🙋</div><h3>내 것은 지금 없어요</h3>' +
          '<p>내가 보낸 일과 그 결과, 결정할 것만 여기에 모여요.<br>비서들이 서로 주고받는 말은 <b>비서끼리</b> 탭에 있어요.</p></div>';
        bindFeedButtons(); jumpOff(); return;
      }
      box.innerHTML = '<div class="empty"><div class="big">🔎</div><h3>이 갈래에는 말이 없어요</h3>' +
        '<p>위 필터를 풀거나 다른 키워드로 찾아보세요.</p></div>';
      bindFeedButtons(); jumpOff(); return;
    }
    let html = '', day = '';
    list.slice().reverse().forEach(it => {
      const d = roomDay(it.created_at);
      if(d && d !== day){ html += '<div class="day"><span>' + esc(d) + '</span></div>'; day = d; }
      html += bubbleMsg(it);
      if(roomShowReply(it)) html += bubbleReply(it);
    });
    html += '<div style="height:6px"></div>';
    box.innerHTML = html;
    try { fileHydrate(); } catch(e) {}                        // 📎 사진은 그린 뒤에 채운다(비밀 키 POST)
    if(!S.painted || near){ box.scrollTop = box.scrollHeight; S.painted = true; jumpOff(); }
    else { box.scrollTop = keep; jumpOn(); }
  }
  function renderFilters(){
    const box = $('fchips');
    const cnt = $('fcnt');
    if(!box) return;
    const stC = ['all', 'live', 'miss', 'wait', 'done'].map(k => [k, ROOM_FILT_ST[k]]);
    const who = [{id: 'all', name: '모두'}].concat([ROOM_ME].concat(ROOM_AGENTS));
    const btn = (k, v, on, inner) => '<button type="button" class="fchip' + (on ? ' on' : '') + '" data-fk="' + k + '" data-fv="' + esc(v) + '">' + inner + '</button>';
    //  2026-12-03 — 비서별 필터 줄은 방 탭(1:1 방)과 같은 일이라 뺐다. 상태 한 줄만 남기고, 걸려 있던 비서 필터가 있으면 풀 수 있게 칩 하나만.
    const whoOn = F.who !== 'all' ? who.filter(a => a.id === F.who)[0] : null;
    box.innerHTML =
      '<span class="fh">상태</span>' + stC.map(x => btn('st', x[0], F.st === x[0], esc(x[1]))).join('') +
      (whoOn ? '<span class="fbr" aria-hidden="true"></span>' + btn('who', 'all', true, roomMark(whoOn.id, {mini: true}) + esc(whoOn.name) + ' ✕') : '');
    if(cnt){
      const shown = S.items.filter(it => roomVisible(it, F, S.items, Date.now())).length;
      const miss = S.items.filter(it => roomReportState(it, S.items) === 'miss').length;
      cnt.textContent = shown + '/' + S.items.length + '건' + (miss ? ' · 보고누락 ' + miss : '') + (F.q ? ' · "' + F.q + '"' : '');
    }
    renderThb();
  }
  function setFilter(k, v){
    if(k === 'st') F.st = ['all', 'live', 'miss', 'wait', 'done'].indexOf(v) >= 0 ? v : 'all';
    else if(k === 'who') F.who = (v === 'all' || whoList().some(a => a.id === v)) ? v : 'all';
    renderFilters(); renderFeed(true); renderHead();
  }
  function whoList(){ return [ROOM_ME].concat(ROOM_AGENTS); }
  function onSearch(){
    const el = $('srch');
    F.q = String((el && el.value) || '').trim();
    renderFilters(); renderFeed(true); renderHead();
  }
  /* ── ↩ 답장 · 💬 스레드 (2026-11-26) ── */
  function setReply(id){
    const it = S.items.filter(x => x && x.id === String(id || ''))[0];
    if(!it) return;
    REPLY = {id: it.id, who: roomQuoteAuthor(it), text: roomShort(roomQuoteText(it), 60)};
    const box = $('rep');
    if(box){
      box.hidden = false;
      $('rep-who').textContent = REPLY.who + '에게 답장';
      $('rep-txt').textContent = REPLY.text;
    }
    const inp = $('inp');
    try { inp.focus(); } catch(e) {}
    onInput();                                  // → 칩이 '그 비서에게'로 바뀐다(2026-12-02)
    toast('답장을 적어보세요 — 보내면 원문을 인용해요');
  }
  function clearReply(){
    REPLY = null;
    const box = $('rep');
    if(box) box.hidden = true;
    onInput();                                  // → 칩을 원래 규칙(@멘션·@전체)으로 되돌린다
  }
  function openThread(id){
    const rid = roomThreadRoot(S.items, id);
    if(!rid) return;
    THREAD = rid;
    const items = roomThreadItems(S.items, rid);
    const box = $('thread'), list = $('thread-list'), n = $('thread-n');
    if(!box || !list) return;
    if(n) n.textContent = items.length + '개 말';
    list.innerHTML = items.map(thRow).join('') || '<div class="th-empty">이어진 말이 없어요</div>';
    box.classList.add('on');
  }
  /* ── 🧵 스레드 모아보기 (2026-12-03) — 답장으로 이어진 말을 한눈에 ── */
  function threadListNow(){
    return roomThreadList(S.items).filter(t => !DM || roomDmVisible(t.root, DM));
  }
  function renderThb(){
    const b = $('thb'), n = $('thb-n');
    if(!b) return;
    const list = threadListNow();
    if(n) n.textContent = String(list.length);
    b.hidden = !list.length;
  }
  function openThreads(){
    const list = threadListNow();
    const box = $('thlist'), ul = $('thlist-list'), n = $('thlist-n');
    if(!box || !ul) return;
    if(n) n.textContent = list.length ? list.length + '개' : '';
    ul.innerHTML = list.length ? list.map(t => {
      const root = t.root, last = t.last || root;
      const who = roomAgentById(t.who) || ROOM_ME;
      return '<button type="button" class="thl" data-th="' + esc(root.id) + '">' +
        '<span class="thl-h">' + roomMark(roomSenderKey(root), {mini: true}) +
        '<b>' + esc(roomShort(roomQuoteText(root), 40)) + '</b>' +
        '<span class="thl-n">' + t.n + '개 말</span></span>' +
        '<span class="thl-b">' + esc(roomShort(roomQuoteText(last), 80)) + '</span>' +
        '<span class="thl-f">마지막 — ' + esc(who.name) + ' · ' + esc(roomWhen(t.last_at)) + '</span></button>';
    }).join('') : '<div class="th-empty">아직 답장으로 이어진 말이 없어요</div>';
    box.classList.add('on');
  }
  function closeThreads(){ const b = $('thlist'); if(b) b.classList.remove('on'); }
  /* ── 📁 보고자료함 (2026-12-07) — 드라이브 「AI비서실_보고자료」의 최근 보고서 ──
   *  말풍선의 보고 링크는 그 말에 붙은 것만 보이고, 지나간 보고서는 여기서 찾는다.
   *  주소는 서버(report_list)가 준 https 드라이브 링크만 — 그래도 한 번 더 거른다(roomReportUrl).
   */
  function repRow(x){
    const u = roomReportUrl(x && x.url);
    if(!u) return '';
    const name = String((x && (x.title || x.name)) || '보고자료');
    const who = String((x && x.author) || '');
    const when = roomWhen((x && (x.modifiedAt || x.createdAt)) || '');
    const qid = String((x && x.queueId) || '');
    const size = (x && x.size) ? roomFileSize(x.size) : '';
    const sub = [when, size, qid].filter(Boolean).join(' · ');
    return '<a class="rpl" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" title="' +
      esc(name + ' — 드라이브에서 열기') + '">' +
      '<span class="rpl-h"><b>' + esc(name) + '</b>' + (who ? '<i>' + esc(who) + '</i>' : '') + '</span>' +
      (sub ? '<span class="rpl-b">' + esc(sub) + '</span>' : '') + '</a>';
  }
  function paintReports(){
    const list = $('rpt-list');
    if(!list) return;
    const rows = (S.reports || []).map(repRow).join('');
    list.innerHTML = rows || '<div class="th-empty">아직 올라온 보고서가 없어요 — AI 가 보고를 마치면 여기에 모여요.</div>';
  }
  function renderReports(force){
    const list = $('rpt-list'), note = $('rpt-note');
    if(!list) return;
    if(!configured()){
      if(note) note.textContent = '서버 설정이 필요해요 — ⚙️ 에서 주소·열쇠를 넣어 주세요.';
      list.innerHTML = '<div class="th-empty">서버 설정 전이에요</div>';
      return;
    }
    if(S.reports && !force){ paintReports(); return; }
    list.innerHTML = '<div class="th-empty">불러오는 중…</div>';
    api('report_list', {limit: 20}).then(d => {
      if(!d || d.ok !== true){
        const code = String((d && d.code) || '');
        const why = code === 'report_folder_missing' ? '드라이브 폴더를 열지 못했어요 — 폴더 ID·권한을 확인해 주세요.'
          : code === 'report_folder' ? '보고자료 폴더 ID 가 올바르지 않아요.'
          : (d && d.error ? String(d.error) : '목록을 받지 못했어요');
        if(note) note.textContent = why;
        list.innerHTML = '<div class="th-empty">목록을 받지 못했어요</div>';
        return;
      }
      S.reports = Array.isArray(d.items) ? d.items : [];
      if(note) note.textContent = '드라이브 「' + String((d.folder && d.folder.name) || 'AI비서실_보고자료') +
        '」의 최근 보고서예요 — 누르면 드라이브에서 열립니다.';
      paintReports();
    }).catch(e => {
      const noconfig = !!(e && e.code === 'noconfig');
      if(note) note.textContent = noconfig ? '서버 설정이 필요해요 — ⚙️ 에서 주소·열쇠를 넣어 주세요.'
        : '불러오지 못했어요 — 예전 배포면 서버 재배포가 필요해요.';
      list.innerHTML = '<div class="th-empty">' + (noconfig ? '서버 설정 전이에요' : '목록을 받지 못했어요') + '</div>';
    });
  }
  function openReports(){
    const box = $('rpt');
    if(!box) return;
    box.classList.add('on');
    renderReports(false);
  }
  function closeReports(){ const b = $('rpt'); if(b) b.classList.remove('on'); }
  function closeThread(){
    THREAD = '';
    const box = $('thread');
    if(box) box.classList.remove('on');
  }
  /* ── 📄 상세 드로어/모달 (2026-12-16 Summary → Detail Progressive Disclosure) ── */
  let DETAIL_ID = '';
  function openDetail(id){
    const targetId = String(id || '');
    const it = OPT.concat(S.items).filter(x => x && String(x.id || '') === targetId)[0];
    const box = $('detail'), body = $('detail-body'), acts = $('detail-acts'), ttl = $('detail-t');
    if(!box || !body || !it) return;
    const m = roomDetailModel(it, S.items);
    if(!m) return;
    DETAIL_ID = m.id;
    if(ttl) ttl.innerHTML = roomMark(m.senderKey, {mini: true}) + '<span>' + esc(m.senderName) + '</span>' +
      '<span class="chip ' + esc(m.status.c) + '">' + esc(m.status.t) + '</span>';
    const metaBits = [
      '<span>대상 <b>' + esc(m.targetLabel) + '</b></span>',
      m.workspace ? '<span>위치 <b>' + esc(m.workspace) + '</b></span>' : '',
      m.created_at ? '<span>시각 <b>' + esc(roomWhen(m.created_at)) + '</b></span>' : '',
      m.duration_ms !== null ? '<span>소요 <b>' + esc(roomDur(m.duration_ms)) + '</b></span>' : '',
      '<span class="det-id">' + esc(m.id) + '</span>'
    ].filter(Boolean).join('');
    body.innerHTML =
      '<div class="det-meta">' + metaBits + '</div>' +
      '<section class="det-sec"><h3>요청 · 프롬프트</h3><div class="det-txt">' + roomMd(m.prompt || '(내용 없음)') + '</div></section>' +
      (m.result ? '<section class="det-sec"><h3>결과 · 보고</h3><div class="det-txt">' + roomMd(m.result) + '</div></section>' : '') +
      (m.error ? '<section class="det-sec err"><h3>오류 · 보류 사유</h3><div class="det-txt">' + esc(m.error) + '</div></section>' : '') +
      roomReportLinksHtml(it) +
      '<details class="det-raw"><summary>원문 JSON · 로그 보기</summary><pre class="det-json">' + esc(m.rawJson) + '</pre></details>';
    if(acts){
      acts.innerHTML =
        (m.needsApproval ? '<a class="det-btn appr" href="../#approval-card" target="_blank" rel="noopener noreferrer">🔔 포털 승인함</a>' : '') +
        '<button type="button" class="det-btn primary" data-det-act="reply" data-id="' + esc(m.id) + '">↩ 답장</button>' +
        (m.threadCount >= 2 ? '<button type="button" class="det-btn" data-det-act="thread" data-id="' + esc(m.id) + '">💬 스레드 ' + m.threadCount + '</button>' : '') +
        '<button type="button" class="det-btn" data-det-act="jump" data-id="' + esc(m.id) + '">↗ 타임라인</button>' +
        '<button type="button" class="det-btn" data-det-act="copy" data-id="' + esc(m.id) + '">📋 복사</button>';
    }
    box.classList.add('on');
  }
  function closeDetail(){
    DETAIL_ID = '';
    const box = $('detail');
    if(box) box.classList.remove('on');
  }
  function thRow(it){
    const mine = roomIsMine(it);
    const key = mine ? roomSenderKey(it) : roomReplyWhoKey(it);
    const who = roomAgentById(key) || ROOM_AGENTS[2];
    const st = roomStatus(it);
    const rep = roomReportChip(it, S.items, Date.now());
    const body = roomMsgText(it) || String((it && (it.result || it.error)) || '');
    const res = String((it && it.result) || '').trim();
    return '<div class="th-row ' + (mine ? 'out' : 'in') + '">' +
      '<div class="th-m">' + roomMark(key, {mini: true}) + '<b>' + esc(who.name) + '</b>' +
      '<span class="chip ' + st.c + '">' + esc(st.t) + '</span>' +
      (rep ? '<span class="chip ' + rep.c + '">' + esc(rep.t) + '</span>' : '') +
      '<span class="th-tm">' + esc(roomWhen(it.created_at)) + '</span></div>' +
      '<div class="th-txt">' + roomMd(body) + '</div>' + roomNotifyHtml(it) +
      (res && res !== body ? '<div class="th-res">' + roomMd(res) + '</div>' : '') +
      '<div class="acts"><button type="button" class="act" data-go="' + esc(it.id) + '">↗ 타임라인에서</button>' +
      '<button type="button" class="act" data-rep="' + esc(it.id) + '">↩ 답장</button></div></div>';
  }
  function bindFeedButtons(){
    const box = $('feed');
    box.querySelectorAll('button[data-act="settings"]').forEach(b => { b.onclick = openSheet; });
    box.querySelectorAll('button[data-fill]').forEach(b => {
      b.onclick = () => { const i = $('inp'); i.value = b.dataset.fill || ''; i.focus(); onInput(); };
    });
    box.querySelectorAll('button[data-go]').forEach(b => {
      b.onclick = () => {
        const id = b.getAttribute('data-go');
        if(TAB === 'board'){ TAB = 'team'; lsSet('room_tab', TAB); S.sig = ''; renderTabs(); renderFeed(true); }
        jumpToMsg(id);
      };
    });
  }
  /** 📋 작업·완료 보드 HTML — 진행 중 / 대기·승인 / 최근 완료 한눈에 */
  function renderBoardHtml(){
    const m = roomBoardModel(S.items);
    const active = m.running.concat(m.waiting);
    const activeCards = active.length ? active.map(x => {
      const who = liveWho(x.owner);
      const cls = ROOM_LIVE_CLS[x.state] || 'pend';
      const since = roomLiveSince(x.it);
      const dur = since ? '<span class="li-el" data-since="' + since + '">' + esc(roomDur(Date.now() - since)) + '</span>' : '';
      const id = String((x.it && x.it.id) || '');
      return '<button type="button" class="bd-card ' + cls + '" data-det="' + esc(id) + '">' +
        '<div class="bd-top"><span class="bd-who">' + roomMark(x.owner || 'all', {mini: true}) + esc(who.name) + '</span>' +
        '<span class="bd-st">' + esc(ROOM_LIVE_ST[x.state] || '대기') + '</span>' +
        '<span class="bd-tm">' + dur + '</span></div>' +
        '<div class="bd-what">' + esc(roomLiveWhat(x.it)) + '</div></button>';
    }).join('') : '<div class="bd-empty">지금 진행 중이거나 밀린 작업이 없어요 🎉</div>';
    const doneCards = m.done.length ? m.done.map(d => {
      const who = liveWho(d.owner);
      const id = String((d.it && d.it.id) || '');
      return '<button type="button" class="bd-card ' + (d.failed ? 'bad' : 'done') + '" data-det="' + esc(id) + '">' +
        '<div class="bd-top"><span class="bd-who">' + roomMark(d.owner || 'all', {mini: true}) + esc(who.name) + '</span>' +
        '<span class="bd-st">' + (d.failed ? '실패' : '완료') + '</span>' +
        '<span class="bd-tm">' + esc(roomWhen(d.when)) + '</span></div>' +
        '<div class="bd-what">' + esc(d.what) + '</div>' +
        (d.res ? '<div class="bd-res">' + esc(d.res) + '</div>' : '') +
        roomReportLinksHtml(d.it) + '</button>';
    }).join('') : '<div class="bd-empty">최근 완료된 작업이 아직 없어요</div>';
    return '<div class="board">' +
      '<div class="bd-kpis">' +
        '<div class="bd-kpi run"><span>🔴 작업 중</span><b>' + m.running.length + '</b></div>' +
        '<div class="bd-kpi wait"><span>⏳ 대기·승인</span><b>' + m.waiting.length + '</b></div>' +
        '<div class="bd-kpi done"><span>✅ 최근 완료</span><b>' + m.done.length + '</b></div>' +
      '</div>' +
      '<section class="bd-sec"><div class="bd-hd"><h3>🔴 지금 작업 중 · 대기</h3><small>' + active.length + '건 · 누르면 상세·제어 열림</small></div><div class="bd-list">' + activeCards + '</div></section>' +
      '<section class="bd-sec"><div class="bd-hd"><h3>✅ 최근 완료한 일 (뭐 했는지)</h3><small>최신 ' + m.done.length + '건</small></div><div class="bd-list">' + doneCards + '</div></section>' +
      '</div>';
  }

  /* ── 🔴 지금 작업 중 — 누가 무슨 일을 하는지(작업 리스트 · 가동 상태) ── */
  function liveWho(id){
    const k = String(id || '');
    if(!k) return {icon: '👥', name: '전체 (먼저 잡는 비서)'};
    const a = roomAgentById(k);
    return a ? {icon: a.icon || '🤖', name: a.name} : {icon: '🤖', name: k};
  }
  function liveWork(x){
    const who = liveWho(x.owner);
    const since = roomLiveSince(x.it);
    const dur = since ? '<span class="li-el" data-since="' + since + '">' + esc(roomDur(Date.now() - since)) + '</span>' : '';
    let tail = dur;
    if(x.state === 'RUNNING') tail += '째';
    else if(x.state === 'PENDING') tail += ' 기다리는 중';
    else if(x.state === 'WAITING_APPROVAL') tail += ' · 포털에서 승인';
    const id = String((x.it && x.it.id) || '');
    return '<button type="button" class="live-w ' + (ROOM_LIVE_CLS[x.state] || '') + '" data-go="' + esc(id) + '"' +
      ' title="' + esc(roomMsgText(x.it)) + '">' +
      '<span class="lw-who">' + roomMark(x.owner || 'all', {mini: true}) + esc(who.name) + '</span>' +
      '<span class="lw-what">' + esc(roomLiveWhat(x.it)) + '</span>' +
      '<span class="lw-tail"><span class="lw-chip ' + (ROOM_LIVE_CLS[x.state] || '') + '">' + esc(ROOM_LIVE_ST[x.state]) + '</span>' +
        '<span class="lw-el">' + tail + '</span></span></button>';
  }
  function liveAg(a, act){
    const when = act.state === 'work' ? '실행 ' + act.n + '건'
      : (act.min === null ? (act.state === 'unknown' ? '신호 없음' : '기록 없음') : roomAgo(act.min));
    return '<span class="live-a ' + act.state + '" title="' + esc(a.name + ' — ' + ROOM_ACT_TXT[act.state] + ' · ' + when) + '">' +
      '<span class="la-n">' + roomMark(a.id, {mini: true}) + esc(a.name) + '</span>' +
      '<span class="la-s">' + esc(ROOM_ACT_TXT[act.state]) + '</span>' +
      (act.state === 'work' ? '' : '<span class="la-w">' + esc(when) + '</span>') + '</span>';
  }
  function renderLive(){
    const box = $('live');
    if(!box) return;
    if(!configured()){ box.innerHTML = ''; box.hidden = true; return; }
    const now = Date.now();
    const live = roomLiveItems(S.items);
    const ids = ROOM_AGENTS.map(a => a.id);
    const c = roomActCounts(ids, S.items, S.sigs, S.usage, S.hb, now);
    const sum = ['work', 'wait', 'idle', 'limit', 'out', 'unknown'].filter(k => c[k])
      .map(k => '<span class="k ' + k + '"><b>' + c[k] + '</b>명 ' + esc(ROOM_ACT_TXT[k]) + '</span>').join('');
    box.hidden = false;
    box.className = 'live' + (live.length ? '' : ' quiet');
    const known = c.work + c.limit + c.wait + c.idle + c.out;   // 신호가 없으면 칩 줄은 접는다
    box.innerHTML =
      '<div class="live-h"><span class="live-t"><i class="ldot' + (live.length ? ' on' : '') + '"></i>지금 작업 중 <b>' + live.length + '</b></span>' +
        '<span class="live-s">' + (sum || '아직 가동 신호가 없어요') + '</span></div>' +
      (live.length ? '<div class="live-ws">' + live.slice(0, ROOM_LIVE_MAX).map(liveWork).join('') +
        (live.length > ROOM_LIVE_MAX ? '<div class="live-more">+ ' + (live.length - ROOM_LIVE_MAX) + '건 더 — 타임라인에서</div>' : '') + '</div>'
        : '<div class="live-none">지금 도는 일은 없어요 — 말을 걸면 여기에 담당·경과가 떠요</div>') +
      (known ? '<div class="live-as">' + ROOM_AGENTS.map(a => liveAg(a, roomAgentAct(a.id, S.items, S.sigs, S.usage, S.hb, now))).join('') + '</div>' : '');
  }
  /** 일 칩을 누르면 그 말로 이동 — 없으면(@전체 대기 등) 아무 일도 안 함 */
  function jumpToMsg(id){
    const rid = String(id || '');
    if(!rid) return;
    const el = $('m-' + rid) || $('r-' + rid);
    if(!el || !el.scrollIntoView) return;
    try { el.scrollIntoView({behavior: 'smooth', block: 'center'}); } catch(e) {}
    if(el.classList){ el.classList.add('flash'); setTimeout(() => { try { el.classList.remove('flash'); } catch(e) {} }, 1500); }
  }
  /** 1초마다 경과 글자만 고친다(목록은 다시 안 그린다) */
  function tickLive(){
    ['live', 'dmwork'].forEach(k => {
      const box = $(k);
      if(!box || !box.querySelectorAll) return;
      box.querySelectorAll('[data-since]').forEach(el => {
        const since = Number(el.getAttribute('data-since'));
        if(!since) return;
        el.textContent = roomDur(Date.now() - since);
      });
    });
  }

  /* ── 🧭 1:1 방 — 방 전환·그 비서가 한 일 (2026-12-03) ──────────────────
   *  · 방 칩: 전체 회의실 + 비서 전원. 진행 중 건수를 배지로 달아 어느 방이 바쁜지 바로 보인다.
   *  · 작업 판: 실행 중 · 승인·검토 · 차례 대기 · 최근 완료 네 칸. 접힌 채로도 건수가 보이고,
   *    펼치면 한 줄씩 — 누르면 그 말로 내려간다(1초마다 경과 글자만 새로 쓴다).
   */
  function renderRooms(){
    const box = $('rooms');
    if(!box) return;
    const live = roomLiveItems(S.items);
    const cnt = {};
    live.forEach(x => { if(x.owner) cnt[x.owner] = (cnt[x.owner] || 0) + 1; });
    const chip = (id, on, inner, title) =>
      '<button type="button" role="tab" class="rchip' + (on ? ' on' : '') + (id ? '' : ' home') + '" data-dm="' + esc(id) + '"' +
      ' aria-selected="' + (on ? 'true' : 'false') + '" aria-controls="feed" title="' + esc(title) + '">' + inner + '</button>';
    const now = Date.now();
    const dot = id => {                                          // 비서 상태등 — 작업 중·대기·쉼·한도·응답 없음
      let st = 'unknown';
      try { st = roomAgentAct(id, S.items, S.sigs, S.usage, S.hb, now).state || 'unknown'; } catch(e) { /* 상태를 못 읽으면 회색 */ }
      return '<i class="sd ' + esc(st) + '" title="' + esc(ROOM_ACT_TXT[st] || '') + '" aria-hidden="true"></i>';
    };
    const html =
      chip('', !DM, '<span class="ri" aria-hidden="true">🏠</span><span class="rn">전체 회의실</span>', '모두의 말을 한 방에서') +
      ROOM_AGENTS.map(a => chip(a.id, DM === a.id,
        dot(a.id) + roomMark(a.id, {mini: true}) + '<span class="rn">' + esc(a.name) + '</span>' +
        (cnt[a.id] ? '<i class="rb" title="진행 중 ' + cnt[a.id] + '건">' + cnt[a.id] + '</i>' : ''),
        a.name + '와 1:1 — ' + (a.role || a.duty || ''))).join('');
    if(box.getAttribute('data-sig') === html) return;          // 20초마다 다시 그려도 옆으로 밀어 둔 자리는 지킨다
    const sl = box.scrollLeft;
    box.innerHTML = html;
    box.setAttribute('data-sig', html);
    box.scrollLeft = sl;
  }
  /** 방을 바꾼다 — 타임라인 필터·입력바 대상·머리말이 한 번에 따라온다 */
  function setDm(id){
    const next = roomDmValid(id) ? String(id) : '';
    if(next === DM){ if(DMW){ DMW = false; renderDmWork(); } return; }
    DM = next;
    lsSet('room_dm', DM);
    DMW = false; lsSet('room_dmw', '0');
    S.sig = ''; S.painted = false;
    renderRooms(); renderDmWork(); renderHead(); renderFilters(); renderFeed(true);
    onInput();
    const f = $('feed'); if(f) f.scrollTop = f.scrollHeight;
    if(DM){
      const a = roomAgentById(DM);
      if(a) toast(a.name + '와 1:1 방 — 보내는 말은 ' + a.name + ' 앞으로 가요');
    } else toast('전체 회의실로 돌아왔어요');
  }
  function dmBadge(cls, n, label){ return n ? '<em class="' + cls + '">' + esc(label) + ' ' + n + '</em>' : ''; }
  /** 작업 판의 한 줄 — 상태 · 요약 · 경과(또는 완료 시각) */
  function dmRow(it, kind){
    const id = String((it && it.id) || '');
    const st = String((it && it.status) || '').toUpperCase();
    const label = kind === 'done' ? (st === 'FAILED' ? '실패' : '완료') : (ROOM_LIVE_ST[st] || roomStatus(it).t);
    const cls = kind === 'done' ? (st === 'FAILED' ? 'bad' : 'done') : (ROOM_LIVE_CLS[st] || 'pend');
    const since = kind === 'done' ? Date.parse(String(roomReplyAt(it) || '')) : roomLiveSince(it);
    const el = kind === 'done'
      ? (since ? esc(roomWhen(new Date(since).toISOString())) : '')
      : (since ? '<span data-since="' + since + '">' + esc(roomDur(Date.now() - since)) + '</span>' : '');
    return '<button type="button" class="dr ' + cls + '" data-go="' + esc(id) + '" title="' + esc(roomMsgText(it)) + ' — 눌러서 그 말로">' +
      '<span class="dr-s">' + esc(label) + '</span>' +
      '<span class="dr-t">' + esc(roomLiveWhat(it)) + '</span>' +
      '<span class="dr-e">' + el + '</span></button>';
  }
  function renderDmWork(){
    const box = $('dmwork');
    if(!box) return;
    const a = DM ? roomAgentById(DM) : null;
    if(!a){ box.hidden = true; box.innerHTML = ''; return; }
    const w = roomDmWork(S.items, DM, Date.now());
    const c = roomDmShort(w);
    const groups = [['실행 중', w.run, 'run'], ['승인·검토', w.wait, 'wait'],
      ['차례 대기', w.pend, 'pend'], ['최근 완료', w.done, 'done']];
    box.hidden = false;
    box.className = 'dmwork' + (DMW ? ' open' : '') + (c.live ? '' : ' quiet');
    let body = '';
    if(DMW){
      body = '<div class="dwb">' +
        groups.filter(g => g[1].length).map(g =>
          '<div class="dwg"><div class="dwg-h">' + esc(g[0]) + ' <b>' + g[1].length + '</b></div>' +
          g[1].map(it => dmRow(it, g[2])).join('') + '</div>').join('') +
        ((c.live + c.done) ? '' : '<div class="dwe">아직 이 비서가 맡은 일이 없어요 — 말을 걸면 여기에 쌓여요</div>') +
        '<div class="dwf2"><button type="button" class="dw-ask" data-fill="@' + esc(a.name) + ' 지금 맡은 일 진행 상황만 3줄로 알려줘">진행 상황 묻기</button>' +
        '<span class="dwnote">최근 불러온 ' + S.items.length + '건 기준 — 오래된 일은 타임라인에서</span></div></div>';
    }
    const trk = roomTrackOf(a);
    box.innerHTML =
      '<button type="button" class="dwh" data-dmw="1" aria-expanded="' + (DMW ? 'true' : 'false') + '"' +
      ' title="' + esc(a.name + '가 한 일·진행 중인 일 ') + (DMW ? '접기' : '펼치기') + '">' +
      '<span class="dwi" aria-hidden="true">' + roomMark(DM, {mini: true}) + '</span>' +
      '<b class="dwn">' + esc(a.name) + '</b>' +
      (trk ? '<span class="dwt">' + esc(trk.icon + ' ' + trk.name) + '</span>' : '') +
      '<span class="dwr">' + esc(a.role || '') + '</span>' +
      '<span class="dwo">' +
        dmBadge('run', c.run, '실행') + dmBadge('wait', c.wait, '승인·검토') + dmBadge('pend', c.pend, '대기') +
        (c.done ? '<em class="done">완료 ' + c.done + '</em>' : '') +
        ((c.live + c.done) ? '' : '<em class="none">맡은 일 없음</em>') +
      '</span><span class="dwf" aria-hidden="true">' + (DMW ? '▴' : '▾') + '</span></button>' + body;
  }

  /* ── 편대 서랍 ── */
  function usageOf(id){
    const u = S.usage && S.usage[id];
    return (u && roomNum(u.pct) !== null) ? u : null;
  }
  function signalOf(id){ return (S.sigs && S.sigs[id]) || null; }
  function summaryPills(sigs){
    const ids = ROOM_AGENTS.filter(a => a.quota !== false).map(a => a.id);
    const c = roomUseSummary(ids, S.usage, sigs || S.sigs, Date.now());
    return ['danger', 'soon', 'ok', 'na', 'unknown'].map(k =>
      '<span class="pill ' + k + '"><i></i>' + ROOM_USE_TXT[k] + ' <b>' + c[k] + '</b></span>').join('');
  }
  function agentRow(a, act, sigs){
    // 사용량 칸이 없는 비서(노트북 = 실행 엔진)는 % 대신 활동만 — 숫자를 안 내는 계정과 섞지 않게
    const sig = sigs ? (sigs[a.id] || null) : signalOf(a.id);
    const v = a.quota === false ? null : roomUseView(a.id, usageOf(a.id), sig, Date.now());
    const hb = S.hb && S.hb.heartbeat;
    const min = (a.id === 'notebook' && hb) ? roomNum(hb.min) : act[a.id];
    let when = '기록 없음', cls = '';
    if(min !== null && min !== undefined){ when = (a.id === 'notebook' ? '응답 ' : '활동 ') + roomAgo(min); if(min <= 30) cls = 'on'; else if(min <= 180) cls = ''; else cls = 'away'; }
    let bar = '';
    if(v && v.pct !== null){
      bar = '<div class="bar"><span class="track" aria-hidden="true"><i class="fill ' + v.state + '" style="width:' + v.pct + '%"></i></span>' +
        '<span class="pct">' + esc(v.label) + '</span></div>';
    } else if(v && v.state === 'na'){
      bar = '<div class="bar"><span class="track" aria-hidden="true"><i class="fill na"></i></span>' +
        '<span class="pct na">' + esc(v.label) + '</span></div>';
    } else if(v){
      bar = '<div class="bar"><span class="pct solo ' + (v.stale ? 'stale' : 'none') + '">' + esc(v.label) + '</span></div>';
    }
    const tags = [];
    const cyc = roomCycleLabel(a.cycle);
    if(cyc) tags.push('<span class="ag-tag cyc">' + esc(cyc) + '</span>');
    roomAuthLabels(a.autoApproved).forEach(lbl => {
      tags.push('<span class="ag-tag auth">🔓 ' + esc(lbl) + '</span>');
    });
    if(Array.isArray(a.strengths)){
      a.strengths.slice(0, 3).forEach(st => { tags.push('<span class="ag-tag">' + esc(st) + '</span>'); });
    }
    const canDm = roomDmValid(a.id);
    return '<div class="ag' + (canDm ? ' click' : '') + '"' + (canDm ? ' data-dm-go="' + esc(a.id) + '" title="' + esc(a.name) + ' 1:1 방으로 이동"' : '') + '>' +
      '<div class="av" role="img" aria-label="' + esc(a.name) + '">' + roomMark(a.id, {title: a.name}) + '</div>' +
      '<div class="ag-b"><div class="ag-n">' + esc(a.name) + '<span class="id">' + esc(a.id) + '</span>' +
      '<span class="st ' + cls + '">' + esc(when) + '</span></div>' +
      '<div class="ag-d">' + esc(a.duty) + '</div>' +
      (tags.length ? '<div class="ag-tags">' + tags.join('') + '</div>' : '') + bar +
      (v && v.note ? '<div class="ag-m">' + esc(v.note) + '</div>' : '') + '</div></div>';
  }
  function enginesHtml(){
    const defs = [
      {id: 'claude', name: '노트북 · 정품클로드', icon: '⚡'},
      {id: 'agy', name: '노트북 · 노트북제미나이', icon: '✨'},
      {id: 'pc', name: '회사 PC · Claude Code', icon: '💻'}
    ];
    // 보고가 있거나(지난 값 포함) 살아 있는 신호가 있는 엔진만 — 없으면 줄을 만들지 않는다
    const rows = defs.filter(d => usageOf(d.id) || signalOf(d.id));
    if(!rows.length) return '';
    return '<div style="padding:14px 10px 4px;font-size:11.5px;font-weight:800;color:var(--hint)">엔진 사용량</div>' +
      rows.map(d => agentRow({id: d.id, name: d.name, icon: d.icon, duty: '남은 %'}, {})).join('');
  }
  function renderDrawer(){
    const now = Date.now();
    const act = roomLastActivity(S.items, now);
    const mergedSigs = roomMergeActivitySignals(S.sigs, act, S.hb, now);
    $('dsum').innerHTML = summaryPills(mergedSigs);
    const groups = roomGroupedAgents(ROOM_AGENTS, ROOM_TRACKS);
    $('dlist').innerHTML = groups.map(g =>
      '<section class="dg" aria-label="' + esc(g.track.name) + '">' +
      '<div class="dg-h"><span class="dg-t">' + esc(g.track.icon + ' ' + g.track.name) + ' <b>' + g.agents.length + '</b></span>' +
      (g.track.desc ? '<span class="dg-d">' + esc(g.track.desc) + '</span>' : '') + '</div>' +
      g.agents.map(a => agentRow(a, act, mergedSigs)).join('') + '</section>'
    ).join('') + enginesHtml();
    const hb = S.hb && S.hb.heartbeat;
    const c = S.sum || {};
    const lines = [];
    lines.push('서버 <b>' + (configured() ? (S.err ? '오류 — ' + esc(S.err) : '연결됨') : '설정 전') + '</b>' +
      (S.at ? ' · 마지막 확인 <b>' + esc(roomClock(S.at)) + '</b>' : ''));
    lines.push('노트북 <b>' + (hb && roomNum(hb.min) !== null ? roomAgo(hb.min) : '신호 없음') + '</b>' +
      ' · 대기 <b>' + (c.pending || 0) + '</b> · 승인 <b>' + (c.waiting || 0) + '</b> · 실행 <b>' + (c.running || 0) + '</b>');
    lines.push('잔여 %는 포털·비서가 기록한 값이에요 — ' + roomResetText('pi1') +
      ' · 리셋이 지나면 지난 값은 지우고 새 보고를 기다려요(회사 PC는 월요일 09:00)');
    lines.push('숫자를 안 내는 계정(피클 무료 등)은 가동 신호로만 「비공개」 · 위험 &lt;10% · 임박 &lt;30%');
    const cur = roomWsPick(S.wss, S.ws);
    const wsOpts = (S.wss.length ? S.wss : ['hub-agent']).map(w =>
      '<option value="' + esc(w) + '"' + (w === cur ? ' selected' : '') + '>' + esc(roomWsName(w)) + '</option>').join('');
    $('dfoot').innerHTML = lines.map(l => '<div>' + l + '</div>').join('') +
      '<div class="wsrow"><label for="d-ws">보내는 곳</label><select id="d-ws">' + wsOpts + '</select></div>';
    const sel = $('d-ws');
    if(sel) sel.onchange = () => { S.ws = sel.value; lsSet('room_ws', S.ws); toast('보내는 곳 — ' + roomWsName(S.ws)); };
  }
  function drawerOpen(){
    $('scrim').classList.add('on');
    $('drawer').classList.add('on');
    $('drawer').setAttribute('aria-hidden', 'false');
    renderDrawer();
    if(configured() && Date.now() - S.usageAt > 60000) fetchUsage();
    if(configured() && Date.now() - S.statusAt > 60000) fetchStatus();
    if(Date.now() - S.sigAt > 5 * 60000) fetchSignals();   // 신호는 5분에 한 번이면 충분해요
  }
  function drawerClose(){
    $('scrim').classList.remove('on');
    $('drawer').classList.remove('on');
    $('drawer').setAttribute('aria-hidden', 'true');
  }

  /* ── 입력바 ── */
  let chipsExpanded = false;   // 🏷️ 「더 보기」 — 개인 칩 접기(2026-12-14 역할 칩)
  function renderChips(){
    const map = roomMentionMap();
    // 역할 칩 5개가 맨 앞 — 받는 사람을 역할로 부른다(서버가 두 계정 중 한가한 쪽에 놓는다).
    const roleChips = ROOM_ROLE_CHIPS.map(l =>
      '<button type="button" class="mchip role" data-m="' + esc(l) + '">' + esc(l) + '</button>').join('');
    const rest = ROOM_CHIPS.slice(ROOM_CHIPS_VISIBLE);
    const restChips = (chipsExpanded ? rest : []).map(l => {
      const id = map[l] || (l === '@전체' ? 'all' : '');
      return '<button type="button" class="mchip' + (l === '@전체' ? ' all' : '') + '" data-m="' + esc(l) + '">' +
        roomMark(id || 'all', {mini: true}) + esc(l) + '</button>';
    }).join('');
    const headChips = ROOM_CHIPS.slice(0, ROOM_CHIPS_VISIBLE).map(l => {
      const id = map[l] || (l === '@전체' ? 'all' : '');
      return '<button type="button" class="mchip' + (l === '@전체' ? ' all' : '') + '" data-m="' + esc(l) + '">' +
        roomMark(id || 'all', {mini: true}) + esc(l) + '</button>';
    }).join('');
    const moreBtn = rest.length
      ? '<button type="button" class="mchip more" data-more="1">' + (chipsExpanded ? '접기' : ROOM_CHIPS_MORE) + '</button>'
      : '';
    $('chips').innerHTML = roleChips + headChips + (chipsExpanded ? moreBtn + restChips : moreBtn) ;
    $('chips').querySelectorAll('button').forEach(b => {
      b.onclick = () => { if(b.dataset.more){ chipsExpanded = !chipsExpanded; renderChips(); } else insertMention(b.dataset.m); };
    });
  }
  function insertMention(label){
    const inp = $('inp');
    const s = String(inp.value || '');
    const a = typeof inp.selectionStart === 'number' ? inp.selectionStart : s.length;
    const b = typeof inp.selectionEnd === 'number' ? inp.selectionEnd : a;
    const before = s.slice(0, a), after = s.slice(b);
    const sp = (before && !/\s$/.test(before)) ? ' ' : '';
    const ins = sp + label + ' ';
    inp.value = before + ins + after;
    const pos = (before + ins).length;
    try { inp.focus(); inp.setSelectionRange(pos, pos); } catch(e) {}
    onInput();
  }
  function autoGrow(){
    const inp = $('inp');
    inp.style.height = 'auto';
    inp.style.height = Math.min(132, Math.max(42, inp.scrollHeight)) + 'px';
  }
  function currentTarget(){
    const inp = $('inp');
    // 🧭 본문 @이름 → 답장 원문의 주인 → 1:1 방 주인 → @전체 (2026-12-03)
    return roomSendTarget(inp ? inp.value : '', DM, REPLY && REPLY.id, S.items);
  }
  function onInput(){
    autoGrow();
    const text = $('inp').value;
    const t = roomTargetLabel(currentTarget());
    $('to').innerHTML = '→ ' + roomMark(t.id, {mini: true}) + '<b>' + esc(t.label) + '</b>';
    $('to').querySelector('b').className = '';
    const n = text.length;
    // 📎 붙인 파일 수를 같이 보여 준다 — 글을 안 적어도 보낼 수 있다는 걸 알 수 있게(2026-11-27)
    $('cnt').textContent = n + '/' + ROOM_TEXT_MAX + (PEND.length ? ' · 📎 ' + PEND.length : '');
    $('cnt').classList.toggle('warn', n > ROOM_TEXT_MAX * 0.95);
    const cur = roomTargetFromText(text);
    const map = roomMentionMap();
    $('chips').querySelectorAll('button').forEach(b => {
      b.dataset.on = (cur && map[b.dataset.m] === cur) ? '1' : '0';
    });
  }
  /* ── 🚀 낙관적 전송 (2026-12-03) — 10~20초 기다리지 않고 바로 말풍선을 띄운다
   *  · 보내기 = ① 내 말을 OPT 에 넣어 즉시 그림(상태 '보내는 중') → ② 서버 접수 → 서버가 준 줄로 교체
   *  · 실패하면 말풍선을 지우지 않는다 — '전송 실패'로 남기고 ↻ 다시 보내기(같은 글·대상·첨부)
   *  · 접수는 됐는데 응답이 늦어 두 번 보내도 서버가 같은 글·대상을 중복으로 걸러 준다(duplicate)
   */
  const OPT = [];                                 // 보내는 중·실패한 내 말(서버 목록에는 아직 없다)
  let OPT_N = 0;
  function optAdd(text, target, payload, files){
    const now = new Date().toISOString();
    const it = {id: 'opt-' + (++OPT_N) + '-' + Date.now(), opt: true, source: 'portal', target: target,
      kind: 'chat', status: 'SENDING', summary: text, created_at: now, files: files || [], payload: payload};
    OPT.push(it);
    S.sig = ''; renderFeed(true);
    const f = $('feed'); if(f){ f.scrollTop = f.scrollHeight; pinned = true; jumpOff(); }
    return it;
  }
  function optDrop(id){
    const k = String(id || '');
    for(let i = OPT.length - 1; i >= 0; i--) if(OPT[i].id === k) OPT.splice(i, 1);
    S.sig = '';
  }
  /** 접수 한 번 — 성공하면 서버가 준 줄로 바꾸고, 실패하면 말풍선을 '전송 실패'로 남긴다 */
  async function optPost(tmp){
    const payload = tmp.payload || {};
    try{
      const ws = roomWsPick(S.wss, S.ws) || 'hub-agent';
      // 🎭 보낸이(2026-12-14 B-1) — 고른 보낸이가 그대로 source 로 간다(포털이면 예전 길). 서버 qqSourceOf_ 가 못박는다.
      const src = (tmp.source === 'portal' || !roomAgentById(tmp.source)) ? 'portal' : String(tmp.source);
      const d = await api('queue_enqueue', {type: 'claude_prompt', workspace: ws, payload: payload, source: src, client_id: src});
      if(!d || d.ok !== true){
        const err = new Error((d && (d.error || d.code)) || '서버 확인');
        err.code = d && d.code; err.soft = true;
        throw err;
      }
      optDrop(tmp.id);
      const got = d.item;
      if(got && got.id) S.items = [got].concat(S.items.filter(x => x && x.id !== got.id));
      S.sig = ''; renderFeed(true);
      toast(d.duplicate ? '같은 말이 이미 대기 중이에요' : roomTargetLabel(payload.target).label + ' 앞으로 보냈어요');
      await load('full');
      return true;
    } catch(e){
      tmp.status = 'FAILED_LOCAL';
      tmp.error = (e && e.code === 'unauthorized') ? '비밀 키가 맞지 않아요'
        : (e && e.soft) ? String(e.message || '서버가 받지 못했어요') : '보내지 못했어요 — 연결을 확인해 주세요';
      S.sig = ''; renderFeed(true);
      toast((e && e.code === 'unauthorized') ? '비밀 키가 맞지 않아요 (⚙️ 서버 설정)' : '보내지 못했어요 — 말풍선의 ↻ 로 다시 보내요');
      return false;
    }
  }
  async function resend(id){
    const tmp = OPT.filter(x => x && x.id === String(id || ''))[0];
    if(!tmp || tmp.status === 'SENDING') return;
    tmp.status = 'SENDING'; delete tmp.error;
    S.sig = ''; renderFeed(true);
    await optPost(tmp);
  }
  /* 🎭 보낸이 선택 렌더링 (2026-12-14 B-1) */
  function roomWhoRender(){
    const sel = $('room-who');
    if(!sel) return;
    sel.innerHTML = roomSenderList().map(a =>
      `<option value="${esc(a.id)}"${ROOM_WHO === a.id ? ' selected' : ''}>${esc((a.icon || '🤖') + ' ' + a.name)}</option>`).join('');
  }
  function roomWhoSave(){
    const sel = $('room-who');
    const v = sel && typeof sel.value === 'string' ? sel.value : '';
    if(roomSenderList().some(x => x.id === v)) ROOM_WHO = v;
    try { localStorage.setItem(ROOM_WHO_KEY, ROOM_WHO); } catch(e) {}
    const lab = roomSenderLabel(ROOM_WHO);
    roomOptSync();
    toast('이제 ' + lab.icon + ' ' + lab.name + ' 이름으로 말해요', 3000);
  }
  function roomOptSync(){
    const btn = $('cmp-opt-btn'), box = $('cmp-opts');
    if(box) box.hidden = !CMP_OPTS;
    if(!btn) return;
    btn.classList.toggle('on', CMP_OPTS);
    btn.setAttribute('aria-expanded', CMP_OPTS ? 'true' : 'false');
    const modeNames = {chat: '대화', ask: '📦 오더', edit: '✏️ 수정', report: '📝 보고', request: '🙏 요청'};
    const custom = (ROOM_WHO !== 'portal') || (ROOM_MODE !== 'chat');
    btn.classList.toggle('custom', custom);
    if(!custom){ btn.textContent = '⚙️ 옵션'; return; }
    const bits = [];
    if(ROOM_WHO !== 'portal'){ const w = roomSenderLabel(ROOM_WHO); bits.push(w.icon + ' ' + w.name); }
    if(ROOM_MODE !== 'chat') bits.push(modeNames[ROOM_MODE] || ROOM_MODE);
    btn.textContent = bits.join(' · ');
  }
  function roomWhoLoad(){
    try { const v = localStorage.getItem(ROOM_WHO_KEY); if(roomSenderList().some(x => x.id === v)) ROOM_WHO = v; } catch(e) {}
  }
  /** 보낸이 라벨 — 포털 ordSenderLabel 과 같은 규칙 */
  function roomSenderLabel(id){
    const k = String(id || '').toLowerCase().trim();
    if(k === 'portal') return {id: 'portal', name: '포털', icon: '🌐'};
    const a = roomAgentById(k);
    return a ? {id: a.id, name: a.name, icon: a.icon || '🤖'} : {id: 'portal', name: '포털', icon: '🌐'};
  }
  /** 발신 필터 목록 — 포털 ordSenderList 와 같은 규칙(노트북 제외) */
  function roomSenderList(){
    const out = [{id: 'portal', name: '포털', icon: '🌐', color: 'me'}];
    roomAgentMentions().forEach(a => { if(a.id !== 'notebook') out.push(a); });
    return out;
  }
  /* 🎭 모드 렌더링 (2026-12-14 B-1) — 5개 역할: 대화·오더·수정·보고·요청 */
  function roomModeSet(m){
    ROOM_MODE = ['chat', 'ask', 'edit', 'report', 'request'].indexOf(m) >= 0 ? m : 'chat';
    const box = $('room-mode');
    if(box && box.querySelectorAll){
      box.querySelectorAll('button').forEach(b => {
        b.classList.toggle('on', b.dataset && b.dataset.m === ROOM_MODE);
      });
    }
    try { localStorage.setItem(ROOM_MODE_KEY, ROOM_MODE); } catch(e) {}
    roomOptSync();
    const tips = {
      chat: '대화 모드 — 비서가 "이렇게 하겠습니다" 하고 답해요',
      ask: '오더 모드 — 큐에 넣고 결과까지 받아요(파일은 안 고침)',
      edit: '수정 모드 — 파일을 고치는 오더는 승인이 필요할 수 있어요',
      report: '보고 모드 — 끝낸 일의 결과를 남겨요',
      request: '요청 모드 — 다른 비서에게 일을 시켜요(자동 배정)'
    };
    toast(tips[ROOM_MODE] || tips.chat, 3200);
  }
  function roomModeLoad(){
    try { const m = localStorage.getItem(ROOM_MODE_KEY); if(['chat','ask','edit','report','request'].indexOf(m) >= 0) ROOM_MODE = m; } catch(e) {}
  }

  async function send(){
    if(S.sending) return;
    const inp = $('inp');
    let text = String(inp.value || '').trim();
    if(!configured()){ openSheet(); return; }
    // 📎 첨부만 보내도 된다 — 글이 없으면 첨부 줄로 채운다(서버는 빈 글을 거절한다)
    if(!text && PEND.length) text = '📎 첨부 ' + PEND.length + '개 보냅니다';
    if(!text){ toast('보낼 말을 적어주세요'); return; }
    if(text.length > ROOM_TEXT_MAX){ toast(ROOM_TEXT_MAX.toLocaleString() + '자 안으로 줄여주세요'); return; }
    const target = currentTarget();
    const mode = ROOM_MODE;
    const kind = (mode === 'chat') ? 'chat' : 'ask';
    const payload = {prompt: text, mode: mode === 'edit' ? 'edit' : 'ask', kind: kind, target: target};
    // 보고/요청 모드면 payload 에 표시
    if(mode === 'report') payload.report = true;
    if(mode === 'request') payload.request = true;
    // 답장이면 어느 말에 대한 답장인지 함께 보낸다 — 서버가 오더를 이어 붙이고 화면이 인용 박스를 그린다(2026-11-26)
    if(REPLY && REPLY.id && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,59}$/.test(REPLY.id)) payload.reply_to = REPLY.id;
    // 보낸이가 portal 이 아니면 source 를 그 비서로(보낸이 분리 2단계 전까지는 portal 로만)
    const source = (ROOM_WHO === 'portal') ? 'portal' : ROOM_WHO;
    S.sending = true;
    const btn = $('send');
    if(btn){ btn.disabled = true; }
    try{
      // 📎 첨부 — 먼저 Drive(포털_공유)로 올리고 id 만 싣는다. 실패하면 말을 보내지 않는다.
      if(PEND.length){
        const ups = await fileUploadAll();
        if(!ups){ toast('첨부를 올리지 못해 보내지 않았어요 — 다시 눌러주세요'); return; }
        if(ups.length) payload.files = ups;
      }
      // 🚀 여기서부터가 낙관적 — 입력창을 바로 비우고 내 말을 먼저 띄운 뒤 서버에 접수한다
      const files = Array.isArray(payload.files) ? payload.files.slice() : [];
      inp.value = '';
      if(PEND.length) fileClear();
      clearReply();
      onInput();
      autoGrow();
      const tmp = optAdd(text, target, payload, files);
      // 보낸이를 opt 에도 기록
      tmp.source = source;
      await optPost(tmp);
    } catch(e){
      toast(e && e.code === 'unauthorized' ? '비밀 키가 맞지 않아요 (⚙️ 서버 설정)' : '보내지 못했어요 — 연결을 확인해 주세요');
    } finally {
      S.sending = false;
      if(btn){ btn.disabled = false; btn.innerHTML = SEND_ICON; }
    }
  }

  /* ── 📎 파일·이미지 붙이기 (2026-11-27) ───────────────────────────
   *  포털과 같은 길: 사진은 올리기 전에 줄이고(긴 변 1,600px·JPEG .82),
   *  file_upload 로 Drive 「포털_공유」에 올린 뒤 말에는 {id,n,s,m} 만 싣는다.
   *  올리지 못하면 **말을 보내지 않는다**(첨부가 조용히 빠진 말이 가면 안 된다).
   */
  const FMAX = ROOM_FILE_MAX;
  let PEND = [];                                  // [{name,size,mime,dataUrl}]
  const FCACHE = {};                              // 파일 id → data URL
  let FBUSY = false;

  function fileSize(n){ return roomFileSize(n); }
  function fileRead(blob){
    return new Promise((res, rej) => {
      try{
        if(typeof FileReader === 'undefined') return rej(new Error('nofilereader'));
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result || ''));
        fr.onerror = () => rej(new Error('read'));
        fr.readAsDataURL(blob);
      }catch(e){ rej(e); }
    });
  }
  function fileShrink(file){
    return new Promise(res => {
      const give = v => res(v || file);
      try{
        const m = String((file && file.type) || '').toLowerCase();
        if(!/^image\//.test(m) || /gif|svg|heic/.test(m)) return give(file);
        if(typeof FileReader === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return give(file);
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          try{
            const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            const big = Math.max(w, h);
            if(!(big > 0)){ try{ URL.revokeObjectURL(url); }catch(_){} return give(file); }
            if(big <= 1600 && (file.size || 0) <= 900 * 1024){ try{ URL.revokeObjectURL(url); }catch(_){} return give(file); }
            const k = Math.min(1, 1600 / big);
            const cv = document.createElement('canvas');
            cv.width = Math.max(1, Math.round(w * k));
            cv.height = Math.max(1, Math.round(h * k));
            const g2 = cv.getContext('2d');
            if(!g2){ try{ URL.revokeObjectURL(url); }catch(_){} return give(file); }
            g2.drawImage(img, 0, 0, cv.width, cv.height);
            cv.toBlob(b => {
              try{ URL.revokeObjectURL(url); }catch(_){}
              if(!b || b.size >= (file.size || 0)) return give(file);
              const nm = String(file.name || '사진').replace(/\.[^.]*$/, '') + '.jpg';
              try { give(new File([b], nm, {type: 'image/jpeg'})); }
              catch(_) { give({name: nm, size: b.size, type: 'image/jpeg'}); }
            }, 'image/jpeg', 0.82);
          }catch(e){ try{ URL.revokeObjectURL(url); }catch(_){} give(file); }
        };
        img.onerror = () => { try{ URL.revokeObjectURL(url); }catch(_){} give(file); };
        img.src = url;
      }catch(e){ give(file); }
    });
  }
  async function fileAdd(list){
    const arr = [];
    try{ for(let i = 0; i < (list ? list.length : 0); i++){ if(list[i]) arr.push(list[i]); } }catch(_){}
    if(!arr.length) return PEND.slice();
    const skip = [];
    for(let i = 0; i < arr.length; i++){
      let g = arr[i];
      try { g = await fileShrink(g); } catch(_) { g = arr[i]; }
      const why = roomFileWhy(g && g.type, g && g.size, PEND.length);
      if(why){ skip.push(String((g && g.name) || '파일') + ' — ' + why); continue; }
      let dataUrl = '';
      try { dataUrl = await fileRead(g); }
      catch(_){ skip.push(String((g && g.name) || '파일') + ' — 내용을 읽지 못했어요'); continue; }
      if(!dataUrl){ skip.push(String((g && g.name) || '파일') + ' — 내용이 비어 있어요'); continue; }
      PEND.push({ name: String((g && g.name) || '파일'), size: roomNum(g && g.size) || 0,
        mime: String((g && g.type) || '').toLowerCase().split(';')[0].trim(), dataUrl: dataUrl });
    }
    fileRender();
    if(skip.length) toast('못 붙인 파일: ' + skip.join(' / '));
    else if(arr.length) toast('첨부 ' + PEND.length + '개 — 보낼 때 함께 올라가요');
    return PEND.slice();
  }
  function fileRender(){
    const box = $('rfiles'), btn = $('fbtn');
    if(btn) btn.classList[PEND.length ? 'add' : 'remove']('on');
    if(!box) return;
    if(!PEND.length){ box.innerHTML = ''; box.hidden = true; return; }
    box.innerHTML = PEND.map((f, i) => {
      const img = /^image\//.test(f.mime);
      const th = img ? '<img src="' + esc(f.dataUrl) + '" alt="">' : '<span class="ric">' + esc(roomFileIcon(f.mime)) + '</span>';
      return '<div class="rf" title="' + esc(f.name + ' · ' + fileSize(f.size)) + '">' + th +
        '<span><b>' + esc(f.name) + '</b><i>' + esc(fileSize(f.size)) + '</i></span>' +
        '<button class="rx" type="button" data-fr="' + i + '" aria-label="첨부 빼기" title="첨부 빼기">✕</button></div>';
    }).join('');
    box.hidden = false;
  }
  function fileRemove(i){
    const n = roomNum(i);
    if(n === null || n < 0 || n >= PEND.length) return;
    PEND.splice(n, 1);
    fileRender();
  }
  function fileClear(){ PEND = []; fileRender(); }
  function filePick(){
    const el = $('finp');
    if(el && el.click) el.click();
  }
  async function fileUploadAll(){
    const out = [];
    for(let i = 0; i < PEND.length; i++){
      const f = PEND[i];
      showStrip('📎 올리는 중 ' + (i + 1) + '/' + PEND.length + ' — ' + f.name);
      let d = null;
      try { d = await api('file_upload', {name: f.name, mime: f.mime, size: f.size, data: f.dataUrl}); }
      catch(e){ d = null; }
      if(!d || d.ok !== true || !d.file || !d.file.id){
        const why = (d && /알 수 없는 요청/.test(String(d.error || '')))
          ? '서버 재배포가 필요해요(Code.gs)'
          : ((d && (d.error || d.code)) || '연결 확인');
        showStrip('📎 ' + f.name + ' 을(를) 올리지 못했어요 — ' + why + ' · 첨부는 그대로 두었어요', true);
        return null;
      }
      out.push({ id: String(d.file.id), n: String(d.file.n || f.name),
        s: (roomNum(d.file.s) !== null ? d.file.s : f.size), m: String(d.file.m || f.mime) });
    }
    hideStrip();
    return out;
  }
  async function fileData(id){
    const k = String(id || '');
    if(!k) return '';
    if(FCACHE[k]) return FCACHE[k];
    if(!configured()) return '';
    let d = null;
    try { d = await api('file_get', {id: k}); } catch(e){ d = null; }
    if(!d || d.ok !== true || !d.data) return '';
    const sm = roomSafeMime(d.m);
    const url = 'data:' + sm.mime + ';base64,' + String(d.data);
    FCACHE[k] = url;
    return url;
  }
  function fileHydrate(){
    try{
      const box = $('feed');
      if(!box || !box.querySelectorAll) return;
      box.querySelectorAll('img.cimg[data-fid]').forEach(img => {
        const id = String(img.getAttribute('data-fid') || '');
        if(!id) return;
        if(FCACHE[id]){ img.src = FCACHE[id]; return; }
        if(img.getAttribute('data-busy') === '1') return;
        img.setAttribute('data-busy', '1');
        fileData(id).then(url => {
          if(url) img.src = url;
          else img.title = String(img.getAttribute('data-fname') || '사진') + ' — 불러오지 못했어요';
          img.removeAttribute('data-busy');
        }).catch(() => { img.removeAttribute('data-busy'); });
      });
    }catch(_){}
  }
  async function fileOpen(id, name){
    const k = String(id || '');
    if(!k) return;
    if(!FCACHE[k]){
      toast('📎 여는 중…');
      const got = await fileData(k);
      if(!got){ toast('📎 파일을 열지 못했어요 — Drive 에서 지웠거나 연결을 확인해 주세요'); return; }
    }
    const url = FCACHE[k], nm = String(name || 'file');
    try{
      const a = document.createElement('a');
      a.href = url; a.download = nm;
      document.body.appendChild(a); a.click();
      if(a.remove) a.remove();
      return;
    }catch(_){}
    const headMime = (String(url || '').match(/^data:([^;,]+)/i) || [])[1] || '';
    if(roomSafeMime(headMime).inlineUnsafe){ toast('보안상 이 형식은 새 창으로 바로 열지 않아요'); return; }
    try{ window.open(url, '_blank', 'noopener,noreferrer'); }catch(_){}
  }
  function onPaste(e){
    try{
      const dt = e && e.clipboardData;
      if(!dt) return;
      const got = [];
      if(dt.files && dt.files.length){ for(let i = 0; i < dt.files.length; i++) got.push(dt.files[i]); }
      if(!got.length && dt.items){
        for(let i = 0; i < dt.items.length; i++){
          const it = dt.items[i];
          if(it && it.kind === 'file' && it.getAsFile){ const f = it.getAsFile(); if(f) got.push(f); }
        }
      }
      if(!got.length) return;
      if(e.preventDefault) e.preventDefault();
      fileAdd(got);
    }catch(_){}
  }
  function onDrop(e){
    try{
      if(e && e.preventDefault) e.preventDefault();
      const dt = e && e.dataTransfer;
      if(dt && dt.files && dt.files.length) fileAdd(dt.files);
    }catch(_){}
  }

  /* ── 🔐 구글 로그인 · 권한 (2026-12-01) ──────────────────────
     · 클라이언트 ID·이메일은 코드에 없다 — 서버 auth_config 가 준다(auth-client.js)
     · 64자 키는 그대로: 키가 있으면 예전 길로 들어가고 세션은 쓰지 않는다
     · 회의실 데이터는 전부 레이 님 것 → 서버(SESSION_SCOPE 'owner')가 관리자 역할에만 연다 */
  function accSay(id, t, bad){
    const el = $(id);
    if(el){ el.textContent = t || ''; el.style.color = bad ? 'var(--bad)' : 'var(--sub)'; }
  }
  function accApply(a){
    ACC = (window.GisClient && window.GisClient.save) ? window.GisClient.save(a) : null;
    renderAcc();
    return ACC;
  }
  function renderAcc(){
    const lo = $('d-logout');
    if(lo) lo.hidden = !configured();
    const chip = $('acc');
    if(!chip) return;
    if(!ACC || !ACC.badge || serverKey()){ chip.hidden = true; return; }
    chip.hidden = false;
    chip.className = 'lchip ' + String(ACC.tone || '');
    chip.textContent = (ACC.isAdmin ? '🛡️ ' : (ACC.tone === 'trial' ? '⏳ ' : '🔐 ')) + ACC.badge;
    chip.title = ACC.message || ACC.label || '로그인 상태';
  }
  function sessionDrop(){
    if(window.GisClient) window.GisClient.clearSession();
    ACC = null; renderAcc();
  }
  function roomLogout(){
    sessionDrop();
    try { localStorage.removeItem('portal_server_key'); } catch(_) {}
    renderAcc();
    accLockHide();
    drawerClose();
    openSheet();
  }
  function accLockShow(v){
    const box = $('lock');
    if(!box || !v) return;
    $('lock-ico').textContent = v.tone === 'blocked' ? '🚫' : (v.tone === 'trial' || v.tone === 'active' ? '⏳' : '🔒');
    $('lock-t').textContent = v.badge || '이용 권한 확인';
    let msg = (window.GisClient ? window.GisClient.notice(v) : (v.message || '')) || '';
    if(v.dataScope === 'none') msg = (msg ? msg + ' ' : '') + '회의실은 지금 관리자 계정만 볼 수 있어요.';
    $('lock-msg').textContent = msg;
    box.classList.add('on');
  }
  function accLockHide(){ const box = $('lock'); if(box) box.classList.remove('on'); }
  /** 회의실 데이터를 지금 읽어도 되는가 — 세션이 있고 판정이 'all' 이 아니면 안 된다 */
  function accessOk(){ return !serverSession() || !ACC || ACC.dataScope === 'all'; }
  /** 로그인 시트에 구글 버튼을 그린다 — 실패하면 관리자 키 칸을 펼친다(폴백) */
  async function gateGis(){
    const btn = $('gsi-btn');
    if(btn) btn.textContent = '';
    if(GATE_BUSY) return;
    const url = serverUrl();
    if(!url){
      accSay('g-msg', '서버 주소를 먼저 넣어 주세요 — 아래 관리자 키 칸에서 함께 넣을 수 있어요.', true);
      const kf0 = $('kfall'); if(kf0) kf0.open = true;
      return;
    }
    if(!window.GisClient){ accSay('g-msg', '로그인 도우미를 못 불러왔어요 — 관리자 키로 연결해 주세요.', true); return; }
    GATE_BUSY = true;
    try{
      accSay('g-msg', '구글 로그인 준비 중…');
      const cfg = await window.GisClient.config(url);
      const g = window.GisClient.gis(cfg);
      if(!g.ready){
        accSay('g-msg', g.message || '구글 로그인이 아직 설정되지 않았어요 — 관리자 키로 연결해 주세요.', true);
        const kf = $('kfall'); if(kf) kf.open = true;
        return;
      }
      await window.GisClient.ensure();
      const r = window.GisClient.render(btn, cfg, gateCredential);
      accSay('g-msg', r.ok ? '' : (r.message || ''), !r.ok);
    } catch(e){ accSay('g-msg', '서버에 닿지 못했어요 — 주소를 확인해 주세요', true); }
    finally { GATE_BUSY = false; }
  }
  /** 구글 버튼 → ID 토큰 → 서버 검증 → 세션 */
  async function gateCredential(cred, code){
    if(code === 'cancelled'){ accSay('g-msg', '구글 로그인을 취소했어요.'); return; }
    if(!cred){ accSay('g-msg', '구글 로그인을 받지 못했어요 — 다시 시도해 주세요.', true); return; }
    accSay('g-msg', '구글 계정을 확인하는 중…');
    let r = null;
    try { r = await window.GisClient.login(serverUrl(), cred); }
    catch(e){ accSay('g-msg', '로그인 확인에 실패했어요 — 잠시 뒤 다시 시도해 주세요.', true); return; }
    if(r && r.ok && r.token){
      window.GisClient.saveSession(r.token, r.access);
      const v = accApply(r.access);
      closeSheet();
      if(v && v.dataScope === 'all'){ toast('로그인했어요 ✓'); S.painted = false; await load('full'); }
      return;
    }
    if(r && r.access && (r.code === 'expired' || r.code === 'blocked')){ accLockShow(accApply(r.access)); closeSheet(); return; }
    accSay('g-msg', (r && r.error) || '구글 로그인을 확인하지 못했어요', true);
  }
  /** 첫 화면 — 세션이 있으면 서버에 지금 권한을 다시 묻는다(정지·만료가 즉시 반영) */
  async function authBoot(){
    renderAcc();
    if(serverKey() || !serverSession() || !window.GisClient) return;
    try{
      const r = await window.GisClient.check(serverUrl(), serverSession());
      if(r && r.access){
        const v = accApply(r.access);
        if(v && v.dataScope !== 'all') accLockShow(v); else accLockHide();
        return;
      }
      if(r && (r.code === 'bad_signature' || r.code === 'bad_token' || r.code === 'expired' || r.code === 'not_registered')){
        sessionDrop(); accLockHide();
      }
    } catch(e){ /* 연결 실패 — 캐시 배지를 그대로 둔다 */ }
  }

  /* ── 🔑 비서 개별 열쇠 발급 (2026-12-03) ──
   *  관리자 키로 연결된 기기에서만 보인다. 열쇠는 입력칸에 한 번만 보여 주고 저장·기록하지 않는다(다시 열면 지워진다).
   *  같은 비서에게 다시 발급하면 새 열쇠가 앞에 서고 예전 것은 상한(서버 AGENT_KEY_MAX_PER_AGENT)을 넘으면 밀려난다. */
  function akeyReset(){
    const box = $('akey');
    if(!box) return;
    // 2026-12-03 — 숨기면 "어디 있냐"가 된다(레이 님). 늘 보이고, 관리자 키가 없으면 버튼만 잠그고 이유를 말한다.
    box.hidden = false;
    const has = !!serverKey();
    ['ak-mint', 'ak-pair'].forEach(id => { const b = $(id); if(b) b.disabled = !has; });
    const o = $('ak-out'); if(o) o.value = '';
    const c = $('ak-copy'); if(c) c.disabled = true;
    akeySay(has ? '그 비서 플랫폼의 비밀 설정에만 넣으세요. 대화창·회의실에 붙여 넣지 마세요.'
                : '발급은 관리자 키로만 돼요(구글 로그인으로는 안 됨) — 위 「관리자 키로 연결」에 64자 키를 넣고 저장하면 버튼이 켜져요.', !has);
  }
  function akeySay(t, bad){ const m = $('ak-msg'); if(m){ m.textContent = t; m.classList.toggle('bad', !!bad); } }
  async function akeyRun(action){
    const as = String(($('ak-as') && $('ak-as').value) || '');
    if(!as) return;
    akeySay(action === 'pair_code' ? '코드 만드는 중…' : '발급 중…');
    try{
      const d = await api(action, action === 'pair_code' ? {as: as} : {as: as, note: 'room-' + new Date().toISOString().slice(5, 10)});
      const v = d && d.ok ? String(action === 'pair_code' ? (d.code || '') : (d.token || '')) : '';
      if(!v){ akeySay('실패 — ' + String((d && d.error) || '서버 응답을 확인해 주세요'), true); return; }
      $('ak-out').value = v;
      $('ak-copy').disabled = false;
      akeySay(action === 'pair_code'
        ? as + ' 짝짓기 코드 — 10분 안에 /room/post.html#as=' + as + '&pair=<코드> 를 그 비서 브라우저에서 한 번 열면 끝.'
        : as + ' 열쇠 — 지금 한 번만 보여요. 그 비서 플랫폼의 비밀 설정에만 넣으세요.');
    } catch(e){ akeySay('실패 — ' + (e.message || '연결을 확인해 주세요'), true); }
  }
  async function akeyCopy(){
    const o = $('ak-out');
    if(!o || !o.value) return;
    try { await navigator.clipboard.writeText(o.value); akeySay('복사했어요 ✓ — 붙여 넣은 뒤 이 창을 닫으면 지워져요.'); }
    catch(e){ o.select(); akeySay('자동 복사가 막혔어요 — 선택된 글자를 직접 복사해 주세요.', true); }
  }

  /* ── 설정 시트 ── */
  function openSheet(){
    akeyReset();
    const u = $('s-url'), k = $('s-key');
    u.value = serverUrl();
    k.value = '';
    k.placeholder = serverKey() ? '(저장돼 있어요 — 바꿀 때만 입력)' : '포털 시크릿 키 (32자 이상)';
    $('s-msg').textContent = '';
    accSay('g-msg', '');
    const btn = $('gsi-btn'); if(btn) btn.textContent = '';
    $('sheet').classList.add('on');
    const kf = $('kfall'); if(kf && !serverUrl()) kf.open = true;   // 주소가 없으면 관리자 키 칸을 펼친다
    setTimeout(() => { try { (serverUrl() ? k : u).focus(); } catch(e) {} }, 60);
    if(serverUrl()) setTimeout(gateGis, 0);          // 주소가 있으면 구글 버튼을 바로 그린다
  }
  function closeSheet(){ $('sheet').classList.remove('on'); akeyReset(); }   // 열쇠가 화면에 남지 않게
  async function saveSheet(){
    const msg = $('s-msg');
    const url = $('s-url').value.trim();
    let key = $('s-key').value.trim();
    if(!key) key = serverKey();
    const say = (t, bad) => { msg.textContent = t; msg.style.color = bad ? 'var(--bad)' : 'var(--sub)'; };
    if(!/^https:\/\/script\.google\.com\/(?:a\/[^\/]+\/)?macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)){
      say('웹 앱 주소 형식이 아니에요 (https://script.google.com/macros/s/…/exec)', true); return;
    }
    if(key.length < 32){ say('비밀 키는 32자 이상이에요', true); return; }
    say('연결 테스트 중…');
    try{
      const r = await apiRaw(url, key, 'ping', {});
      if(!r || r.ok !== true) throw new Error((r && r.error) || '연결 실패');
      lsSet('portal_server_url', url);
      lsSet('portal_server_key', key);
      closeSheet();
      accLockHide(); renderAcc();
      S.err = '';
      hideStrip();
      toast('연결됐어요 ✓');
      S.painted = false;
      await load('full');
    } catch(e){
      say('연결 테스트 실패 — ' + (e.message || '주소·키를 확인해 주세요'), true);
    }
  }

  /* ── 🔔 승인 대기 배너 (2026-11-27) — 1분에 한 번만 읽는다. 예전 서버면 조용히 숨긴다 ── */
  async function loadApprovals(){
    const el = $('apprb');
    if(!el || S.apprBusy) return;
    if(S.apprAt && Date.now() - S.apprAt < 60000) return;
    S.apprBusy = true;
    try{
      const d = await api('approval_list', {});
      S.apprAt = Date.now();
      const html = (d && d.ok === true) ? roomApprovalBanner(d) : '';
      el.innerHTML = html;
      el.hidden = !html;
    } catch(e){ el.hidden = true; }
    finally { S.apprBusy = false; }
  }

  /* ── 불러오기 ── */
  async function load(kind){
    if(S.busy) return;
    if(!configured()){ S.err = ''; renderHead(); renderFeed(true); return; }
    if(!accessOk()){ S.err = ''; S.loaded = true; renderHead(); renderFeed(true); return; }   // 🔐 정지·만료·체험 계정은 데이터를 안 부른다
    S.busy = true;
    $('refresh').classList.add('spin');
    try{
      const d = await api('queue_list', {limit: 20});
      if(d && d.ok === true && Array.isArray(d.items)){
        S.items = d.items;
        S.at = d.at || '';
        S.sum = {
          pending: Number(d.pending) || 0, running: Number(d.running) || 0, waiting: Number(d.waiting) || 0,
          timeout: Number(d.timeout) || 0, done: Number(d.done) || 0, failed: Number(d.failed) || 0
        };
        S.chatOk = (typeof d.chat === 'boolean') ? d.chat : null;
        if(Array.isArray(d.workspaces) && d.workspaces.length) S.wss = d.workspaces.map(String).slice(0, 20);
        S.err = '';
        hideStrip();
        loadApprovals();
      } else {
        const code = d && d.code;
        S.err = code === 'unauthorized' ? '비밀 키 오류'
          : code === 'schema' ? '시트 형식 오류'
          : (d && /알 수 없는 요청/.test(String(d.error || ''))) ? '서버가 오더함을 모르는 배포예요'
          : '오더 목록을 못 읽었어요';
        showStrip(S.err + ' — 설정을 확인해 주세요', true);
      }
    } catch(e){
      S.err = (e && e.code === 'unauthorized') ? '비밀 키 오류'
        : (e && e.code === 'noconfig') ? '서버 설정 필요'
        : '연결 실패';
      if(S.err === '서버 설정 필요'){ renderFeed(true); renderHead(); return; }
      showStrip(S.err + ' — 잠시 뒤 ⟳ 로 다시 확인', true);
    } finally {
      S.busy = false;
      S.loaded = true;
      $('refresh').classList.remove('spin');
    }
    S.lastFetch = Date.now();
    renderHead();
    renderFeed();
    renderFilters();
    renderRooms();        // 🧭 방 칩의 진행 배지
    renderDmWork();       // 🧭 방의 '한 일' 판
    renderDrawer();
    if(kind === 'full'){ fetchUsage(); fetchStatus(); fetchSignals(); }
    else if(Date.now() - S.statusAt > STATUS_EVERY) fetchStatus();
  }
  async function fetchUsage(){
    if(!configured()) return;
    try{
      const d = await api('usage_get');
      if(d && d.ok === true && Array.isArray(d.items)){
        d.items.forEach(x => {
          if(!x || !x.id || roomNum(x.pct) === null) return;
          const at = String(x.at || '');
          const cur = S.usage[x.id];
          if(cur && Date.parse(cur.at || '') > (Date.parse(at) || 0)) return;
          S.usage[x.id] = {pct: Number(x.pct), at: at, note: String(x.note || '')};
        });
        S.usageAt = Date.now();
        lsSet('room_usage_cache', JSON.stringify({at: new Date().toISOString(), items: S.usage}));
        renderDrawer(); renderLive();
      }
    } catch(e){ /* 사용량은 없어도 대화는 돼요 */ }
  }
  async function fetchStatus(){
    if(!configured()) return;
    try{
      const d = await api('queue_status');
      if(d && d.ok){ S.hb = d; S.statusAt = Date.now(); renderHead(); renderDrawer(); }
    } catch(e){ /* 상태는 없어도 대화는 돼요 */ }
  }
  /* ── 가동 신호 — 숫자를 안 내는 계정도 '가동 중 · 잔여 비공개'로 정직하게 ── */
  const SIG_FILES = [
    {path: '../status/agent.json'},                        // 피원(pi1)
    {path: '../status/pi2.json', as: 'pi2'}                 // 피투(pi2) — 한 사람 모양
  ];
  function mergeSignals(out){
    let got = false;
    Object.keys(out || {}).forEach(id => {
      const sig = out[id];
      if(!sig || !sig.at) return;
      const cur = S.sigs[id];
      if(cur && (Date.parse(cur.at) || 0) >= (Date.parse(sig.at) || 0)) return;
      S.sigs[id] = sig; got = true;
    });
    return got;
  }
  async function fetchSignals(){
    let got = false;
    if(configured()){
      try{ const d = await api('agent_status'); if(d && d.ok) got = mergeSignals(roomSignalsFrom(d, 'server')) || got; }
      catch(e){ /* 신호는 없어도 사용량판은 그려요 */ }
    }
    if(typeof fetch === 'function'){
      for(const f of SIG_FILES){
        try{
          const r = await fetch(f.path + '?t=' + Math.floor(Date.now() / 600000), {cache: 'no-store'});
          if(r && r.ok) got = mergeSignals(roomSignalsFrom(await r.json(), f.as)) || got;
        } catch(e){ /* 파일이 아직 없을 수도 있어요 */ }
      }
    }
    if(got){
      S.sigAt = Date.now();
      lsSet('room_sig_cache', JSON.stringify({at: new Date().toISOString(), items: S.sigs}));
      renderDrawer(); renderLive();
    }
  }
  function loadLocalSignals(){
    try{
      const c = JSON.parse(lsGet('room_sig_cache') || '{}');
      mergeSignals(c && c.items);
    } catch(e) {}
  }
  function loadLocalUsage(){
    try{
      const o = JSON.parse(lsGet('portal_use_v1') || '{}');
      Object.keys(o || {}).forEach(id => {
        const x = o[id];
        if(x && roomNum(x.pct) !== null) S.usage[id] = {pct: Number(x.pct), at: String(x.at || ''), note: String(x.note || '')};
      });
    } catch(e) {}
    try{
      const c = JSON.parse(lsGet('room_usage_cache') || '{}');
      Object.keys((c && c.items) || {}).forEach(id => {
        const x = c.items[id];
        if(!x || roomNum(x.pct) === null) return;
        const cur = S.usage[id];
        if(cur && Date.parse(cur.at || '') >= (Date.parse(x.at || '') || 0)) return;
        S.usage[id] = {pct: Number(x.pct), at: String(x.at || ''), note: String(x.note || '')};
      });
    } catch(e) {}
  }

  /* ── 이벤트 ── */
  function bind(){
    $('refresh').onclick = () => load('full');
    // 🧭 방 전환 — 비서 칩을 누르면 그 비서와의 1:1 방
    const roomBox = $('rooms');
    if(roomBox && roomBox.addEventListener){
      roomBox.addEventListener('click', e => {
        const t = e && e.target;
        const b = (t && t.closest) ? t.closest('[data-dm]') : null;
        if(b) setDm(b.getAttribute('data-dm') || '');
      });
    }
    // 📋 '한 일' 판 — 펼치기 · 그 말로 이동 · 진행 상황 묻기
    const dwBox = $('dmwork');
    if(dwBox && dwBox.addEventListener){
      dwBox.addEventListener('click', e => {
        const t = e && e.target;
        const f = (t && t.closest) ? t.closest('[data-fill]') : null;
        if(f){ const i = $('inp'); if(i){ i.value = f.getAttribute('data-fill') || ''; i.focus(); onInput(); } return; }
        const h = (t && t.closest) ? t.closest('[data-dmw]') : null;
        if(h){ DMW = !DMW; lsSet('room_dmw', DMW ? '1' : '0'); renderDmWork(); return; }
        const g = (t && t.closest) ? t.closest('[data-go]') : null;
        if(g) jumpToMsg(g.getAttribute('data-go'));
      });
    }
    if($('fold')) $('fold').onclick = () => applyFold(!FOLD, true);
    $('ppl').onclick = drawerOpen;
    $('drawer-x').onclick = drawerClose;
    $('scrim').onclick = drawerClose;
    $('d-refresh').onclick = () => { load('full'); toast('새로고침 중…'); };
    $('d-settings').onclick = () => { drawerClose(); openSheet(); };
    if($('dlist')) $('dlist').addEventListener('click', e => {
      const row = e && e.target && e.target.closest ? e.target.closest('[data-dm-go]') : null;
      if(!row) return;
      const id = row.getAttribute('data-dm-go');
      if(id){ drawerClose(); setDm(id); }
    });
    if($('hd-set')) $('hd-set').onclick = () => { drawerClose(); openSheet(); };
    $('strip-b').onclick = () => { if(!configured()) openSheet(); else load('full'); };
    $('send').onclick = send;
    const liveBox = $('live');
    if(liveBox && liveBox.addEventListener){
      liveBox.addEventListener('click', e => {
        const t = e && e.target;
        const b = (t && t.closest) ? t.closest('[data-go]') : null;
        if(b) jumpToMsg(b.getAttribute('data-go'));
      });
    }
    const atBox = $('attn');
    if(atBox && atBox.addEventListener){
      atBox.addEventListener('click', e => {
        const t = e && e.target;
        const b = (t && t.closest) ? t.closest('[data-af]') : null;
        if(!b) return;
        const k = b.getAttribute('data-af');
        setFilter('st', F.st === k ? 'all' : k);      // 같은 칩을 다시 누르면 풀린다
      });
    }
    // 🙋 내 것 / 비서끼리 탭 (2026-12-13 A-1)
    const tabs = $('mytabs');
    if(tabs && tabs.addEventListener){
      tabs.addEventListener('click', e => {
        const t = e && e.target;
        const b = (t && t.closest) ? t.closest('[data-tab]') : null;
        if(b) setTab(b.getAttribute('data-tab'));
      });
    }
    $('inp').addEventListener('input', onInput);
    $('inp').addEventListener('keydown', e => {
      if(e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      send();
    });
    $('feed').addEventListener('click', e => {
      const t = e && e.target;
      const mb = (t && t.closest) ? t.closest('[data-more]') : null;       // 더 보기 · 접기 — 다시 그리지 않고 그 자리에서
      if(mb){
        const mid = mb.getAttribute('data-more');
        EXP[mid] = !EXP[mid];
        const tx = $('t-' + mid);
        if(tx) tx.classList.toggle('clamp', !EXP[mid]);
        mb.setAttribute('aria-expanded', EXP[mid] ? 'true' : 'false');
        mb.textContent = EXP[mid] ? '접기 ▴' : '더 보기 ▾';
        return;
      }
      const b = (t && t.closest) ? t.closest('[data-det],[data-rep],[data-th],[data-go],[data-file],[data-retry]') : null;
      if(!b) return;
      const id = b.getAttribute('data-det') || b.getAttribute('data-rep') || b.getAttribute('data-th') || b.getAttribute('data-go') || b.getAttribute('data-retry');
      if(b.hasAttribute('data-file')) fileOpen(b.getAttribute('data-file'), b.getAttribute('data-fname'));
      else if(b.hasAttribute('data-det')) openDetail(id);
      else if(b.hasAttribute('data-retry')) resend(b.getAttribute('data-retry'));
      else if(b.hasAttribute('data-rep')) setReply(id);
      else if(b.hasAttribute('data-th')) openThread(id);
      else jumpToMsg(id);
    });
    // 📎 사진·파일 — 버튼 · 붙여넣기 · 끼어다 놓기 (2026-11-27)
    if($('fbtn')) $('fbtn').onclick = filePick;
    if($('finp')) $('finp').onchange = e => { const el = e && e.target; const f = el && el.files; if(el) el.value = ''; fileAdd(f); };
    const rfBox = $('rfiles');
    if(rfBox && rfBox.addEventListener){
      rfBox.addEventListener('click', e => {
        const t = e && e.target;
        const b = (t && t.closest) ? t.closest('[data-fr]') : null;
        if(b) fileRemove(b.getAttribute('data-fr'));
      });
    }
    if($('inp')) $('inp').addEventListener('paste', onPaste);
    const cmp = $('cmp');
    if(cmp && cmp.addEventListener){
      cmp.addEventListener('dragover', e => { if(e && e.preventDefault) e.preventDefault(); });
      cmp.addEventListener('drop', onDrop);
    }
    const fb = $('fchips');
    if(fb && fb.addEventListener){
      fb.addEventListener('click', e => {
        const t = e && e.target;
        const b = (t && t.closest) ? t.closest('[data-fk]') : null;
        if(b) setFilter(b.getAttribute('data-fk'), b.getAttribute('data-fv'));
      });
    }
    if($('srch')) $('srch').addEventListener('input', onSearch);
    // ⚙️ 입력바 옵션 토글 (2026-12-14 UX 슬림화)
    if($('cmp-opt-btn')) $('cmp-opt-btn').onclick = () => { CMP_OPTS = !CMP_OPTS; roomOptSync(); };
    // 🎭 보낸이 셀렉트 (2026-12-14 B-1)
    if($('room-who')) $('room-who').addEventListener('change', roomWhoSave);
    // 🎭 모드 버튼 (2026-12-14 B-1)
    if($('room-mode') && $('room-mode').querySelectorAll){
      $('room-mode').querySelectorAll('button').forEach(b => {
        b.addEventListener('click', () => { if(b.dataset && b.dataset.m) roomModeSet(b.dataset.m); });
      });
    }
    if($('rep-x')) $('rep-x').onclick = clearReply;
    if($('rep-go')) $('rep-go').onclick = () => { if(REPLY && REPLY.id) jumpToMsg(REPLY.id); };   // ↩ 원문으로
    if($('thb')) $('thb').onclick = openThreads;                                               // 🧵 모아보기
    if($('rptb')) $('rptb').onclick = openReports;                                              // 📁 보고자료함(2026-12-07)
    if($('rpt-bg')) $('rpt-bg').onclick = closeReports;
    if($('rpt-x')) $('rpt-x').onclick = closeReports;
    if($('thlist-bg')) $('thlist-bg').onclick = closeThreads;
    if($('thlist-x')) $('thlist-x').onclick = closeThreads;
    const tll = $('thlist-list');
    if(tll && tll.addEventListener){
      tll.addEventListener('click', e => {
        const t = e && e.target;
        const b = (t && t.closest) ? t.closest('[data-th]') : null;
        if(!b) return;
        closeThreads(); openThread(b.getAttribute('data-th'));
      });
    }
    if($('thread-bg')) $('thread-bg').onclick = closeThread;
    if($('thread-x')) $('thread-x').onclick = closeThread;
    // 📊 KPI 바 · 🚨 우선 카드 · 📄 상세 드로어 바인딩 (2026-12-16)
    const kpiBox = $('kpi-bar');
    if(kpiBox && kpiBox.addEventListener){
      kpiBox.addEventListener('click', e => {
        const b = e && e.target && e.target.closest ? e.target.closest('[data-kpi]') : null;
        if(!b) return;
        const k = b.getAttribute('data-kpi');
        if(k === 'agents') drawerOpen();
        else if(k === 'running' || k === 'pending'){ if(!DM) setTab('board'); else setFilter('st', 'live'); }
        else if(k === 'approval'){
          const prio = roomPriorityItems(S.items, Date.now());
          if(prio.length) openDetail(prio[0].it.id);
          else if(!DM) setTab('board');
        }
      });
    }
    const prioBox = $('prio-strip');
    if(prioBox && prioBox.addEventListener){
      prioBox.addEventListener('click', e => {
        const b = e && e.target && e.target.closest ? e.target.closest('[data-det]') : null;
        if(b) openDetail(b.getAttribute('data-det'));
      });
    }
    if($('detail-bg')) $('detail-bg').onclick = closeDetail;
    if($('detail-x')) $('detail-x').onclick = closeDetail;
    const detActs = $('detail-acts');
    if(detActs && detActs.addEventListener){
      detActs.addEventListener('click', e => {
        const b = e && e.target && e.target.closest ? e.target.closest('[data-det-act]') : null;
        if(!b) return;
        const act = b.getAttribute('data-det-act'), id = b.getAttribute('data-id') || DETAIL_ID;
        if(act === 'reply'){ closeDetail(); setReply(id); }
        else if(act === 'thread'){ closeDetail(); openThread(id); }
        else if(act === 'jump'){
          closeDetail();
          if(TAB === 'board'){ TAB = 'team'; lsSet('room_tab', TAB); S.sig = ''; renderTabs(); renderFeed(true); }
          jumpToMsg(id);
        } else if(act === 'copy'){
          const it = OPT.concat(S.items).filter(x => x && String(x.id || '') === String(id))[0];
          const txt = it ? (roomMsgText(it) + (it.result ? '\n\n' + it.result : '')) : id;
          try { navigator.clipboard.writeText(txt); toast('원문을 복사했어요'); } catch(_) { toast('ID: ' + id); }
        }
      });
    }
    if($('rpt-refresh')) $('rpt-refresh').onclick = () => renderReports(true);
    const tl = $('thread-list');
    if(tl && tl.addEventListener){
      tl.addEventListener('click', e => {
        const t = e && e.target;
        const b = (t && t.closest) ? t.closest('[data-rep],[data-go]') : null;
        if(!b) return;
        const id = b.getAttribute('data-rep') || b.getAttribute('data-go');
        if(b.hasAttribute('data-rep')){ closeThread(); setReply(id); }
        else { closeThread(); jumpToMsg(id); }
      });
    }
    $('feed').addEventListener('scroll', () => {
      pinned = nearBottom();
      if(pinned) jumpOff();
    });
    $('jump').onclick = () => { pinned = true; const b = $('feed'); b.scrollTop = b.scrollHeight; jumpOff(); };
    $('sheet-bg').onclick = closeSheet;
    $('s-cancel').onclick = closeSheet;
    $('s-save').onclick = saveSheet;
    if($('ak-mint')) $('ak-mint').onclick = () => akeyRun('agent_key_mint');
    if($('ak-pair')) $('ak-pair').onclick = () => akeyRun('pair_code');
    if($('ak-copy')) $('ak-copy').onclick = akeyCopy;
    // 🔐 권한 화면 — 다시 확인 · 관리자 키 · 로그아웃
    if($('lock-recheck')) $('lock-recheck').onclick = () => { accLockHide(); authBoot().then(() => { if(accessOk()) load('full'); }); };
    if($('lock-key')) $('lock-key').onclick = () => { accLockHide(); openSheet(); };
    if($('lock-out')) $('lock-out').onclick = roomLogout;
    if($('d-logout')) $('d-logout').onclick = roomLogout;
    $('s-key').addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); saveSheet(); } });
    document.addEventListener('keydown', e => {
      if(e.key !== 'Escape') return;
      if($('detail') && $('detail').classList.contains('on')) closeDetail();
      else if($('sheet').classList.contains('on')) closeSheet();
      else if($('thlist').classList.contains('on')) closeThreads();
      else if($('rpt') && $('rpt').classList.contains('on')) closeReports();
      else if($('thread').classList.contains('on')) closeThread();
      else if($('drawer').classList.contains('on')) drawerClose();
      else if(FOLD) applyFold(false, true);
    });
    document.addEventListener('visibilitychange', () => {
      if(document.hidden) return;
      if(Date.now() - S.lastFetch > 8000) load('quiet');
    });
    window.addEventListener('focus', () => { if(Date.now() - S.lastFetch > 8000) load('quiet'); });
    window.addEventListener('online', () => { if(Date.now() - S.lastFetch > 3000) load('quiet'); });
    setInterval(() => { if(document.hidden) return; if(Date.now() - S.lastFetch < 12000) return; load('quiet'); }, POLL_MS);
    setInterval(() => { if(document.hidden) return; tickLive(); }, 1000);   // 경과 글자만 1초마다
  }

  function init(){
    applyFold(FOLD, false);          // 현황·필터 판은 기본 접힘 — 채팅이 화면을 다 쓴다(2026-11-28)
    renderChips();
    bind();
    onInput();
    loadLocalUsage();
    loadLocalSignals();
    roomWhoLoad();                   // 🎭 보낸이 복원 (2026-12-14 B-1)
    roomModeLoad();                  // 🎭 모드 복원 (2026-12-14 B-1)
    roomWhoRender();                 // 🎭 보낸이 렌더링 (2026-12-14 B-1)
    roomOptSync();                   // ⚙️ 입력바 옵션 버튼 동기화 (2026-12-14 UX 슬림화)
    renderHead();
    renderFilters();
    renderRooms();                   // 🧭 전체 회의실 + 비서 전원 방 칩
    renderDmWork();                  // 🧭 이 기기에 남은 1:1 방이 있으면 그 비서의 일 판
    renderFeed(true);
    renderDrawer();
    fetchSignals();          // 신호는 서버 없이도 저장소 파일에서 읽어요
    if(!configured()){
      showStrip('서버를 한 번만 연결하면 대화가 열려요', false);
      setTimeout(openSheet, 450);
      return;
    }
    authBoot().then(() => { if(accessOk()) load('full'); });   // 🔐 세션 판정 뒤에 읽는다(정지·만료는 잠금 화면)
  }

  /* Service Worker — 홈 화면 앱 설치용. 네트워크 우선이라 예전 화면이 남지 않아요. */
  if('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')){
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', {scope: './'}).catch(() => {});
    });
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
