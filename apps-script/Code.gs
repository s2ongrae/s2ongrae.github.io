// ═══════════════════════════════════════════════════════════════
// 김성래 포털 — Google Apps Script 서버 (보안 강화판)
//
//  · 모든 요청은 비밀 키(SECRET_KEY)가 있어야 함 (POST 본문. 비서 개별 열쇠만 주소 ?key= 도 됨 — 2026-12-16)
//    예외 — ⑴ 짝짓기 코드 교환(pair_redeem), ⑵ 구글 원클릭 로그인(auth_config·gis_login·gis_session),
//    ⑶ 구글 로그인 세션(session)으로 여는 액션 — 표(SESSION_SCOPE)에 있는 것만(2026-12-01 GIS UI)
//    설계는 docs/GOOGLE_GIS_AUTH_SPEC.md
//  · doGet 은 데이터를 주지 않음 (안내 문구만)
//  · 캘린더·Tasks·메모 모두 키 없이는 읽기/쓰기/삭제 불가
//  · 메모 저장은 개정번호(rev) 확인 + 잠금 + 줄어듦 방지 + 하루 1회 자동 백업
//
//  처음 설정:  createSecretKey() 를 한 번 실행 → 실행 로그의 키를 복사
//  키가 새면:  rotateSecretKey() 로 교체 (모든 기기에서 새 키 재입력)
//
//  2026-11-29 — 🔑 비서 발신 키(agent_key): 브라우저만 있는 비서(키링)는 지시문에 64자 시크릿 키를
//   넣을 수 없다(플랫폼 보안 필터가 '시크릿 유출'로 원천 차단). 그래서 비서마다 **오더 접수·내 확인만**
//   되는 열쇠를 따로 발급한다. 발급·폐기는 포털(사람)만 하고, 브라우저에는 짝짓기 코드(6자리)로 심는다.
//  ※ 서비스(+) 에서 Tasks API 가 추가돼 있어야 해요 (식별자: Tasks)
// ═══════════════════════════════════════════════════════════════

const PORTAL_FOLDER = '김성래포털';
const MEMO_FILE     = '포털_메모.json';
const BACKUP_SUB    = '백업';
const KEEP_DAYS     = 14;                    // 백업 보관 일수
const MAX_JSON_LEN  = 5 * 1024 * 1024;
const MAX_MEMOS     = 2000;
const MAX_TOMBS     = 5000;
const TZ            = 'Asia/Seoul';
const MEMO_COLORS   = ['mc-yellow', 'mc-blue', 'mc-green', 'mc-pink', 'mc-purple', 'mc-white'];

// ── 진입점 ─────────────────────────────────────────
//  · POST: 모든 액션(쓰기 포함). 본문에 key(2026-12-16 부터 비서 개별 열쇠 kr- 만 주소의 ?key= 도 된다).  ← **이쪽이 정문**이다.
//  · GET : **읽기 전용 몇 개만**(2026-11-25 v27 — 큐·키링처럼 가볍게 훑는 비서용).
//          `?action=queue_list&target=keyring&limit=5&key=…` 처럼 쓴다.
//          쓰기 액션은 GET 으로 절대 받지 않는다(링크 미리보기·로그에 키가 남는 위험을 줄이기 위해
//          읽기만 열고, 키는 여전히 64자 전체 비교다).
//          `?action=queue_head` 는 **최신 1건의 id·시각·대상만** 돌려주는 초경량 확인용이다.
//          예외는 **비서 발신 키(kr-) 하나**뿐이다(2026-12-01) — 아래 GET_WRITE_ACTIONS 4종.
//          64자 마스터 키(사람)는 예전 그대로 GET 쓰기 0건이다.
//          2026-12-01 — 키링처럼 브라우저·플랫폼만 있는 비서는 `POST` 가 발신 전 자동 확인에
//          막혀(11/29·12/1 실측) 회의실에 말을 못 걸고 사람이 복붙해야 했다. 그래서 **비서 열쇠에 한해**
//          오더 접수·반응·완료 3종을 GET 폴백으로도 연다. 판정·발신자 고정은 POST 와 **같은 함수**를 탄다.
//          2026-12-16 — 뮤투(muse2) 합류: 그 앱의 보안 연결이 POST 본문에 열쇠를 못 넣고, GET 폴백까지 막히면
//          접수·보고·종결이 통째로 막힌다. 그래서 `queue_claim`(오더 집기)을 GET 쓰기에 더하고 muse2 를 허용 명단에 넣는다.
const GET_ACTIONS = ['ping', 'queue_status', 'queue_list', 'queue_head', 'queue_brief', 'queue_inbox', 'approval_list', 'usage_get', 'agents_get', 'webhook_last', 'auth_link', 'reward_summary', 'report_list'];
// GET 으로도 열리는 쓰기 — 비서 발신 키(scope:'agent')만. 마스터 키는 여기 있어도 거절된다(read_only).
//  2026-12-16 — queue_claim 을 더했다(집기 → 끝내기가 GET 만 되는 플랫폼에서도 한 주기를 닫게).
const GET_WRITE_ACTIONS = ['queue_enqueue', 'queue_react', 'queue_done', 'queue_claim'];
// 2026-12-14 (총책 Claude 권한 정리) — GET 쓰기 폴백은 POST 가 막히는 플랫폼의 비서만 쓴다.
//  실제로 GET 폴백을 쓰는 곳은 키링(post.html 도 POST 다). 다른 비서 열쇠가 새도 주소창 한 줄로 글을 못 쓰게 좁힌다.
//  새 비서가 꼭 필요하면 이 목록에 id 를 더한다(PR 로).
//  2026-12-16 — muse2(뮤투) 추가: 그 앱 연결이 본문 열쇠를 못 넣어 POST 쓰기가 막혔다(레이 님 승인 #83021 교차검토).
//  2026-12-17 — keyring2(키투) 제거: 레이 님 결정으로 포털 명단에서 빠졌다(그 몫은 키링·제미니·버드·부이로).
const GET_WRITE_AGENTS = ['keyring', 'muse2'];
// 2026-11-26 — 지금 깔린 배포가 어느 코드인지 화면·비서가 알 수 있게. 배포할 때마다 올린다(날짜-순번).
//  "재배포가 필요해요"가 많은데 배포 여부를 확인할 길이 없었다 — ping 이 이 값을 돌려준다.
// 2026-12-14 — 총책 Claude(#39) · 클로드 듀엣(#38) · 관리자 외 체험 폐지(auth-notrial) · 제미니(Antigravity, gemini_agent) 합류(→ 2026-12-16 표시명 안티).
// 2026-12-14 — 클로드 듀엣을 열쇠 없이(시트 읽기 + 보낼 함) 쓰도록 보낼 함을 고쳤다(-duet-sheet).
// 2026-12-14 — agents.json 단일 정본 자동 동기화 + 비서 공용 열쇠 1개(ag-, as로 id 지정) 추가.
// 2026-12-14 지휘 구조 확정(레이 님 19:10) — 역할 칩(@총괄보조·@조사·@비교문서·@생활·@홍보) + 자동 배정,
//              하루 두 번 한 장 보고(dailyBrief, 08:00·22:00 — 트리거는 레이 님이 편집기에서 켠다),
//              듀엣은 레이 님이 부르기 전엔 일을 안 받는다(duet_gate).
// 2026-12-15 대표 확인(21:12) — 회의실 표시 이름 고침: 클로드 → 듀엣(@클로드 별칭 제거, @듀엣·@클로드듀엣만 claude_duet).
// 2026-12-16 — 허브 렌더 옵션 통과(자막 크기·연출·올릴 곳·QR·순서·사진) · 현황판(board·projects·users) · doPost 주소 키를 한 판에 합쳤다.
// 2026-12-16 — 🔑 doPost 가 주소(쿼리)로 온 열쇠도 받는다(뮤투 보고: 본문에 열쇠를 못 넣는 플랫폼). 판정은 authOfKey_ 그대로.
//              GET 쓰기 폴백에 queue_claim 을 더하고 muse2 를 허용 명단에 넣었다(같은 보고의 교차검토).
// 2026-12-16 — 🔑 주소 열쇠를 좁혔다: 비서 개별 열쇠(kr-)로 큐 쓰기 4종 + 읽기만. 마스터·공용·세션은 본문으로만.
// 2026-12-16 — 🚧 쓰기 거부 기록(write_block) + 12시간 미확인 요약을 총괄 1인에게.
// 2026-12-16 — ✨ 편대 이름 정리: 기존 Antigravity 의 표시명을 제미니 → **안티**(id gemini_agent 그대로)로 바꾸고,
//              새 제미니 `gemini2`(표시명 제미니 · 리서치·문서 교차검증·구글 워크스페이스 · 주기 확인(poll))를 편대에 더했다.
//              @제미니 는 이제 gemini2, @안티·@안티그래비티 는 gemini_agent 로 간다(엔진 @제미나이는 그대로 노트북).
// 2026-12-16 — ✨ 제미니(gemini2) 주기를 10분 폴링으로 당기고 역할을 구글 워크스페이스·심층 리서치·교차검증·보고서/차트/이미지로 정리,
//              총괄 경유 규칙(@전체 공지 금지 · 승인·결정 요청은 피원 경유 또는 승인함)을 지시문에 넣었다.
// 2026-12-16 — 🐦 버드(bird) 합류: 네이버 생태계(쇼핑·스마트스토어·플레이스·예약·지도·네이버페이) 전담.
//              포털 HTTP API(queue_inbox) 없이 Google Drive 「AI비서실_보고자료」 15분 폴링 브리지로 소통한다(열쇠 없음 · relay 제외 · wake:'drive').
//              @버드 가 호출되면 브리지 비서(gemini2 또는 notebook)가 [버드 요청]/버드_ 문서를 만들어 전달한다.
// 2026-12-17 — 🌉 버드 브리지를 서버에 실제로 놓았다: @버드 말이 제미니(gemini2) 받은편지함에 items[].bridge 로 뜨고(bridge_rule 동봉),
//              제미니의 ✓·👀·🔧 를 버드의 전달·접수로 세며(2시간 멈춤 재배분 방지), [버드 요청] 문서는 뿌리 폴더에 둔다.
// 2026-12-17 — 🗑️ 키투(keyring2) 제거: 레이 님 결정(12/17 12:12)으로 포털 명단에서 뺐다. 담당은 키링·제미니·버드·부이로,
//              GET 쓰기 폴백은 키링·뮤투만, 역할 칩 @생활 은 키링 혼자, 한도 인계·브리핑·멈춤 쌍둥이에서도 빠졌다.
//              옛 말(source/target=keyring2)은 화면에서 키투로 남아 레이 님 말로 뒤바뀌지 않는다(클라이언트 RETIRED_AGENTS).
// 2026-12-17 — 🗑️ 키투 제거 뒤처리(2판): 옛 기록이 시트에 3,000줄 있어 브리핑·팀 현황·자동 합류(sources_seen)에
//              다시 살아나던 것을 AG_RETIRED 로 막았다(화면은 RETIRED_AGENTS·AGENT_RETIRED 로 옛 말만 표시).
// 2026-12-23 — 🌉 버드 브리지 뒷마무리 + 듀엣은 총괄도 안 맡는다: ① 버드 말 하나가 2시간 밀리면 제미니가 이미 🔧 로 진행 중인 버드 일까지
//              통째로 다른 비서에게 넘어가던 것(브리지 반응을 접수로 안 셈) ② 버드 앞 [자동 경고]가 버드에게 가서 브리지 일감으로 되돌아오던 것
//              → 경고는 제미니에게 ③ 버드 대신할 비서로 제미니가 뽑혀 브리지 표시가 사라지던 것 ④ 앞 비서가 모두 막히면
//              열쇠도 도구도 없는 듀엣이 '지금 총괄'이 되던 것(agents.json relay:false) — 다음은 안티다.
// 2026-12-29 — ↩ 넘긴 일이 보낸 비서에게 되돌아가지 않는다: 큐가 큐투에게 부탁한 일을 큐투가 멈추거나 한도가 끝나면 큐에게 넘겼는데, 받은편지함은
//              내가 보낸 말을 숨기고 자동 재배분은 한 번뿐이라 그 일이 아무에게도 안 보였다. 이제 보낸 비서를 건너뛰고, 손으로 넘길 때는 거절한다(code sender).
//              버드 한도가 끝났을 때도 제미니가 🔧 로 진행 중인 버드 일은 넘기지 않는다.
const SERVER_VERSION = '2026-12-29.no-return';
function doGet(e) {
  const p = (e && e.parameter) || {};
  const action = String(p.action || '').trim();
  if (!action) return out({ ok: false, error: 'POST로만 사용할 수 있어요.' });
  // 2026-12-01 — 쓰기 3종은 **비서 발신 키만** 통과시킨다(아래에서 scope 를 보고 다시 가린다).
  const getWrite = GET_WRITE_ACTIONS.indexOf(action) >= 0;
  if (!getWrite && GET_ACTIONS.indexOf(action) < 0) {
    return out({ ok: false, code: 'read_only', error: 'GET 으로는 읽기만 할 수 있어요: ' + GET_ACTIONS.join(' · ') });
  }
  // 2026-11-29 — 비서 발신 키도 받는다(오더 접수·내 확인만). 판정은 authOfKey_ 한 곳.
  const auth = authOfKey_(p.key);
  // 2026-12-16 — 쓰기를 거절할 때 흔적을 남긴다(qqWriteRefuse_). 읽기 거절은 기록하지 않는다.
  const refuse = function (res, who) {
    return out(qqWriteRefuse_(res, { who: who, claim: p.as || p.source, action: action, id: p.id, via: 'get', key_in: p.key ? 'query' : 'none' }));
  };
  if (!auth) {
    Utilities.sleep(300);
    // 2026-12-03 — 거절에도 code 를 붙인다(예전엔 GET 만 code 가 없어 비서 클라이언트가 '무엇이 잘못됐나'를 몰랐다).
    return refuse({ ok: false, code: 'unauthorized', error: 'unauthorized' }, '');
  }
  if (auth.scope === 'agent') {
    if (!AGENT_ALLOWED[action]) {
      return refuse({ ok: false, code: 'scope', error: '이 키로는 할 수 없어요 — 비서 발신 키는 오더 접수·내 확인만 됩니다.' }, auth.id);
    }
    if (getWrite && GET_WRITE_AGENTS.indexOf(String(auth.id || '').toLowerCase()) < 0) {
      return refuse({ ok: false, code: 'read_only',
        error: 'GET 으로 쓰기는 POST 가 막히는 비서만 돼요 — post.html 이나 POST 로 보내주세요.' }, auth.id);
    }
    if (action === 'queue_list' || action === 'queue_head') p.target = auth.id;
    if (action === 'queue_inbox') p.as = auth.id;
  } else if (auth.scope === 'agent_shared') {
    if (getWrite) {
      return refuse({ ok: false, code: 'read_only', error: '공용 비서 열쇠는 POST 로만 쓸 수 있어요.' }, agentSharedResolve_(p.as || p.source));
    }
    if (!AGENT_ALLOWED[action]) {
      return out({ ok: false, code: 'scope', error: '이 키로는 할 수 없어요 — 공용 비서 열쇠는 오더 접수·내 확인만 됩니다.' });
    }
    if (action !== 'ping') {
      const cid = agentSharedResolve_(p.as || p.target);
      if (!cid) return out({ ok: false, code: 'bad_request', error: '공용 비서 열쇠(ag-)는 as 에 비서 id(예: gemini_agent)를 함께 보내야 해요.' });
      if (action === 'queue_list' || action === 'queue_head') p.target = cid;
      if (action === 'queue_inbox') p.as = cid;
    }
  } else if (getWrite) {
    // 64자 마스터 키(사람)는 GET 쓰기를 계속 금지한다 — 링크 미리보기·방문 기록에 키가 남는 위험은 그대로다.
    return out({ ok: false, code: 'read_only',
      error: 'GET 으로 쓰기는 안 돼요 — 쓰기는 POST 로 보내주세요(비서 발신 키만 GET 폴백을 씁니다).' });
  }
  try {
    if (getWrite) {
      // 비서 열쇠의 GET 폴백 — POST 와 **같은 함수**로 넘긴다(판정·발신자 고정도 같은 곳에서).
      //  GET 은 URL 길이 제한이 있어 긴 글은 잘리므로, 정문은 여전히 POST 다.
      const ab = agentGetBody_(action, p);
      if (action === 'queue_enqueue') {
        const bad = agentEnqueueGuard_(ab, auth.id);
        if (bad) return refuse(bad, auth.id);
      }
      const body = agentPin_(ab, auth.id);
      if (action === 'queue_enqueue') return out(queueEnqueue(body));
      if (action === 'queue_react')   return out(qqReactGuarded_(function () { return queueReact(body); }, auth.id, body && body.id));
      // 2026-12-16 — 오더 집기도 GET 폴백에 들어왔다(허용 비서만). 발신자·as 는 agentPin_ 이 키로 못박는다.
      if (action === 'queue_claim')   return out(queueClaim(body));
      return out(queueDone(body));
    }
    switch (action) {
      case 'ping':         return out({ ok: true, at: new Date().toISOString(), version: SERVER_VERSION });
      case 'queue_status': return out(queueStatus());
      case 'queue_list':   return out(queueList({ target: p.target, limit: p.limit }));
      case 'queue_head':   return out(queueHead({ target: p.target }));
      case 'queue_brief':  return out(queueBrief({}));
      case 'approval_list': return out(approvalList({}));
      case 'queue_inbox':  return out(queueInbox({ as: p.as || p.target, since: p.since }));
      case 'usage_get':    return out(usageGet());
      case 'agents_get':   return out(agentListGet());
      case 'webhook_last': return out(queueWebhookLast());
      case 'auth_link':    return out(queueAuthLink());
      case 'reward_summary': return out(rewardSummary({}));
      case 'report_list':  return out(reportList_({ limit: p.limit, q: p.q }));   // 📁 보고자료 목록(읽기 전용 — 2026-12-07)
      default:             return out({ ok: false, error: '알 수 없는 요청이에요.' });
    }
  } catch (err) {
    const res = { ok: false, error: String((err && err.message) || err) };
    if (err && err.code) res.code = String(err.code);
    return out(res);
  }
}

// 2026-12-16 — POST 본문이 JSON 이 아닐 때(폼 인코딩·빈 본문) 주소 파라미터로 만드는 요청.
//  주소 값은 모두 글자라, 참·거짓으로만 쓰이는 이름만 true/false 로 되돌린다(action 이 없으면 null).
const POST_PARAM_BOOLS = ['notice', 'done', 'final', 'progress', 'allDay', 'allowDuplicate', 'force', 'dryRun'];
function qqPostParamsBody_(params) {
  const p = isObj(params) ? params : {};
  if (typeof p.action !== 'string' || !p.action) return null;
  const o = {};
  Object.keys(p).forEach(function (k) {
    const v = p[k];
    o[k] = (POST_PARAM_BOOLS.indexOf(k) >= 0 && (v === 'true' || v === 'false')) ? (v === 'true') : v;
  });
  return o;
}

// 2026-12-16 — 주소(?key=)로 온 열쇠로 할 수 있는 일. GET 에서 이미 열려 있는 것과 같다(읽기 + 큐 쓰기 4종).
//  주소는 방문 기록·로그·리퍼러에 남으므로, 새어도 피해가 작은 비서 개별 열쇠(kr-)만 여기로 받는다.
const QUERY_KEY_ACTIONS = GET_ACTIONS.concat(GET_WRITE_ACTIONS);
/** 주소로 온 열쇠 — 비서 개별 열쇠만 인정한다. 마스터(64자)·공용(ag-)은 맞는 값이어도 null(= unauthorized). */
function authOfQueryKey_(k) {
  const s = String(k == null ? '' : k);
  return s.indexOf(AGENT_KEY_PREFIX) === 0 ? authOfKey_(s) : null;
}

function doPost(e) {
  const params = (e && e.parameter) || {};
  let body = null;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || ''); }
  catch (_) { body = null; }
  // 2026-12-16 — 🔑 본문에 열쇠를 넣어 줄 수 없는 비서 플랫폼(뮤투 보고)이 있다.
  //  · 본문이 JSON 이 아니면 주소 파라미터(action·key·…)를 본문으로 읽는다.
  //  · 본문에 key 가 없거나 틀리면(플랫폼이 자리표시자를 실제 값으로 못 바꾼 경우) 주소의 ?key= 를 한 번 더 본다.
  //  · 주소 열쇠는 authOfQueryKey_ 가 **비서 개별 열쇠만** 인정하고, QUERY_KEY_ACTIONS 만 된다.
  //  · 짝짓기·구글 로그인·세션은 예전처럼 JSON 본문으로만 열린다(주소로 세션을 받지 않는다).
  const fromJson = isObj(body);
  if (!fromJson) body = qqPostParamsBody_(params);
  if (isObj(body) && typeof body.action !== 'string' && typeof params.action === 'string') body.action = params.action;
  if (!isObj(body) || typeof body.action !== 'string') {
    return out({ ok: false, error: '잘못된 요청이에요.' });
  }
  if (!fromJson) { delete body.key; delete body.session; delete body.session_token; }
  // 2026-11-29 — 짝짓기 코드 교환은 열쇠가 없다. 코드(6자리·10분·1회용)가 곧 증표다.
  //  이 문은 **비서 발신 키를 만드는 일만** 한다 — 오더·메모·일정·승인과 무관하다.
  if (fromJson && body.action === 'pair_redeem') {
    try { return out(pairRedeem_(body)); }
    catch (err) {
      const res = { ok: false, error: String((err && err.message) || err) };
      if (err && err.code) res.code = String(err.code);
      return out(res);
    }
  }
  // 2026-12-01 — 🔐 구글 원클릭 로그인(GIS)은 열쇠가 없다. 구글이 서명한 ID 토큰이 곧 증표다(검증은 서버에서).
  //  · auth_config : 로그인 화면이 클라이언트 ID·체험 일수를 먼저 읽는다(공개 값)
  //  · gis_login   : ID 토큰 검증 → 첫 로그인이면 3일 체험 → 서명 세션
  //  · gis_session : 세션 토큰 확인(형식·서명·만료)
  //  이 세 문은 **신원**까지다. 데이터는 아래 `🔐 세션으로 여는 문`(SESSION_SCOPE)에서 액션별로 연다.
  if (fromJson && (body.action === 'auth_config' || body.action === 'gis_login' || body.action === 'gis_session')) {
    try {
      if (body.action === 'auth_config') return out(gisAuthConfig_());
      if (body.action === 'gis_session') return out(gisSession_(body));
      return out(gisLogin_(body));
    } catch (err) {
      const res = { ok: false, error: String((err && err.message) || err) };
      if (err && err.code) res.code = String(err.code);
      return out(res);
    }
  }
  // 2026-12-01 — 🔐 구글 로그인 세션으로 여는 문. **키가 없고 세션만 있을 때**만 탄다(키가 오면 예전 길 그대로).
  //  액션마다 범위를 미리 못박아 둔 SESSION_SCOPE 안에서만 열리고, 판정은 서버가 매번 다시 한다(명단 재판정).
  if (!body.key && (body.session || body.session_token)) {
    try { return out(sessionCall_(body)); }
    catch (err) {
      const res = { ok: false, error: String((err && err.message) || err) };
      if (err && err.code) res.code = String(err.code);
      return out(res);
    }
  }
  // 2026-11-29 — 비서 발신 키 프리패스: 오더 접수·내 확인만(관리·승인·메모·일정은 열리지 않는다).
  // 2026-12-16 — 본문 열쇠가 자리표시자로 남는 플랫폼이 있다(#59). 본문이 먼저이고, 실패할 때만 주소 열쇠를 본다.
  //  주소 쪽은 authOfQueryKey_ 라 비서 개별 열쇠만 통과한다.
  let auth = authOfKey_(body.key), viaQuery = false;
  if (!auth && params.key) { auth = authOfQueryKey_(params.key); viaQuery = !!auth; }
  const wb = { claim: body.as || body.source, action: body.action, id: body.id, via: 'post', key_in: (auth && !viaQuery) ? 'body' : (params.key ? 'query' : (body.key ? 'body' : 'none')) };
  const refuse = function (res, who) { wb.who = who; return out(qqWriteRefuse_(res, wb)); };
  if (!auth) {
    Utilities.sleep(300);
    return refuse({ ok: false, code: 'unauthorized', error: 'unauthorized' }, '');
  }
  if (viaQuery && QUERY_KEY_ACTIONS.indexOf(body.action) < 0) {
    return refuse({ ok: false, code: 'scope', error: '주소에 붙인 열쇠로는 큐 읽기·접수·반응·집기·완료만 돼요 — 다른 일은 본문에 열쇠를 넣어 주세요.' }, auth.id);
  }
  if (auth.scope === 'agent') {
    if (!agentAllowed_(auth.id, body.action)) {
      return refuse({ ok: false, code: 'scope', error: '이 키로는 할 수 없어요 — 비서 발신 키는 오더 접수·내 확인만 됩니다.' }, auth.id);
    }
    if (body.action === 'queue_enqueue') {
      const bad = agentEnqueueGuard_(body, auth.id);   // 실행 오더 금지 · 10분 40건
      if (bad) return refuse(bad, auth.id);
    }
    body = agentPin_(body, auth.id);
  } else if (auth.scope === 'agent_shared') {
    if (!AGENT_ALLOWED[body.action]) {
      return out({ ok: false, code: 'scope', error: '이 키로는 할 수 없어요 — 공용 비서 열쇠는 회의실 대화·확인·보고자료만 됩니다.' });
    }
    if (body.action !== 'ping') {
      const cid = agentSharedResolve_(body.as || body.source);
      if (!cid) {
        return out({ ok: false, code: 'bad_request', error: '공용 비서 열쇠(ag-)는 as 에 비서 id(예: gemini_agent)를 함께 보내야 해요.' });
      }
      if (body.action === 'queue_enqueue') {
        const bad = agentEnqueueGuard_(body, cid);
        if (bad) return refuse(bad, cid);
      }
      body = agentPin_(body, cid);
    }
  }
  try {
    return out(portalAction_(body));
  } catch (err) {
    const res = { ok: false, error: String((err && err.message) || err) };
    if (err && err.code) res.code = String(err.code);      // 화면이 안내 문구를 고를 때만 씀(비밀값 아님)
    return out(res);
  }
}

/**
 * 액션 하나를 실행한다 — 키 심사(doPost)·세션 심사(sessionCall_)가 끝난 뒤의 **같은 몸통**.
 *  판정·저장·화면 문구를 두 길이 똑같이 타게 하려고 switch 를 여기 하나만 둔다(복사본을 만들지 않는다).
 */
function portalAction_(body) {
  switch (body.action) {
    case 'ping':              return { ok: true, version: SERVER_VERSION };
    case 'getTaskLists':      return getTaskLists();
    case 'getTasks':          return getTasks(body.listId);
    case 'addTask':           return addTask(body.listId, body.title, body.notes);
    case 'completeTask':      return completeTask(body.listId, body.taskId);
    case 'deleteTask':        return deleteTask(body.listId, body.taskId);
    case 'getCalendarEvents': return getCalendarEvents(body.ym);
    case 'createEvent':       return createEvent(body);
    case 'deleteEvent':       return deleteCalEvent(body.eventId);
    case 'cal_list':          return calList(body);          // 🗓️ 비서용 일정 조회(큐 전담 — 2026-11-26)
    case 'cal_create':        return calCreate(body);        // 🗓️ 비서용 일정 등록
    case 'cal_update':        return calUpdate(body);        // 🗓️ 비서용 일정 수정(삭제는 없다)
    case 'loadMemos':         return loadMemos();
    case 'saveMemos':         return saveMemos(body);
    case 'queue_status':      return queueStatus();   // 포털 상단 상태등(읽기 전용)
    case 'agent_status':      return agentStatus();        // 🤖 피클이 남긴 작업 상태(읽기 전용)
    case 'queue_list':        return queueList(body);      // 🤖 오더함 — 최근 오더
    // 2026-12-02 — GET 에만 있던 초경량 확인용을 POST 에도 연다(브라우저·일반 HTTP 로만 도는 비서가 queue_head 를 못 쓰던 구멍).
    case 'queue_head':        return queueHead({ target: body.target });
    case 'daily_digest':      return queueDigest(body);     // ☀️ 어제 한 일 집계(읽기 전용) — 포털 오늘의 브리핑
    case 'reward_summary':    return rewardSummary(body);   // 💰 수익 현황 — 오늘·이번 달·전체·최근 내역·실행 중 루틴(2026-12-07)
    case 'reward_list':       return rewardList(body);      // 💰 수익 목록 — 기간·유형·플랫폼·검색
    case 'reward_add':        return rewardAdd(body);       // 💰 수익 한 건 기록(중복 방지 키)
    case 'reward_remove':     return rewardRemove(body);    // 💰 수익 한 건 지우기(상태만 deleted)
    case 'queue_brief':       return queueBrief(body);     // 📋 오늘 브리핑 — 비서별 받은 일·처리·밀림(읽기 전용)
    case 'queue_inbox':       return queueInbox(body);     // 📥 내 받은편지함 — 지금 처리할 말만(주기 확인형 비서용)
    case 'queue_react':       return qqReactGuarded_(function () { return queueReact(body); },   // 👀 이모지 반응 — 확인 답장 대신
      String(body.as || body.by || body.source || 'portal'), body.id);
    case 'queue_reassign':    return queueReassign(body);  // 🔀 멈춘 비서 앞 말을 다른 비서에게(레이 님·총괄만)
    case 'queue_sweep':       return queueSweep(body);     // 🧹 묵은 대화 정리 — 기본은 미리보기(apply:true 일 때만 닫는다)
    case 'approval_list':     return approvalList(body);   // 🔔 승인함 — 레이 님이 결정할 것만(읽기)
    case 'approval_decide':   return approvalDecide(body); // 🔔 승인·보류·거절 → 요청한 비서에게 답장
    case 'webhook_last':      return queueWebhookLast();   // 🔔 웹훅 발사 결과(읽기 전용 — 주소 없음)
    case 'queue_enqueue':     return queueEnqueue(body);   // 🤖 오더함 — 오더 접수
    case 'webhook_set':       return queueWebhookSet(body); // 🔔 외부 비서 웹훅 주소 등록(ScriptProperties)
    case 'queue_decide':      return queueDecide(body);    // 🤖 오더함 — 승인/거절
    case 'queue_claim':       return queueClaim(body);     // 🤖 외부 비서가 자기 앞 오더를 집어 감
    case 'queue_done':        return queueDone(body);      // 🤖 집어 간 오더의 결과를 남김
    case 'agent_beat':        return agentBeat_(body);      // ⌨️ 노트북 직접작업 상태
    case 'usage_get':         return usageGet();           // 📊 비서 사용량(읽기)
    case 'usage_set':         return usageSet_(body);      // 📊 비서 사용량(남은 % 기록)
    case 'usage_report':      return usageSet_(body);      // 📊 외부 비서의 자기 보고(usage_set 과 같은 곳)
    case 'board_get':         return boardGet_(body);       // 📡 현황판(읽기) — AI 한도·플래너북·노트북
    case 'board_note':        return boardNote_(body);      // 📡 프로젝트 할 일 고치기(사람만)
    case 'board_manual':      return boardManual_(body);    // 📡 자동으로 못 읽는 한도를 직접 적기(사람만)
    case 'board_push':        return boardPush_(body);      // 📡 현황판(노트북 수집기만 씀)
    case 'board_projects':    return boardProjects_();      // 📡 프로젝트 현황(비서도 읽는다 — 한도·사용자 숫자는 빼고)
    case 'board_share':       return boardShare_(body);     // 📡 프로젝트 소식·아이디어 한 줄(비서도 쓴다)
    case 'board_news_act':    return boardNewsAct_(body);   // 📡 아이디어를 할 일로 옮기기·지우기(사람만)
    case 'agents_get':        return agentListGet();       // 👥 참여 비서 명부(읽기)
    case 'agent_save':        return agentSave_(body);     // 👥 참여 비서 명부(추가·이름 변경·제거)
    case 'file_upload':       return queueFileUpload_(body); // 📎 파일·이미지 공유 — Drive 에 올리고 id 만 받는다
    case 'file_get':          return queueFileGet_(body);    // 📎 공유한 파일 다시 받기(화면이 blob 으로 그린다)
    // 📁 AI비서실 보고자료(2026-12-07) — 드라이브 폴더에 보고서를 모으고 링크를 회의실 카드에 단다
    case 'report_upload':     return bdReportNews_(reportUpload_(body, { author: String(body.source == null ? '' : body.source).trim(), queueId: body.queue_id || body.queueId }), body);
    case 'report_list':       return reportList_(body);
    case 'pair_code':         return pairCode_(body);         // 🔑 짝짓기 코드(사람만)
    case 'agent_key_mint':    return agentKeyMintApi_(body);  // 🔑 비서 발신 키 발급(사람만)
    case 'agent_key_list':    return agentKeyList_();         // 🔑 발급 현황(원문 없음)
    case 'agent_key_revoke':  return agentKeyRevoke_(body);   // 🔑 폐기(사람만)
    case 'auth_users_list':    return authUsersList(body);     // 🔐 구글 로그인 명단(사람만)
    case 'auth_user_set':      return authUserSet(body);       // 🔐 정식 승인·체험 연장·정지(사람만)
    case 'auth_session_reset': return authSessionReset();      // 🔐 세션 서명 키 교체(사람만 · 세션으로는 안 열린다)
    default:                  return { ok: false, error: '알 수 없는 요청이에요.' };
  }
}

// ── 비밀 키 ────────────────────────────────────────
function secretKey() {
  return PropertiesService.getScriptProperties().getProperty('SECRET_KEY') || '';
}
function safeEqual(a, b) {                       // 길이 확인 후 끝까지 비교
  a = String(a == null ? '' : a);
  b = String(b == null ? '' : b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function checkKey(k) {
  const s = secretKey();
  if (!s || s.length < 32) return false;         // 미설정이면 전부 거절
  return safeEqual(k, s);
}
function newKey() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');   // 64자
}
function createSecretKey() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('SECRET_KEY')) {
    Logger.log('이미 비밀 키가 있어요. 바꾸려면 rotateSecretKey() 를 실행하세요.');
    return;
  }
  const key = newKey();
  props.setProperty('SECRET_KEY', key);
  Logger.log('비밀 키 (포털의 ⚙️ 서버 설정에 입력, 다른 곳에 공유 금지):\n' + key);
}
function rotateSecretKey() {
  const key = newKey();
  PropertiesService.getScriptProperties().setProperty('SECRET_KEY', key);
  Logger.log('새 비밀 키 (모든 기기에서 다시 입력해야 해요):\n' + key);
}

// ═══════════════════════════════════════════════════════════════
// 🔑 비서 발신 키 (에이전트 전용 · 큐 발신만) — 2026-11-29
//
//  왜: 키링처럼 **브라우저 작업자로만** HTTP 를 하는 비서는 지시문에 64자 시크릿 키를 넣는 순간
//      플랫폼 보안 필터에 '시크릿 유출'로 막혀 실행 자체가 안 된다(11/29 실측). 그래서 비서마다
//      **권한을 좁힌 열쇠**를 따로 준다. 마스터 키를 나눠 주는 것보다 안전하다(지금은 9명이 마스터 키를 쥐고 있다).
//
//  권한(AGENT_ALLOWED) — 오더 접수·내 받은편지함·내 오더 완료·반응·내 목록·ping 만.
//   · 메모·캘린더·할 일·승인·삭제·웹훅·명부·파일은 **열리지 않는다**.
//   · 발신자(source)는 키에 묶인 비서 id 로 고정 — 남의 이름으로 말할 수 없다.
//   · 실행 오더(content_render·mode:edit 등)는 못 낸다. 대화(chat)·승인 요청(approval)만.
//   · 10분에 40건까지(정상 보고 하루 48건보다 넉넉하다).
//  저장: 원문이 아니라 **SHA-256 해시**만 ScriptProperties 에 둔다(AGENT_KEYS_JSON).
//        원문은 발급 응답에 한 번만 나온다 — 잃으면 다시 발급(rotate)하면 된다.
//  심는 길: 포털(사람)이 pair_code 로 6자리 코드를 만들어 비서에게 주면, 브라우저가
//        `pair_redeem` 으로 코드를 열쇠로 바꿔 자기 저장소에만 둔다 — 지시문에는 코드만 지나간다.
// ═══════════════════════════════════════════════════════════════
const AGENT_KEY_PROP = 'AGENT_KEYS_JSON';        // { keyring: { keys: [{h, at, note}] } }
const AGENT_KEY_PREFIX = 'kr-';                  // 비서 발신 키 앞자리(마스터 키 64자와 모양이 다르다)
const AGENT_SHARED_PROP = 'AGENT_SHARED_KEY_HASH';   // 2026-12-14 — 비서 공용 열쇠 1개(SHA-256 해시). 호출 시 as 로 비서 id 지정
const AGENT_SHARED_PREFIX = 'ag-';               // 공용 비서 열쇠 앞자리(개별 kr-·마스터 64자와 구분)
const AGENT_KEY_MAX_PER_AGENT = 3;               // 한 비서가 쓰는 브라우저 수만큼(재발급은 앞에 쌓인다)
const AGENT_POST_MAX = 40;                       // 10분에 접수할 수 있는 대화 수
const AGENT_POST_WIN_SEC = 600;
const PAIR_TTL_SEC = 600;                        // 짝짓기 코드 10분
const PAIR_TRY_MAX = 12;                         // 10분에 12번까지(6자리 100만 가지 → 실질 불가능)
// 비서 발신 키로 열 수 있는 액션 — 여기 없으면 scope 거절.
const AGENT_ALLOWED = {
  ping: 1, queue_enqueue: 1, queue_inbox: 1, queue_done: 1, queue_react: 1,
  queue_claim: 1, queue_list: 1, queue_head: 1, agents_get: 1, usage_report: 1,
  queue_reassign: 1,         // 2026-12-03 — 열쇠에 묶인 비서가 총괄(pi1)일 때만 실제로 된다(queueReassign 이 판정)
  file_get: 1,               // 2026-12-03 — 회의실 첨부(레이 님이 이 방에 올린 것)만 읽는다. 마스터 키 없이도 첨부를 열게
  // 2026-12-07 — 📁 보고자료: 비서가 끝낸 일의 보고서를 드라이브 폴더에 올리고 목록을 본다.
  //  올리는 것은 자기 보고서 한정(작성자는 서버가 발신자로 못박음) · 지우기·덮어쓰기 창구는 열지 않는다.
  report_upload: 1, report_list: 1,
  // 2026-12-10 — 💰 수익 기록(Rewards_Log): 비서가 오늘·누적을 읽고, 자기가 번 설문·출석·제휴를 한 줄로 남긴다.
  //  읽기(reward_summary·reward_list)는 오늘·누적 요약까지, 쓰기(reward_add)는 **자기 이름으로만** —
  //  출처는 agentPin_ 이 `agent:<id>` 로 못박고(사칭 불가), 중복 방지 키(dedupe_key)도 그대로 탄다.
  //  ⚠️ 지우기(reward_remove)·상태 deleted 는 여전히 사람 몫(AGENT_ALLOWED 밖 · rwItem_ 이 bad_status 로 거절).
  //  2026-12-14 (총책 Claude 권한 정리) — 쓰기(reward_add)는 실제로 적립을 기록하는 피원·피투만(AGENT_EXTRA). 읽기는 전원.
  reward_summary: 1, reward_list: 1,
  // 2026-12-27 — 📡 프로젝트 현황 읽기와 소식·아이디어 한 줄 남기기. 할 일 고치기·지우기(board_note·board_news_act)는 사람 몫.
  board_projects: 1, board_share: 1
};
// 2026-12-03 — 비서마다 맡은 일에 꼭 필요한 것만 더 연다(전원 개별 열쇠 전환 · 사용자 "개별 열쇠로 진행").
//  마스터 키를 쓰던 때 이 비서들이 실제로 부르던 것: 피원 아침 스캔(cal_list)·브리핑·승인함 보기, 큐·큐투 일정 전담(cal_*).
//  POST 에서만 연다(GET 은 지금처럼 쓰기 3종 + 읽기 목록만). 일정 '삭제'·메모·할 일·승인 결정·명부·웹훅은 여전히 사람 몫.
const AGENT_EXTRA = {
  pi1: { cal_list: 1, queue_brief: 1, approval_list: 1, reward_add: 1 },
  pi2: { reward_add: 1 },     // 2026-12-14 — 설문·출석 적립을 기록하는 두 비서만 수익 기록 쓰기
  cue: { cal_list: 1, cal_create: 1, cal_update: 1 },
  cue2: { cal_list: 1, cal_create: 1, cal_update: 1 }
};
// 2026-12-15 — 📡 현황판 수집기(집 노트북) 전용 열쇠. 비서가 아니라서 공통 목록도 안 열린다 — 올리기와 연결 확인만.
const BOARD_KEY_ID = 'board';
const BOARD_KEY_ACTIONS = { ping: 1, board_push: 1 };
function agentAllowed_(id, action) {
  if (qqLow_(id) === BOARD_KEY_ID) return BOARD_KEY_ACTIONS[action] === 1;
  if (AGENT_ALLOWED[action]) return true;
  const x = AGENT_EXTRA[qqLow_(id)];
  return !!(x && x[action]);
}
// 그중에도 '대화'만 — 실행 오더는 사람 몫.
const AGENT_CHAT_KINDS = { chat: 1, approval: 1 };

function agentTokenHash_(t) {
  const d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(t == null ? '' : t), Utilities.Charset.UTF_8);
  let s = '';
  for (let i = 0; i < d.length; i++) s += ('0' + ((d[i] + 256) % 256).toString(16)).slice(-2);
  return s;
}
function agentKeysAll_() {
  try {
    const raw = String(PropertiesService.getScriptProperties().getProperty(AGENT_KEY_PROP) || '').trim();
    const m = raw ? JSON.parse(raw) : {};
    return isObj(m) ? m : {};
  } catch (err) { return {}; }
}
function agentKeysPut_(m) {
  PropertiesService.getScriptProperties().setProperty(AGENT_KEY_PROP, JSON.stringify(m || {}));
}
/** 키 하나를 만든다 — 원문을 돌려주고 저장은 해시만. */
function agentKeyMint_(as, note) {
  const id = qqLow_(as);
  const token = AGENT_KEY_PREFIX + newKey().slice(0, 40);
  const all = agentKeysAll_();
  const rec = isObj(all[id]) ? all[id] : {};
  const keys = (Array.isArray(rec.keys) ? rec.keys : []).filter(function (x) { return isObj(x) && x.h; });
  keys.unshift({ h: agentTokenHash_(token), at: new Date().toISOString(), note: clip(note, 20) });
  all[id] = { keys: keys.slice(0, AGENT_KEY_MAX_PER_AGENT) };
  agentKeysPut_(all);
  return token;
}
/** 비서 공용 열쇠(ag-) 발급 — 모든 비서가 1개로 쓰고 호출 시 as 로 id 를 지정한다(해시만 저장). */
function agentSharedKeyMint_() {
  const token = AGENT_SHARED_PREFIX + newKey().slice(0, 40);
  PropertiesService.getScriptProperties().setProperty(AGENT_SHARED_PROP, agentTokenHash_(token));
  return token;
}
/** 공용 비서 열쇠의 발신 비서 id 검사(portal·all·notebook 제외). */
function agentSharedResolve_(rawAs) {
  const id = qqLow_(rawAs);
  return (qqIsAiId_(id) && id !== 'notebook') ? id : '';
}
/** 들어온 열쇠가 무엇인가 — {scope:'master'|'agent'|'agent_shared', id} 아니면 null. */
function authOfKey_(k) {
  const s = String(k == null ? '' : k);
  if (!s) return null;
  if (checkKey(s)) return { scope: 'master', id: 'portal' };
  if (s.indexOf(AGENT_SHARED_PREFIX) === 0) {
    const sh = String(PropertiesService.getScriptProperties().getProperty(AGENT_SHARED_PROP) || '').trim();
    if (sh && safeEqual(sh, agentTokenHash_(s))) {
      try { CacheService.getScriptCache().put('agkey_last_shared', new Date().toISOString(), 86400); } catch (err) { /* 진단용 */ }
      return { scope: 'agent_shared', id: '' };
    }
    return null;
  }
  if (s.indexOf(AGENT_KEY_PREFIX) !== 0) return null;
  const h = agentTokenHash_(s);
  const all = agentKeysAll_();
  const ids = Object.keys(all);
  for (let i = 0; i < ids.length; i++) {
    const rec = all[ids[i]] || {};
    const keys = Array.isArray(rec.keys) ? rec.keys : [];
    for (let j = 0; j < keys.length; j++) {
      if (safeEqual(String((keys[j] && keys[j].h) || ''), h)) {
        // 마지막 사용 시각은 캐시에만 — 속성 쓰기 횟수를 아낀다(원문·해시는 다시 쓰지 않는다).
        try { CacheService.getScriptCache().put('agkey_last_' + ids[i], new Date().toISOString(), 86400); } catch (err) { /* 진단용 */ }
        return { scope: 'agent', id: ids[i] };
      }
    }
  }
  return null;
}
/** 비서 발신 키로 보낸 요청 — 발신자·대상을 그 비서로 못박고, 실행 오더는 막는다. */
function agentPin_(body, id) {
  const b = isObj(body) ? body : {};
  b.source = id;
  delete b.client_id;                 // 발신자 위조 자리(2026-11-26 규칙) 봉인
  delete b.replied_by;
  if (isObj(b.payload)) { b.payload.source = id; delete b.payload.replied_by; }
  const a = String(b.action || '');
  if (a === 'queue_inbox' || a === 'queue_done' || a === 'queue_react' || a === 'queue_claim' || a === 'usage_report' || a === 'queue_reassign') b.as = id;
  if (a === 'queue_list' || a === 'queue_head') b.target = id;
  // 2026-12-10 — 💰 수익 기록의 출처는 `agent:<id>` — 시트에서 사람이 쓴 줄(source:'portal')과 갈라 보이고,
  //  비서가 남의 이름(portal·다른 비서)을 적어도 키가 정한 id 로 덮인다(20자 상한 안 — agent id 는 12자까지).
  if (a === 'reward_add') b.source = 'agent:' + id;
  return b;
}
/** 10분 창 접수 수 — 넘으면 false. */
function agentPostOk_(id) {
  try {
    const c = CacheService.getScriptCache(), k = 'ag_post_' + id;
    const n = Number(c.get(k) || 0) || 0;
    if (n >= AGENT_POST_MAX) return false;
    c.put(k, String(n + 1), AGENT_POST_WIN_SEC);
    return true;
  } catch (err) { return true; }
}
/**
 * 비서 발신 키의 queue_enqueue 몫을 지킨다 — 통과하면 null, 막으면 응답 본문.
 *  · 실행 오더(content_render·mode:edit 등)는 사람 몫이다 — 대화(chat)·승인 요청(approval)만.
 *  · 10분에 AGENT_POST_MAX 건. (POST·GET 어느 쪽으로 들어와도 같은 규칙을 탄다 — 2026-12-01)
 */
function agentEnqueueGuard_(body, id) {
  const t = String((body && body.type) || '').trim();
  const k = qqLow_((isObj(body && body.payload) && body.payload.kind) || (body && body.kind) || '');
  if (t !== 'claude_prompt' || !AGENT_CHAT_KINDS[k]) {
    return { ok: false, code: 'scope', error: '비서 발신 키로는 대화·승인 요청만 올릴 수 있어요(실행 오더는 사람 몫).' };
  }
  // 2026-12-14 지휘 구조 확정(레이 님 19:08·19:11) — 2-1절: 레이 님이 직접 부르기 전엔 듀엣이 일을 받지 않는다.
  //  다른 비서·서버가 claude_duet 앞으로 말을 보내지 못하게 한다 — 비서 열쇠·공용 열쇠의 target claude_duet(@듀엣) 접수는 거절,
  //  portal(레이 님, 마스터 키)만 허용. 자동 재배분·역할 배정·멈춤 판정·하루 보고에서도 뺀다(각 함수 참조).
  if (qqDuetGate_(body)) {
    return { ok: false, code: 'duet_gate',
      error: '듀엣 앞으로는 레이 님(포털)만 말을 보낼 수 있어요 — 지휘는 피원(pi1)에게 보내주세요.' };
  }
  if (!agentPostOk_(id)) {
    return { ok: false, code: 'rate_limited', error: '너무 잦아요 — 10분에 ' + AGENT_POST_MAX + '건까지예요. 잠시 뒤 다시 보내주세요.' };
  }
  body.kind = k;                      // 봉투 바깥에도 못박는다(qqEnvelopeOf_ 가 payload 로 옮긴다)
  return null;
}
/**
 * 🚪 듀엣 문지기(2026-12-14 지휘 구조 확정) — 이 접수가 claude_duet 앞으로 가려는 것인가.
 *  비서 발신자(agentEnqueueGuard_ 를 타는 길)는 무조건 막는다. portal(레이 님)·portal 이 만든 자동 알림은 통과.
 *  본문 @듀엣 멘션으로 새는 길도 함께 막는다 — target 이 어디든 듀엣을 직접 부르면 거절한다.
 */
function qqDuetGate_(body) {
  const p = isObj(body && body.payload) ? body.payload : {};
  const duet = 'claude_duet';
  const tgt = qqLow_(p.target || (body && body.target));
  if (tgt === duet) return true;
  const men = qqMentionAll_(String(p.prompt == null ? '' : p.prompt), QQ_MENTION_MAX, true);
  return men.indexOf(duet) >= 0;
}
/**
 * GET 쿼리 → POST 본문과 같은 모양 (2026-12-01 · 비서 열쇠의 GET 폴백 3종만).
 *  받는 칸은 queueEnqueue·queueReact·queueDone 이 이미 받는 것과 같게 맞춘다:
 *   queue_enqueue — type(기본 claude_prompt) · target(기본 portal) · prompt(없으면 summary) ·
 *                   kind · title · reply_to · workspace
 *   queue_react   — id · emoji       queue_done — id
 *  · source 는 여기서 넣지 않는다 — agentPin_ 이 auth.id 로 못박는다(쿼리로 남의 이름을 못 쓴다).
 *  · mode·engine·payload 원문은 열지 않는다(실행 오더·임의 봉투가 GET 으로 새지 않게).
 */
function agentGetBody_(action, p) {
  const q = isObj(p) ? p : {};
  const str = function (v) { return String(v == null ? '' : v).trim(); };
  const b = { action: String(action) };
  if (action === 'queue_enqueue') {
    b.type = str(q.type) || 'claude_prompt';
    const pl = {};
    const prompt = str(q.prompt) || String(q.summary == null ? '' : q.summary);   // summary 만 보낸 창구도 있다
    if (prompt !== '') pl.prompt = prompt;
    if (str(q.kind))  { pl.kind  = str(q.kind);  b.kind  = str(q.kind); }   // 봉투 바깥에도(예전 창구와 같은 규칙)
    if (str(q.title)) pl.title = String(q.title);
    if (Object.keys(pl).length) b.payload = pl;
    b.target = str(q.target) || 'portal';          // 대화는 기본이 회의실(포털) 앞
    if (str(q.reply_to))  b.reply_to  = str(q.reply_to);
    if (str(q.workspace)) b.workspace = str(q.workspace);
    return b;
  }
  b.id = str(q.id);
  if (action === 'queue_react') b.emoji = str(q.emoji);
  return b;
}
/** 6자리 짝짓기 코드 — 사람(마스터 키)만 만들 수 있다. */
function pairCode_(body) {
  const as = qqLow_(body && body.as);
  if (!qqIsAiId_(as)) throw qqErr_('bad_request', 'as 에 비서 id 를 넣어주세요(영소문자·숫자·_·- 12자).');
  const hex = String(Utilities.getUuid() || '').replace(/-/g, '').slice(0, 12);
  let n = parseInt(hex, 16);
  if (!isFinite(n) || n < 0) n = Math.floor(Math.random() * 1000000);
  const code = String(n % 1000000).padStart(6, '0');
  CacheService.getScriptCache().put('pair_' + code, JSON.stringify({ as: as, at: new Date().toISOString() }), PAIR_TTL_SEC);
  return { ok: true, as: as, code: code, expires_in: PAIR_TTL_SEC,
    note: '이 코드를 비서에게 주면 브라우저가 열쇠로 바꿔 저장합니다(10분·1회용).' };
}
/** 코드 → 비서 발신 키. 열쇠가 없는 유일한 문 — 코드가 곧 증표다. */
function pairRedeem_(body) {
  const c = CacheService.getScriptCache();
  const tries = Number(c.get('pair_try') || 0) || 0;
  if (tries >= PAIR_TRY_MAX) throw qqErr_('rate_limited', '짝짓기 시도가 너무 많아요 — 10분 뒤에 다시 해주세요.');
  c.put('pair_try', String(tries + 1), PAIR_TTL_SEC);
  const as = qqLow_(body && body.as);
  const code = String((body && body.code) || '').replace(/\D/g, '').slice(0, 6);
  if (!/^\d{6}$/.test(code)) throw qqErr_('bad_request', '짝짓기 코드는 6자리 숫자예요.');
  if (!qqIsAiId_(as)) throw qqErr_('bad_request', 'as 에 내 비서 id 를 넣어주세요.');
  const raw = String(c.get('pair_' + code) || '');
  if (!raw || raw === 'USED') throw qqErr_('code', '코드가 맞지 않거나 시간이 지났어요(10분 안에 한 번만).');
  let rec = null;
  try { rec = JSON.parse(raw); } catch (err) { rec = null; }
  if (!rec || qqLow_(rec.as) !== as) throw qqErr_('code', '코드가 맞지 않아요.');
  c.put('pair_' + code, 'USED', 60);          // 한 번만 — 같은 코드 재사용 금지
  const token = agentKeyMint_(as, 'pair');
  return { ok: true, as: as, token: token,
    note: '이 열쇠는 오더 접수·내 확인만 됩니다. 브라우저 저장소에만 두고 지시문·채팅에 쓰지 마세요.' };
}
/** 발급 현황 — 열쇠 원문·해시는 돌려주지 않는다. */
function agentKeyList_() {
  const all = agentKeysAll_();
  const c = CacheService.getScriptCache();
  const out_ = Object.keys(all).map(function (id) {
    const rec = all[id] || {};
    const keys = Array.isArray(rec.keys) ? rec.keys : [];
    return { id: id, keys: keys.length,
      created_at: keys.length ? String(keys[keys.length - 1].at || '') : '',   // 가장 오래된 것 = 처음 발급
      last_used: String(c.get('agkey_last_' + id) || '') };
  });
  const sh = String(PropertiesService.getScriptProperties().getProperty(AGENT_SHARED_PROP) || '').trim();
  return { ok: true, agents: out_, shared: !!sh, shared_last_used: String(c.get('agkey_last_shared') || ''),
    note: '열쇠 원문은 발급 때 한 번만 나옵니다. 잃으면 agent_key_mint 로 다시 발급(앞의 것이 밀려남).' };
}
/** 폐기 — 그 비서의 모든 발신 키를 지운다(as:'*' 면 공용 비서 열쇠 폐기). */
function agentKeyRevoke_(body) {
  const rawAs = String((body && body.as) || '').trim();
  if (rawAs === '*') {
    const props = PropertiesService.getScriptProperties();
    const had = !!String(props.getProperty(AGENT_SHARED_PROP) || '').trim();
    if (typeof props.deleteProperty === 'function') props.deleteProperty(AGENT_SHARED_PROP);
    else props.setProperty(AGENT_SHARED_PROP, '');
    return { ok: true, as: '*', revoked: had ? 1 : 0 };
  }
  const as = qqLow_(rawAs);
  if (!qqIsAiId_(as)) throw qqErr_('bad_request', 'as 에 비서 id 를 넣어주세요.');
  const all = agentKeysAll_();
  const had = Array.isArray((all[as] || {}).keys) ? all[as].keys.length : 0;
  delete all[as];
  agentKeysPut_(all);
  return { ok: true, as: as, revoked: had };
}
/** 발급 API — 사람(마스터 키)만. as:'*' 면 비서 공용 열쇠 1개(ag-) 발급. */
function agentKeyMintApi_(body) {
  const rawAs = String((body && body.as) || '').trim();
  if (rawAs === '*') {
    const token = agentSharedKeyMint_();
    return { ok: true, as: '*', scope: 'agent_shared', token: token,
      note: '모든 비서가 공용으로 쓰는 열쇠 1개입니다 — 호출 시 as(비서 id)를 함께 보내세요(메모·일정·승인·실행 불가).' };
  }
  const as = qqLow_(rawAs);
  if (!qqIsAiId_(as)) throw qqErr_('bad_request', 'as 에 비서 id 를 넣어주세요(portal 제외).');
  const token = agentKeyMint_(as, (body && body.note) || 'manual');
  return { ok: true, as: as, token: token, note: '이 열쇠는 지금 한 번만 보입니다 — 비서 브라우저 저장소에만 두세요.' };
}

// ── 입력 검사 도우미 ────────────────────────────────
function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function clip(v, max) { return String(v == null ? '' : v).slice(0, max); }
function validYm(s) { return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s); }
function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const p = s.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
}
function validTime(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
function listIdOf(v) {
  if (v == null || v === '') return '@default';
  const s = String(v);
  if (s.length > 200) throw new Error('목록 ID가 올바르지 않아요.');
  return s;
}
function idOf(v, label) {
  const s = String(v == null ? '' : v);
  if (!s || s.length > 300) throw new Error(label + ' ID가 올바르지 않아요.');
  return s;
}

// ── 캘린더 ─────────────────────────────────────────
function getCalendarEvents(ym) {
  if (!validYm(ym)) return { ok: false, error: '월 형식이 올바르지 않아요.' };
  const parts = ym.split('-').map(Number);
  const start = new Date(parts[0], parts[1] - 1, 1);
  const end   = new Date(parts[0], parts[1], 1);
  const events = CalendarApp.getDefaultCalendar().getEvents(start, end);
  const tz = Session.getScriptTimeZone();
  const byDate = {};
  events.forEach(function (ev) {
    const allDay = ev.isAllDayEvent();
    const s = ev.getStartTime();
    let cursor = new Date(s.getFullYear(), s.getMonth(), s.getDate());
    let eEnd = ev.getEndTime();
    // 시간 일정이 자정(0시 정각)에 끝나면 그 전날까지만 (23:00~24:00 일정이 다음 날 칸에도 보였어요)
    if (!allDay && eEnd > s && eEnd.getHours() === 0 && eEnd.getMinutes() === 0 && eEnd.getSeconds() === 0) eEnd = new Date(eEnd.getTime() - 1);
    const endDay = new Date(eEnd.getFullYear(), eEnd.getMonth(), eEnd.getDate());
    if (allDay) endDay.setDate(endDay.getDate() - 1);
    while (cursor <= endDay) {
      const key = Utilities.formatDate(cursor, tz, 'yyyy-MM-dd');
      if (!byDate[key]) byDate[key] = [];
      byDate[key].push({
        id: ev.getId(),
        title: ev.getTitle(),
        allDay: allDay,
        color: ev.getColor() || '',
        time: allDay ? '' : Utilities.formatDate(s, tz, 'HH:mm'),
        desc: ev.getDescription() || ''
      });
      cursor.setDate(cursor.getDate() + 1);
    }
  });
  return { ok: true, events: byDate };
}

function createEvent(body) {
  if (!validDate(body.date)) return { ok: false, error: '날짜 형식이 올바르지 않아요.' };
  const title = clip(body.title, 500).trim();
  if (!title) return { ok: false, error: '제목이 비어 있어요.' };
  const desc = clip(body.desc, 8000);
  const cal = CalendarApp.getDefaultCalendar();
  const p = body.date.split('-').map(Number);
  let ev;
  if (body.allDay === true || !validTime(body.startTime)) {
    ev = cal.createAllDayEvent(title, new Date(p[0], p[1] - 1, p[2]));
  } else {
    const sh = body.startTime.split(':').map(Number);
    const start = new Date(p[0], p[1] - 1, p[2], sh[0], sh[1]);
    let end = new Date(start.getTime() + 60 * 60000);            // 종료 시간이 없으면 1시간
    if (validTime(body.endTime)) {
      const eh = body.endTime.split(':').map(Number);
      const e2 = new Date(p[0], p[1] - 1, p[2], eh[0], eh[1]);
      if (e2 > start) end = e2;
    }
    ev = cal.createEvent(title, start, end);
  }
  if (desc) ev.setDescription(desc);
  return { ok: true, eventId: ev.getId() };
}

function deleteCalEvent(eventId) {
  const id = idOf(eventId, '일정');
  const ev = CalendarApp.getDefaultCalendar().getEventById(id);
  if (ev) ev.deleteEvent();
  return { ok: true };
}

// ── 캘린더 — 비서(큐)가 쓰는 조회·등록·수정 (2026-11-26) ──────────
//  레이 님 지시로 일정 관리는 큐(cue)가 전담한다. 비서가 직접 부르는 세 갈래만 둔다.
//    cal_list(조회) · cal_create(등록) · cal_update(수정) — **삭제는 넣지 않는다.**
//    지우는 일은 되돌릴 수 없어서 사람이 포털 화면(deleteEvent)에서만 한다.
//  · 날짜·시각: 'YYYY-MM-DD'(종일) 또는 'YYYY-MM-DDTHH:mm'·'YYYY-MM-DD HH:mm'.
//    시간대를 안 붙이면 스크립트 시간대(Asia/Seoul)로 읽는다. 'Z'·'+09:00'을 붙이면 그 순간 그대로다.
//  · **종일 일정의 end 는 마지막 날(포함)** — cal_list 가 준 값을 그대로 cal_update 에 넣어도 하루 밀리지 않는다.
//    (구글 캘린더 내부는 끝나는 날을 빼고 세므로, 넣고 뺄 때 하루씩 옮겨 준다.)
const CAL_MAX_DAYS = 62;          // 한 번에 훑는 기간 상한(실수로 10년치를 읽지 않게)
const CAL_LIST_MAX = 200;         // 한 번에 돌려주는 일정 수 상한
function calTz() { return Session.getScriptTimeZone() || TZ; }
function ymdOf(d) { return Utilities.formatDate(d, calTz(), 'yyyy-MM-dd'); }
function midnightOf(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
function calFmt(d, allDay) {
  return Utilities.formatDate(d, calTz(), allDay ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm");
}
/** 날짜 문자열 → { d: Date, dateOnly: bool }. 잘못된 값은 bad_request 로 거절한다. */
function calParse(v, label) {
  const s = String(v == null ? '' : v).trim();
  if (!s) throw qqErr_('bad_request', label + ' 날짜가 비어 있어요.');
  if (s.length > 40) throw qqErr_('bad_request', label + ' 날짜가 너무 길어요.');
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const y = +m[1], mo = +m[2], da = +m[3];
    const d = new Date(y, mo - 1, da);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) {
      throw qqErr_('bad_request', label + ' 날짜가 달력에 없어요: ' + s);
    }
    return { d: d, dateOnly: true };
  }
  m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2})?$/.exec(s);
  if (!m) throw qqErr_('bad_request', label + ' 날짜 형식이 올바르지 않아요(YYYY-MM-DD 또는 YYYY-MM-DDTHH:mm).');
  if (m[7]) {                                   // 시간대를 붙였으면 그 순간 그대로 쓴다
    const ms = Date.parse(s.replace(' ', 'T'));
    if (!isFinite(ms)) throw qqErr_('bad_request', label + ' 날짜를 읽지 못했어요: ' + s);
    return { d: new Date(ms), dateOnly: false };
  }
  const y = +m[1], mo = +m[2], da = +m[3], hh = +m[4], mi = +m[5], ss = +(m[6] || 0);
  if (hh > 23 || mi > 59 || ss > 59) throw qqErr_('bad_request', label + ' 시각이 올바르지 않아요: ' + s);
  const d = new Date(y, mo - 1, da, hh, mi, ss);
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) {
    throw qqErr_('bad_request', label + ' 날짜가 달력에 없어요: ' + s);
  }
  return { d: d, dateOnly: false };
}
/** CalendarEvent → 비서가 읽기 좋은 모양(종일은 end 가 마지막 날) */
function calOut(ev) {
  const allDay = ev.isAllDayEvent();
  const s = ev.getStartTime(), e = ev.getEndTime();
  const endIn = allDay ? addDays(midnightOf(e), -1) : e;
  return {
    id: ev.getId(), title: ev.getTitle(), allDay: allDay,
    start: calFmt(s, allDay), end: calFmt(endIn, allDay),
    location: ev.getLocation() || '', description: ev.getDescription() || '',
    dayUrl: 'https://calendar.google.com/calendar/r/day/' + ymdOf(s).replace(/-/g, '/')
  };
}
/** 같은 제목·같은 시작 시각의 일정이 이미 있나(두 번 등록 누르기 방지) */
function calDup(cal, title, startD, endD, allDay) {
  const t = String(title).trim();
  const hits = cal.getEvents(midnightOf(startD), endD).filter(function (ev) {
    return String(ev.getTitle()).trim() === t && ev.isAllDayEvent() === allDay &&
      Math.abs(ev.getStartTime().getTime() - startD.getTime()) < 60000;
  });
  return hits.length ? hits[0] : null;
}
/**
 * cal_list — start·end 범위의 일정(기본: 오늘부터 7일).
 *   { start?, end?(포함), q?(제목·장소·설명 검색), limit? }
 */
function calList(body) {
  const b = isObj(body) ? body : {};
  const sp = calParse(b.start !== undefined && b.start !== null && b.start !== '' ? b.start : ymdOf(new Date()), '시작');
  const start = midnightOf(sp.d);
  let end;                                      // end 는 **포함하지 않는** 경계
  if (b.end !== undefined && b.end !== null && b.end !== '') {
    const ep = calParse(b.end, '끝');
    end = ep.dateOnly ? addDays(midnightOf(ep.d), 1) : ep.d;
  } else {
    end = addDays(start, 8);                    // 오늘부터 7일(8일째 0시 전까지)
  }
  if (!(end > start)) throw qqErr_('bad_request', '끝이 시작보다 앞서요.');
  if (end.getTime() - start.getTime() > CAL_MAX_DAYS * 86400000) {
    throw qqErr_('range_too_long', '한 번에 ' + CAL_MAX_DAYS + '일까지만 볼 수 있어요. 기간을 나눠 주세요.');
  }
  const q = clip(b.q, 100).trim().toLowerCase();
  let items = CalendarApp.getDefaultCalendar().getEvents(start, end).map(calOut);
  if (q) {
    items = items.filter(function (x) {
      return (x.title + ' ' + x.location + ' ' + x.description).toLowerCase().indexOf(q) >= 0;
    });
  }
  items.sort(function (a, b2) {                 // 시작이 빠른 것부터, 같으면 종일 먼저
    if (a.start !== b2.start) return a.start < b2.start ? -1 : 1;
    return (b2.allDay ? 1 : 0) - (a.allDay ? 1 : 0);
  });
  const total = items.length;
  const limit = qqInt_(b.limit, 1, CAL_LIST_MAX, 50);
  return {
    ok: true, calendar: '기본 캘린더', tz: calTz(),
    start: sp.dateOnly ? ymdOf(start) : calFmt(start, false),
    end: calFmt(addDays(end, -1), true), total: total, count: Math.min(total, limit),
    items: items.slice(0, limit)
  };
}
/**
 * cal_create — 일정 등록. { title, start, end?, allDay?, location?, description?, allowDuplicate? }
 *   같은 제목·같은 시작이 이미 있으면 만들지 않고 그 일정을 돌려준다(duplicate:true).
 *   정말 두 개가 필요하면 allowDuplicate:true.
 */
function calCreate(body) {
  const b = isObj(body) ? body : {};
  const title = clip(b.title, 500).trim();
  if (!title) throw qqErr_('bad_request', '제목이 비어 있어요.');
  if (b.start === undefined || b.start === null || b.start === '') {
    throw qqErr_('bad_request', 'start 가 필요해요(YYYY-MM-DD 또는 YYYY-MM-DDTHH:mm).');
  }
  const sp = calParse(b.start, '시작');
  const allDay = b.allDay === true || (b.allDay !== false && sp.dateOnly);
  const cal = CalendarApp.getDefaultCalendar();
  let startD, endD;
  if (allDay) {
    startD = midnightOf(sp.d);
    if (b.end !== undefined && b.end !== null && b.end !== '') {
      endD = addDays(midnightOf(calParse(b.end, '끝').d), 1);     // 마지막 날(포함) → 내부 경계
    } else {
      endD = addDays(startD, 1);
    }
  } else {
    startD = sp.d;
    if (b.end !== undefined && b.end !== null && b.end !== '') endD = calParse(b.end, '끝').d;
    else endD = new Date(startD.getTime() + 3600000);             // 끝이 없으면 1시간
  }
  if (!(endD > startD)) throw qqErr_('bad_request', '끝이 시작보다 앞서요.');
  if (b.allowDuplicate !== true) {
    const dup = calDup(cal, title, startD, endD, allDay);
    if (dup) {
      const o = calOut(dup); o.ok = true; o.duplicate = true; o.created = false;
      o.note = '같은 일정이 이미 있어요. 새로 만들지 않았어요.'; return o;
    }
  }
  const ev = allDay ? cal.createAllDayEvent(title, startD, endD) : cal.createEvent(title, startD, endD);
  if (b.location !== undefined) ev.setLocation(clip(b.location, 500));
  const desc = b.description !== undefined ? b.description : b.desc;
  if (desc !== undefined) ev.setDescription(clip(desc, 8000));
  const o = calOut(ev); o.ok = true; o.duplicate = false; o.created = true;
  o.note = '등록했어요.'; return o;
}
/**
 * cal_update — id 로 일정의 제목·시간·장소·설명을 고친다(안 보낸 값은 그대로 둔다).
 *   { id, title?, start?, end?, allDay?, location?, description? }
 */
function calUpdate(body) {
  const b = isObj(body) ? body : {};
  const id = clip(b.id, 300).trim();
  if (!id) throw qqErr_('bad_request', '일정 id 가 필요해요.');
  const cal = CalendarApp.getDefaultCalendar();
  const ev = cal.getEventById(id);
  if (!ev) {
    return { ok: false, code: 'event_not_found', error: '그 일정을 찾지 못했어요(이미 지워졌거나 다른 캘린더에 있어요).' };
  }
  // 값은 **먼저 다 검사한 뒤**에 손댄다 — 중간에 실패해 일정이 반쯤 바뀌는 일을 막는다.
  const wantTitle = b.title === undefined ? '' : clip(b.title, 500).trim();
  if (b.title !== undefined && !wantTitle) throw qqErr_('bad_request', '제목이 비어 있어요.');
  const allDay = b.allDay === undefined ? ev.isAllDayEvent() : b.allDay === true;
  const curS = ev.getStartTime(), curE = ev.getEndTime();
  let startD = null, endD = null;
  if (b.start !== undefined && b.start !== null && b.start !== '') {
    const sp = calParse(b.start, '시작');
    startD = allDay ? midnightOf(sp.d) : sp.d;
  }
  if (b.end !== undefined && b.end !== null && b.end !== '') {
    const ep = calParse(b.end, '끝');
    endD = allDay ? addDays(midnightOf(ep.d), 1) : ep.d;
  } else if (startD) {                                 // 시각만 옮기면 길이는 그대로
    if (allDay) endD = addDays(startD, Math.max(1, Math.round((curE.getTime() - curS.getTime()) / 86400000)));
    else endD = new Date(startD.getTime() + Math.max(60000, curE.getTime() - curS.getTime()));
  }
  if (startD && !(endD > startD)) {
    if (allDay) endD = addDays(startD, 1);             // 종일은 하루짜리로
    else throw qqErr_('bad_request', '끝이 시작보다 앞서요.');
  }
  // 종일만 시간 일정으로 바꾸면 몇 시인지 알 수 없다 — 시각을 같이 달라고 먼저 확인한다.
  if (allDay === false && ev.isAllDayEvent() && !startD) {
    throw qqErr_('bad_request', '종일 일정을 시간 일정으로 바꿀 때는 start(시각)도 함께 주세요.');
  }
  if (wantTitle) ev.setTitle(wantTitle);
  if (b.location !== undefined) ev.setLocation(clip(b.location, 500));
  if (b.description !== undefined) ev.setDescription(clip(b.description, 8000));
  if (startD) {
    if (allDay) ev.setAllDayDates(startD, endD);       // 종일(끝 경계는 하루 뒤)
    else ev.setTime(startD, endD);
  } else if (allDay && !ev.isAllDayEvent()) {           // 시간 일정 → 종일(그 날 하루)
    ev.setAllDayDates(midnightOf(curS), addDays(midnightOf(curS), 1));
  }
  const o = calOut(ev); o.ok = true; o.updated = true;
  o.note = '고쳤어요.'; return o;
}

// ── Google Tasks ───────────────────────────────────
function getTaskLists() {
  const res = Tasks.Tasklists.list({ maxResults: 20 });
  return { ok: true, lists: (res.items || []).map(function (l) { return { id: l.id, title: l.title }; }) };
}
function getTasks(listId) {
  const res = Tasks.Tasks.list(listIdOf(listId), { maxResults: 100, showCompleted: true });
  return { ok: true, tasks: (res.items || []).map(function (t) {
    return { id: t.id, title: t.title, notes: t.notes || '', done: t.status === 'completed', due: t.due || '' };
  }) };
}
function addTask(listId, title, notes) {
  const t = clip(title, 1024).trim();
  if (!t) return { ok: false, error: '제목이 비어 있어요.' };
  const task = Tasks.Tasks.insert({ title: t, notes: clip(notes, 8000) }, listIdOf(listId));
  return { ok: true, taskId: task.id };
}
function completeTask(listId, taskId) {
  const lid = listIdOf(listId), tid = idOf(taskId, '할 일');
  const t = Tasks.Tasks.get(lid, tid);
  t.status = t.status === 'completed' ? 'needsAction' : 'completed';
  if (t.status === 'needsAction') delete t.completed;
  Tasks.Tasks.update(t, lid, tid);
  return { ok: true, done: t.status === 'completed' };
}
function deleteTask(listId, taskId) {
  Tasks.Tasks.remove(listIdOf(listId), idOf(taskId, '할 일'));
  return { ok: true };
}

// ── 메모 (개정번호 + 잠금 + 줄어듦 방지 + 백업) ──────────
function cleanMemo(m) {
  if (!isObj(m)) return null;
  const id = clip(m.id, 64).trim();
  if (!id) return null;
  return {
    id: id,
    title: clip(m.title, 200),
    body: clip(m.body, 20000),
    color: MEMO_COLORS.indexOf(m.color) >= 0 ? m.color : 'mc-yellow',
    pinned: m.pinned === true,
    updatedAt: clip(m.updatedAt, 40)
  };
}
function cleanTombs(t) {
  const o = {};
  if (!isObj(t)) return o;
  let n = 0;
  Object.keys(t).forEach(function (k) {
    if (n >= MAX_TOMBS || k === '__proto__' || k.length > 64 || typeof t[k] !== 'string') return;
    o[k] = clip(t[k], 40); n++;
  });
  return o;
}

function readMemoData(file) {
  const txt = file.getBlob().getDataAsString();
  let d;
  try { d = JSON.parse(txt); }
  catch (_) {
    // 비어 있는 새 파일이 아니라면 손상으로 보고 중단 (빈 데이터로 덮어쓰지 않도록)
    if (txt && txt.trim().length > 2) {
      throw new Error('메모 파일을 읽을 수 없어요. 드라이브의 백업 폴더를 확인해주세요.');
    }
    d = {};
  }
  if (!isObj(d)) d = {};
  d.memos      = Array.isArray(d.memos) ? d.memos : [];     // 옛 형식(id 없음)은 그대로 돌려줌
  d.tombstones = isObj(d.tombstones) ? d.tombstones : {};
  d.rev        = Number(d.rev) || 0;
  return d;
}

function loadMemos() {
  const d = readMemoData(getMemoFile());
  return { ok: true, rev: d.rev, memos: d.memos, tombstones: d.tombstones, savedAt: d.savedAt || '' };
}

function saveMemos(body) {
  if (!Array.isArray(body.memos) || body.memos.length > MAX_MEMOS) {
    return { ok: false, error: '메모 목록이 올바르지 않아요.' };
  }
  const memos = [], ids = {};
  for (let i = 0; i < body.memos.length; i++) {
    const c = cleanMemo(body.memos[i]);
    if (!c || Object.prototype.hasOwnProperty.call(ids, c.id)) {
      return { ok: false, error: '메모 형식이 올바르지 않아요.' };
    }
    ids[c.id] = true; memos.push(c);
  }
  const tombs = cleanTombs(body.tombstones);

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: '다른 저장이 진행 중이에요. 잠시 후 다시 시도해주세요.' };
  try {
    const file = getMemoFile();
    const cur = readMemoData(file);
    const force = body.force === true;
    if (!force && Number(body.baseRev) !== cur.rev) {
      return { ok: false, conflict: true, rev: cur.rev, memos: cur.memos, tombstones: cur.tombstones };
    }
    if (!force && cur.memos.length >= 4 && memos.length < cur.memos.length / 2) {
      return { ok: false, error: 'shrink', rev: cur.rev };
    }
    const next = { memos: memos, tombstones: tombs, version: 3, rev: cur.rev + 1, savedAt: new Date().toISOString() };
    const text = JSON.stringify(next);
    if (text.length > MAX_JSON_LEN) return { ok: false, error: '메모가 너무 커요.' };
    backupBefore(file, force);
    file.setContent(text);
    return { ok: true, rev: next.rev, savedAt: next.savedAt };
  } finally {
    lock.releaseLock();
  }
}

// ── 백업 (하루 1회, 14일 보관 / 복원 저장 직전엔 항상) ─
function backupBefore(file, force) {
  const folder = getFolder(BACKUP_SUB, getRoot());
  const now = new Date();
  const day = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  let name;
  if (force) {
    name = '포털_메모_' + day + '_' + Utilities.formatDate(now, TZ, 'HHmmss') + '_복원전.json';
  } else {
    name = '포털_메모_' + day + '.json';
    if (folder.getFilesByName(name).hasNext()) { pruneBackups(folder); return; }
  }
  file.makeCopy(name, folder);
  pruneBackups(folder);
}
function pruneBackups(folder) {
  const limit = Date.now() - KEEP_DAYS * 86400000;
  const it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.getDateCreated().getTime() < limit) f.setTrashed(true);
  }
}

// ── 드라이브 유틸 ───────────────────────────────────
function getRoot() { return getFolder(PORTAL_FOLDER, null); }
function getFolder(name, parent) {
  const it = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}
function getMemoFile() {
  const root = getRoot();
  const files = root.getFilesByName(MEMO_FILE);
  if (files.hasNext()) return files.next();
  return root.createFile(MEMO_FILE,
    JSON.stringify({ memos: [], tombstones: {}, version: 3, rev: 0 }), MimeType.PLAIN_TEXT);
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ═══════════════════════════════════════════════════════════════
// 관제 상태등 (읽기 전용) — 포털 상단의 배지 3개가 이걸 부른다
//
//   ① 노트북 응답   : HEARTBEAT_FILE_ID 가 있으면 그 파일의 updated_at.
//                     없으면 '알 수 없음(unknown)' — 시트 활동 시각은 '오더를 넣었다'는
//                     흔적일 뿐 노트북이 살아 있다는 뜻이 아니라서 초록불로 쓰지 않는다
//                     (2026-11-18 실전점검: 피클이 오더만 넣어도 '방금' 초록이 되던 거짓 안심 제거)
//   ② 밀린 명령     : Command_Queue 의 PENDING · WAITING_APPROVAL · TIMEOUT_REVIEW 수
//   ③ 토스 동기화   : 드라이브 가계부/가계부_주식스냅샷.json 의 최신 날짜
//
//  · 시트 ID · 파일 ID 는 스크립트 속성에만 둔다(이 저장소는 공개다) — 코드·문서·테스트에 넣지 않는다.
//    QUEUE_SHEET_ID     : Command_Queue 시트가 있는 스프레드시트 ID (필수)
//    HEARTBEAT_FILE_ID  : (선택) heartbeat.json 을 드라이브에 올려 둔 경우 그 파일 ID
//  · 무엇을 못 읽어도 예외를 던지지 않는다 — 화면은 state:'unknown' → '미연결 (세팅 대기)'.
//  · 돌려주는 값에 시트·파일 ID 는 없다(상태와 숫자뿐).
//  · 쓰기가 없다: 시트·드라이브를 읽기만 한다. 5분 캐시는 화면(localStorage)이 담당.
// ═══════════════════════════════════════════════════════════════
const QS_PROP_SHEET = 'QUEUE_SHEET_ID';
const QS_PROP_HEARTBEAT = 'HEARTBEAT_FILE_ID';
const QS_TAB = 'Command_Queue';
const QS_TOSS_FOLDER = '가계부';
const QS_TOSS_FILE = '가계부_주식스냅샷.json';
const AS_FILE = '포털_에이전트상태.json';      // 🤖 피클이 직접 덮어쓰는 상태 파일(드라이브 김성래포털)
const AS_MAX_TASKS = 12;
const AS_MAX_TEXT = 160;
const QS_HB_OK_MIN = 5;                  // 5분 이내 = 초록
const QS_HB_WARN_MIN = 60;               // 5분~1시간 = 노랑, 그 뒤는 빨강
const QS_PENDING_LATE_MIN = 15;           // 15분 넘게 PENDING 이면 빨강
const QS_TOSS_OK_DAYS = 1;               // 하루 이내 = 초록
const QS_TOSS_WARN_DAYS = 3;             // 2~3일(주말 감안) = 노랑, 4일+ = 빨강
const QS_MAX_ROWS = 3000;                // 아주 긴 시트는 아래(최근)부터 이만큼만

function queueStatus() {
  const props = PropertiesService.getScriptProperties();
  const res = {
    ok: true, connected: false, at: new Date().toISOString(),
    config: { queue: false, heartbeat: false, toss: false },
    heartbeat: { state: 'unknown' }, queue: { state: 'unknown' }, toss: { state: 'unknown' }
  };
  const sheetId = clip(props.getProperty(QS_PROP_SHEET), 200).trim();
  const hbFileId = clip(props.getProperty(QS_PROP_HEARTBEAT), 200).trim();
  let lastQueueAt = '';

  if (sheetId) {
    res.config.queue = true;
    try {
      const q = queueSheetStatus_(sheetId);
      res.queue = q.summary; lastQueueAt = q.lastActivityAt || '';
    } catch (err) {
      Logger.log('queue_status: 시트를 읽지 못했어요 — ' + String((err && err.message) || err));
      res.queue = { state: 'unknown', error: '시트를 읽지 못했어요' };
    }
  }

  if (hbFileId) {
    res.config.heartbeat = true;
    try { res.heartbeat = heartbeatStatus_(hbFileId); }
    catch (err) {
      Logger.log('queue_status: 하트비트 파일을 읽지 못했어요 — ' + String((err && err.message) || err));
      res.heartbeat = { state: 'unknown', error: '하트비트 파일을 읽지 못했어요' };
    }
  } else {
    // ① 노트북이 폴링 때 남기는 Agent_Status 1행 — 2026-11-19부터 이게 1순위다.
    //    파일을 따로 올릴 필요도, 노트북에 드라이브 권한도 필요 없다(폴링 자체가 생존 신호).
    let nb = null;
    if (sheetId) { try { nb = notebookBeat_(sheetId); } catch (err) { nb = null; } }
    if (nb && isFinite(nb.min)) {
      const st = heartAge_(nb.at, 'agent_status');
      res.heartbeat = {
        state: st.state, source: 'agent_status', approx: false, min: nb.min, at: nb.at,
        agent: nb.agent, busy: nb.busy, order_id: nb.order_id, version: nb.version
      };
    } else {
      // ② 그것도 없으면 '알 수 없다'고 정직하게 답한다.
      //    시트 활동 시각은 참고값(min·at)으로만 실어 보내고 state 는 unknown 으로 둔다.
      const h = lastQueueAt ? heartAge_(lastQueueAt, 'sheet') : null;
      res.heartbeat = { state: 'unknown', source: 'sheet', approx: true, reason: 'no_heartbeat' };
      if (h && isFinite(h.min)) { res.heartbeat.min = h.min; res.heartbeat.at = h.at; }
    }
  }

  try {
    res.toss = tossSyncStatus_();
    if (res.toss.state !== 'unknown') res.config.toss = true;
  } catch (err) {
    Logger.log('queue_status: 토스 스냅샷을 읽지 못했어요 — ' + String((err && err.message) || err));
    res.toss = { state: 'unknown', error: '토스 스냅샷을 읽지 못했어요' };
  }

  res.connected = !!(res.config.queue || res.config.heartbeat || res.config.toss);
  return res;
}

/** 시트의 숫자/날짜 칸 → ms (Date 칸·문자열 둘 다) */
function qsCellMs_(v) {
  if (v instanceof Date) return v.getTime();
  const t = Date.parse(String(v == null ? '' : v));
  return isFinite(t) ? t : 0;
}

function queueSheetStatus_(sheetId) {
  const ss = SpreadsheetApp.openById(sheetId);
  const sh = ss.getSheetByName(QS_TAB);
  if (!sh) return { summary: { state: 'unknown', error: 'Command_Queue 탭이 없어요' }, lastActivityAt: '' };
  const values = sh.getDataRange().getValues();
  const empty = { state: 'ok', pending: 0, waiting: 0, timeout: 0, oldest_min: null };
  if (!values || values.length < 2) return { summary: empty, lastActivityAt: '' };
  const head = values[0].map(function (v) { return String(v == null ? '' : v).trim(); });
  const at = function (name) { return head.indexOf(name); };
  const iStatus = at('status'), iCreated = at('created_at'), iClaimed = at('claimed_at'), iFinished = at('finished_at');
  const iBeat = at('beat_at'), iStarted = at('started_at'), iPayload = at('payload');
  if (iStatus < 0) return { summary: { state: 'unknown', error: 'status 칸을 찾지 못했어요' }, lastActivityAt: '' };

  let pending = 0, waiting = 0, timeout = 0, review = 0, oldest = 0, last = 0;
  const start = Math.max(1, values.length - QS_MAX_ROWS);
  for (let r = start; r < values.length; r++) {
    const row = values[r];
    if (!row) continue;
    const st = String(row[iStatus] == null ? '' : row[iStatus]).trim().toUpperCase();
    if (!st) continue;
    const created = iCreated >= 0 ? qsCellMs_(row[iCreated]) : 0;
    if (st === 'PENDING') {
      // 포털(사람) 앞 대화는 아무도 실행하지 않는다 — 대기 건수·가장 오래된 대기에서 뺀다(2026-11-25)
      if (iPayload >= 0 && qqPortalChatRaw_(row[iPayload])) continue;
      pending++;
      if (created && (!oldest || created < oldest)) oldest = created;
    } else if (st === 'WAITING_APPROVAL') waiting++;
    else if (st === 'TIMEOUT_REVIEW') timeout++;
    else if (st === 'REVIEW_NEEDED') review++;
    last = Math.max(last,
      created,
      iClaimed >= 0 ? qsCellMs_(row[iClaimed]) : 0,
      iStarted >= 0 ? qsCellMs_(row[iStarted]) : 0,
      iBeat >= 0 ? qsCellMs_(row[iBeat]) : 0,
      iFinished >= 0 ? qsCellMs_(row[iFinished]) : 0);
  }

  const oldestMin = oldest ? Math.max(0, Math.round((Date.now() - oldest) / 60000)) : null;
  let state = 'ok';
  if (timeout >= 1) state = 'bad';
  else if (oldestMin !== null && oldestMin >= QS_PENDING_LATE_MIN) state = 'bad';
  else if (pending >= 2 || waiting >= 1) state = 'warn';
  return {
    summary: { state: state, pending: pending, waiting: waiting, timeout: timeout, review: review, oldest_min: oldestMin },
    lastActivityAt: last ? new Date(last).toISOString() : ''
  };
}

/** 마지막 응답 시각 → 신호등(드라이브 하트비트 파일 전용). 시트 시각은 위 queueStatus 가 unknown 으로 처리한다. */
function heartAge_(iso, source) {
  const t = Date.parse(String(iso || ''));
  if (!isFinite(t)) return { state: 'unknown', source: source };
  const min = Math.max(0, Math.round((Date.now() - t) / 60000));
  let state = 'bad';
  if (min <= QS_HB_OK_MIN) state = 'ok';
  else if (min <= QS_HB_WARN_MIN) state = 'warn';
  if (source === 'sheet' && state === 'bad') state = 'warn';   // 시트 시각은 '마지막 작업'일 뿐이에요
  return { state: state, at: new Date(t).toISOString(), min: min, source: source, approx: source === 'sheet' };
}

/**
 * 노트북 생존 신호 — Command_Queue 와 같은 스프레드시트의 `Agent_Status` 탭 1행.
 *  (updated_at, agent, state, order_id, script_version) — CommandQueue.gs 가 poll 응답 때 제자리 갱신한다.
 *  없거나 깨졌으면 null. 읽기만 한다.
 */
function notebookBeat_(sheetId) {
  const ss = SpreadsheetApp.openById(sheetId);
  const sh = ss.getSheetByName('Agent_Status');
  if (!sh || sh.getLastRow() < 2) return null;
  const v = sh.getRange(2, 1, 1, 5).getValues()[0] || [];
  const at = String(v[0] || '');
  const t = Date.parse(at);
  if (!isFinite(t)) return null;
  return {
    at: new Date(t).toISOString(),
    min: Math.max(0, Math.round((Date.now() - t) / 60000)),
    agent: clip(v[1], 24), state: clip(v[2], 12), busy: String(v[2] || '') === 'busy',
    order_id: clip(v[3], 40), version: clip(v[4], 40)
  };
}

function heartbeatStatus_(fileId) {
  const f = DriveApp.getFileById(fileId);
  let d;
  try { d = JSON.parse(f.getBlob().getDataAsString()); }
  catch (_) { return { state: 'unknown', source: 'drive', error: '하트비트 파일을 읽을 수 없어요' }; }
  const res = heartAge_((d && (d.updated_at || d.last_poll_at)) || '', 'drive');
  // 노트북 데몬이 "지금 무엇을 돌리는지"를 하트비트에 실어 보냅니다(SSH 없이도 보이게).
  // 값이 없거나 예전 형식이면 그 칸만 비워요(상태·신호등은 그대로).
  try {
    const cur = d && d.current;
    res.current = clip(typeof cur === 'string' ? cur : (cur && cur.id) || '', 40);
    res.current_type = clip(d && d.current_type, 20);
    res.daemon = clip(d && d.state, 16);
    res.processed = qqInt_(d && d.processed, 0, 1000000, 0);
    res.polls = qqInt_(d && d.polls, 0, 100000000, 0);
    res.started_at = clip(d && d.started_at, 40);
    res.version = clip(d && d.version, 20);
  } catch (_) { /* 넘겨주는 칸이 없어도 신호등은 살립니다 */ }
  return res;
}

/** 가계부 폴더의 토스 스냅샷 파일에서 마지막 동기화 날짜를 읽는다 (없으면 unknown) */
function tossSyncStatus_() {
  const folders = DriveApp.getFoldersByName(QS_TOSS_FOLDER);
  if (!folders.hasNext()) return { state: 'unknown' };
  const files = folders.next().getFilesByName(QS_TOSS_FILE);
  if (!files.hasNext()) return { state: 'unknown' };
  const file = files.next();
  let d = null;
  try { d = JSON.parse(file.getBlob().getDataAsString()); } catch (_) {}
  const latest = (d && isObj(d.latest)) ? d.latest : null;
  let date = clip(latest && latest.date, 10).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const stamp = file.getLastUpdated ? file.getLastUpdated() : null;   // 날짜가 없으면 파일 수정 시각
    date = stamp ? Utilities.formatDate(stamp, TZ, 'yyyy-MM-dd') : '';
  }
  if (!date) return { state: 'unknown' };
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const days = Math.max(0, Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 86400000));
  let state = 'bad';
  if (days <= QS_TOSS_OK_DAYS) state = 'ok';
  else if (days <= QS_TOSS_WARN_DAYS) state = 'warn';
  return { state: state, date: date, days: days, at: clip(latest && latest.at, 40) };
}

// ═══════════════════════════════════════════════════════════════
// 🤖 피클(총괄 AI) 작업 상태 — 드라이브 김성래포털/포털_에이전트상태.json
//
//  피클은 일을 시작할 때·끝낼 때 이 파일을 통째로 덮어씁니다(가벼운 JSON 한 장).
//  포털은 그걸 읽어서 "피클이 지금 무엇을 하는지 · 무엇을 했는지"를 보여줍니다.
//
//   { "version": 1, "updated_at": "2026-11-17T10:40:00+09:00",
//     "agent": { "state": "working|idle", "task": "...", "project": "portal", "started_at": "...", "id": "..." },
//     "tasks": [ { "id":"...", "project":"portal", "title":"...", "state":"working|done|failed",
//               "started_at":"...", "ended_at":"...", "result":"..." } ] }
//
//  · 읽기 전용 — 폴더·파일을 만들지 않는다(없으면 안내만).
//  · 이름·전화·주민번호·키 모양은 내보내기 직전에 가립니다(qqMask_).
//  · 30분 넘게 갱신이 없으면 state 를 stale 로 알려 화면이 "응답 없음"을 보여준다.
// ═══════════════════════════════════════════════════════════════
const AS_STALE_MIN = 30;
function agentStatus() {
  const res = { ok: true, at: new Date().toISOString(), connected: false, updated_at: '', agent: null, tasks: [], note: '' };
  let f = null;
  try {
    const folders = DriveApp.getFoldersByName(PORTAL_FOLDER);
    if (!folders.hasNext()) { res.note = '포털 폴더가 아직 없어요'; return res; }
    const files = folders.next().getFilesByName(AS_FILE);
    if (!files.hasNext()) { res.note = '아직 피클 기록이 없어요'; return res; }
    f = files.next();
    let d = null;
    try { d = JSON.parse(f.getBlob().getDataAsString()); } catch (_) { d = null; }
    if (!isObj(d)) { res.note = '상태 파일을 읽을 수 없어요'; return res; }
    res.connected = true;
    res.updated_at = clip(d.updated_at, 40);
    const upMs = Date.parse(res.updated_at);
    res.min = isFinite(upMs) ? Math.max(0, Math.round((Date.now() - upMs) / 60000)) : null;
    res.stale = res.min !== null && res.min >= AS_STALE_MIN;
    const a = d.agent;
    if (isObj(a)) {
      res.agent = {
        state: clip(a.state, 16), task: qqMask_(a.task, AS_MAX_TEXT), project: clip(a.project, 24),
        started_at: clip(a.started_at, 40), id: clip(a.id, 40),
        // 진행 중인데 30분 넘게 소식이 없으면 멈춘 것 같다고 알려줘요
        stale: res.stale && String(a.state || '').toLowerCase() === 'working'
      };
    }
    const list = Array.isArray(d.tasks) ? d.tasks.slice(0, AS_MAX_TASKS) : [];
    res.tasks = list.map(function (t) {
      const o = isObj(t) ? t : {};
      return {
        id: clip(o.id, 40), project: clip(o.project, 24),
        title: qqMask_(o.title, AS_MAX_TEXT), state: clip(o.state, 12),
        started_at: clip(o.started_at, 40), ended_at: clip(o.ended_at, 40),
        result: qqMask_(o.result, AS_MAX_TEXT)
      };
    });
    res.tasks = res.tasks.slice(0, 40);
    // ⌨️ 기기 상태 비트 — 노트북 '직접(free)'·회사 PC. 있으면 블록으로 함께 준다(없거나 깨져도 예외 없이)
    const bDirect = agentBeatRead_('direct'); if (bDirect) res.direct = bDirect;
    const bPc = agentBeatRead_('pc'); if (bPc) res.pc = bPc;
    const bPi1 = agentBeatRead_('pi1'); if (bPi1) res.pi1 = bPi1;
    const bPi2 = agentBeatRead_('pi2'); if (bPi2) res.pi2 = bPi2;
    res.beat_targets = AB_TARGETS.slice(0);      // 예전 배포와 구분(화면이 재배포 안내를 고를 때 씀)
  } catch (err) {
    Logger.log('agent_status: ' + String((err && err.message) || err));
    res.note = '상태 파일을 읽지 못했어요';
  }
  return res;
}

// ═══════════════════════════════════════════════════════════════
// 📊 비서 사용량 (2026-11-25) — 남은 % 를 적어 두는 작은 장부
//
//  · 화면은 이 기기(localStorage)에 먼저 저장하고, 서버가 알면 여기에도 남긴다(토큰 0원).
//  · 파일: 드라이브 김성래포털/포털_비서사용량.json = {v, updated_at, items:{pi1:{pct,at}, …}}
//  · 칸은 정해진 비서만(US_IDS). pct 는 0~100, at 은 그 값이 사실이던 시각(ISO).
//    같은 비서를 여러 기기에서 넣으면 at 이 더 최근인 쪽이 이긴다(merge).
//  · 비밀번호·고객정보 같은 건 여기에 들어오지 않는다(숫자·시각·짧은 메모뿐).
//  · 2026-11-25(v27): 외부 비서가 **자기 줄만** 보고할 수 있게 열었다.
//    `{action:'usage_report', key, id:'cue', pct:42, note:'리서치 대기'}` 한 번이면 cue 줄만 바뀐다(부분 갱신).
//    `pct` 대신 `remain`(+`total`)도 받는다. `note`·`status` 는 보낸 칸만 바꾸고, 빈 문자열이면 지운다.
// ═══════════════════════════════════════════════════════════════
const US_FILE = '포털_비서사용량.json';
const US_IDS = ['pi1', 'pi2', 'cue', 'vooy', 'keyring', 'claude', 'agy', 'freellmapi', 'pc'];
// 화면에서 추가한 비서(부이·큐 등)도 같은 규칙이면 저장한다 — GAS 재배포 없이 늘어난다.
const US_ID_RE = /^[a-z0-9][a-z0-9_-]{0,11}$/;
function usIdOk_(id) { return US_IDS.indexOf(id) >= 0 || US_ID_RE.test(id); }
const US_MAX = 24;                       // 부계정 비서까지 늘어나도 담기게
const US_NOTE_MAX = 40;

/** 파일을 읽어 {items:{id:{pct,at,note?,status?}}} 로. 없거나 깨졌으면 빈 장부. */
function usageRead_() {
  const out = { v: 1, updated_at: '', items: {} };
  try {
    const fo = DriveApp.getFoldersByName(PORTAL_FOLDER);
    if (!fo.hasNext()) return out;
    const it = fo.next().getFilesByName(US_FILE);
    if (!it.hasNext()) return out;
    const d = JSON.parse(it.next().getBlob().getDataAsString());
    if (!isObj(d)) return out;
    out.updated_at = clip(d.updated_at, 40);
    const items = isObj(d.items) ? d.items : {};
    Object.keys(items).forEach(function (k) {
      if (!usIdOk_(k) || !isObj(items[k])) return;
      const pct = Number(items[k].pct);
      if (!isFinite(pct) || pct < 0 || pct > 100) return;
      const rec = { pct: Math.round(pct * 10) / 10, at: clip(items[k].at, 40) };
      const note = clip(items[k].note, US_NOTE_MAX);
      if (note) rec.note = note;
      const st = clip(items[k].status, 12);
      if (st) rec.status = st;
      out.items[k] = rec;
    });
  } catch (err) {
    Logger.log('usage_get: ' + String((err && err.message) || err));
  }
  return out;
}

/** 저장 모양 → 화면 모양(빈 note·status 는 넣지 않는다) */
function usPublic_(items) {
  return Object.keys(items).map(function (id) {
    const x = items[id];
    const o = { id: id, pct: x.pct, at: x.at };
    if (x.note) o.note = x.note;
    if (x.status) o.status = x.status;
    return o;
  });
}

/** 화면이 쓰는 모양 — {items:[{id,pct,at,note?,status?}], at, reported} */
function usageGet() {
  const d = usageRead_();
  const items = usPublic_(d.items);
  return { ok: true, at: d.updated_at || '', items: items, reported: items.length, ids: qqWithRoster_(US_IDS), duties: agentDuties_() };
}

/**
 * 들어온 한 칸을 검사해 저장 모양으로. note·status 는 **보내지 않으면 null**(이전 값 유지).
 *  · pct 가 없고 remain 이 있으면 그걸 남은 %로 본다(remain+total 이면 비율로 환산).
 */
function usItemOf_(x, now) {
  if (!isObj(x)) return null;
  const id = String(x.id || '').trim().toLowerCase();
  if (!usIdOk_(id)) throw qqErr_('bad_request', '모르는 비서예요: ' + clip(id, 20));
  let pct = Number(x.pct);
  if ((!isFinite(pct) || x.pct === undefined || x.pct === null || x.pct === '') &&
      x.remain !== undefined && x.remain !== null && x.remain !== '') {
    const remain = Number(x.remain);
    const total = Number(x.total);
    pct = (isFinite(total) && total > 0) ? (remain / total) * 100 : remain;
  }
  if (!isFinite(pct) || pct < 0 || pct > 100) throw qqErr_('bad_request', 'pct 는 0~100 사이 숫자여야 해요.');
  const at = String(x.at || '').trim();
  const out = {
    id: id, pct: Math.round(pct * 10) / 10,
    at: isFinite(Date.parse(at)) ? clip(at, 40) : now,
    note: null, status: null
  };
  if (x.note !== undefined && x.note !== null) out.note = clip(String(x.note).replace(/\s+/g, ' ').trim(), US_NOTE_MAX);
  if (x.status !== undefined && x.status !== null) out.status = clip(String(x.status).trim().toLowerCase(), 12);
  return out;
}

/** 남은 % 를 기록한다 — 같은 비서는 at 이 더 최근인 값만 덮어쓴다(다른 비서 줄은 그대로). */
function usageSet_(body) {
  const b = isObj(body) ? body : {};
  // items[] 로 여러 비서를 한 번에(화면), 또는 id 하나만(외부 비서의 자기 보고)
  const list = Array.isArray(b.items) ? b.items : (b.id ? [b] : []);
  if (!list.length) throw qqErr_('bad_request', 'items 가 필요해요.');
  const now = new Date().toISOString();
  const incoming = {};
  list.slice(0, US_MAX).forEach(function (x) {
    const it = usItemOf_(x, now);
    if (it) incoming[it.id] = it;
  });
  if (!Object.keys(incoming).length) throw qqErr_('bad_request', 'items 가 필요해요.');
  const saved_ = qqLock_(function () {
    const cur = usageRead_();
    let saved = 0;
    Object.keys(incoming).forEach(function (id) {
      const old = cur.items[id];
      const oldAt = old ? (Date.parse(old.at) || 0) : 0;
      const newAt = Date.parse(incoming[id].at) || 0;
      if (old && newAt < oldAt) return;          // 더 오래된 보고는 무시
      const rec = { pct: incoming[id].pct, at: incoming[id].at };
      const note = incoming[id].note === null ? ((old && old.note) || '') : incoming[id].note;
      const st = incoming[id].status === null ? ((old && old.status) || '') : incoming[id].status;
      if (note) rec.note = note;
      if (st) rec.status = st;
      cur.items[id] = rec; saved++;
    });
    const fo = DriveApp.getFoldersByName(PORTAL_FOLDER);
    const folder = fo.hasNext() ? fo.next() : DriveApp.createFolder(PORTAL_FOLDER);
    const js = JSON.stringify({ v: 1, updated_at: now, items: cur.items });
    const it = folder.getFilesByName(US_FILE);
    if (it.hasNext()) it.next().setContent(js); else folder.createFile(US_FILE, js, 'application/json');
    return { ok: true, at: now, saved: saved, ids: US_IDS.slice(), items: usPublic_(cur.items) };
  });
  qqTeamDrop_();                                  // 한도 소진 여부가 바뀔 수 있다 — 팀 현황·지금 총괄을 새로 계산
  return saved_;
}

// ═══════════════════════════════════════════════════════════════
// 📡 현황판 (2026-12-15, 사용자 "AI 한도랑 플래너북 서버를 한곳에서 보고 싶어") — /board/ 화면
//
//  · 노트북 수집기(hub-agent lib/status_board.js)가 15분마다 board_push 로 올린다.
//  · 플래너북 접속은 **서버가 직접** 확인한다 — 노트북이 꺼져 있어도 본다(화면을 열 때, 5분 캐시).
//  · 파일: 드라이브 김성래포털/포털_현황판.json (비공개). 읽기는 관리자만(SESSION_SCOPE owner).
//  · 모르는 값은 state:'unknown' 그대로 둔다 — 서버도 숫자를 만들지 않는다.
//  · 받은 값은 아는 칸만 골라 담는다(모르는 칸은 버린다). 링크는 github.com 만.
// ═══════════════════════════════════════════════════════════════
const BD_FILE = '포털_현황판.json';
const BD_NOTE_FILE = '포털_현황판_할일.json';   // 사람이 고친 할 일 — 수집기 보고와 파일을 나눠 서로 덮어쓰지 않게
const BD_SITES = [
  { id: 'app', name: '설계사 앱', url: 'https://app.plannerbook.kr/login' },
  { id: 'server', name: '서버·DB', url: 'https://app.plannerbook.kr/api/health', health: true },   // {status, db} 를 공개로 준다
  { id: 'landing', name: '소개 페이지', url: 'https://plannerbook.kr/' },
  { id: 'admin', name: '판매자 앱', url: 'https://admin.plannerbook.kr/' }
];
const BD_SITE_CACHE = 'board_sites_v1';
const BD_SITE_SEC = 300;

function bdNum_(v, min, max) {
  if (typeof v !== 'number' || !isFinite(v) || v < min || v > max) return null;
  return v;
}
function bdTime_(v) { const t = Date.parse(String(v || '')); return isFinite(t) ? new Date(t).toISOString() : null; }
function bdList_(v, max, fn) { return Array.isArray(v) ? v.slice(0, max).filter(isObj).map(fn) : null; }
function bdUnknown_(x) { return { state: 'unknown', note: clip(x && x.note, 60) }; }
function bdRun_(x) {
  const url = String(x.url || '');
  return { title: qqMask_(x.title, 80), status: clip(x.status, 20), conclusion: clip(x.conclusion, 20), manual: x.manual === true,
    at: bdTime_(x.at), done_at: bdTime_(x.done_at), url: /^https:\/\/github\.com\/[\w./-]+$/.test(url) ? clip(url, 200) : '' };
}
/** 노트북이 보낸 것 → 저장 모양. 아는 칸만 담는다. */
function bdClean_(b) {
  const out = { v: 1, at: bdTime_(b.at) || new Date().toISOString(), every_min: bdNum_(b.every_min, 1, 1440) || 15 };
  out.ai = (bdList_(b.ai, 8, function (x) {
    const o = { id: clip(x.id, 24), name: clip(x.name, 30) };
    const w = x.state === 'ok' ? bdList_(x.windows, 10, function (y) {
      return { window: y.window === '5h' ? '5h' : 'week', label: clip(y.label, 30), used: bdNum_(y.used, 0, 100), reset_at: bdTime_(y.reset_at) };
    }).filter(function (y) { return y.used !== null; }) : [];
    return Object.assign(o, w.length ? { state: 'ok', windows: w } : bdUnknown_(x));
  }) || []);
  const f = isObj(b.freellm) ? b.freellm : {};
  out.freellm = f.state !== 'ok' ? bdUnknown_(f) : {
    state: 'ok', requests_today: bdNum_(f.requests_today, 0, 1e9), success_today: bdNum_(f.success_today, 0, 1e9), errors_today: bdNum_(f.errors_today, 0, 1e9),
    keys_enabled: bdNum_(f.keys_enabled, 0, 1e5), keys_healthy: bdNum_(f.keys_healthy, 0, 1e5),
    quotas: bdList_(f.quotas, 12, function (q) {
      return { platform: clip(q.platform, 24), metric: clip(q.metric, 16), limit: bdNum_(q.limit, 0, 1e15), remaining: bdNum_(q.remaining, 0, 1e15),
        reset_at: bdTime_(q.reset_at), seen_at: bdTime_(q.seen_at) };
    }) || []
  };
  const p = isObj(b.planner) ? b.planner : {};
  out.planner = p.state !== 'ok' ? bdUnknown_(p) : {
    state: 'ok',
    runners: bdList_(p.runners, 10, function (r) { return { name: clip(r.name, 40), online: r.online === true, busy: r.busy === true }; }),
    ci: bdList_(p.ci, 5, bdRun_), deploys: bdList_(p.deploys, 5, bdRun_)
  };
  out.projects = bdProjects_(b.projects);
  out.users = bdUsers_(isObj(b.users) ? b.users : {});
  const l = isObj(b.laptop) ? b.laptop : {};
  out.laptop = l.state !== 'ok' ? bdUnknown_(l) : { state: 'ok', disk_free_gb: bdNum_(l.disk_free_gb, 0, 1e6), disk_total_gb: bdNum_(l.disk_total_gb, 0, 1e6) };
  return out;
}
/** 플래너북 사용자 합계 — 숫자 칸만. 이름·메일이 섞여 와도 담지 않는다. */
const BD_USER_KEYS = { users: ['total', 'newToday', 'newWeek', 'loginWeek', 'active', 'trial', 'expired', 'blocked'], funnelWeek: ['click', 'login', 'signup'], aiMonth: ['calls', 'failed', 'costUsd'] };
function bdUsers_(x) {
  if (x.state !== 'ok') return bdUnknown_(x);
  const out = { state: 'ok', at: bdTime_(x.at) };
  Object.keys(BD_USER_KEYS).forEach(function (g) {
    const src = isObj(x[g]) ? x[g] : {};
    out[g] = {};
    BD_USER_KEYS[g].forEach(function (k) { out[g][k] = bdNum_(src[k], 0, 1e9); });
  });
  return out;
}
function bdLines_(v) {
  return (Array.isArray(v) ? v : []).slice(0, 20).map(function (x) { return qqMask_(String(x == null ? '' : x).replace(/\s+/g, ' ').trim(), 200); }).filter(Boolean);
}
function bdProjects_(v) {
  const link = function (u) { u = String(u || ''); return /^https:\/\/github\.com\/[\w./-]+$/.test(u) ? clip(u, 200) : ''; };
  const pr = function (x) { return { n: bdNum_(x.n, 0, 1e9), title: qqMask_(x.title, 100), url: link(x.url), at: bdTime_(x.at) }; };
  return (bdList_(v, 20, function (p) {
    if (!/^[a-z0-9-]{1,30}$/.test(String(p.id || ''))) return null;
    const d = isObj(p.draft) ? p.draft : {};
    const o = { id: p.id, name: clip(p.name, 30), draft: { next: bdLines_(d.next), blocked: bdLines_(d.blocked) } };
    if (p.state !== 'ok') return Object.assign(o, bdUnknown_(p));
    return Object.assign(o, {
      state: 'ok', pr_count: bdNum_(p.pr_count, 0, 1e5), week: bdNum_(p.week, 0, 1e5),
      prs: bdList_(p.prs, 5, function (x) { return Object.assign(pr(x), { draft: typeof x.draft === 'boolean' ? x.draft : null }); }) || [],
      done: bdList_(p.done, 20, pr),                       // 최근 30일에 합쳐진 PR. 예전 수집기는 안 보낸다(null = 확인 안 됨)
      done_week: bdNum_(p.done_week, 0, 1e5),
      last: isObj(p.last) ? { title: qqMask_(p.last.title, 100), url: link(p.last.url), at: bdTime_(p.last.at) } : null
    });
  }) || []).filter(Boolean);
}
function bdRead_(name) {
  const fo = DriveApp.getFoldersByName(PORTAL_FOLDER);
  const it = fo.hasNext() ? fo.next().getFilesByName(name) : null;
  if (!it || !it.hasNext()) return null;
  const v = JSON.parse(it.next().getBlob().getDataAsString());
  return isObj(v) ? v : null;
}
function bdWrite_(name, value) {
  const fo = DriveApp.getFoldersByName(PORTAL_FOLDER);
  const folder = fo.hasNext() ? fo.next() : DriveApp.createFolder(PORTAL_FOLDER);
  const it = folder.getFilesByName(name);
  const js = JSON.stringify(value);
  if (it.hasNext()) it.next().setContent(js); else folder.createFile(name, js, 'application/json');
}
function bdNotes_() { try { return bdRead_(BD_NOTE_FILE) || {}; } catch (_) { return {}; } }
/** 할 일 고치기 — {id, next:[{t,done}], blocked:[글], base: 내가 본 저장 시각}. 다른 기기에서 먼저 고쳤으면 덮지 않는다. */
function boardNote_(body) {
  const id = String((body && body.id) || '');
  if (!/^[a-z0-9-]{1,30}$/.test(id) || !Array.isArray(body.next) || !Array.isArray(body.blocked)) throw qqErr_('bad_request', '프로젝트와 할 일이 필요해요.');
  const sent = body.next.filter(isObj).slice(0, 80).map(function (x) { return { t: bdLines_([x.t])[0] || '', done: x.done === true }; }).filter(function (x) { return x.t; });
  return qqLock_(function () {
    const all = bdRead_(BD_NOTE_FILE) || {};      // 읽기에 실패하면 던진다 — 빈 값으로 덮어쓰지 않게
    const cur = isObj(all[id]) ? all[id] : null;
    if (String((cur && cur.at) || '') !== String(body.base || '')) throw qqErr_('conflict', '다른 기기에서 먼저 고쳤어요. 새로고침한 뒤 다시 해 주세요.');
    if (!cur && Object.keys(all).length >= 40) throw qqErr_('bad_request', '프로젝트가 너무 많아요.');
    const note = bdNoteOf_(sent, bdLines_(body.blocked), cur);
    all[id] = note;
    bdWrite_(BD_NOTE_FILE, all);
    return { ok: true, note: note };
  });
}
/** 할 일 한 벌 — 남은 일 30개 + 끝난 일 30개(최근 것부터). 끝낸 시각은 처음 체크한 때로 남긴다. */
function bdNoteOf_(list, blocked, cur) {
  const now = new Date().toISOString(), was = {};
  ((cur && cur.next) || []).forEach(function (x) { if (x.done) was['t:' + x.t] = x.done_at || ''; });
  const open = list.filter(function (x) { return !x.done; }).slice(0, 30).map(function (x) { return { t: x.t, done: false }; });
  const done = list.filter(function (x) { return x.done; }).map(function (x) {
    const k = 't:' + x.t;
    return { t: x.t, done: true, done_at: Object.prototype.hasOwnProperty.call(was, k) ? was[k] : now };   // 예전 기록은 시각을 모른다 — 지어내지 않는다
  }).sort(function (a, b) { return a.done_at < b.done_at ? 1 : a.done_at > b.done_at ? -1 : 0; }).slice(0, 30);
  return { next: open.concat(done), blocked: blocked, at: now };
}

// ── 📣 프로젝트 소식·아이디어 (2026-12-27, 사용자 "서로 업무 공유하고 기획하고 개선할 수 있게") ──
//  · 비서와 사람이 한 줄씩 남긴다. 작성자는 열쇠가 정한다(agentPin_). 파일: 포털_현황판_소식.json = {프로젝트 id: [줄]}
//  · 비서는 남기기만 한다 — 할 일로 옮기기·지우기는 사람만(board_news_act).
//  · 소식은 프로젝트마다 최근 40줄만. 아이디어는 저절로 지우지 않는다(40개가 차면 거절).
const BD_NEWS_FILE = '포털_현황판_소식.json';
const BD_NEWS_KINDS = ['done', 'doing', 'blocked', 'note', 'idea'];
const BD_NEWS_MAX = 40;
const BD_PROJECT_RE = {
  plannermate: /플래너북|플래너메이트|plannerbook|plannermate/i, portal: /포털|회의실|현황판/,
  'hub-agent': /hub-agent|노트북 일꾼/i, smartstore: /묘한살림|스마트스토어|smartstore/i,
  'content-hub': /콘텐츠 ?허브|content-hub/i, gaegyebu: /가계부|gaegyebu/i
};
/** id 나 이름·제목 → 지금 현황판에 있는 프로젝트. 하나로 좁혀지지 않으면 null(짐작하지 않는다). */
function bdProjectOf_(v, board) {
  const list = (board && Array.isArray(board.projects)) ? board.projects : [];
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  const same = list.filter(function (p) { return p.id === s.toLowerCase() || p.name === s; });
  const hit = same.length ? same : list.filter(function (p) {
    return Object.prototype.hasOwnProperty.call(BD_PROJECT_RE, p.id) && BD_PROJECT_RE[p.id].test(s);
  });
  return hit.length === 1 ? hit[0] : null;
}
function bdNews_() { try { return bdRead_(BD_NEWS_FILE) || {}; } catch (_) { return {}; } }
function bdNewsLink_(u) { u = String(u || ''); return /^https:\/\/(github|drive\.google|docs\.google)\.com\/[\w./?=&%-]+$/.test(u) ? clip(u, 300) : ''; }
function bdAuthor_(id) {
  id = qqLow_(id);
  if (!AG_ID_RE.test(id) || id === 'portal') return { by: 'portal', who: '레이 님' };
  let who = id;
  try { agentRoster_().forEach(function (a) { if (a.id === id) who = a.name; }); } catch (_) { /* 이름을 못 읽으면 id 그대로 */ }
  return { by: id, who: clip(who, 20) };
}
/** 한 줄 더하기 — 같은 사람이 같은 글을 또 보내면 더하지 않는다 */
function bdNewsAdd_(pid, kind, text, url, author) {
  return qqLock_(function () {
    const all = bdRead_(BD_NEWS_FILE) || {};       // 읽기에 실패하면 던진다 — 빈 값으로 덮어쓰지 않게
    const cur = Array.isArray(all[pid]) ? all[pid] : [];
    const dup = cur.filter(function (x) { return x.kind === kind && x.t === text && x.by === author.by; })[0];
    if (dup) return { ok: true, duplicate: true, item: dup, news: cur };
    const ideas = cur.filter(function (x) { return x.kind === 'idea'; });
    if (kind === 'idea' && ideas.length >= BD_NEWS_MAX) throw qqErr_('full', '아이디어가 40개 찼어요. 쓰지 않는 것을 지운 뒤 다시 적어 주세요.');
    const item = { id: Utilities.getUuid().slice(0, 12), kind: kind, t: text, by: author.by, who: author.who, at: new Date().toISOString() };
    if (url) item.url = url;
    let left = BD_NEWS_MAX;
    all[pid] = [item].concat(cur).filter(function (x) { return x.kind === 'idea' || left-- > 0; });   // 최근 것이 앞
    bdWrite_(BD_NEWS_FILE, all);
    return { ok: true, item: item, news: all[pid] };
  });
}
/** board_share {project, kind, text, url?} — project 는 id(plannermate)나 이름(플래너메이트) */
function boardShare_(body) {
  const kind = String((body && body.kind) || 'note');
  const text = bdLines_([body && body.text])[0] || '';
  if (BD_NEWS_KINDS.indexOf(kind) < 0 || !text) throw qqErr_('bad_request', 'kind(done·doing·blocked·note·idea)와 text 가 필요해요.');
  const board = bdRead_(BD_FILE), p = bdProjectOf_(body.project, board);
  if (!p) throw qqErr_('bad_request', '프로젝트를 찾지 못했어요. 가능한 id: ' + ((board && board.projects) || []).map(function (x) { return x.id; }).join(', '));
  const author = bdAuthor_(body.source);
  if (author.by !== 'portal' && !agentPostOk_('bd_' + author.by)) throw qqErr_('rate', '너무 자주 보냈어요. 10분 뒤 다시 보내 주세요.');
  return Object.assign(bdNewsAdd_(p.id, kind, text, bdNewsLink_(body.url), author), { project: p.id });
}
/** 보고자료를 올리면 그 프로젝트 소식에도 한 줄 남긴다 — 소식이 실패해도 보고서는 올라간 것이다 */
function bdReportNews_(res, body) {
  try {
    const board = bdRead_(BD_FILE);
    const p = bdProjectOf_(body.project, board) || bdProjectOf_(body.title || body.name, board);
    const text = bdLines_([String(res.name || '').replace(/\.[a-z]{2,5}$/i, '')])[0];
    if (p && text) { bdNewsAdd_(p.id, 'note', clip('보고서: ' + text, 200), bdNewsLink_(res.url), bdAuthor_(body.source)); res.board_project = p.id; }
  } catch (err) { Logger.log('board news: ' + String((err && err.message) || err)); }
  return res;
}
/** board_news_act {project, id, to:'next'|'drop'} — 할 일로 옮기거나 지운다. 할 일을 먼저 적어, 중간에 끊겨도 사라지지 않는다. */
function boardNewsAct_(body) {
  const pid = String((body && body.project) || ''), nid = String((body && body.id) || ''), to = String((body && body.to) || '');
  if (!/^[a-z0-9-]{1,30}$/.test(pid) || !nid || (to !== 'next' && to !== 'drop')) throw qqErr_('bad_request', '프로젝트와 옮길 줄이 필요해요.');
  return qqLock_(function () {
    const all = bdRead_(BD_NEWS_FILE) || {};
    const cur = Array.isArray(all[pid]) ? all[pid] : [];
    const item = cur.filter(function (x) { return x.id === nid; })[0];
    if (!item) throw qqErr_('conflict', '다른 기기에서 이미 옮기거나 지웠어요. 새로고침해 주세요.');
    let note = null;
    if (to === 'next') {
      const notes = bdRead_(BD_NOTE_FILE) || {};
      const old = isObj(notes[pid]) ? notes[pid] : null;
      const base = old || bdDraftNote_(pid);
      const list = base.next || [];
      const open = list.filter(function (x) { return !x.done; });
      if (!open.some(function (x) { return x.t === item.t; })) {
        if (open.length >= 30) throw qqErr_('full', '할 일이 30개 찼어요. 끝난 일을 체크한 뒤 다시 옮겨 주세요.');
        note = bdNoteOf_(list.concat([{ t: item.t, done: false }]), base.blocked || [], old);
        notes[pid] = note;
        bdWrite_(BD_NOTE_FILE, notes);
      }
    }
    all[pid] = cur.filter(function (x) { return x.id !== nid; });
    bdWrite_(BD_NEWS_FILE, all);
    return { ok: true, news: all[pid], note: note };
  });
}
/** 아직 사람이 고친 적 없는 프로젝트 — 노트북 초안을 할 일로 */
function bdDraftNote_(pid) {
  const board = bdRead_(BD_FILE);
  return bdDraftOf_(((board && board.projects) || []).filter(function (x) { return x.id === pid; })[0]);
}
function bdDraftOf_(p) {
  const d = (p && p.draft) || {};
  return { next: (d.next || []).map(function (t) { return { t: t, done: false }; }), blocked: d.blocked || [] };
}
/** 비서가 읽는 프로젝트 현황 — 한도·사용자 숫자·노트북 상태는 싣지 않는다 */
function boardProjects_() {
  const board = bdRead_(BD_FILE), notes = bdNotes_(), news = bdNews_();
  return { ok: true, at: board ? board.at : null, projects: ((board && board.projects) || []).map(function (p) {
    const n = isObj(notes[p.id]) ? notes[p.id] : bdDraftOf_(p);
    const lines = Array.isArray(news[p.id]) ? news[p.id] : [];
    const o = { id: p.id, name: p.name, state: p.state,
      next: n.next.filter(function (x) { return !x.done; }).map(function (x) { return x.t; }), blocked: n.blocked,
      checked: n.next.filter(function (x) { return x.done; }).slice(0, 10).map(function (x) { return { t: x.t, at: x.done_at || null }; }),
      news: lines.filter(function (x) { return x.kind !== 'idea'; }).slice(0, 10), ideas: lines.filter(function (x) { return x.kind === 'idea'; }) };
    if (p.state === 'ok') { o.open_prs = p.prs; o.open_pr_count = p.pr_count; o.merged = p.done ? p.done.slice(0, 10) : null; }
    return o;
  }) };
}
// 자동으로 읽는 공식 방법이 없거나 아직 연결 전인 것 — 사람이 화면에서 본 숫자를 적는다. 값: [최소, 최대]
const BD_MANUAL_FILE = '포털_현황판_직접.json';
const BD_MANUAL = { gemini_app_5h: [0, 100], gemini_app_week: [0, 100], flow_credits: [0, 1e6], claude_api_usd: [0, 1e6], gcp_krw: [0, 1e10] };
/** {id, value} — value 가 null 이면 지운다 */
function boardManual_(body) {
  const id = String((body && body.id) || '');
  const lim = Object.prototype.hasOwnProperty.call(BD_MANUAL, id) ? BD_MANUAL[id] : null;
  const clear = !!body && body.value === null;
  const v = lim && !clear ? bdNum_(body.value, lim[0], lim[1]) : null;
  if (!lim || (!clear && v === null)) throw qqErr_('bad_request', '숫자를 확인해 주세요.');
  return qqLock_(function () {
    const all = bdRead_(BD_MANUAL_FILE) || {};
    if (clear) delete all[id]; else all[id] = { value: v, at: new Date().toISOString() };
    bdWrite_(BD_MANUAL_FILE, all);
    return { ok: true, manual: all };
  });
}
function boardPush_(body) {
  if (!isObj(body && body.board)) throw qqErr_('bad_request', 'board 가 필요해요.');
  const d = bdClean_(body.board);
  d.received_at = new Date().toISOString();
  qqLock_(function () { bdWrite_(BD_FILE, d); });
  return { ok: true, at: d.received_at, notes: bdNotes_() };   // 고친 할 일은 바탕화면 위젯도 보여 준다
}
/** 플래너북 주소에 직접 접속해 본다. 로그인으로 넘기는 응답(3xx)도 살아 있는 것으로 본다. */
function bdSites_(force) {
  const cache = CacheService.getScriptCache();
  let old = null;
  try { old = JSON.parse(cache.get(BD_SITE_CACHE) || 'null'); } catch (_) { old = null; }
  const age = old ? Date.now() - Date.parse(old.at) : Infinity;
  if (old && age < (force ? 60000 : BD_SITE_SEC * 1000)) return old;     // ⟳ 연타에도 1분에 한 번만
  const items = BD_SITES.map(function (s) {
    const t0 = Date.now();
    try {
      const res = UrlFetchApp.fetch(s.url, { muteHttpExceptions: true, followRedirects: false });
      const code = res.getResponseCode();
      const row = { id: s.id, name: s.name, url: s.url, up: code >= 200 && code < 400, code: code, ms: Date.now() - t0 };
      if (s.health) {
        let h = null;
        try { h = JSON.parse(res.getContentText()); } catch (_) { h = null; }
        row.db = isObj(h) && h.db ? (h.db === 'up' ? 'up' : 'down') : 'unknown';
        row.up = row.up && isObj(h) && h.status === 'ok';
      }
      return row;
    } catch (_) {
      return { id: s.id, name: s.name, url: s.url, up: false, code: 0, ms: Date.now() - t0 };
    }
  });
  const res = { at: new Date().toISOString(), items: items };
  try { cache.put(BD_SITE_CACHE, JSON.stringify(res), BD_SITE_SEC); } catch (_) { /* 캐시 실패는 무시 */ }
  return res;
}
function boardGet_(body) {
  let board = null, manual = null;
  try { manual = bdRead_(BD_MANUAL_FILE); } catch (_) { manual = null; }
  try { board = bdRead_(BD_FILE); } catch (_) { board = null; }
  return { ok: true, now: new Date().toISOString(), board: board, notes: bdNotes_(), news: bdNews_(), manual: manual || {}, sites: bdSites_(!!(body && body.force)) };
}

// ═══════════════════════════════════════════════════════════════
// 👥 비서 참여자 명부 (2026-11-25) — 어느 폰·PC 에서 열어도 같은 @멘션·말풍선
//
//  · 기본 참여자(피원·피투·노트북·큐·부이·키링)는 화면(AGENT_SEED)이 이미 갖고 있다.
//    여기에는 **화면에서 ＋추가한 비서**와 **큐에 처음 말을 건 비서**(자동 합류)만 쌓인다.
//  · 파일: 드라이브 김성래포털/포털_비서목록.json = {v, updated_at, items:{id:{name,icon,group,at,auto}}}
//  · id 규칙은 시트 한 칸에 안전한 값(영소문자·숫자·_·- 12자). 예약 id(AG_RESERVED)는 저장하지 않는다.
//  · 이름 길이 16자·최대 24명. 같은 id 는 at 이 더 최근인 이름이 이긴다(두 기기가 서로 덮지 않게).
// ═══════════════════════════════════════════════════════════════
const AG_FILE = '포털_비서목록.json';
const AG_ID_RE = /^[a-z0-9][a-z0-9_-]{0,11}$/;
const AG_MAX = 24;
const AG_NAME_MAX = 16;
const AG_DUTY_MAX = 60;
// <AGENTS_SYNC:ag_reserved>
const AG_RESERVED = ['all', 'portal', 'phone', 'telegram', 'notebook', 'pi1', 'pi2', 'cue', 'vooy', 'keyring', 'muse', 'muse2', 'claude_duet', 'gemini_agent', 'gemini2', 'bird'];
// </AGENTS_SYNC:ag_reserved>
const AG_HIDE = ['audit', 'zztest', 'freellmapi'];
// 2026-12-17 — 명단에서 뺀 비서(레이 님 결정: 키투). 옛 기록(source/target=keyring2)은 시트에 그대로 두되,
//  브리핑·팀 현황·자동 합류(sources_seen)에 다시 나타나지 않는다 — 3,000줄 옛 기록이 매번 되살리면 안 된다.
const AG_RETIRED = ['keyring2'];
// 기본 참여자와 담당 한 줄(2026-11-25 v28, 레이 님 지시) — API(agents_get·usage_get·queue_list)로도 보인다.
//  정본은 agents.json — `npm run sync-agents` 로 Code.gs·index.html·room/ 을 함께 갱신한다.
// <AGENTS_SYNC:ag_builtins>
const AG_BUILTINS = [
  { id: 'pi1', name: '피원', icon: '🍋', group: '일일', duty: '레이 님 오더 나누기·결과 합치기·하루 두 번 보고·플래너북 정리본·유튜브 운영' },
  { id: 'pi2', name: '피투', icon: '🥒', group: '일일', duty: '피원이 한도 끝·멈춤이면 같은 일을 이어받음 · 깃허브 이슈 · 유튜브 보조' },
  { id: 'cue', name: '큐', icon: '🌀', group: '일일', duty: '레이 님 일정 관리 전담 · 최신 정보 리서치·팩트체크' },
  { id: 'vooy', name: '부이', icon: '🫛', group: '일일', duty: '후보 비교/체크리스트·채용/면접 리서치·PDF/HWP 문서 읽기' },
  { id: 'keyring', name: '키링', icon: '🔑', group: '일일', duty: '전화 발신 검증·KTX/예약·대전 밥집/쇼핑커넥트 발굴' },
  { id: 'muse', name: '뮤원', icon: '🎵', group: '일일', duty: '메타 뮤즈(Muse) — 인스타·스레드 전권 · 생활 대행' },
  { id: 'muse2', name: '뮤투', icon: '🎵', group: '일일', duty: '뮤원의 쌍둥이(두 번째 계정) — 인스타·스레드 전권 · 생활 대행' },
  { id: 'claude_duet', name: '듀엣', icon: '⚡', group: '일일', duty: '레이 님이 밖에 있을 때만 — 오더 나누기·보고 읽기(폰 앱, 파일·코드 도구 없음)' },
  { id: 'gemini_agent', name: '안티', icon: '✨', group: '일일', duty: '안티(Antigravity) — 설계·보안·UI/UX·QA 전담, 비서실 요청은 피원 경유' },
  { id: 'gemini2', name: '제미니', icon: '✨', group: '일일', duty: '제미니(Gemini) — 구글 워크스페이스·심층 리서치·교차검증·보고서/차트/이미지' },
  { id: 'notebook', name: '집 노트북', icon: '🖥️', group: '일일', duty: '24시간 즉답·코드 실행·숏폼 무토큰 렌더' },
  { id: 'bird', name: '버드', icon: '🐦', group: '일일', duty: '버드(Bird) — 네이버 생태계 전담: 쇼핑·스마트스토어·플레이스·예약·지도·네이버페이 조회·비교' }
];
// </AGENTS_SYNC:ag_builtins>
let AG_ROSTER_CACHE = { at: 0, items: null };

/** 명부 파일을 읽어 {items, removed} 로. 없거나 깨졌으면 빈 명부. */
function agentRead_() {
  const out = { v: 1, updated_at: '', items: {}, removed: {} };
  try {
    const fo = DriveApp.getFoldersByName(PORTAL_FOLDER);
    if (!fo.hasNext()) return out;
    const it = fo.next().getFilesByName(AG_FILE);
    if (!it.hasNext()) return out;
    const d = JSON.parse(it.next().getBlob().getDataAsString());
    if (!isObj(d)) return out;
    out.updated_at = clip(d.updated_at, 40);
    const items = isObj(d.items) ? d.items : {};
    Object.keys(items).forEach(function (k) {
      const id = String(k || '').toLowerCase();
      if (!AG_ID_RE.test(id) || AG_RESERVED.indexOf(id) >= 0 || AG_HIDE.indexOf(id) >= 0 || !isObj(items[k])) return;
      const name = clip(items[k].name, AG_NAME_MAX).trim();
      if (!name) return;
      out.items[id] = {
        name: name, icon: clip(items[k].icon || '🤖', 2),
        group: items[k].group === '주간' ? '주간' : '일일',
        at: clip(items[k].at, 40), auto: !!items[k].auto,
        duty: clip(items[k].duty, AG_DUTY_MAX)
      };
    });
    // 뺀 기록(30일) — 다른 기기도 "내가 뺀 비서"를 다시 그리지 않게
    const rm = isObj(d.removed) ? d.removed : {};
    Object.keys(rm).forEach(function (k) {
      const id = String(k || '').toLowerCase();
      const at = clip(rm[k], 40);
      if (!AG_ID_RE.test(id) || !isFinite(Date.parse(at))) return;
      out.removed[id] = at;
    });
  } catch (err) {
    Logger.log('agents_get: ' + String((err && err.message) || err));
  }
  return out;
}

/** 명부 → 화면 모양 [{id,name,icon,group,at,auto?,duty?}] */
function agentPublic_(items) {
  return Object.keys(items).map(function (id) {
    const x = items[id];
    const o = { id: id, name: x.name, icon: x.icon, group: x.group, at: x.at };
    if (x.auto) o.auto = true;
    if (x.duty) o.duty = x.duty;
    return o;
  });
}

/**
 * 참여자 전체 명부(기본 + 화면에서 추가한 비서) — 60초 캐시.
 *  · 담당 역할(duty)을 API 로 바로 볼 수 있게 하는 자리다: agents_get.items,
 *    usage_get.duties, queue_list.duties 가 모두 이걸 쓴다.
 */
function agentRoster_() {
  const now = Date.now();
  if (AG_ROSTER_CACHE.items && now - AG_ROSTER_CACHE.at < 60000) return AG_ROSTER_CACHE.items;
  const list = AG_BUILTINS.map(function (b) {
    return { id: b.id, name: b.name, icon: b.icon, group: b.group, duty: b.duty, builtin: true };
  });
  const cur = agentRead_();
  Object.keys(cur.items).forEach(function (id) {
    const x = cur.items[id];
    list.push({ id: id, name: x.name, icon: x.icon, group: x.group, duty: x.duty || '', at: x.at, auto: !!x.auto });
  });
  AG_ROSTER_CACHE = { at: now, items: list };
  return list;
}
/** id → 담당 한 줄 (읽기 응답에 싣는 작은 표) */
function agentDuties_() {
  const m = {};
  agentRoster_().forEach(function (x) { if (x.duty) m[x.id] = x.duty; });
  return m;
}
/** 기본 목록 + 화면에서 추가한 비서 id (targets·sources·usage ids 응답용) */
function qqWithRoster_(base) {
  const list = base.slice();
  try {
    agentRoster_().forEach(function (a) {
      if (a.builtin) return;
      if (list.indexOf(a.id) < 0) list.push(a.id);
    });
  } catch (err) { /* 명부를 못 읽으면 기본 목록만 */ }
  return list;
}

function agentListGet() {
  const d = agentRead_();
  const items = agentRoster_();
  const removed = Object.keys(d.removed).map(function (id) { return { id: id, at: d.removed[id] }; });
  return { ok: true, at: d.updated_at || '', items: items, removed: removed, count: items.length, max: AG_MAX };
}

  /**
 * 참여 비서를 더하거나 뺀다.
 *  · items[] 또는 id 하나(=이름 붙여 추가), removed[](id 문자열 또는 {id,at}) 로 뺀다.
 *  · 예약 id(기본 참여자)는 저장하지 않고 조용히 건너뛴다 — 화면이 이미 안다.
 */
function agentSave_(body) {
  const b = isObj(body) ? body : {};
  const list = Array.isArray(b.items) ? b.items : (b.id ? [b] : []);
  const removed = Array.isArray(b.removed) ? b.removed.slice(0, AG_MAX) : [];
  if (!list.length && !removed.length) throw qqErr_('bad_request', 'items 또는 removed 가 필요해요.');
  const now = new Date().toISOString();
  const incoming = {};
  list.slice(0, AG_MAX).forEach(function (x) {
    if (!isObj(x)) return;
    const id = String(x.id || '').trim().toLowerCase();
    if (AG_RESERVED.indexOf(id) >= 0 || AG_HIDE.indexOf(id) >= 0) return;
    if (!AG_ID_RE.test(id)) throw qqErr_('bad_request', '비서 id 규칙에 안 맞아요: ' + clip(id, 20));
    const name = clip(x.name, AG_NAME_MAX).trim() || id;
    const at = String(x.at || '').trim();
    incoming[id] = {
      name: name, icon: clip(x.icon || '🤖', 2),
      group: x.group === '주간' ? '주간' : '일일',
      at: isFinite(Date.parse(at)) ? clip(at, 40) : now, auto: !!x.auto,
      duty: (x.duty === undefined || x.duty === null) ? null : clip(x.duty, AG_DUTY_MAX)
    };
  });
  const drop = [];
  removed.forEach(function (v) {
    const id = String((isObj(v) ? v.id : v) || '').trim().toLowerCase();
    if (!AG_ID_RE.test(id) || AG_RESERVED.indexOf(id) >= 0) return;
    const at = String((isObj(v) && v.at) || '').trim();
    drop.push({ id: id, at: isFinite(Date.parse(at)) ? clip(at, 40) : now });
  });
  return qqLock_(function () {
    const cur = agentRead_();
    let saved = 0;
    Object.keys(incoming).forEach(function (id) {
      const old = cur.items[id];
      const oldAt = old ? (Date.parse(old.at) || 0) : 0;
      const newAt = Date.parse(incoming[id].at) || 0;
      if (!old || newAt >= oldAt) {
        const next = Object.assign({}, incoming[id]);
        // 담당을 안 보냈으면 지금 값을 지우지 않는다(이름만 바꿔도 역할은 남는다)
        if (next.duty === null) next.duty = (old && old.duty) || '';
        cur.items[id] = next; saved++;
      }
    });
    drop.forEach(function (x) {
      delete cur.items[x.id];
      cur.removed[x.id] = x.at;                     // 다른 기기에서도 다시 그리지 않게 기록(최근 50건)
    });
    // 뺀 기록이 너무 많아지면 지난 것부터 지운다
    const rmIds = Object.keys(cur.removed);
    if (rmIds.length > 50) {
      rmIds.sort(function (a, b2) { return (Date.parse(cur.removed[b2]) || 0) - (Date.parse(cur.removed[a]) || 0); });
      rmIds.slice(50).forEach(function (id) { delete cur.removed[id]; });
    }
    // 너무 많으면 최근에 이름이 붙은 것부터 남긴다
    const keys = Object.keys(cur.items);
    if (keys.length > AG_MAX) {
      keys.sort(function (a, b2) { return (Date.parse(cur.items[b2].at) || 0) - (Date.parse(cur.items[a].at) || 0); });
      keys.slice(AG_MAX).forEach(function (id) { delete cur.items[id]; });
    }
    const fo = DriveApp.getFoldersByName(PORTAL_FOLDER);
    const folder = fo.hasNext() ? fo.next() : DriveApp.createFolder(PORTAL_FOLDER);
    const js = JSON.stringify({ v: 1, updated_at: now, items: cur.items, removed: cur.removed });
    const it = folder.getFilesByName(AG_FILE);
    if (it.hasNext()) it.next().setContent(js); else folder.createFile(AG_FILE, js, 'application/json');
    const items = (function () { AG_ROSTER_CACHE = { at: 0, items: null }; return agentRoster_(); })();
    const removedOut = Object.keys(cur.removed).map(function (id) { return { id: id, at: cur.removed[id] }; });
    return { ok: true, at: now, saved: saved, removed: drop.length, items: items, removed_items: removedOut, count: items.length };
  });
}

// ═══════════════════════════════════════════════════════════════
// 🤖 노트북 오더함 — Command_Queue 읽기·접수·승인/거절
//
//  포털에서 "메모처럼" 오더를 적어 두면 노트북(hub-agent 워커)이 집어 가 실행하고,
//  결과가 같은 목록에 쌓인다. 텔레그램 봇 없이 포털 하나로 끝내는 창구.
//
//  · 규격은 work/hub-agent/gas/CommandQueue.gs 와 100% 같다 —
//    같은 시트·같은 22칸·같은 상태값·같은 payload 해시(canonical JSON 의 SHA-256).
//    그래서 노트북은 이 오더를 텔레그램에서 넣은 오더와 구분 없이 집어 간다.
//  · 위험 작업(claude_prompt mode=edit)은 절대 바로 실행하지 않는다 → WAITING_APPROVAL.
//    15분 안에 포털에서 [✅ 승인]을 눌러야 PENDING 으로 내려가 실행된다. 지나면 EXPIRED.
//  · 승인은 payload 해시에 묶는다 — 승인 뒤 내용이 바뀐 채 실행되는 일을 막는다.
//  · 시트 ID 는 스크립트 속성(QUEUE_SHEET_ID)에만. 응답에 ID·키·payload 원문은 넣지 않는다
//    (목록에는 주민·전화를 가린 한 줄 요약만).
//  · 쓰기는 스크립트 잠금 안에서만(포털 쪽 동시 접수 방지). 잠금을 못 잡으면 'busy'.
// ═══════════════════════════════════════════════════════════════
const QQ_TAB = 'Command_Queue';
const QQ_AUDIT_TAB = 'Audit_Log';
// CommandQueue.gs 의 CQ_COLS 와 같은 순서·같은 이름 (앞 16칸 뒤에 승인 6칸)
const QQ_COLS = [
  'id', 'created_at', 'source', 'type', 'workspace', 'payload', 'status', 'attempts',
  'claimed_at', 'claimed_by', 'finished_at', 'duration_ms', 'exit_code', 'result', 'error', 'detail',
  'risk_level', 'approval_expires_at', 'approval_by', 'approval_at', 'approval_note', 'approval_hash',
  // 2026-11-18 사후 자동 게이트 — 앞 22칸은 그대로 두고 뒤에만 붙인다(구버전과 섞여도 밀리지 않게)
  'branch', 'block_reason', 'diff_summary', 'changed_files'
];
const QQ_AUDIT_COLS = [
  'at', 'command_id', 'type', 'workspace', 'risk_level', 'decision', 'by', 'channel', 'note', 'payload_hash', 'source'
];
// 이 칸들이 없으면 예전 시트다 → 쓰지 않고 안내만 (setupCommandQueue() 재실행 안내)
const QQ_NEED_COLS = [
  'id', 'created_at', 'source', 'type', 'workspace', 'payload', 'status', 'attempts', 'finished_at',
  'risk_level', 'approval_expires_at', 'approval_by', 'approval_at', 'approval_hash'
];
// 포털에서 접수할 수 있는 오더만 (워커 화이트리스트 중에서도 이 셋만)
const QQ_TYPES = {
  git_pull:      { label: '코드 최신화', needsWorkspace: true,  idempotent: true },
  toss_sync:     { label: '토스 동기화', needsWorkspace: false, idempotent: false },
  claude_prompt: { label: '클로드 지시', needsWorkspace: true,  idempotent: false },
  // 2026-11-20 — 콘텐츠 허브 제작 스텝퍼의 영상 렌더. 항상 승인 필요(HIGH). hub-agent CQ_TYPES·lib/render.js 와 같은 규칙.
  content_render: { label: '영상 렌더', needsWorkspace: false, idempotent: true },
  // 2026-12-27 — 콘텐츠 허브의 AI 초안. 노트북·CommandQueue 는 11-21 부터 받았는데 이 표에만 없어서
  //  허브가 보낸 초안 오더가 전부 여기서 거절됐다. 카드에만 쓰고 파일은 안 고쳐 승인 없이 실행한다(LOW).
  content_draft:  { label: 'AI 초안', needsWorkspace: false, idempotent: true },
  // 2026-12-28 — 콘텐츠 허브의 상품 수집(링크 → 사실·사진 → 카드). 초안과 같은 이유로 전부 거절되고 있었다(LOW).
  //  '바로 숏츠'의 렌더는 노트북이 따로 거는 content_render 라서 여기서 승인을 건너뛰지 않는다.
  product_extract: { label: '상품 수집', needsWorkspace: false, idempotent: true }
};
const QQ_PROP_WS = 'QUEUE_WORKSPACES';            // (선택) 허용 워크스페이스 덮어쓰기
// AI 엔진 — 노트북 lib/engines.js 의 ENGINE_IDS 와 같아야 한다.
//   auto 는 claude → agy → freellmapi 순으로 넘어간다(워커가 판단).
const QQ_ENGINES = ['auto', 'claude', 'agy', 'freellmapi'];
const QQ_WS_DEFAULT = 'gaegyebu,content-hub,smartstore-hub,s2ongrae.github.io,plannermate-app';
// 오더를 낸 곳(source) — 이 화면은 portal, 피원은 pi1, 피투는 pi2.
//  부이(vooy)·큐(cue) 처럼 나중에 붙는 비서도 **GAS 재배포 없이** 이름을 쓸 수 있게 규칙으로 검사한다.
//  (영소문자·숫자·_·- 12자 — 시트 한 칸에 안전한 값)
// <AGENTS_SYNC:qq_sources>
const QQ_SOURCES = ['portal', 'pi1', 'pi2', 'cue', 'vooy', 'keyring', 'muse', 'muse2', 'claude', 'claude_duet', 'gemini_agent', 'gemini2', 'bird'];
// </AGENTS_SYNC:qq_sources>
// 사람이 아닌 별칭(피원이 쓰던 이름) — 자동 합류 후보에서 뺀다.
const QQ_SRC_ALIAS = ['pickle', 'pk', 'hub-agent', 'nb', 'telegram', 'tg', 'phone', 'mobile'];
const QQ_AGENT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,11}$/;
// 2026-11-25 — 외부 에이전트 인바운드 웹훅(실시간 깨우기).
//  URL 은 코드·저장소·시트·로그 어디에도 두지 않는다 — ScriptProperties 한 곳에만.
//   {"cue":"https://…","cue2":"https://…"}  ← 에이전트 id 키만 늘리면 새 비서도 바로 깨어진다.
const QQ_WEBHOOK_PROP = 'WEBHOOK_TRIGGERS_JSON';
// 웹훅 mentions 상한은 QQ_MENTION_MAX(9 — @멘션 + 협업 줄 이름)를 그대로 쓴다(2026-11-26).
// 발사 결과(응답 코드)만 6시간 캐시에 남긴다 — 주소는 절대 남기지 않는다. GET `webhook_last` 로 확인.
const QQ_WEBHOOK_LOG_KEY = 'webhook_last';
// 대상(target, @멘션) — 누구에게 시키는가. all=전체, notebook=집 노트북(기본 실행자).
// <AGENTS_SYNC:qq_targets>
const QQ_TARGETS = ['all', 'pi1', 'pi2', 'notebook', 'cue', 'vooy', 'keyring', 'muse', 'muse2', 'claude_duet', 'gemini_agent', 'gemini2', 'bird'];
// </AGENTS_SYNC:qq_targets>
// @이름 → 대상 id. 본문에만 @큐 처럼 적어도 그 비서 앞으로 가게 한다(화면 칩과 같은 규칙).
// <AGENTS_SYNC:qq_target_names>
const QQ_TARGET_NAMES = { '전체': 'all', '피원': 'pi1', '피투': 'pi2', '노트북': 'notebook', '큐': 'cue', '부이': 'vooy', '키링': 'keyring', '뮤원': 'muse', '뮤즈': 'muse', '뮤투': 'muse2', '뮤즈2': 'muse2', '듀엣': 'claude_duet', '클로드듀엣': 'claude_duet', '안티': 'gemini_agent', '안티그래비티': 'gemini_agent', '제미니': 'gemini2', '버드': 'bird' };
// </AGENTS_SYNC:qq_target_names>
// 🏷️ 역할 칩(2026-12-14 지휘 구조 확정, 레이 님 지시) — 받는 사람을 개인이 아니라 **역할**로 부른다.
//  레이 님·피원이 오더를 나눌 때 비서 이름을 고르는 수고를 줄인다. 접수(queueEnqueue) 때 두 계정 중
//  한가한 쪽(한도 끝·멈춤 아님 → 안 읽은 말 적은 쪽 → 번갈아 → 하루 몰림 보정)을 qqRoleAssign_ 이 고른다.
const QQ_ROLES = {
  '총괄보조': ['pi1', 'pi2'],
  '조사': ['cue', 'cue2'],
  '비교문서': ['vooy', 'vooy2'],
  '생활': ['keyring'],
  '홍보': ['muse', 'muse2']
};
// 2026-11-25 사용자 확정 — 부계정 호칭. 명부에 오르기 전에도 @멘션이 그 비서 앞으로 간다.
// <AGENTS_SYNC:qq_secondary>
const QQ_SECONDARY = {
  cue2: ['큐투', '큐2', 'cue2'],
  vooy2: ['뷔투', '부이2', '부이투', 'vooy2'],
  muse2: ['뮤투', '뮤즈2', '뮤즈투', 'muse2'],
  claude_duet: ['듀엣', '클로드듀엣', 'claude_duet'],
  gemini_agent: ['안티', '안티그래비티', 'gemini_agent', 'gemini-agent']
};
// </AGENTS_SYNC:qq_secondary>
// 🌉 브리지(2026-12-17) — 열쇠 없이 드라이브로만 일하는 비서(버드 bird)의 회의실 말을 대신 받아 다리를 놓는 비서.
//  왜: 버드는 queue_inbox 를 못 부른다. @버드 말은 target=bird 로 쌓이는데 아무의 받은편지함에도 안 떠서
//      2시간 뒤 멈춤 판정 → 엉뚱한 비서에게 재배분됐다(#65 의 "gemini2 또는 notebook" 은 서버에 길이 없었다).
//  그래서 한 명(정본 agents.json 의 bridge 칸)을 정해 그 비서의 받은편지함에 items[].bridge 로 싣고,
//  그 비서의 👀·🔧 를 버드의 접수로 센다. 노트북은 남의 오더를 집지 않는 규칙 그대로.
// <AGENTS_SYNC:qq_bridge>
const QQ_BRIDGE = { bird: 'gemini2' };
// </AGENTS_SYNC:qq_bridge>
/** 이 비서 앞 말을 대신 받는 브리지 비서 id — 없으면 ''. */
function qqBridgeOf_(id) { const k = qqLow_(id); return Object.prototype.hasOwnProperty.call(QQ_BRIDGE, k) ? QQ_BRIDGE[k] : ''; }
/** 이 반응(by)이 owner 의 전달·접수인가 — 본인이거나, 본인 대신 말을 받는 브리지 비서(버드 → 제미니). */
function qqActsFor_(by, owner) { const via = qqBridgeOf_(owner); return by === owner || (!!via && by === via); }
/** 브리지 비서가 다리를 놓을 때 쓰는 요청 문서 표식 — '[버드 요청]' (이 표식이 든 보고자료는 서랍으로 나누지 않고 뿌리에 둔다) */
function qqBridgeTag_(id) { const a = AG_BUILTINS.filter(function (x) { return x.id === qqLow_(id); })[0]; return a ? '[' + a.name + ' 요청]' : ''; }
/** source 값 → 시트에 남길 이름. 규칙에 맞으면 그대로, 아니면 portal. */
function qqSourceOf_(v) {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  if (QQ_SOURCES.indexOf(t) >= 0) return t;
  return QQ_AGENT_ID_RE.test(t) ? t : 'portal';
}
/** target 값 → 규칙에 맞으면 그대로(없으면 빈 문자열 = 노트북) */
function qqTargetOf_(p) {
  const t = String((isObj(p) && p.target) || '').trim().toLowerCase();
  if (t === 'all' || QQ_TARGETS.indexOf(t) >= 0) return t;
  // 🏷️ 역할 칩(2026-12-14) — payload.target 에 역할 이름(조사·비교문서…)이 오면 그대로 둔다.
  //  queueEnqueue 가 qqRoleAssign_ 으로 두 계정 중 한가한 쪽으로 바꾼다.
  const role = String((isObj(p) && p.target) || '').trim();
  if (QQ_ROLES[role]) return role;
  return QQ_AGENT_ID_RE.test(t) ? t : '';
}
/**
 * @이름 → id 표. 기본 이름 + 명부(포털_비서목록.json).
 *  · queue_list 는 아이템 20건에 각각 붙으므로 한 번 만든 표를 60초 쓴다(드라이브 읽기 월 1회꼼).
 *  · 오더를 넣는 순간(qqPayloadOf_)은 fresh=true — 방금 추가한 비서 이름도 바로 알아본다.
 */
let QQM_CACHE = { at: 0, map: null };
function qqMentionMap_(fresh) {
  const now = Date.now();
  if (!fresh && QQM_CACHE.map && now - QQM_CACHE.at < 60000) return QQM_CACHE.map;
  const map = {};
  Object.keys(QQ_TARGET_NAMES).forEach(function (nm) { map['@' + nm] = QQ_TARGET_NAMES[nm]; });
  QQ_TARGETS.forEach(function (id) { if (id !== 'all') map['@' + id] = id; });
  // 2026-11-25 — 숫자 부계정(@피원2·@큐3 …)은 명부에 오르기 전에도 베이스 비서 앞으로.
  //  사용자 확정 호칭(큐투·뷔투·뮤투)은 그 뒤에 넣어 "@큐2" 가 cue2 로 잡히게 한다.
  Object.keys(map).forEach(function (l) {
    var id = map[l];
    if (id === 'all') return;
    for (var n = 2; n <= 9; n++) { if (!map[l + n]) map[l + n] = id; }
  });
  // 사용자 확정 부계정 호칭 — 명부에 같은 이름이 있으면 아래 루프가 덮어쓴다
  Object.keys(QQ_SECONDARY).forEach(function (id) {
    map['@' + id] = id;
    QQ_SECONDARY[id].forEach(function (nm) { map['@' + nm] = id; });
  });
  // 🏷️ 역할 칩(2026-12-14) — @조사·@비교문서 등은 역할 이름 그대로를 키로 남긴다(접수 때 qqRoleAssign_ 이 계정을 고른다).
  //  본문에만 @조사 라고 적어도 두 계정 중 한가한 쪽으로 배정된다. 명부 이름이 역할 이름과 같으면 명부가 이긴다(아래 루프).
  Object.keys(QQ_ROLES).forEach(function (nm) { map['@' + nm] = nm; });
  try {
    agentRoster_().forEach(function (a) { map['@' + a.name] = a.id; map['@' + a.id] = a.id; });
  } catch (err) { /* 명부를 못 읽어도 기본 이름으로 충분 */ }
  QQM_CACHE = { at: now, map: map };
  return map;
}
/**
 * 본문에서 멘션 하나하나를 뽑는다(나온 순서·중복 제거, 최대 max 개).
 *  · 뒤에 영숫자가 붙으면 멘션이 아니다(@피원님이 → 허용, @피원a → 아님).
 */
function qqMentionAll_(text, max, fresh) {
  const s = String(text == null ? '' : text);
  const out = [];
  if (s.indexOf('@') < 0) return out;
  const map = qqMentionMap_(fresh);
  const labels = Object.keys(map).sort(function (a, b) { return b.length - a.length; });
  for (let i = 0; i < s.length; i++) {
    if (s.charAt(i) !== '@') continue;
    for (let j = 0; j < labels.length; j++) {
      const l = labels[j];
      if (s.substr(i, l.length) !== l) continue;
      if (/[A-Za-z0-9_-]/.test(s.charAt(i + l.length))) continue;
      const id = map[l];
      if (out.indexOf(id) < 0) out.push(id);
      i += l.length - 1;
      break;
    }
    if (out.length >= (max || 6)) break;
  }
  return out;
}
/**
 * 본문의 @이름만 적혀 있어도 대상 하나를 고른다("@큐 이거 봐줘") — 화면의 @멘션 칩과 같은 규칙.
 *  · 이름은 QQ_TARGET_NAMES(기본 참여자) + 명부(포털_비서목록.json)의 이름/ID. 긴 이름부터 본다.
 *  · 명부를 읽다 실패해도 오더는 그대로 간다(빈 결과).
 */
function qqMentionOf_(text) {
  const all = qqMentionAll_(text, 1, true);
  return all.length ? all[0] : '';
}
// ── 보고서 '협업 필요' 줄의 이름도 멘션으로 (2026-11-26, 사용자 지시) ──────────
//  "협업 필요한데 그 애들 태그를 해야지 그냥 pi2 노트북 이러고만 해두잖아"
//  · 4항목 보고서는 `4. 협업 필요: 노트북(구현), pi2(PR 머지)` 처럼 @ 없이 이름만 적는 일이 많다.
//    그러면 mentions 에 빠져 그 비서의 웹훅도 안 깨어나고, 아무도 이어받지 않는다.
//  · 그래서 **협업 필요 줄 안에서만** @ 없는 이름을 비서 id 로 읽는다(@멘션 규칙은 그대로).
//  · 자기 자신(source)은 빼고, "없음" 같은 부정 표현은 무시하고, 중복은 하나로.
const QQ_MENTION_MAX = 9;                      // @멘션 6 + 협업 줄에서 더 붙는 이름
const QQ_COLLAB_HEAD_RE = /^[ \t]*(?:[-*•·][ \t]*)?[*_]{0,2}(?:\[?\d{1,2}\]?[.)]?[ \t]*)?[*_]{0,2}협업[ \t]*필요[*_]{0,2}[ \t]*[:：][*_]{0,2}[ \t]*/;
// 다음 항목(번호·제목)이 시작하면 협업 줄은 끝난다 — 빈 줄도 끝.
const QQ_COLLAB_STOP_RE = /^[ \t]*[*_]{0,2}(?:\d{1,2}[.)][ \t]*\S|#{1,6}[ \t]*\S)/;
// '없음'만 적힌 줄은 멘션이 아니다.
const QQ_COLLAB_NONE_RE = /^(?:[-–—·]|없음|없슴|없어|없어요|없다|없습니다|해당\s*없음|none|n\/a|n\.a\.?)$/i;
// 이름 뒤에 붙어도 되는 한글 조사(노트북이·피투에게) — 긴 것부터 본다.
const QQ_COLLAB_JOSA = ['에서', '에게', '한테', '으로', '부터', '까지', '처럼', '보다', '만큼', '조차', '마저',
  '님', '이', '가', '은', '는', '을', '를', '의', '에', '께', '도', '만', '과', '와', '랑', '로'];
/**
 * 본문에서 '협업 필요:' 줄의 내용만 모은다(줄 머리부터 빈 줄·다음 번호 항목 전까지).
 *  · 줄바꿈 뒤에 이어 쓴 목록(`- 노트북(구현)`)은 같은 줄 내용으로 본다.
 */
function qqCollabSegments_(text) {
  const s = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  const out = [];
  if (s.indexOf('협업') < 0) return out;
  const lines = s.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const head = QQ_COLLAB_HEAD_RE.exec(lines[i]);
    if (!head) continue;
    const buf = [lines[i].slice(head[0].length)];
    for (let j = i + 1; j < lines.length; j++) {
      const ln = lines[j];
      if (!String(ln).trim()) break;
      if (QQ_COLLAB_STOP_RE.test(ln)) break;
      buf.push(String(ln).replace(/^[ \t]*[-*•·][ \t]*/, ''));
    }
    out.push(buf.join(' '));
  }
  return out;
}
/** @을 뗀 이름 표 — 멘션 표(기본+명부)에서 '@'만 뗀다. 'all' 은 사람이 아니다. */
function qqBareNameMap_(fresh) {
  const m = qqMentionMap_(fresh);
  const out = {};
  Object.keys(m).forEach(function (k) {
    if (k.charAt(0) !== '@') return;
    const nm = k.slice(1);
    if (!nm || m[k] === 'all') return;
    out[nm] = m[k];
  });
  return out;
}
/** 협업 줄에서 이름 앞뒤 경계 — '큐레이션' 의 '큐', 'pi2x' 를 이름으로 오해하지 않게. */
function qqCollabHit_(s, i, len) {
  if (i > 0 && /[가-힣A-Za-z0-9_@-]/.test(s.charAt(i - 1))) return false;
  const j = i + len;
  if (j >= s.length) return true;
  const c = s.charAt(j);
  if (/[A-Za-z0-9_-]/.test(c)) return false;
  if (!/[가-힣]/.test(c)) return true;                     // 공백·괄호·쉼표·콜론
  for (let k = 0; k < QQ_COLLAB_JOSA.length; k++) {
    const jo = QQ_COLLAB_JOSA[k];
    if (s.substr(j, jo.length) !== jo) continue;
    const n = j + jo.length;
    if (n >= s.length) return true;
    if (!/[가-힣A-Za-z0-9_-]/.test(s.charAt(n))) return true;
  }
  return false;
}
/** '협업 필요' 줄에서 @ 없이 적힌 비서 이름을 ids 로 (나온 순서·중복 제거). */
function qqCollabMentions_(text, fresh) {
  const segs = qqCollabSegments_(text);
  const out = [];
  if (!segs.length) return out;
  const map = qqBareNameMap_(fresh);
  const labels = Object.keys(map).sort(function (a, b) { return b.length - a.length; });
  if (!labels.length) return out;
  segs.forEach(function (seg) {
    const s = String(seg);
    if (!s.trim() || QQ_COLLAB_NONE_RE.test(s.trim())) return;
    for (let i = 0; i < s.length; i++) {
      let hit = '';
      for (let j = 0; j < labels.length; j++) {
        const l = labels[j];
        if (s.substr(i, l.length) !== l) continue;
        if (!qqCollabHit_(s, i, l.length)) continue;
        hit = l; break;
      }
      if (!hit) continue;
      const id = map[hit];
      if (out.indexOf(id) < 0) out.push(id);
      i += hit.length - 1;
    }
  });
  return out;
}
/**
 * 이 오더의 멘션 id 목록 — ①본문 @이름 ②'협업 필요' 줄의 @ 없는 이름.
 *  · source(낸 사람)는 자기 자신을 멘션하지 않는다 — 자기 웹훅이 자기 글에 깨어나지 않게.
 */
function qqMentionIds_(text, source, fresh) {
  const out = qqMentionAll_(text, QQ_MENTION_MAX, fresh);
  qqCollabMentions_(text, fresh).forEach(function (id) { if (out.indexOf(id) < 0) out.push(id); });
  const self = String(source == null ? '' : source).trim().toLowerCase();
  if (self && self !== 'portal' && self !== 'all') {
    for (let i = out.length - 1; i >= 0; i--) if (out[i] === self) out.splice(i, 1);
  }
  return out.slice(0, QQ_MENTION_MAX);
}
/** 비서 id 인가(portal·all 은 사람/전체라 뺀다). */
function qqIsAiId_(v) {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  return !!t && t !== 'portal' && t !== 'all' && QQ_AGENT_ID_RE.test(t);
}

// ── 🤝 답장(reply_to) → 스레드 참여자 전부에게 알림 (2026-12-03 → 2026-12-08 확장) ──
//  2026-12-03 (회의실 요청 Q-20261203-141352-3up7) — "협업 요청 후 답장을 남길 때 스레드로 이어지는 것 외에,
//   원 요청자도 @멘션 태그가 달려 알림을 받고 내용을 바로 볼 수 있게". 그때는 '협업 요청' 줄이 있는
//   스레드의 **원 요청자 한 명**만 payload.notify 에 실었다.
//  2026-12-08 (레이 님 지시 Q-20261208-115638-7ycm) — reply_to 로 스레드가 이어지거나 완료 보고가 올라올 때
//   **그 스레드에 참여한 모든 AI**(각 줄의 source · target · 본문 @멘션 · payload.notify · 선행 참여자)가
//   알림을 받아야 한다. 협업 요청이 아닌 일반 스레드의 선행 참여자는 답장이 올라가도 조용했다.
//  · 서버가 답장의 payload.notify 에 참여자를 실어 준다. 그러면 mentions·웹훅·받은편지함·목록이 늘 같은
//    규칙(qqCalledIds_)으로 그 비서를 부르고, 회의실은 말풍선에 `@이름 스레드 알림` 칩을 그린다.
//  · 빼는 것: 나(source) 자신 · 이미 target/본문 @멘션으로 부른 비서 · 사람(portal) · @전체 · 노트북(실행은 오더로).
//    자기 알림·같은 깨움 두 번을 막는 방어다(무한 핑퐁 방지). 받은편지함에서는 참고용(ref)으로만 보여 일감으로 세지 않는다.
const QQ_NOTIFY_MAX = 5;      // payload.notify 에 싣는 최대 인원(스레드가 길어도 이만큼)
const QQ_THREAD_HOPS = 8;     // reply_to 사슬을 거슬러 올라가는 최대 칸(순환·무한 참조 방어)
/** payload.notify → 부를 비서 id 배열(모양이 깨져도 빈 배열). */
function qqNotifyIds_(p) {
  const raw = isObj(p) ? p.notify : null;
  const arr = Array.isArray(raw) ? raw : (raw == null || raw === '' ? [] : [raw]);
  const out = [];
  arr.forEach(function (v) {
    const id = String(v == null ? '' : v).trim().toLowerCase();
    if (!qqIsAiId_(id) || id === 'notebook' || out.indexOf(id) >= 0) return;
    out.push(id);
  });
  return out.slice(0, QQ_NOTIFY_MAX);
}
/**
 * 이 오더가 부른 비서들 — ①본문 @이름 ②'협업 필요' 줄 ③target ④원 요청자 알림(payload.notify).
 *  mentions·웹훅·받은편지함이 같은 목록을 보게 한 곳에 모은다(규칙이 갈리면 한쪽에서만 불린다).
 */
function qqCalledIds_(p, source) {
  const pp = isObj(p) ? p : {};
  const out = qqMentionIds_(pp.prompt, source, false);
  const tgt = String(pp.target == null ? '' : pp.target).trim().toLowerCase();
  if (qqIsAiId_(tgt) && out.indexOf(tgt) < 0) out.push(tgt);
  const self = String(source == null ? '' : source).trim().toLowerCase();
  qqNotifyIds_(pp).forEach(function (id) {
    if (id === self) return;
    if (out.indexOf(id) < 0) out.push(id);
  });
  return out;
}
/**
 * reply_to 사슬을 거슬러 올라가며 이 스레드에 참여한 비서 id — 가까운 줄(직전 원글)부터.
 *  2026-12-08 — 예전 qqCollabRequesterOf_ 는 '협업 요청' 줄의 원 요청자 한 명만 찾았다. 이제 각 줄에서
 *  ①발신자(source) ②받는 비서(target) ③본문 @멘션 ④payload.notify 를 모두 모아 **참여자 전부**를 준다.
 *  · 사람(portal)·@전체·노트북·나(self)는 뺀다 — 자기 알림·실행 오더 깨움을 막는 방어.
 *  · rows 는 이미 읽은 최근·열린 줄(qqScan_)을 그대로 쓰고, 창 밖이면 그때만 시트에서 한 줄 찾는다.
 */
function qqThreadParticipantsOf_(ctx, rows, replyTo, self) {
  const byId = {};
  (rows || []).forEach(function (r) {
    const id = String(r && r.id != null ? r.id : '');
    if (id && !byId[id]) byId[id] = r;
  });
  const me = qqLow_(self);
  const out = [];
  const add = function (v) {
    const id = qqLow_(v);
    if (!qqIsAiId_(id) || id === 'notebook' || id === me || out.indexOf(id) >= 0) return;
    if (out.length < QQ_NOTIFY_MAX) out.push(id);   // 가까운 참여자 먼저 — 넘치면 먼 쪽이 빠진다
  };
  const seen = {};
  let cur = String(replyTo == null ? '' : replyTo).trim();
  for (let hop = 0; cur && !seen[cur] && hop < QQ_THREAD_HOPS; hop++) {
    seen[cur] = 1;
    let row = byId[cur];
    if (!row && ctx) { try { row = qqFindRow_(ctx, cur); } catch (e) { row = null; } }
    if (!row) break;
    add(row.source);
    const p = qqParse_(row.payload);
    add(p.target);
    //  본문 @이름만 — '협업 필요: ○○' 목록은 참여가 아니라 배분이라 그 비서 앞에 **자기 자식 줄**이 따로 생긴다.
    //  그 이름까지 스레드 참여자로 세면 형제 스레드의 답장이 남의 알림으로 새어 나간다(중복 깨움).
    qqMentionAll_(p.prompt, QQ_MENTION_MAX, false).forEach(add);
    qqNotifyIds_(p).forEach(add);
    cur = String(p.reply_to == null ? '' : p.reply_to).trim();
  }
  return out;
}
const QQ_LIST_DEFAULT = 15;
const QQ_LIST_MAX = 20;
// 2026-11-30 — 400 → 1,000. 시트가 922행이 된 뒤로 4일 전 PENDING·답장이 목록·브리핑·정리에서
//  통째로 사라졌다(11/26 뷔투 미답 건이 계속 '가장 오래된 대기'로 남은 원인). 무거운 qqItem_ 은
//  target 사전 거르기(qqRowTarget_)를 통과한 줄에만 만들므로, 줄 수를 늘려도 2초 안에 끝난다(테스트 ⑤).
const QQ_SCAN_ROWS = 1000;                         // 목록·중복 확인용으로 아래에서 읽는 줄 수
const QQ_DEDUPE_MS = 5 * 60000;                    // 같은 비멱등 오더 재접수 방지 창
const QQ_APPROVAL_TTL_MS = 15 * 60000;             // 승인 대기 15분 (워커와 같은 값)
const QQ_MAX_PAYLOAD = 4000;                       // CommandQueue 와 같은 payload 상한(자)
const QQ_MAX_PROMPT = 2000;                        // 오더 글 길이 상한(입력)
//  2026-12-03 — 대화(kind:'chat')는 길게 보고하는 비서가 있어 따로 넓힌다(레이 님 "애들 길게 보고하는 애들도 있어").
//  실행 오더·파일 수정 오더는 예전 그대로 2,000자/4,000자 — 노트북 워커가 읽는 규격이라 안 건드린다. 시트 한 칸 한도(5만자) 안.
const QQ_MAX_PROMPT_CHAT = 10000;                  // 대화 글 상한
const QQ_MAX_PAYLOAD_CHAT = 12000;                 // 대화 payload(JSON 전체) 상한
// 2026-11-26 — 화면에 보이는 대화·답장은 자르지 않는다. 시트 셀 한도(50,000자)만 방어선으로 둔다.
const QQ_CELL_MAX = 50000;
const QQ_FINAL = { DONE: true, FAILED: true, REJECTED: true, EXPIRED: true, REVIEW_NEEDED: true };
// 사후 게이트가 main 반영을 보류하고 auto-review 브랜치에 보존한 상태(사람이 병합)
const QQ_REVIEW = 'REVIEW_NEEDED';

// ── 자동 승인(위임) — 2026-11-18 ───────────────────────────────
// 사용자가 채팅에서 이미 시킨 "일반 코드 작업"은 승인 버튼 없이 바로 PENDING 으로 내려 실행한다.
//  · 자동 대상: 가계부·콘텐츠허브·스마트스토어·플래너메이트 4개 저장소의 파일 수정 오더(보험관리툴은 2026-12-22 종료로 제외)
//  · 계속 수동: 포털(s2ongrae.github.io) — 오더를 내는 제어면이라 스스로 고치게 두지 않는다
//  · 되돌릴 수 없거나 비밀값·배포를 건드리는 지시는 프롬프트에 있으면 수동
//  · 같은 조건표가 노트북(hub-agent lib/approval.js)·게이트웨이(CommandQueue.gs)에도 있어
//    실행 직전에 한 번 더 검증한다(제로 트러스트).
const QQ_AUTO_WS = ['gaegyebu', 'content-hub', 'smartstore-hub', 'plannermate-app'];
const QQ_AUTO_DENY = [
  [/\brm\s+-[a-z]*[rf][a-z]*\b/i, 'rm -rf'],
  [/\bgit\s+reset\s+--hard\b/i, 'git reset --hard'],
  [/\bgit\s+push\b/i, 'git push'],
  [/\bgit\s+clean\s+-[a-z]*[dfx]/i, 'git clean -fd'],
  [/\bgit\s+checkout\s+--\s+\./i, 'git checkout -- .'],
  [/(^|[^A-Za-z0-9_.])\.env(?!\.example|\.sample|\.template)\b/i, '.env'],
  [/\.github[\/\\]workflows/i, '.github/workflows'],
  [/\bdrop\s+table\b/i, 'DROP TABLE'],
  [/\.\.[\/\\]/, '상위 경로(..)'],
  [/(?:secret|api[_-]?key|password|token)\s*[:=]\s*\S+/i, '비밀값 쓰기']
];

/** 프롬프트에 걸리는 금지 지시 이름(없으면 빈 문자열). */
function qqForbidden_(text) {
  const s = String(text == null ? '' : text);
  for (let i = 0; i < QQ_AUTO_DENY.length; i++) {
    if (QQ_AUTO_DENY[i][0].test(s)) return QQ_AUTO_DENY[i][1];
  }
  return '';
}

/** 이 오더를 승인 없이 실행해도 되는가. { auto: true|false, reason: '…' } */
function qqAutoDelegation_(type, payload, workspace) {
  const p = isObj(payload) ? payload : {};
  const ws = String(workspace || '').trim();
  if (type !== 'claude_prompt') return { auto: false, reason: '자동 위임은 파일 수정 오더(claude_prompt)에만 적용됩니다.' };
  const mode = String(p.mode || p.risk || '').toLowerCase();
  if (mode !== 'edit' && mode !== 'write' && mode !== 'high') return { auto: false, reason: '파일을 고치지 않는 오더입니다.' };
  if (!ws) return { auto: false, reason: '작업 위치가 없습니다.' };
  if (QQ_AUTO_WS.indexOf(ws) < 0) return { auto: false, reason: '자동 승인 대상이 아닌 작업 위치입니다: ' + ws };
  const hit = qqForbidden_(p.prompt);
  if (hit) return { auto: false, reason: '사람이 승인해야 하는 지시가 들어 있습니다: ' + hit };
  return { auto: true, reason: '위임된 일반 코드 작업(' + ws + ')' };
}

function qqErr_(code, msg) { const e = new Error(msg); e.code = code; return e; }
function qqProp_(name) { return clip(PropertiesService.getScriptProperties().getProperty(name), 200).trim(); }
function qqInt_(v, min, max, dflt) {
  if (v === undefined || v === null || v === '') return dflt;
  const n = Math.floor(Number(v));
  if (!isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
}
function qqTwo_(n, w) { let s = String(n); while (s.length < (w || 2)) s = '0' + s; return s; }

/** 밀리초 epoch → CommandQueue 와 같은 표기 '2026-11-15T20:15:13+09:00' (Asia/Seoul 고정) */
function qqIso_(ms) {
  const d = new Date(Number(ms) + 9 * 3600000);
  return qqTwo_(d.getUTCFullYear(), 4) + '-' + qqTwo_(d.getUTCMonth() + 1) + '-' + qqTwo_(d.getUTCDate()) +
    'T' + qqTwo_(d.getUTCHours()) + ':' + qqTwo_(d.getUTCMinutes()) + ':' + qqTwo_(d.getUTCSeconds()) + '+09:00';
}
function qqNow_() { return qqIso_(Date.now()); }
function qqMakeId_(ms) {
  const d = new Date(Number(ms) + 9 * 3600000);
  return 'Q-' + qqTwo_(d.getUTCFullYear(), 4) + qqTwo_(d.getUTCMonth() + 1) + qqTwo_(d.getUTCDate()) +
    '-' + qqTwo_(d.getUTCHours()) + qqTwo_(d.getUTCMinutes()) + qqTwo_(d.getUTCSeconds()) +
    '-' + Math.random().toString(36).slice(2, 6);
}

// ── 시트 열기·읽기·쓰기 ─────────────────────────────
/** 시트를 열고 머리글을 이름→위치로 읽는다. ID 는 응답에 넣지 않는다. */
function qqOpen_() {
  const id = qqProp_(QS_PROP_SHEET);
  if (!id) throw qqErr_('noconfig', '오더함이 아직 시트에 연결되지 않았어요.');
  let ss;
  try { ss = SpreadsheetApp.openById(id); }
  catch (_) { throw qqErr_('unreachable', 'Command_Queue 시트를 열지 못했어요.'); }
  const sh = ss.getSheetByName(QQ_TAB);
  if (!sh) throw qqErr_('schema', 'Command_Queue 탭이 없어요.');
  const width = Number(sh.getLastColumn()) || 0;
  if (!width) throw qqErr_('schema', 'Command_Queue 탭이 비어 있어요.');
  const head = sh.getRange(1, 1, 1, width).getValues()[0].map(function (v) {
    return String(v == null ? '' : v).trim();
  });
  for (let i = 0; i < QQ_NEED_COLS.length; i++) {
    if (head.indexOf(QQ_NEED_COLS[i]) < 0) {
      throw qqErr_('schema', 'Command_Queue 칸이 예전 형식이에요(' + QQ_NEED_COLS[i] + ' 칸 없음).');
    }
  }
  return { ss: ss, sh: sh, head: head, width: width };
}

/** 아래(최근)부터 max 줄. max 가 0 이면 전부. 머리글 이름으로 값을 담아 준다. */
function qqRows_(ctx, max) {
  const last = Number(ctx.sh.getLastRow()) || 0;
  if (last < 2) return [];
  const from = max ? Math.max(2, last - max + 1) : 2;
  const vals = ctx.sh.getRange(from, 1, last - from + 1, ctx.width).getValues();
  const out = [];
  for (let i = 0; i < vals.length; i++) {
    const row = vals[i] || [];
    const o = { __row: from + i };
    for (let j = 0; j < ctx.head.length; j++) {
      const k = ctx.head[j];
      if (!k) continue;
      o[k] = row[j] === undefined ? '' : row[j];
    }
    if (String(o.id == null ? '' : o.id).trim()) out.push(o);
  }
  return out;
}

/** 머리글 순서대로 한 줄 덧붙인다(모르는 칸은 빈 값). */
function qqAppend_(ctx, obj) {
  ctx.sh.appendRow(ctx.head.map(function (name) { return obj[name] === undefined ? '' : obj[name]; }));
}

// ── 목록·받은편지함이 읽는 범위 (2026-12-02 → 2026-12-03) ─────────────
//  왜: 11/30 에 스캔 창을 400 → 1,000줄로 늘렸는데, 그 뒤 오더함이 다시 1,000줄을 넘겼다
//      (12/02 실측 scanned:1000 · 창의 97%가 이미 끝난 줄). 읽는 시간의 대부분이 '역사'였고
//      (queue_list 7.8~10.1초), 창이 차면 또 늘려야 하는 구조였다(≈88줄/일 — 매달 창 2배).
//  방법(12/03): 창을 키우는 대신 **상태 칸 한 줄만 전 시트** 훑어 건수·열린 줄 위치를 얻고,
//      본문은 ⑴ 열린 줄(끝나지 않은 줄 — 나이와 무관하게 어디에 있든) ⑵ 최근 N줄(화면·스레드용)만 읽는다.
//      읽는 칸 수: 예전 1,000줄 × 30칸 = 30,000 → 지금 전줄 × 1칸 + N × 30 + 열린 수 × 30.
//      창 사각지대가 원천적으로 없어지고, queue_brief 도 같은 창구를 쓴다(예전엔 브리핑만 옛 창이었다).
const QQ_OPEN_STATUS = { PENDING: true, RUNNING: true, WAITING_APPROVAL: true, TIMEOUT_REVIEW: true,
  REVIEW_NEEDED: true, BLOCKED: true, CLAIMED: true };
// 화면(회의실·포털)과 스레드(reply_to 사슬)가 보는 최근 본문 줄 수. 88줄/일 ≈ 3.4일치.
//  · 3일로 잡은 이유: 자동 정리가 '접수(👀·🔧) 뒤 72시간'을 기준으로 보므로, 그 안의 답장·진행 보고가
//    창 안에 들어와야 브리핑의 '답만 함(replied_open)' 이 며칠 만에 '안 읽음'으로 뒤집히지 않는다.
const QQ_RECENT_ROWS = 300;
// queue_head 처럼 '최신 1건'만 필요한 곳의 창 — 대상·@멘션을 찾을 만큼만 본다.
const QQ_HEAD_ROWS = 60;
/** 한 줄만 전체 칸으로 읽어 qqRows_ 와 같은 모양으로 돌려준다(id 가 비면 null). */
function qqRowOf_(ctx, rowNumber) {
  const row = ctx.sh.getRange(rowNumber, 1, 1, ctx.width).getValues()[0] || [];
  const o = { __row: rowNumber };
  for (let j = 0; j < ctx.head.length; j++) {
    const k = ctx.head[j];
    if (!k) continue;
    o[k] = row[j] === undefined ? '' : row[j];
  }
  return String(o.id == null ? '' : o.id).trim() ? o : null;
}
/**
 * 시트를 **한 번** 훑어 목록·브리핑·받은편지함이 함께 쓰는 재료를 만든다(2026-12-03).
 *  · counts   — 전 시트의 상태별 건수(창 밖 역사까지 정확). DONE·FAILED 도 여기서 센다.
 *  · rows     — 오래된 것 → 새것: ⑴ 최근 창 밖의 '아직 안 끝난' 줄 ⑵ 최근 N줄 전체
 *  · scanned  — 이번에 훑은 데이터 줄 수(전 시트 = last-1) — 예전 scanned 와 같은 뜻
 *  · scanned_open / scanned_recent — 본문을 읽은 줄 수(열린 줄 / 최근 줄)
 *  opts.open === false 면 열린 줄 본문을 읽지 않는다, opts.counts === true 면 상태 칸만 훑어 건수만 낸다
 *  (queue_head = {open:false, counts:true} — 최근 N줄 + 열린 줄 개수, 가장 싸다).
 *  상태 칸이 없는 예전 시트면 최근 N줄만으로 동작한다(예전과 같은 모양).
 */
function qqScan_(ctx, recentMax, opts) {
  const last = Number(ctx.sh.getLastRow()) || 0;
  const recent = Math.max(1, Number(recentMax) || QQ_RECENT_ROWS);
  const wantOpen = !(opts && opts.open === false);
  const wantCounts = wantOpen || !!(opts && opts.counts === true);   // 개수만 필요하면 상태 칸만 훑는다(queue_head)
  if (last < 2) return { rows: [], counts: {}, scanned: 0, scanned_open: 0, scanned_recent: 0, total: 0, recent: recent };
  const total = last - 1;
  const from = Math.max(2, last - recent + 1);
  const stCol = ctx.head.indexOf('status') + 1;
  const counts = {};
  const openRows = [];
  if (wantCounts && stCol > 0 && from > 2) {
    const sts = ctx.sh.getRange(2, stCol, from - 2, 1).getValues();   // 창 위쪽만 · 한 칸
    for (let i = 0; i < sts.length; i++) {
      const st = String((sts[i] && sts[i][0]) == null ? '' : (sts[i] && sts[i][0])).trim().toUpperCase();
      if (st) counts[st] = (counts[st] || 0) + 1;
      if (wantOpen && QQ_OPEN_STATUS[st]) openRows.push(2 + i);
    }
  }
  const out = [];
  for (let i = 0; i < openRows.length; i++) { const o = qqRowOf_(ctx, openRows[i]); if (o) out.push(o); }
  const recentRows = qqRows_(ctx, recent);
  for (let i = 0; i < recentRows.length; i++) {
    out.push(recentRows[i]);
    if (wantCounts) {
      const st = String(recentRows[i].status == null ? '' : recentRows[i].status).trim().toUpperCase();
      if (st) counts[st] = (counts[st] || 0) + 1;
    }
  }
  return { rows: out, counts: counts, scanned: total, scanned_open: openRows.length,
    scanned_recent: recentRows.length, total: total, recent: recent };
}

/** 그 줄을 읽어 넘긴 칸만 바꿔 다시 쓴다(모르는 칸은 그대로 보존). */
function qqUpdateRow_(ctx, rowNumber, patch) {
  const row = ctx.sh.getRange(rowNumber, 1, 1, ctx.width).getValues()[0];
  for (let j = 0; j < ctx.head.length; j++) {
    const k = ctx.head[j];
    if (k && Object.prototype.hasOwnProperty.call(patch, k)) row[j] = patch[k];
  }
  ctx.sh.getRange(rowNumber, 1, 1, ctx.width).setValues([row]);
}

function qqLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1500)) throw qqErr_('busy', '다른 저장이 진행 중이에요. 잠시 뒤 다시 시도해주세요.');
  try { return fn(); } finally { lock.releaseLock(); }
}

// ── 해시·가림 (CommandQueue.gs 와 같은 규칙) ─────────────
/** 키 순서에 흔들리지 않는 JSON — hub-agent lib/approval.js 의 canonicalJson 과 같은 규칙. */
function qqCanonical_(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v !== 'object') return JSON.stringify(v);
  if (Object.prototype.toString.call(v) === '[object Array]') {
    const arr = [];
    for (let i = 0; i < v.length; i++) arr.push(qqCanonical_(v[i]));
    return '[' + arr.join(',') + ']';
  }
  const keys = [];
  for (const k in v) { if (Object.prototype.hasOwnProperty.call(v, k) && v[k] !== undefined) keys.push(k); }
  keys.sort();
  const parts = [];
  for (let i = 0; i < keys.length; i++) parts.push(JSON.stringify(keys[i]) + ':' + qqCanonical_(v[keys[i]]));
  return '{' + parts.join(',') + '}';
}
function qqHash_(s) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s == null ? '' : s), Utilities.Charset.UTF_8);
  let o = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = (bytes[i] + 256) % 256;
    o += (b < 16 ? '0' : '') + b.toString(16);
  }
  return o;
}
/** payload(시트의 JSON 문자열)의 승인 해시 = canonical JSON 의 SHA-256(hex). */
function qqHashPayload_(payload) {
  let obj = {};
  try { obj = JSON.parse(String(payload || '{}')); } catch (_) { obj = {}; }
  return qqHash_(qqCanonical_(isObj(obj) ? obj : {}));
}

/** 화면·기록에 내보내기 전 가림: 비밀 키·토큰 모양·주민/전화번호 → [REDACTED]
 *  max 를 주지 않으면(또는 0 이하) 시트 셀 한도(QQ_CELL_MAX)만 적용한다 — 대화 본문·답장은 자르지 않는다(2026-11-26). */
function qqMask_(s, max) {
  let t = String(s == null ? '' : s);
  const sk = secretKey();
  if (sk && sk.length >= 8) t = t.split(sk).join('[REDACTED]');
  t = t.replace(/(auth_token|token|password|pwd|secret|client_secret|api_?key)\s*[:=]\s*\S+/gi, '$1=[REDACTED]');
  t = t.replace(/\b\d{6}[-– ]?[1-4]\d{6}\b/g, '[REDACTED]')
       .replace(/\b01[016789][-– ]?\d{3,4}[-– ]?\d{4}\b/g, '[REDACTED]')
       .replace(/\b0(?:2|3[1-9]|[4-6]\d|70)[-– ]?\d{3,4}[-– ]?\d{4}\b/g, '[REDACTED]');
  const lim = (max === undefined || max === null || Number(max) <= 0) ? QQ_CELL_MAX : Math.min(Number(max), QQ_CELL_MAX);
  return t.length > lim ? t.slice(0, Math.max(0, lim - 1)) + '…' : t;
}

function qqParse_(s) {
  if (!s) return {};
  if (isObj(s)) return s;
  try { const o = JSON.parse(String(s)); return isObj(o) ? o : {}; } catch (_) { return {}; }
}

// payload 안의 "target" 만 문자열에서 바로 꺼내는 정규식 (2026-11-25 — 목록 필터의 사전 거르기)
const QQ_TARGET_JSON_RE = /"target"\s*:\s*(?:"([^"]{0,32})"|([^",}\s]{1,32}))/;
// 답장 추적용 — 행마다 JSON 을 풀지 않고 reply_to 문자열만 싸게 본다(2026-11-25 v27).
const QQ_REPLY_JSON_RE = /"reply_to"\s*:\s*"([A-Za-z0-9._:-]{1,60})"/;
/**
 * 목록 필터용 target — **qqItem_ 을 만들지 않고** 시트 한 줄에서 싸게 읽는다.
 *  v25 는 target 필터에서도 행마다 qqItem_(payload 파싱 + 가림 정규식 + 속성 읽기 4~5회)을 돌려
 *  400행이면 50초를 넘겼다(2026-11-25 실측). 값의 최종 판정은 여전히 qqItem_ 이 하고,
 *  여기서는 무거운 일을 할 행을 고르는 데만 쓴다. 없으면 'notebook'(qqItem_ 의 기본값과 같다).
 */
function qqRowTarget_(r) {
  const raw = r && r.payload;
  if (isObj(raw)) {
    const t = String(raw.target == null ? '' : raw.target).trim().toLowerCase();
    return t ? clip(t, 12) : 'notebook';
  }
  if (!raw) return 'notebook';
  const m = QQ_TARGET_JSON_RE.exec(String(raw));
  if (!m) return 'notebook';
  const t = String(m[1] != null ? m[1] : m[2]).trim().toLowerCase();
  return t ? clip(t, 12) : 'notebook';
}

/**
 * 그 비서를 가리키는 @이름들 — 싸구려 멘션 판정용(2026-12-02).
 *  · 이름 표는 qqMentionMap_ 그대로 쓴다(60초 캐시 — 드라이브 읽기가 늘지 않는다).
 *  · 긴 이름부터 — `@피원` 이 `@피` 처럼 잘려 쓰이지 않게.
 */
function qqMentionLabelsOf_(id, fresh) {
  const me = String(id == null ? '' : id).trim().toLowerCase();
  const out = [];
  if (!me) return out;
  const map = qqMentionMap_(fresh);
  Object.keys(map).forEach(function (k) {
    if (k.charAt(0) === '@' && map[k] === me) out.push(k);
  });
  return out.sort(function (a, b) { return b.length - a.length; });
}
/**
 * 목록 필터용 '본문이 이 비서를 @로 불렀나' — **qqItem_ 을 만들지 않고** payload 문자열만 본다.
 *  · 2026-12-02 — target 칸이 portal·다른 비서여도 본문에 @피투 가 있으면 그 비서 앞 말이다.
 *    예전에는 이 줄을 목록에서 통째로 걸러, target 필터로 큐를 읽는 비서가 자기를 부른 말을 놓쳤다.
 *  · 최종 판정은 늘 qqItem_ 의 mentions 가 한다 — 여기서는 무거운 일을 할 줄만 고른다.
 *  · '협업 필요' 줄의 @없는 이름은 여기서 못 본다(문자열에 '@' 가 없으면 바로 넘긴다) —
 *    그 줄은 대개 대상(target)도 함께 적혀 오고, 목록의 mentions 로는 그대로 보인다.
 */
function qqMayMention_(r, id) {
  const raw = r && r.payload;
  if (!raw) return false;
  const s = String(raw);
  const me = String(id == null ? '' : id).trim().toLowerCase();
  // 2026-12-03 — 협업 답장의 원 요청자 알림(payload.notify)로도 나를 부른다(대상은 portal·다른 비서여도).
  if (me && s.indexOf('"notify"') >= 0 && s.indexOf('"' + me + '"') >= 0) return true;
  if (s.indexOf('@') < 0) return false;
  const labels = qqMentionLabelsOf_(me, false);
  for (let i = 0; i < labels.length; i++) if (s.indexOf(labels[i]) >= 0) return true;
  return false;
}

/** 목록에 보일 한 줄 요약 — 긴 프롬프트는 줄이고 가린다. payload 원문은 내보내지 않는다.
 *  · 대화(kind='chat')는 요약이 아니라 **말풍선 본문 그 자체**다 — 줄바꿈을 살리고 자르지 않는다(2026-11-26).
 *  · 웹훅으로 받는 비서도 이 값을 그대로 읽으므로, 여기서 자르면 요청을 못 읽는다. */
function qqSummary_(type, p) {
  let s = '';
  if (type === 'git_pull') s = '코드 최신화 (git pull --ff-only)';
  else if (type === 'toss_sync') s = '토스증권 → 가계부 동기화';
  else if (type === 'claude_prompt') {
    const eng = String(p.engine || '').toLowerCase();
    const kind = String(p.kind || '').toLowerCase();
    // 큐가 붙인 [워커 규칙] 은 실행 규칙이지 사람이 읽을 내용이 아니다 — 요약에서는 뗀다(2026-11-25).
    const raw = qqStripWorkerNote_(p.prompt);
    if (kind === 'chat' || kind === 'approval') {
      // 대화는 '클로드: ' 접두사도, 160자 컷도, 공백 뭉개기도 없다. 원문 그대로(줄바꿈 보존).
      return qqMask_(raw.replace(/\r\n?/g, '\n'), QQ_CELL_MAX);
    }
    // 2026-11-26 — '클로드: ' 접두사와 160자 컷을 없앴다. kind 가 한 번이라도 빠지면
    //  (다른 창구가 바깥에 kind 를 적어 보낸 경우) 대화가 잘린 '오더 요약'으로 저장돼 보였다.
    //  이제 오더 요약도 본문 그대로다(줄바꿈만 한 줄로). 자르는 기준은 시트 셀 한도 하나뿐.
    const body = raw.replace(/\s+/g, ' ');
    s = body +
      (String(p.mode || '').toLowerCase() === 'edit' ? ' (파일 수정)' : '') +
      (eng && eng !== 'auto' ? ' · 엔진 ' + eng : '');
  } else if (type === 'content_draft') {
    s = 'AI 초안 → ' + String(p.content_id || '(카드 없음)') + ' · ' + (p.format === 'video' ? '영상 대본' : (p.mode === 'rewrite' ? '블로그 새로 쓰기' : '블로그'));
  } else if (type === 'product_extract') {
    s = '상품 수집 → ' + String(p.content_id || '(카드 없음)') + ' · 사진 ' + (Number(p.max_images) || 6) + '장까지' + (p.auto_render === true ? ' · 이어서 영상 렌더' : '');
  } else if (type === 'git_push') s = '깃 푸시 → ' + String(p.branch || '(브랜치 없음)');
  else if (type === 'smartstore_api_relay') s = '스마트스토어 API ' + String(p.op || '');
  else s = Object.keys(p).length ? Object.keys(p).join(', ') : '(내용 없음)';
  return qqMask_(s, QQ_CELL_MAX);
}

/** 시트 한 줄 → 화면용 항목 */
function qqItem_(r) {
  const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
  const type = String(r.type == null ? '' : r.type).trim();
  const p = qqParse_(r.payload);
  const expMs = Date.parse(String(r.approval_expires_at || ''));
  return {
    id: clip(r.id, 40),
    type: type,
    workspace: clip(r.workspace, 40),
    status: st,
    risk_level: clip(r.risk_level, 10).toUpperCase() || 'LOW',
    created_at: clip(r.created_at, 40),
    // 누가·언제 집어 갔는지 — 포털이 '실행 중 경과 시간'을 접수 시각이 아니라 실제 시작 시각으로 셉니다.
    claimed_at: clip(r.claimed_at, 40),
    // 2026-11-18 야간 무인 — started_at(첫 점유)과 beat_at(마지막 신호)을 따로 읽는다.
    //   claimed_at 은 이제 touch 로 움직이지 않으므로 경과 시간이 맞게 흐르고,
    //   beat_at 이 20분 넘게 끊길 때만 '정체'로 본다(노트북이 살아서 도는 중인 것과 구분).
    started_at: clip(r.started_at, 40),
    beat_at: clip(r.beat_at, 40),
    claimed_by: clip(r.claimed_by, 20),
    finished_at: clip(r.finished_at, 40),
    duration_ms: r.duration_ms === '' || r.duration_ms == null ? null : Number(r.duration_ms),
    exit_code: r.exit_code === '' || r.exit_code == null ? null : Number(r.exit_code),
    attempts: Number(r.attempts || 0),
    // 누가 낸 오더인가(portal · pi1 · pi2) — 회의실 말풍선 색·필터가 이 값을 쓴다.
    source: clip(String(r.source == null ? '' : r.source).trim().toLowerCase(), 20),
    // 대화 답장·실행 결과는 자르지 않는다 — 시트 셀 한도까지만(2026-11-26).
    result: qqMask_(r.result, QQ_CELL_MAX),
    error: qqMask_(r.error, QQ_CELL_MAX),
    approval_by: clip(r.approval_by, 20),
    branch: clip(r.branch, 120),
    block_reason: qqMask_(r.block_reason, 400),
    diff_summary: clip(r.diff_summary, 200),
    changed_files: qqMask_(r.changed_files, 400),
    approval_at: clip(r.approval_at, 40),
    auto_approved: String(r.approval_by == null ? '' : r.approval_by).trim().toLowerCase() === 'auto',
    approval_expires_at: clip(r.approval_expires_at, 40),
    expires_in_ms: st === 'WAITING_APPROVAL' && isFinite(expMs) ? Math.max(0, expMs - Date.now()) : null,
    // 대화(kind='chat')와 @멘션(target) — 예전 줄에는 없으니 빈 값으로 내려간다.
    kind: clip(String(p.kind == null ? '' : p.kind).toLowerCase(), 12),
    target: clip(String(p.target == null ? '' : p.target).toLowerCase(), 12),
    // 본문에서 알아본 멘션 id 배열(2026-11-25 v27) — 비서가 이름 문자열 검색으로 놓치지 않게.
    //  target 도 함께 넣는다(누구 앞으로 왔는지 배열 하나로 보이게). 'all' 은 사람이 아니라 뺀다.
    mentions: (function () {
      // 2026-11-26 — '협업 필요' 줄에 @ 없이 적은 이름도 여기 들어온다(자기 자신은 뺀다).
      // 2026-12-03 — 협업 답장의 원 요청자 알림(payload.notify)도 같은 목록에 들어간다(qqCalledIds_).
      return qqCalledIds_(p, r.source);
    })(),
    // 🤝 협업 답장이 부른 원 요청자(2026-12-03) — 화면이 `@부이 원 요청자` 칩을 그리고, 받은편지함은 참고용으로 준다.
    notify: qqNotifyIds_(p),
    // 답장 추적(2026-11-25 v27) — 이 오더가 답장이면 원본 id, 끝난 오더면 누가 처리했는지.
    //  오더 id 는 대소문자를 가리므로(Q-2026…) reply_to 는 그대로 둔다.
    reply_to: clip(String(p.reply_to == null ? '' : p.reply_to).trim(), 60),
    // 2026-11-25 — 처리한 비서(claimed_by)가 버어진 옛 줄·다른 비서가 reply_to 로 마감한 줄도
    //  답장자를 걺지 않게 발신자(source)로 채운다(화면이 '포털이 답한 것'처럼 보이던 문제).
    replied_by: (function () {
      if (st !== 'DONE' && st !== 'FAILED' && st !== 'REVIEW_NEEDED' && st !== 'TIMEOUT_REVIEW') return '';
      var by = String(r.claimed_by == null ? '' : r.claimed_by).trim().toLowerCase();
      if (!by) by = String(r.source == null ? '' : r.source).trim().toLowerCase();
      return clip(by, 20);
    })(),
    summary: qqSummary_(type, p),
    // 📎 첨부(2026-11-27) — 화면이 말풍선에 사진·파일 칩을 그린다. 본체는 Drive 에 있다(file_get).
    files: qqFileVec_(p.files, false),
    // 📁 보고자료(2026-12-07) — 드라이브 폴더에 올린 보고서 링크. 화면이 말풍선에 링크 칩으로 그린다.
    report_links: qqReportLinksVec_(p.report_links),
    // 🔔 레이 님이 결정해야 하는가 — 실행 승인 대기 + 아직 결정 안 한 승인 요청(2026-11-27)
    needs_decision: st === 'WAITING_APPROVAL' ||
      (String(p.kind || '').toLowerCase() === 'approval' && st === 'PENDING'),
    approval: (function () {
      const isReq = String(p.kind || '').toLowerCase() === 'approval';
      const note = String(r.approval_note == null ? '' : r.approval_note);
      const dec = qqDecisionOf_(r);
      if (!isReq && !dec) return null;
      return { request: isReq, title: clip(String(p.title == null ? '' : p.title), QQ_APPROVAL_TITLE_MAX),
        risk: clip(String(p.risk == null ? '' : p.risk), 20), ref: clip(String(p.ref == null ? '' : p.ref), 60),
        due: clip(String(p.due == null ? '' : p.due), 40), decision: dec,
        decided_at: clip(r.approval_at, 40), note: qqMask_(note.replace(/^[✅⏸🚫]\S*\s*(승인|보류|거절)\s*(—\s*)?/, ''), 300) };
    })()
  };
}

// ── 워크스페이스 ────────────────────────────────────
function qqWorkspaces_() {
  const raw = qqProp_(QQ_PROP_WS) || QQ_WS_DEFAULT;
  return String(raw).split(',').map(function (s) { return s.trim(); }).filter(function (s) { return !!s; }).slice(0, 20);
}
function qqCheckWorkspace_(name) {
  const ws = String(name);
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(ws) || ws === '.' || ws === '..') {
    throw qqErr_('workspace', '작업 위치 이름이 올바르지 않아요.');
  }
  if (qqWorkspaces_().indexOf(ws) < 0) throw qqErr_('workspace', '허용되지 않은 작업 위치예요: ' + clip(ws, 40));
}

// ── 오더 접수 payload ────────────────────────────────
/** 워커가 읽는 payload 모양으로 만든다(JSON 문자열). git_pull·toss_sync 는 빈 객체. */
function qqPayloadOf_(type, p, queueId, srcHint) {
  if (type === 'content_render') return qqRenderPayloadOf_(p);
  if (type === 'content_draft') return qqDraftPayloadOf_(p);
  if (type === 'product_extract') return qqProductPayloadOf_(p);
  if (type !== 'claude_prompt') return '{}';
  const raw = isObj(p) ? String(p.prompt == null ? '' : p.prompt) : String(p == null ? '' : p);
  const chatKind = isObj(p) && String(p.kind || '').toLowerCase() === 'chat' && String(p.mode || '').toLowerCase() !== 'edit';
  const promptMax = chatKind ? QQ_MAX_PROMPT_CHAT : QQ_MAX_PROMPT;
  if (raw.length > promptMax) throw qqErr_('too_long', (chatKind ? '말이' : '오더가') + ' 너무 길어요(' + promptMax + '자 이내로 적어주세요).');
  const prompt = raw.trim();
  if (!prompt) throw qqErr_('bad_request', '오더 내용을 적어주세요.');
  const edit = isObj(p) && String(p.mode || '').toLowerCase() === 'edit';
  const out = { prompt: prompt, mode: edit ? 'edit' : 'ask' };
  // 🏷️ 역할 칩(2026-12-14) — queueEnqueue 가 배정한 역할 이름을 남긴다(@조사 → role:'조사', target:cue2).
  const roleOf = String((isObj(p) && p.role) || '').trim();
  if (QQ_ROLES[roleOf]) out.role = roleOf;
  // AI 엔진(auto · claude · agy · freellmapi) — auto 는 굳이 싣지 않는다(워커 기본값과 같은 뜻).
  const engine = qqEngineOf_(p);
  if (engine !== 'auto') out.engine = engine;
  // 2026-11-25 통합 회의실 — kind='chat' 이면 노트북이 코드가 아니라 '답장'을 만든다(같은 claude_prompt 큐).
  // target 은 @멘션(누구에게). 둘 다 노트북 lib/chat.js 가 읽는다. 모르는 값은 싣지 않는다.
  if (isObj(p) && String(p.kind || '').toLowerCase() === 'chat') out.kind = 'chat';
  // 2026-11-27 — 📣 알림(답장 불필요): 접수 순간 닫히고 받는 비서 받은편지함에 한 번 간다. 결정 알림·공지용.
  if (isObj(p) && p.notice === true && out.kind === 'chat') out.notice = true;
  // 2026-12-03 — 🔧 답장 종류를 비서가 직접 밝힌다: done:true = 결과 보고(원글 닫음) · progress:true = 착수·중간 보고(열어 둠).
  //  문장 판정(qqReplyIsProgress_)보다 앞선다. 둘 다 오면 done 이 이긴다.
  if (isObj(p) && out.kind === 'chat') {
    if (p.done === true || p.final === true) out.done = true;
    else if (p.progress === true) out.progress = true;
  }
  // 2026-11-27 — 🔔 승인 요청. 레이 님(포털) 앞으로만 가고, 레이 님이 결정할 때까지 PENDING 으로 남는다(승인함에 모인다).
  //  실행 오더가 아니므로 mode 는 늘 ask, 대상은 늘 portal. 제목·위험 종류·관련 오더·기한은 선택.
  const isApproval = isObj(p) && String(p.kind || '').toLowerCase() === 'approval';
  if (isApproval) {
    out.mode = 'ask';
    out.kind = 'approval';
    out.target = 'portal';
    const firstLine = prompt.split(/\r?\n/)[0].replace(/\s+/g, ' ').trim();
    out.title = clip((String(p.title == null ? '' : p.title).replace(/\s+/g, ' ').trim() || firstLine).replace(/^(\s*@\S+)+\s*/, '').trim(), QQ_APPROVAL_TITLE_MAX);
    const risk = String(p.risk == null ? '' : p.risk).replace(/\s+/g, ' ').trim();
    if (risk) out.risk = clip(risk, 20);
    const ref = String(p.ref == null ? '' : p.ref).trim();
    if (ref && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,59}$/.test(ref)) out.ref = ref;
    const due = String(p.due == null ? '' : p.due).trim();
    if (due) out.due = clip(due, 40);
  }
  // 📎 첨부(2026-11-27) — 사진·서류는 Drive 에 있고 여기에는 {id,n,s,m} 만 싣는다.
  //  payload 상한(4,000자)이 있어 본체를 실을 수 없다. 대화·오더 어느 쪽에도 붙일 수 있다.
  //  2026-12-07 — 📁 인라인 보고서({name, content})는 **드라이브 보고자료 폴더에 올리고 링크만** 싣는다
  //   (payload.report_links). `files` 가 문자열 URL 배열이던 옛 창구도 그대로 받는다.
  if (isObj(p) && (p.files != null || p.report_files != null || p.report_links != null)) {
    if (p.files != null && !Array.isArray(p.files)) throw qqErr_('bad_request', '첨부(files)는 목록이어야 해요.');
    if (p.report_files != null && !Array.isArray(p.report_files)) throw qqErr_('bad_request', '보고자료(report_files)는 목록이어야 해요.');
    const all = (Array.isArray(p.files) ? p.files : []).concat(Array.isArray(p.report_files) ? p.report_files : []);
    const split = qqSplitFiles_(all, true);
    const fl = qqFileVec_(split.files, true);
    let links = qqReportLinksVec_(p.report_links);
    if (split.reports.length || split.links.length) {
      // 보고서 본문은 payload 로 내려가지 않는다 — 링크 JSON 만 늘어난다(링크 하나 ≤ 200자 + 이름 120자).
      //  지금 한도(대화 10,000자/12,000자 · 오더 2,000자/4,000자)에서는 최대치끼리도 들어가지만,
      //  한도를 나중에 좁히면 **드라이브에 파일을 만들기 전에** 막아야 한다(실패한 접수에 고아 파일을 남기지 않게).
      const nRep = Math.min(REPORT_MAX_FILES, split.reports.length) + split.links.length;
      const payloadRoom = (chatKind ? QQ_MAX_PAYLOAD_CHAT : QQ_MAX_PAYLOAD) - prompt.length - 200;
      if ((200 + REPORT_NAME_MAX) * nRep > payloadRoom) {
        throw qqErr_('too_long', '말이 너무 길어요 — 보고자료를 붙이려면 본문을 줄이거나 파일 수를 줄여주세요.');
      }
      const reps = split.reports.slice(0, REPORT_MAX_FILES);
      for (let i = 0; i < reps.length; i++) {
        const r = reps[i];
        // 2026-12-13 A-6 — 오더 본문(제목)을 같이 넘겨 프로젝트 서랍(플래너북·묘한살림·위촉·생활)을 고른다.
        const up = reportUpload_(r, { author: (isObj(p) && p.source) || srcHint, queueId: queueId, project: prompt });
        links.push({ id: up.id, n: up.name, url: up.url, author: up.author, at: up.at });
      }
      for (let i = 0; i < split.links.length; i++) links.push({ url: split.links[i].url, n: split.links[i].n });
      links = qqReportLinksVec_(links);
    }
    if (fl.length) {
      if (JSON.stringify(fl).length > QQ_FILE_FILES_CHARS) {
        throw qqErr_('too_long', '첨부 이름이 너무 길어요 — 이름을 짧게 바꾸거나 파일 수를 줄여주세요.');
      }
      out.files = fl;
    }
    if (links.length) {
      if (JSON.stringify(links).length > REPORT_LINKS_CHARS) {
        throw qqErr_('too_long', '보고자료 링크가 너무 많아요 — 한 번에 ' + REPORT_LINKS_MAX + '개까지 붙일 수 있어요.');
      }
      out.report_links = links;
    }
  }
  // 2026-11-27 — 'notebook' 도 그대로 싣는다(예전에는 기본값이라며 지웠다).
  //  노트북은 kind='chat' 이면 target==='notebook' 인 줄만 집어 가므로(hub-agent CommandQueue.gs
  //  cqForNotebook_ · lib/targets.js), 여기서 지우면 @노트북 대화·🌿어사이드가 점유되지 않고
  //  PENDING 으로 남는다. 비-chat 오더는 target 이 비어 있어 동작이 같다. (승인 요청은 늘 portal)
  //
  // 2026-11-30 — target 누락으로 대화가 조용히 묻히던 것 방지(1ww3: 본문 @노트북만 있고 target 키가 없어
  //  3일 동안 아무도 집지 않았다). 명시한 target 이 없으면 본문 @멘션으로 대상을 정하고, 그래도 없으면
  //  대화(kind='chat')는 missing_target 으로 **접수 거절**한다 — PENDING 으로 남겨 두면 '받는 비서 없는 말'이 되어
  //  대기 건수만 부풀고 아무도 읽지 않는다. (실행 오더는 target 이 원래 선택값이라 그대로 둔다)
  let target = isApproval ? 'portal' : qqTargetOf_(p);
  if (!target && !isApproval) {
    const ms = qqMentionAll_(prompt, QQ_MENTION_MAX, true);
    if (ms.length === 1) target = ms[0];                     // 본문 @에이전트가 정확히 1명 → 그 비서 앞으로
    else if (ms.length > 1) target = ms[0];                  // 여럿이면 첫 멘션(예전과 같은 규칙, 조용히 묻히지 않게 target 을 싣는다)
  }
  if (!target && out.kind === 'chat') {
    throw qqErr_('missing_target', '대상이 없어요 — 대상을 고르거나 본문에 @이름을 한 명만 적어 주세요(대화는 받는 비서가 없으면 아무도 읽지 않아요).');
  }
  if (target) out.target = target;
  // 답장 추적(2026-11-25 v27) — 어느 오더에 대한 답장인지(선택). 비서끼리 중복 답장을 막는다.
  const replyTo = String((isObj(p) && p.reply_to) || '').trim();
  if (replyTo) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,59}$/.test(replyTo)) {
      throw qqErr_('bad_request', 'reply_to 는 오더 id 형식이어야 해요(예: Q-20261125-180306-29rx).');
    }
    out.reply_to = replyTo;
  }
  return JSON.stringify(out);
}
/**
 * AI 초안(content_draft) payload — 허브 gas/Orders.gs hubDraftPayload_ 가 만든 모양을 그대로 통과시킨다(2026-12-27).
 *  · 여기서는 모양·크기만 본다. 문단 해시 대조는 허브(보내기 전)와 노트북 lib/draft.js validate() 가 한다.
 *  · 모르는 칸은 버리지 않고 거절한다 — 조용히 버리면 허브가 새 칸을 더했을 때 아무도 모르게 사라진다.
 */
const QQ_DRAFT_KEYS = ['content_id', 'brand', 'format', 'concept', 'memo_sha256', 'ask', 'media', 'mode',
  'compliance', 'length_sec', 'payload_source', 'blocks', 'facts'];
function qqDraftPayloadOf_(p) {
  const o = isObj(p) ? p : {};
  Object.keys(o).forEach(function (k) {
    if (QQ_DRAFT_KEYS.indexOf(k) < 0) throw qqErr_('bad_request', '초안 오더에 모르는 칸이 있어요: ' + clip(k, 40));
  });
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(String(o.content_id == null ? '' : o.content_id))) throw qqErr_('bad_request', 'content_id 는 영숫자·_·- 만, 40자 이내여야 해요.');
  if (QQ_RENDER_BRANDS.indexOf(o.brand) < 0) throw qqErr_('bad_request', '트랙(brand)이 올바르지 않아요.');
  if (['blog', 'video'].indexOf(o.format) < 0) throw qqErr_('bad_request', 'format 은 blog·video 중 하나예요.');
  if (o.mode !== undefined && ['preserve', 'rewrite'].indexOf(o.mode) < 0) throw qqErr_('bad_request', 'mode 는 preserve·rewrite 중 하나예요.');
  if (!/^[0-9a-f]{64}$/.test(String(o.memo_sha256 || ''))) throw qqErr_('bad_request', '원문 해시(memo_sha256)가 필요해요.');
  ['concept', 'ask', 'compliance', 'facts'].forEach(function (k) {
    if (o[k] !== undefined && !isObj(o[k])) throw qqErr_('bad_request', k + ' 모양이 올바르지 않아요.');
  });
  if (o.media !== undefined && (!Array.isArray(o.media) || o.media.length > 25)) throw qqErr_('bad_request', '사진은 25장까지예요.');
  if (o.blocks !== undefined && (!Array.isArray(o.blocks) || o.blocks.length > 60)) throw qqErr_('bad_request', '원문은 60문단까지예요.');
  if (o.payload_source !== undefined && ['inline', 'drive'].indexOf(o.payload_source) < 0) throw qqErr_('bad_request', 'payload_source 가 올바르지 않아요.');
  return JSON.stringify(o);
}
/**
 * 상품 수집(product_extract) payload — 허브 gas/Orders.gs hubProductExtractPayload_ 가 만든 모양을 그대로 통과시킨다(2026-12-28).
 *  · 쇼핑몰 허용 목록은 허브(gas/Product.gs)와 노트북(lib/product_extract.js validate)이 본다. 여기서는 https 와 모양·크기만.
 *  · 초안과 같이 모르는 칸은 버리지 않고 거절한다.
 */
const QQ_PRODUCT_KEYS = ['content_id', 'brand', 'url', 'max_images', 'seconds', 'auto_render', 'track', 'force', 'facts', 'images'];
function qqProductPayloadOf_(p) {
  const o = isObj(p) ? p : {};
  Object.keys(o).forEach(function (k) {
    if (QQ_PRODUCT_KEYS.indexOf(k) < 0) throw qqErr_('bad_request', '상품 오더에 모르는 칸이 있어요: ' + clip(k, 40));
  });
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(String(o.content_id == null ? '' : o.content_id))) throw qqErr_('bad_request', 'content_id 는 영숫자·_·- 만, 40자 이내여야 해요.');
  if (QQ_RENDER_BRANDS.indexOf(o.brand) < 0) throw qqErr_('bad_request', '트랙(brand)이 올바르지 않아요.');
  if (typeof o.url !== 'string' || !/^https:\/\/[^\s\/]+\/?\S*$/i.test(o.url) || o.url.length > 2000) throw qqErr_('bad_request', '상품 링크는 https 주소여야 해요.');
  if (o.max_images !== undefined && !(Number.isInteger(o.max_images) && o.max_images >= 1 && o.max_images <= 6)) throw qqErr_('bad_request', '사진은 1~6장이에요.');
  if (o.seconds !== undefined && !(typeof o.seconds === 'number' && o.seconds >= 12 && o.seconds <= 45)) throw qqErr_('bad_request', '길이는 12~45초예요.');
  ['auto_render', 'force'].forEach(function (k) {
    if (o[k] !== undefined && typeof o[k] !== 'boolean') throw qqErr_('bad_request', k + ' 는 true·false 여야 해요.');
  });
  if (o.track !== undefined && ['challenge', 'commerce'].indexOf(o.track) < 0) throw qqErr_('bad_request', 'track 은 challenge·commerce 중 하나예요.');
  if (o.facts !== undefined && !isObj(o.facts)) throw qqErr_('bad_request', 'facts 모양이 올바르지 않아요.');
  if (o.images !== undefined && (!Array.isArray(o.images) || o.images.length > 12 || o.images.some(function (u) {
    return typeof u !== 'string' || !/^https:\/\/\S+$/i.test(u) || u.length > 500;
  }))) throw qqErr_('bad_request', '사진 주소는 https 로 12개까지예요.');
  const text = JSON.stringify(o);
  if (text.length > 3500) throw qqErr_('too_long', '상품 오더가 너무 길어요.');   // 허브 RENDER_MAX_PAYLOAD_CHARS 와 같은 값
  return text;
}
/**
 * 영상 렌더(content_render) payload 검증 — 노트북 lib/render.js validate() 와 같은 규칙.
 * 경로는 받지 않는다: content_id 와 파일 '이름'만(위치는 노트북 .env 가 정한다).
 * 2026-11-27 — mode:'mv'(뮤직비디오)는 계약이 달라서 앞에서 따로 맡긴다(qqRenderMvPayloadOf_).
 */
const QQ_RENDER_BRANDS = ['daejeon_youth', 'ppiyak_kimmary'];
const QQ_RENDER_PROFILES = ['captions', 'bgm'];
const QQ_RENDER_MODE_MV = 'mv';
function qqRenderPayloadOf_(p) {
  const o = isObj(p) ? p : {};
  const contentId = String(o.content_id == null ? '' : o.content_id).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(contentId)) throw qqErr_('bad_request', 'content_id 는 영숫자·_·- 만, 40자 이내여야 해요.');
  const brand = String(o.brand == null ? '' : o.brand).trim();
  if (QQ_RENDER_BRANDS.indexOf(brand) < 0) throw qqErr_('bad_request', '트랙(brand)이 올바르지 않아요.');
  // 뮤직비디오 모드(2026-11-27) — 허브 gas/Orders.gs hubRenderPayload_ 와 같은 순서로(단계보다 먼저) 갈래를 탄다.
  //  모르는 mode 는 조용히 버리지 않고 거절한다 — 버리면 아래 MV 칸(mode·images·mv)이 사라진 채로
  //  'inputs 1~8 필수'에 걸려 엉뚱한 이유로 막히거나, 사진만 남은 오더가 렌더로 새어 나간다.
  const mode = String(o.mode == null ? '' : o.mode).trim().toLowerCase();
  if (mode) {
    if (mode !== QQ_RENDER_MODE_MV) throw qqErr_('bad_request', 'mode 는 mv 하나예요(일반 영상은 비워 두세요).');
    return qqRenderMvPayloadOf_(o, contentId, brand);
  }
  // 2·3단계(2026-11-20): 자막 초안(transcribe) · 마무리(finish)는 클린 마스터를 이어받으므로 원본 이름이 없다.
  // 이 함수가 payload 를 고정 키로 다시 만들기 때문에 여기서 싣지 않으면 옵션이 조용히 사라진다(컷이 그랬다).
  const stage = o.stage == null || o.stage === '' ? '' : String(o.stage);
  if (stage) return qqRenderStagePayloadOf_(o, contentId, brand, stage);
  const inputs = Array.isArray(o.inputs) ? o.inputs.map(function (s) { return String(s); }) : [];
  // 사진(2026-12-15) — 허브 hubRenderPayload_ 는 사진만 있는 일반 오더도 보낸다(노트북 lib/render.js 가 받는다).
  //  사진 목록이 있으면 영상 0개도 받는다. 사진도 없으면 예전 규칙(영상 1~8개) 그대로.
  const images = qqRenderMvNamesOf_(o.images, 'images', QQ_RENDER_IMAGE_RE, QQ_RENDER_MAX_IMAGES, '사진(jpg·png·webp) 이름');
  if (inputs.length > 8 || (inputs.length < 1 && !images.length)) throw qqErr_('bad_request', '원본 영상 파일 이름은 1~8개여야 해요(사진만 보내려면 images 를 채워 주세요).');
  const seen = {};
  inputs.forEach(function (n) {
    if (!/^[A-Za-z0-9가-힣][A-Za-z0-9가-힣._ -]{0,79}\.(mp4|mov|m4v)$/i.test(n) || n.indexOf('..') >= 0) {
      throw qqErr_('bad_request', '쓸 수 없는 파일 이름이 있어요(영상 mp4·mov·m4v 이름만, 폴더·경로 금지).');
    }
    const k = n.toLowerCase();
    if (seen[k]) throw qqErr_('bad_request', '같은 파일이 두 번 들어 있어요.');
    seen[k] = true;
  });
  const profile = o.profile == null || o.profile === '' ? 'captions' : String(o.profile);
  if (QQ_RENDER_PROFILES.indexOf(profile) < 0) throw qqErr_('bad_request', '음량 종류(profile)가 올바르지 않아요.');
  const out = { content_id: contentId, brand: brand, inputs: inputs, profile: profile };
  if (!inputs.length) delete out.inputs;
  if (images.length) {
    images.forEach(function (n) { if (inputs.some(function (v) { return v.toLowerCase() === n.toLowerCase(); })) throw qqErr_('bad_request', '같은 파일이 영상·사진 양쪽에 있어요.'); });
    out.images = images;
  }
  if (o.crop_x !== undefined && o.crop_x !== null && o.crop_x !== '') {
    const cx = Number(o.crop_x);
    if (!isFinite(cx) || cx < 0 || cx > 1) throw qqErr_('bad_request', 'crop_x 는 0~1 사이 숫자여야 해요.');
    out.crop_x = cx;
  }
  // 잘라낼 구간(초) — 2026-11-20. 이 함수가 payload 를 고정 키로 다시 만들기 때문에 여기서 싣지 않으면 컷이 조용히 사라진다.
  const cuts = qqRenderCutsOf_(o.cuts, inputs.length);
  if (cuts.length) out.cuts = cuts;
  qqRenderFinalOptionsOf_(o, out);
  qqRenderVoiceOf_(o, out);
  qqRenderTemplateOptionsOf_(o, out);
  qqRenderFrameLockOf_(o, out);
  qqRenderMotionOf_(o, out);
  qqRenderPaceOf_(o, out);
  qqRenderHubExtrasOf_(o, out, inputs, images);
  return JSON.stringify(out);
}
/* ── 허브가 싣는 렌더 옵션 통과(2026-12-15) ─────────────────────────────────────────────
 * 허브 gas/Orders.gs hubRenderPayload_ 가 2026-11-28~30 에 더한 칸들이 이 큐를 지나며 조용히 사라졌다
 * (이 함수들이 payload 를 고정 키로 다시 만든다 — 컷이 그랬던 11/20 과 같은 사고).
 *  · platform·karaoke·karaoke_scale·voice_clear — 노트북 lib/safezone.js · lib/karaoke.js · lib/voice_chain.js 와 같은 값
 *  · caption_options {font,size_px,karaoke_word,safe_zone} — 허브 hubRenderCaptionOptions_ 와 같은 한도
 *  · qr_overlay — 허브 hubRenderQr_ · 노트북 lib/qr_overlay.js 와 같은 한도(naver.me 추적 링크만)
 *  · design — 객체 그대로(3,000자 이내, 값 정리는 노트북 lib/design.js)
 *  · sequence·photo_seconds·xfade — 일반 영상 오더에서만(마무리 단계엔 원본이 없다)
 * 모르는 값은 조용히 버리지 않고 거절한다 — 버리면 화면과 결과가 다른 채로 렌더된다.
 */
const QQ_RENDER_PLATFORMS = ['all', 'reels', 'shorts', 'tiktok', 'off'];
const QQ_RENDER_KARAOKE = ['word', 'sweep', 'off'];
const QQ_RENDER_VOICE_CLEAR = ['off', 'light', 'strong'];
const QQ_RENDER_CAPTION_FONTS = ['Pretendard'];
const QQ_RENDER_QR_URL_RE = /^https:\/\/naver\.me\/[A-Za-z0-9_-]{1,64}$/;
const QQ_RENDER_QR_CHANNELS = ['clip', 'shorts', 'reels'];
const QQ_RENDER_DESIGN_MAX = 3000;
const QQ_RENDER_SEQ_MAX = 60;
function qqRenderHubExtrasOf_(o, out, inputs, images, finishStage) {
  const has = function (v) { return v !== undefined && v !== null && v !== ''; };
  const pick = function (key, list, label) {
    if (!has(o[key])) return;
    const v = String(o[key]).trim().toLowerCase();
    if (list.indexOf(v) < 0) throw qqErr_('bad_request', label + ' 은 ' + list.join(' · ') + ' 중 하나여야 해요.');
    out[key] = v;
  };
  pick('platform', QQ_RENDER_PLATFORMS, 'platform(올릴 곳)');
  pick('karaoke', QQ_RENDER_KARAOKE, 'karaoke(자막 연출)');
  pick('voice_clear', QQ_RENDER_VOICE_CLEAR, 'voice_clear(목소리 정리)');
  if (has(o.karaoke_scale)) {
    const v = Number(o.karaoke_scale);
    if (!isFinite(v) || v < 100 || v > 120) throw qqErr_('bad_request', 'karaoke_scale 은 100~120 사이 숫자여야 해요.');
    out.karaoke_scale = Math.round(v);
  }
  if (has(o.caption_options)) {
    const c = o.caption_options;
    if (!isObj(c)) throw qqErr_('bad_request', 'caption_options 는 객체여야 해요.');
    const font = has(c.font) ? String(c.font).trim() : 'Pretendard';
    if (QQ_RENDER_CAPTION_FONTS.indexOf(font) < 0) throw qqErr_('bad_request', 'caption_options.font 은 ' + QQ_RENDER_CAPTION_FONTS.join(' · ') + ' 중 하나여야 해요.');
    const size = has(c.size_px) ? Number(c.size_px) : 68;
    if (!isFinite(size) || Math.floor(size) !== size || size < 40 || size > 120) throw qqErr_('bad_request', 'caption_options.size_px 는 40~120 사이 정수여야 해요.');
    if (has(c.karaoke_word) && typeof c.karaoke_word !== 'boolean') throw qqErr_('bad_request', 'caption_options.karaoke_word 는 true·false 여야 해요.');
    const zone = has(c.safe_zone) ? String(c.safe_zone).trim().toLowerCase() : 'all';
    if (QQ_RENDER_PLATFORMS.indexOf(zone) < 0) throw qqErr_('bad_request', 'caption_options.safe_zone 은 ' + QQ_RENDER_PLATFORMS.join(' · ') + ' 중 하나여야 해요.');
    out.caption_options = { font: font, size_px: size, safe_zone: zone };
    if (c.karaoke_word === true) out.caption_options.karaoke_word = true;
  }
  if (has(o.qr_overlay)) {
    const q = o.qr_overlay;
    if (!isObj(q)) throw qqErr_('bad_request', 'qr_overlay 는 객체여야 해요.');
    const url = String(q.url == null ? '' : q.url).trim();
    if (!QQ_RENDER_QR_URL_RE.test(url)) throw qqErr_('bad_request', 'qr_overlay.url 은 쇼핑커넥트 추적 링크(https://naver.me/…)여야 해요.');
    const ch = String(q.channel == null ? '' : q.channel).trim().toLowerCase();
    if (QQ_RENDER_QR_CHANNELS.indexOf(ch) < 0) throw qqErr_('bad_request', 'qr_overlay.channel 은 ' + QQ_RENDER_QR_CHANNELS.join(' · ') + ' 중 하나여야 해요.');
    const num = function (v, label, min, max) {
      const n = Number(v);
      if (!isFinite(n) || n < min || n > max) throw qqErr_('bad_request', 'qr_overlay.' + label + ' 은 ' + min + '~' + max + ' 사이 숫자여야 해요.');
      return Math.round(n);
    };
    const size = num(q.size, 'size', 120, 240);
    const margin = has(q.margin) ? num(q.margin, 'margin', 8, 48) : 24;
    out.qr_overlay = { url: url, x: num(q.x, 'x', 0, 1080 - size), y: num(q.y, 'y', 0, 1920 - size), size: size, margin: margin, channel: ch };
  }
  if (has(o.design)) {
    if (!isObj(o.design)) throw qqErr_('bad_request', 'design 은 객체여야 해요.');
    if (JSON.stringify(o.design).length > QQ_RENDER_DESIGN_MAX) throw qqErr_('bad_request', 'design 이 너무 커요(' + QQ_RENDER_DESIGN_MAX + '자 이내).');
    out.design = o.design;
  }
  if (finishStage) return out;
  if (has(o.sequence)) {
    if (!Array.isArray(o.sequence)) throw qqErr_('bad_request', 'sequence 는 목록이어야 해요.');
    if (o.sequence.length > QQ_RENDER_SEQ_MAX) throw qqErr_('bad_request', 'sequence 는 ' + QQ_RENDER_SEQ_MAX + '개까지예요.');
    const r2 = function (n) { return Math.round(n * 100) / 100; };
    const seq = o.sequence.map(function (it, i) {
      if (Array.isArray(it)) {
        const from = Number(it[0]), to = Number(it[1]);
        const idx = it.length > 2 && it[2] !== null && it[2] !== undefined ? Number(it[2]) : 0;
        if (!isFinite(from) || !isFinite(to) || from < 0 || to <= from || to - from > 12) throw qqErr_('bad_request', 'sequence ' + (i + 1) + '번 구간(초)이 올바르지 않아요.');
        if (Math.floor(idx) !== idx || idx < 0 || idx >= inputs.length) throw qqErr_('bad_request', 'sequence ' + (i + 1) + '번 파일 번호가 영상 목록 밖이에요.');
        return [r2(from), r2(to), idx];
      }
      if (isObj(it) && has(it.image)) {
        const name = String(it.image);
        if (images.indexOf(name) < 0) throw qqErr_('bad_request', 'sequence ' + (i + 1) + '번 사진이 images 에 없어요.');
        const sec = Number(it.seconds);
        if (!isFinite(sec) || sec < 0.6 || sec > 15) throw qqErr_('bad_request', 'sequence ' + (i + 1) + '번 사진 길이는 0.6~15초예요.');
        return { image: name, seconds: r2(sec) };
      }
      throw qqErr_('bad_request', 'sequence ' + (i + 1) + '번 모양이 올바르지 않아요.');
    });
    if (seq.length) out.sequence = seq;
  }
  if (images.length) {
    if (has(o.photo_seconds)) {
      const v = Number(o.photo_seconds);
      if (!isFinite(v) || v < 1 || v > 15) throw qqErr_('bad_request', 'photo_seconds 는 1~15초 사이예요.');
      out.photo_seconds = Math.round(v * 100) / 100;
    }
    if (has(o.xfade)) {
      const v = Number(o.xfade);
      if (!isFinite(v) || v < 0 || v > 2) throw qqErr_('bad_request', 'xfade 는 0~2초 사이예요.');
      out.xfade = Math.round(v * 100) / 100;
    }
  }
  return out;
}
/* ── 🎵 뮤직비디오 모드 payload (2026-11-27) ─────────────────────────────────────────
 * 계약은 허브 content-hub PR #28 의 gas/Orders.gs hubRenderMvPayload_ · 노트북 lib/render.js validateMv 와 같다.
 *  일반 영상과 달리 사진(images)과 영상 컷(inputs 0~8)을 함께 받고, mv{음원·박자·가사·효과}를 보존한다.
 *  이 큐가 payload 를 고정 키로 다시 만들기 때문에 여기서 갈래를 만들지 않으면 MV 오더는
 *  'inputs 1~8 필수'에서 거절되거나 mode·images·mv 가 조용히 사라진다(mode 만 남으면 노트북이 사진 0장으로 거절).
 *  · 사진만이면 3장 이상 · 영상 컷이 1~8개 있으면 사진 0장부터 · 둘 다 없으면 거절.
 *  · 곡 파일 자체는 큐로 오지 않는다 — 허브 _bgm 보관함의 '이름'만 실린다.
 */
const QQ_RENDER_MAX_IMAGES = 25;
const QQ_RENDER_MV_MIN_IMAGES = 3;
const QQ_RENDER_IMAGE_RE = /^[A-Za-z0-9가-힣][A-Za-z0-9가-힣._ -]{0,79}\.(jpe?g|png|webp)$/i;
const QQ_RENDER_MV_DENSITIES = ['fast_2beat', 'normal_4beat', 'slow_1bar'];
const QQ_RENDER_MV_EFFECTS = ['pulse', 'none'];
const QQ_RENDER_MV_MOODS = ['pop', 'ballad', 'comic', 'rock'];
const QQ_RENDER_MV_LYRIC_MODES = ['mine', 'none'];
const QQ_RENDER_MV_MAX_LYRICS = 8000;      // 허브·노트북과 같은 가사 상한
const QQ_RENDER_MV_INLINE_LYRICS = 2000;   // 큐에 실어 보내는 가사 상한 — 넘으면 payload_source:'drive'
const QQ_RENDER_MV_PAYLOAD_CHARS = 3500;   // 큐 한도 4,000자 — 넘으면 가사를 빼고 노트북이 카드에서 읽는다
const QQ_RENDER_MV_AUDIO_RE = /^[A-Za-z0-9가-힣][A-Za-z0-9가-힣._ -]{0,79}\.(mp3|m4a|wav)$/i;
/**
 * MV 사진·영상 컷 이름 목록 검사 — 허브 hubRenderImages_·hubRenderInputs_ · 노트북 validateMv 와 같은 규칙.
 * 이름만(폴더·경로 금지) · 정해진 확장자 · 개수 상한 · 같은 이름 두 번은 거절(대소문자 무시 — 노트북도 그렇게 막는다).
 */
function qqRenderMvNamesOf_(raw, label, re, max, hint) {
  if (raw === undefined || raw === null || raw === '') return [];
  if (!Array.isArray(raw)) throw qqErr_('bad_request', label + ' 는 파일 이름 목록(배열)이어야 해요.');
  if (raw.length > max) throw qqErr_('bad_request', label + ' 는 ' + max + '개까지예요(지금 ' + raw.length + '개).');
  const out = [];
  raw.forEach(function (v) {
    const n = String(v == null ? '' : v);
    if (!re.test(n) || n.indexOf('..') >= 0 || n.charAt(0) === '.') {
      throw qqErr_('bad_request', label + ' 에는 ' + hint + '만 넣을 수 있어요(폴더·경로 금지): ' + clip(n, 40));
    }
    const k = n.toLowerCase();
    if (out.some(function (x) { return x.toLowerCase() === k; })) throw qqErr_('bad_request', label + ' 에 같은 파일이 두 번 들어 있어요: ' + clip(n, 40));
    out.push(n);
  });
  return out;
}
function qqRenderMvPayloadOf_(o, contentId, brand) {
  const images = qqRenderMvNamesOf_(o.images, '사진(images)', QQ_RENDER_IMAGE_RE, QQ_RENDER_MAX_IMAGES, '사진 파일 이름(jpg·jpeg·png·webp)');
  const inputs = qqRenderMvNamesOf_(o.inputs, '영상 컷(inputs)', /^[A-Za-z0-9가-힣][A-Za-z0-9가-힣._ -]{0,79}\.(mp4|mov|m4v)$/i, 8, '영상 파일 이름(mp4·mov·m4v)');
  // 같은 이름이 사진·영상 양쪽에 오면 거절 — 서로 다른 파일이 같은 자리를 차지하는 것 방지(허브·노트북과 같은 규칙).
  images.forEach(function (n) {
    const k = n.toLowerCase();
    if (inputs.some(function (v) { return v.toLowerCase() === k; })) throw qqErr_('bad_request', '같은 파일이 사진·영상 양쪽에 있어요: ' + clip(n, 40));
  });
  if (!inputs.length && images.length < QQ_RENDER_MV_MIN_IMAGES) {
    throw qqErr_('bad_request', '뮤직비디오는 사진 ' + QQ_RENDER_MV_MIN_IMAGES + '장 이상 또는 영상 컷 1개 이상이 필요해요(지금 사진 ' + images.length + '장·영상 ' + inputs.length + '개).');
  }
  const mvIn = isObj(o.mv) ? o.mv : {};
  const audio = String(mvIn.audio == null ? '' : mvIn.audio).trim();
  if (!audio) throw qqErr_('bad_request', '뮤직비디오에는 음원(mv.audio) 이름이 있어야 해요(허브 _bgm 보관함 파일 이름).');
  if (!QQ_RENDER_MV_AUDIO_RE.test(audio) || audio.indexOf('..') >= 0) {
    throw qqErr_('bad_request', '뮤직비디오 음원(mv.audio)은 보관함의 파일 이름(mp3·m4a·wav, 폴더·경로 금지)이어야 해요.');
  }
  const pick = function (v, list, dflt, label) {
    const s = v === undefined || v === null || v === '' ? dflt : String(v).trim().toLowerCase();
    if (list.indexOf(s) < 0) throw qqErr_('bad_request', label + ' 는 ' + list.join(' · ') + ' 중 하나여야 해요.');
    return s;
  };
  const density = pick(mvIn.density, QQ_RENDER_MV_DENSITIES, 'normal_4beat', 'mv.density');
  const effects = pick(mvIn.effects, QQ_RENDER_MV_EFFECTS, 'pulse', 'mv.effects');
  const mood = pick(mvIn.mood, QQ_RENDER_MV_MOODS, 'pop', 'mv.mood');
  const lyricMode = pick(mvIn.lyric_mode, QQ_RENDER_MV_LYRIC_MODES, 'mine', 'mv.lyric_mode');
  let bpmHint = 0;
  if (mvIn.bpm_hint !== undefined && mvIn.bpm_hint !== null && mvIn.bpm_hint !== '') {
    bpmHint = Number(mvIn.bpm_hint);
    if (!isFinite(bpmHint) || bpmHint < 0 || bpmHint > 300) throw qqErr_('bad_request', '박자 힌트(mv.bpm_hint)는 0~300 사이 숫자여야 해요(0=자동).');
    bpmHint = Math.round(bpmHint * 10) / 10;
  }
  let lengthSec = 0;
  if (mvIn.length_sec !== undefined && mvIn.length_sec !== null && mvIn.length_sec !== '') {
    lengthSec = Number(mvIn.length_sec);
    if (!isFinite(lengthSec) || lengthSec < 0 || lengthSec > 600) throw qqErr_('bad_request', '길이(mv.length_sec)는 0~600초여야 해요(0=곡 끝까지).');
    lengthSec = Math.round(lengthSec);
  }
  let lyrics = String(mvIn.lyrics == null ? '' : mvIn.lyrics).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  if (lyricMode === 'none') lyrics = '';
  if (lyrics.length > QQ_RENDER_MV_MAX_LYRICS) throw qqErr_('bad_request', '가사가 너무 길어요(' + QQ_RENDER_MV_MAX_LYRICS + '자까지).');
  const mv = { audio: audio, density: density, bpm_hint: bpmHint, effects: effects, mood: mood,
    length_sec: lengthSec, lyric_mode: lyricMode,
    lines: lyrics ? lyrics.split('\n').filter(function (s) { return s.trim(); }).length : 0 };
  if (lyrics.length <= QQ_RENDER_MV_INLINE_LYRICS) mv.lyrics = lyrics;
  // 허브 MV 계약 그대로 — 곡 파일 자체는 오지 않고 profile 은 늘 captions(노래가 목소리다).
  const out = { content_id: contentId, brand: brand, profile: 'captions', mode: QQ_RENDER_MODE_MV, images: images, mv: mv };
  if (inputs.length) out.inputs = inputs;
  if (o.payload_source !== undefined && o.payload_source !== null && o.payload_source !== '') {
    const ps = String(o.payload_source).trim().toLowerCase();
    if (['inline', 'drive'].indexOf(ps) < 0) throw qqErr_('bad_request', 'payload_source 는 inline · drive 중 하나여야 해요.');
    if (ps === 'drive') out.payload_source = 'drive';
  }
  // 가사가 길면 큐 4,000자 한도에 걸린다 — 그때만 가사를 빼고 payload_source:'drive' 로 노트북이 카드에서 읽게 한다(허브와 같은 규칙).
  //  가사를 뺐으면 반드시 drive 를 함께 실어야 한다 — 표시 없이 빼면 노트북은 가사가 없는 곡으로 굽는다.
  if (lyrics.length > QQ_RENDER_MV_INLINE_LYRICS) out.payload_source = 'drive';
  if (JSON.stringify(out).length > QQ_RENDER_MV_PAYLOAD_CHARS) {
    delete out.mv.lyrics;
    out.payload_source = 'drive';
  }
  return JSON.stringify(out);
}
/**
 * 채널 템플릿 옵션(2026-11-21) — template · title · badge · hook · hook_sub · outro · hook_pos · hook_hold.
 * 이 큐가 payload 를 고정 키로 다시 만들기 때문에 여기서 싣지 않으면 허브가 보낸 템플릿이 조용히 사라진다(컷이 그랬다).
 * 규칙은 허브 gas/Orders.gs 의 RENDER_TEMPLATES·RENDER_TEMPLATE_TEXT, 노트북 lib/render.js validate() 와 같은 값이다.
 * 훅이 없는 템플릿(none · ppiyak_kimmary)이면 hook_pos·hook_hold 는 버린다 — 노트북도 그 경우 무시한다.
 * hook_sub(무음 보조 글자 6자)·outro(아웃트로 24자)는 템플릿과 무관하게 그대로 싣는다(허브 계약 그대로).
 */
const QQ_RENDER_TEMPLATES = ['auto', 'none', 'daejeon_youth', 'ppiyak_kimmary'];
const QQ_RENDER_TEMPLATE_TEXT = { title: 40, badge: 14, hook: 16, hook_sub: 6, outro: 24 };
function qqRenderTemplateOptionsOf_(o, out) {
  if (o.template !== undefined && o.template !== null && o.template !== '') {
    const tm = String(o.template).trim().toLowerCase();
    if (QQ_RENDER_TEMPLATES.indexOf(tm) < 0) throw qqErr_('bad_request', 'template 은 ' + QQ_RENDER_TEMPLATES.join(' · ') + ' 중 하나여야 해요.');
    out.template = tm;
  }
  const hookOff = out.template === 'none' || out.template === 'ppiyak_kimmary';
  Object.keys(QQ_RENDER_TEMPLATE_TEXT).forEach(function (k) {
    const v = o[k];
    if (v === undefined || v === null || v === '') return;
    if (typeof v !== 'string') throw qqErr_('bad_request', k + ' 는 문자열이어야 해요.');
    const t = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, QQ_RENDER_TEMPLATE_TEXT[k]);
    if (t) out[k] = t;
  });
  if (o.hook_pos !== undefined && o.hook_pos !== null && o.hook_pos !== '') {
    const hp = String(o.hook_pos).trim().toLowerCase();
    if (hp !== 'center' && hp !== 'top') throw qqErr_('bad_request', 'hook_pos 는 center · top 중 하나여야 해요.');
    if (!hookOff) out.hook_pos = hp;
  }
  if (o.hook_hold !== undefined && o.hook_hold !== null && o.hook_hold !== '') {
    const hh = Number(o.hook_hold);
    if (!isFinite(hh) || hh < 1.0 || hh > 4.0) throw qqErr_('bad_request', 'hook_hold 는 1.0~4.0초 사이 숫자여야 해요.');
    if (!hookOff) out.hook_hold = Math.round(hh * 10) / 10;
  }
}
/**
 * 첫 프레임 잠금(2026-11-21) — frame_lock · frame_lock_image · frame_lock_seconds.
 * 기준 사진을 0.0초 첫 프레임으로, 앞 클립 마지막 프레임을 다음 클립 첫 프레임으로 맞춘다.
 * 이 큐가 payload 를 고정 키로 다시 만들기 때문에 여기서 싣지 않으면 허브가 보낸 잠금 설정이 조용히 사라진다(컷이 그랬다).
 * 규칙은 허브 gas/Orders.gs·노트북 lib/framelock.js 와 같은 값이다 — 끔(false)이면 사진·길이를 조용히 버린다(숨은 동작 없음).
 */
const QQ_RENDER_FRAME_LOCK_IMAGE_RE = /\.(jpe?g|png|webp)$/i;
function qqRenderFrameLockOf_(o, out) {
  const fl = o.frame_lock;
  if (fl === undefined || fl === null || fl === '') return;
  if (typeof fl !== 'boolean') throw qqErr_('bad_request', 'frame_lock 은 true·false 여야 해요.');
  if (fl !== true) return;
  out.frame_lock = true;
  if (o.frame_lock_image !== undefined && o.frame_lock_image !== null && o.frame_lock_image !== '') {
    const n = String(o.frame_lock_image);
    if (!QQ_RENDER_FRAME_LOCK_IMAGE_RE.test(n) || n.indexOf('..') !== -1 || n.indexOf('/') !== -1 || n.indexOf('\\') !== -1) {
      throw qqErr_('bad_request', 'frame_lock_image 는 사진 파일 이름이어야 해요(jpg·jpeg·png·webp, 폴더·경로 금지).');
    }
    out.frame_lock_image = n;
  }
  if (o.frame_lock_seconds !== undefined && o.frame_lock_seconds !== null && o.frame_lock_seconds !== '') {
    const v = Number(o.frame_lock_seconds);
    if (!isFinite(v) || v < 0.02 || v > 0.5) throw qqErr_('bad_request', 'frame_lock_seconds 는 0.02~0.5초 사이 숫자여야 해요.');
    out.frame_lock_seconds = Math.round(v * 100) / 100;
  }
}
/**
 * 자동 줌·모션(2026-11-21) — motion · motion_quality.
 * 이 큐가 payload 를 고정 키로 다시 만들기 때문에 여기서 싣지 않으면 허브가 보낸 모션 설정이 조용히 사라진다(컷이 그랬다).
 * 규칙은 허브 gas/Orders.gs 의 RENDER_MOTIONS·RENDER_MOTION_QUALITY, 노트북 lib/motion.js 와 같은 값이다.
 * motion 은 'auto'(기본) · dynamic · calm · none — none 이면 노트북이 예전과 똑같이 자르기만 한다.
 */
const QQ_RENDER_MOTIONS = ['auto', 'dynamic', 'calm', 'none'];
const QQ_RENDER_MOTION_QUALITY = ['standard', 'high'];
function qqRenderMotionOf_(o, out) {
  if (o.motion !== undefined && o.motion !== null && o.motion !== '') {
    const mo = String(o.motion).trim().toLowerCase();
    if (QQ_RENDER_MOTIONS.indexOf(mo) < 0) throw qqErr_('bad_request', 'motion 은 ' + QQ_RENDER_MOTIONS.join(' · ') + ' 중 하나여야 해요.');
    out.motion = mo;
  }
  if (o.motion_quality !== undefined && o.motion_quality !== null && o.motion_quality !== '') {
    const mq = String(o.motion_quality).trim().toLowerCase();
    if (QQ_RENDER_MOTION_QUALITY.indexOf(mq) < 0) throw qqErr_('bad_request', 'motion_quality 는 ' + QQ_RENDER_MOTION_QUALITY.join(' · ') + ' 중 하나여야 해요.');
    out.motion_quality = mq;
  }
}
/** 템포(2026-11-23) — pace·blur_darken·blur_radius. standard 는 기본값이라 싣지 않는다. */
function qqRenderPaceOf_(o, out) {
  if (o.pace !== undefined && o.pace !== null && o.pace !== '') {
    const pc = String(o.pace).trim().toLowerCase();
    if (QQ_RENDER_PACES.indexOf(pc) < 0) throw qqErr_('bad_request', 'pace 는 ' + QQ_RENDER_PACES.join(' · ') + ' 중 하나여야 해요.');
    if (pc !== 'standard') out.pace = pc;
  }
  if (o.blur_darken !== undefined && o.blur_darken !== null && o.blur_darken !== '') {
    const v = Number(o.blur_darken);
    if (!isFinite(v) || v < -0.4 || v > 0) throw qqErr_('bad_request', 'blur_darken 은 -0.4~0 사이 숫자여야 해요.');
    out.blur_darken = Math.round(v * 100) / 100;
  }
  if (o.blur_radius !== undefined && o.blur_radius !== null && o.blur_radius !== '') {
    const v = Number(o.blur_radius);
    if (!isFinite(v) || v < 2 || v > 40) throw qqErr_('bad_request', 'blur_radius 는 2~40 사이 숫자여야 해요.');
    out.blur_radius = Math.round(v);
  }
}
/**
 * 완제품 옵션(2026-11-20) — fit(프레이밍) · captions(자막 큐) · narration(내레이션 큐) · narrate · burn_subtitles · sub_style · payload_source · voice.
 * 이 큐가 payload 를 고정 키로 다시 만들기 때문에 여기서 싣지 않으면 허브가 보낸 옵션이 조용히 사라진다(컷이 그랬다).
 * 허브(GAS)가 이미 한 번 검사하고 큐를 [start,end,text(,tone)] 로 줄여 보낸다 — 여기서도 같은 규칙으로 한 번 더 막는다(노트북 lib/render.js 가 마지막으로 검사).
 */
const QQ_RENDER_FITS = ['crop', 'blur', 'pad'];
const QQ_RENDER_SUB_STYLES = ['auto', 'shorts', 'long'];
/* 템포 프리셋(2026-11-23) — 노트북 lib/pace.js · 허브 js/produceLogic.js PACE_IDS 와 같은 값.
   fast: 컷 1~1.8초 · 자막 0.6초부터 · 모션 dynamic · 가로 원본 blur 여백 덜 어둡게. */
const QQ_RENDER_PACES = ['calm', 'standard', 'fast'];
/* 자막 배열 4번째 = 스토리 비트(2026-11-23) — 노트북 lib/story.js 와 같은 값. */
const QQ_RENDER_BEATS = ['hook', 'info', 'build', 'climax', 'payoff'];
const QQ_RENDER_VOICE_RE = /^[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural$/;
const QQ_RENDER_MAX_CUES = 80;
function qqRenderCuesOf_(raw, label, withTone) {
  if (raw === undefined || raw === null || raw === '') return [];
  if (!Array.isArray(raw)) throw qqErr_('bad_request', label + ' 는 큐 목록이어야 해요.');
  if (raw.length > QQ_RENDER_MAX_CUES) throw qqErr_('bad_request', label + ' 는 ' + QQ_RENDER_MAX_CUES + '큐까지예요(긴 영상은 카드에서 읽게 payload_source 를 drive 로).');
  const r2 = function (n) { return Math.round(n * 100) / 100; };
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    let start, end, text, tone = null;
    if (Array.isArray(c)) { start = Number(c[0]); end = Number(c[1]); text = String(c[2] == null ? '' : c[2]); tone = c[3] == null ? null : String(c[3]); }
    else if (isObj(c)) { start = Number(c.start); end = Number(c.end); text = String(c.text == null ? '' : c.text); tone = c.tone == null ? null : String(c.tone); }
    else throw qqErr_('bad_request', label + ' ' + (i + 1) + '번 모양이 올바르지 않아요.');
    if (!isFinite(start) || !isFinite(end) || start < 0 || end <= start) throw qqErr_('bad_request', label + ' ' + (i + 1) + '번 시작·끝(초)이 올바르지 않아요.');
    const t = text.replace(/\s+/g, ' ').trim();
    if (!t) throw qqErr_('bad_request', label + ' ' + (i + 1) + '번 문장이 비어 있어요.');
    if (t.length > 200) throw qqErr_('bad_request', label + ' ' + (i + 1) + '번 문장이 너무 길어요(200자까지).');
    if (withTone) {
      if (tone !== null && tone !== '' && ['hype', 'calm'].indexOf(tone) === -1) throw qqErr_('bad_request', label + ' ' + (i + 1) + '번 톤은 hype · calm 중 하나예요.');
      out.push([r2(start), r2(end), t].concat(tone ? [tone] : []));
    } else {
      // 자막 4번째는 스토리 비트 — 모르는 값은 버리고 문장만 보낸다(구버전 허브 호환).
      const beat = tone !== null && tone !== '' && QQ_RENDER_BEATS.indexOf(String(tone)) >= 0 ? String(tone) : '';
      out.push([r2(start), r2(end), t].concat(beat ? [beat] : []));
    }
  }
  return out;
}
function qqRenderFinalOptionsOf_(o, out) {
  if (o.fit !== undefined && o.fit !== null && o.fit !== '') {
    const fit = String(o.fit).trim().toLowerCase();
    if (QQ_RENDER_FITS.indexOf(fit) < 0) throw qqErr_('bad_request', 'fit 은 crop · blur · pad 중 하나여야 해요.');
    out.fit = fit;
  }
  const captions = qqRenderCuesOf_(o.captions, '자막', false);
  const narration = qqRenderCuesOf_(o.narration, '내레이션', true);
  if (captions.length) out.captions = captions;
  if (narration.length) out.narration = narration;
  if (o.narrate !== undefined && o.narrate !== null && o.narrate !== '' && typeof o.narrate !== 'boolean') throw qqErr_('bad_request', 'narrate 는 true·false 여야 해요.');
  if (o.narrate === true) out.narrate = true;
  if (o.burn_subtitles !== undefined && o.burn_subtitles !== null && o.burn_subtitles !== '' && typeof o.burn_subtitles !== 'boolean') throw qqErr_('bad_request', 'burn_subtitles 는 true·false 여야 해요.');
  if (o.burn_subtitles === false) out.burn_subtitles = false;
  if (o.sub_style !== undefined && o.sub_style !== null && o.sub_style !== '') {
    const ss = String(o.sub_style).trim().toLowerCase();
    if (QQ_RENDER_SUB_STYLES.indexOf(ss) < 0) throw qqErr_('bad_request', 'sub_style 은 ' + QQ_RENDER_SUB_STYLES.join(' · ') + ' 중 하나여야 해요.');
    if (ss !== 'auto') out.sub_style = ss;
  }
  if (o.payload_source !== undefined && o.payload_source !== null && o.payload_source !== '') {
    const ps = String(o.payload_source).trim().toLowerCase();
    if (['inline', 'drive'].indexOf(ps) < 0) throw qqErr_('bad_request', 'payload_source 는 inline · drive 중 하나여야 해요.');
    if (ps === 'drive') out.payload_source = 'drive';
  }
  if (o.voice !== undefined && o.voice !== null && o.voice !== '') {
    if (!QQ_RENDER_VOICE_RE.test(String(o.voice))) throw qqErr_('bad_request', 'voice 는 edge-tts 보이스 이름(예: ko-KR-SunHiNeural)이어야 해요.');
    out.voice = String(o.voice);
  }
}
const QQ_RENDER_BGM_RE = /^[A-Za-z0-9가-힣][A-Za-z0-9가-힣._ -]{0,79}\.(mp3|wav|m4a|aac)$/i;
/**
 * 내 육성 녹음(2026-11-23) — voice_mode · voice_file · voice_offset_ms · voice_fallback_tts.
 * 이 큐가 payload 를 고정 키로 다시 만들기 때문에 여기서 싣지 않으면 허브가 보낸 선택이 조용히 사라진다(컷이 그랬다).
 * 규칙은 허브 gas/Orders.gs RENDER_VOICE_* · 노트북 lib/render.js voiceParamsOf 와 같은 값이다.
 * 값이 없으면 아무 키도 넣지 않는다 — 구버전 오더는 지금과 100% 동일(TTS 경로).
 */
const QQ_RENDER_VOICE_MODES = ['tts', 'human'];
const QQ_RENDER_VOICE_FILE_RE = /^[A-Za-z0-9가-힣][A-Za-z0-9가-힣._ -]{0,79}\.(mp3|m4a|wav)$/i;
const QQ_RENDER_VOICE_OFFSET_MS = 3000;
function qqRenderVoiceOf_(o, out) {
  const raw = o.voice_mode;
  if (raw === undefined || raw === null || raw === '') return;
  const vm = String(raw).trim().toLowerCase();
  if (QQ_RENDER_VOICE_MODES.indexOf(vm) < 0) throw qqErr_('bad_request', '음성 방식(voice_mode)은 tts · human 중 하나여야 해요.');
  out.voice_mode = vm;
  if (vm !== 'human') return;
  const vf = String(o.voice_file === undefined || o.voice_file === null ? '' : o.voice_file).trim();
  if (!QQ_RENDER_VOICE_FILE_RE.test(vf) || vf.indexOf('..') >= 0 || vf.indexOf('/') >= 0 || vf.indexOf('\\') >= 0) {
    throw qqErr_('bad_request', '녹음 파일 이름(mp3·m4a·wav, 폴더·경로 금지)만 넣을 수 있어요.');
  }
  out.voice_file = vf;
  if (o.voice_offset_ms !== undefined && o.voice_offset_ms !== null && o.voice_offset_ms !== '') {
    const vo = Number(o.voice_offset_ms);
    if (!isFinite(vo) || Math.round(vo) !== vo || Math.abs(vo) > QQ_RENDER_VOICE_OFFSET_MS) {
      throw qqErr_('bad_request', '녹음 앞 자를 길이(voice_offset_ms)는 -' + QQ_RENDER_VOICE_OFFSET_MS + '~' + QQ_RENDER_VOICE_OFFSET_MS + ' 사이 정수(ms)여야 해요.');
    }
    if (vo) out.voice_offset_ms = vo;
  }
  if (o.voice_fallback_tts !== undefined && o.voice_fallback_tts !== null && o.voice_fallback_tts !== '') {
    if (typeof o.voice_fallback_tts !== 'boolean') throw qqErr_('bad_request', '실패 시 TTS 대체(voice_fallback_tts)는 true·false 여야 해요.');
    if (o.voice_fallback_tts === true) out.voice_fallback_tts = true;
  }
}
/** 영상 렌더 2·3단계 payload — 노트북 lib/render_stages.js validateStage 와 같은 규칙(옵션만 통과, 모르는 필드는 버린다). */
function qqRenderStagePayloadOf_(o, contentId, brand, stage) {
  if (stage !== 'transcribe' && stage !== 'finish') throw qqErr_('bad_request', 'stage 는 transcribe 또는 finish 여야 해요.');
  const out = { content_id: contentId, brand: brand, stage: stage };
  if (stage === 'transcribe') return JSON.stringify(out);
  out.burn = o.burn === undefined ? true : o.burn === true;
  out.ai_notice = o.ai_notice === true;
  if (o.bgm !== undefined && o.bgm !== null && o.bgm !== '') {
    const b = isObj(o.bgm) ? o.bgm : {};
    const name = String(b.name == null ? '' : b.name);
    if (!QQ_RENDER_BGM_RE.test(name) || name.indexOf('..') >= 0) throw qqErr_('bad_request', 'BGM 파일 이름(mp3·wav·m4a·aac, 폴더·경로 금지)만 넣을 수 있어요.');
    out.bgm = { name: name };
    if (b.volume_db !== undefined && b.volume_db !== null && b.volume_db !== '') {
      const v = Number(b.volume_db);
      if (!isFinite(v) || v < -40 || v > 0) throw qqErr_('bad_request', 'BGM 볼륨(volume_db)은 -40~0 사이 숫자여야 해요.');
      out.bgm.volume_db = v;
    }
  }
  if (o.cover !== undefined && o.cover !== null && o.cover !== '') {
    const t = Number(isObj(o.cover) ? o.cover.t : NaN);
    if (!isFinite(t) || t < 0 || t > 3600) throw qqErr_('bad_request', '커버 시각(cover.t)은 0~3600 사이 초여야 해요.');
    out.cover = { t: Math.round(t * 100) / 100 };
  }
  // ⑤⑥ 마무리도 확정 자막을 다시 굽는다 — 허브가 싣는 올릴 곳·자막 연출·글자 디자인·QR 을 여기서도 살린다.
  qqRenderHubExtrasOf_(o, out, [], [], true);
  return JSON.stringify(out);
}
/**
 * 영상 렌더 컷 목록 검증 — 노트북 lib/render.js normalizeCuts 와 같은 규칙.
 * 모양은 [from,to] 또는 [from,to,파일번호](초, 150개까지 — 큐 payload 4000자 한도). 영상이 둘 이상이면 파일번호가 꼭 필요하다.
 */
const QQ_RENDER_MAX_CUTS = 150;
const QQ_RENDER_MAX_CUT_SPAN_S = 3600;
function qqRenderCutsOf_(raw, inputCount) {
  if (raw === undefined || raw === null || raw === '') return [];
  if (!Array.isArray(raw)) throw qqErr_('bad_request', 'cuts 는 구간 목록이어야 해요.');
  if (raw.length > QQ_RENDER_MAX_CUTS) throw qqErr_('bad_request', '컷은 ' + QQ_RENDER_MAX_CUTS + '곳까지예요(지금 ' + raw.length + '곳).');
  const r2 = function (n) { return Math.round(n * 100) / 100; };
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (!Array.isArray(c) || c.length < 2 || c.length > 3) throw qqErr_('bad_request', '컷 ' + (i + 1) + '번 모양이 올바르지 않아요.');
    const from = Number(c[0]), to = Number(c[1]);
    if (!isFinite(from) || !isFinite(to) || from < 0 || to <= from) throw qqErr_('bad_request', '컷 ' + (i + 1) + '번은 0 이상이고 끝이 시작보다 커야 해요(초).');
    if (to - from > QQ_RENDER_MAX_CUT_SPAN_S) throw qqErr_('bad_request', '컷 ' + (i + 1) + '번 구간이 너무 길어요(최대 1시간).');
    let file = null;
    if (c.length === 3 && c[2] !== null && c[2] !== undefined) {
      file = Number(c[2]);
      if (Math.floor(file) !== file || file < 0 || file >= inputCount) throw qqErr_('bad_request', '컷 ' + (i + 1) + '번 파일 번호가 범위를 벗어났어요.');
    } else if (inputCount !== 1) {
      throw qqErr_('bad_request', '컷 ' + (i + 1) + '번에 어느 영상인지(파일 번호)가 필요해요. 영상이 여러 개예요.');
    }
    const a = r2(from), b = r2(to);
    if (b <= a) throw qqErr_('bad_request', '컷 ' + (i + 1) + '번 구간이 반올림 뒤 0초가 돼요.');
    out.push(file === null ? [a, b] : [a, b, file]);
  }
  return out;
}
/** payload.engine 를 허용 목록으로 검증한다. 모르는 값이면 거절(조용히 auto 로 바꾸지 않는다). */
function qqEngineOf_(p) {
  const raw = isObj(p) && p.engine != null ? String(p.engine).trim().toLowerCase() : '';
  if (!raw) return 'auto';
  if (QQ_ENGINES.indexOf(raw) < 0) {
    throw qqErr_('bad_request', 'AI 엔진은 auto·claude·agy·freellmapi 중 하나여야 해요.');
  }
  return raw;
}
function qqModeOf_(payload) { return String(qqParse_(payload).mode || '').toLowerCase(); }

/** 같은 비멱등 오더가 아직 대기·진행·승인대기 중이면 그 줄을 돌려준다(연타·재전송 방지). */
function qqFindInflight_(ctx, type, workspace, payload, nowMs) {
  return qqFindInflightIn_(qqRows_(ctx, QQ_SCAN_ROWS), type, workspace, payload, nowMs);
}
/** 위와 같지만 이미 읽은 줄 목록을 받는다(2026-12-03 — 접수 한 번에 시트를 두 번 읽지 않게). */
function qqFindInflightIn_(rows, type, workspace, payload, nowMs) {
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (String(r.type || '') !== String(type)) continue;
    if (String(r.workspace || '') !== String(workspace || '')) continue;
    const st = String(r.status || '').toUpperCase();
    if (st !== 'PENDING' && st !== 'RUNNING' && st !== 'WAITING_APPROVAL') continue;
    if (String(r.payload || '') !== String(payload || '')) continue;
    const t = Date.parse(String(r.created_at || ''));
    if (isFinite(t) && nowMs - t > QQ_DEDUPE_MS) continue;
    return r;
  }
  return null;
}

/**
 * 같은 원글(reply_to)에 같은 비서(source)가 이미 '결과 보고'(done:true)를 남겼나 — 2026-12-03.
 *  · 왜: 중복 차단이 '같은 payload 가 아직 안 끝났을 때'만이라, 같은 일을 끝내고 결과 보고를 두 번 남기면
 *    회의실에 같은 보고가 두 줄로 쌓이고 원글 답장 추적도 흔들렸다(부이 안 ③).
 *  · 착수·진행 보고(payload.progress·착수 문장)는 세지 않는다 — 그 뒤에 오는 결과 보고는 정상이다.
 *  · 실패한 줄(FAILED·REJECTED)은 세지 않는다 — 다시 보고할 수 있어야 한다.
 */
function qqFindDoneReplyIn_(rows, replyTo, by) {
  const rid = String(replyTo == null ? '' : replyTo).trim();
  const me = qqLow_(by);
  if (!rid || !qqIsAiId_(me)) return null;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (qqLow_(r.source) !== me) continue;
    const p = qqParse_(r.payload);
    if (String(p.reply_to == null ? '' : p.reply_to).trim() !== rid) continue;
    if (p.done !== true) continue;
    if (qqReplyIsProgress_(p)) continue;
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    if (st === 'FAILED' || st === 'REJECTED') continue;
    return r;
  }
  return null;
}

function qqFindRow_(ctx, id) {
  const want = String(id == null ? '' : id).trim();
  if (!want) return null;
  // 2026-12-03 — id 칸 한 줄만 훑어 줄 번호를 찾고 그 줄만 읽는다(예전: 최근 1,000줄 × 30칸, 없으면 전줄 × 30칸).
  //  반응·완료·집기·재배분이 부를 때마다 3만 칸을 읽던 것을 전줄 × 1칸 + 30칸으로 줄인다(찾는 결과는 같다 — 마지막 줄 우선).
  const idCol = ctx.head.indexOf('id') + 1;
  const last = Number(ctx.sh.getLastRow()) || 0;
  if (idCol > 0 && last >= 2) {
    const ids = ctx.sh.getRange(2, idCol, last - 1, 1).getValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      const v = String((ids[i] && ids[i][0]) == null ? '' : (ids[i] && ids[i][0])).trim();
      if (v === want) return qqRowOf_(ctx, 2 + i);
    }
    return null;
  }
  let rows = qqRows_(ctx, QQ_SCAN_ROWS);
  for (let i = rows.length - 1; i >= 0; i--) if (String(rows[i].id) === id) return rows[i];
  rows = qqRows_(ctx, 0);
  for (let i = rows.length - 1; i >= 0; i--) if (String(rows[i].id) === id) return rows[i];
  return null;
}

/** 승인·거절·만료를 Audit_Log 에 남긴다. 기록이 실패해도 이미 내린 판단은 되돌리지 않는다. */
function qqAudit_(ctx, e) {
  try {
    let sh = ctx.ss.getSheetByName(QQ_AUDIT_TAB);
    if (!sh) {
      sh = ctx.ss.insertSheet(QQ_AUDIT_TAB);
      sh.getRange(1, 1, 1, QQ_AUDIT_COLS.length).setValues([QQ_AUDIT_COLS.slice()]);
    }
    let width = Number(sh.getLastColumn()) || 0;
    let head = [];
    if (width) {
      head = sh.getRange(1, 1, 1, width).getValues()[0].map(function (v) { return String(v == null ? '' : v).trim(); });
    }
    if (!head.length || !head[0]) {
      width = QQ_AUDIT_COLS.length;
      head = QQ_AUDIT_COLS.slice();
      sh.getRange(1, 1, 1, width).setValues([head]);
    }
    const row = {
      at: qqNow_(), command_id: clip(e.id, 40), type: clip(e.type, 40), workspace: clip(e.workspace, 40),
      risk_level: clip(e.risk, 10), decision: clip(e.decision, 12), by: clip(e.by, 40), channel: clip(e.channel, 20),
      note: qqMask_(e.note, 300), payload_hash: clip(e.payloadHash, 64), source: clip(e.source, 20)
    };
    sh.appendRow(head.map(function (name) { return row[name] === undefined ? '' : row[name]; }));
  } catch (err) {
    Logger.log('오더함: 승인 기록을 남기지 못했어요 — ' + String((err && err.message) || err));
  }
}

// ── 액션 ────────────────────────────────────────────
/**
 * payload 문자열만으로 '사람(포털) 앞 대화'인지 싸게 보기 — 건수 셀 때 400행을 JSON 파싱하지 않으려고.
 *  아무도 실행하지 않는 줄이라 '대기' 건수에서는 빠진다(2026-11-25).
 */
function qqPortalChatRaw_(raw) {
  if (!raw) return false;
  const s = String(raw);
  if (s.indexOf('"chat"') < 0 || s.indexOf('"portal"') < 0) return false;
  return /"kind"\s*:\s*"chat"/.test(s) && /"target"\s*:\s*"portal"/.test(s);
}
/** ☀️ 어제(기본, 한국 날짜) 끝낸 일 집계 — 읽기 전용. 포털 '오늘의 브리핑'이 쓴다(queue_list 는 20건뿐이라 어제 일이 안 잡혔다).
 *  최근 QQ_SCAN_ROWS(1,000)줄에서 그 날 DONE 이 된 줄을 작업 위치·종류별로 센다. 대화(chat)는 일이 아니라 따로 센다. 본문은 안 내보내고 요약 한 줄(가림)만. */
function queueDigest(body) {
  const ctx = qqOpen_();
  const nowMs = Date.now();
  const KST = 9 * 3600000;
  const dayOf = function (ms) { return new Date(ms + KST).toISOString().slice(0, 10); };
  let day = String((body && body.day) || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) day = dayOf(nowMs - 86400000);
  const scan = qqScan_(ctx, QQ_SCAN_ROWS, { open: false });
  const groups = {};
  let total = 0, chats = 0;
  scan.rows.forEach(function (r) {
    if (String(r.status == null ? '' : r.status).trim().toUpperCase() !== 'DONE') return;
    const t = Date.parse(String(r.finished_at || ''));
    if (!isFinite(t) || dayOf(t) !== day) return;
    if (/"kind"\s*:\s*"chat"/.test(String(r.payload == null ? '' : r.payload))) { chats++; return; }
    const ws = clip(r.workspace, 40), type = clip(r.type, 40);
    const k = ws + '|' + type;
    const g = groups[k] || (groups[k] = { workspace: ws, type: type, n: 0, sample: '' });
    g.n++; total++;
    if (!g.sample) { try { g.sample = clip(qqItem_(r).summary, 80); } catch (e) { g.sample = ''; } }
  });
  return { ok: true, at: qqNow_(), day: day, total: total, chats_done: chats, scanned: scan.scanned_recent,
    groups: Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return b.n - a.n; }) };
}

// ═══════════════════════════════════════════════════════════════
// 💰 수익 현황 — 설문·퀴즈·출석으로 번 돈 (2026-12-07)
//
//  레이 님 요청: "오늘 얼마 벌었는지 / 무엇을 해서 얼마 벌었는지 / 누적 수익"을 포털 대시보드 한 칸에서.
//  · 저장은 Google Sheets 한 탭(`Rewards_Log`). 시트 ID 는 **스크립트 속성에만** 둔다(이 저장소는 공개다).
//      REWARD_SHEET_ID  : (선택) 수익 기록 전용 스프레드시트
//      QUEUE_SHEET_ID   : 위가 없으면 오더함과 같은 스프레드시트를 쓰고 `Rewards_Log` 탭만 따로 만든다
//  · 탭이 없으면 **첫 요청이 머리글과 함께 만든다**(자동 초기화). 머리글에 `id` 가 없으면 덮어쓰지 않고 `schema` 로 거절한다.
//  · 금액은 '원(KRW)'과 '포인트(POINT)'를 **섞지 않는다** — 합계도 따로 센다(1P 를 1원으로 더하면 거짓 숫자가 된다).
//    합계에 들어가는 것은 상태가 `done`(완료)인 줄뿐이다. 진행 중·예정·실패는 '루틴 상태'로만 보여 준다.
//  · 읽기는 잠금 없이, 쓰기는 잠금 안에서만. 같은 `dedupe_key` 는 두 번 넣지 않는다(자동화가 같은 보상을 두 번 보고해도 한 줄).
//  · 응답에 시트 ID·키는 넣지 않는다. 예외는 code 만(qqErr_ 규칙 그대로).
// ═══════════════════════════════════════════════════════════════
const RW_PROP_SHEET = 'REWARD_SHEET_ID';
const RW_TAB        = 'Rewards_Log';
const RW_HEAD       = ['id', 'date', 'at', 'kind', 'platform', 'label', 'amount', 'unit', 'status',
                       'memo', 'dedupe_key', 'source', 'created_at', 'updated_at'];
// 유형 코드 → 화면 이름. 표(portal)와 반드시 같아야 한다 — 다르면 두 화면이 다른 이름으로 부른다.
//  2026-12-08: 제휴(`affiliate`) 추가 — 파트너스 수익은 `unit:'KRW'` 로만 넣는다(포인트와 섞으면 거짓 숫자가 된다).
const RW_KINDS = { survey: '설문', quiz: '퀴즈', attendance: '출석', affiliate: '제휴', etc: '기타' };
const RW_STATUS = { done: '완료', running: '진행 중', planned: '예정', failed: '실패', deleted: '지움' };
const RW_MAX_AMOUNT = 10000000;     // 한 건 1,000만 — 0 여러 개 오타를 막는 상한(부동산이 아니라 설문·퀴즈 보상이다)
const RW_MAX_ROWS   = 5000;         // 아주 긴 시트는 최근 이만큼만 읽는다(합계도 그 안에서)
const RW_RECENT     = 12;           // 화면 표에 보여 줄 최근 건수
const RW_DAYS       = 7;            // 최근 7일 막대
const RW_TEXT_MAX   = { platform: 40, label: 80, memo: 200, dedupe: 80 };

function rwErr_(code, msg) { const e = new Error(msg); e.code = code; return e; }
/** 밀리초 → 한국 날짜 'YYYY-MM-DD' */
function rwDay_(ms) {
  const d = new Date(Number(ms) + 9 * 3600000);
  return qqTwo_(d.getUTCFullYear(), 4) + '-' + qqTwo_(d.getUTCMonth() + 1) + '-' + qqTwo_(d.getUTCDate());
}
/** 밀리초 → 한국 시각 'HH:mm' */
function rwTime_(ms) {
  const d = new Date(Number(ms) + 9 * 3600000);
  return qqTwo_(d.getUTCHours()) + ':' + qqTwo_(d.getUTCMinutes());
}
/** 실제로 있는 날짜인가(2026-02-30 같은 값 거절) */
function rwDateOk_(v) {
  const s = String(v == null ? '' : v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
/** 유형: 코드·한글 이름 둘 다 받는다. 모르는 값은 '' (부르는 쪽이 거절 여부를 정한다) */
function rwKind_(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return '';
  if (RW_KINDS[s]) return s;
  const byName = { '설문': 'survey', '퀴즈': 'quiz', '출석': 'attendance', '출첵': 'attendance', '출석체크': 'attendance',
    '제휴': 'affiliate', '파트너스': 'affiliate', '어필리에이트': 'affiliate',
    '기타': 'etc', 'other': 'etc' };
  return byName[s] || '';
}
/** 상태: 코드·한글 이름 둘 다. 모르는 값은 '' */
function rwStatus_(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return '';
  if (RW_STATUS[s]) return s;
  const byName = { '완료': 'done', '진행': 'running', '진행중': 'running', '진행 중': 'running', '예정': 'planned', '실패': 'failed', '지움': 'deleted', '삭제': 'deleted' };
  return byName[s] || '';
}
function rwNum_(v) {
  const n = Number(String(v == null ? '' : v).replace(/[, ]/g, ''));
  return isFinite(n) && n > 0 ? Math.round(n) : 0;
}
/** 응답에 내보내는 모양 — 시트 행 번호(_row)는 뺀다 */
function rwPublic_(it) {
  return {
    id: it.id, date: it.date, at: it.at, kind: it.kind, kind_name: RW_KINDS[it.kind] || '기타',
    platform: it.platform, label: it.label, amount: it.amount, unit: it.unit,
    status: it.status, status_name: RW_STATUS[it.status] || it.status,
    memo: it.memo, dedupe_key: it.dedupe_key, source: it.source,
    created_at: it.created_at, updated_at: it.updated_at
  };
}

/** 시트를 열고 머리글을 확인한다. 탭이 없으면 머리글과 함께 만든다(자동 초기화). */
function rwOpen_() {
  const id = qqProp_(RW_PROP_SHEET) || qqProp_(QS_PROP_SHEET);
  if (!id) {
    throw rwErr_('noconfig', '수익 기록 시트가 아직 연결되지 않았어요 — Apps Script 스크립트 속성에 QUEUE_SHEET_ID(또는 REWARD_SHEET_ID)를 넣어 주세요.');
  }
  let ss;
  try { ss = SpreadsheetApp.openById(id); }
  catch (_) { throw rwErr_('unreachable', '수익 기록 시트를 열지 못했어요 — 시트 공유·권한을 확인해 주세요.'); }
  let sh = ss.getSheetByName(RW_TAB);
  if (!sh) {
    sh = ss.insertSheet(RW_TAB);
    sh.getRange(1, 1, 1, RW_HEAD.length).setValues([RW_HEAD.slice(0)]);
    sh.setFrozenRows(1);
  }
  const last = Number(sh.getLastRow()) || 0;
  let head = [];
  if (last >= 1) {
    const width = Math.max(Number(sh.getLastColumn()) || 0, RW_HEAD.length);
    head = sh.getRange(1, 1, 1, width).getValues()[0].map(function (v) { return String(v == null ? '' : v).trim(); });
  }
  const named = head.filter(function (v) { return !!v; });
  if (!named.length) {
    // 사람이 빈 탭만 만들어 둔 경우 — 여기서 머리글을 쓴다.
    sh.getRange(1, 1, 1, RW_HEAD.length).setValues([RW_HEAD.slice(0)]);
    head = RW_HEAD.slice(0);
  } else if (head.indexOf('id') < 0) {
    // 다른 내용이 들어 있는 탭을 덮어쓰지 않는다 — 이름을 바꾸거나 머리글을 맞춰 달라고 안내만.
    throw rwErr_('schema', '`' + RW_TAB + '` 탭의 머리글이 예전 형식이에요(id 칸 없음) — 그 탭을 비우면 자동으로 다시 만들어 드려요.');
  }
  return { sh: sh, head: head };
}

/** 사람이 시트에 직접 넣은 값이 Date 칸이어도 글자로 맞춘다(날짜면 10자, 시각이면 16자) */
function rwCellText_(v, withTime) {
  if (Object.prototype.toString.call(v) === '[object Date]') {   // 시험(다른 컨텍스트)의 Date 도 잡는다
    const t = v.getTime();
    return isFinite(t) ? qqIso_(t).slice(0, withTime ? 16 : 10) : '';
  }
  return String(v == null ? '' : v).trim();
}
/** 시트 → 항목 배열(오래된 순). _row 는 시트 행 번호(지우기가 그 칸만 고친다) */
function rwItems_(ctx) {
  const last = Number(ctx.sh.getLastRow()) || 0;
  if (last < 2) return [];
  const from = Math.max(2, last - RW_MAX_ROWS + 1);
  const vals = ctx.sh.getRange(from, 1, last - from + 1, ctx.head.length).getValues();
  const at = function (n) { return ctx.head.indexOf(n); };
  const out = [];
  for (let i = 0; i < vals.length; i++) {
    const r = vals[i] || [];
    const g = function (n) { const k = at(n); return k < 0 ? '' : r[k]; };
    const id = String(g('id') || '').trim();
    if (!id) continue;
    const unit = String(g('unit') || 'KRW').trim().toUpperCase();
    const st = rwStatus_(g('status')) || 'done';      // 사람이 '완료'·'진행 중' 으로 적어도 읽는다
    out.push({
      _row: from + i,
      id: id,
      date: clip(rwCellText_(g('date'), false), 10),
      at: clip(rwCellText_(g('at'), true), 16),
      kind: rwKind_(g('kind')) || 'etc',
      platform: clip(g('platform'), RW_TEXT_MAX.platform),
      label: clip(g('label'), RW_TEXT_MAX.label),
      amount: rwNum_(g('amount')),
      unit: unit === 'POINT' ? 'POINT' : 'KRW',
      status: st,
      memo: clip(g('memo'), RW_TEXT_MAX.memo),
      dedupe_key: clip(g('dedupe_key'), RW_TEXT_MAX.dedupe),
      source: clip(g('source'), 20),
      created_at: clip(g('created_at'), 40),
      updated_at: clip(g('updated_at'), 40)
    });
  }
  return out;
}

/** 항목 → 시트 한 줄(머리글 순서대로) */
function rwVec_(ctx, it) {
  return ctx.head.map(function (n) {
    if (n === 'id') return it.id;
    if (n === 'date') return it.date;
    if (n === 'at') return it.at;
    if (n === 'kind') return it.kind;
    if (n === 'platform') return it.platform;
    if (n === 'label') return it.label;
    if (n === 'amount') return it.amount;
    if (n === 'unit') return it.unit;
    if (n === 'status') return it.status;
    if (n === 'memo') return it.memo;
    if (n === 'dedupe_key') return it.dedupe_key;
    if (n === 'source') return it.source;
    if (n === 'created_at') return it.created_at;
    if (n === 'updated_at') return it.updated_at;
    return '';
  });
}

/** 본문 → 저장할 항목(검사까지). 잘못된 값은 code 와 함께 거절한다. */
function rwItem_(body, nowMs) {
  const b = isObj(body) ? body : {};
  const kind = rwKind_(b.kind);
  if (!kind) throw rwErr_('bad_kind', '항목 유형은 survey(설문)·quiz(퀴즈)·attendance(출석)·etc(기타) 중 하나예요.');
  const platform = clip(b.platform, RW_TEXT_MAX.platform + 1).trim();
  if (!platform) throw rwErr_('platform_required', '서비스·플랫폼 이름이 필요해요(예: 카카오 체험단).');
  if (platform.length > RW_TEXT_MAX.platform) throw rwErr_('bad_platform', '플랫폼 이름은 ' + RW_TEXT_MAX.platform + '자까지예요.');
  const labelRaw = String(b.label == null ? '' : b.label).trim();
  if (labelRaw.length > RW_TEXT_MAX.label) throw rwErr_('bad_label', '내용은 ' + RW_TEXT_MAX.label + '자까지예요.');
  const memoRaw = String(b.memo == null ? '' : b.memo).trim();
  if (memoRaw.length > RW_TEXT_MAX.memo) throw rwErr_('bad_memo', '메모는 ' + RW_TEXT_MAX.memo + '자까지예요.');
  const dkRaw = String(b.dedupe_key == null ? '' : b.dedupe_key).trim();
  if (dkRaw.length > RW_TEXT_MAX.dedupe) throw rwErr_('bad_dedupe', '중복 방지 키는 ' + RW_TEXT_MAX.dedupe + '자까지예요.');

  const amtRaw = String(b.amount == null ? '' : b.amount).replace(/[, ]/g, '');
  let amount = 0;
  if (amtRaw !== '') {
    const n = Number(amtRaw);
    if (!isFinite(n) || n < 0) throw rwErr_('bad_amount', '금액은 0 이상 숫자로 넣어주세요.');
    if (n > RW_MAX_AMOUNT) throw rwErr_('bad_amount', '한 건 금액이 너무 커요 — ' + RW_MAX_AMOUNT.toLocaleString() + '원까지예요.');
    amount = Math.round(n);
  }

  let unit = String(b.unit == null ? '' : b.unit).trim().toUpperCase();
  if (!unit) unit = 'KRW';
  if (unit === 'P' || unit === 'POINT' || unit === '포인트') unit = 'POINT';
  else if (unit === 'KRW' || unit === 'WON' || unit === '원') unit = 'KRW';
  else throw rwErr_('bad_unit', '단위는 KRW(원)·POINT(포인트) 중 하나예요.');

  let status = 'done';
  if (b.status !== undefined && String(b.status).trim() !== '') {
    const st = rwStatus_(b.status);
    if (!st) throw rwErr_('bad_status', '상태는 done(완료)·running(진행 중)·planned(예정)·failed(실패) 중 하나예요.');
    if (st === 'deleted') throw rwErr_('bad_status', '지우기는 reward_remove 로 해요.');
    status = st;
  }

  let date = '';
  if (b.date !== undefined && String(b.date).trim() !== '') {
    if (!rwDateOk_(b.date)) throw rwErr_('bad_date', '날짜는 YYYY-MM-DD 형식이에요.');
    date = String(b.date).trim();
  }
  let time = '';
  const atIn = String(b.at == null ? '' : b.at).trim();
  if (atIn) {
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}):(\d{2}))?$/.exec(atIn);
    if (!m || !rwDateOk_(m[1])) throw rwErr_('bad_at', '시각은 YYYY-MM-DDTHH:mm 형식이에요.');
    if (date && date !== m[1]) throw rwErr_('bad_at', '날짜(date)와 시각(at)의 날이 달라요 — 하나만 보내주세요.');
    if (!date) date = m[1];
    if (m[2] !== undefined) {
      const hh = Number(m[2]), mm = Number(m[3]);
      if (hh > 23 || mm > 59) throw rwErr_('bad_at', '시각은 00:00~23:59 사이예요.');
      time = qqTwo_(hh) + ':' + qqTwo_(mm);
    }
  }
  if (!date) date = rwDay_(nowMs);
  if (!time) time = date === rwDay_(nowMs) ? rwTime_(nowMs) : '00:00';

  const stamp = qqNow_();
  return {
    id: 'R-' + rwDay_(nowMs).replace(/-/g, '') + '-' + qqTwo_(new Date(nowMs + 9 * 3600000).getUTCHours()) +
        qqTwo_(new Date(nowMs + 9 * 3600000).getUTCMinutes()) + qqTwo_(new Date(nowMs + 9 * 3600000).getUTCSeconds()) +
        '-' + Math.random().toString(36).slice(2, 6),
    date: date, at: date + 'T' + time, kind: kind,
    platform: platform, label: labelRaw, amount: amount, unit: unit, status: status,
    memo: memoRaw, dedupe_key: dkRaw, source: clip(b.source == null ? 'portal' : b.source, 20) || 'portal',
    created_at: stamp, updated_at: stamp
  };
}

/** 항목들 → 화면이 바로 그릴 수 있는 요약(오늘·이번 달·전체·유형별·7일·루틴·최근) */
function rwSummaryFrom_(items, nowMs) {
  const day = rwDay_(nowMs), month = day.slice(0, 7);
  const live = items.filter(function (it) { return it.status !== 'deleted'; });
  const done = live.filter(function (it) { return it.status === 'done'; });
  const bucket = function () { return { krw: 0, point: 0, count: 0 }; };
  const add = function (b, it) {
    if (it.unit === 'POINT') b.point += it.amount; else b.krw += it.amount;
    b.count += 1;
  };
  const today = bucket(), monthB = bucket(), all = bucket();
  const byKind = {}, days = {}, dayList = [];
  for (let i = RW_DAYS - 1; i >= 0; i--) { const d = rwDay_(nowMs - i * 86400000); dayList.push(d); days[d] = bucket(); }
  let from = '';
  done.forEach(function (it) {
    const d = it.date || String(it.at || '').slice(0, 10);
    if (d === day) add(today, it);
    if (d.slice(0, 7) === month) add(monthB, it);
    add(all, it);
    if (!from || (d && d < from)) from = d;
    const k = RW_KINDS[it.kind] ? it.kind : 'etc';
    if (!byKind[k]) byKind[k] = bucket();
    add(byKind[k], it);
    if (days[d]) add(days[d], it);
  });
  // 실행 중인 루틴 — 완료가 아닌 줄을 '유형+플랫폼'으로 묶어 가장 최근 것 하나씩.
  const rout = {};
  live.forEach(function (it) {
    if (it.status === 'done') return;
    const k = it.kind + '|' + it.platform;
    const cur = rout[k];
    if (!cur || String(it.at || it.date) >= String(cur.at || cur.date)) rout[k] = it;
  });
  const routines = Object.keys(rout).map(function (k) { return rout[k]; })
    .sort(function (a, b) { return String(b.at || b.date).localeCompare(String(a.at || a.date)); });
  const recent = live.slice(-RW_RECENT).reverse();
  return {
    ok: true, at: qqNow_(), day: day, month: month, counting: 'done',
    today: Object.assign({ date: day }, today),
    month_total: Object.assign({ month: month }, monthB),
    all_total: Object.assign({ from: from }, all),
    by_kind: Object.keys(RW_KINDS).map(function (k) {
      const b = byKind[k] || bucket();
      return { kind: k, name: RW_KINDS[k], krw: b.krw, point: b.point, count: b.count };
    }),
    days: dayList.map(function (d) { return Object.assign({ date: d }, days[d]); }),
    routines: routines.slice(0, 8).map(rwPublic_),
    recent: recent.map(rwPublic_),
    rows: live.length
  };
}

/** 💰 조회 — 오늘·이번 달·전체 수익 + 최근 내역 + 실행 중인 루틴 (읽기 전용) */
function rewardSummary(body) {
  const ctx = rwOpen_();
  return rwSummaryFrom_(rwItems_(ctx), Date.now());
}

/** 💰 목록 — 기간·유형·플랫폼·상태·검색어로 거른 내역(최신 먼저). total 은 거른 전체, count 는 돌려준 수. */
function rewardList(body) {
  const b = isObj(body) ? body : {};
  const ctx = rwOpen_();
  let items = rwItems_(ctx).filter(function (it) { return it.status !== 'deleted'; });
  const kind = rwKind_(b.kind);
  const status = rwStatus_(b.status);
  const platform = String(b.platform == null ? '' : b.platform).trim().toLowerCase();
  const q = String(b.q == null ? '' : b.q).trim().toLowerCase();
  const from = rwDateOk_(b.from) ? String(b.from) : '';
  const to = rwDateOk_(b.to) ? String(b.to) : '';
  if (kind) items = items.filter(function (it) { return it.kind === kind; });
  if (status && status !== 'deleted') items = items.filter(function (it) { return it.status === status; });
  if (platform) items = items.filter(function (it) { return it.platform.toLowerCase().indexOf(platform) >= 0; });
  if (q) {
    items = items.filter(function (it) {
      return (it.platform + ' ' + it.label + ' ' + it.memo).toLowerCase().indexOf(q) >= 0;
    });
  }
  if (from) items = items.filter(function (it) { return (it.date || '') >= from; });
  if (to) items = items.filter(function (it) { return (it.date || '') <= to; });
  const totals = { krw: 0, point: 0, count: 0 };
  items.forEach(function (it) {
    if (it.status !== 'done') return;
    if (it.unit === 'POINT') totals.point += it.amount; else totals.krw += it.amount;
    totals.count += 1;
  });
  const limit = qqInt_(b.limit, 1, 200, 50);
  const rows = items.slice().reverse();          // 최신 먼저
  return { ok: true, at: qqNow_(), total: rows.length, count: Math.min(limit, rows.length),
    totals: totals, items: rows.slice(0, limit).map(rwPublic_) };
}

/** 💰 기록 — 한 건 저장. 같은 dedupe_key 가 이미 있으면 새로 넣지 않고 기존 줄을 돌려준다. */
function rewardAdd(body) {
  const nowMs = Date.now();
  const it = rwItem_(body, nowMs);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw rwErr_('busy', '다른 저장이 진행 중이에요 — 잠시 뒤 다시 시도해 주세요.');
  try {
    const ctx = rwOpen_();
    const items = rwItems_(ctx);
    if (it.dedupe_key) {
      for (let i = items.length - 1; i >= 0; i--) {
        if (items[i].dedupe_key && items[i].dedupe_key === it.dedupe_key && items[i].status !== 'deleted') {
          return { ok: true, created: false, duplicate: true, item: rwPublic_(items[i]), summary: rwSummaryFrom_(items, nowMs) };
        }
      }
    }
    ctx.sh.appendRow(rwVec_(ctx, it));
    items.push(it);
    return { ok: true, created: true, duplicate: false, item: rwPublic_(it), summary: rwSummaryFrom_(items, nowMs) };
  } finally { lock.releaseLock(); }
}

/** 💰 지우기 — 줄을 지우지 않고 상태를 `deleted` 로 바꾼다(오타를 되돌릴 수 있게 시트에 남긴다). */
function rewardRemove(body) {
  const id = clip(isObj(body) ? body.id : '', 40).trim();
  if (!id) throw rwErr_('bad_request', 'id 가 필요해요.');
  const nowMs = Date.now();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw rwErr_('busy', '다른 저장이 진행 중이에요 — 잠시 뒤 다시 시도해 주세요.');
  try {
    const ctx = rwOpen_();
    const items = rwItems_(ctx);
    const hit = items.filter(function (it) { return it.id === id; })[0];
    if (!hit) throw rwErr_('not_found', '그 기록을 찾지 못했어요 — 이미 지웠거나 id 가 달라요.');
    if (hit.status === 'deleted') return { ok: true, removed: false, already: true, id: id, summary: rwSummaryFrom_(items, nowMs) };
    const si = ctx.head.indexOf('status'), ui = ctx.head.indexOf('updated_at');
    if (si >= 0) ctx.sh.getRange(hit._row, si + 1, 1, 1).setValues([['deleted']]);
    if (ui >= 0) ctx.sh.getRange(hit._row, ui + 1, 1, 1).setValues([[qqNow_()]]);
    hit.status = 'deleted';
    hit.updated_at = qqNow_();
    return { ok: true, removed: true, id: id, summary: rwSummaryFrom_(items, nowMs) };
  } finally { lock.releaseLock(); }
}

/** 최근 오더 목록 + 건수 + 고를 수 있는 작업 위치. payload 는 요약만 나간다. */
function queueList(body) {
  const ctx = qqOpen_();
  const limit = qqInt_(body && body.limit, 1, QQ_LIST_MAX, QQ_LIST_DEFAULT);
  const scan = qqScan_(ctx);
  const rows = scan.rows;
  // 2026-12-03 — 건수는 **전 시트 상태 칸 집계**로 낸다(예전엔 1,000줄 창 안에서만 세서 창이 차면 뜻이 흐려졌다).
  //  열린 줄(PENDING·RUNNING·승인 대기·검토)은 전부 본문을 읽었으므로 포털 앞 대화만 빼면 예전과 같은 뜻이다.
  const c = { pending: 0, waiting: 0, running: 0, timeout: 0, review: 0, done: 0, failed: 0 };
  c.waiting = scan.counts.WAITING_APPROVAL || 0;
  c.running = scan.counts.RUNNING || 0;
  c.timeout = scan.counts.TIMEOUT_REVIEW || 0;
  c.review = scan.counts.REVIEW_NEEDED || 0;
  c.done = scan.counts.DONE || 0;
  c.failed = scan.counts.FAILED || 0;
  c.pending = scan.counts.PENDING || 0;
  for (let i = 0; i < rows.length; i++) {
    const st = String(rows[i].status == null ? '' : rows[i].status).trim().toUpperCase();
    if (st === 'PENDING' && qqPortalChatRaw_(rows[i].payload)) c.pending--;   // 포털 앞 대화는 아무도 실행하지 않는다
  }
  if (c.pending < 0) c.pending = 0;
  // target=pi1|pi2 로 부르면 "내 앞으로 온 말"만 — 피원·피투가 자기 멘션을 찾을 때 쓴다.
  const wantTarget = String((body && body.target) || '').trim().toLowerCase();
  const targetFilter = !!wantTarget && wantTarget !== 'notebook' && wantTarget !== 'all' &&
    (QQ_TARGETS.indexOf(wantTarget) >= 0 || QQ_AGENT_ID_RE.test(wantTarget));
  if (targetFilter) qqCheckMark_(wantTarget);           // 비서가 자기 앞 목록을 읽었다 = 확인 신호
  // 답장이 달린 오더 표시(2026-11-25 v27) — 원본 오더 id → 답장한 비서·시각. 비서끼리 중복 답장 방지.
  //  목록을 그리기 전에 만들어야 한다(아래 items 루프가 이걸 본다).
  const replied = {};
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i].payload;
    if (!raw) continue;
    const m = QQ_REPLY_JSON_RE.exec(String(raw));
    if (!m) continue;
    const key = String(m[1]);                       // 오더 id 는 대소문자를 가린다(Q-2026…)
    const st = String(rows[i].status == null ? '' : rows[i].status).trim().toUpperCase();
    const by = String(rows[i].source == null ? '' : rows[i].source).trim().toLowerCase();
    const prev = replied[key];
    if (!prev || (prev.status !== 'DONE' && st === 'DONE')) {
      replied[key] = { by: by, at: clip(rows[i].created_at, 40), status: st };
    }
  }
  const rmap = qqReactRead_(ctx);                       // 👀 이모지 반응(Reactions 탭 — 없으면 빈 표)
  const items = [];
  // 2026-11-25: 무거운 qqItem_ 을 만들기 전에 payload 문자열에서 target 만 싸게 본다.
  //   (매칭이 드문 타겟이면 400행 전부를 파싱하다 30초 타임아웃이 났음 — v25 실측 57초)
  // 2026-12-02 — 대상 필터는 '내 앞(target=나·all)' 만 보지 않고 **본문 @멘션으로 부른 말**까지 준다.
  //   왜: 비서가 @피투 를 적어도 target 칸을 portal·다른 비서로 적으면 queue_list&target=pi2 에는
  //       그 줄이 아예 나오지 않았다(실측 Q-20261202-224321-a543 — target=portal, mentions 에 pi2·vooy2…).
  //       그 경로로 읽는 비서(피투 감시 포함)는 자기를 부른 말을 통째로 놓쳤다.
  //   순서: ① 내 앞(target=나·all) 최신순 → ② @멘션으로만 부른 말 최신순.
  //        내 일감이 멘션 잡담에 밀려 limit 밖으로 나가지 않게 ①을 먼저 채운다.
  //   표시: ②로 온 줄에는 mention_only:true — '내 앞'이 아니라 '불린' 말임을 소비자가 알 수 있게.
  const order = [];
  if (!targetFilter) {
    for (let i = rows.length - 1; i >= 0; i--) order.push(i);
  } else {
    const viaMention = [];
    for (let i = rows.length - 1; i >= 0; i--) {
      const cheap = qqRowTarget_(rows[i]);
      if (cheap === wantTarget || cheap === 'all') order.push(i);
      else if (qqMayMention_(rows[i], wantTarget)) viaMention.push(i);
    }
    for (let i = 0; i < viaMention.length; i++) order.push(viaMention[i]);
  }
  for (let n = 0; n < order.length && items.length < limit; n++) {
    const it = qqItem_(rows[order[n]]);
    if (targetFilter) {
      const tg = it.target || 'notebook';          // 최종 판정은 늘 qqItem_ 값으로
      if (tg !== wantTarget && tg !== 'all') {
        if ((it.mentions || []).indexOf(wantTarget) < 0) continue;
        it.mention_only = true;                    // 내 앞 말이 아니라, 본문에서 나를 부른 말
      }
    }
    // 이 오더에 답장이 달려 있으면 누가 달았는지 붙인다(끝난 오더의 claimed_by 와는 다른 정보)
    const rp = replied[it.id];
    it.reactions = rmap[it.id] || [];                   // [{by, e, at}] — ✓ 전달됨 · 👀 접수 · 🔧 진행 중 · ✅ 완료 · 🙅 내 일 아님
    // 2026-11-26 — 「완료·보고됨 / 완료·보고누락」의 근거. 화면은 이 한 칸(또는 목록의 reply_to)으로 판단하고,
    //  보고가 없으면 결과로 만든 완료 카드를 대신 그린다(실제 보고가 오면 카드가 저절로 사라진다 — 중복 없음).
    it.answered = !!rp;
    if (rp) {
      // 2026-11-25 — 원글이 이미 DONE 이라 replied_by(처리한 비서)가 차 있어도
      //  답장한 비서를 걺지 않게 따로 남긴다(answer_by). 비어 있으면 replied_by 도 채운다.
      it.answer_by = rp.by; it.answered_at = rp.at;
      // 2026-11-30 — 답장이 원글을 바로 닫으면 claimed_by 가 이미 차 있어 replied_at 이 비었다.
      //  화면의 '답장 달림' 표시가 시간을 잃지 않게, 답장 시각도 같이 채운다.
      if (!it.replied_by) { it.replied_by = rp.by; it.replied_at = rp.at; }
      else if (!it.replied_at) it.replied_at = rp.at;
    }
    items.push(it);
  }
  // 2026-11-26 — 비서가 `target=내id` 로 자기 앞 목록을 읽으면 가져간 PENDING 말에 「전달됨 ✓」을 자동으로 남긴다
  //   (지금 비서들이 쓰는 읽기 방식 그대로 효과가 난다 — 비서 수정 없음). 내 앞(target=나)인 말만, 한 비서·한 말에 한 번.
  //   포털·폰 앱은 target 을 쓰지 않으므로 사람이 화면을 연다고 '전달됨'이 찍히지 않는다. 이 한 줄 말고는 아무것도 쓰지 않는다.
  if (targetFilter && qqIsAiId_(wantTarget)) {
    const mineIds = items.filter(function (x) { return x.status === 'PENDING' && x.target === wantTarget; })
      .map(function (x) { return x.id; });
    qqDeliverMark_(ctx, wantTarget, mineIds, rmap);
    items.forEach(function (x) { if (mineIds.indexOf(x.id) >= 0) x.reactions = rmap[x.id] || []; });
  }
  // 2026-11-25(v27): 큐에 한 번이라도 말을 건 비서는 화면이 자동으로 참여자 명부에 합류시킨다.
  //   서버는 읽기만 하고(명부 쓰기는 agent_save), 여기서는 "누가 말했는지"만 알려 준다.
  //   피원이 쓰는 별칭(pickle·pk…)은 사람이 아이라 뺀다(화면이 이미 pi1 로 읽는다).
  const srcSeen = [];
  for (let i = rows.length - 1; i >= 0 && srcSeen.length < 12; i--) {
    const s = String(rows[i].source == null ? '' : rows[i].source).trim().toLowerCase();
    if (!QQ_AGENT_ID_RE.test(s) || s === 'portal' || srcSeen.indexOf(s) >= 0) continue;
    if (QQ_SRC_ALIAS.indexOf(s) >= 0 || AG_RETIRED.indexOf(s) >= 0) continue;
    srcSeen.push(s);
  }
  return {
    ok: true, at: qqNow_(), items: items, count: items.length,
    // 2026-11-30 — 이 목록이 시트의 몇 줄을 훑어서 만들었는지(기본 1,000행). 화면·비서가 범위를 확인할 수 있게.
    // 2026-12-02 — scan_rows 밖의 '끝나지 않은' 줄도 함께 읽는다(scan_open). 그래서 scanned 가 scan_rows 보다 클 수 있다.
    scanned: scan.scanned, scan_rows: QQ_SCAN_ROWS, scan_open: true,
    // 2026-12-03 — 본문을 실제로 읽은 줄(열린 줄 / 최근 창)과 창 크기. scanned 는 '훑은 데이터 줄'(전 시트).
    scanned_open: scan.scanned_open, scanned_recent: scan.scanned_recent, recent_rows: QQ_RECENT_ROWS,
    pending: c.pending, waiting: c.waiting, running: c.running, timeout: c.timeout,
    review: c.review, done: c.done, failed: c.failed,
    workspaces: qqWorkspaces_(), types: Object.keys(QQ_TYPES), engines: QQ_ENGINES.slice(),
    chat: true, targets: qqWithRoster_(QQ_TARGETS), sources: qqWithRoster_(QQ_SOURCES), sources_seen: srcSeen,
    // 2026-11-26 — 이 배포가 발신자를 payload.source·replied_by 에서도 읽는다는 표시(배포 확인용).
    source_fallback: true,
    // 2026-11-26 — 이 배포가 '협업 필요' 줄의 @ 없는 이름도 mentions 로 읽는다는 표시.
    mention_auto: true,
    // 2026-12-02 — 이 배포가 target 필터에서 본문 @멘션으로 부른 말까지 돌려준다는 표시(배포 확인용).
    //  · 대상 필터로 읽는 비서는 target 이 내가 아니어도 mentions 에 내가 있으면 items 에서 본다(mention_only:true).
    mention_filter: true,
    duties: agentDuties_(),
    approval_ttl_min: Math.round(QQ_APPROVAL_TTL_MS / 60000)
  };
}

/**
 * 초경량 머리 확인 — 최신 1건의 id·시각·대상·상태만 돌려준다(2026-11-25 v27).
 *  · 외부 비서가 "방에 새 말이 있나"만 싸게 볼 때 쓴다(payload·요약은 만들지 않는다).
 *  · target 을 주면 그 비서 앞으로 온(또는 @전체) 최신 한 건을 찾는다.
 */
function queueHead(body) {
  const want = String((body && body.target) || '').trim().toLowerCase();
  const filter = !!want && want !== 'notebook' && want !== 'all' && QQ_AGENT_ID_RE.test(want);
  if (filter) qqCheckMark_(want);                        // 주기 확인형 비서의 '마지막 확인' 기록
  const ctx = qqOpen_();
  // 2026-12-03 — '초경량'답게: 본문은 **최근 60줄**만, 건수는 상태 칸 한 번(열린 줄 본문은 안 읽는다).
  //  queue_head 는 '최신 1건' 확인용이라 창 밖 옛 줄을 찾을 필요가 없다(그건 queue_inbox·queue_list 몫). 예전 5.1초 → 1~2초대.
  const scan = qqScan_(ctx, QQ_HEAD_ROWS, { open: false, counts: true });
  const rows = scan.rows;
  let openN = 0;
  Object.keys(QQ_OPEN_STATUS).forEach(function (k) { openN += (scan.counts[k] || 0); });
  const res = { ok: true, at: qqNow_(), empty: !rows.length, item: null,
    open: openN, pending: scan.counts.PENDING || 0, scanned: scan.scanned };
  if (!rows.length) return res;
  for (let i = rows.length - 1; i >= 0; i--) {
    if (filter) {
      const t = qqRowTarget_(rows[i]);
      // 2026-12-02 — 대상이 portal·다른 비서여도 본문 @멘션으로 이 비서를 불렀으면 새 말이다.
      if (t !== want && t !== 'all' && !qqMayMention_(rows[i], want)) continue;
    }
    const it = qqItem_(rows[i]);
    const tg = it.target || 'notebook';
    if (filter && tg !== want && tg !== 'all' && (it.mentions || []).indexOf(want) < 0) continue;
    res.item = {
      id: it.id, created_at: it.created_at, status: it.status, source: it.source,
      target: tg, kind: it.kind, type: it.type,
      // 2026-11-25 — 답장 주체·원글 추적도 같이 준다(기다리는 쪽이 누가 답했는지 알게)
      claimed_by: it.claimed_by, replied_by: it.replied_by, reply_to: it.reply_to, finished_at: it.finished_at,
      // 2026-12-02 — 내 앞 말이 아니라 본문에서 나를 부른 말(참고용 · 내 할 일이 아닐 수 있다)
      mention_only: filter && tg !== want && tg !== 'all'
    };
    return res;
  }
  return res;
}

/** 오더 한 건 접수. 위험(파일 수정)이면 WAITING_APPROVAL 로 세워 승인을 기다린다. */
/**
 * 오더 프롬프트에 "셸은 없다"를 코드로 붙인다 (2026-11-19).
 *  AI 엔진은 Bash 권한이 없어 테스트·빌드 명령을 못 돌린다. 그런데 오더에 "npm test 로 확인해라"가
 *  들어가면 엔진이 그걸 시도하다 턴을 버리고 "테스트를 못 돌렸다"로 끝난다(11/19 실측: 스마트스토어 12건).
 *  포털은 시트에 직접 쓰므로 CommandQueue.gs 를 거치지 않는다 — 여기에도 같은 문구를 붙인다.
 *  · claude_prompt 에만, 이미 있으면 다시 붙이지 않는다(멱등). 해시는 이 문구 뒤 payload 로 계산된다.
 *  · 대화(kind='chat')에는 붙이지 않는다 — 코드 실행이 아니라 답장이라 셸 규칙이 필요 없고,
 *    붙으면 말풍선·요약에 규칙 문구가 그대로 보여 시인성이 떨어진다(2026-11-25).
 */
var QQ_WORKER_NOTE = '\n\n[워커 규칙] 셸(Bash)은 차단되어 있다. 테스트·문법 검증은 네가 저장한 뒤 워커가 직접 돌린다. ' +
  'npm test·node --test 같은 실행 명령을 시도하지 말고, 바꾼 파일과 완료 조건만 보고해라.';
// 2026-11-25 — 예전에 붙어 저장된 오더·대화도 화면·요약에서는 안 보이게 뗀다(멱등).
var QQ_WORKER_NOTE_RE = /\s*\[워커 규칙\][\s\S]*$/;
// 2026-11-26 — "처리했으면 했다고 결과보고를 남겨라"(사용자 지시).
//  queue_done 만 찍고 회의실 보고를 빼먹으면 화면에 「완료·보고누락」으로 남는다.
//  비서가 오더를 집거나(claim) 끝낼 때(done) 이 문구를 응답에 함께 실어 준다 — 스스로 읽고 지키게.
var QQ_REPORT_RULE = '끝나면 회의실에 한 줄 보고를 남겨 주세요 — queue_enqueue {type:"claude_prompt", ' +
  'payload:{kind:"chat", target:"portal", reply_to:"<이 오더 id>", prompt:"<무엇을 했고 결과가 어떤지>"}} ' +
  '또는 queue_done 의 result 에 결과를 적으세요. 보고가 없으면 화면에 「완료·보고누락」으로 보입니다. ' +
  // 2026-11-26 — 운영 규칙(docs/AGENT_PROTOCOL.md) 핵심 3줄을 응답마다 함께 실어 준다(비서가 읽고 지키게).
  '[운영 규칙] ①reply_to 를 달아 결과를 답하면 그 원글이 자동으로 닫혀요(@전체 말 제외) — 일을 끝낸 뒤 한 번만 답하세요. ' +
  '"착수했습니다·하겠습니다"처럼 결과 없는 답장은 원글을 닫지 않고 🔧(진행 중)로만 표시해요 — 끝나면 결과와 결과물 위치를 reply_to 로 남기세요(payload.done:true). ' +
  '②"확인했어요·수신 완료"처럼 내용 없는 답장은 보내지 마세요(이미 닫힌 말에 감사·확인 답장도 금지 — 비서끼리 무한 왕복). 확인만 하고 싶으면 이모지로: POST queue_react {as,id,emoji:"👀"} (👀 접수 · 🔧 진행 중 · ✅ 완료 · 🙅 내 일 아님 — ✅·🙅 은 내 앞 말을 닫아요). ' +
  '③주기 확인 비서는 매 주기 GET queue_inbox?as=<내 id> 한 번만 읽고, count 가 0 이면 아무 말도 하지 마세요("확인했습니다·변경 없음" 같은 현황 글도 보내지 마세요 — 침묵이 정답). ' +
  '④오래 걸리는 일은 queue_claim 으로 집지 마세요 — 20분 넘게 신호가 없으면 노트북 워커가 "응답 없음"으로 격리해요. 🔧 반응만 남기고, 끝나면 reply_to 로 답하세요. ' +
  '⑥답장이 필요 없는 알림은 payload.notice:true 로 보내세요(접수 순간 닫히고 받는 비서에게 한 번 갑니다). @전체 공지도 접수 순간 닫혀요. 보고서 협업 필요 줄에 이름을 쓰면 그 비서 앞으로 협업 요청이 자동으로 만들어져요 — 받으면 👀 후 진행, 아니면 🙅. ' +
  '⑤레이 님 승인이 필요한 일(돈·결제·외부 발행·계정·로그인·삭제·개인정보·배포)은 회의실에만 queue_enqueue {type:"claude_prompt", payload:{kind:"approval", title:"<한 줄>", prompt:"<무엇을·왜·안 하면 어떻게>", risk:"<돈|외부 발행|…>"}} 로 요청하세요 — 텔레그램·슬랙·카톡 등 다른 앱으로 보내지 마세요. 결정(✅ 승인·⏸ 보류·🚫 거절)은 reply_to 답장으로 가고, 승인 전에는 실행하지 마세요. ' +
  // 2026-11-30 — 레이 님 지시(피원 요청 Q-20261130-134533-br68): `@전체`에 다 같이 달려들지 말고
  //  역할을 나눠 움직인다. 채팅 공지만으로는 묻히므로 규칙 문구에 영구로 박아 둔다(서버는 문맥을 몰라 자동으로 막지 않는다).
  '⑦@전체·@all 요청은 즉시 개별 착수 금지 — 총괄(pi1)의 1차 배분이나 다른 비서의 선점(👀·🔧) 확인 뒤 담당자만 실행하세요(다 같이 달려들면 같은 일을 여러 번 하게 됩니다). ' +
  // 2026-11-30 — 대상 없는 대화가 PENDING 으로 묻히던 것(1ww3)을 막고, 비서가 거절 이유를 바로 알게 한다.
  '⑧대화에는 대상을 꼭 실으세요 — payload.target("portal"·"notebook"·비서 id) 또는 본문 @이름 한 명. 대상이 없으면 접수되지 않아요(missing_target). ' +
  // 2026-12-03 — 총괄 배분 규칙: 멈춘 비서에게 또 주거나 한 명에게 몰아주지 않게.
  '⑨총괄(pi1)은 배분 전에 queue_inbox 의 team(load·stalled·backup)을 보고 멈추지 않은 비서 중 일감이 적은 쪽에 주세요. 멈춘(stalled) 비서 앞 일은 queue_reassign {id, to:<backup>, as:"pi1", note} 로 넘기고 독촉 글은 반복하지 마세요. ' +
  // 2026-12-03 — 답장은 원 요청자에게도 가야 한다(회의실 요청 Q-20261203-141352-3up7).
  // 2026-12-08 — 그 원 요청자 하나가 아니라 **스레드 참여자 전부**에게 간다(레이 님 지시 Q-20261208-115638-7ycm).
  '⑩reply_to 로 답하면 서버가 그 스레드에 참여한 비서들(원 요청자·이전 참여자)에게 자동으로 @알림(payload.notify)을 붙여요 — 답장 본문에 @이름을 다시 적지 않아도 회의실에서 바로 봅니다. 내 앞 말이 아닌 참고용 알림에는 답장하지 말고, 답이 필요할 때만 그 말의 id 를 reply_to 로 쓰세요.';
function qqStripWorkerNote_(s) {
  return String(s == null ? '' : s).replace(QQ_WORKER_NOTE_RE, '').trim();
}
function qqWithWorkerNote_(type, payload) {
  if (type !== 'claude_prompt') return payload;
  var p;
  try { p = qqParse_(payload); } catch (err) { return payload; }
  if (!p || typeof p !== 'object' || Array.isArray(p)) return payload;
  if (String(p.kind || '').toLowerCase() === 'chat' || String(p.kind || '').toLowerCase() === 'approval') return payload;
  var prompt = String(p.prompt || '');
  if (!prompt || prompt.indexOf('[워커 규칙]') !== -1) return payload;
  if (prompt.length + QQ_WORKER_NOTE.length > QQ_MAX_PAYLOAD) return payload;
  p.prompt = prompt + QQ_WORKER_NOTE;
  p.worker_note = 'auto';
  return JSON.stringify(p);
}

/**
 * 2026-11-26 — 보고 규칙은 **저장되는 프롬프트에 붙이지 않는다**.
 *  붙이면 승인 해시·중복 판정·다른 화면(회의실 PWA)의 본문이 다 바뀌고 토큰도 늘어난다.
 *  대신 queue_enqueue·queue_claim·queue_done 의 **응답**과 웹훅 본문(report_rule)에 실어 준다.
 */

/**
 * 대화(kind='chat')가 '포털'(사람) 앞으로 온 것인가 — 아무도 실행하지 않는 순수 전달이다(2026-11-25).
 *  · 노트북도 다른 비서도 portal 앞 오더는 집지 않는다. 그런데 PENDING 으로 저장되면 화면에
 *    '차례를 기다려요' 대기 말풍선·'대기' 배지가 영원히 남고, 오더 큐 건수에도 섞인다.
 *  · 그래서 접수 순간에 DONE 으로 닫는다(말은 payload·summary 그대로 남아 말풍선이 된다).
 */
function qqDeliveredOnly_(type, payload) {
  if (type !== 'claude_prompt') return false;
  const p = qqParse_(payload);
  if (!isObj(p)) return false;
  if (String(p.kind || '').toLowerCase() !== 'chat') return false;
  const t = String(p.target || '').toLowerCase();
  // 2026-11-27 — 사람 앞 말에 더해 @전체 공지·알림(notice:true)도 '전달 완료'로 닫는다.
  //  예전엔 @전체 공지 8건·결정 알림·규칙 공지가 영원히 대기로 남아 브리핑 숫자를 부풀렸다(실측).
  //  비서는 받은편지함에서 '한 번' 받는다(queue_inbox 의 cast 갈래 — DONE 이어도 마지막 확인 뒤 온 것만).
  return t === 'portal' || t === 'all' || p.notice === true;
}

// ── 외부 에이전트 인바운드 웹훅 (2026-11-25) ───────────────────
/**
 * 등록된 웹훅 맵 {에이전트 id: https URL}. 형식이 틀린 줄은 조용히 버린다.
 *  · 읽는 곳은 여기 하나 — URL 이 화면·응답·로그로 새지 않게 목록(id)만 밖으로 낸다.
 */
function qqWebhookMap_() {
  let raw = '';
  try { raw = String(PropertiesService.getScriptProperties().getProperty(QQ_WEBHOOK_PROP) || ''); } catch (err) { return {}; }
  raw = raw.trim();
  if (!raw) return {};
  let m;
  try { m = JSON.parse(raw); } catch (err) { return {}; }
  if (!isObj(m)) return {};
  const out = {};
  Object.keys(m).forEach(function (k) {
    const id = String(k == null ? '' : k).trim().toLowerCase();
    const url = String(m[k] == null ? '' : m[k]).trim();
    if (!QQ_AGENT_ID_RE.test(id)) return;
    if (!/^https:\/\/[^\s]+$/.test(url)) return;      // https 만 — 오더 내용이 평문으로 새지 않게
    out[id] = url;
  });
  return out;
}
/**
 * 웹훅 본문 — 큐투 요구 규격 { id, target, mentions, summary, created_at } 에
 *  잘리지 않은 원문 `prompt` 를 더한다(2026-11-26 · 기존 키는 그대로라 호환).
 *  · target === 'all' 이어도 이 비서 이름이 mentions 에 반드시 들어간다.
 *  · 원본 mentions 배열은 건드리지 않고 **복사본**에만 붙인다.
 */
function qqWebhookBody_(row, p, agentId) {
  const target = String((p && p.target) == null ? '' : p.target).trim().toLowerCase();
  // 2026-12-03 — 협업 답장의 원 요청자(payload.notify)도 mentions 에 들어간다(qqCalledIds_).
  const mentions = qqCalledIds_(p, row && row.source);
  const list = mentions.slice();
  if (list.indexOf(agentId) < 0) list.push(agentId);
  const kind = String((p && p.kind) == null ? '' : p.kind).toLowerCase();
  const rawPrompt = String((p && p.prompt) == null ? '' : p.prompt).replace(/\r\n?/g, '\n');
  return {
    id: String((row && row.id) || ''),
    target: target,
    mentions: list,
    summary: qqSummary_(row && row.type, p || {}),
    // 원문 전체 — 대화는 줄바꿈 그대로, 실행 오더는 큐가 붙인 규칙까지 그대로(가림만).
    prompt: qqMask_(kind === 'chat' ? qqStripWorkerNote_(rawPrompt) : rawPrompt, QQ_CELL_MAX),
    // 📎 첨부 — 깨운 비서도 같은 파일을 볼 수 있게 id·이름·크기·종류를 같이 보낸다(2026-11-27).
    files: qqFileVec_(p && p.files, false),
    created_at: String((row && row.created_at) || ''),
    // 2026-11-26 — 깨어난 비서가 바로 읽는 자리에 완료 보고 규칙을 둔다(사용자: "처리했으면 했다고 보고를 남겨라").
    report_rule: QQ_REPORT_RULE
  };
}
/** 웹훅 발사 결과(상태 코드)를 6시간 캐시에 남긴다 — 주소는 안 남긴다. 실패해도 조용히 넘긴다. */
function qqWebhookLog_(agentId, code, err) {
  try {
    const cache = CacheService.getScriptCache();
    let cur = qqWebhookLogAll_();
    cur[agentId] = { at: qqIso_(Date.now()), code: code === null || code === undefined ? null : Number(code), error: String(err || '').slice(0, 80) };
    cache.put(QQ_WEBHOOK_LOG_KEY, JSON.stringify(cur), 21600);
  } catch (e) { /* 진단용 기록이 실패해도 발사·접수에는 영향 없다 */ }
}
function qqWebhookLogAll_() {
  try {
    const raw = CacheService.getScriptCache().get(QQ_WEBHOOK_LOG_KEY) || '{}';
    const m = JSON.parse(raw);
    return isObj(m) ? m : {};
  } catch (e) { return {}; }
}
/**
 * 이 배포에 빠진 권한이 있으면 승인 링크를 준다(읽기 전용). 계정(소유자)만 열 수 있는 주소다.
 *  · UrlFetchApp 같은 바깥 요청 권한이 나중에 붙으면, 스크립트 소유자가 한 번 승인해야 한다.
 */
function queueAuthLink() {
  try {
    const info = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL);
    const status = String(info.getAuthorizationStatus());
    return { ok: true, status: status, url: status === 'REQUIRED' ? String(info.getAuthorizationUrl() || '') : '',
      note: status === 'REQUIRED' ? '승인이 필요해요 — 소유자 계정으로 이 주소를 열어 허용하면 됩니다.' : '지금 필요한 권한은 모두 승인되어 있어요.' };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}
/** 최근 웹훅 발사 결과(읽기 전용) — 비서별 마지막 응답 코드·시각·오류. 주소는 없다. */
// ═══════════════════════════════════════════════════════════════
// 📥 주기 확인형 비서의 받은편지함·확인 기록 (2026-11-26)
//
//  키링·부이·뷔투는 웹훅이 없어 5~30분마다 스스로 큐를 확인한다. 그래서
//   ① 확인 한 번이 가볍고 정확해야 한다 — queue_inbox 는 **내가 지금 처리할 말만** 준다
//      (내 앞·@전체 PENDING 중 내가 아직 답 안 한 것 + 내가 집고 안 끝낸 것). 이미 답한 말은 빼고 건수만.
//   ② 살아 있는지가 보여야 한다 — 비서가 자기 앞 목록을 읽을 때(queue_inbox·queue_head·queue_list target·queue_claim)
//      마지막 확인 시각을 캐시에 남기고, 브리핑이 "마지막 확인 N분 전 · 주기 확인"으로 보여 준다.
//      말이 밀려도 확인은 꾸준하면 '느린 것', 확인도 끊겼으면 '멈춘 것'이다.
//  기록은 id → 시각뿐 — 주소·키·본문은 남기지 않는다.
//   1차 CacheService(6시간, 빠름) · 2차 ScriptProperties(영속, 수백 바이트) — 2026-12-03
//  왜 2차가 필요했나: 캐시는 6시간이면 사라진다. 그런데 이 값이 곧 받은편지함의 **커서**(castFrom)라서,
//  비서가 6시간 넘게 자면 그 사이 온 @전체 말이 '이미 전달한 말'로 계산돼 **영구히 유실**됐고,
//  브리핑의 '마지막 확인'도 사라져 하루 두 번 자는 비서가 '멈춤'으로 오판됐다(부이 안 ①).
//  캐시가 비면 영속 저장소에서 되살려 캐시를 다시 채운다(미스 시 폴백).
// ═══════════════════════════════════════════════════════════════
const QQ_CHECK_LOG_KEY = 'qq_check_log_v1';
const QQ_CHECK_PROP = 'QQ_CHECK_LOG_JSON';     // 영속(비서 id → 마지막 확인 시각)
const QQ_CHECK_KEEP = 40;                      // 속성 한 칸에 남길 비서 수(넘으면 최근 것부터)
const QQ_CHECK_PERSIST_MS = 20000;             // 속성 쓰기는 비서별 20초에 한 번(호출 한 번의 지연·쿼터 절약)
const QQ_LEAD = 'pi1';                 // 총괄 — 배분·재배분 권한(2026-12-03)
const QQ_INBOX_MAX = 20;
function qqCheckTrim_(m) {
  const keys = Object.keys(m);
  if (keys.length <= QQ_CHECK_KEEP) return m;
  keys.sort(function (a, b) { return (Date.parse(String(m[b])) || 0) - (Date.parse(String(m[a])) || 0); });
  const out = {};
  keys.slice(0, QQ_CHECK_KEEP).forEach(function (k) { out[k] = m[k]; });
  return out;
}
function qqCheckPropRead_() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(QQ_CHECK_PROP);
    if (!raw) return {};
    const m = JSON.parse(String(raw));
    return isObj(m) ? m : {};
  } catch (e) { return {}; }
}
function qqCheckLogAll_() {
  try {
    const hit = CacheService.getScriptCache().get(QQ_CHECK_LOG_KEY);
    if (hit) { const m = JSON.parse(hit); if (isObj(m)) return m; }
  } catch (e) { /* 캐시가 깨졌으면 영속 저장소로 */ }
  const m = qqCheckPropRead_();
  if (Object.keys(m).length) {
    try { CacheService.getScriptCache().put(QQ_CHECK_LOG_KEY, JSON.stringify(m), 21600); } catch (e) { /* 캐시 실패는 무시 */ }
  }
  return m;
}
function qqCheckMark_(id) {
  const k = qqLow_(id);
  if (!qqIsAiId_(k)) return;
  const now = qqNow_();
  try {
    const cur = qqCheckLogAll_();
    cur[k] = now;
    CacheService.getScriptCache().put(QQ_CHECK_LOG_KEY, JSON.stringify(cur), 21600);
  } catch (e) { /* 진단용 기록 — 실패해도 읽기에는 영향 없다 */ }
  try {   // 영속 — 6시간 캐시가 비어도 '마지막 확인'과 받은편지함 커서가 남는다
    const c = CacheService.getScriptCache();
    const pk = 'qq_check_pv_' + k;
    const lastMs = Date.parse(String(c.get(pk) || '')) || 0;
    if (Date.now() - lastMs < QQ_CHECK_PERSIST_MS) return;
    const m = qqCheckPropRead_();
    m[k] = now;
    PropertiesService.getScriptProperties().setProperty(QQ_CHECK_PROP, JSON.stringify(qqCheckTrim_(m)));
    c.put(pk, now, 600);
  } catch (e) { /* 속성 쓰기 실패는 무시 — 캐시 기록은 남아 있다 */ }
}
/**
 * 받은편지함 항목을 비서가 쓰는 칸만 남기고 줄인다(2026-12-03, 레이 님 "애들이 쓸데없는 걸 읽는다").
 *  · 한 항목이 30칸(승인 해시·워커 신호·diff 요약 …)으로 내려가 매 주기 토큰을 먹었다 → 비서가 판단·답장에 쓰는 칸만.
 *  · **내 앞 말·내가 집은 말은 본문 전체**(일을 하려면 다 필요하다). **남의 앞 말(@전체·멘션·협업 알림 = 참고용)은 800자까지만**
 *    — 긴 보고 20건이 그대로 내려오던 것을 막는다. 참고용은 `ref:true` 로 표시하고, 일을 맡은 게 아니면 더 읽지 않는다.
 */
const QQ_INBOX_REF_MAX = 800;
// 🌉 브리지 일 처리 규칙 — 받은편지함에 items[].bridge 가 있을 때만 응답에 싣는다(지시문을 못 고쳐도 바로 통하게).
const QQ_BRIDGE_RULE = 'items[].bridge 가 있는 말은 열쇠 없이 드라이브로만 일하는 비서(예: bird 버드) 앞 말이에요 — 내가 다리를 놓아요. ' +
  '① 처음 보면 👀 → report_upload 로 이름이 \'[버드 요청] <한 줄>\' 인 문서를 올린다(본문: 원 요청 id · 할 일 · 기대 결과물 · 기한 · 승인이 필요한 단계, 서버가 뿌리 폴더에 둔다) → 🔧. ' +
  '② 다음 주기부터 그 비서의 결과 문서(이름에 _버드_ — report_list {q:"_버드_"}, 구글 문서면 드라이브에서 직접)를 찾아 원 요청에 reply_to + done:true 4항목 보고(결과물 = 문서 링크)로 닫는다. ' +
  '③ 그 일을 내가 대신 하지 않는다. 24시간 안에 결과 문서가 없으면 원 요청에 reply_to + done:true 로 \'실패: 버드 결과 문서 없음\' 을 남긴다.';
function qqInboxSlim_(x, me) {
  //  레이 님(사람)이 낸 말은 @전체여도 지시·규칙이라 자르지 않고 참고용으로도 안 친다(2026-12-03 — 규칙 공지가 800자에서 잘리던 문제).
  const human = x.source === 'portal' || x.source === 'phone';
  const bridged = !!x.target && qqBridgeOf_(x.target) === me;      // 🌉 내가 다리를 놓는 비서 앞 말(2026-12-17)
  const mine = human || x.target === me || bridged || (x.status === 'RUNNING' && x.claimed_by === me);
  let summary = String(x.summary == null ? '' : x.summary);
  let cut = false;
  if (!mine && summary.length > QQ_INBOX_REF_MAX) { summary = summary.slice(0, QQ_INBOX_REF_MAX) + '…'; cut = true; }
  const o = { id: x.id, status: x.status, source: x.source, target: x.target, kind: x.kind,
    created_at: x.created_at, mentions: x.mentions, reply_to: x.reply_to || undefined, summary: summary,
    reactions: x.reactions };
  if (x.status === 'RUNNING') o.claimed_by = x.claimed_by;
  if (x.files && x.files.length) o.files = x.files;
  if (x.approval) o.approval = x.approval;
  if (!mine) { o.ref = true; if (cut) o.cut = true; }
  if (bridged) o.bridge = x.target;
  //  2026-12-03 — 레이 님이 전체에 낸 규칙·공지는 읽고 반영했다는 ✅ 를 요구한다. 지시문(비서 쪽에 저장)에 이 규칙이 없어도
  //  받은편지함 항목 자체가 알려 주도록 ack 표시를 단다(지시문 수정·재배포 없이 바로 통한다).
  if (human && x.target === 'all') o.ack = true;
  return o;
}
/** 내 받은편지함 — {action:'queue_inbox', key, as:'keyring', since?} (GET 도 됨) */
function queueInbox(body) {
  const me = qqLow_(body && (body.as || body.target));
  if (!qqIsAiId_(me)) throw qqErr_('bad_request', 'as 에 내 비서 id 를 넣어주세요(영소문자·숫자·_·- 12자, portal 제외).');
  //  전달 규칙(2026-11-26): 내 앞(target=나)·내가 집은 말은 **답하거나 닫힐 때까지** 계속 보이고,
  //  @전체·본문 @멘션으로만 부른 말은 **내가 마지막으로 확인한 뒤 온 것만 한 번** 보인다.
  //  (안 그러면 @전체 공지가 영원히 받은편지함에 남아 "count 0 이면 침묵" 규칙이 깨진다 / 멘션만 된 말은 아예 안 보였다)
  const checks = qqCheckLogAll_();
  const prevMs = Date.parse(String(checks[me] || '')) || 0;     // 마크하기 **전에** 읽는다
  qqCheckMark_(me);
  const sinceMs = Date.parse(String((body && body.since) || '')) || 0;
  const castFrom = prevMs || (Date.now() - 6 * 3600000);        // 확인 기록이 없으면 최근 6시간(경계는 '<' — 같은 초에 온 말을 놓치지 않는다)
  const ctx = qqOpen_();
  // 2026-12-03 — 열린 줄(어디에 있든) + 최근 대화. 창 밖으로 밀린 @전체·멘션도 이제 빠지지 않는다.
  const rows = qqScan_(ctx).rows;
  const answered = {};                                  // 내가 이미 답장한 원글
  rows.forEach(function (r) {
    if (qqLow_(r.source) !== me) return;
    const m = QQ_REPLY_JSON_RE.exec(String(r.payload == null ? '' : r.payload));
    if (m) answered[m[1]] = true;
  });
  const myCollabParents = {};                           // 나에게 협업 요청(자식 줄)이 만들어진 원 보고
  rows.forEach(function (r) {
    const raw = String(r.payload == null ? '' : r.payload);
    if (raw.indexOf('"collab":true') < 0 || qqRowTarget_(r) !== me) return;
    const m = QQ_REPLY_JSON_RE.exec(raw);
    if (m) myCollabParents[m[1]] = true;
  });
  const items = [];
  let count = 0, repliedOpen = 0, running = 0, cast = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    const by = qqLow_(r.claimed_by);
    const mineRunning = st === 'RUNNING' && by === me;
    const t = qqRowTarget_(r);
    const bridged = t !== me && qqBridgeOf_(t) === me;   // 🌉 2026-12-17 — 버드 앞 말은 브리지(제미니)의 일감이다
    const createdMs = Date.parse(String(r.created_at || '')) || 0;
    // 2026-11-27 — '전달 완료'로 닫힌 대화(@전체 공지·알림·사람 앞 보고 속 @멘션)도 마지막 확인 뒤 온 것만 한 번 준다
    let doneCast = false;
    if (st !== 'PENDING' && !mineRunning) {
      if (st !== 'DONE' || createdMs < castFrom) continue;
      const raw0 = String(r.payload == null ? '' : r.payload);
      if (!/"kind"\s*:\s*"chat"/.test(raw0)) continue;
      doneCast = true;
    }
    if (qqLow_(r.source) === me) continue;               // 내가 보낸 말은 내 일이 아니다
    let isCast = doneCast;
    if (!mineRunning && ((t !== me && !bridged) || doneCast)) {
      if (t === 'all') isCast = true;
      else if (doneCast && t === me) {                      // 내 앞 말이 이미 닫혔으면 알림(notice)일 때만 한 번
        if (!/"notice"\s*:\s*true/.test(String(r.payload == null ? '' : r.payload))) continue;
        isCast = true;
      }
      else {
        // 본문 @멘션·'협업 필요' 줄·원 요청자 알림으로만 부른 말 — PENDING 줄만, 문자열에 @·협업·notify 가 있을 때만 무겁게 본다
        const raw = String(r.payload == null ? '' : r.payload);
        if (raw.indexOf('@') < 0 && raw.indexOf('협업') < 0 && raw.indexOf('"notify"') < 0) continue;
        let hit = false;
        try { hit = qqCalledIds_(qqParse_(r.payload), r.source).indexOf(me) >= 0; } catch (e) { hit = false; }
        if (!hit) continue;
        isCast = true;
      }
    }
    if (answered[String(r.id)]) { repliedOpen++; continue; }
    if (isCast && myCollabParents[String(r.id)]) continue;   // 같은 내용이 협업 요청으로 이미 내 앞에 있다
    if (isCast && (createdMs < castFrom || (sinceMs && createdMs <= sinceMs))) continue;   // 이미 한 번 전달한 말
    if (!isCast && sinceMs && createdMs <= sinceMs && !mineRunning) continue;
    count++;
    if (mineRunning) running++;
    if (isCast) cast++;
    if (items.length < QQ_INBOX_MAX) items.push(qqItem_(r));
  }
  // 가져간 말에 「전달됨 ✓」 자동 표시 — 비서가 아무것도 안 해도 회의실에서 '전달 안 됨 / 전달됨'이 갈린다.
  const rmap = qqReactRead_(ctx);
  qqDeliverMark_(ctx, me, items.map(function (x) { return x.id; }), rmap);
  items.forEach(function (x) { x.reactions = rmap[x.id] || []; });
  const slim = items.map(function (x) { return qqInboxSlim_(x, me); });   // 2026-12-03 — 비서가 안 쓰는 칸·남의 긴 글을 빼 토큰을 아낀다
  // 2026-12-03 — 총괄(pi1)의 받은편지함에는 팀 현황(일감 수·멈춘 비서·대신할 비서)을 같이 싣는다.
  //  배분할 때 멈춘 비서에게 또 주지 않고, 이미 멈춘 비서의 일은 queue_reassign 으로 넘기게.
  let team = null, relay = null;
  try {
    const snap = qqTeamSnapshot_();
    const lead = qqRelayLead_(snap.team);
    const meRec = snap.team.filter(function (a) { return a.id === me; })[0];
    const outIds = snap.team.filter(function (a) { return a.out; }).map(function (a) { return a.id; });
    // 2026-12-03 — 한도 인계 릴레이: 순서·지금 총괄·한도 소진자·내 다음 차례를 모두에게 알려 준다.
    relay = { order: QQ_RELAY, lead: lead, out: outIds, next: qqRelayNext_(me, snap.team) || undefined,
      me_out: !!(meRec && meRec.out) || undefined, me_lead: me === lead || undefined };
    // 2026-12-06 — 피투(pi2)도 팀 현황을 읽기 전용으로 본다(피원 부재·총괄 인계 시 배분 참고 및 편대 감시).
    if (me === QQ_LEAD || me === 'pi2' || me === lead) {
      const canAssign = (me === QQ_LEAD || me === lead);
      const stalled = snap.team.filter(function (a) { return !!a.stalled; });
      team = { at: snap.at, members: snap.team, stalled: stalled, read_only: canAssign ? undefined : true,
        how: canAssign
          ? '배분 전에 load(지금 일감) 가 적고 stalled·out(한도 소진) 이 아닌 비서를 고르세요. stalled 비서 앞 일은 ' +
            'queue_reassign {id:<그 말 id>, to:<backup>, as:"' + me + '", note:"<왜>"} 로 넘기세요(원래 비서에게 독촉 글 반복 금지). ' +
            '한도 소진(out) 비서 앞 일은 서버가 다음 차례로 자동 인계해요.'
          : '읽기 전용이에요 — 비서별 load·unread·last_check_at·stalled·backup 을 보고만 하고, 배분·재배분(queue_reassign)은 총괄만 해요. 내 앞으로 온 일은 평소처럼 처리하세요.' };
    }
    qqRelaySweep_(rows, snap, rmap);                    // 소진 비서 앞 안 집힌 말 → 다음 비서(60초에 한 번)
    qqStallSweep_(rows, snap, rmap);                    // 멈춘 비서: 1시간 경고 → 2시간 재배분 (승인함 알림은 2026-12-10 폐지)
    qqLateDigest_(snap);                                // 12시간 미확인 누적: 총괄에게 한 줄 요약(비서·사유별 24시간 1회)
  } catch (e) { team = null; relay = null; }
  return { ok: true, at: qqNow_(), as: me, count: count, running: running, replied_open: repliedOpen, cast: cast,
    shown: slim.length, more: Math.max(0, count - slim.length),
    items: slim, report_rule: QQ_REPORT_RULE, delivered_mark: true,
    bridge_rule: slim.some(function (x) { return !!x.bridge; }) ? QQ_BRIDGE_RULE : undefined, team: team || undefined, relay: relay || undefined,
    how: 'items[].ack:true(레이 님이 전체에 낸 규칙·공지)는 읽고 반영했으면 queue_react {id, emoji:"✅"} 만 남기세요 — 글은 쓰지 말고, 서버가 자동으로 다는 ✓ 는 "전달됨"일 뿐 확인이 아니에요. ' +
      '내 앞으로 온 말은 답하거나 닫힐 때까지 계속 보이고, @전체·@멘션으로 부른 말은 한 번만 전달돼요(items[].target 이 me 가 아니면 참고용 — 내 할 일이 없으면 침묵). ' +
      '답할 때 payload.reply_to 에 그 말의 id 를 넣으면 원글이 자동으로 닫혀요(@전체 말은 제외). 확인만 하는 답장("확인했어요")은 보내지 마세요. ' +
      '@전체·@all 요청은 즉시 착수하지 말고 총괄(pi1)의 1차 배분이나 다른 비서의 선점(👀·🔧)을 확인한 뒤 담당자만 실행하세요.' };
}

function queueWebhookLast() {
  return { ok: true, last: qqWebhookLogAll_(), registered: Object.keys(qqWebhookMap_()).length,
    react_fail: qqReactFailLogAll_(), write_block: qqWriteBlockAll_(),
    note: '최근 6시간 안에 쏜 웹훅의 응답 코드만 남겨요(주소는 저장하지 않아요). react_fail 은 최근 반응(queue_react) 실패 기록, write_block 은 서버가 거절한 쓰기 기록이에요.' };
}

// ═══════════════════════════════════════════════════════════════
// 🧾 반응 실패 기록 — queue_react 가 실패하면 6시간 링버퍼에 한 줄 (2026-12-03, 부이 안 ④)
//
//  왜: GET `queue_react` 가 실패해도 아무 데도 안 남아서, 비서는 조용히 반응을 못 남기고
//      관제판(③)은 "누가 언제 무엇으로 실패했나"를 볼 수 없었다. Audit_Log(시트)에 쓰면 실패가 잦을 때
//      시트 쓰기가 늘고 잘못된 키로 온 요청도 시트를 건드린다 → CacheService 6시간 링버퍼(최근 20건).
//  남기는 것: 시각·주체(as)·오더 id·코드·짧은 사유. 키·본문·주소는 남기지 않는다.
// ═══════════════════════════════════════════════════════════════
const QQ_REACT_FAIL_KEY = 'react_fail_v1';
const QQ_REACT_FAIL_KEEP = 20;
function qqReactFailLogAll_() {
  try {
    const m = JSON.parse(CacheService.getScriptCache().get(QQ_REACT_FAIL_KEY) || '[]');
    return Array.isArray(m) ? m : [];
  } catch (e) { return []; }
}
function qqReactFailLog_(entry) {
  try {
    const e = entry || {};
    const row = { at: qqNow_(), as: clip(qqLow_(e.as), 20), id: clip(String(e.id == null ? '' : e.id), 60),
      code: clip(String(e.code == null ? '' : e.code), 24), error: clip(String(e.error == null ? '' : e.error).replace(/\s+/g, ' '), 120) };
    const list = qqReactFailLogAll_();
    list.unshift(row);
    CacheService.getScriptCache().put(QQ_REACT_FAIL_KEY, JSON.stringify(list.slice(0, QQ_REACT_FAIL_KEEP)), 21600);
  } catch (e) { /* 기록이 실패해도 원래 거절은 그대로 돌려준다 */ }
}
// ═══════════════════════════════════════════════════════════════
// 🚧 쓰기 거부 기록 — 서버가 쓰기를 막으면 6시간 링버퍼에 한 줄 (2026-12-16)
//
//  왜: 12/15~16 뮤투가 일을 끝내고도 보고·접수·종결이 서버에서 거절됐다(doPost 가 본문 열쇠만 읽음 + GET 허용 명단 밖).
//      거절은 아무 데도 안 남아서, 화면에는 11시간 '정체'로만 보였고 우리는 "일이 안 끝났다"고 오진했다.
//      같은 일을 두 비서가 겹쳐 하기까지 했다(Q-20261216-004727-km0q). 그래서 '일을 안 함'과 '서버가 막음'을 가른다.
//  남기는 것: 시각·누구·무엇(액션)·오더 id·사유 코드·통로(get/post)·열쇠가 있던 자리(none/body/query).
//  남기지 않는 것: 열쇠 값·본문·주소. 액션은 정해진 이름만, id 는 오더 모양일 때만 적는다.
//  누구: 열쇠로 확인된 비서는 ok:true. 인증이 안 된 요청은 스스로 적은 이름(as·source)뿐이라 ok:false —
//        아무나 적을 수 있는 값이므로 표시에만 쓰고 배분·재배분 판정에는 쓰지 않는다. 자리도 절반까지만 준다.
// ═══════════════════════════════════════════════════════════════
const QQ_WBLOCK_KEY = 'write_block_v1';
const QQ_WBLOCK_KEEP = 20;
const QQ_WBLOCK_SEC = 21600;
const QQ_WBLOCK_CODES = { unauthorized: 1, scope: 1, read_only: 1 };
const QQ_WBLOCK_ACTIONS = ['queue_enqueue', 'queue_react', 'queue_done', 'queue_claim', 'queue_reassign', 'report_upload', 'usage_report', 'reward_add'];
function qqWriteBlockAll_() {
  try {
    const m = JSON.parse(CacheService.getScriptCache().get(QQ_WBLOCK_KEY) || '[]');
    const from = Date.now() - QQ_WBLOCK_SEC * 1000;        // 새 줄이 캐시 수명을 늘려도 6시간 지난 줄은 버린다
    return (Array.isArray(m) ? m : []).filter(function (x) { return isObj(x) && Date.parse(String(x.at || '')) >= from; });
  } catch (e) { return []; }
}
/** 거절 응답을 그대로 돌려주면서, 쓰기 거절이면 기록한다. 기록이 실패해도 응답은 같다. */
function qqWriteRefuse_(res, w) {
  try {
    if (!res || !QQ_WBLOCK_CODES[res.code] || QQ_WBLOCK_ACTIONS.indexOf(w.action) < 0) return res;
    const known = qqLow_(w.who), claim = qqLow_(w.claim), id = String(w.id == null ? '' : w.id);
    const row = { at: qqNow_(), as: known || (QQ_BRIEF_ORDER.indexOf(claim) >= 0 ? claim : ''), ok: !!known,
      action: w.action, id: /^Q-[\w-]{1,40}$/.test(id) ? id : '', code: res.code, via: w.via, key_in: w.key_in };
    let left = QQ_WBLOCK_KEEP / 2;                         // 확인 안 된 요청이 확인된 기록을 밀어내지 못하게
    const list = [row].concat(qqWriteBlockAll_()).filter(function (x) { return x.ok || left-- > 0; });
    CacheService.getScriptCache().put(QQ_WBLOCK_KEY, JSON.stringify(list.slice(0, QQ_WBLOCK_KEEP)), QQ_WBLOCK_SEC);
  } catch (e) { /* 기록은 덤 */ }
  return res;
}
/** queue_react 를 감싸 실패를 남기고 그대로 다시 던진다(응답 모양은 예전 그대로). */
function qqReactGuarded_(fn, as, id) {
  try { return fn(); }
  catch (err) {
    qqReactFailLog_({ as: as, id: id, code: (err && err.code) || 'error', error: (err && err.message) || err });
    throw err;
  }
}
/**
 * 접수된 오더를 기다리는 비서를 실시간으로 깨운다.
 *  조건: source !== agentId 이고 (target === agentId · target === 'all' · mentions 에 agentId).
 *  · 본인이 낸 글에는 본인을 깨우지 않는다(비서끼리 무한 루프 방지).
 *  · 호출은 통째로 격리한다 — 웹훅이 실패해도 queue_enqueue 는 그대로 성공이다.
 *  반환: 깨운 에이전트 id 배열(시험·보고용).
 */
function qqFireWebhooks_(row, p, skip) {
  try {
    const map = qqWebhookMap_();
    const ids = Object.keys(map);
    if (!ids.length) return [];
    const source = String((row && row.source) == null ? '' : row.source).trim().toLowerCase();
    const target = String((p && p.target) == null ? '' : p.target).trim().toLowerCase();
    const mentioned = qqCalledIds_(p, source);
    const fired = [];
    ids.forEach(function (agentId) {
      if (source === agentId) return;
      if (skip && skip.indexOf(agentId) >= 0) return;   // 협업 요청으로 따로 깨울 비서는 원 보고로 또 깨우지 않는다
      if (!(target === agentId || target === 'all' || mentioned.indexOf(agentId) >= 0)) return;
      try {
        if (typeof UrlFetchApp === 'undefined') throw new Error('no UrlFetchApp');
        const res = UrlFetchApp.fetch(map[agentId], {
          method: 'post', contentType: 'application/json',
          payload: JSON.stringify(qqWebhookBody_(row, p, agentId)),
          muteHttpExceptions: true
        });
        let code = 0;
        try { code = res && res.getResponseCode ? Number(res.getResponseCode()) : 0; } catch (e2) { code = 0; }
        qqWebhookLog_(agentId, code);
        fired.push(agentId);
      } catch (err) {
        qqWebhookLog_(agentId, null, (err && err.message) || '웹훅 호출 실패');
      }
    });
    return fired;
  } catch (err) { return []; }
}
/**
 * 웹훅 주소 등록·변경·삭제(비밀 키 인증 필요).
 *  본문: {"action":"webhook_set","key":"…","triggers":{"cue":"https://…","cue2":"https://…"}}
 *  · 준 키만 새로 넣고 나머지는 그대로 둔다(부분 갱신). 값을 빈 문자열로 주면 그 키를 지운다.
 *  · URL 은 응답에 돌려주지 않는다(id·개수만). 저장은 ScriptProperties 한 곳뿐.
 */
function queueWebhookSet(body) {
  const t = isObj(body && body.triggers) ? body.triggers : (isObj(body && body.webhooks) ? body.webhooks : null);
  if (!t) throw qqErr_('bad_request', 'triggers(에이전트 id → https 주소)가 필요해요.');
  const map = qqWebhookMap_();
  const ids = [];
  Object.keys(t).forEach(function (k) {
    const id = String(k == null ? '' : k).trim().toLowerCase();
    if (!QQ_AGENT_ID_RE.test(id)) throw qqErr_('bad_request', '에이전트 id 는 영소문자·숫자·_·- 12자 이내여야 해요.');
    const url = String(t[k] == null ? '' : t[k]).trim();
    if (!url) { delete map[id]; ids.push(id); return; }
    if (!/^https:\/\/[^\s]+$/.test(url)) throw qqErr_('bad_request', id + ' 웹훅은 https 주소여야 해요.');
    map[id] = url;
    ids.push(id);
  });
  PropertiesService.getScriptProperties().setProperty(QQ_WEBHOOK_PROP, JSON.stringify(map));
  return { ok: true, ids: ids, count: Object.keys(map).length,
    note: '웹훅 주소는 ScriptProperties 에만 저장했어요(응답에는 돌려주지 않아요).' };
}

/**
 * 오더 본문 → worker 가 읽는 payload 객체.
 *  2026-11-26 — 비서(pi1·큐투…)는 `{type, kind:'chat', target:'portal', payload:{prompt}}` 처럼
 *  **봉투 바깥**에 kind·target 을 적어 보낸다. 예전엔 payload 안만 읽어서 kind·target 이 조용히 사라졌고,
 *  그 결과 대화가 '오더 요약(클로드: …160자)'으로 저장되고 target 이 본문 @멘션으로 덮였다.
 *  이제 바깥 값을 payload 로 옮긴다(payload 안에 있으면 그게 우선).
 */
function qqEnvelopeOf_(body) {
  const b = isObj(body) ? body : {};
  let p = b.payload;
  //  · 예전 창구는 payload 를 JSON 문자열이나 **글 자체**로도 보냈다 — 둘 다 받아 준다.
  if (typeof p === 'string') {
    const raw = p.trim();
    if (!raw) p = {};
    else { try { p = JSON.parse(raw); } catch (err) { p = { prompt: raw }; } }
    if (!isObj(p)) p = { prompt: raw };
  }
  p = isObj(p) ? Object.assign({}, p) : {};
  // 2026-12-16 — notice·done·final·progress 도 본문 최상위 값이 있으면 봉토로 옮긴다(주소 파라미터만 보내는 플랫폼도 알림·결과 보고를 하게).
  ['prompt', 'mode', 'engine', 'kind', 'target', 'reply_to', 'replied_by', 'risk', 'notice', 'done', 'final', 'progress'].forEach(function (k) {
    const v = b[k];
    if (v === undefined || v === null || v === '') return;
    if (p[k] === undefined || p[k] === null || p[k] === '') p[k] = v;   // payload 안 값이 우선
  });
  // 본문 없이 summary 만 보낸 창구도 있다 — 오더 내용이 비어 거절되느니 그걸 쓴다.
  if (!p.prompt && b.summary) p.prompt = String(b.summary);
  return p;
}
/** 보고자료 작성자로 쓸 발신자 힌트 — 봉투의 source(비서 발신 키는 agentPin_ 이 서버에서 못박는다). */
function qqSourceHint_(env, body) {
  const b = isObj(body) ? body : {};
  const raw = String((isObj(env) && (env.source || env.replied_by)) || b.source || b.client_id || '').trim().toLowerCase();
  return /^[a-z0-9_-]{2,20}$/.test(raw) ? raw : 'portal';
}
/** AI 가 쓴 4항목 보고서 모양인가(`1. 프로젝트:` … ) — 답장 주인을 가릴 때 쓴다. */
const QQ_AI_REPORT_RE = /(?:^|\n)[ \t]*(?:1[.)][ \t]*)?프로젝트[ \t]*[:：]|(?:^|\n)[ \t]*(?:2[.)][ \t]*)?완료[ \t]*작업[ \t]*[:：]/;
/**
 * 누가 낸 오더인가(source) — 비서가 source 를 빼먹어 '내 말(portal)'이 되는 일을 막는다(2026-11-26).
 *  ① 답장에 replied_by(비서 id)가 있으면 **무조건** 그 비서 — source:'portal' 이 명시돼 있어도.
 *  ② source/client_id/payload.source 를 명시했으면 그대로(포털 UI 는 항상 source:'portal').
 *  ②' 본문 머리에 그 비서의 이름표(`[큐투]`·`@전체 [큐투]`·`[큐투 보고 / 오더 답장]`)가 있으면 그 비서 (2026-11-29).
 *     열쇠 없이 마스터 키로 쏘는 비서는 이 이름표만이 자기를 밝히는 표시다 — 예전에는 portal(레이 님)로 남았다.
 *  ③ source 가 없고 reply_to 가 있으면 원글의 target 이 비서일 때 그 비서의 답장으로 본다
 *     (AI 보고 모양의 글이거나, 원글이 비서 앞으로 온 것이면).
 *  ④ 그래도 모르면 portal(사용자).
 */
/** 본문 머리 이름표 — `[큐투]`·`【뷔투 …】`, 앞에 `@전체`·`@pi1` 같은 멘션이 붙어도 읽는다. */
const QQ_LEAD_LABEL_RE = /^\s*(?:@[A-Za-z0-9가-힣_\-]{1,12}\s*)*[【\[]\s*([^\]】\s·:：\/]{1,12})/;
/** 이름표 글자 — 없으면 ''. */
function qqLeadLabel_(text) {
  const m = QQ_LEAD_LABEL_RE.exec(String(text == null ? '' : text));
  return m ? String(m[1] || '').trim().toLowerCase() : '';
}
/** 그 비서를 가리키는 이름들 — 사용자 확정 별칭(큐투 …) · @이름 · id. */
function qqNamesOf_(id) {
  const t = String(id == null ? '' : id).trim().toLowerCase();
  if (!t) return [];
  const names = (QQ_SECONDARY[t] || []).map(function (n) { return String(n).toLowerCase(); });
  Object.keys(QQ_TARGET_NAMES).forEach(function (n) { if (QQ_TARGET_NAMES[n] === t) names.push(String(n).toLowerCase()); });
  names.push(t);
  return names;
}
/** 본문이 `[큐투 보고]`·`【뷔투 …】` 처럼 그 비서의 이름표로 시작하는가 (이름·별칭·id). */
function qqSelfLabeled_(text, id) {
  const label = qqLeadLabel_(text);
  if (!label) return false;
  return qqNamesOf_(id).indexOf(label) >= 0;
}
/** 머리 이름표가 가리키는 비서 id — 모르는 이름표(공지·확인 …)면 ''. */
function qqLeadLabelAi_(text) {
  const label = qqLeadLabel_(text);
  if (!label) return '';
  const ids = [];
  QQ_TARGETS.forEach(function (x) { if (x !== 'all' && x !== 'notebook') ids.push(x); });
  Object.keys(QQ_SECONDARY).forEach(function (x) { if (ids.indexOf(x) < 0) ids.push(x); });
  try { agentRoster_().forEach(function (a) { const x = String(a.id); if (ids.indexOf(x) < 0) ids.push(x); }); } catch (err) { /* 명부가 없어도 기본 이름으로 */ }
  for (let i = 0; i < ids.length; i++) {
    if (qqNamesOf_(ids[i]).indexOf(label) >= 0) return String(ids[i]).toLowerCase();
  }
  return '';
}
/** 마지막 qqSourceFor_ 판정이 본 원글 주인 — queueEnqueue 응답의 안내(source_check)에만 쓴다(2026-12-02). */
var QQ_SOURCE_TRACE = null;
function qqSourceFor_(body, ctx) {
  const b = isObj(body) ? body : {};
  const rb = String(b.replied_by || (isObj(b.payload) && b.payload.replied_by) || '').trim().toLowerCase();
  if (qqIsAiId_(rb)) return rb;
  const explicit = String(b.source || b.client_id || (isObj(b.payload) && b.payload.source) || '').trim();
  // 2026-11-27 — 큐투의 `[큐투 보고] …` 4건이 source:'portal' 로 들어와 레이 님 말(오른쪽 파란 말풍선)로 찍혔다.
  //  명시한 source 가 portal 이어도, 답장(reply_to)의 원글이 비서 앞이고 본문이 그 비서의 이름표로 시작하면 그 비서의 말로 본다.
  let viaPortal = false;
  if (explicit) {
    const s = qqSourceOf_(explicit);
    if (s !== 'portal') return s;
    viaPortal = true;
  }
  const replyTo = String(b.reply_to || (isObj(b.payload) && b.payload.reply_to) || '').trim();
  const rep = String(b.summary || (isObj(b.payload) && b.payload.prompt) || '');
  // 2026-11-29 — 본문 머리에 비서 이름표가 있으면 그 비서(답장 여부와 상관없이).
  //  열쇠 없이 마스터 키로 쏘는 비서는 source 를 비우는데, `@전체 [큐투] …`·`@pi1 [큐투 보고 / 오더 답장] …`
  //  같은 이름표만이 자기를 밝히는 표시다. 예전 규칙은 머리가 곧바로 `[` 일 때만 읽어 이 모양들을 다 놓쳤다.
  const lead = qqLeadLabelAi_(rep);
  if (lead) return lead;
  if (replyTo && ctx) {
    let row = null;
    try { row = qqFindRow_(ctx, replyTo); } catch (err) { row = null; }
    const t = row ? qqRowTarget_(row) : '';
    if (qqIsAiId_(t)) {
      // 2026-12-02 — 주인을 못 가렸을 때를 응답에 알릴 수 있게 '본 것'을 남긴다(추가 읽기 없음 — 이미 읽은 줄).
      QQ_SOURCE_TRACE = { reply_to: replyTo, owner: t, labeled: qqSelfLabeled_(rep, t) };
      if (viaPortal) { if (QQ_SOURCE_TRACE.labeled) return t; }
      else if (!rep.trim() || QQ_AI_REPORT_RE.test(rep)) return t;
    }
  }
  return 'portal';
}

// ═══════════════════════════════════════════════════════════════
// ↩ 답장하면 원글을 닫는다 (2026-11-26)
//
//  왜: 비서들은 일을 받으면 queue_claim/queue_done 대신 **reply_to 를 단 새 말**로 답한다.
//      원글은 PENDING 으로 남아 대기 건수·지연 배지를 부풀리고, 진짜 안 읽은 말과 구분이 안 됐다
//      (2026-11-26 실측: 큐 8건 중 4건, 큐투 4건 중 3건, 피투 8건 중 5건이 '답은 했는데 안 닫음').
//  규칙
//   · 답장을 단 비서(source)가 그 원글의 **주인**이어야 한다 — PENDING 이면 target, RUNNING 이면 claimed_by.
//   · target='all' 원글은 닫지 않는다(여러 비서가 각자 답할 수 있는 말이다).
//   · 노트북 앞 실행 오더·노트북이 집은 오더는 건드리지 않는다(워커가 결과를 쓰는 길이 따로 있다).
//   · 원글의 결과칸이 비어 있으면 `↩ 답장 <id>` 를 적는다. 그 비서가 나중에 queue_done 으로 결과를 주면 바꿔 준다.
//
//  2026-11-30 — 발신자가 원글 주인과 달라도 닫는다(사용자 승인 "응 그렇게하고").
//   왜: 한 사람이 두 계정(cue/cue2 · vooy/vooy2 · muse/muse2)을 쓰고, 총괄(pi1)이 대신 답하는 일이 잦다.
//       그때 원글이 PENDING 으로 남아 대기 건수·'가장 오래된 대기'를 계속 부풀렸다(11/26 뷔투 미답 건).
//       답장이 접수됐다는 것은 '누군가 그 말을 처리했다'는 뜻이므로, 주인이 아니어도 닫되 결과칸에 누가 닫았는지
//       남긴다(`↩ 답장 <id> · 대리 <by>`). 이미 다른 비서가 집은(claimed_by) 오더라면 그 점유 기록은 덮지 않는다.
//   그대로 두는 것: @전체 원글 · 노트북 앞/노트북이 집은 오더 · 사람(portal) 앞 대화 · 노트북의 답장.
// ═══════════════════════════════════════════════════════════════
const QQ_REPLY_CLOSE_MARK = '↩ 답장 ';
// ═══════════════════════════════════════════════════════════════
// 🔧 착수 보고는 원글을 닫지 않는다 (2026-12-03, 사용자 "일을 안 하거나 한 척하는 애들이 있더라")
//
//  왜: 위 규칙은 reply_to 답장이면 내용과 상관없이 원글을 DONE 으로 닫았다. 그래서 "착수했습니다 — PR 올리면 보고하겠습니다"
//      한 줄로 일이 '완료·보고됨'이 됐다(12/03 실측: 피투 1:1방 구현 · 피원 3건 배분 — 둘 다 결과 없이 완료로 표시).
//      일을 받은 비서가 "하겠다"고만 하면 아무도 다시 묻지 않는 구조였다.
//  규칙: 답장이 '착수·진행 보고'면 원글은 열어 두고 답한 비서의 🔧(진행 중) 반응만 남긴다.
//        브리핑에는 '답만 함(replied_open)'으로 보이고, 3일 지나도 결과가 없으면 자동 정리(seen_stale)가 EXPIRED 로 드러낸다.
//  판정(보수적 — 애매하면 예전처럼 닫는다):
//   · payload.done:true(또는 final:true) → 결과 보고(닫음). payload.progress:true → 착수 보고(안 닫음).
//   · 4항목 보고서(1) 프로젝트 · 2) 완료 작업/한 일/결론) → 결과 보고.
//   · 본문에 착수·예정 표현이 있고 결과 표현(완료했/작성 완료/링크/PR 번호 …)이 하나도 없으면 → 착수 보고.
// ═══════════════════════════════════════════════════════════════
const QQ_PROGRESS_RE = /착수|진행\s?하겠|진행\s?중|작업\s?중|검토\s?중|하겠습니다|드리겠습니다|예정입니다|시작했|시작합니다|올리면|되는\s?대로|곧\s?(?:보고|공유|올리)/;
const QQ_RESULT_RE = /완료했|완료입니다|완료됐|완료되었|(?:작성|정리|조사|구현|제작|검토|분석|업로드|수정|배포)\s?완료|끝냈|끝났|정리했|조사했|작성했|만들었|올렸습니다|고쳤|확인 결과|결론[ \t]*[:：]|PR\s?#?\d+|https?:\/\//;
const QQ_REPORT4_RE = /(?:^|\n)[ \t]*(?:1[.)])?[ \t]*프로젝트[ \t]*[:：][\s\S]*(?:^|\n)[ \t]*(?:2[.)])?[ \t]*(?:완료|한 일|결론|결과)/;
function qqReplyIsProgress_(p) {
  if (!p || typeof p !== 'object') return false;
  if (p.done === true || p.final === true) return false;
  if (p.progress === true) return true;
  const s = String(p.prompt == null ? '' : p.prompt);
  if (!s.trim() || QQ_REPORT4_RE.test(s)) return false;
  return QQ_PROGRESS_RE.test(s) && !QQ_RESULT_RE.test(s);
}
function qqCloseOnReply_(ctx, row, p, nowMs) {
  try {
    const rid = String((p && p.reply_to) == null ? '' : p.reply_to).trim();
    const by = String((row && row.source) == null ? '' : row.source).trim().toLowerCase();
    if (!rid || !qqIsAiId_(by) || by === 'notebook') return null;
    if (qqReplyIsProgress_(p)) return qqMarkProgress_(ctx, rid, by, nowMs);
    const r = qqFindRow_(ctx, rid);
    if (!r) return null;
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    // 2026-11-27 — TIMEOUT_REVIEW 도 닫는다: 집은 비서(claimed_by)가 결과를 냈다면 '응답 없음'이 아니다.
    //  (뷔투 2건: 노트북 워커가 20분 넘게 신호 없는 RUNNING 을 격리했는데 뷔투는 그 뒤에 산출물을 냈다 — 원 오더만 빨갛게 남았다)
    if (st !== 'PENDING' && st !== 'RUNNING' && st !== 'TIMEOUT_REVIEW') return null;
    const tgt = qqRowTarget_(r);
    const claimed = String(r.claimed_by == null ? '' : r.claimed_by).trim().toLowerCase();
    if (tgt === 'notebook' || claimed === 'notebook') return null;
    if (tgt === 'all') return null;                       // @전체 말은 한 명이 답해도 계속 열어 둔다
    const owner = (st === 'RUNNING' || st === 'TIMEOUT_REVIEW') && claimed ? claimed : tgt;
    const standIn = owner !== by;                         // 주인이 아닌 비서의 "대리" 종결
    const started = Date.parse(String(r.claimed_at || '')) || 0;
    const hasResult = !!String(r.result == null ? '' : r.result).trim();
    qqUpdateRow_(ctx, r.__row, {
      status: 'DONE',
      // 이미 집은 비서가 있으면 그 점유 기록은 지우지 않는다(누가 하던 일인지가 사라지지 않게).
      claimed_by: claimed || by,
      claimed_at: claimed ? r.claimed_at : qqIso_(nowMs), finished_at: qqIso_(nowMs),
      duration_ms: started ? Math.max(0, nowMs - started) : 0, exit_code: 0,
      result: hasResult ? r.result : QQ_REPLY_CLOSE_MARK + String(row.id) + (standIn ? ' · 대리 ' + by : ''),
      error: st === 'TIMEOUT_REVIEW' ? '' : r.error
    });
    return { id: rid, by: by, status: 'DONE', owner: owner, stand_in: standIn };
  } catch (err) { return null; }      // 닫기에 실패해도 답장 접수는 그대로 성공
}
/** 착수 보고 — 원글은 열어 두고 답한 비서의 🔧 반응만 남긴다(이미 있으면 그대로). 응답에 '아직 열려 있다'를 알린다. */
const QQ_PROGRESS_HINT = '착수·진행 보고로 받았어요 — 원글은 열어 두고 🔧(진행 중)로 표시했어요. ' +
  '일을 끝내면 결과(무엇을 했고 결과물이 어디 있는지)를 reply_to 로 한 번 더 남기세요(payload.done:true 를 실으면 확실히 닫혀요).';
function qqMarkProgress_(ctx, rid, by, nowMs) {
  try {
    const r = qqFindRow_(ctx, rid);
    if (!r) return null;
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    if (st !== 'PENDING' && st !== 'RUNNING' && st !== 'TIMEOUT_REVIEW') return null;
    const tgt = qqRowTarget_(r);
    if (tgt === 'notebook' || tgt === 'all') return null;
    const had = (qqReactRead_(ctx)[rid] || []).some(function (x) { return x.by === by && x.e === '🔧'; });
    if (!had) qqReactAppend_(ctx, [[qqIso_(nowMs), rid, by, '🔧']]);
    return { id: rid, by: by, status: st, owner: tgt, progress: true, hint: QQ_PROGRESS_HINT };
  } catch (err) { return null; }
}

// ═══════════════════════════════════════════════════════════════
// 👀 이모지 반응 — queue_react · 자동 「전달됨 ✓」 (2026-11-26, 사용자 "이모지로 확인했나만 표시하면 토큰 안 먹잖아")
//
//  왜: "확인했어요" 한 줄도 글을 쓰는 토큰 + 시트 한 줄 + 그걸 받은 다른 비서가 또 읽고 답하는 연쇄가 든다.
//      반응은 호출 한 번(수십 토큰)이고, 회의실 글로 쌓이지 않고, 웹훅으로 아무도 깨우지 않는다.
//  저장: 같은 스프레드시트의 `Reactions` 탭(at·order_id·agent·emoji)에 **덧붙이기만** 한다.
//        Command_Queue 의 22칸은 건드리지 않는다(노트북 CommandQueue.gs 와 100% 호환 유지).
//  종류
//   · ✓ 전달됨 — **서버가 자동**으로 남긴다: 비서가 queue_inbox 로 그 말을 가져간 순간. 토큰 0, 비서 수정 없음.
//                '읽음'이 아니다 — 가져간 것만 확실하고 이해했는지는 서버가 모른다.
//   · 👀 접수   — 비서가 직접. 내 일로 보고 있다(닫지 않음).
//   · 🔧 진행 중 — 비서가 직접. **반응만**(상태는 안 바뀐다) — RUNNING 으로 집으면 노트북 워커가 20분 넘게 신호 없는 RUNNING 을
//                '응답 없음(TIMEOUT_REVIEW)'으로 격리한다(2026-11-27 실측 — 뷔투 2건).
//   · ✅ 완료   — 비서가 직접. 내 앞 말이면 닫는다(DONE, 결과칸 `✅ 완료`). 확인 답장을 대신한다(TIMEOUT_REVIEW 도 닫는다).
//   · 🙅 내 일 아님 — 비서가 직접. 내 앞 말이면 닫는다(DONE, 결과칸 `🙅 내 일 아님`).
//  @전체·멘션으로만 부른 말·노트북 앞 오더는 반응만 남기고 상태는 바꾸지 않는다.
// ═══════════════════════════════════════════════════════════════
const QQ_REACT_TAB = 'Reactions';
const QQ_REACT_COLS = ['at', 'order_id', 'agent', 'emoji'];
const QQ_REACT_EMOJI = ['👀', '🔧', '✅', '🙅'];
const QQ_DELIVERED = '✓';
const QQ_REACT_ALIAS = { seen: '👀', ack: '👀', working: '🔧', doing: '🔧', done: '✅', ok: '✅', na: '🙅', skip: '🙅' };
const QQ_REACT_SCAN = 800;                           // 반응 탭에서 아래(최근)부터 읽는 줄 수
const QQ_REACT_PER_ITEM = 12;
function qqReactSheet_(ctx, create) {
  let sh = ctx.ss.getSheetByName(QQ_REACT_TAB);
  if (!sh && create) {
    sh = ctx.ss.insertSheet(QQ_REACT_TAB);
    sh.getRange(1, 1, 1, QQ_REACT_COLS.length).setValues([QQ_REACT_COLS.slice()]);
  }
  return sh || null;
}
/** 최근 반응을 {오더 id: [{by, e, at}]} 로. 탭이 없거나 읽기 실패면 빈 표(읽기에서는 탭을 만들지 않는다). */
function qqReactRead_(ctx) {
  const out = {};
  try {
    const sh = qqReactSheet_(ctx, false);
    if (!sh) return out;
    const last = Number(sh.getLastRow()) || 0;
    if (last < 2) return out;
    const from = Math.max(2, last - QQ_REACT_SCAN + 1);
    const vals = sh.getRange(from, 1, last - from + 1, QQ_REACT_COLS.length).getValues();
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i] || [];
      const id = String(v[1] == null ? '' : v[1]).trim();
      const by = qqLow_(v[2]);
      const e = String(v[3] == null ? '' : v[3]).trim();
      if (!id || !by || !e) continue;
      const list = out[id] || (out[id] = []);
      if (list.length < QQ_REACT_PER_ITEM) list.push({ by: by, e: e, at: clip(v[0], 40) });
    }
  } catch (err) { /* 반응은 보조 정보 — 못 읽어도 오더 흐름은 그대로 */ }
  return out;
}
function qqReactAppend_(ctx, rows) {
  const sh = qqReactSheet_(ctx, true);
  for (let i = 0; i < rows.length; i++) sh.appendRow(rows[i]);       // appendRow 는 원자적 — 동시에 불러도 줄이 겹치지 않는다
}
/** 비서가 가져간 말에 「전달됨 ✓」을 남긴다 — 이 비서가 그 말에 남긴 반응이 아직 없을 때만. 실패해도 조용히 넘어간다. */
function qqDeliverMark_(ctx, me, ids, rmap) {
  try {
    if (!ids.length) return;
    const map = rmap || qqReactRead_(ctx);
    const at = qqNow_();
    const rows = [];
    ids.forEach(function (id) {
      const has = (map[id] || []).some(function (x) { return x.by === me; });
      if (!has) { rows.push([at, id, me, QQ_DELIVERED]); (map[id] = map[id] || []).push({ by: me, e: QQ_DELIVERED, at: at }); }
    });
    if (rows.length) qqReactAppend_(ctx, rows);
  } catch (err) { /* 진단용 — 실패해도 받은편지함 응답에는 영향 없다 */ }
}
// ═══════════════════════════════════════════════════════════════
// 🔔 승인함 — approval_list · approval_decide (2026-11-27, 사용자 "승인 필요한 것만 딱딱 볼 수 있게")
//
//  왜: 비서들이 승인이 필요한 일을 가끔 자기 앱(텔레그램·슬랙 등)으로 보내 관리가 흩어졌다.
//      → 승인은 회의실의 `kind:'approval'` 하나로 받고, 레이 님이 결정할 것만 한곳에 모은다.
//  모으는 것(최근 400행)
//   ① request   — 비서가 kind:'approval' 로 낸 승인 요청 중 PENDING(아직 결정 안 함)
//   ② order     — 실행 승인 대기(WAITING_APPROVAL: 파일 수정·영상 렌더 등) — 결정은 기존 queue_decide 와 같은 길
//   ③ suggested — kind 는 대화인데 본문이 승인을 묻는 말(정규식) + 48시간 안 + 아직 결정·답장 안 함.
//                 비서가 형식을 몰라 대화로 물은 것을 놓치지 않으려는 '보조' 갈래다(확실하지 않다고 표시한다).
//  결정(approval_decide {id, decision:'approve'|'hold'|'reject', note?})
//   · request: 승인 → DONE · 거절 → REJECTED · 보류 → PENDING 유지(승인함에 '보류'로 남는다). approval_by/at/note 에 기록.
//   · order  : queue_decide 로 넘긴다(보류는 없음 — 15분 안에 승인하지 않으면 만료).
//   · suggested: 상태는 그대로, approval_by/at/note 만 기록(승인함에서 빠진다).
//   · 어느 경우든 요청한 비서에게 결과를 reply_to 답장으로 보낸다(웹훅 비서는 바로 깨어나고 폴링 비서는 받은편지함에서 본다).
// ═══════════════════════════════════════════════════════════════
const QQ_APPROVAL_TITLE_MAX = 80;
// 2026-11-27 실측 보정 — 처음 규칙은 6건 중 4건이 오탐이었다("승인이 필요한 사항은 확인하겠습니다"·"승인은 없습니다"·"승인된 요청이 오면").
//  문장 단위로 보고, '요청 형태'만 잡고, 부정·약속 문장은 뺀다(qqApprovalHint_).
const QQ_APPROVAL_HINT_RE = /(승인|허락|결재|컨펌)\s*(을|를)?\s*(부탁|요청)\s*(드립니다|드려요|드릴게요|합니다|해요)|(재?승인|허락|결재|컨펌)\s*(이|가)?\s*필요\s*(합니다|해요|함|$)|(승인|허락|컨펌)\s*해\s*주(세요|시겠|실\s*수)|(진행|발행|결제|구매|삭제|배포|등록|업로드|전송)\s*해도\s*(될까요|되나요|괜찮을까요|괜찮나요)|(결정|선택)\s*(해|을|를)?\s*주세요/;
const QQ_APPROVAL_NEG_RE = /(없습니다|없어요|없음|않겠|않습니다|하지 않|안 할|확인하겠습니다)/;
function qqApprovalHint_(text) {
  return String(text == null ? '' : text).split(/[.!?。\n]+/).some(function (sen) {
    return QQ_APPROVAL_HINT_RE.test(sen) && !QQ_APPROVAL_NEG_RE.test(sen);
  });
}
const QQ_DECISIONS = { approve: '✅ 승인', hold: '⏸ 보류', reject: '🚫 거절' };
/** 시트 줄의 결정 — approval_note 머리의 표시로 읽는다('approve'|'hold'|'reject'|'') */
function qqDecisionOf_(r) {
  const note = String((r && r.approval_note) == null ? '' : r.approval_note);
  const by = String((r && r.approval_by) == null ? '' : r.approval_by).trim().toLowerCase();
  if (by !== 'portal') return '';
  if (note.indexOf(QQ_DECISIONS.approve) === 0) return 'approve';
  if (note.indexOf(QQ_DECISIONS.hold) === 0) return 'hold';
  if (note.indexOf(QQ_DECISIONS.reject) === 0) return 'reject';
  return '';
}
function approvalList(body) {
  const ctx = qqOpen_();
  const rows = qqRows_(ctx, QQ_SCAN_ROWS);
  const nowMs = Date.now();
  const portalReplied = {};                              // 레이 님이 이미 답장한 원글
  rows.forEach(function (r) {
    if (qqLow_(r.source) !== 'portal') return;
    const m = QQ_REPLY_JSON_RE.exec(String(r.payload == null ? '' : r.payload));
    if (m) portalReplied[m[1]] = true;
  });
  const items = [];
  const count = { request: 0, order: 0, suggested: 0, held: 0 };
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    const raw = String(r.payload == null ? '' : r.payload);
    let kind = '';
    if (st === 'WAITING_APPROVAL') kind = 'order';
    else if (st === 'PENDING' && /"kind"\s*:\s*"approval"/.test(raw)) kind = 'request';
    else if (/"kind"\s*:\s*"chat"/.test(raw) && /"target"\s*:\s*"portal"/.test(raw)) {
      const src = qqLow_(r.source);
      if (!qqIsAiId_(src) || qqDecisionOf_(r) || portalReplied[String(r.id)]) continue;
      if (nowMs - (Date.parse(String(r.created_at || '')) || 0) > 48 * 3600000) continue;
      const p0 = qqParse_(r.payload);
      if (!qqApprovalHint_(p0.prompt)) continue;
      kind = 'suggested';
    }
    if (!kind) continue;
    const it = qqItem_(r);
    it.approval_kind = kind;
    if (kind === 'request' && qqDecisionOf_(r) === 'hold') { it.held = true; count.held++; }
    count[kind]++;
    items.push(it);
  }
  // 보류는 맨 뒤로(아직 볼 것 먼저) — 안에서는 최신순
  items.sort(function (a, b) { return (a.held ? 1 : 0) - (b.held ? 1 : 0); });
  return { ok: true, at: qqNow_(), count: count.request + count.order + count.suggested, counts: count, items: items.slice(0, 40),
    version: SERVER_VERSION };
}
function approvalDecide(body) {
  const id = clip((body && body.id) || '', 60).trim();
  if (!id) throw qqErr_('bad_request', '오더 id 가 없어요.');
  const decision = String((body && body.decision) || '').trim().toLowerCase();
  if (!QQ_DECISIONS[decision]) throw qqErr_('bad_request', '결정은 approve · hold · reject 중 하나예요.');
  const note = clip(String((body && body.note) || '').replace(/\s+/g, ' ').trim(), 300);
  // 실행 승인 대기는 기존 길(해시·만료·감사 로그)을 그대로 쓴다
  let first = null;
  try { first = qqFindRow_(qqOpen_(), id); } catch (err) { first = null; }
  if (!first) throw qqErr_('not_found', '그 항목을 찾지 못했어요.');
  if (String(first.status || '').trim().toUpperCase() === 'WAITING_APPROVAL') {
    if (decision === 'hold') throw qqErr_('bad_request', '실행 승인은 보류할 수 없어요 — 15분 안에 승인하지 않으면 만료돼요.');
    const d = queueDecide({ id: id, decision: decision, note: note });
    return { ok: true, id: id, decision: decision, kind: 'order', changed: !!(d && d.changed), status: d && d.status };
  }
  let requester = '', title = '', kind = '', changed = false, status = '';
  const nowIso = qqNow_();
  const res = qqLock_(function () {
    const ctx = qqOpen_();
    const r = qqFindRow_(ctx, id);
    if (!r) throw qqErr_('not_found', '그 항목을 찾지 못했어요.');
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    const p = qqParse_(r.payload);
    const isReq = qqLow_(p.kind) === 'approval';
    const isChatToMe = qqLow_(p.kind) === 'chat' && qqLow_(p.target) === 'portal';
    if (!isReq && !isChatToMe) throw qqErr_('bad_request', '승인 요청이 아니에요.');
    requester = qqIsAiId_(qqLow_(r.source)) ? qqLow_(r.source) : '';
    title = clip(String(String(p.title || '').trim() || String(p.prompt || '').split(/\r?\n/)[0])
      .replace(/^(\s*@\S+)+\s*/, '').trim(), 60);
    kind = isReq ? 'request' : 'suggested';
    const prev = qqDecisionOf_(r);
    if (prev && prev !== 'hold') return { ok: true, id: id, changed: false, status: st, decision: prev, reason: '이미 결정한 항목이에요.' };
    if (isReq && st !== 'PENDING') return { ok: true, id: id, changed: false, status: st, reason: '이미 끝난 요청이에요.' };
    const mark = QQ_DECISIONS[decision] + (note ? ' — ' + note : '');
    const patch = { approval_by: 'portal', approval_at: nowIso, approval_note: mark };
    if (isReq && decision === 'approve') { patch.status = 'DONE'; patch.finished_at = nowIso; patch.result = mark; patch.exit_code = 0; }
    if (isReq && decision === 'reject') { patch.status = 'REJECTED'; patch.finished_at = nowIso; patch.error = mark; }
    qqUpdateRow_(ctx, r.__row, patch);
    qqAudit_(ctx, { id: id, type: String(r.type || ''), workspace: String(r.workspace || ''), risk: String(r.risk_level || ''),
      decision: decision, by: 'portal', channel: 'approval', note: note, payloadHash: '', source: String(r.source || '') });
    changed = true;
    status = patch.status || st;
    return null;
  });
  if (res) return res;
  // 요청한 비서에게 결과를 답장으로 — 실패해도 결정은 이미 기록됐다
  let replyId = '';
  if (requester) {
    const ws = String(first.workspace || '').trim() || (qqWorkspaces_()[0] || '');
    const text = '@' + qqAgentName_(requester) + ' [레이 님 결정] ' + QQ_DECISIONS[decision] + ' — ' + title + (note ? '\n메모: ' + note : '') +
      (decision === 'approve' ? '\n진행하고, 끝나면 reply_to 로 결과를 한 번 남겨 주세요.'
        : decision === 'hold' ? '\n아직 진행하지 마세요. 필요한 정보가 있으면 이 말에 reply_to 로 답해 주세요.'
        : '\n진행하지 마세요.');
    try {
      const e = queueEnqueue({ type: 'claude_prompt', workspace: ws, source: 'portal', client_id: 'portal',
        payload: { kind: 'chat', target: requester, reply_to: id, prompt: text, notice: true } });
      replyId = e && e.item ? e.item.id : '';
    } catch (err) { replyId = ''; }
  }
  return { ok: true, id: id, decision: decision, kind: kind, changed: changed, status: status, reply_id: replyId, requester: requester };
}

// ── 🤝 협업 요청 자동 할 일 · 이름 · 어사이드 판정 (2026-11-27) ─────────────
const QQ_COLLAB_MAX = 3;
/** id → 부르는 이름(큐투·뷔투·뮤투 확정 호칭 먼저, 다음 명부) */
function qqAgentName_(id) {
  const k = qqLow_(id);
  if (QQ_SECONDARY[k]) return QQ_SECONDARY[k][0];
  for (const n in QQ_TARGET_NAMES) { if (QQ_TARGET_NAMES[n] === k && n !== '전체') return n; }
  try { const a = agentRoster_().filter(function (x) { return x.id === k; })[0]; if (a && a.name) return a.name; } catch (e) { /* 명부 없음 */ }
  return k;
}
/**
 * 보고서의 '협업 필요: ○○' → ○○ 앞으로 할 일 한 줄씩(최대 3명). 원 보고를 reply_to 로 묶어 스레드로 보인다.
 *  노트북은 빼고(실행은 오더로 따로), 이미 대상인 비서·자기 자신·사람·@전체도 뺀다. 실패해도 원 보고 접수는 그대로.
 */
function qqCollabTasks_(ctx, row, p, nowMs) {
  try {
    const src = qqLow_(row.source);
    if (!qqIsAiId_(src) || src === 'notebook') return [];
    const text = String(p.prompt == null ? '' : p.prompt);
    if (text.indexOf('[협업 요청 · 자동]') >= 0) return [];   // 자동 협업 요청을 옮겨 적은 말은 다시 퍼뜨리지 않는다
    const tgt = qqLow_(p.target);
    const ids = qqCollabMentions_(text, false).filter(function (id) {
      return id !== src && id !== tgt && id !== 'portal' && id !== 'all' && id !== 'notebook' && qqIsAiId_(id);
    }).slice(0, QQ_COLLAB_MAX);
    if (!ids.length) return [];
    const line = clip(qqCollabSegments_(text).join(' / ').replace(/\s+/g, ' ').trim(), 160);
    const out = [];
    ids.forEach(function (id, i) {
      const ms = nowMs + i + 1;
      const pl = { prompt: '[협업 요청 · 자동] ' + qqAgentName_(src) + '의 보고에서 협업이 필요하다고 했어요 — 「' + line + '」' +
          '\n원문: ' + row.id + '\n할 수 있으면 👀 반응 뒤 진행하고 이 말에 reply_to 로 결과를 남겨 주세요. 내 일이 아니면 🙅.',
        mode: 'ask', kind: 'chat', target: id, reply_to: String(row.id), collab: true };
      const pj = JSON.stringify(pl);
      const child = { id: qqMakeId_(ms), created_at: qqIso_(ms), source: src, type: 'claude_prompt', workspace: row.workspace,
        payload: pj, status: 'PENDING', attempts: 0, claimed_at: '', claimed_by: '', finished_at: '', duration_ms: '', exit_code: '',
        result: '', error: '', detail: '', risk_level: 'LOW', approval_expires_at: '', approval_by: '', approval_at: '',
        approval_note: '', approval_hash: qqHashPayload_(pj) };
      qqAppend_(ctx, child);
      out.push(child);
    });
    return out;
  } catch (err) { return []; }
}
/** 🌿 어사이드 한 줄 명령 중 외부에 흔적이 남는 작업을 비서가 시켰는가(상태 확인은 아니다) */
const QQ_ASIDE_CMD_RE = /^\s*🌿\s*어사이드\s+(\S+)\s*$/;
const QQ_ASIDE_SAFE = ['상태', '확인', '점검', 'status', 'health', '헬스'];
function qqAsideExternal_(type, payload, source) {
  if (type !== 'claude_prompt') return false;
  const p = qqParse_(payload);
  if (qqLow_(p.kind) !== 'chat' || qqLow_(p.target) !== 'notebook') return false;
  const m = QQ_ASIDE_CMD_RE.exec(String(p.prompt == null ? '' : p.prompt));
  if (!m) return false;
  if (QQ_ASIDE_SAFE.indexOf(String(m[1]).toLowerCase()) >= 0) return false;
  return qqLow_(source) !== 'portal';
}

// ═══════════════════════════════════════════════════════════════
// 🧹 묵은 대화 정리 — queue_sweep (2026-11-26, 사용자 "정리해줘")
//
//  쌓인 PENDING 대화를 안전한 두 갈래로만 닫는다. **기본은 미리보기**(apply:true 일 때만 쓴다).
//   ① answered — 받는 비서(target)가 이미 reply_to 로 답한 말 → DONE(결과칸 `↩ 답장 <id>`). 새 규칙(답장하면 원글 닫기)이 하던 일을 묵은 말에 한 번.
//   ② stale    — 대화인데 min_age_hours(기본 12, 6~168)가 넘도록 받는 비서가 **가져가서 접수(👀·🔧)한 적도 없는** 말 → EXPIRED(사유를 error 에).
//                실행 안 한 채 닫는 거라 DONE 이 아니라 EXPIRED 로 정직하게 남긴다. 필요하면 다시 보내면 된다.
//  건드리지 않는 것: 실행 오더(git_pull·렌더 등 비-chat) · @전체 · 노트북 앞 · 사람(포털) 앞 · 승인 대기 · 접수(👀·🔧)한 말.
//  apply 는 한 번에 최대 limit(기본 30)건 — 남으면 remaining 으로 알리니 한 번 더 부른다(30초 제한 방어). Audit_Log 에 한 줄.
// ═══════════════════════════════════════════════════════════════
const QQ_SWEEP_LIMIT = 30;
const QQ_SWEEP_SEEN_H = 72;                          // 접수(👀·🔧) 뒤 진행·답장 없음
const QQ_SWEEP_REVIEW_H = 72;                        // 보류 브랜치·결과 미확인 방치
const QQ_SWEEP_ARCHIVE_H = 72;                       // 2026-12-13 A-4 — 미접수 72시간 넘으면 '보관'(자동)
const QQ_SWEEP_ASK_H = 48;                           // 2026-12-13 A-4 — 48시간 넘으면 '닫을까요?' 목록(하루 보고 재료)
const QQ_AUTOSWEEP_KEY = 'qq_autosweep_at';
const QQ_AUTOSWEEP_EVERY_MS = 6 * 3600000;           // 자동 정리는 6시간에 한 번
function queueSweep(body) {
  // 2026-11-27 — auto:true(포털이 6시간에 한 번) = 안전한 갈래만 바로 닫는다. 사람이 고르는 stale(미접수) 은 빼고.
  const auto = !!(body && (body.auto === true || String(body.auto) === 'true'));
  const apply = auto || !!(body && (body.apply === true || String(body.apply) === 'true'));
  const hours = Math.min(168, Math.max(6, Number(body && body.min_age_hours) || 12));
  const limit = Math.min(60, Math.max(1, Math.round(Number(body && body.limit) || QQ_SWEEP_LIMIT)));
  if (auto && !(body && body.force === true)) {
    try {
      const c = CacheService.getScriptCache();
      const last = Number(c.get(QQ_AUTOSWEEP_KEY) || 0);
      if (last && Date.now() - last < QQ_AUTOSWEEP_EVERY_MS) return { ok: true, auto: true, skipped: true, last_at: qqIso_(last) };
      c.put(QQ_AUTOSWEEP_KEY, String(Date.now()), 21600);
    } catch (e) { /* 캐시가 없으면 그냥 돈다 */ }
  }
  const run = function () {
    const ctx = qqOpen_();
    const rows = qqRows_(ctx, QQ_SCAN_ROWS);
    const rmap = qqReactRead_(ctx);
    const nowMs = Date.now();
    const firstReply = {};                              // 원글 id → {답한 비서: 그 답장의 id}
    rows.forEach(function (r) {
      const m = QQ_REPLY_JSON_RE.exec(String(r.payload == null ? '' : r.payload));
      if (!m) return;
      if (qqReplyIsProgress_(qqParse_(r.payload))) return;   // 🔧 착수 보고는 '답장됨'의 근거가 아니다(2026-12-03)
      const by = qqLow_(r.source);
      const slot = firstReply[m[1]] || (firstReply[m[1]] = {});
      if (by && !slot[by]) slot[by] = String(r.id);
    });
    const plan = [];
    // 2026-11-30 — 답장은 주인 것만 보지 않는다: 주인 답장이 없으면 다른 비서의 답장(대리 종결)도 인정한다.
    //  (cue/cue2 처럼 한 사람의 두 계정, 총괄(pi1) 대행으로 원글이 안 닫히던 것을 묵은 말에도 적용)
    //  노트북·사람(portal) 답장은 여전히 근거로 쓰지 않는다 — 실행 결과·대화 답장은 다른 길로 남는다.
    const replyOf = function (id, owner) {
      const slot = firstReply[id];
      if (!slot) return null;
      if (owner && slot[owner]) return { by: owner, id: String(slot[owner]) };
      const keys = Object.keys(slot);
      for (let i = 0; i < keys.length; i++) {
        const who = keys[i];
        if (who && who !== 'notebook' && who !== 'portal') return { by: who, id: String(slot[who]) };
      }
      return null;
    };
    rows.forEach(function (r) {
      const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
      const p = qqParse_(r.payload);
      const kind = qqLow_(p.kind);
      const t0 = qqRowTarget_(r);
      const claimedBy = qqLow_(r.claimed_by);
      const id = String(r.id);
      const ageH = (nowMs - (Date.parse(String(r.created_at || '')) || nowMs)) / 3600000;
      // ⓐ 보류 브랜치(REVIEW_NEEDED)·결과 미확인(TIMEOUT_REVIEW)이 3일 넘게 방치 — 기록만 닫는다(브랜치는 GitHub 에 남는다)
      if ((st === 'REVIEW_NEEDED' || st === 'TIMEOUT_REVIEW') && ageH >= QQ_SWEEP_REVIEW_H) {
        const answeredByClaimer = st === 'TIMEOUT_REVIEW' && kind === 'chat' && !!replyOf(id, claimedBy || t0);
        if (!answeredByClaimer) { plan.push({ row: r, kind: 'review', to: claimedBy || t0, branch: String(r.branch || '') }); return; }
      }
      if (st !== 'PENDING' && st !== 'TIMEOUT_REVIEW') return;
      if (kind !== 'chat') return;                       // 실행 오더는 안 건드린다
      // ⓑ @전체 공지(예전 줄) — 이제는 접수 순간 닫히지만, 그 전 것은 '전달됨'으로 닫는다
      if (t0 === 'all') { if (st === 'PENDING' && ageH >= 1) plan.push({ row: r, kind: 'broadcast', to: 'all' }); return; }
      if (!qqIsAiId_(t0) || t0 === 'notebook') return;  // 노트북·사람(포털) 앞은 안 건드린다
      if (claimedBy === 'notebook') return;
      const t = st === 'TIMEOUT_REVIEW' ? (claimedBy || t0) : t0;
      const rep = replyOf(id, t);
      if (rep) { plan.push({ row: r, kind: 'answered', to: rep.by, owner: t, reply: rep.id, was: st }); return; }
      if (st === 'TIMEOUT_REVIEW') return;
      // ⓒ 알림(notice)이 예전 배포에서 대기로 남은 것 — 전달됨으로
      if (p.notice === true) { plan.push({ row: r, kind: 'broadcast', to: t }); return; }
      const seen = (rmap[id] || []).some(function (x) { return qqActsFor_(x.by, t) && (x.e === '👀' || x.e === '🔧'); });
      // ⓓ 접수(👀·🔧)하고 3일 넘게 진행·답장 없음
      if (seen) { if (ageH >= QQ_SWEEP_SEEN_H) plan.push({ row: r, kind: 'seen_stale', to: t }); return; }
      // ⓔ 미접수 72시간 넘은 말 — **보관**(2026-12-13 A-4, 레이 님 지시: 72시간 넘으면 상태를 '보관'으로 바꾸고
      //    안 읽음 숫자에서 뺀다). 자동 모드에서도 닫는다 — 사람이 볼 필요가 없어진 말이 대기를 계속 부풀렸다.
      //    실행 안 한 채 닫으므로 DONE 이 아니라 EXPIRED 로 정직하게 남긴다(사유에 '보관').
      if (ageH >= QQ_SWEEP_ARCHIVE_H) { plan.push({ row: r, kind: 'archive', to: t }); return; }
      // ⓕ 미접수 묵은 말 — 사람이 직접 고를 때만(자동 모드에선 '안 읽는 비서'를 숨기지 않는다)
      if (!auto && ageH >= hours) plan.push({ row: r, kind: 'stale', to: t });
    });
    const count = { answered: 0, stale: 0, broadcast: 0, seen_stale: 0, review: 0, archive: 0 };
    const byAgent = {};
    plan.forEach(function (x) {
      count[x.kind]++;
      const a = byAgent[x.to] || (byAgent[x.to] = { answered: 0, stale: 0, broadcast: 0, seen_stale: 0, review: 0, archive: 0 });
      a[x.kind]++;
    });
    const batch = plan.slice(0, limit);
    const show = function (x) {
      return { id: String(x.row.id), kind: x.kind, to: x.to, from: qqLow_(x.row.source),
        age_h: Math.round(((nowMs - (Date.parse(String(x.row.created_at || '')) || nowMs)) / 3600000) * 10) / 10,
        text: clip(qqBriefText_(x.row), 70) };
    };
    // 2026-12-13 A-4 — 48시간 넘게 접수 없는 말 = '닫을까요?' 목록(하루 보고 재료). 아직 안 닫는다.

    const res = { ok: true, apply: apply, auto: auto, min_age_hours: hours, scanned: rows.length, plan: plan.length,
      answered: count.answered, stale: count.stale, broadcast: count.broadcast, seen_stale: count.seen_stale, review: count.review,
      archive: count.archive,
      closing: plan.filter(function (x) { return x.row && (nowMs - (Date.parse(String(x.row.created_at || '')) || nowMs)) / 3600000 >= QQ_SWEEP_ASK_H &&
          (nowMs - (Date.parse(String(x.row.created_at || '')) || nowMs)) / 3600000 < QQ_SWEEP_ARCHIVE_H; })
        .slice(0, 10).map(show),
      by_agent: byAgent, version: SERVER_VERSION };
    if (!apply) {
      res.items = batch.map(show);
      res.note = '미리보기예요 — 아무것도 바꾸지 않았어요. 닫으려면 apply:true 로 다시 부르세요.';
      return res;
    }
    const nowIso = qqIso_(nowMs);
    const done = [];
    batch.forEach(function (x) {
      const r = x.row;
      if (x.kind === 'answered') {
        qqUpdateRow_(ctx, r.__row, { status: 'DONE', claimed_by: x.to, claimed_at: nowIso, finished_at: nowIso,
          duration_ms: 0, exit_code: 0, result: QQ_REPLY_CLOSE_MARK + x.reply,
          error: x.was === 'TIMEOUT_REVIEW' ? '' : r.error });
      } else if (x.kind === 'broadcast') {
        qqUpdateRow_(ctx, r.__row, { status: 'DONE', finished_at: nowIso, duration_ms: 0, exit_code: 0,
          result: String(r.result || '').trim() ? r.result : '📣 전달됨(공지·알림 — 답장 필요 없음)' });
      } else if (x.kind === 'seen_stale') {
        qqUpdateRow_(ctx, r.__row, { status: 'EXPIRED', finished_at: nowIso,
          error: '🧹 정리: 접수(👀) 뒤 ' + Math.round(QQ_SWEEP_SEEN_H / 24) + '일 넘게 진행·답장이 없어 닫았어요(필요하면 다시 보내 주세요).' });
      } else if (x.kind === 'review') {
        qqUpdateRow_(ctx, r.__row, { status: 'EXPIRED', finished_at: nowIso,
          error: '🧹 정리: ' + Math.round(QQ_SWEEP_REVIEW_H / 24) + '일 넘게 병합·확인되지 않아 기록을 닫았어요' +
            (x.branch ? ' — 브랜치 ' + x.branch + ' 는 GitHub 에 그대로 있어요(필요하면 병합).' : '.') });
      } else if (x.kind === 'archive') {
        // 2026-12-13 A-4 — 보관: 72시간 넘게 접수 없는 말. 실행 안 했으니 EXPIRED 로 정직하게.
        qqUpdateRow_(ctx, r.__row, { status: 'EXPIRED', finished_at: nowIso,
          error: '🧹 보관: ' + Math.round(QQ_SWEEP_ARCHIVE_H / 24) + '일 넘게 받는 비서가 접수하지 않아 보관했어요(다시 시키려면 같은 말을 새로 보내 주세요).' });
      } else {
        qqUpdateRow_(ctx, r.__row, { status: 'EXPIRED', finished_at: nowIso,
          error: '🧹 정리: ' + hours + '시간 넘게 받는 비서가 접수하지 않아 닫았어요(필요하면 다시 보내 주세요).' });
      }
      done.push(show(x));
    });
    if (done.length) {
      const n = function (k) { return done.filter(function (d) { return d.kind === k; }).length; };
      qqAudit_(ctx, { id: 'sweep', type: 'sweep', workspace: '', risk: 'LOW', decision: auto ? 'autosweep' : 'sweep', by: 'api', channel: 'api',
        note: '정리 ' + done.length + '건 — 답장됨 ' + n('answered') + ' · 공지·알림 ' + n('broadcast') + ' · 접수 후 방치 ' + n('seen_stale') +
          ' · 보류 브랜치 ' + n('review') + ' · 미접수 ' + n('stale') + ' · 보관 ' + n('archive'), payloadHash: '', source: 'api' });
    }
    res.applied = done.length;
    res.remaining = plan.length - done.length;
    res.items = done;
    return res;
  };
  return apply ? qqLock_(run) : run();
}

/** 비서가 오더에 이모지로 반응한다. {action:'queue_react', key, as, id, emoji:'👀'|'🔧'|'✅'|'🙅'} */
function queueReact(body) {
  const as = qqActorOf_(body);
  const id = clip((body && body.id) || '', 60).trim();
  if (!id) throw qqErr_('bad_request', '오더 id 가 없어요.');
  let emoji = String((body && body.emoji) || '').replace(/️/g, '').trim();
  if (QQ_REACT_ALIAS[emoji.toLowerCase()]) emoji = QQ_REACT_ALIAS[emoji.toLowerCase()];
  if (QQ_REACT_EMOJI.indexOf(emoji) < 0) {
    throw qqErr_('bad_request', 'emoji 는 ' + QQ_REACT_EMOJI.join(' ') + ' 중 하나(또는 seen·working·done·na)여야 해요.');
  }
  qqCheckMark_(as);
  return qqLock_(function () {
    const ctx = qqOpen_();
    const r = qqFindRow_(ctx, id);
    if (!r) throw qqErr_('not_found', '그 오더를 찾지 못했어요(오래된 기록은 정리될 수 있어요).');
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    const tgt = qqRowTarget_(r);
    const claimed = qqLow_(r.claimed_by);
    const nowMs = Date.now();
    const map = qqReactRead_(ctx);
    const had = (map[id] || []).some(function (x) { return x.by === as && x.e === emoji; });
    const add = [];
    if (!had) add.push([qqIso_(nowMs), id, as, emoji]);
    let effect = '', status = st;
    const owner = st === 'RUNNING' && claimed ? claimed : tgt;
    const mine = owner === as && tgt !== 'notebook' && claimed !== 'notebook' && as !== 'notebook';
    // 🔧 은 **반응만** 남긴다(2026-11-27). 예전엔 RUNNING 으로 집었는데, 노트북 워커(CommandQueue.gs)가
    //  20분 넘게 신호(beat)가 없는 RUNNING 을 '응답 없음 → TIMEOUT_REVIEW' 로 격리해 버렸다(뷔투 2건 실측).
    //  집어서 표시하고 싶으면 queue_claim 을 쓰되 오래 걸리면 쓰지 않는다.
    if ((emoji === '✅' || emoji === '🙅') && (st === 'PENDING' || st === 'RUNNING' || st === 'TIMEOUT_REVIEW') && mine) {
      const started = Date.parse(String(r.claimed_at || '')) || 0;
      const hasResult = !!String(r.result == null ? '' : r.result).trim();
      qqUpdateRow_(ctx, r.__row, {
        status: 'DONE', claimed_by: as, claimed_at: claimed ? r.claimed_at : qqIso_(nowMs), finished_at: qqIso_(nowMs),
        duration_ms: started ? Math.max(0, nowMs - started) : 0, exit_code: 0,
        result: hasResult ? r.result : emoji + (emoji === '✅' ? ' 완료' : ' 내 일 아님')
      });
      effect = 'closed'; status = 'DONE';
    }
    if (add.length) qqReactAppend_(ctx, add);
    return { ok: true, id: id, emoji: emoji, as: as, added: !had, effect: effect, status: status, at: qqIso_(nowMs),
      hint: '내용 없는 확인 답장 대신 이 반응을 쓰세요 — 👀 접수 · 🔧 진행 중 · ✅ 완료 · 🙅 내 일 아님.' };
  });
}

// ═══════════════════════════════════════════════════════════════
// 🔀 재배분 — queue_reassign (2026-12-03)
//
//  멈춘 비서 앞에 묶인 말을 다른 비서에게 넘긴다. 예전엔 넘길 방법이 없어서 같은 내용을 새로 써서 보내고
//  원글은 대기로 남았다(두 줄이 같은 일 · 원래 비서가 나중에 깨어나 중복 착수).
//  {action:'queue_reassign', key, id, to, as?, note?}
//   · 누가: 레이 님(포털·as 없음) 또는 총괄(as:'pi1'). 다른 비서는 안 된다(서로 일을 떠넘기지 않게).
//   · 무엇을: 받는 비서가 정해진 PENDING 대화(kind:'chat')만. @전체·사람(portal) 앞·승인 요청·실행 오더·집힌 일은 안 된다.
//   · 효과: payload.target 을 바꾸고 payload.reassigned 에 {from,to,by,at,note} 를 남긴다(최근 5건). 줄 id·본문·시각은 그대로 —
//           스레드(reply_to)가 끊기지 않는다. 새 비서를 웹훅으로 깨우고(원래 비서는 안 깨운다), Audit_Log 에 한 줄.
// ═══════════════════════════════════════════════════════════════
function queueReassign(body, trusted) {
  const id = clip((body && body.id) || '', 60).trim();
  const to = qqLow_(body && body.to);
  const by = trusted === true ? 'auto' : (qqLow_(body && body.as) || 'portal');   // 'auto' 는 서버 안(한도 인계)에서만 — 바깥 as 로는 못 쓴다
  const note = clip(String((body && body.note) || '').replace(/\s+/g, ' ').trim(), 120);
  if (!id) throw qqErr_('bad_request', '넘길 말의 id 가 없어요.');
  if (!qqIsAiId_(to)) throw qqErr_('bad_request', 'to 에 받을 비서 id 를 넣어주세요(예: vooy2).');
  if (trusted !== true && by === 'auto') throw qqErr_('forbidden', '재배분은 레이 님과 총괄만 할 수 있어요.');
  if (trusted !== true && by !== 'portal' && by !== QQ_LEAD) {
    //  2026-12-03 — 피원 한도가 끝나면 릴레이 순서의 '지금 총괄'(피투→큐→…)이 이어받는다.
    let lead = '';
    try { lead = qqRelayLead_(qqTeamSnapshot_().team); } catch (e) { lead = ''; }
    if (by !== lead) throw qqErr_('forbidden', '재배분은 레이 님과 지금 총괄(' + (lead || QQ_LEAD) + ')만 할 수 있어요 — 내 일이 아니면 🙅 반응을 남기세요.');
  }
  let posted = null, from = '', pNew = null;
  const res = qqLock_(function () {
    const ctx = qqOpen_();
    const r = qqFindRow_(ctx, id);
    if (!r) throw qqErr_('not_found', '그 말을 찾지 못했어요(오래된 기록은 정리될 수 있어요).');
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    const p = qqParse_(r.payload);
    from = qqRowTarget_(r);
    if (st !== 'PENDING') throw qqErr_('state', '대기 중인 말만 넘길 수 있어요(지금 ' + st + ').');
    if (qqLow_(p.kind) !== 'chat') throw qqErr_('kind', '대화만 넘길 수 있어요 — 실행 오더·승인 요청은 안 돼요.');
    if (!qqIsAiId_(from)) throw qqErr_('target', '@전체·레이 님 앞 말은 넘기지 않아요.');
    if (from === to) throw qqErr_('same', '이미 ' + to + ' 앞 말이에요.');
    //  ↩ 2026-12-29 — 보낸 비서에게는 못 넘긴다. 받은편지함(queueInbox)이 내가 보낸 말을 빼므로 넘기는 순간 아무에게도 안 보인다.
    if (qqLow_(r.source) === to) throw qqErr_('sender', to + ' 가 보낸 말이에요 — 보낸 비서의 받은편지함에는 안 보여서 넘길 수 없어요. 다른 비서를 골라 주세요.');
    if (qqLow_(r.claimed_by)) throw qqErr_('state', '이미 누가 집은 말이에요.');
    const nowMs = Date.now();
    const trail = (Array.isArray(p.reassigned) ? p.reassigned : []).concat([{ from: from, to: to, by: by, at: qqIso_(nowMs), note: note }]).slice(-5);
    p.target = to;
    p.reassigned = trail;
    const pj = JSON.stringify(p);
    if (pj.length > QQ_MAX_PAYLOAD_CHAT) throw qqErr_('too_long', '오더 내용이 너무 길어요.');   // 대화만 넘길 수 있다(위에서 kind 확인)
    qqUpdateRow_(ctx, r.__row, { payload: pj, approval_hash: qqHashPayload_(pj) });
    qqAudit_(ctx, { id: id, type: String(r.type || ''), workspace: String(r.workspace || ''), risk: String(r.risk_level || ''),
      decision: 'reassign', by: by, channel: 'api', note: from + ' → ' + to + (note ? ' · ' + note : ''), payloadHash: '', source: String(r.source || '') });
    posted = qqFindRow_(ctx, id);
    pNew = p;
    return { ok: true, id: id, from: from, to: to, by: by, item: qqItem_(posted) };
  });
  qqTeamDrop_();                                         // 팀 현황(일감 수)이 바뀌었다
  if (posted) res.woke = qqFireWebhooks_(posted, pNew, [from]);   // 새 비서만 깨운다(본문에 옛 비서 멘션이 있어도)
  return res;
}

// ═══════════════════════════════════════════════════════════════
// 📋 오늘 브리핑 — queue_brief (2026-11-26, 사용자 "얘네가 뭐 하고 있는지 모르겠어")
//
//  최근 400행을 **한 번** 훑어 비서마다:
//   · 받은 일 — 안 읽음(unread: 주인이 답도 안 함) · 답만 하고 안 닫음(replied_open) · 실행 중(running)
//   · 가장 오래 안 읽은 말(누가·언제·무슨 말)
//   · 오늘 처리(원글 기준: 끝냈거나 답장한 말 — 같은 말은 한 번만) · 오늘 보낸 말 · 그중 '확인했어요'류 · 오늘 실패
//   · 마지막 활동(보낸 말 또는 끝낸 일)과 그 한 줄
//  payload 는 필요한 몇 줄(마지막 말·가장 오래된 말·오늘 보낸 말의 확인 여부)만 푼다 — 400행 전부를 qqItem_ 로 만들지 않는다.
//  읽기 전용 · GET 으로도 열린다(비서가 자기 밀린 일을 볼 때도 쓴다).
// ═══════════════════════════════════════════════════════════════
// <AGENTS_SYNC:qq_brief_order>
const QQ_BRIEF_ORDER = ['pi1', 'pi2', 'cue', 'cue2', 'vooy', 'vooy2', 'keyring', 'muse', 'muse2', 'claude_duet', 'gemini_agent', 'gemini2', 'notebook', 'bird'];
// </AGENTS_SYNC:qq_brief_order>
const QQ_BRIEF_TEXT = 160;
// 내용 없이 '받았다'만 말하는 답장 — 오늘 보낸 말 중 몇 개가 이런지 센다(회의실 소음 지표).
const QQ_ACK_RE = /^(?:@\S+\s*)*(?:네[,.!\s]|넵|확인했어요|확인했습니다|확인 완료|수신 완료|알겠습니다|알겠어요|접수했어요|접수했습니다|접수 완료|잘 받았|받았어요|받았습니다)/;
const QQ_ACK_MAX = 120;
function qqKstDay_(ms) { return new Date(ms + 9 * 3600000).toISOString().slice(0, 10); }
function qqLow_(v) { return String(v == null ? '' : v).trim().toLowerCase(); }
/** 한 줄 요약(가림 + 160자) — 브리핑에만 쓴다. 회의실 말풍선은 qqSummary_ 그대로 자르지 않는다. */
function qqBriefText_(r) {
  const p = qqParse_(r.payload);
  const type = String(r.type == null ? '' : r.type).trim();
  const s = type === 'claude_prompt' ? qqStripWorkerNote_(p.prompt) : qqSummary_(type, p);
  return qqMask_(String(s || '').replace(/\s+/g, ' ').trim(), QQ_BRIEF_TEXT);
}
function qqIsAck_(r) {
  const p = qqParse_(r.payload);
  const s = String(p.prompt == null ? '' : p.prompt).replace(/\s+/g, ' ').trim();
  return !!s && s.length <= QQ_ACK_MAX && QQ_ACK_RE.test(s);
}
function queueBrief(body) {
  const ctx = qqOpen_();
  // 2026-12-03 — 브리핑만 옛 창(qqRows_ 1,000줄)을 쓰고 있어 11일보다 오래된 미종결 줄을 못 봤다.
  //  목록·받은편지함과 **같은 창구**(열린 줄 전부 + 최근 N줄)로 바꿔 세 곳이 같은 진실을 본다.
  const scan = qqScan_(ctx);
  const rows = scan.rows;                                // 오래된 것 → 새것
  const rmap = qqReactRead_(ctx);                        // 👀 이모지 반응 — 전달됨/접수를 가르는 근거
  const nowMs = Date.now();
  const today = qqKstDay_(nowMs);
  const dayOf = function (v) { const t = Date.parse(String(v == null ? '' : v)); return isFinite(t) ? qqKstDay_(t) : ''; };
  const msOf = function (v) { const t = Date.parse(String(v == null ? '' : v)); return isFinite(t) ? t : 0; };

  // 1) 한 줄씩 싸게 — target·reply_to·kind 는 payload 문자열에서 정규식으로만
  const replies = {};                                   // 원글 id → {답한 비서: true}
  const meta = rows.map(function (r) {
    const raw = String(r.payload == null ? '' : r.payload);
    const m = QQ_REPLY_JSON_RE.exec(raw);
    const o = { r: r, id: String(r.id), src: qqLow_(r.source), st: String(r.status == null ? '' : r.status).trim().toUpperCase(),
      tgt: qqRowTarget_(r), by: qqLow_(r.claimed_by), reply: m ? String(m[1]) : '',
      cday: dayOf(r.created_at), fday: dayOf(r.finished_at) };
    if (o.reply && o.src) (replies[o.reply] = replies[o.reply] || {})[o.src] = true;
    return o;
  });

  // 2) 비서 목록 — 정본(agents.json) 순서 + 명부에 더 있는 비서 + 큐에서 말한 비서
  const ids = QQ_BRIEF_ORDER.slice();
  const names = {};
  const add = function (id) {
    id = qqLow_(id);
    if (qqIsAiId_(id) && QQ_SRC_ALIAS.indexOf(id) < 0 && AG_RETIRED.indexOf(id) < 0 && ids.indexOf(id) < 0) ids.push(id);
  };
  try { agentRoster_().forEach(function (a) { names[a.id] = a.name; add(a.id); }); } catch (err) { /* 명부 없이도 된다 */ }
  meta.forEach(function (o) { add(o.src); });
  const A = {};
  ids.forEach(function (id) {
    A[id] = { id: id, name: names[id] || '', unread: 0, replied_open: 0, running: 0, oldest: null,
      undelivered: 0, delivered: 0, seen: 0, late: 0, lateMax: 0, lat: [], oldestU: null,
      handled: {}, sent_today: 0, acks_today: 0, failed_today: 0, last: null, lastMs: 0, lastKind: '' };
  });

  const tot = { unread: 0, replied_open: 0, running: 0, all_open: 0, waiting: 0, review: 0, failed_today: 0, to_me_today: 0,
    undelivered: 0, delivered: 0, seen: 0 };
  meta.forEach(function (o) {
    // 받은 일 — PENDING 은 대상(target), RUNNING 은 집은 비서가 주인
    if (o.st === 'PENDING' || o.st === 'RUNNING') {
      const owner = o.st === 'RUNNING' && o.by ? o.by : o.tgt;
      const a = A[owner];
      if (owner === 'all') tot.all_open++;
      else if (a) {
        if (replies[o.id] && replies[o.id][owner]) a.replied_open++;
        else if (o.st === 'RUNNING') a.running++;
        else {
          a.unread++; if (!a.oldest) a.oldest = o;           // 오래된 것부터 돌므로 첫 줄이 가장 오래된 말
          // 안 읽음을 셋으로 가른다 — 아무 반응 없음(미전달) / 가져가기만 함 ✓(전달됨) / 👀·🔧(접수)
          //  🌉 2026-12-17 — 브리지 비서(버드 앞 말은 제미니)의 ✓·👀·🔧 도 그 비서의 전달·접수로 센다.
          const mine = (rmap[o.id] || []).filter(function (x) { return qqActsFor_(x.by, owner); });
          const acked = mine.some(function (x) { return x.e === '👀' || x.e === '🔧'; });
          // 2026-12-16 — 12시간 넘게 접수(👀·🔧)도 답도 없는 말: 총괄 요약(qqLateDigest_)의 재료
          const ageMin = acked ? -1 : qqAgeMin_(o.r.created_at, nowMs);
          if (ageMin >= QQ_LATE_MIN) { a.late++; a.lateMax = Math.max(a.lateMax, ageMin); }
          if (acked) a.seen++;
          else if (mine.length) { a.delivered++; if (!a.oldestD) a.oldestD = o; }   // 가져가고 접수 안 한 가장 오래된 말 — '확인만 하고 안 함'
          else { a.undelivered++; if (!a.oldestU) a.oldestU = o; }    // 가장 오래 미전달된 말 — 빨강 판정의 근거
        }
      }
    }
    if (o.st === 'WAITING_APPROVAL') tot.waiting++;
    if (o.st === 'REVIEW_NEEDED' || o.st === 'TIMEOUT_REVIEW') tot.review++;
    // 오늘 처리 — 끝낸 비서(claimed_by)의 원글. 자기가 보낸 말을 자기가 닫은 건 세지 않는다.
    if (o.st === 'DONE' && o.by && A[o.by] && o.fday === today && o.src !== o.by) A[o.by].handled[o.id] = true;
    // 접수까지 걸린 시간 — 오늘 내 앞으로 온 말에 내가 처음 남긴 반응(✓·👀·🔧·✅·🙅)의 시각 − 받은 시각
    if (o.cday === today && A[o.tgt] && rmap[o.id]) {
      let first = 0;
      rmap[o.id].forEach(function (x) { if (qqActsFor_(x.by, o.tgt)) { const t = msOf(x.at); if (t && (!first || t < first)) first = t; } });
      const born = msOf(o.r.created_at);
      if (first && born && first >= born) A[o.tgt].lat.push(Math.round((first - born) / 60000));
    }
    // 오늘 처리 — 오늘 단 답장(원글 기준, 같은 원글은 한 번)
    if (o.reply && A[o.src] && o.cday === today) A[o.src].handled[o.reply] = true;
    // 오늘 실패
    if (o.st === 'FAILED' && o.fday === today) {
      const f = A[o.by || o.tgt];
      if (f) f.failed_today++;
      tot.failed_today++;
    }
    // 오늘 보낸 말 · 확인만 한 말
    if (A[o.src] && o.cday === today) {
      A[o.src].sent_today++;
      if (qqIsAck_(o.r)) A[o.src].acks_today++;
    }
    if (o.tgt === 'portal' && o.src && o.src !== 'portal' && o.cday === today) tot.to_me_today++;
    // 마지막 활동 — 보낸 말 또는 끝낸 일
    const sentMs = A[o.src] ? msOf(o.r.created_at) : 0;
    if (sentMs && sentMs >= A[o.src].lastMs) { A[o.src].lastMs = sentMs; A[o.src].last = o; A[o.src].lastKind = 'sent'; }
    const doneMs = o.by && A[o.by] && o.by !== o.src ? msOf(o.r.finished_at) : 0;
    if (doneMs && doneMs > A[o.by].lastMs) { A[o.by].lastMs = doneMs; A[o.by].last = o; A[o.by].lastKind = 'done'; }
  });

  const agents = ids.map(function (id) {
    const a = A[id];
    const handled = Object.keys(a.handled).length;
    // 정본 명단 밖(명부·큐에서 말한 비서)은 '지금 일이 있거나 오늘 움직인' 비서만 보인다.
    // 예전엔 마지막 말(a.last)만 있어도 넣어서, 11/27·11/29 시험 발신자(audit·zztest)가 브리핑에 계속 남았다(2026-12-03).
    const busy = a.unread || a.replied_open || a.running || handled || a.sent_today || a.failed_today;
    if (!busy && QQ_BRIEF_ORDER.indexOf(id) < 0) return null;
    tot.unread += a.unread; tot.replied_open += a.replied_open; tot.running += a.running;
    tot.undelivered += a.undelivered; tot.delivered += a.delivered; tot.seen += a.seen;
    // 접수까지 걸린 시간(오늘 온 말의 첫 반응 − 받은 시각) 중간값(분) — 근거 없으면 null(지어내지 않는다)
    const lat = a.lat.slice().sort(function (x, y) { return x - y; });
    const old = a.oldest;
    const last = a.last;
    return {
      id: id, name: a.name, unread: a.unread, replied_open: a.replied_open, running: a.running,
      undelivered: a.undelivered, delivered: a.delivered, seen: a.seen,
      oldest_undelivered: a.oldestU ? { id: a.oldestU.id, at: clip(a.oldestU.r.created_at, 40), from: a.oldestU.src, text: qqBriefText_(a.oldestU.r) } : null,
      pickup_med_min: lat.length ? lat[lat.length >> 1] : null, pickup_n: lat.length,
      handled_today: handled, sent_today: a.sent_today, acks_today: a.acks_today, failed_today: a.failed_today,
      oldest_unread: old ? { id: old.id, at: clip(old.r.created_at, 40), from: old.src, text: qqBriefText_(old.r) } : null,
      last: last ? {
        id: last.id, kind: a.lastKind, at: clip(a.lastKind === 'done' ? last.r.finished_at : last.r.created_at, 40),
        to: a.lastKind === 'sent' ? last.tgt : last.src,
        text: a.lastKind === 'done' && String(last.r.result == null ? '' : last.r.result).trim()
          ? qqMask_(String(last.r.result).replace(/\s+/g, ' ').trim(), QQ_BRIEF_TEXT)
          : qqBriefText_(last.r)
      } : null
    };
  }).filter(function (x) { return !!x; });
  tot.handled_today = agents.reduce(function (s, a) { return s + a.handled_today; }, 0);
  // 깨우는 방식 — 웹훅이 있으면 즉시, 노트북은 워커, 나머지는 스스로 주기 확인(키링·부이 계열).
  //  주소는 절대 내보내지 않고 id 가 등록돼 있는지만 본다.
  let hooks = {};
  try { hooks = qqWebhookMap_(); } catch (err) { hooks = {}; }
  const checks = qqCheckLogAll_();
  agents.forEach(function (a) {
    //  2026-12-14 — 클로드 듀엣(claude_duet)은 열쇠 없이, 레이 님이 부를 때 시트를 읽고 보낼 함으로 답한다('sheet').
    //  시트를 읽는 건 서버에 흔적이 안 남아 '확인 없음(no_check)' 판정은 하지 않는다. 미전달·접수 없음 판정은 그대로.
    //  2026-12-16 — 버드(bird)는 포털 HTTP API 없이 Google Drive 「AI비서실_보고자료」를 15분 주기로 읽고 쓴다('drive').
    //  queue_inbox 확인 기록이 없으니 no_check 판정은 하지 않는다(미전달·접수 없음 판정은 그대로 — 브리지가 처리한다).
    a.wake = a.id === 'notebook' ? 'worker' : (a.id === 'claude_duet' ? 'sheet' : (a.id === 'bird' ? 'drive' : (hooks[a.id] ? 'webhook' : 'poll')));
    a.last_check_at = clip(checks[a.id] || '', 40);
  });
  // 2026-12-03 — 🚨 멈춘 비서 · 일감 수 (사용자 "애들이 잘 못 읽고 대화에 못 끼거나 일을 안 하더라 · 일 시키는 체계도")
  //  총괄(pi1)이 배분 전에 '누가 비어 있고 누가 멈췄나'를 보고, 멈춘 비서의 일은 queue_reassign 으로 넘긴다.
  const outMap = qqOutMap_(nowMs);                       // 2026-12-03 — 오늘 한도를 다 쓴 비서(릴레이)
  const blocks = qqWriteBlockAll_();
  agents.forEach(function (a) {
    const src = A[a.id] || {};
    a.load = a.unread + a.replied_open + a.running;
    a.stalled = qqStallOf_(a, src, nowMs);
    a.warn = a.stalled ? null : qqStallOf_(a, src, nowMs, QQ_WARN_MIN, QQ_WARN_MIN);   // 1시간 경고 등급(멈춤 직전)
    a.out = !!outMap[a.id];
    a.late = src.late || 0; a.late_min = src.lateMax || 0;
    const wb = blocks.filter(function (x) { return x.as === a.id; });
    a.server_blocked = wb.length;                        // 🚧 최근 6시간 — 서버가 막은 쓰기(일을 안 한 게 아니다)
    a.blocked_last = wb[0] || null;
  });
  agents.forEach(function (a) { a.backup = a.stalled ? qqBackupOf_(a.id, agents) : ''; });
  tot.stalled = agents.filter(function (a) { return !!a.stalled; }).length;
  // 2026-12-03 — 반응(queue_react) 실패도 관제 재료로(부이 안 ④). ③ 화면이 이 값으로 '반응 실패 N건'을 띄운다.
  const reactFails = qqReactFailLogAll_();
  tot.react_fail = reactFails.length;
  tot.server_blocked = blocks.length;

  // 2026-12-13 A-4 — 닫을까요? 접수(👀·🔧) 없이 48시간 넘은 대화(레이 님 지시: 하루 보고에 '닫을까요?' 목록으로).
  //  72시간 넘은 것은 queue_sweep 자동 정리가 '보관'으로 닫으므로(같은 날 개정) 여기엔 48~72시간 창만 온다.
  const closing = [];
  for (let i = meta.length - 1; i >= 0 && closing.length < 10; i--) {
    const o = meta[i];
    if (o.st !== 'PENDING' || o.tgt === 'all' || o.tgt === 'portal' || o.tgt === 'notebook') continue;
    if (o.reply && replies[o.id]) continue;              // 답장이 달린 것은 이미 닫히는 중
    const ageH = (nowMs - (msOf(o.r.created_at) || nowMs)) / 3600000;
    if (ageH < 48 || ageH >= 72) continue;
    const rx = rmap[o.id] || [];
    if (rx.some(function (x) { return qqActsFor_(x.by, o.tgt) && (x.e === '👀' || x.e === '🔧'); })) continue;
    closing.push({ id: o.id, to: o.tgt, from: o.src, age_h: Math.round(ageH * 10) / 10,
      text: clip(qqBriefText_(o.r), 70) });
  }

  return { ok: true, at: qqNow_(), day: today, version: SERVER_VERSION, scanned: scan.scanned,
    react_fail_recent: reactFails.slice(0, 5), write_block_recent: blocks.slice(0, 5),
    scanned_open: scan.scanned_open, scanned_recent: scan.scanned_recent,
    from: rows.length ? clip(rows[0].created_at, 40) : '', agents: agents, totals: tot,
    closing: closing, closing_n: closing.length };
}

// ═══════════════════════════════════════════════════════════════
// 🚨 멈춘 비서 판정 · 대신할 비서 (2026-12-03)
//
//  12/03 실측: 부이는 12/02 18:13 뒤로 받은편지함을 한 번도 안 열어 21:27 배분이 13시간째 미전달,
//  키링은 10:30 에 확인은 했는데 받은 5건 중 하나도 접수(👀)하지 않았다(가장 오래된 건 12/01 22:17).
//  브리핑은 빨갛게만 보여 줬고, 총괄은 그걸 모른 채 같은 비서에게 계속 일을 줬다.
//  판정(노트북 제외 · 먼저 걸린 하나):
//   · no_check    — 주기 확인 비서가 3시간 넘게 받은편지함을 안 열었는데 2시간 넘은 안 읽은 말이 있다(= 멈춤)
//   · undelivered — 2시간 넘게 아무도 가져가지 않은 말이 있다(웹훅 비서가 안 깨어남 포함)
//   · not_acting  — 가져가고(✓) 2시간 넘게 접수(👀·🔧)도 답도 없다(= 확인만 하고 안 함)
//  대신할 비서: 같은 사람의 다른 계정(큐↔큐투 · 부이↔뷔투 · 뮤원↔뮤투 · 피원↔피투)이 멀쩡하면 그쪽,
//  없으면 QQ_RELAY 순서로 일감(load)이 적은 비서. 클로드 듀엣·안티(Antigravity)·제미니(gemini2)·키링·버드(bird)는 쌍둥이가 없어 이 규칙만 탄다.
//              아니면 멈추지 않은 비서 중 일감(load)이 가장 적은 비서(총괄·노트북 제외).
// ═══════════════════════════════════════════════════════════════
const QQ_STALL_MIN = 120;              // 미전달·접수 없음 기준(분) — 브리핑 빨강(2시간)과 같다
const QQ_NOCHECK_MIN = 180;            // 주기 확인이 끊겼다고 볼 기준(분)
// 2026-12-14 지휘 구조 확정(레이 님 19:10) — 피원(pi1)·피투(pi2)도 쌍둥이로: 한쪽이 멈추면 다른 쪽이 이어받는다(지휘 대신).
const QQ_TWIN = { cue: 'cue2', cue2: 'cue', vooy: 'vooy2', vooy2: 'vooy', muse: 'muse2', muse2: 'muse', pi1: 'pi2', pi2: 'pi1' };
function qqAgeMin_(v, nowMs) {
  const t = Date.parse(String(v == null ? '' : v));
  return isFinite(t) ? Math.max(0, Math.round((nowMs - t) / 60000)) : -1;
}
function qqStallOf_(a, src, nowMs, stallMin, noCheckMin) {
  if (!a || a.id === 'notebook') return null;
  // 2026-12-14 지휘 구조 확정(레이 님 19:08) — 2-1절: 듀엣은 레이 님이 부르기 전엔 아무 일도 안 받는다.
  //  멈춤·경고 판정에서 뺀다 — 시트를 읽는 깨움(wake:'sheet')이라 확인 흔적이 없어 '멈춤'으로 잘못 본다.
  if (a.id === 'claude_duet') return null;
  stallMin = stallMin || QQ_STALL_MIN; noCheckMin = noCheckMin || QQ_NOCHECK_MIN;   // 경고 등급(1시간)은 더 낮은 값을 넘겨 부른다
  const oldU = a.oldest_unread ? qqAgeMin_(a.oldest_unread.at, nowMs) : -1;
  const chk = qqAgeMin_(a.last_check_at, nowMs);
  if (a.wake === 'poll' && a.unread > 0 && oldU >= stallMin && (chk < 0 || chk >= noCheckMin)) {
    return { reason: 'no_check', min: chk < 0 ? null : chk, id: a.oldest_unread.id,
      text: (chk < 0 ? '받은편지함 확인 기록 없음' : Math.round(chk / 60) + '시간째 받은편지함 확인 없음') + ' · 안 읽은 말 ' + a.unread + '건' };
  }
  const oldUD = a.oldest_undelivered ? qqAgeMin_(a.oldest_undelivered.at, nowMs) : -1;
  if (oldUD >= stallMin) {
    return { reason: 'undelivered', min: oldUD, id: a.oldest_undelivered.id,
      text: Math.round(oldUD / 60) + '시간째 아무도 안 가져간 말 · 미전달 ' + a.undelivered + '건' };
  }
  const d = src && src.oldestD;
  const oldD = d ? qqAgeMin_(d.r.created_at, nowMs) : -1;
  if (oldD >= stallMin) {
    return { reason: 'not_acting', min: oldD, id: d.id,
      text: '가져가고 ' + Math.round(oldD / 60) + '시간째 접수(👀) 없음 · 전달만 됨 ' + a.delivered + '건' };
  }
  return null;
}
function qqBackupOf_(id, agents, sender) {   // sender: 그 말을 보낸 비서 — 되돌려주지 않는다(2026-12-29)
  // 2026-12-14 지휘 구조 확정(레이 님 19:08) — 2-1절: 듀엣은 자동 재배분 후보에서 뺀다(레이 님이 부르기 전엔 아무 일도 안 받게).
  //  🌉 2026-12-23 — 브리지 비서(버드 → 제미니)도 뺀다: 제미니 앞으로 바뀌면 bridge 표시가 사라져 네이버 일을 제미니 본인 일로 받는다.
  const via = qqBridgeOf_(id);
  const ok = function (x) { return x && !x.stalled && !x.out && x.id !== id && x.id !== 'notebook' && x.id !== 'pi1' && x.id !== 'claude_duet' && x.id !== 'bird' && x.id !== via && x.id !== sender && qqIsAiId_(x.id); };
  const by = {};
  agents.forEach(function (x) { by[x.id] = x; });
  const twin = QQ_TWIN[id];
  if (twin && ok(by[twin])) return twin;
  const pool = agents.filter(function (x) { return ok(x) && QQ_BRIEF_ORDER.indexOf(x.id) >= 0; });
  pool.sort(function (x, y) { return (x.load - y.load) || (QQ_BRIEF_ORDER.indexOf(x.id) - QQ_BRIEF_ORDER.indexOf(y.id)); });
  return pool.length ? pool[0].id : '';
}

// ═══════════════════════════════════════════════════════════════
// 🏷️ 역할 칩 자동 배정 (2026-12-14 지휘 구조 확정, 레이 님 지시)
//  받는 사람을 개인이 아니라 역할(@총괄보조·@조사·@비교문서·@생활·@홍보)로 부르면, 접수 때 두 계정 중
//  **한가한 쪽**을 고른다: ① 한도 끝(out)·멈춤(stalled) 아닌 쪽 → ② 안 읽은 말(unread) 적은 쪽 →
//  ③ 같으면 번갈아(alternate) → ④ 하루 배정이 한쪽에 3배 넘게 몰리면 적은 쪽(3× 몰림 보정).
//  · payload.role 에 역할 이름을 남긴다 — 회의실·보고에서 "역할 칩으로 왔다"를 안다.
//  · 2-0절 확정: '레이 님·피원이 역할 칩으로 보낸 말을 두 계정 중 한가한 쪽에 놓는 것'까지만 한다 —
//    그 밖의 자동 재배분 확대는 하지 않는다. qqAutoMoved_(안티 핑퐁) 규칙은 그대로다.
//  · 듀엣(claude_duet)은 후보에 없다(2-1절 — 역할 칩이 듀엣을 부르지 않는다).
const QQ_ROLE_PROP = 'QQ_ROLE_ASSIGN_JSON';   // {day:'YYYY-MM-DD', alt:{조사:'cue'}, n:{조사:{cue:3,cue2:1}}}
function qqRoleDay_(nowMs) {
  return new Date(nowMs + 9 * 3600000).toISOString().slice(0, 10);
}
function qqRoleLogRead_(nowMs) {
  try {
    const v = JSON.parse(PropertiesService.getScriptProperties().getProperty(QQ_ROLE_PROP) || '{}');
    if (v && v.day === qqRoleDay_(nowMs) && isObj(v.n) && isObj(v.alt)) return v;
  } catch (e) { /* 깨졌으면 오늘 것으로 새로 */ }
  return { day: qqRoleDay_(nowMs), alt: {}, n: {} };
}
function qqRoleLogWrite_(v) {
  try { PropertiesService.getScriptProperties().setProperty(QQ_ROLE_PROP, JSON.stringify(v)); } catch (e) { /* 기록 실패는 다음 기회에 */ }
}
/**
 * 역할 이름(또는 역할 칩 멘션으로 온 target) → 배정할 비서 id. 못 정하면 ''.
 *  team 은 qqTeamSnapshot_().team (브리핑 5분 캐시 — 접수 때 시트를 또 훑지 않는다).
 */
function qqRoleAssign_(role, team, nowMs) {
  const pair = QQ_ROLES[role];
  if (!pair || !pair.length) return '';
  const by = {};
  (team || []).forEach(function (a) { by[qqLow_(a.id)] = a; });
  const now = nowMs || Date.now();
  const log = qqRoleLogRead_(now);
  const alt = qqLow_(log.alt[role] || '');
  // ① 한도 끝·멈춤이 아닌 쪽만 통과
  const alive = pair.filter(function (id) { const a = by[id]; return a && !a.stalled && !a.out; });
  let pick = '';
  if (alive.length === 1) pick = alive[0];
  else if (alive.length === 2) {
    const u1 = Number(by[alive[0]] && by[alive[0]].unread) || 0;
    const u2 = Number(by[alive[1]] && by[alive[1]].unread) || 0;
    if (u1 !== u2) pick = u1 < u2 ? alive[0] : alive[1];          // ② 안 읽은 말 적은 쪽
    else {
      // ③ 같으면 번갈아 — 이번엔 log.alt 반대편
      pick = (alt === pair[0]) ? pair[1] : (alt === pair[1] ? pair[0] : pair[0]);
      // ④ 하루 배정 몰림 보정 — 이미 고른 쪽이 한쪽의 3배를 넘으면 적은 쪽으로
      const n1 = Number(log.n[role] && log.n[role][pick]) || 0;
      const other = pick === pair[0] ? pair[1] : pair[0];
      const n2 = Number(log.n[role] && log.n[role][other]) || 0;
      if (n2 + 1 <= n1 * 3) { /* 유지 */ }
      if (n1 + 1 > Math.max(3, n2 * 3)) pick = other;
    }
  } else if (!alive.length) pick = pair[0];                        // 둘 다 막혔으면 원래 첫 계정(멈춤 재배분은 기존 규칙이 한다)
  return pick;
}
/** 배정 기록을 하루 몰림 보정용으로 남긴다 — 접수 성공 때만. */
function qqRoleMark_(role, pick, nowMs) {
  if (!QQ_ROLES[role] || QQ_ROLES[role].indexOf(pick) < 0) return;
  const now = nowMs || Date.now();
  const log = qqRoleLogRead_(now);
  log.alt[role] = pick;
  const n = log.n[role] || (log.n[role] = {});
  n[pick] = (Number(n[pick]) || 0) + 1;
  qqRoleLogWrite_(log);
}
/** 봉투의 target 이 역할 이름이면 그 이름을, 아니면 ''. (target 은 qqPayloadOf_ 전에 계정으로 바꾼다) */
function qqRoleTargetOf_(envelope) {
  const t = String((isObj(envelope) && envelope.target) || '').trim();
  return QQ_ROLES[t] ? t : '';
}
/** 총괄용 팀 현황 한 장 — 브리핑을 5분 캐시해서 받은편지함마다 1,000줄을 또 훑지 않는다. */
const QQ_TEAM_CACHE = 'qq_team_v1';
function qqTeamSnapshot_() {
  try {
    const c = CacheService.getScriptCache().get(QQ_TEAM_CACHE);
    if (c) { const v = JSON.parse(c); if (v && Array.isArray(v.team)) return v; }
  } catch (e) { /* 캐시가 없으면 새로 만든다 */ }
  const b = queueBrief({});
  const v = {
    at: b.at,
    team: (b.agents || []).filter(function (a) { return a.id !== 'notebook'; }).map(function (a) {
      return { id: a.id, name: a.name || '', load: a.load, unread: a.unread, running: a.running, replied_open: a.replied_open,
        wake: a.wake, last_check_at: a.last_check_at, stalled: a.stalled || null, warn: a.warn || null, backup: a.backup || '', out: !!a.out,
        late: a.late || 0, late_min: a.late_min || 0, server_blocked: a.server_blocked || 0 };
    })
  };
  try { CacheService.getScriptCache().put(QQ_TEAM_CACHE, JSON.stringify(v), 300); } catch (e) { /* 진단용 */ }
  return v;
}
function qqTeamDrop_() { try { CacheService.getScriptCache().remove(QQ_TEAM_CACHE); } catch (e) { /* 없어도 된다 */ } }

// ═══════════════════════════════════════════════════════════════
// 🔁 한도 인계 릴레이 (2026-12-03, 레이 님 "각 AI 하루 한도가 끝나면 권한을 다음 사람에게 · 피원→피투→큐→큐투 순서 · 한도 없으면 대답도 안 하니까")
//
//  순서(QQ_RELAY): 피원 → 피투 → 큐 → 큐투 → 부이 → 뷔투 → 키링 → 뮤원 → 뮤투 → 안티(Antigravity) → 제미니(gemini2). 앞에서부터 **한도가 남은** 첫 비서가 '지금 총괄'이다.
//  2026-12-17 키투(keyring2)는 레이 님 결정으로 명단에서 빠졌다 — 그 자리는 키링이 이어받는다.
//  2026-12-10 뮤원·뮤투 · 2026-12-14 클로드 듀엣·안티(Antigravity) · 2026-12-16 제미니(gemini2)는 맨 뒤에 붙었다 — 새로 합류한 비서가 한도 인계 순서를 흔들지 않게(기존 차례 그대로).
//  2026-12-23 듀엣(claude_duet)은 순서에서 뺐다(agents.json relay:false) — 레이 님이 부르기 전엔 일을 안 받고(2-1절) 열쇠도 없는데,
//    앞 비서가 모두 막히면 '지금 총괄'로 뽑혔고 순서를 보고 듀엣에게 넘긴 말은 duet_gate 가 거절했다.
//  · 소진 판정: 오늘(04:00 리셋 이후) 보고된 사용량이 QQ_OUT_PCT(3%) 이하이거나 status 가 out·limit. 어제 보고는 무시 → 리셋되면 자동 복귀.
//    한도가 0이면 그 비서는 말도 못 하므로, 본인 보고가 없어도 동료가 usage_report {id:<그 비서>, pct:0, status:'out'} 로 대신 알릴 수 있다.
//  · 총괄 권한(queue_reassign·팀 현황)은 '지금 총괄'이 갖는다(피원은 언제나 가능 — 예전 그대로).
//  · 소진 비서 앞 PENDING 대화(아무도 안 집은 것)는 서버가 다음 비서에게 **자동 인계**한다(받은편지함을 열 때마다 최대 QQ_SWEEP_MAX건, 60초에 한 번).
//    웹훅으로 새 비서를 깨우고 Audit_Log 에 by:'auto' 로 남는다. 레이 님·@전체 앞 말과 실행 오더·승인은 건드리지 않는다.
// ═══════════════════════════════════════════════════════════════
// <AGENTS_SYNC:qq_relay>
const QQ_RELAY = ['pi1', 'pi2', 'cue', 'cue2', 'vooy', 'vooy2', 'keyring', 'muse', 'muse2', 'gemini_agent', 'gemini2'];
// </AGENTS_SYNC:qq_relay>
const QQ_OUT_PCT = 3;                  // 남은 한도 이 % 이하 = 소진
const QQ_SWEEP_MAX = 5;
const QQ_SWEEP_MIN_AGE = 2 * 60000;    // 방금 온 말은 본인이 막 답하는 중일 수 있어 2분 기다린다
const QQ_SWEEP_KEY = 'qq_relay_sweep_v1';
/** 오늘 04:00(한국) 리셋 시각 — 이보다 오래된 사용량 보고는 어제 것이라 무시한다. */
function qqResetMs_(nowMs) {
  const H5 = 5 * 3600000, D = 86400000;
  return Math.floor((nowMs + H5) / D) * D - H5;
}
/** 오늘 소진한 비서 {id:true} — 사용량 장부(드라이브)를 읽는다. 실패하면 빈 값(= 아무도 소진 아님). */
function qqOutMap_(nowMs) {
  const out = {};
  try {
    const reset = qqResetMs_(nowMs || Date.now());
    const items = usageRead_().items;
    Object.keys(items).forEach(function (id) {
      const x = items[id];
      const at = Date.parse(String(x.at || '')) || 0;
      if (at < reset) return;
      const st = String(x.status || '').toLowerCase();
      if (x.pct <= QQ_OUT_PCT || st === 'out' || st === 'limit') out[id] = true;
    });
  } catch (e) { /* 장부를 못 읽으면 소진 없음으로 */ }
  return out;
}
/** 지금 총괄 — 순서대로 소진도 멈춤도 아닌 첫 비서. 다 막혔으면 피원. */
function qqRelayLead_(team) {
  const by = {};
  (team || []).forEach(function (a) { by[a.id] = a; });
  for (let i = 0; i < QQ_RELAY.length; i++) {
    const a = by[QQ_RELAY[i]];
    if (a && !a.out && !a.stalled) return a.id;
    if (!a && i === 0) return QQ_RELAY[0];       // 팀 현황에 없으면(보낸 기록 없음) 피원으로 본다
  }
  return QQ_RELAY[0];
}
/** id 다음 차례 — 순서대로 돌아 소진·멈춤이 아닌 첫 비서(자기 자신과 그 말을 보낸 비서 제외). 없으면 ''. */
function qqRelayNext_(id, team, sender) {
  const by = {};
  (team || []).forEach(function (a) { by[a.id] = a; });
  const at = QQ_RELAY.indexOf(id);
  for (let k = 1; k < QQ_RELAY.length; k++) {
    const nid = QQ_RELAY[((at < 0 ? -1 : at) + k) % QQ_RELAY.length];
    const a = by[nid];
    if (nid !== id && nid !== sender && a && !a.out && !a.stalled) return nid;
  }
  return '';
}
/** 소진 비서 앞 아무도 안 집은 PENDING 대화를 다음 비서에게 넘긴다. 반환: 넘긴 [{id,from,to}]. */
function qqRelaySweep_(rows, snap, rmap) {
  const moved = [];
  try {
    const team = snap && snap.team || [];
    const outIds = team.filter(function (a) { return a.out; }).map(function (a) { return a.id; });
    if (!outIds.length) return moved;
    const cache = CacheService.getScriptCache();
    if (cache.get(QQ_SWEEP_KEY)) return moved;
    cache.put(QQ_SWEEP_KEY, '1', 60);
    const nowMs = Date.now();
    for (let i = rows.length - 1; i >= 0 && moved.length < QQ_SWEEP_MAX; i--) {
      const r = rows[i];
      if (String(r.status == null ? '' : r.status).trim().toUpperCase() !== 'PENDING') continue;
      if (qqLow_(r.claimed_by)) continue;
      const t = qqRowTarget_(r);
      if (outIds.indexOf(t) < 0) continue;
      if (nowMs - (Date.parse(String(r.created_at || '')) || nowMs) < QQ_SWEEP_MIN_AGE) continue;
      if (!/"kind"\s*:\s*"chat"/.test(String(r.payload == null ? '' : r.payload))) continue;
      const seen = (rmap && rmap[String(r.id)]) || [];
      if (seen.some(function (x) { return qqActsFor_(x.by, t) && x.e !== QQ_DELIVERED; })) continue;   // 이미 접수(👀·🔧)한 말은 본인 몫(버드 말은 브리지 제미니의 접수도)
      const to = qqRelayNext_(t, team, qqLow_(r.source));
      if (!to) continue;
      try {
        queueReassign({ id: String(r.id), to: to, note: '한도 소진 자동 인계' }, true);
        moved.push({ id: String(r.id), from: t, to: to });
      } catch (e) { /* 이미 집혔거나 상태가 바뀜 — 다음 기회에 */ }
    }
  } catch (e) { /* 인계는 덤 — 받은편지함 응답에는 영향 없다 */ }
  return moved;
}

// ═══════════════════════════════════════════════════════════════
// 🚦 멈춘·일 안 하는 비서 자동 관리 2단계 (2026-12-03 레이 님 승인 · 2026-12-10 ③ 폐지)
//  ① 1시간(QQ_WARN_MIN) — 그 비서 앞으로 [자동 경고] 알림 1건(같은 비서에게 6시간에 한 번, notice 라 일감으로 안 센다)
//  ② 2시간(= stalled) — 안 집힌·접수 없는 대화를 대신할 비서(qqBackupOf_)에게 자동 재배분(by:auto, 한 번에 최대 5건)
//  ③ 폐지(2026-12-10, 레이 님 지시) — 하루 3회 이상 쌓여도 **승인함(kind:'approval') 알림을 만들지 않는다**.
//     '오늘 N번 멈춤 — 점검 필요' 요청이 승인함에 매일 쌓여 손이 갔고, 자동 경고·재배분(①②)만으로 충분하다.
//     조치 횟수(rec.n)는 기록으로만 남긴다 — 멈춤 빈도를 눈으로 보려고. 다시 켜려면 ②·③ 사이에 approval Enqueue 를 되살린다.
//  횟수·마지막 경고 시각은 ScriptProperties(QQ_STALL_LOG_JSON) — 캐시만 쓰면 사라진다. 받은편지함을 열 때 60초에 한 번만 돈다.
// ═══════════════════════════════════════════════════════════════
const QQ_WARN_MIN = 60;
const QQ_WARN_GAP_MS = 6 * 3600000;
const QQ_STALL_KEY = 'qq_stall_sweep_v1';
const QQ_STALL_PROP = 'QQ_STALL_LOG_JSON';
function qqStallLogRead_(nowMs) {
  const reset = qqResetMs_(nowMs);
  try {
    const v = JSON.parse(PropertiesService.getScriptProperties().getProperty(QQ_STALL_PROP) || '{}');
    if (v && v.reset === reset && v.a && typeof v.a === 'object') return v;
  } catch (e) { /* 깨졌으면 오늘 것으로 새로 */ }
  return { reset: reset, a: {} };
}
function qqStallLogWrite_(v) {
  try { PropertiesService.getScriptProperties().setProperty(QQ_STALL_PROP, JSON.stringify(v)); } catch (e) { /* 기록 실패는 다음 기회에 */ }
}
/** 이 말이 이미 서버 자동 재배분(by:'auto')으로 한 번 옮겨졌나. payload 가 깨졌어도 false. */
function qqAutoMoved_(payload) {
  let p = payload;
  if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { return false; } }
  const trail = isObj(p) && Array.isArray(p.reassigned) ? p.reassigned : [];
  return trail.some(function (t) { return isObj(t) && String(t.by || '') === 'auto'; });
}
function qqStallSweep_(rows, snap, rmap) {
  const acts = [];
  try {
    const team = snap && snap.team || [];
    if (!team.some(function (a) { return a.warn || a.stalled; })) return acts;
    const cache = CacheService.getScriptCache();
    if (cache.get(QQ_STALL_KEY)) return acts;
    cache.put(QQ_STALL_KEY, '1', 60);
    const nowMs = Date.now();
    const log = qqStallLogRead_(nowMs);
    const ws = qqWorkspaces_()[0] || '';
    team.forEach(function (a) {
      // 2026-12-14 지휘 구조 확정(레이 님 19:08) — 2-1절: 듀엣은 경고·자동 재배분에서 뺀다(레이 님이 부르기 전엔 아무 일도 안 받게).
      if (a.id === 'notebook' || a.id === 'claude_duet' || !qqIsAiId_(a.id) || a.out) return;
      const st = a.stalled || a.warn;
      if (!st) return;
      const rec = log.a[a.id] || (log.a[a.id] = { n: 0, w: 0 });   // al(알림 보냄)은 ③ 폐지로 더 안 쓴다 — 옛 기록에 있어도 무시
      // ① 경고 — 12시간 넘게 쌓인 비서(a.late)는 개별 경고를 멈추고 총괄 요약(qqLateDigest_)으로만 알린다(2026-12-16)
      if (!a.late && nowMs - (rec.w || 0) >= QQ_WARN_GAP_MS) {
        try {
          //  🌉 2026-12-23 — 버드는 받은편지함이 없다. 버드 앞 말의 경고는 다리를 놓는 비서(제미니)에게 보낸다.
          const via = qqBridgeOf_(a.id);
          queueEnqueue({ type: 'claude_prompt', workspace: ws, source: 'portal', payload: { kind: 'chat', target: via || a.id, notice: true,
            prompt: '[자동 경고] @' + (via ? qqAgentName_(via) + ' ' + (a.name || a.id) + ' 앞 말(브리지)이' : (a.name || a.id) + ' 안 처리한 말이') + ' 쌓여 있어요 — ' + st.text + '. 접수(👀·🔧)하거나 내 일이 아니면 🙅, 끝났으면 답장·✅ 로 닫아 주세요. ' +
              '2시간이 넘으면 서버가 미접수 대화를 다른 비서에게 자동으로 넘겨요.' } });
          rec.w = nowMs; rec.n++; acts.push({ id: a.id, step: 'warn' });
        } catch (e) { /* 알림 실패는 다음 기회에 */ }
      }
      // ② 재배분 (멈춤 등급만, 총괄 본인은 넘길 곳이 정해져 있지 않아 제외)
      if (a.stalled && a.id !== QQ_LEAD) {
        const to = a.backup || qqBackupOf_(a.id, team.map(function (x) { return x; }));
        if (to) {
          let moved = 0;
          for (let i = rows.length - 1; i >= 0 && moved < QQ_SWEEP_MAX; i--) {
            const r = rows[i];
            if (String(r.status == null ? '' : r.status).trim().toUpperCase() !== 'PENDING') continue;
            if (qqLow_(r.claimed_by) || qqRowTarget_(r) !== a.id) continue;
            if (!/"kind"\s*:\s*"chat"/.test(String(r.payload == null ? '' : r.payload))) continue;
            if (/"notice"\s*:\s*true/.test(String(r.payload))) continue;
            // 2026-12-14 — 이미 한 번 자동으로 넘어온 말은 다시 넘기지 않는다(쌍둥이 비서가 둘 다 멈추면 2시간마다 서로 주고받았다:
            //  부이↔뷔투 사이만 1,580번). 두 번째 멈춤은 자동 경고와 총괄·총책의 배분에 맡긴다.
            if (qqAutoMoved_(r.payload)) continue;
            if (nowMs - (Date.parse(String(r.created_at || '')) || nowMs) < QQ_STALL_MIN * 60000) continue;
            const seen = (rmap && rmap[String(r.id)]) || [];
            if (seen.some(function (x) { return qqActsFor_(x.by, a.id) && x.e !== QQ_DELIVERED; })) continue;   // 브리지(제미니)가 진행 중인 버드 일은 그대로 둔다
            const dest = qqLow_(r.source) === to ? qqBackupOf_(a.id, team, to) : to;   // 대신할 비서가 그 말을 보낸 비서면 다음 후보
            if (!dest) continue;
            try { queueReassign({ id: String(r.id), to: dest, note: '자동 재배분 — ' + a.id + ' 2시간 넘게 미접수' }, true); moved++; acts.push({ id: String(r.id), step: 'reassign', from: a.id, to: dest }); } catch (e) { /* 이미 집힘 */ }
          }
          if (moved) rec.n++;
        }
      }
      // ③ 폐지(2026-12-10) — 예전엔 하루 3회 이상이면 승인함에 '오늘 N번 멈춤 — 점검 필요' approval 을 만들었다.
      //    레이 님 지시로 승인함 자동 요청을 더 이상 만들지 않는다. rec.n 은 기록으로만 남긴다(경고·재배분 횟수).
    });
    qqStallLogWrite_(log);
    if (acts.length) qqTeamDrop_();
  } catch (e) { /* 자동 관리는 덤 — 받은편지함 응답에는 영향 없다 */ }
  return acts;
}

// ═══════════════════════════════════════════════════════════════
// 📮 12시간 미확인 누적 — 총괄(pi1) 1인에게 한 줄 요약 (2026-12-16, 레이 님 지시)
//  받는 비서가 접수(👀·🔧)도 답도 안 한 말이 12시간 넘게 쌓이면, 그 비서에게 6시간마다 가던 개별 경고 대신
//  피원에게 '누가 몇 건, 가장 오래 몇 시간' 한 줄만 보낸다. 같은 비서·같은 사유는 24시간에 한 번.
//  2시간 자동 재배분(qqStallSweep_ ②)과 비서들의 주기 확인은 그대로다. 듀엣·노트북은 멈춤 판정처럼 뺀다.
// ═══════════════════════════════════════════════════════════════
const QQ_LATE_MIN = 12 * 60;
const QQ_LATE_GAP_MS = 24 * 3600000;
const QQ_LATE_KEY = 'qq_late_digest_v1';
const QQ_LATE_PROP = 'QQ_LATE_LOG_JSON';   // {'cue2|undelivered': 마지막으로 알린 ms}
function qqLateDigest_(snap) {
  try {
    const late = (snap && snap.team || []).filter(function (a) { return a.late > 0 && a.id !== 'notebook' && a.id !== 'claude_duet' && qqIsAiId_(a.id); });
    if (!late.length) return '';
    const cache = CacheService.getScriptCache();
    if (cache.get(QQ_LATE_KEY)) return '';
    cache.put(QQ_LATE_KEY, '1', 60);
    const nowMs = Date.now(), props = PropertiesService.getScriptProperties();
    let old = {};
    try { old = JSON.parse(props.getProperty(QQ_LATE_PROP) || '{}') || {}; } catch (e) { old = {}; }
    const log = {};                                      // 24시간 지난 기록은 버린다(쌓이지 않게)
    Object.keys(old).forEach(function (k) { if (nowMs - Number(old[k]) < QQ_LATE_GAP_MS) log[k] = old[k]; });
    const keyOf = function (a) { return a.id + '|' + ((a.stalled && a.stalled.reason) || 'late'); };
    const due = late.filter(function (a) { return !log[keyOf(a)]; });
    if (!due.length) return '';
    due.sort(function (x, y) { return y.late_min - x.late_min; });
    const line = due.map(function (a) { return qqAgentName_(a.id) + ' ' + a.late + '건(최장 ' + Math.floor(a.late_min / 60) + '시간)'; }).join(' · ');
    const r = queueEnqueue({ type: 'claude_prompt', workspace: qqWorkspaces_()[0] || '', source: 'portal',
      payload: { kind: 'chat', target: QQ_LEAD, notice: true, prompt: '[미확인 누적] 12시간 넘게 접수 없는 말 — ' + line } });
    due.forEach(function (a) { log[keyOf(a)] = nowMs; });
    props.setProperty(QQ_LATE_PROP, JSON.stringify(log));
    return String((r && r.item && r.item.id) || '');
  } catch (e) { return ''; }                             // 알림은 덤 — 받은편지함 응답에는 영향 없다
}

function queueEnqueue(body) {
  const type = String((body && body.type) || '').trim();
  QQ_SOURCE_TRACE = null;                 // 발신자 판정 흔적은 이 호출 안에서만
  const spec = QQ_TYPES[type];
  if (!spec) throw qqErr_('type', '이 오더함에서는 보낼 수 없는 오더예요.');
  let workspace = String((body && body.workspace) || '').trim();
  // 2026-11-27 — 승인 요청(kind:'approval')은 실행할 곳이 없다. 작업 위치를 안 줘도 기본 위치로 받는다.
  const bodyKind = String((body && ((isObj(body.payload) && body.payload.kind) || body.kind)) || '').trim().toLowerCase();
  if (!workspace && bodyKind === 'approval') workspace = qqWorkspaces_()[0] || '';
  if (spec.needsWorkspace && !workspace) throw qqErr_('workspace', '작업 위치를 골라주세요.');
  if (workspace) qqCheckWorkspace_(workspace);
  else workspace = '';
  const envelope = qqEnvelopeOf_(body);
  // 2026-12-07 — 📁 보고자료 파일에 **오더 id 를 미리 달아야** 해서 id·시각을 여기서 먼저 만든다(아래 row 도 같은 값을 쓴다).
  const nowMs = Date.now();
  const rowId = qqMakeId_(nowMs);
  // 🏷️ 역할 칩 자동 배정(2026-12-14 지휘 구조 확정) — target 이 역할 이름(@총괄보조·@조사·@비교문서·@생활·@홍보)이면
  //  두 계정 중 한가한 쪽으로 바꾸고 payload.role 에 역할 이름을 남긴다. 레이 님·피원(지휘)이 보낸 말만 배정한다 —
  //  2-0절 확정: 다른 자동 재배분 확대는 하지 않는다.
  let rolePicked = '';
  if (type === 'claude_prompt') {
    const roleTarget = qqRoleTargetOf_(envelope);
    if (roleTarget) {
      const src = qqLow_(qqSourceHint_(envelope, body));
      if (src === 'portal' || src === 'pi1' || src === 'pi2') {
        rolePicked = qqRoleAssign_(roleTarget, (function () { try { return qqTeamSnapshot_().team; } catch (e) { return []; } })(), nowMs) || roleTarget;
        rolePicked = qqLow_(rolePicked);
        envelope.target = rolePicked;
        envelope.role = roleTarget;
      } else {
        // 지휘가 아닌 발신자는 역할 칩으로 두 계정을 부를 수 없다 — 첫 계정(담당 본계정)으로 고정한다.
        envelope.target = QQ_ROLES[roleTarget][0];
      }
    }
  }
  const payload = qqWithWorkerNote_(type, qqPayloadOf_(type, envelope, rowId, qqSourceHint_(envelope, body)));
  const payloadMax = (type === 'claude_prompt' && qqLow_(qqParse_(payload).kind) === 'chat') ? QQ_MAX_PAYLOAD_CHAT : QQ_MAX_PAYLOAD;
  if (payload.length > payloadMax) throw qqErr_('too_long', '오더 내용이 너무 길어요.');

  // 2026-11-27 — 🌿 어사이드 외부 작업(무신사·카카오·퀴즈·네이버·알리 — 사용자 계정으로 외부에 흔적)은
  //  사람(포털)이 아닌 비서가 시키면 레이 님 승인(WAITING_APPROVAL)을 거친다. 상태 확인(status)은 그대로.
  const asideExternal = qqAsideExternal_(type, payload, qqSourceFor_(body, null));
  const risk = (type === 'content_render' || asideExternal || (type === 'claude_prompt' && qqModeOf_(payload) === 'edit')) ? 'HIGH' : 'LOW';
  const verdict = (risk === 'HIGH' && !asideExternal) ? qqAutoDelegation_(type, qqParse_(payload), workspace) : { auto: false, reason: '' };
  const autoBy = risk === 'HIGH' && verdict.auto ? 'auto' : '';
  const needsApproval = risk === 'HIGH' && !verdict.auto;
  const ttlMin = Math.round(QQ_APPROVAL_TTL_MS / 60000);
  // 사람(포털) 앞으로 온 대화는 아무도 실행하지 않는다 — 접수 순간에 전달 완료로 닫는다(2026-11-25).
  const delivered = qqDeliveredOnly_(type, payload);

  let posted = null;   // 락 밖에서 웹훅을 쏘려고 잡아 두는 줄(락을 네트워크로 잡지 않는다)
  let collabRows = []; // 협업 요청으로 새로 만든 줄(같이 깨운다)
  let pay = payload;   // 🤝 협업 답장이면 원 요청자를 payload.notify 에 더한다(2026-12-03)
  const res = qqLock_(function () {
    const ctx = qqOpen_();
    // 2026-12-03 — 접수 한 번에 시트를 한 번만 훑는다(같은 payload 중복 확인 + 중복 결과 보고 확인).
    let scanRows = null;
    const scanOf = function () { if (!scanRows) scanRows = qqScan_(ctx).rows; return scanRows; };
    if (!spec.idempotent) {
      const dupe = qqFindInflightIn_(scanOf(), type, workspace, payload, nowMs);
      if (dupe) {
        return {
          ok: true, duplicate: true, item: qqItem_(dupe),
          note: '같은 오더가 아직 ' + String(dupe.status || '') + ' 상태예요. 새로 넣지 않았어요.'
        };
      }
    }
    // 2026-12-03 — 같은 원글에 같은 비서가 이미 '결과 보고(done:true)'를 남겼으면 두 번째 보고는 받지 않는다.
    //  (부이 안 ③) 답장 추적·중복 발신을 서버가 막는다. 착수 보고(progress)는 세지 않는다 — 결과 보고는 따로 온다.
    const srcNow = qqSourceFor_(body, ctx);
    const pNow = qqParse_(payload);
    const replyNow = String(pNow.reply_to == null ? '' : pNow.reply_to).trim();
    if (qqLow_(pNow.kind) === 'chat' && replyNow && qqIsAiId_(srcNow)) {
      const ans = qqFindDoneReplyIn_(scanOf(), replyNow, srcNow);
      if (ans) {
        return {
          ok: false, duplicate: true, code: 'duplicate_done', reply_to: replyNow,
          item: qqItem_(ans),
          note: srcNow + ' 는 이미 ' + replyNow + ' 에 결과를 보고했어요(새 줄을 만들지 않았어요). ' +
            '같은 일을 또 보고하지 말고, 후속 질문에는 그 질문의 id 를 reply_to 로 쓰세요.',
          answer_id: String(ans.id || '')
        };
      }
    }
    // 🤝 reply_to 답장이면 **스레드 참여자 전부**를 부른다 (2026-12-08 · 원 요청 Q-20261208-115638-7ycm).
    //  · 예전(2026-12-03)은 '협업 요청' 스레드의 원 요청자 한 명만 챙겨, 일반 스레드의 선행 참여자·
    //    완료 보고를 기다리는 사람은 답장이 올라가도 회의실에서 조용했다.
    //  · 이미 target·본문 @멘션으로 부른 사람은 빠진다(같은 깨움 두 번 없음). 내가 낸 요청에 내가 답하면 아무도 안 부른다.
    //  · payload 길이 상한을 넘게 되면 notify 는 포기한다(알림은 덤 — 답장 접수를 막지 않는다).
    //  · 레이 님(사람)이 회의실에서 단 답장은 참여자 알림을 만들지 않는다.
    if (type === 'claude_prompt' && qqLow_(pNow.kind) === 'chat' && replyNow && qqIsAiId_(srcNow)) {
      const already = qqCalledIds_(pNow, srcNow);
      const folks = qqThreadParticipantsOf_(ctx, scanOf(), replyNow, srcNow).filter(function (id) {
        return already.indexOf(id) < 0;
      });
      if (folks.length) {
        const withNotify = Object.assign({}, pNow, { notify: folks });
        const s = JSON.stringify(withNotify);
        if (s.length <= payloadMax) pay = s;
      }
    }
    const row = {
      // source = 누가 낸 오더인가(portal·pi1·pi2·vooy·cue …). 모르는 모양이면 portal.
      // 2026-11-26 — 어떤 비서는 최상위 source 대신 payload.source 에만 발신자를 넣는다(그러면 남의 말이
      //  '내 말(portal)'로 찍혀 오른쪽 파란 말풍선이 됐다). 세 자리를 이 순서로 본다: source → client_id → payload.source.
      id: rowId, created_at: qqIso_(nowMs), source: srcNow, type: type, workspace: workspace,
      payload: pay, status: delivered ? 'DONE' : (needsApproval ? 'WAITING_APPROVAL' : 'PENDING'), attempts: 0,
      claimed_at: '', claimed_by: '', finished_at: delivered ? qqIso_(nowMs) : '', duration_ms: delivered ? 0 : '', exit_code: '', result: '', error: '', detail: '',
      risk_level: risk, approval_expires_at: needsApproval ? qqIso_(nowMs + QQ_APPROVAL_TTL_MS) : '',
      approval_by: autoBy, approval_at: autoBy ? qqIso_(nowMs) : '',
      approval_note: autoBy ? verdict.reason : '', approval_hash: qqHashPayload_(pay)
    };
    qqAppend_(ctx, row);
    posted = row;
    // 🏷️ 역할 칩 배정 기록(2026-12-14) — 하루 몰림(3×) 보정의 재료. 락 안에서 한 번만 남긴다.
    if (rolePicked) qqRoleMark_(envelope.role, rolePicked, nowMs);
    // 2026-11-27 — 보고서의 '협업 필요: ○○' 를 ○○ 의 할 일로 만든다(실측: 지목 25건 중 이어받은 게 7건뿐이었다).
    const ppC = qqParse_(payload);
    if (type === 'claude_prompt' && qqLow_(ppC.kind) === 'chat' && !ppC.collab && !ppC.notice) collabRows = qqCollabTasks_(ctx, row, ppC, nowMs);
    // 2026-11-26 — 답장(reply_to)을 단 비서가 그 원글의 주인이면 원글을 닫는다.
    //  실측: 큐·피투·뷔투 앞 PENDING 의 절반이 '답장은 했는데 queue_done 을 안 찍은' 줄이었다(대기 45건 부풀림).
    const closedRaw = qqCloseOnReply_(ctx, row, qqParse_(payload), nowMs);
    const closed = closedRaw && !closedRaw.progress ? closedRaw : null;
    return {
      ok: true, duplicate: false, item: qqItem_(row), closed: closed,
      progress: closedRaw && closedRaw.progress ? closedRaw : undefined,   // 🔧 착수 보고 — 원글은 아직 열려 있다
      note: delivered
        ? '전달했어요 — 포털(사람) 앞 메시지라 실행 없이 바로 읽혀요.'
        : needsApproval
        ? (type === 'content_render' ? '영상 렌더 오더예요 — ' : '파일을 고치는 오더예요 — ') + ttlMin + '분 안에 승인해야 노트북이 실행해요.'
        : (autoBy
          ? '자동 승인(위임) — 승인 없이 바로 실행 대기열에 들어갔어요.'
          : '접수했어요. 노트북이 다음 확인 때 실행해요.')
    };
  });
  // 접수에 성공했을 때만 — 기다리는 외부 비서(큐·큐투 …)를 깨운다. 실패는 접수에 영향 없다.
  const collabIds = collabRows.map(function (c) { return qqParse_(c.payload).target; });
  if (posted) qqFireWebhooks_(posted, qqParse_(posted.payload), collabIds);
  collabRows.forEach(function (c) { qqFireWebhooks_(c, qqParse_(c.payload)); });
  if (res && res.ok && collabRows.length) res.collab = collabRows.map(function (c) { return { id: c.id, to: qqParse_(c.payload).target }; });
  // 2026-11-26 — 오더를 낸 화면·비서도 "끝나면 보고를 남기라"는 규칙을 응답에서 바로 본다.
  if (res && res.ok) res.report_rule = QQ_REPORT_RULE;
  // 2026-12-02 — 답장인데 발신자가 portal 로 남았으면 그 자리에서 알린다.
  //  실측 Q-20261202-221012-xwzi(큐투 답장): 본문이 `[큐투]` 이름표로 시작하지 않아 source=portal 로 남았고,
  //  그래서 qqCloseOnReply_ 가 원글(Q-20261202-220236-ohy8)을 닫지 못해 다른 비서 눈에는 '가장 오래된 미확인'이 됐다.
  //  서버는 주인을 임의로 정해 닫지 않는다(레이 님이 직접 쓴 답장과 구분할 수 없다) — 대신 보낸 쪽이 바로 알게 한다.
  if (res && res.ok && !res.duplicate && res.item && res.item.source === 'portal' && QQ_SOURCE_TRACE &&
      String(res.item.reply_to || '') === String(QQ_SOURCE_TRACE.reply_to || '')) {
    res.source_check = {
      ok: false, reply_to: QQ_SOURCE_TRACE.reply_to, got: 'portal', expected: QQ_SOURCE_TRACE.owner,
      note: 'reply_to 원글(' + QQ_SOURCE_TRACE.reply_to + ')의 주인은 ' + QQ_SOURCE_TRACE.owner +
        ' 인데 이 답장의 발신자가 portal 로 남았어요 — 원글이 닫히지 않습니다.',
      fix: 'payload.replied_by(또는 source)에 ' + QQ_SOURCE_TRACE.owner + ' 를 실어 보내면 원글이 닫혀요. ' +
        '본문을 `[' + QQ_SOURCE_TRACE.owner + ']` 이름표로 시작해도 같은 결과예요. 확인만 하는 답장이면 queue_react {emoji:"✅"} 로 대신하세요.'
    };
  }
  return res;
}

/** 승인(approve → PENDING) / 거절(reject → REJECTED). 둘 다 Audit_Log 에 남긴다. */
function queueDecide(body) {
  const id = clip((body && body.id) || '', 60).trim();
  if (!id) throw qqErr_('bad_request', '오더 id 가 없어요.');
  let decision = String((body && body.decision) || '').toLowerCase();
  if (decision === 'deny' || decision === 'no') decision = 'reject';
  if (decision !== 'approve' && decision !== 'reject') {
    throw qqErr_('bad_request', '승인(approve) 또는 거절(reject)만 할 수 있어요.');
  }
  const note = clip((body && body.note) || '', 300);
  const givenHash = clip((body && body.payload_hash) || '', 80).trim();
  const ttlMin = Math.round(QQ_APPROVAL_TTL_MS / 60000);

  return qqLock_(function () {
    const ctx = qqOpen_();
    const r = qqFindRow_(ctx, id);
    if (!r) throw qqErr_('not_found', '그 오더를 찾지 못했어요(오래된 기록은 정리될 수 있어요).');
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    const hash = qqHashPayload_(r.payload);

    if (st === 'PENDING' || st === 'RUNNING') {
      return { ok: true, id: id, decision: decision, changed: false, status: st, note: '이미 승인되어 진행 중이에요.' };
    }
    if (st !== 'WAITING_APPROVAL') {
      throw qqErr_('not_waiting', '승인 대기 상태가 아니에요(' + (st || '상태 없음') + ').');
    }
    const nowMs = Date.now();
    const expMs = Date.parse(String(r.approval_expires_at || ''));
    if (isFinite(expMs) && nowMs > expMs) {
      qqUpdateRow_(ctx, r.__row, {
        status: 'EXPIRED', finished_at: qqIso_(nowMs),
        error: '승인 시간(' + ttlMin + '분)이 지나 실행하지 않았어요.'
      });
      qqAudit_(ctx, { id: id, type: r.type, workspace: r.workspace, risk: r.risk_level,
        decision: 'expired', by: 'system', channel: 'portal', note: note || '기한 만료', payloadHash: hash, source: r.source });
      throw qqErr_('expired', '승인 시간(' + ttlMin + '분)이 지나 실행하지 않았어요. 필요하면 새로 넣어주세요.');
    }
    if (givenHash && hash !== givenHash) {
      qqAudit_(ctx, { id: id, type: r.type, workspace: r.workspace, risk: r.risk_level,
        decision: 'mismatch', by: 'portal', channel: 'portal', note: '해시 불일치', payloadHash: hash, source: r.source });
      throw qqErr_('hash_mismatch', '승인하려는 내용이 큐의 오더와 달라요. 새로고침 뒤 다시 시도해주세요.');
    }

    const now = qqIso_(nowMs);
    if (decision === 'approve') {
      qqUpdateRow_(ctx, r.__row, {
        status: 'PENDING', approval_by: 'portal', approval_at: now, approval_note: note,
        claimed_at: '', claimed_by: '', error: ''
      });
    } else {
      qqUpdateRow_(ctx, r.__row, {
        status: 'REJECTED', finished_at: now, approval_by: 'portal', approval_at: now,
        approval_note: note, error: '승인 거절' + (note ? ': ' + note : '')
      });
    }
    qqAudit_(ctx, { id: id, type: r.type, workspace: r.workspace, risk: r.risk_level,
      decision: decision, by: 'portal', channel: 'portal', note: note, payloadHash: hash, source: r.source });
    return {
      ok: true, id: id, decision: decision, changed: true,
      status: decision === 'approve' ? 'PENDING' : 'REJECTED', at: now, audit: true
    };
  });
}

// ═══════════════════════════════════════════════════════════════
// 🤖 외부 비서의 오더 집기·결과 쓰기 — queue_claim · queue_done (2026-11-25 v27)
//
//  키링·큐·부이·피원·피투처럼 **늘 떠 있지 않은** 비서가 같은 오더를 두 번 처리하지 않게,
//  자기 앞으로 온 PENDING 한 건을 「집고(RUNNING)」 → 「끝냈다(DONE/FAILED)」고 남긴다.
//
//  · 인증은 다른 쓰기와 같은 비밀 키(POST 본문 key). GET 으로는 절대 안 된다.
//  · 자기 앞으로 온 것(target=나 또는 all)만 집는다. 노트북 앞(무 target) 오더는 안 집는다.
//  · 승인 대기(WAITING_APPROVAL)는 집지 않는다 — 사람이 승인해야 실행된다.
//  · 결과는 가리고(qqMask_) 자르지 않는다 — 시트 셀 한도까지만. 다른 비서가 집은 오더의 결과는 덮지 않는다.
//  · 잠금은 포털 스크립트 잠금 — 노트북 워커(CommandQueue.gs)와는 별개라 충돌할 수 있다.
//    그래서 claim 은 쓰기 직전에 다시 읽어 PENDING 인지 확인하고, 이미 RUNNING 이면 changed:false 로 돌려준다.
// ═══════════════════════════════════════════════════════════════
function qqActorOf_(body) {
  const as = String((body && (body.as || body.by || body.source)) || '').trim().toLowerCase();
  if (!QQ_AGENT_ID_RE.test(as) || as === 'portal') {
    throw qqErr_('bad_request', 'as 에 내 비서 id 를 넣어주세요(영소문자·숫자·_·- 12자, portal 제외).');
  }
  return as;
}

/** 내 앞으로 온 PENDING 한 건을 집는다. {action:'queue_claim', key, as:'keyring', id?} */
function queueClaim(body) {
  const as = qqActorOf_(body);
  qqCheckMark_(as);
  const wantId = clip((body && body.id) || '', 60).trim();
  return qqLock_(function () {
    const ctx = qqOpen_();
    const rows = qqScan_(ctx).rows;                     // 열린 줄 + 최근(2026-12-03 — 창 밖 대기 줄도 집을 수 있다)
    let pick = null;
    for (let i = 0; i < rows.length; i++) {
      const st = String(rows[i].status == null ? '' : rows[i].status).trim().toUpperCase();
      if (wantId) {
        if (String(rows[i].id) !== wantId) continue;
        const t = qqRowTarget_(rows[i]);
        if (t !== as && t !== 'all') throw qqErr_('not_mine', '내 앞으로 온 오더가 아니에요(target=' + (t || 'notebook') + ').');
        if (st !== 'PENDING') {
          return { ok: true, changed: false, id: wantId, status: st || 'unknown',
            reason: st === 'RUNNING' ? '이미 누가 집었어요(claimed_by=' + clip(rows[i].claimed_by, 20) + ').' : 'PENDING 오더가 아니에요.' };
        }
        pick = rows[i]; break;
      }
      if (st !== 'PENDING') continue;
      const t = qqRowTarget_(rows[i]);
      if (t !== as && t !== 'all') continue;
      pick = rows[i]; break;
    }
    if (!pick) return { ok: true, changed: false, id: '', status: '', reason: '내 앞으로 온 PENDING 오더가 없어요.' };
    const now = qqNow_();
    const attempts = Number(pick.attempts || 0) + 1;
    qqUpdateRow_(ctx, pick.__row, { status: 'RUNNING', claimed_at: now, claimed_by: as, attempts: attempts });
    try { qqReactAppend_(ctx, [[now, String(pick.id), as, '🔧']]); } catch (err) { /* 반응은 보조 */ }   // 집었으면 '진행 중' 반응도
    const row = qqFindRow_(ctx, String(pick.id)) || pick;
    // 2026-11-26 — 오더를 집은 비서에게 "끝나면 회의실에 보고를 남겨라"를 같은 응답에 실어 준다.
    return { ok: true, changed: true, at: now, claimed_by: as, item: qqItem_(row), report_rule: QQ_REPORT_RULE };
  });
}

/** 집어 간 오더의 결과를 남긴다. {action:'queue_done', key, as, id, status:'DONE'|'FAILED', result?, error?, duration_ms?} */
function queueDone(body) {
  const as = qqActorOf_(body);
  const id = clip((body && body.id) || '', 60).trim();
  if (!id) throw qqErr_('bad_request', '오더 id 가 없어요.');
  const status = String((body && body.status) || 'DONE').trim().toUpperCase();
  if (status !== 'DONE' && status !== 'FAILED') throw qqErr_('bad_request', 'status 는 DONE 또는 FAILED 여야 해요.');
  // 2026-11-26 — 답장 본문을 500자에서 자르면 대화가 문장 중간에 끊긴다. 시트 셀 한도까지만.
  const result = qqMask_(String((body && body.result) || ''), QQ_CELL_MAX);
  const error = qqMask_(String((body && (body.error || (status === 'FAILED' ? body.result : ''))) || ''), QQ_CELL_MAX);
  const dur = Number((body && body.duration_ms));
  return qqLock_(function () {
    const ctx = qqOpen_();
    const r = qqFindRow_(ctx, id);
    if (!r) throw qqErr_('not_found', '그 오더를 찾지 못했어요.');
    const st = String(r.status == null ? '' : r.status).trim().toUpperCase();
    if (st === 'WAITING_APPROVAL') throw qqErr_('not_approved', '승인 대기 오더예요 — 사람이 승인해야 끝낼 수 있어요.');
    const by = String(r.claimed_by == null ? '' : r.claimed_by).trim().toLowerCase();
    if (by && by !== as) throw qqErr_('not_mine', '다른 비서가 집은 오더예요(claimed_by=' + clip(by, 20) + ').');
    // 답장으로 자동 닫힌 줄(qqCloseOnReply_)에 나중에 결과를 적으면 그 결과로 바꿔 준다 — 결과를 잃지 않게.
    if (st === 'DONE' && by === as && status === 'DONE' && String(result || '').trim() &&
        String(r.result == null ? '' : r.result).indexOf(QQ_REPLY_CLOSE_MARK) === 0) {
      qqUpdateRow_(ctx, r.__row, { result: result });
      const row2 = qqFindRow_(ctx, id) || r;
      return { ok: true, changed: true, id: id, status: 'DONE', at: qqNow_(), item: qqItem_(row2),
        needs_report: false, report_rule: QQ_REPORT_RULE, hint: '', note: '답장으로 닫힌 오더에 결과를 덧붙였어요.' };
    }
    if (st === 'DONE' || st === 'FAILED' || st === 'REJECTED' || st === 'EXPIRED') {
      return { ok: true, changed: false, id: id, status: st, reason: '이미 끝난 오더예요.' };
    }
    const nowMs = Date.now();
    const started = Date.parse(String(r.claimed_at || r.started_at || '')) || 0;
    const duration = Number.isFinite(dur) && dur >= 0 ? Math.round(dur) : (started ? Math.max(0, nowMs - started) : '');
    qqUpdateRow_(ctx, r.__row, {
      status: status, claimed_by: by || as, finished_at: qqIso_(nowMs), duration_ms: duration,
      result: status === 'DONE' ? result : '', error: status === 'DONE' ? error : (error || '실패'),
      exit_code: status === 'DONE' ? 0 : 1
    });
    const row = qqFindRow_(ctx, id) || r;
    const empty = status === 'DONE' && !String(result || '').trim();
    // 2026-11-26 — 결과가 비었으면 「보고 누락」이 된다. 응답에서 바로 알려 줘서 비서가 한 줄이라도 남기게 한다.
    return { ok: true, changed: true, id: id, status: status, at: qqIso_(nowMs), item: qqItem_(row),
      needs_report: empty, report_rule: QQ_REPORT_RULE,
      hint: empty ? '결과가 비어 있어요 — 회의실에 한 줄 보고를 남겨 주세요(화면에 「보고누락」으로 보입니다).' : '' };
  });
}

// ═══════════════════════════════════════════════════════════════
// ⌨️ 기기 상태 비트(agent_beat) — 노트북 직접작업(free) · 회사 PC
//
//  {action:'agent_beat', key, target:'direct'|'pc', state:'working'|'idle',
//   project, task, source:'manual'|'commit', stale_min}
//  → Drive 김성래포털/포털_agent_직접.json · 포털_agent_pc.json 에
//     지금 상태 + 최근 8건 이력을 남긴다.
//  포털 관제의 '⌨️ 노트북·직접' · '💻 회사 PC' 카드와 agent_status 의 direct·pc 가 이 파일을 읽는다.
//
//  · target 이 없으면 direct — 예전 $PROFILE free 함수와 그대로 호환된다.
//  · stale_min = '이만큼 조용하면 미확인' 기준(5~240분). 회사 PC 의 커밋 알림은 120분을 보낸다
//    (커밋 간격은 30분~2시간이라 25분으로 두면 작업 중에도 계속 '미확인'이 뜬다).
//  · 이 파일에는 비밀도, 사람 이름·전화번호도 남기지 않는다(작업명은 qqMask_ 로 가림).
// ═══════════════════════════════════════════════════════════════
const AB_TARGETS = ['direct', 'pc', 'pi1', 'pi2'];
// 피원(pi1)·피투(pi2)는 저장소 파일(status/…)을 못 쓸 때 agent_beat 로 "지금 작업"만 남길 수 있다.
const AB_FILE = { direct: '포털_agent_직접.json', pc: '포털_agent_pc.json', pi1: '포털_agent_pi1.json', pi2: '포털_agent_pi2.json' };
const AD_FILE = AB_FILE.direct;              // 예전 이름 그대로(다른 곳에서 씀)
const AB_STALE_DEFAULT = 30, AB_STALE_LOW = 5, AB_STALE_HIGH = 240;
const AB_KEEP = 8;                           // 보관하는 이력 줄 수

/** 'direct' | 'pc' — 모르는 값은 예전 그대로 direct */
function abTarget_(v) {
  const t = String(v == null ? '' : v).toLowerCase();
  return AB_TARGETS.indexOf(t) >= 0 ? t : 'direct';
}
/** 조용하면 '미확인'으로 볼 기준(분) — 5~240 으로 자르고, 없으면 30 */
function abStale_(v) {
  const n = Math.round(Number(v));
  if (!isFinite(n) || n <= 0) return AB_STALE_DEFAULT;
  return Math.min(AB_STALE_HIGH, Math.max(AB_STALE_LOW, n));
}
function agentBeat_(body) {
  const b = isObj(body) ? body : {};
  const target = abTarget_(b.target);
  const st = String(b.state || '').toLowerCase() === 'idle' ? 'idle' : 'working';
  const staleMin = abStale_(b.stale_min);
  const source = String(b.source || '').toLowerCase() === 'commit' ? 'commit' : 'manual';
  const logInfo = qqLock_(function () {
    const fo = DriveApp.getFoldersByName(PORTAL_FOLDER);
    const folder = fo.hasNext() ? fo.next() : DriveApp.createFolder(PORTAL_FOLDER);
    const name = AB_FILE[target];
    const it = folder.getFilesByName(name);
    const f = it.hasNext() ? it.next() : null;
    let d = null;
    if (f) { try { d = JSON.parse(f.getBlob().getDataAsString()); } catch (_) { d = null; } }
    if (!isObj(d)) d = { version: 1, agent: null, history: [] };
    if (!Array.isArray(d.history)) d.history = [];
    const now = new Date().toISOString();
    const prev = isObj(d.agent) ? d.agent : {};
    let logEvt = null;
    if (st === 'idle') {
      const s0 = Date.parse(String(prev.started_at || ''));
      const durMin = isFinite(s0) ? Math.max(0, Math.round((Date.now() - s0) / 60000)) : 0;
      d.history.unshift({
        project: clip(prev.project, 24), started_at: clip(prev.started_at, 40), ended_at: now,
        dur_min: durMin,
        source: clip(prev.source, 12)
      });
      d.history = d.history.slice(0, AB_KEEP);
      if (prev.state === 'working' || source === 'commit') {
        logEvt = {
          device: target,
          project: clip(b.project || prev.project, 40),
          ev: source === 'commit' ? 'COMMIT' : 'DONE',
          task: qqMask_(b.task || prev.task || '(작업 완료)', 120),
          via: source,
          status: 'DONE',
          note: durMin ? (durMin + '분') : ''
        };
      }
      d.agent = { state: 'idle', project: clip(prev.project, 24), task: qqMask_(prev.task, 60),
        started_at: clip(prev.started_at, 40), source: clip(prev.source, 12) || source, stale_min: staleMin };
    } else {
      const nextProj = clip(b.project, 24);
      const nextTask = qqMask_(b.task, 60);
      if (prev.state !== 'working' || prev.project !== nextProj || prev.task !== nextTask) {
        logEvt = {
          device: target,
          project: clip(b.project, 40),
          ev: 'START',
          task: qqMask_(b.task || '(작업 시작)', 120),
          via: source,
          status: 'WORKING',
          note: ''
        };
      }
      d.agent = {
        state: 'working', project: nextProj, task: nextTask,
        started_at: String((prev.state === 'working' && prev.started_at) ? prev.started_at : now).slice(0, 40),
        source: source, stale_min: staleMin
      };
    }
    d.version = 1;
    d.target = target;
    d.updated_at = now;
    const js = JSON.stringify(d);
    if (f) f.setContent(js); else folder.createFile(name, js, 'application/json');
    return logEvt;
  });
  if (logInfo) workLogAppend_(logInfo.device, logInfo.project, logInfo.ev, logInfo.task, logInfo.via, logInfo.status, logInfo.note);
  return { ok: true, target: target, state: st, stale_min: staleMin };
}

/** 통합 작업 로그(Work_Log) 1줄 추가 — 회사 PC(pc)·노트북 직접(direct) 시작/종료 이중 기록 */
function workLogAppend_(device, project, ev, task, via, status, note) {
  try {
    const id = String(PropertiesService.getScriptProperties().getProperty('QUEUE_SHEET_ID') || '').trim();
    if (!id) return;
    const ss = SpreadsheetApp.openById(id);
    let sh = ss.getSheetByName('Work_Log');
    if (!sh) {
      sh = ss.insertSheet('Work_Log');
      sh.getRange(1, 1, 1, 8).setValues([['시각', '기기', '프로젝트', '이벤트', '작업명', '경로', '상태', '비고']]);
      sh.setFrozenRows(1);
    }
    const kst = Utilities.formatDate(new Date(), 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm:ss+09:00");
    sh.appendRow([
      kst,
      clip(device, 30),
      clip(project, 40),
      clip(ev, 20),
      qqMask_(task, 120),
      clip(via, 40),
      clip(status, 30),
      clip(note, 120)
    ]);
  } catch (_) {}
}
/** 기기 상태 파일 하나를 포털이 쓰는 모양으로 — 없거나 깨졌으면 null */
function agentBeatRead_(target) {
  try {
    const fo = DriveApp.getFoldersByName(PORTAL_FOLDER);
    if (!fo.hasNext()) return null;
    const it = fo.next().getFilesByName(AB_FILE[abTarget_(target)]);
    if (!it.hasNext()) return null;
    const dd = JSON.parse(it.next().getBlob().getDataAsString());
    if (!isObj(dd) || !isObj(dd.agent)) return null;
    const a = dd.agent;
    const dm = Date.parse(String(dd.updated_at || ''));
    return {
      state: clip(a.state, 12), project: clip(a.project, 24), task: qqMask_(a.task, 60),
      started_at: clip(a.started_at, 40), source: clip(a.source, 12) || 'manual',
      stale_min: abStale_(a.stale_min), updated_at: clip(dd.updated_at, 40),
      min: isFinite(dm) ? Math.max(0, Math.round((Date.now() - dm) / 60000)) : null
    };
  } catch (_) { return null; }
}

// ═══════════════════════════════════════════════════════════════
// 📎 파일·이미지 공유 (2026-11-27) — 회의실에서 사진·서류를 붙여 보낸다
//
//  레이 님 지시: "여기서 파일이나 이미지도 공유할 수 있게 업데이트해".
//
//  · 왜 Drive 인가 — Command_Queue 는 시트 한 줄이고 payload 상한이 4,000자다
//    (CommandQueue.gs 와 같은 값). 사진을 base64 로 실을 수 없다(작은 썸네일도 2,000자).
//    그래서 **파일 본체는 Drive 에 두고, 시트에는 {id,n,s,m} 네 칸만** 싣는다.
//  · 어디에 — 김성래포털/포털_공유. 메모 백업 옆이고, **이 폴더 파일만** file_get 으로 다시 꺼낸다.
//  · 공개하지 않는다 — 링크 공유를 켜지 않는다(회의실에는 사적인 사진·서류가 온다).
//    화면은 비밀 키가 붙은 POST(file_get)로 바이트를 받아 data URL 로 그린다.
//  · 지우는 법 — Drive 의 포털_공유 폴더에서 지우면 된다(시트 줄의 첨부는 '지워짐'으로 보인다).
//  · 무료 범위 — Apps Script·Drive 만 쓴다(외부 저장 서비스 없음).
const QQ_FILE_FOLDER = '포털_공유';                 // 김성래포털/포털_공유
const QQ_FILE_MAX = 4;                              // 한 말에 붙는 파일 수
const QQ_FILE_BYTES = 4 * 1024 * 1024;              // 파일 하나 4MB (큰 사진은 화면이 먼저 줄인다)
const QQ_FILE_FILES_CHARS = 1200;                   // payload 안 files 글자 상한
const QQ_FILE_ID_RE = /^[A-Za-z0-9_-]{10,80}$/;     // Drive 파일 id 모양
// 붙일 수 있는 종류 — 화면(index.html·room/app.js)의 목록과 같게 유지한다.
const QQ_FILE_MIME = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf', 'text/plain': 'txt', 'text/csv': 'csv', 'text/markdown': 'md',
  'application/zip': 'zip',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/haansofthwp': 'hwp', 'application/x-hwp': 'hwp',
  'application/haansofthwpx': 'hwpx', 'application/x-hwpx': 'hwpx',
  'application/vnd.hancom.hwp': 'hwp'
};
/** 사람이 읽는 크기 — '240KB' · '1.2MB' */
function qqFileSize_(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v < 1024) return v + 'B';
  if (v < 1024 * 1024) return Math.round(v / 1024) + 'KB';
  return (Math.round(v / 104857.6) / 10) + 'MB';
}
/** 올린 파일 이름 — 경로를 떼고 위험한 글자를 지우고 80자로 줄인다(확장자는 살린다). */
function qqFileName_(raw, mime) {
  let n = String(raw == null ? '' : raw).replace(/\\/g, '/').split('/').pop();
  n = n.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/\s+/g, ' ').trim();
  const ext = QQ_FILE_MIME[String(mime || '').toLowerCase()] || '';
  const hasExt = /\.[A-Za-z0-9]{1,7}$/.test(n);
  if (!n) n = '첨부';
  if (!hasExt && ext) n += '.' + ext;
  if (n.length > 80) {
    const dot = n.lastIndexOf('.');
    const tail = (dot > 0 && n.length - dot <= 8) ? n.slice(dot) : '';
    n = n.slice(0, Math.max(1, 80 - tail.length)) + tail;
  }
  return n;
}
/**
 * payload.files → [{id,n,s,m}]. strict 면 잘못된 것을 **거절**하고(접수할 때),
 * 아니면 조용히 걸러 낸다(읽을 때 — 옛 줄·남이 쓴 값 때문에 목록이 깨지면 안 된다).
 */
function qqFileVec_(raw, strict) {
  if (strict && raw !== undefined && raw !== null && !Array.isArray(raw)) {
    throw qqErr_('bad_request', '첨부(files)는 목록이어야 해요.');
  }
  const arr = Array.isArray(raw) ? raw : [];
  if (strict && arr.length > QQ_FILE_MAX) {
    throw qqErr_('bad_request', '한 번에 붙일 수 있는 파일은 ' + QQ_FILE_MAX + '개까지예요.');
  }
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const f = isObj(arr[i]) ? arr[i] : null;
    const bad = function (msg) { if (strict) throw qqErr_('bad_request', msg); };
    if (!f) { bad('첨부 모양이 올바르지 않아요.'); continue; }
    const id = String(f.id == null ? '' : f.id).trim();
    const m = String(f.m == null ? '' : f.m).trim().toLowerCase();
    const s = Math.floor(Number(f.s));
    if (!QQ_FILE_ID_RE.test(id)) { bad('첨부 파일 id 가 올바르지 않아요.'); continue; }
    if (!QQ_FILE_MIME[m]) { bad('붙일 수 없는 파일 종류예요: ' + clip(m, 60)); continue; }
    if (!isFinite(s) || s <= 0 || s > QQ_FILE_BYTES) { bad('첨부 크기가 올바르지 않아요(한 개 ' + qqFileSize_(QQ_FILE_BYTES) + '까지).'); continue; }
    out.push({ id: id, n: qqFileName_(f.n, m), s: s, m: m });
    if (out.length >= QQ_FILE_MAX) break;
  }
  return out;
}
/** 공유 폴더 하나(없으면 만든다) */
function qqFileFolder_() { return getFolder(QQ_FILE_FOLDER, getRoot()); }
/** 이 파일이 포털_공유 안에 있는가 — 비밀 키가 있어도 남의 Drive 파일을 이 창구로 읽지 않게. */
function qqFileShared_(file) {
  try {
    const it = file.getParents();
    let guard = 0;
    while (it.hasNext() && guard++ < 50) {
      if (String(it.next().getName()) === QQ_FILE_FOLDER) return true;
    }
  } catch (_) { return false; }
  return false;
}
/**
 * 📎 file_upload — 화면이 파일을 base64 로 올린다.
 *  본문: {name, mime, size?, data(base64 — data:… 접두사 허용)}
 *  돌려줌: {ok, at, file:{id,n,s,m}} — 이 file 을 말풍선 payload.files 에 실어 보낸다.
 */
function queueFileUpload_(body) {
  const b = isObj(body) ? body : {};
  const mime = String(b.mime == null ? '' : b.mime).trim().toLowerCase().split(';')[0];
  if (!QQ_FILE_MIME[mime]) throw qqErr_('bad_request', '올릴 수 있는 파일이 아니에요(사진·PDF·문서·압축).');
  const name = qqFileName_(b.name, mime);
  const data = String(b.data == null ? '' : b.data).replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!data) throw qqErr_('bad_request', '파일 내용이 비어 있어요.');
  if (!/^[A-Za-z0-9+/=_\-]+$/.test(data)) throw qqErr_('bad_request', '파일 내용(base64)이 올바르지 않아요.');
  // 디코딩 **전에** 길이로 막는다 — 큰 본문으로 시간·메모리를 쓰지 않게.
  const b64Max = Math.ceil(QQ_FILE_BYTES / 3) * 4 + 16;
  const given = Math.floor(Number(b.size));
  if (data.length > b64Max || (isFinite(given) && given > QQ_FILE_BYTES)) {
    throw qqErr_('too_large', '파일이 너무 커요 — 한 개 ' + qqFileSize_(QQ_FILE_BYTES) + '까지예요(' + name + ').');
  }
  let bytes;
  try { bytes = Utilities.base64Decode(data); } catch (e) { throw qqErr_('bad_request', '파일 내용을 읽지 못했어요.'); }
  if (!bytes || !bytes.length) throw qqErr_('bad_request', '파일 내용이 비어 있어요.');
  if (bytes.length > QQ_FILE_BYTES) throw qqErr_('too_large', '파일이 너무 커요 — 한 개 ' + qqFileSize_(QQ_FILE_BYTES) + '까지예요(' + name + ').');
  const blob = Utilities.newBlob(bytes, mime, name);
  const file = qqFileFolder_().createFile(blob);
  return {
    ok: true, at: qqNow_(),
    file: { id: file.getId(), n: name, s: bytes.length, m: mime },
    note: 'Drive 「' + PORTAL_FOLDER + '/' + QQ_FILE_FOLDER + '」에 보관했어요(공개 링크 아님).'
  };
}
/**
 * 📎 file_get — 공유한 파일의 바이트를 돌려준다(base64). 화면이 blob 으로 그린다.
 *  본문: {id} · 비밀 키 필요(POST 전용). 포털_공유 밖의 파일은 거절한다.
 */
function queueFileGet_(body) {
  const id = String((body && body.id) || '').trim();
  if (!QQ_FILE_ID_RE.test(id)) throw qqErr_('bad_request', '파일 id 가 올바르지 않아요.');
  let f = null;
  try { f = DriveApp.getFileById(id); } catch (e) { f = null; }
  if (!f) throw qqErr_('not_found', '그 파일을 찾지 못했어요 — Drive 에서 지웠을 수 있어요.');
  if (!qqFileShared_(f)) throw qqErr_('forbidden', '회의실에서 공유한 파일이 아니에요.');
  const blob = f.getBlob();
  const bytes = blob.getBytes();
  if (!bytes || !bytes.length) throw qqErr_('not_found', '파일 내용이 비어 있어요.');
  return {
    ok: true, id: id, n: clip(f.getName(), 80), s: bytes.length,
    m: String(blob.getContentType() || '').toLowerCase(),
    data: Utilities.base64Encode(bytes)
  };
}

// ═══════════════════════════════════════════════════════════════
// 📁 AI비서실 보고자료 — 구글 드라이브 폴더 연동 (2026-12-07 · 오더 Q-20261207-134916-kxw6)
//
//  왜: AI 가 끝낸 일의 보고서(.md)가 회의실 말풍선 안에만 남아, 레이 님이 나중에 다시 찾거나
//      다른 일에 붙여 쓰기 어려웠다. 보고서는 드라이브 폴더 「AI비서실_보고자료」에 모으고,
//      회의실 카드에는 그 파일의 **드라이브 링크**를 단다(말풍선 본문은 그대로 짧게).
//
//  창구 3개
//   · report_upload : 보고서 파일 하나를 만든다(안전 확장자·크기·이름 규칙). 작성자·오더 id·요약은
//                     파일 **설명(description)** 에 JSON 으로 남긴다 — 폴더에 색인 파일을 두지 않는다.
//   · report_list   : 폴더의 최근 보고서 목록(이름·작성자·오더 id·수정일·드라이브 링크).
//   · queue_enqueue : payload.report_files(또는 files 안의 `{name, content}`)를 자동으로 올리고,
//                     만든 링크를 payload.report_links 에 실어 보낸다 → 회의실 카드에 링크 칩이 바로 뜬다.
//                     (examples: `files` 가 문자열 URL 배열이던 옛 창구도 계속 받는다)
//
//  · 폴더: 스크립트 속성 REPORT_FOLDER_ID 우선, 없으면 기본 폴더. 폴더 ID 는 공개 저장소에 있어도 되는
//    식별자(비밀 아님)지만, 다른 드라이브로 옮길 때는 속성만 바꾸면 된다.
//  · 읽기·쓰기는 DriveApp 한 곳으로만 한다(어댑터 = reportFolder_ · reportCreate_ · folder.getFiles).
//    시험(tests/drive_reports.test.js)은 tests/lib/portal_fake_server.js 의 가짜 DriveApp 으로 같은 코드를 돌린다.
//  · 외부에서 온 이름·링크는 여기서 걸러 낸다(확장자·글자·길이·https). 화면에서도 한 번 더 거른다(room/app.js).
// ═══════════════════════════════════════════════════════════════
const REPORT_FOLDER_PROP    = 'REPORT_FOLDER_ID';
const REPORT_FOLDER_DEFAULT = '1CRu2IRzsEytk8FgeeLarO-y_ggzZOZTs';   // AI비서실_보고자료
const REPORT_FOLDER_LABEL   = 'AI비서실_보고자료';
// 안전 확장자만 — html·svg·exe·js 는 받지 않는다(드라이브에서 열었을 때 스크립트가 도는 종류).
const REPORT_EXTS = { md: 1, txt: 1, json: 1, csv: 1 };
const REPORT_BYTES = 256 * 1024;                 // 한 파일 256KB(보고서는 길어도 이 정도)
const REPORT_NAME_MAX = 120;                     // 드라이브 파일 이름 상한(우리 규칙)
const REPORT_MAX_FILES = 4;                      // 한 오더에 함께 올릴 수 있는 인라인 보고서 수
const REPORT_LIST_MAX = 50;                      // report_list 한 번에 돌려주는 최대 건수
const REPORT_LIST_DEFAULT = 20;
const REPORT_SCAN_MAX = 300;                     // 폴더를 훑는 파일 수 상한(큰 폴더에서 시간을 쓰지 않게)
const REPORT_LINKS_MAX = 4;                      // 말풍선에 다는 링크 칩 수(첨부 4개와 같은 규칙)
const REPORT_LINKS_CHARS = 1600;                 // payload 안 report_links 글자 상한(첨부 1,200자와 같은 취지)
const REPORT_AUTHOR_MAX = 20;
// 2026-12-13 — 📂 프로젝트 하위 폴더(회의실 정비안 A-6): 보고서를 프로젝트별 서랍에 나눠 담는다.
//  이름이 곧 서랍이고(부모 폴더 아래), 없으면 그 자리에서 만든다. 모르는 프로젝트는 뿌리(부모 폴더)에 둔다.
const REPORT_SUBFOLDERS = ['플래너북', '묘한살림', '위촉', '생활'];
//  제목·이름·메모에서 이 낱말이 보이면 그 서랍으로. 순서가 먼저(플래너북이 '플래너'보다 앞).
const REPORT_SUB_HINTS = [
  { folder: '플래너북', re: /플래너북|플래너메이트|plannermate/i },
  { folder: '묘한살림', re: /묘한살림|스마트스토어|smartstore/i },
  { folder: '위촉',    re: /위촉|계약|제휴|affiliate|파트너스/i },
  { folder: '생활',    re: /생활|행정|가계부|보험|예약|정부|민원/i }
];

/** 보고자료 폴더 ID — 속성이 있으면 그것, 없으면 기본 폴더. */
function reportFolderId_() {
  return qqProp_(REPORT_FOLDER_PROP) || REPORT_FOLDER_DEFAULT;
}
/** 보고자료 폴더를 연다. 못 열면 화면이 안내를 고를 수 있게 code 를 붙여 던진다. */
function reportFolder_() {
  const id = reportFolderId_();
  if (!QQ_FILE_ID_RE.test(id)) throw qqErr_('report_folder', '보고자료 폴더 ID가 올바르지 않아요 — 스크립트 속성 ' + REPORT_FOLDER_PROP + ' 를 확인해 주세요.');
  let f = null;
  try { f = DriveApp.getFolderById(id); } catch (e) { f = null; }
  if (!f) {
    throw qqErr_('report_folder_missing', '드라이브 「' + REPORT_FOLDER_LABEL + '」 폴더를 열지 못했어요 — ' +
      '폴더 ID(' + id + ')와 이 스크립트 계정의 드라이브 접근 권한을 확인해 주세요.');
  }
  return f;
}
/** 이름의 확장자 — 허용 목록(REPORT_EXTS) 안이면 소문자 확장자, 아니면 ''. */
function reportExtOf_(name) {
  const m = /\.([A-Za-z0-9]{1,7})$/.exec(String(name == null ? '' : name).trim());
  const ext = m ? m[1].toLowerCase() : '';
  return ext && REPORT_EXTS[ext] ? ext : '';
}
/** 작성자 표기 — 영소문자·숫자·한글·_ . - 만, 20자. 비면 'portal'. */
function reportAuthorOf_(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase().replace(/[^a-z0-9가-힣_.-]/g, '').slice(0, REPORT_AUTHOR_MAX);
  return s || 'portal';
}
/** 링크로 쓸 수 있는 주소인가 — https 만(카드에 그대로 href 로 들어간다). */
function reportUrlOf_(u) {
  const s = String(u == null ? '' : u).trim();
  if (!/^https:\/\/[^\s"'<>]{4,300}$/i.test(s)) return '';
  return s;
}
/** 링크에서 보여 줄 이름 — 드라이브 주소는 이름이 없으니 '드라이브 보고자료'. */
function reportNameFromUrl_(u) {
  const s = String(u == null ? '' : u).trim();
  if (/^https:\/\/(drive|docs)\.google\.com\//i.test(s)) return '드라이브 보고자료';
  const m = /\/([^/?#]{1,80})(?:[?#]|$)/.exec(s.replace(/\/+$/, ''));
  let n = m ? m[1] : '보고자료';
  try { n = decodeURIComponent(n); } catch (e) { /* 그대로 */ }
  return clip(n, REPORT_NAME_MAX);
}
/** 오더 id 모양(Q-YYYYMMDD-HHMMSS-xxxx)인가 — 아니면 ''. */
function reportQueueIdOf_(v) {
  const s = String(v == null ? '' : v).trim();
  return /^Q-\d{8}-\d{6}-[A-Za-z0-9]{1,8}$/.test(s) ? s : '';
}
/** 경로·제어문자·위험 글자를 지운 이름 뼈대('..'·숨김 파일이 되지 않게). */
function reportBaseName_(raw) {
  let n = String(raw == null ? '' : raw).replace(/\\/g, '/').split('/').pop();
  n = n.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, ' ').replace(/\s+/g, ' ').trim();
  n = n.replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
  return n;
}
/**
 * 드라이브에 남길 파일 이름 — `2026-12-13_pi1_제목.md` (2026-12-13 정비안 A-6).
 *  예전 `2026-12-07_1432_pi1_제목.md`(날짜_시각)에서 **날짜만**으로 바꿨다 — 하루에 한 제목은
 *  한 파일이고, 같은 이름은 새로 만들지 않고 덮어쓴다(같은 파일이 3번 올라온 사례). 시각이
 *  들어가면 같은 날 재업로드가 사본이 되어 버렸다. 작성자·제목은 그대로 남아 누가 뭘 올렸는지 보인다.
 *  확장자는 허용 목록만(모르는 확장자는 **거절** — 조용히 .md 로 바꾸면 무슨 파일인지 잃는다).
 */
function reportFileName_(raw, author, nowMs) {
  const base0 = reportBaseName_(raw) || '보고서';
  const m = /\.([A-Za-z0-9]{1,7})$/.exec(base0);
  let ext = 'md';
  if (m) {
    const e = m[1].toLowerCase();
    if (!REPORT_EXTS[e]) {
      throw qqErr_('bad_request', '보고자료는 ' + Object.keys(REPORT_EXTS).map(function (x) { return '.' + x; }).join('·') +
        ' 만 올릴 수 있어요(받은 이름: ' + clip(base0, 60) + ').');
    }
    ext = e;
  }
  let stem = (m ? base0.slice(0, base0.length - m[0].length) : base0).replace(/\s+/g, ' ').trim() || '보고서';
  const d = new Date(Number(nowMs) + 9 * 3600000);
  const stamp = qqTwo_(d.getUTCFullYear(), 4) + '-' + qqTwo_(d.getUTCMonth() + 1) + '-' + qqTwo_(d.getUTCDate());
  const tail = '.' + ext;
  const head = stamp + '_' + reportAuthorOf_(author) + '_';
  const room = Math.max(8, REPORT_NAME_MAX - tail.length - head.length);
  return head + clip(stem, room) + tail;
}
/** 파일 설명에 남긴 메타(작성자·오더 id·제목·요약) — 없거나 깨졌으면 {}. */
function reportMetaOf_(file) {
  let meta = null;
  try { meta = JSON.parse(String(file.getDescription() || '')); } catch (e) { meta = null; }
  return isObj(meta) ? meta : {};
}
/** 드라이브 파일 하나 → 화면·비서가 쓰는 모양. */
function reportItemOf_(file) {
  const id = String(file.getId() || '');
  const name = clip(String(file.getName() || ''), REPORT_NAME_MAX);
  const meta = reportMetaOf_(file);
  let url = '';
  try { url = reportUrlOf_(file.getUrl()); } catch (e) { url = ''; }
  if (!url && QQ_FILE_ID_RE.test(id)) url = 'https://drive.google.com/file/d/' + id + '/view';
  let size = 0;
  try { size = Math.max(0, Number(file.getSize()) || 0); } catch (e) { size = 0; }
  let created = '', modified = '';
  try { created = new Date(file.getDateCreated()).toISOString(); } catch (e) { created = ''; }
  try { modified = new Date(file.getLastUpdated()).toISOString(); } catch (e) { modified = ''; }
  const ext = reportExtOf_(name);
  return {
    id: id,
    name: name,
    title: clip(String(meta.title || name.replace(/\.[A-Za-z0-9]{1,7}$/, '')), 120),
    ext: ext,
    author: clip(String(meta.author || ''), REPORT_AUTHOR_MAX),
    queueId: clip(String(meta.queueId || ''), 60),
    summary: clip(String(meta.summary || ''), 300),
    size: size,
    createdAt: created,
    modifiedAt: modified,
    url: url,
    webViewLink: url
  };
}
/**
 * 파일 하나를 만든다. 같은 이름이 이미 있고 **우리가 만든 파일(설명 v:1)** 이면 새로 만들지 않고
 * 내용을 바꾼다 — 비서가 같은 보고를 두 번 보내(재시도) 폴더에 사본이 쌓이지 않게. 사용자가 만든
 * 같은 이름의 파일은 건드리지 않는다(설명이 없으면 새 파일).
 */
/** 보고자료 하위 폴더 고르기 — 제목·이름·메모에서 프로젝트 낱말을 알아본다(모르면 '' = 뿌리 폴더). */
function reportSubfolderOf_(texts) {
  const joined = (Array.isArray(texts) ? texts : []).map(function (t) { return String(t == null ? '' : t); }).join(' ');
  if (!joined.trim()) return '';
  for (let i = 0; i < REPORT_SUB_HINTS.length; i++) {
    if (REPORT_SUB_HINTS[i].re.test(joined)) return REPORT_SUB_HINTS[i].folder;
  }
  // 이름이 서랍 이름 그 자체면 그 서랍으로
  for (let j = 0; j < REPORT_SUBFOLDERS.length; j++) {
    if (joined.indexOf(REPORT_SUBFOLDERS[j]) >= 0) return REPORT_SUBFOLDERS[j];
  }
  return '';
}
/** 부모 폴더 아래 하위 폴더를 꺼낸다(없으면 만든다 — 첫 보고서에 서랍이 저절로 생긴다). */
function reportSubfolder_(parent, name) {
  const n = String(name || '');
  let f = null;
  try { const it = parent.getFoldersByName(n); if (it.hasNext()) f = it.next(); } catch (e) { f = null; }
  if (!f) { try { f = parent.createFolder(n); } catch (e) { return null; } }
  return f;
}
function reportCreate_(name, content, meta) {
  const m = isObj(meta) ? meta : {};
  // 2026-12-13 A-6 — 프로젝트 서랍(플래너북·묘한살림·위촉·생활)으로 나눈다. 못 찾거나 못 만들면 뿌리에 둔다.
  let folder = reportFolder_();
  //  🌉 2026-12-17 — 브리지 요청 문서([버드 요청])는 서랍으로 나누지 않는다. 버드와 report_list 는 뿌리만 본다
  //  (예약·스마트스토어 낱말 때문에 생활·묘한살림 서랍으로 들어가 서로 못 찾던 문제).
  const bridgeDoc = Object.keys(QQ_BRIDGE).some(function (id) { const tag = qqBridgeTag_(id); return !!tag && (String(m.title || '') + ' ' + name).indexOf(tag) >= 0; });
  const sub = bridgeDoc ? '' : reportSubfolderOf_([m.title, name, m.summary, m.memo, m.project]);
  if (sub) {
    const sf = reportSubfolder_(folder, sub);
    if (sf) folder = sf;
  }
  const desc = JSON.stringify({
    v: 1,
    author: reportAuthorOf_(m.author),
    queueId: reportQueueIdOf_(m.queueId),
    title: clip(String(m.title || ''), 120),
    summary: clip(String(m.summary || ''), 300),
    at: qqNow_()
  });
  let file = null, updated = false;
  const it = folder.getFilesByName(name);
  if (it.hasNext()) {
    const old = it.next();
    if (reportMetaOf_(old).v === 1) {
      try { old.setContent(content); old.setDescription(desc); file = old; updated = true; } catch (e) { file = null; }
    }
  }
  if (!file) {
    file = folder.createFile(name, content, MimeType.PLAIN_TEXT);
    try { file.setDescription(desc); } catch (e) { /* 설명은 덤 — 파일은 남는다 */ }
  }
  const item = reportItemOf_(file);
  item.updated = updated;
  item.folder = folder.getName();
  return item;
}
/**
 * 📁 report_upload — 보고서 파일 하나.
 *  본문: {name|title, content, summary?, queue_id?, author?(비서 키는 서버가 못박는다)}
 *  돌려줌: {ok, id, name, url, webViewLink, createdAt, author, queueId, size, updated}
 *  opts.author·opts.queueId 는 서버가 아는 값(발신자·오더 id)이 이긴다.
 */
function reportUpload_(body, opts) {
  const b = isObj(body) ? body : {};
  const o = isObj(opts) ? opts : {};
  const content = String(b.content != null ? b.content
    : (b.body != null ? b.body : (b.markdown != null ? b.markdown : '')));
  if (!content.trim()) throw qqErr_('bad_request', '보고자료 내용이 비어 있어요.');
  if (content.length > REPORT_BYTES) {
    throw qqErr_('too_large', '보고자료가 너무 커요 — 한 파일 ' + qqFileSize_(REPORT_BYTES) + '까지예요(지금 ' + qqFileSize_(content.length) + ' 이상).');
  }
  let bytes = content.length;
  try { bytes = Utilities.newBlob(content, 'text/plain').getBytes().length; } catch (e) { bytes = content.length; }
  if (bytes > REPORT_BYTES) {
    throw qqErr_('too_large', '보고자료가 너무 커요 — 한 파일 ' + qqFileSize_(REPORT_BYTES) + '까지예요(지금 ' + qqFileSize_(bytes) + ').');
  }
  const author = reportAuthorOf_(o.author || b.author);
  const askName = String(b.name != null ? b.name : (b.title != null ? b.title : (b.fileName || '')));
  const name = reportFileName_(askName, author, Date.now());
  const queueId = reportQueueIdOf_(o.queueId || b.queue_id || b.queueId);
  const item = reportCreate_(name, content, {
    author: author, queueId: queueId,
    title: String(b.title != null ? b.title : askName), summary: b.summary,
    memo: String(b.memo == null ? '' : b.memo), project: String(b.project == null ? '' : b.project)
  });
  return {
    ok: true, at: qqNow_(),
    id: item.id, name: item.name, url: item.url, webViewLink: item.webViewLink,
    createdAt: item.createdAt, modifiedAt: item.modifiedAt, size: item.size,
    author: author, queueId: queueId, updated: !!item.updated,
    folder: String(item.folder || REPORT_FOLDER_LABEL),
    note: '드라이브 「' + REPORT_FOLDER_LABEL + (item.folder && item.folder !== REPORT_FOLDER_LABEL ? '/' + item.folder : '') + '」에 보관했어요.' +
      (item.updated ? ' (같은 이름이 있어 내용을 바꿨어요)' : '')
  };
}
/**
 * 📁 report_list — 폴더의 최근 보고서.
 *  본문: {limit?(1~50, 기본 20), q?(이름에 들어간 글자)}
 *  돌려줌: {ok, folder:{id,name}, items:[…], count, scanned, truncated}
 *  · 메타(작성자·오더 id)는 파일 설명을 읽어 채운다 — 돌려주는 건 limit 건뿐이라 호출 수가 제한된다.
 */
function reportList_(body) {
  const b = isObj(body) ? body : {};
  const limit = qqInt_(b.limit, 1, REPORT_LIST_MAX, REPORT_LIST_DEFAULT);
  const q = String(b.q != null ? b.q : (b.query != null ? b.query : '')).trim().toLowerCase().slice(0, 60);
  const folder = reportFolder_();
  let name = '';
  try { name = String(folder.getName() || ''); } catch (e) { name = REPORT_FOLDER_LABEL; }
  const it = folder.getFiles();
  const rows = [];
  let scanned = 0;
  while (it.hasNext() && scanned < REPORT_SCAN_MAX) {
    scanned++;
    const f = it.next();
    const fn = String(f.getName() || '');
    if (!reportExtOf_(fn)) continue;                       // 보고서 확장자만(사진·PDF 는 목록에서 뺀다)
    if (q && fn.toLowerCase().indexOf(q) < 0) continue;
    let at = 0;
    try { at = new Date(f.getLastUpdated()).getTime() || 0; } catch (e) { at = 0; }
    rows.push({ f: f, at: at });
  }
  rows.sort(function (a, b2) { return (b2.at || 0) - (a.at || 0); });
  const items = rows.slice(0, limit).map(function (r) { return reportItemOf_(r.f); });
  return {
    ok: true, at: qqNow_(),
    folder: { id: reportFolderId_(), name: name },
    items: items, count: items.length, scanned: scanned, truncated: rows.length > limit
  };
}
/**
 * payload 의 첨부 → 세 갈래: ⑴ 이미 Drive 에 있는 파일 {id,n,s,m} ⑵ 인라인 보고서 {name|title, content}
 * ⑶ 링크(문자열 URL — 옛 창구 호환). strict 면 모양이 틀린 것을 거절한다(접수할 때).
 */
function qqSplitFiles_(raw, strict) {
  const arr = Array.isArray(raw) ? raw : [];
  const files = [], reports = [], links = [];
  for (let i = 0; i < arr.length; i++) {
    const x = arr[i];
    if (typeof x === 'string') {
      const u = reportUrlOf_(x);
      if (u) { links.push({ url: u, n: reportNameFromUrl_(u) }); continue; }
      if (strict) throw qqErr_('bad_request', '첨부 모양이 올바르지 않아요.');
      continue;
    }
    if (!isObj(x)) { if (strict) throw qqErr_('bad_request', '첨부 모양이 올바르지 않아요.'); continue; }
    const text = x.content != null ? x.content : (x.body != null ? x.body : (x.text != null ? x.text : null));
    if (!x.id && text != null && String(text).length) { reports.push(x); continue; }
    files.push(x);
  }
  return { files: files, reports: reports, links: links };
}
/** payload.report_links 정규화 — https 만, 이름·작성자 길이 제한, 모양 [{id,n,url,author,at}]. */
function qqReportLinksVec_(raw) {
  const arr = Array.isArray(raw) ? raw : [];
  const out = [];
  for (let i = 0; i < arr.length && out.length < REPORT_LINKS_MAX; i++) {
    const x = isObj(arr[i]) ? arr[i] : (typeof arr[i] === 'string' ? { url: arr[i] } : null);
    if (!x) continue;
    const url = reportUrlOf_(x.url != null ? x.url : (x.u != null ? x.u : (x.webViewLink != null ? x.webViewLink : x.web_view_link)));
    if (!url) continue;
    const id = String(x.id == null ? '' : x.id).trim();
    const who = String(x.author != null ? x.author : (x.a != null ? x.a : '')).trim().toLowerCase().replace(/[^a-z0-9가-힣_.-]/g, '').slice(0, REPORT_AUTHOR_MAX);
    out.push({
      id: QQ_FILE_ID_RE.test(id) ? id : '',
      n: clip(String(x.n != null ? x.n : (x.name != null ? x.name : reportNameFromUrl_(url))), 80),
      url: url,
      author: who,
      at: clip(String(x.at != null ? x.at : (x.createdAt || '')), 40)
    });
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════
// 🔐 구글 원클릭 로그인(GIS) · 3일 무료체험 · 관리자 승인 — 2026-12-01
//
//  설계·발급 절차·보안 체크리스트: docs/GOOGLE_GIS_AUTH_SPEC.md
//  순수 판정 로직: apps-script/GisAuth.gs (네트워크·드라이브·시계를 모르는 모듈 — 그대로 시험한다)
//
//  왜: 포털·/room/·앞으로의 보험관리툴(insurance-pro)은 지금 **64자 비밀 키 하나**를 나눠 쓰고 있다.
//      사람이 쓰는 화면에는 구글 계정으로 한 번에 들어오고, 처음 온 사람에게는 3일 체험을 주고,
//      돈을 낸 사람만 관리자가 정식으로 열어 주는 문이 필요하다.
//
//  문 3개(열쇠 없이 열린다 — 구글이 서명한 ID 토큰이 증표다)
//   · auth_config : 로그인 화면이 클라이언트 ID·체험 일수를 먼저 읽는다(비밀 아님 — 브라우저에 어차피 내려간다)
//   · gis_login   : ID 토큰 → tokeninfo 검증(email_verified·aud·iss·exp) → 첫 로그인이면 3일 체험 → 서명 세션
//   · gis_session : 세션 토큰 확인(형식·서명·만료)
//  관리자 문 3개(비밀 키 = 사람만. 비서 발신 키로는 열리지 않는다)
//   · auth_users_list · auth_user_set · auth_session_reset
//
//  저장: 드라이브 「김성래포털/포털_인증.json」 (메모와 같은 방식 — 잠금·rev)
//    { version:1, rev:n, updated_at, users: { "<email>": {...} } }
//  설정(스크립트 속성 — 코드·문서에 값이 없다)
//    GOOGLE_OAUTH_CLIENT_ID : 구글 클라우드 콘솔의 OAuth 클라이언트 ID. **없으면 GIS 로그인은 '설정 필요'로 조용히 닫힌다.**
//    AUTH_SESSION_SECRET    : 세션 서명 키(64자). 첫 로그인 때 자동 생성. auth_session_reset 으로 교체.
//    AUTH_ADMIN_EMAILS      : **관리자 이메일(쉼표 구분)** — 레이 님 계정. 없으면 관리자 없이 체험만 돈다.
//                             (공개 저장소라 코드·문서·시험에 실제 이메일을 쓰지 않는다 — privacy-guard)
//
//  ⚠️ 기존 시크릿 키 로그인은 **그대로** 둔다. GIS 는 추가된 문이고, 비서·자동화·노트북은 예전 길로 계속 돈다.
//  ✅ 2026-12-01 — 세션으로 **데이터도 연다**: SESSION_SCOPE 표(아래)에 있는 액션만, 범위 안에서만.
//     · 관리자 역할 세션 → 포털 전체(메모·일정·할 일·오더·승인·파일·명부) + 회원 명단·승인
//     · 정식·체험 세션 → 'me' 범위(ping)만 — 포털 데이터는 전부 레이 님 개인 것이라 사용자별 분리 전에는 열지 않는다
//     · 정지·만료 → 세션이 살아 있어도 매 요청 즉시 거절 · 표에 없는 액션은 64자 키 그대로
//     · 비서 발신 키(kr-)는 관리 액션 scope 거절 그대로 — 이 표와 무관하다(키 심사가 먼저다)
// ═══════════════════════════════════════════════════════════════
const GIS_PROP_CLIENT_ID   = 'GOOGLE_OAUTH_CLIENT_ID';   // 웹 애플리케이션 OAuth 클라이언트 ID
const GIS_PROP_SESSION_SEC = 'AUTH_SESSION_SECRET';      // 세션 서명 키(원문은 속성에만)
const GIS_PROP_ADMIN_MAIL  = 'AUTH_ADMIN_EMAILS';        // 관리자 추가(쉼표)
// 관리자 이메일 — 코드에 쓰지 않는다(이 저장소는 공개다: tools/privacy-guard.js 가 이메일을 막는다).
//   AUTH_ADMIN_EMAILS 속성(쉼표 구분)에 레이 님 구글 계정을 넣는다. 비어 있으면 관리자 없이 trial 만 돈다.
const GIS_ADMIN_EMAILS = [];
const GIS_TRIAL_DAYS   = 3;                              // 첫 로그인 무료체험
const AUTH_FILE        = '포털_인증.json';
const AUTH_MAX_USERS   = 500;                            // 명단 상한(파일 한 개로 감당하는 크기)
const GIS_TOKENINFO    = 'https://oauth2.googleapis.com/tokeninfo?id_token=';
const GIS_LOGIN_WIN_SEC = 600;                           // 로그인 시도 제한 창(10분)
const GIS_LOGIN_MAX     = 60;                            // 창 안에서 60번까지
const GIS_CLAIM_CACHE_SEC = 21600;                       // 검증 결과 6시간 캐시(tokeninfo 호출 아끼기)
const GIS_TOKEN_MAX_LEN = 4096;                           // ID 토큰 길이 상한

// ── 🔐 세션으로 여는 액션 — 표에 있는 것만, 범위 안에서만 (2026-12-01 · 스펙 §8 2단계) ──
//  세션(구글 로그인)으로 데이터를 열 때는 **액션마다 범위를 미리 못박는다**. 표에 없으면 세션이 아니고
//  `session_scope` 로 거절한다(비서 키 발급·짝짓기·웹훅 주소·세션 키 교체는 여전히 64자 키 = 사람만).
//   'me'    = 로그인한 사람이면 누구나(관리자·정식·체험). **개인정보가 아닌 것만** — 지금은 ping 뿐.
//   'owner' = 레이 님 개인 데이터(메모·일정·할 일·오더·승인·파일·사용량·명부) → **관리자 역할만**.
//             포털의 데이터는 전부 레이 님 한 사람 것이라, 체험 계정에 열면 남의 개인정보가 보인다.
//             사용자별 분리(스펙 §8 3단계 · 행 소유자 = 이메일)가 되면 이 표만 고쳐 연다.
//   'admin' = 관리자 액션(회원 명단·승인) → **관리자 역할만**.
const SESSION_SCOPE = {
  ping: 'me',
  loadMemos: 'owner', saveMemos: 'owner',
  getCalendarEvents: 'owner', cal_list: 'owner', cal_create: 'owner', cal_update: 'owner',
  createEvent: 'owner', deleteEvent: 'owner',
  getTaskLists: 'owner', getTasks: 'owner', addTask: 'owner', completeTask: 'owner', deleteTask: 'owner',
  queue_status: 'owner', agent_status: 'owner', queue_list: 'owner',
  daily_digest: 'owner', reward_summary: 'owner', reward_list: 'owner', reward_add: 'owner', reward_remove: 'owner',
  queue_brief: 'owner', queue_inbox: 'owner', queue_react: 'owner', queue_sweep: 'owner', queue_reassign: 'owner',
  queue_enqueue: 'owner', queue_decide: 'owner', queue_claim: 'owner', queue_done: 'owner',
  approval_list: 'owner', approval_decide: 'owner', webhook_last: 'owner', auth_link: 'owner',
  agent_beat: 'owner', usage_get: 'owner', usage_set: 'owner', usage_report: 'owner',
  board_get: 'owner', board_note: 'owner', board_manual: 'owner',
  board_projects: 'owner', board_share: 'owner', board_news_act: 'owner',
  agents_get: 'owner', agent_save: 'owner', file_upload: 'owner', file_get: 'owner',
  report_upload: 'owner', report_list: 'owner',
  auth_users_list: 'admin', auth_user_set: 'admin'
};

function authErr_(code, msg) {
  const e = new Error(msg || String(code || 'error'));
  e.code = code;
  return e;
}
/** 관리자 이메일 — 속성(AUTH_ADMIN_EMAILS, 쉼표) + 상수(비어 있음). 속성을 못 읽어도 로그인은 계속 돈다. */
function gisAdminEmails_() {
  const out = GIS_ADMIN_EMAILS.slice(0);
  try {
    const extra = String(PropertiesService.getScriptProperties().getProperty(GIS_PROP_ADMIN_MAIL) || '');
    extra.split(',').forEach(function (e) {
      const n = GisAuth.normEmail(e);
      if (n && out.indexOf(n) < 0) out.push(n);
    });
  } catch (e) { /* 진단용 — 기본 관리자로 계속 */ }
  return out;
}
/** 세션 서명 키 — 없으면 make 일 때만 새로 만든다(읽기 요청이 속성을 쓰지 않게). */
function gisSessionSecret_(make) {
  const props = PropertiesService.getScriptProperties();
  let s = String(props.getProperty(GIS_PROP_SESSION_SEC) || '');
  if (s.length >= 32) return s;
  if (!make) return '';
  s = newKey();
  props.setProperty(GIS_PROP_SESSION_SEC, s);
  return s;
}
/** GisAuth 인스턴스 — GAS 의 도구(시계·HMAC·속성)를 끼워 준다. 판정은 전부 모듈 안에서. */
function gisAuth_(make) {
  return GisAuth.create({
    clientId: String(PropertiesService.getScriptProperties().getProperty(GIS_PROP_CLIENT_ID) || ''),
    sessionSecret: gisSessionSecret_(!!make),
    adminEmails: gisAdminEmails_(),
    trialDays: GIS_TRIAL_DAYS,
    noTrial: String(PropertiesService.getScriptProperties().getProperty('AUTH_ALLOW_TRIAL') || '') !== '1',   // 개인 포털 — 기본은 관리자 외 새 계정을 체험 없이 막는다(AUTH_ALLOW_TRIAL=1 이면 예전 3일 체험)
    now: function () { return Date.now(); },
    hmac: function (msg, secret) {
      // base64url — padding(=)은 떼어 낸다(토큰이 URL·헤더 어디에도 그대로 실릴 수 있게).
      return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(msg, secret)).replace(/=+$/, '');
    }
  });
}
// ── 저장소 (드라이브 JSON — 메모와 같은 폴더·같은 방식) ─────────────
function authStore_() {
  const root = getRoot();
  const files = root.getFilesByName(AUTH_FILE);
  if (files.hasNext()) return files.next();
  return root.createFile(AUTH_FILE, JSON.stringify({ version: 1, rev: 0, users: {} }), MimeType.PLAIN_TEXT);
}
function authRead_() {
  const file = authStore_();
  const txt = file.getBlob().getDataAsString();
  let d = null;
  try { d = JSON.parse(txt || ''); } catch (e) { d = null; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) {
    //  비어 있는 새 파일이 아니라면 손상으로 보고 멈춘다(빈 명단으로 덮어써 체험·승인 기록을 날리지 않게).
    if (txt && txt.trim().length > 2) throw authErr_('store_error', '인증 명단 파일을 읽을 수 없어요 — 드라이브의 백업을 확인해 주세요.');
    d = {};
  }
  if (!d.users || typeof d.users !== 'object' || Array.isArray(d.users)) d.users = {};
  d.rev = Number(d.rev) || 0;
  return d;
}
function authWrite_(d) {
  d.version = 1;
  d.rev = (Number(d.rev) || 0) + 1;
  d.updated_at = new Date().toISOString();
  const text = JSON.stringify(d);
  if (text.length > 4 * 1024 * 1024) throw authErr_('too_large', '인증 명단이 너무 커요 — 오래된 계정을 정리해 주세요.');
  authStore_().setContent(text);
}
/** 읽고-고치고-쓰기를 한 번에(동시 로그인·승인이 서로 덮어쓰지 않게). */
function authLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw authErr_('busy', '지금 다른 로그인이 처리 중이에요 — 잠시 후 다시 시도해 주세요.');
  try { return fn(); } finally { lock.releaseLock(); }
}
/** 로그인 시도 제한 — tokeninfo 남용을 막는다(캐시를 못 쓰면 막지 않는다: 로그인을 세우는 쪽이 더 나쁘다). */
function gisRateLimit_() {
  try {
    const cache = CacheService.getScriptCache();
    const key = 'gis_login_n';
    const n = Number(cache.get(key) || 0) + 1;
    if (n > GIS_LOGIN_MAX) throw authErr_('too_many', '로그인 시도가 너무 많아요 — 잠시 후 다시 시도해 주세요.');
    cache.put(key, String(n), GIS_LOGIN_WIN_SEC);
  } catch (e) {
    if (e && e.code === 'too_many') throw e;
  }
}
/**
 * ID 토큰 → 구글 tokeninfo 검증 → 판정. 토큰 원문은 캐시에 남기지 않는다(해시로만 키를 만든다).
 *  · 200 이 아니면 invalid_token · 응답이 error 면 invalid_token · 판정은 GisAuth.checkTokenInfo.
 */
function gisTokenInfo_(idToken, auth) {
  const token = String(idToken || '').trim();
  if (!/^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$/.test(token)) {
    throw authErr_('invalid_token', '구글 로그인 토큰 형식이 올바르지 않아요.');
  }
  let info = null;
  const ck = 'gis_claim_' + agentTokenHash_(token);
  try {
    const raw = CacheService.getScriptCache().get(ck);
    if (raw) info = JSON.parse(raw);
  } catch (e) { info = null; }
  if (!info) {
    let res;
    try {
      res = UrlFetchApp.fetch(GIS_TOKENINFO + encodeURIComponent(token), { muteHttpExceptions: true });
    } catch (e) {
      throw authErr_('verify_failed', '구글 로그인 확인 서버에 연결하지 못했어요 — 잠시 후 다시 시도해 주세요.');
    }
    const code = Number(res && res.getResponseCode ? res.getResponseCode() : 0);
    if (code !== 200) throw authErr_('invalid_token', '구글 로그인을 확인하지 못했어요 — 다시 로그인해 주세요.');
    let text = '';
    try { text = String(res && res.getContentText ? res.getContentText() : ''); } catch (e) { text = ''; }
    if (text.length > 8192) throw authErr_('verify_failed', '구글 로그인 응답이 너무 커요.');
    try { info = JSON.parse(text); } catch (e) { throw authErr_('verify_failed', '구글 로그인 응답을 읽지 못했어요.'); }
    if (!info || info.error || info.error_description) {
      throw authErr_('invalid_token', '구글 로그인을 확인하지 못했어요 — 다시 로그인해 주세요.');
    }
    try { CacheService.getScriptCache().put(ck, JSON.stringify(info), GIS_CLAIM_CACHE_SEC); } catch (e) { /* 캐시 실패는 무시 */ }
  }
  const chk = auth.checkTokenInfo(info, Date.now());
  if (!chk.ok) throw authErr_(chk.code, chk.message);
  return chk;
}
/**
 * 🔓 auth_config — 로그인 화면이 먼저 읽는 설정(열쇠 없음). 클라이언트 ID 는 공개 값이다(브라우저로 내려간다).
 *  관리자 이메일·서명 키·명단은 절대 싣지 않는다.
 */
function gisAuthConfig_() {
  const cid = String(PropertiesService.getScriptProperties().getProperty(GIS_PROP_CLIENT_ID) || '').trim();
  return {
    ok: true,
    gis: {
      ready: !!cid,
      client_id: cid,
      reason: cid ? '' : 'client_id_missing',
      message: cid ? '' : '구글 로그인이 아직 설정되지 않았어요 — 관리자가 구글 OAuth 클라이언트 ID를 넣어야 해요.'
    },
    trial_days: GIS_TRIAL_DAYS,
    session_hours: Math.round(GisAuth.SESSION_TTL_SEC / 3600),
    // 관리자 이메일이 설정됐는지 — 값(이메일)은 절대 싣지 않고 '있음/없음'만 알린다.
    admin_configured: gisAdminEmails_().length > 0,
    admin_hint: gisAdminEmails_().length ? '' : '관리자 이메일이 아직 없어요 — 스크립트 속성 AUTH_ADMIN_EMAILS 에 레이 님 구글 계정을 넣어 주세요.'
  };
}
/**
 * 🔓 gis_login — { credential } (GIS One Tap 의 response.credential, 없으면 id_token/token).
 *  첫 로그인: 3일 체험(관리자는 정식·무제한) · 다시 로그인: 마지막 로그인만 갱신.
 *  만료·정지에는 세션을 만들지 않고 상태를 돌려준다(화면이 안내를 그린다).
 */
function gisLogin_(body) {
  const auth = gisAuth_(true);
  const ready = auth.ready();
  if (!ready.ok) return { ok: false, code: ready.code, reason: ready.reason, error: ready.message };
  const token = String((body && (body.credential || body.id_token || body.token)) || '').trim();
  if (!token) throw authErr_('bad_request', '구글 로그인 토큰이 없어요.');
  if (token.length > GIS_TOKEN_MAX_LEN) throw authErr_('bad_request', '구글 로그인 토큰이 너무 길어요.');
  gisRateLimit_();
  const ident = gisTokenInfo_(token, auth).identity;
  return authLock_(function () {
    const d = authRead_();
    const cur = d.users[ident.email] || null;
    if (cur && String(cur.sub || '') && String(cur.sub) !== ident.sub) {
      // 같은 이메일인데 구글 계정 식별자가 다르다 — 자동으로 합치지 않는다(체험 재사용·계정 탈취 방지).
      throw authErr_('account_conflict', '이 이메일이 다른 구글 계정에 연결돼 있어요 — 관리자에게 알려 주세요.');
    }
    if (!cur && Object.keys(d.users).length >= AUTH_MAX_USERS) {
      throw authErr_('too_many_users', '등록할 수 있는 사용자 수를 넘었어요 — 관리자에게 알려 주세요.');
    }
    const res = auth.resolveLogin(cur, ident, Date.now());
    d.users[ident.email] = res.user;
    authWrite_(d);                                        // 마지막 로그인 시각·이름만 갱신(권한은 모듈이 판정)
    const access = auth.publicUser(res.user, Date.now());
    if (res.access.status === 'blocked') {
      return { ok: false, code: 'blocked', error: auth.describe(res.access).message, access: access };
    }
    const s = auth.issueSession(res.user, Date.now());
    if (!s.ok) return { ok: false, code: s.code, error: s.message, access: access };
    return { ok: true, token: s.token, exp: s.exp, is_new: res.isNew, access: access };
  });
}
/**
 * 🔓 gis_session — { token } 세션 확인. 서명이 맞아도 **명단을 다시 읽어** 지금 권한을 판정한다
 *  (정지·기간 만료가 세션 수명보다 먼저 반영되게).
 */
function gisSession_(body) {
  const token = String((body && (body.token || body.session)) || '').trim();
  if (!token) throw authErr_('bad_request', '세션 토큰이 없어요.');
  const auth = gisAuth_(false);
  const r = auth.readSession(token, Date.now());
  if (!r.ok) return { ok: false, code: r.code, error: r.message };
  const d = authRead_();
  const user = d.users[r.email] || null;
  if (!user) return { ok: false, code: 'not_registered', error: '등록되지 않은 계정이에요 — 다시 로그인해 주세요.' };
  return { ok: true, email: r.email, exp: r.exp, access: auth.publicUser(user, Date.now()) };
}
/**
 * 🔐 세션으로 들어온 요청 — 액션 범위(SESSION_SCOPE)를 보고, 서명을 확인하고, **명단을 다시 판정**한 뒤
 *  키로 들어온 요청과 **같은 몸통**(portalAction_)으로 넘긴다. 판정·저장·문구가 두 길에서 달라지지 않게.
 *
 *  거절 순서(중요): ① 표에 없는 액션 → session_scope  ② 서명·만료 → bad_signature/expired
 *                   ③ 명단에 없음 → not_registered     ④ 정지·만료 → blocked/expired (세션이 살아 있어도)
 *                   ⑤ 관리자 전용 범위인데 관리자가 아님 → trial_limited
 *  · 세션 토큰을 돌려주지 않는다(이미 가진 것을 그대로 쓴다) — 세션 연장·재발급은 없다.
 *  · 키가 함께 오면 이 길을 타지 않는다(doPost 가 먼저 가린다) — 키가 있으면 예전 길 그대로다.
 */
function sessionCall_(body) {
  const token = String((body && (body.session || body.session_token)) || '').trim();
  const action = String((body && body.action) || '');
  const scope = SESSION_SCOPE[action] || '';
  if (!scope) {
    return { ok: false, code: 'session_scope',
      error: '이 요청은 구글 로그인으로 열 수 없어요 — 64자 비밀 키가 필요해요.' };
  }
  const auth = gisAuth_(false);
  const r = auth.readSession(token, Date.now());
  if (!r.ok) return { ok: false, code: r.code, error: r.message };
  const d = authRead_();
  const user = d.users[r.email] || null;
  if (!user) return { ok: false, code: 'not_registered', error: '등록되지 않은 계정이에요 — 다시 구글 로그인해 주세요.' };
  const access = auth.publicUser(user, Date.now());
  if (access.status === 'blocked' || access.status === 'expired' || access.allowed !== true) {
    //  정지·만료는 세션 수명과 무관하게 **지금** 막는다(스펙 §9-11). 화면이 안내를 그릴 수 있게 access 를 같이 준다.
    return { ok: false, code: access.status === 'blocked' ? 'blocked' : 'expired', error: access.message, access: access };
  }
  if (scope !== 'me' && access.is_admin !== true) {
    return { ok: false, code: 'trial_limited', access: access,
      error: '아직 열리지 않은 화면이에요 — 관리자 승인 뒤에 쓸 수 있어요.' };
  }
  body.__by = r.email;                     // 액션이 '누가 했는지' 기록할 때만 쓴다(승인자 이메일 — 응답엔 안 나간다)
  //  ⚠️ body.by 는 큐 액션에서 '행위자(비서 id)' 자리라 건드리지 않는다 — 세션 신원은 __by 로만 넘긴다.
  return portalAction_(body);
}
/** 🔐 인증 명단(비밀 키 = 사람만 · 관리자 세션도 이 문으로는 들어온다: SESSION_SCOPE 'admin'). 이메일·상태·남은 날짜 — sub(구글 식별자)는 싣지 않는다. */
function authUsersList(body) {
  const d = authRead_();
  const auth = gisAuth_(false);
  const users = Object.keys(d.users)
    .map(function (k) { return auth.publicUser(d.users[k], Date.now()); })
    .filter(function (u) { return !!u; });
  users.sort(function (a, b) {
    if (a.is_admin !== b.is_admin) return a.is_admin ? -1 : 1;      // 관리자를 맨 위에
    return String(b.created_at).localeCompare(String(a.created_at));  // 최근 가입 순
  });
  const lim = Math.max(1, Math.min(200, Number((body && body.limit) || 100) || 100));
  return { ok: true, at: new Date().toISOString(), rev: d.rev, count: users.length, users: users.slice(0, lim) };
}
/**
 * 🔐 auth_user_set — { email, plan:'active'|'trial'|'blocked', until?, days?, note? }
 *  · active + until(YYYY-MM-DD 또는 ISO) → 그때까지 / until 없음 → 무제한
 *  · trial + days → 지금부터 다시 체험 / blocked → 정지
 */
function authUserSet(body) {
  const email = GisAuth.normEmail(body && body.email);
  if (!email) throw authErr_('bad_request', 'email 을 넣어 주세요.');
  return authLock_(function () {
    const d = authRead_();
    const auth = gisAuth_(false);
    const res = auth.setPlan(d.users[email], {
      plan: body && body.plan, until: body && body.until, days: body && body.days, note: body && body.note,
      by: (body && (body.by || body.__by)) || 'portal'   // 세션으로 승인하면 그 구글 계정을 남긴다('누가 열어 줬나')
    }, Date.now());
    if (!res.ok) throw authErr_(res.code, res.message);
    d.users[email] = res.user;
    authWrite_(d);
    return { ok: true, at: new Date().toISOString(), rev: d.rev, user: auth.publicUser(res.user, Date.now()) };
  });
}
/** 🔐 auth_session_reset — 세션 서명 키 교체. 모든 기기가 다시 구글 로그인한다(명단·권한은 그대로). */
function authSessionReset() {
  PropertiesService.getScriptProperties().setProperty(GIS_PROP_SESSION_SEC, newKey());
  return { ok: true, at: new Date().toISOString(),
    note: '세션 서명 키를 바꿨어요 — 모든 기기가 다시 구글 로그인해야 합니다(등록·권한은 그대로예요).' };
}

// ── 📮 클로드 듀엣 보낼 함 (2026-12-14) ─────────────────────────────
//  레이 님 지시("니가 최종 책임자", "굳이 키 없어도 될거같은데") — 레이 님이 부를 때 시트를 읽는다 — 클로드 듀엣(claude_duet)은 비서 열쇠를 안전하게 둘 곳이 없다.
//  대신 Command Hub 시트의 'Claude_Outbox' 탭에 한 줄을 적으면, 이 함수가 5분마다 읽어 회의실에 source:'claude_duet' 로 올린다.
//  (처음엔 source:'claude' 였는데, #38 부터 'claude' 는 노트북 AI 엔진(@정품클로드) 이름이라 클로드 듀엣 이름으로 바꿨다.)
//  · 대화(chat)만 — 실행 오더·승인 요청은 못 만든다. 받는 곳은 비서 id·all·portal 만.
//  · done 칸에 yes/true → 결과 보고(payload.done:true, 원글을 닫는다).
//  · emoji 칸(👀·🔧·✅·🙅 또는 seen·working·done·na) + reply_to → 그 말에 claude_duet 이름으로 반응. 본문이 없으면 반응만 한다.
//  · 처리한 줄이 있으면 claude_duet 의 '마지막 확인'을 남긴다.
//  · 한 번에 최대 CO_MAX_PER_RUN 줄. 올린 줄은 status=sent(반응만 한 줄은 reacted) + queue_id, 실패한 줄은 status=error + note.
//  · 예전 탭(머리글 7칸)이면 done·emoji 칸을 머리글 끝에 스스로 붙인다.
//  · 시간 트리거는 레이 님이 편집기에서 installClaudeOutboxTrigger() 를 한 번 실행해야 생긴다(Claude 가 켤 수 없다).
const CO_TAB = 'Claude_Outbox';
const CO_HEAD = ['at', 'target', 'prompt', 'reply_to', 'status', 'queue_id', 'note', 'done', 'emoji'];
const CO_HEAD_OPTIONAL = ['done', 'emoji'];
const CO_AS = 'claude_duet';
const CO_MAX_PER_RUN = 10;
const CO_BUSY_KEY = 'claude_outbox_busy';
/** 받는 곳 검사 — 비서 id·all·portal. 이름(@피원)도 id 로 바꿔 받는다. */
function coTargetOf_(v) {
  const raw = String(v == null ? '' : v).trim().replace(/^@/, '');
  if (!raw) return '';
  const low = raw.toLowerCase();
  if (low === 'all' || low === 'portal') return low;
  if (QQ_TARGET_NAMES[raw]) return QQ_TARGET_NAMES[raw];
  return qqIsAiId_(low) ? low : '';
}
/** 한 줄 → 회의실 대화 접수 봉투. 잘못된 줄이면 { error } */
function coEnvelopeOf_(row, ws) {
  const target = coTargetOf_(row.target);
  if (!target) return { error: '받는 곳이 올바르지 않아요' };
  const prompt = String(row.prompt == null ? '' : row.prompt).trim();
  if (!prompt) return { error: '본문이 비었어요' };
  if (prompt.length > QQ_MAX_PROMPT_CHAT) return { error: '본문이 너무 길어요(' + QQ_MAX_PROMPT_CHAT + '자 이내)' };
  const payload = { kind: 'chat', target: target, prompt: prompt };
  const re = String(row.reply_to == null ? '' : row.reply_to).trim();
  if (re) {
    if (!/^Q-[0-9A-Za-z-]{6,40}$/.test(re)) return { error: 'reply_to 모양이 올바르지 않아요' };
    payload.reply_to = re;
  }
  if (coYes_(row.done)) payload.done = true;
  return { body: { type: 'claude_prompt', workspace: ws, source: CO_AS, payload: payload } };
}
/** done 칸 — yes·y·true·1·o·✅ 이면 결과 보고. */
function coYes_(v) {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  return v === true || ['yes', 'y', 'true', '1', 'o', '✅', '예', '네'].indexOf(t) >= 0;
}
/** emoji 칸 → 반응 이모지('' 이면 없음, null 이면 잘못된 값). */
function coEmojiOf_(v) {
  let e = String(v == null ? '' : v).replace(/️/g, '').trim();
  if (!e) return '';
  if (QQ_REACT_ALIAS[e.toLowerCase()]) e = QQ_REACT_ALIAS[e.toLowerCase()];
  return QQ_REACT_EMOJI.indexOf(e) >= 0 ? e : null;
}
/** 탭을 열고(없으면 머리글과 함께 만들고) 머리글 위치를 돌려준다. */
function coOpen_() {
  const id = qqProp_(QS_PROP_SHEET);
  if (!id) throw qqErr_('noconfig', '오더함이 아직 시트에 연결되지 않았어요.');
  const ss = SpreadsheetApp.openById(id);
  let sh = ss.getSheetByName(CO_TAB);
  if (!sh) {
    sh = ss.insertSheet(CO_TAB);
    sh.getRange(1, 1, 1, CO_HEAD.length).setValues([CO_HEAD.slice(0)]);
    sh.setFrozenRows(1);
  }
  const width = Math.max(Number(sh.getLastColumn()) || 0, CO_HEAD.length);
  let head = sh.getRange(1, 1, 1, width).getValues()[0].map(function (v) { return String(v == null ? '' : v).trim(); });
  if (!head.filter(function (v) { return !!v; }).length) {
    sh.getRange(1, 1, 1, CO_HEAD.length).setValues([CO_HEAD.slice(0)]);
    head = CO_HEAD.slice(0);
  }
  // 예전 탭(7칸)이면 done·emoji 칸을 머리글 끝에 붙인다.
  let used = head.length;
  while (used > 0 && !head[used - 1]) used--;
  const add = CO_HEAD_OPTIONAL.filter(function (k) { return head.indexOf(k) < 0; });
  if (add.length) {
    sh.getRange(1, used + 1, 1, add.length).setValues([add]);
    head = head.slice(0, used).concat(add);
  }
  const col = {};
  CO_HEAD.forEach(function (k) { col[k] = head.indexOf(k); });
  if (col.target < 0 || col.prompt < 0 || col.status < 0) throw qqErr_('schema', CO_TAB + ' 탭 머리글이 달라요.');
  return { sh: sh, col: col, width: Math.max(width, head.length) };
}
/** ⏱ 5분 트리거가 부른다 — 새 줄을 회의실에 올린다. 결과 요약을 돌려준다(편집기에서 직접 실행해도 된다). */
function claudeOutboxPump() {
  const cache = CacheService.getScriptCache();
  if (cache.get(CO_BUSY_KEY)) return { ok: true, skipped: 'busy' };
  cache.put(CO_BUSY_KEY, '1', 240);
  const res = { ok: true, sent: [], errors: [] };
  try {
    const box = coOpen_();
    const last = Number(box.sh.getLastRow()) || 0;
    if (last < 2) return res;
    const vals = box.sh.getRange(2, 1, last - 1, box.width).getValues();
    const ws = qqWorkspaces_()[0] || '';
    let done = 0;
    for (let i = 0; i < vals.length && done < CO_MAX_PER_RUN; i++) {
      const v = vals[i];
      const pick = function (k) { return box.col[k] >= 0 ? v[box.col[k]] : ''; };
      while (v.length < box.width) v.push('');
      if (String(pick('status') || '').trim()) continue;
      const hasMsg = !!String(pick('prompt') || '').trim();
      const emoRaw = String(pick('emoji') || '').trim();
      if (!String(pick('target') || '').trim() && !hasMsg && !emoRaw) continue;
      const rowNo = i + 2;
      let status = 'error', qid = '', note = '';
      const emoji = coEmojiOf_(emoRaw);
      const re = String(pick('reply_to') || '').trim();
      if (emoji === null) note = 'emoji 는 ' + QQ_REACT_EMOJI.join(' ') + ' 중 하나여야 해요';
      else if (emoji && !/^Q-[0-9A-Za-z-]{6,40}$/.test(re)) note = '반응하려면 reply_to 에 그 말 id 가 있어야 해요';
      else {
        try {
          if (emoji) {
            queueReact({ id: re, emoji: emoji, as: CO_AS });
            status = 'reacted'; qid = re;
          }
          if (hasMsg || !emoji) {
            const env = coEnvelopeOf_({ target: pick('target'), prompt: pick('prompt'), reply_to: re, done: pick('done') }, ws);
            if (env.error) { status = 'error'; note = (emoji ? '반응은 했어요 · ' : '') + env.error; }
            else {
              const r = queueEnqueue(env.body);
              if (r && r.ok === false) { status = 'error'; note = clip(String(r.note || r.code || '접수 안 됨'), 120); }
              else { qid = String((r && (r.id || (r.item && r.item.id))) || ''); status = 'sent'; }
            }
          }
        } catch (e) { status = 'error'; note = clip(String((e && e.message) || e), 120); }
      }
      // 줄 전체를 한 번에 되쓴다(칸 위치가 어디든 같은 줄 안에서만 바뀐다).
      v[box.col.status] = status;
      if (box.col.queue_id >= 0) v[box.col.queue_id] = qid;
      if (box.col.note >= 0) v[box.col.note] = note;
      box.sh.getRange(rowNo, 1, 1, box.width).setValues([v]);
      if (status === 'sent') res.sent.push(qid);
      else if (status === 'reacted') (res.reacted = res.reacted || []).push(qid);
      else res.errors.push({ row: rowNo, note: note });
      done++;
    }
    if (done) qqCheckMark_(CO_AS);   // 처리한 줄이 있으면 클로드 듀엣의 '마지막 확인'
  } finally {
    cache.remove(CO_BUSY_KEY);
  }
  return res;
}
/** 레이 님이 편집기에서 한 번 실행 — 탭을 만들고 5분 트리거를 건다(두 번 실행해도 트리거는 하나). */
function installClaudeOutboxTrigger() {
  coOpen_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'claudeOutboxPump') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('claudeOutboxPump').timeBased().everyMinutes(5).create();
  Logger.log('클로드 듀엣 보낼 함 연결 완료 — ' + CO_TAB + ' 탭을 5분마다 읽어 회의실에 올려요.');
}
/** 끄기 — 트리거만 지운다(탭과 기록은 그대로). */
function removeClaudeOutboxTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'claudeOutboxPump') ScriptApp.deleteTrigger(t);
  });
  Logger.log('Claude 보낼 함 트리거를 껐어요.');
}

// ── ☀️ 하루 두 번 한 장 보고 (2026-12-14 지휘 구조 확정, 레이 님 지시) ──────────
//  08:00·22:00 KST 시간 트리거가 dailyBriefPost_() 를 부른다:
//   ① queue_brief 로 초안을 만든다 — 끝난 일+링크 / 고르실 것(needs_decision) / 닫을까요?(48시간) 세 칸.
//   ② 초안을 portal(레이 님) 앞으로 올린다 — 듀엣 앞으로는 보내지 않는다(2-1절).
//   ③ 피원(pi1) 받은편지함에도 넣는다 — 피원이 '플래너북 정리본' 링크를 붙여 답장한다(3절 정리본 규칙).
//  · 작성자는 피원(dailyBrief는 서버가 만들지만 보고는 피원 이름으로 — 레이 님 확정 19:10).
//  · 2-0절 확정: **자동으로 되는 것은 더하지 않는다** — 트리거는 레이 님이 편집기에서
//    installDailyBriefTrigger() 를 한 번 실행할 때만 생긴다(켜기 전엔 아무 것도 올라오지 않는다).
//  · notice:true 라 받는 비서의 일감으로 안 세고, 접수 순간 전달 완료로 닫히지도 않는다(portal 앞 notice).
const DB_HOURS = [8, 22];              // KST 시각(시 단위) — 08:00 · 22:00
const DB_MARK_KEY = 'daily_brief_mark_v1';   // 마지막에 올린 (일, 시) — 같은 시각에 두 번 올리지 않는다
const DB_BUSY_KEY = 'daily_brief_busy';
/** 하루 보고 본문 한 장을 만든다 — queue_brief 의 순수 가공(테스트가 이 함수를 검증한다). */
function dailyBriefText_(brief, nowMs) {
  const h = new Date((nowMs || Date.now()) + 9 * 3600000).getUTCHours();
  const label = h < 12 ? '아침' : '저녁';
  const agents = (brief && brief.agents) || [];
  const doneRows = [];
  const closing = (brief && brief.closing) || [];
  // 끝난 일 — 오늘 처리한 일(원글 기준, handled_today)을 비서별로 한 줄. 근거가 없으면 지어내지 않는다.
  agents.forEach(function (a) {
    const n = Number(a.handled_today) || 0;
    if (n <= 0) return;
    doneRows.push('· ' + (a.name || a.id) + ' ' + n + '건');
  });
  const lines = [];
  lines.push('[하루 보고 · ' + label + '] 작성자: 피원');
  lines.push('');
  lines.push('1. 끝난 일');
  lines.push(doneRows.length ? doneRows.join('\n') : '· 오늘 끝난 일 없음');
  lines.push('');
  lines.push('2. 고르실 것');
  const appr = (brief && brief.approvals) || [];
  if (appr.length) {
    appr.slice(0, 8).forEach(function (x) {
      lines.push('· ' + String(x.title || '(제목 없음)').slice(0, 40) + ' — ' + String(x.by || '') +
        (x.risk ? ' · 위험:' + x.risk : ''));
    });
    lines.push('→ 포털 🔔 승인함에서 결정해 주세요.');
  } else {
    lines.push('· 없음');
  }
  lines.push('');
  lines.push('3. 밀린 것(닫을까요?)');
  lines.push(closing.length ? closing.map(function (c) {
    return '· ' + (c.id || '') + ' → ' + (c.to || '') + ' ' + (Number(c.age_h) || 0) + '시간째 · ' + clip(String(c.text || ''), 50);
  }).join('\n') : '· 없음');
  lines.push('');
  lines.push('(플래너북 정리본은 피원이 별도 답장으로 링크를 붙입니다.)');
  return lines.join('\n');
}
/** ⏰ 하루 두 번 트리거가 부른다 — 편집기에서 직접 실행해도 된다(시험용).
 *  주의(2026-12-20): 시간 트리거는 첫 인자로 '이벤트 객체'를 넘긴다. 예전에는 그 객체가 force 로 읽혀
 *  시각·중복 검사를 건너뛰고 트리거가 돌 때마다(매시, 트리거 2개라 한 시간에 두 번) 보고가 올라갔다.
 *  그래서 force 는 정확히 true 일 때만 인정한다. nowMsOpt 는 테스트용 시각. */
function dailyBriefPost_(force, nowMsOpt) {
  const forced = force === true;
  const cache = CacheService.getScriptCache();
  if (cache.get(DB_BUSY_KEY)) return { ok: true, skipped: 'busy' };
  cache.put(DB_BUSY_KEY, '1', 120);
  try {
    const nowMs = typeof nowMsOpt === 'number' ? nowMsOpt : Date.now();
    const kst = new Date(nowMs + 9 * 3600000);
    const h = kst.getUTCHours();
    if (!forced && DB_HOURS.indexOf(h) < 0) return { ok: true, skipped: 'not_time' };
    const markKey = qqResetMs_(nowMs) + ':' + (h < 12 ? 'am' : 'pm');
    const prev = String(cache.get(DB_MARK_KEY) || '');
    if (!forced && prev === markKey) return { ok: true, skipped: 'already' };
    const brief = queueBrief({});
    // 고르실 것 — 승인함(실행 승인 대기 + 승인 요청 + 비서 요청 감지)을 한 번 읽어 제목만 실는다.
    try { brief.approvals = (approvalList({}).items || []).filter(function (x) { return !x.held; })
      .map(function (x) { return { id: x.id, title: (x.approval && x.approval.title) || '', by: x.source || '', risk: (x.approval && x.approval.risk) || '' }; }); }
    catch (e) { brief.approvals = []; }
    const text = dailyBriefText_(brief, nowMs);
    const ws = qqWorkspaces_()[0] || '';
    const res = { ok: true, portal: '', pi1: '' };
    // ① portal(레이 님) 앞 — notice 라 일감으로 안 세고, 접수 순간 전달 완료로 닫힌다.
    try {
      const r = queueEnqueue({ type: 'claude_prompt', workspace: ws, source: 'portal',
        payload: { kind: 'chat', target: 'portal', notice: true, prompt: text } });
      res.portal = String((r && (r.id || (r.item && r.item.id))) || '');
    } catch (e) { res.portal_error = clip(String((e && e.message) || e), 120); }
    // ② 피원(pi1) 받은편지함 — 피원이 플래너북 정리본 링크를 붙여 답장한다.
    try {
      const r2 = queueEnqueue({ type: 'claude_prompt', workspace: ws, source: 'portal',
        payload: { kind: 'chat', target: 'pi1', notice: true, prompt: '[하루 보고 초안] 아래를 portal 앞으로 이미 올렸어요 — ' +
          '플래너북 정리본 링크를 붙여 답장해 주세요.\n\n' + text } });
      res.pi1 = String((r2 && (r2.id || (r2.item && r2.item.id))) || '');
    } catch (e) { res.pi1_error = clip(String((e && e.message) || e), 120); }
    cache.put(DB_MARK_KEY, markKey, 21600);
    return res;
  } finally {
    cache.remove(DB_BUSY_KEY);
  }
}
/** 레이 님이 편집기에서 한 번 실행 — 08:00·22:00 시간 트리거를 건다(두 번 실행해도 트리거는 하나). */
function installDailyBriefTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyBriefPost_') ScriptApp.deleteTrigger(t);
  });
  // 매시 한 번 확인하는 트리거 하나면 된다(예전에는 DB_HOURS 개수만큼 두 개를 만들어 한 시간에 두 번 돌았다).
  ScriptApp.newTrigger('dailyBriefPost_').timeBased().everyHours(1).create();
  Logger.log('하루 두 번 보고 연결 완료 — 08:00·22:00 에 dailyBriefPost_ 가 portal·피원 앞으로 올려요. (트리거는 매시 확인, 보고는 8시·22시에만)');
}
/** 끄기 — 트리거만 지운다. */
function removeDailyBriefTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyBriefPost_') ScriptApp.deleteTrigger(t);
  });
  Logger.log('하루 두 번 보고 트리거를 껐어요.');
}
