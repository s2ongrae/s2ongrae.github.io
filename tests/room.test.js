// 💬 AI 비서 회의실(room/) — 전용 PWA 정적 검사 + 핵심 로직 테스트
//  · 매니페스트·아이콘·Service Worker·화면 뼈대가 실제로 홈 화면 앱이 되게 갖춰졌는지
//  · app.js 의 <ROOM_CORE> 순수 로직(멘션·발신자·대상·답장 주체·마크다운)을 뽑아 검증
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), ROOM = path.join(ROOT, 'room');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const read = p => fs.readFileSync(p, 'utf8');

function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  if (buf.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

const html = read(path.join(ROOM, 'index.html'));
const js = read(path.join(ROOM, 'app.js'));
const css = read(path.join(ROOM, 'app.css'));
const sw = read(path.join(ROOM, 'sw.js'));

console.log('A) room/ 파일 구성');
{
  ['index.html', 'app.js', 'app.css', 'manifest.webmanifest', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png']
    .forEach(f => ok(fs.existsSync(path.join(ROOM, f)), f + ' 가 있음'));
  // 2026-11-26 사용자 지시 — 자기 호칭은 '레이 님'. 화면 소스에 옛 호칭이 다시 들어오면 여기서 잡는다.
  ok(!/성래/.test(js) && !/성래/.test(html) && !/성래/.test(css),
    'room/ 화면에 옛 호칭(성래)이 남아 있지 않다 — 자기 표시는 레이 님');
}

console.log('B) manifest.webmanifest — 홈 화면에서 단독 앱으로 열림');
{
  let man = null;
  try { man = JSON.parse(read(path.join(ROOM, 'manifest.webmanifest'))); } catch (e) { ok(false, 'JSON 으로 읽힘: ' + e.message); }
  if (man) {
    ok(man.name === 'AI 비서 회의실', 'name = AI 비서 회의실');
    ok(man.short_name === 'AI 회의실', 'short_name = AI 회의실 (홈 라벨이 잘리지 않게)');
    ok(man.id === '/room/', 'id = /room/ — 설치된 앱의 정체성(포털 앱의 / 와 다른 값이어야 한다)');
    ok(man.start_url === '/room/', 'start_url = /room/');
    ok(man.scope === '/room/', 'scope = /room/');
    ok(man.display === 'standalone', 'display = standalone (주소창 없이)');
    ok(man.lang === 'ko', 'lang = ko');
    ok(/^#[0-9A-Fa-f]{6}$/.test(man.background_color), 'background_color #RRGGBB');
    ok(/^#[0-9A-Fa-f]{6}$/.test(man.theme_color), 'theme_color #RRGGBB');
    ok(Array.isArray(man.icons) && man.icons.length === 2, 'icons 2개(192·512)');
    for (const want of [192, 512]) {
      const e = (man.icons || []).find(i => String(i.sizes).split(/\s+/).includes(`${want}x${want}`));
      ok(!!e, `${want}px 항목 있음`);
      if (!e) continue;
      ok(e.src === `icons/icon-${want}.png`, `${want}px src = icons/icon-${want}.png`);
      ok(e.type === 'image/png', `${want}px type = image/png`);
      ok(/maskable/.test(e.purpose || ''), `${want}px purpose 에 maskable (안드로이드가 잘라도 안전)`);
      const f = path.join(ROOM, e.src);
      ok(fs.existsSync(f), `${e.src} 파일 있음`);
      if (fs.existsSync(f)) {
        const s = pngSize(f);
        ok(!!s, `${e.src} 가 진짜 PNG`);
        if (s) ok(s.w === want && s.h === want, `${e.src} 실제 ${s.w}x${s.h}`);
        ok(fs.statSync(f).size < 200 * 1024, `${e.src} 크기 ${Math.round(fs.statSync(f).size / 1024)}KB < 200KB`);
      }
    }
    ok(man.start_url.indexOf('/room/') === 0 && man.scope.indexOf('/room/') === 0, 'start_url·scope 가 /room/ 안 — 포털과 안 섞임');
  }
}

console.log('C) index.html — 전용 앱 뼈대(head·머리말·타임라인·입력바·서랍)');
{
  const head = (html.match(/<head>([\s\S]*?)<\/head>/) || [, ''])[1];
  ok(/<link[^>]+rel="manifest"[^>]+href="manifest\.webmanifest"/.test(head), 'link rel=manifest');
  ok(/<link[^>]+rel="icon"[^>]+href="icons\/icon-192\.png"/.test(head), 'link rel=icon');
  ok(/<link[^>]+rel="apple-touch-icon"[^>]+href="icons\/icon-192\.png"/.test(head), 'apple-touch-icon');
  ok(/<meta[^>]+name="theme-color"[^>]+content="#[0-9A-Fa-f]{6}"/.test(head), 'meta theme-color');
  ok(/<meta[^>]+name="mobile-web-app-capable"[^>]+content="yes"/.test(head), 'meta mobile-web-app-capable');
  ok(/<meta[^>]+name="viewport"[^>]+width=device-width/.test(head), 'viewport width=device-width');
  ok(/<script src="app\.js(\?v=\d+)?" defer><\/script>/.test(html), 'app.js 를 defer 로 불러옴(버전 쿼리 허용)');
  ok(/<link rel="stylesheet" href="app\.css(\?v=\d+)?">/.test(html), 'app.css 를 불러옴(버전 쿼리 허용)');
  ok(/app\.js\?v=\d+/.test(html) && /app\.css\?v=\d+/.test(html), 'asset 주소에 버전 — GitHub Pages 10분 캐시에 예전 코드가 남지 않게');
  ok(/<html lang="ko">/.test(html), 'html lang=ko');
  ok(/AI 비서 회의실/.test(html), '방 제목 AI 비서 회의실');
  ['ppl', 'feed', 'inp', 'send', 'chips', 'drawer', 'refresh', 'strip', 'sheet', 'toast', 'jump']
    .forEach(id => ok(new RegExp(`id="${id}"`).test(html), `#${id} 요소 있음`));
  ok(/aria-modal="true"/.test(html), '서랍은 aria-modal');
  ok(!/onclick=/.test(html), '인라인 onclick 없음 — 동작은 app.js 가 붙임(escape 사고 방지)');
  // 포털의 다른 메뉴가 새어 들어오면 안 됨 (전용 앱)
  ['가계부', '보험관리툴', '사전진단툴', 'content-hub', '스마트스토어'].forEach(w =>
    ok(html.indexOf(w) < 0, `포털 메뉴 "${w}" 없음 — 오직 회의실`));
  ok(!/serviceWorker/.test(html), 'index.html 안에서 직접 등록하지 않음(app.js 가 함)');
  ok(css.indexOf('--mine') > -1 && css.indexOf('@media (prefers-color-scheme: dark)') > -1, '카톡형 색·다크모드 규칙');
  ok(/env\(safe-area-inset-bottom/.test(css), '아이폰 홈바 여백(safe-area-inset-bottom)');
  ok(/@media \(min-width:921px\)/.test(css), 'PC 넓은 화면 반응형 규칙');
}

console.log('D) sw.js — 설치 요건 + 네트워크 우선(예전 화면 방지)');
{
  ok(/self\.addEventListener\('install'/.test(sw), 'install 이벤트');
  ok(/self\.addEventListener\('activate'/.test(sw), 'activate 이벤트');
  ok(/self\.addEventListener\('fetch'/.test(sw), 'fetch 이벤트(설치 요건)');
  ok(/caches\.delete/.test(sw), '옛 캐시 정리');
  ok(/req\.method !== 'GET'/.test(sw), 'POST(오더 접수)는 건드리지 않음');
  ok(/url\.origin !== self\.location\.origin/.test(sw), '바깥 주소(Apps Script)는 통과');
  ok(/const res = await fetch\(req\)/.test(sw) || /await fetch\(req, \{cache: 'no-store'\}\)/.test(sw), '네트워크 먼저(no-store)');
  ok(/cache: 'no-store'/.test(sw), '브라우저 HTTP 캐시(GitHub Pages 10분)를 건너뜀', );
  ok(/cache\.put/.test(sw), '받은 것은 캐시에 남김');
  ok(/caches\.open\(ROOM_VER\)/.test(sw), '버전 붙은 캐시 이름');
}

console.log('E) app.js 문법·정의 안 된 이름');
{
  const tmp = path.join(__dirname, '.build', 'room_app.js');
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, js);
  const syn = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
  ok(syn.status === 0, 'node --check: ' + (syn.status === 0 ? '✅' : syn.stderr.split('\n').slice(0, 3).join(' ')));
  let ESLint = null;
  try { ESLint = require('eslint').ESLint; } catch (e) { /* eslint 없으면 건너뜀 */ }
  if (ESLint) {
    const globals = require('globals');
    const eslint = new ESLint({
      overrideConfigFile: true,
      overrideConfig: {
        languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: Object.assign({}, globals.browser, globals.serviceworker) },
        rules: { 'no-undef': 'error', 'no-redeclare': 'error', 'no-dupe-keys': 'error' }
      }
    });
    eslint.lintText(js, { filePath: tmp }).then(([res]) => {
      const errs = res.messages.filter(m => m.severity === 2);
      ok(errs.length === 0, 'no-undef: ' + (errs.length ? errs.slice(0, 6).map(m => `줄 ${m.line} ${m.message}`).join(' / ') : '없음'));
      finish();
    }).catch(e => { ok(false, 'eslint 실행 실패: ' + e.message); finish(); });
  } else {
    finish();
  }
}

/* ── 순수 로직 ───────────────────────────────────────────── */
function coreTests() {
  const m = js.match(/\/\/ <ROOM_CORE>([\s\S]*?)\/\/ <\/ROOM_CORE>/);
  ok(!!m, '<ROOM_CORE> 구간 표시가 있음');
  if (!m) return;
  const names = ['ROOM_AGENTS', 'ROOM_CHIPS', 'ROOM_ALIASES', 'ROOM_ENGINE_TARGETS', 'roomEngineTarget', 'roomTargetView', 'roomAgentById', 'roomMentionMap', 'roomTargetFromText',
    'ROOM_ROLE_CHIPS', 'ROOM_ROLE_MAP', 'ROOM_CHIPS_VISIBLE', 'ROOM_CHIPS_MORE',
    'roomSenderKey', 'roomIsMine', 'roomTargetKey', 'roomTargetLabel', 'roomReplyKey', 'roomReplyWhoKey', 'roomReplyTargetOf',
    'roomNeedsWorker', 'roomIsPlainReply', 'roomShowReply', 'roomMsgText', 'roomStatus', 'roomWhen', 'roomDay',
    'roomAgo', 'roomUseState', 'roomMd', 'roomLinks', 'roomWsPick', 'roomWsName', 'roomJosa', 'roomLastActivity', 'roomOnlineCount', 'esc',
    'ROOM_USE_TXT', 'ROOM_USE_ALIVE_MIN', 'roomResetOf', 'roomCycleStart', 'roomUseFresh', 'roomResetAt', 'roomResetText',
    'roomSignalOf', 'roomSignalsFrom', 'roomSignalMin', 'roomSignalLive', 'roomMergeActivitySignals', 'roomStateOf', 'roomUseView', 'roomUseSummary',
    'ROOM_LIVE_ST', 'ROOM_LIVE_CLS', 'ROOM_LIVE_RANK', 'ROOM_ACT_TXT', 'ROOM_ACT_WAIT_MIN',
    'roomLiveOwner', 'roomLiveItems', 'roomLiveSince', 'roomLiveWhat', 'roomDur', 'roomAgentAct', 'roomActCounts',
    'ROOM_MARKS', 'roomMarkInfo', 'roomMark', 'roomMentionHtml', 'roomCollabHit',
    'roomReplyToId', 'roomFinished', 'roomWantsReport', 'roomChildren', 'roomReportOf', 'roomHasResult',
    'roomReportState', 'roomLateMin', 'roomReportChip', 'roomThreadRoot', 'roomThreadItems', 'roomThreadCount',
    'roomQuoteText', 'roomShort', 'roomQuoteAuthor', 'roomSearchHit', 'roomAgentHit', 'roomVisible',
    'ROOM_REP', 'ROOM_LATE_MIN', 'ROOM_REPORT_MIN',
    'ROOM_RX_RANK', 'ROOM_RX_TXT', 'ROOM_RX_CLS', 'roomReactTop', 'roomReactHtml', 'roomIsChat', 'roomApprovalChip', 'roomApprovalBanner',
    'ROOM_FILE_MAX', 'ROOM_FILE_BYTES', 'ROOM_FILE_MIME', 'roomFileSize', 'roomFileIcon', 'roomFileWhy', 'roomFilesHtml',
    'ROOM_REPORT_MAX', 'roomReportUrl', 'roomReportLinksHtml',
    'roomUnescapeNl', 'roomNotifyIds', 'roomNotifyHtml',
    'roomIsNotice', 'roomIsAutoWarn', 'roomIsWatch', 'roomIsMyThing',
    'ROOM_DM_DONE_MAX', 'roomDmValid', 'roomDmTitle', 'roomDmVisible', 'roomDmWork', 'roomDmShort',
    'ROOM_HIDE', 'roomHidden',
    'roomSendTarget', 'roomDmLiveCount', 'roomThreadList', 'ROOM_STATUS', 'ROOM_LONG_CHARS', 'ROOM_LONG_LINES', 'roomIsLong', 'roomBoardModel', 'roomKpiSummary', 'roomPriorityItems', 'roomDetailModel', 'roomSafeUrl', 'roomSafeMime',
    'ROOM_TRACKS', 'roomTrackOf', 'roomCycleLabel', 'roomAuthLabels', 'roomGroupedAgents'];
  const mod = { exports: {} };
  try {
    new Function('module', 'exports', m[1] + '\nmodule.exports = {' + names.join(',') + '};')(mod, mod.exports);
  } catch (e) { ok(false, '순수 구간을 불러오지 못함: ' + e.message); return; }
  const C = mod.exports;
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  console.log('F) 편대 14명 · 멘션 칩 17개');
  ok(C.ROOM_AGENTS.length === 14, '편대 14명');
  ok(eq(C.ROOM_AGENTS.map(a => a.id), ['pi1', 'pi2', 'notebook', 'cue', 'cue2', 'vooy', 'vooy2', 'keyring', 'muse', 'muse2', 'claude_duet', 'gemini_agent', 'gemini2', 'bird']), '편대 순서·id');
  ok(eq(C.ROOM_AGENTS.map(a => a.name), ['피원', '피투', '노트북', '큐', '큐투', '부이', '뷔투', '키링', '뮤원', '뮤투', '듀엣', '안티', '제미니', '버드']), '편대 호칭(큐투·뷔투·뮤원·뮤투·듀엣·안티·제미니·버드 — 2026-12-17 키투 제거)');
  ok(eq(C.ROOM_CHIPS, ['@전체', '@피원', '@피투', '@노트북', '@노트북제미나이', '@정품클로드', '@큐', '@큐투', '@부이', '@뷔투', '@키링', '@뮤원', '@뮤투', '@듀엣', '@안티', '@제미니', '@버드']), '멘션 칩 17개·순서(노트북 뒤에 엔진 이름, 비서 듀엣·안티·제미니·버드는 맨 뒤 — 2026-12-16)');
  // 2026-12-14 지휘 구조 확정 — 역할 칩 5개가 개인 칩 앞에 오고, 개인 칩은 「더 보기」 뒤로 접힌다
  ok(eq(C.ROOM_ROLE_CHIPS, ['@총괄보조', '@조사', '@비교문서', '@생활', '@홍보']), '역할 칩 5개·순서');
  ok(eq(C.ROOM_ROLE_MAP['@총괄보조'], ['pi1', 'pi2']) && eq(C.ROOM_ROLE_MAP['@조사'], ['cue', 'cue2']) && eq(C.ROOM_ROLE_MAP['@비교문서'], ['vooy', 'vooy2']) && eq(C.ROOM_ROLE_MAP['@생활'], ['keyring']) && eq(C.ROOM_ROLE_MAP['@홍보'], ['muse', 'muse2']), '역할 칩 → 두 계정 짝');
  ok(C.ROOM_CHIPS_VISIBLE === 6 && C.ROOM_CHIPS_MORE === '더 보기', '개인 칩 접기 — 처음 6개, 더 보기 문구');
  ok(C.roomTargetFromText('@조사 이거 봐줘') === '조사' && C.roomTargetFromText('@총괄보조 정리해') === '총괄보조' && C.roomTargetFromText('@홍보 올려줘') === '홍보', '글로 적은 역할 칩도 역할 이름으로(서버가 두 계정 중 한가한 쪽에 배정)');
  // 2026-12-06 통합 비서실 1단계 — 엔진 이름(@노트북제미나이·@정품클로드)은 편대가 아니라 엔진 대상이다
  ok(eq(C.ROOM_ENGINE_TARGETS.map(t => t.id), ['gemini', 'claude']), '엔진 대상 2개(gemini·claude)');
  ok(C.ROOM_ENGINE_TARGETS.every(t => t.engine === (t.id === 'gemini' ? 'agy' : 'claude')), '이름 → 엔진 고정(gemini→agy · claude→claude)');
  ok(C.roomEngineTarget('gemini').label === '@노트북제미나이' && C.roomEngineTarget('CLAUDE').label === '@정품클로드' && C.roomEngineTarget('notebook') === null, '엔진 대상 판정(대소문자·남의 이름)');
  ok(C.roomEngineTarget('claude_duet') === null && C.roomEngineTarget('gemini_agent') === null && C.roomEngineTarget('gemini2') === null, 'claude_duet·gemini_agent·gemini2 는 엔진 대상이 아니다');
  // 2026-12-13 A-5(회의실 정비안) — 시험·게이트웨이 계정은 말 걸기 버튼·현황판에서 숨긴다(데이터는 남는다)
  ok(eq(C.ROOM_HIDE, ['audit', 'zztest', 'freellmapi']), '숨김 목록 = audit·zztest·freellmapi');
  ok(C.roomHidden('audit') && C.roomHidden('ZZTEST') && C.roomHidden('freellmapi') && !C.roomHidden('cue') && !C.roomHidden(''), '숨김 판정(대소문자·빈 값)');
  ok(C.roomTargetLabel('gemini').label === '@노트북제미나이' && C.roomTargetLabel('claude').label === '@정품클로드' && C.roomTargetLabel('claude_duet').label === '@듀엣' && C.roomTargetLabel('gemini2').label === '@제미니' && C.roomTargetLabel('gemini_agent').label === '@안티' && C.roomTargetLabel('bird').label === '@버드', '대상 라벨 — 엔진은 @노트북제미나이·@정품클로드, 비서는 @듀엣·@제미니·@안티·@버드');
  ok(C.roomTargetKey({target: 'gemini'}) === 'notebook' && C.roomNeedsWorker({target: 'gemini', kind: 'chat', source: 'portal'}) === true, '엔진 대상 대화는 노트북이 집는다');
  ok(C.roomTargetView({target: 'gemini'}) === 'gemini' && C.roomTargetView({target: 'cue'}) === 'cue' && C.roomTargetView({}) === 'notebook', '말풍선 표시 — 엔진 이름 그대로, 나머지는 예전 그대로');
  ok(C.roomTargetFromText('@노트북제미나이 맹점 3개') === 'gemini' && C.roomTargetFromText('@제미나이 맹점 3개') === 'gemini' && C.roomTargetFromText('@정품클로드 PR 봐') === 'claude', '글로 적은 @노트북제미나이·@제미나이·@정품클로드도 그 엔진 앞으로');
  // 2026-12-15 대표 확인 — @클로드 별칭 제거(플래너북 프로젝트 Claude·엔진과 헷갈리지 않게). @듀엣·@클로드듀엣만 claude_duet.
  ok(C.roomTargetFromText('@듀엣 오더 나눠줘') === 'claude_duet' && C.roomTargetFromText('@클로드듀엣 봐') === 'claude_duet', '글로 적은 @듀엣·@클로드듀엣은 새 비서 앞으로');
  ok(C.roomTargetFromText('@클로드 부탁해') !== 'claude_duet', '@클로드 는 더 이상 비서(claude_duet)로 풀리지 않는다(별칭 제거)');
  ok(C.roomTargetFromText('@제미니 리서치해줘') === 'gemini2' && C.roomTargetFromText('@안티 UI 봐줘') === 'gemini_agent' && C.roomTargetFromText('@안티그래비티 SPEC 써줘') === 'gemini_agent', '글로 적은 @제미니는 gemini2 · @안티·@안티그래비티는 gemini_agent 앞으로');
  ok(C.roomTargetFromText('@버드 네이버 쇼핑 비교해줘') === 'bird' && C.roomTargetFromText('@bird 플레이스 조회') === 'bird', '글로 적은 @버드·@bird 는 bird 앞으로');
  ok(C.roomCycleLabel('15m(drive)') === '🐦 드라이브 15분', '버드 주기 라벨 = 드라이브 15분');
  ok(C.ROOM_AGENTS.every(a => a.duty && a.icon), '모두 역할 한 줄·이모지가 있음');

  console.log('G) @멘션 → 대상 (긴 이름 우선 · 조사 허용 · 옛 부름)');
  ok(C.roomTargetFromText('@큐투 웹훅 확인') === 'cue2', '@큐투 → cue2 ( = @큐 로 새지 않음)');
  ok(C.roomTargetFromText('@큐 확인해줘') === 'cue', '@큐 → cue');
  ok(C.roomTargetFromText('@큐2 봐줘') === 'cue2', '@큐2(옛 부름) → cue2');
  ok(C.roomTargetFromText('@부이2 정리') === 'vooy2', '@부이2 → vooy2');
  ok(C.roomTargetFromText('@뮤투 예약') === 'muse2', '@뮤투 → muse2');
  ok(C.roomTargetFromText('@뮤원 예약 확인') === 'muse', '@뮤원 → muse');
  ok(C.roomTargetFromText('@뮤즈 예약 확인') === 'muse', '@뮤즈(옛 부름) → muse');
  ok(C.roomTargetFromText('@muse booking') === 'muse', '@muse(영문 id) → muse');
  ok(C.roomTargetFromText('@뮤즈님 봐줘') === 'muse', '@뮤즈님(조사 붙음) → muse');
  ok(C.roomTargetFromText('@뮤투 예약 확인') === 'muse2', '@뮤투 → muse2 ( = @뮤원 으로 새지 않는다)');
  ok(C.roomTargetFromText('@뮤즈투 봐줘') === 'muse2', '@뮤즈투(옛 부름) → muse2');
  ok(C.roomTargetFromText('@muse2 booking') === 'muse2', '@muse2(영문 id) → muse2');
  // 2026-12-17 — 명단에서 뺀 키투(keyring2)는 새 글·멘션 대상이 아니지만, 옛 기록은 키투로 남는다(레이 님 말로 뒤바뀌지 않는다)
  ok(C.roomTargetFromText('@키투 예약') === '' && C.roomMentionMap()['@키투'] === undefined, '뺀 비서(@키투)는 새 멘션 대상이 아니다');
  ok(C.roomSenderKey({source: 'keyring2'}) === 'keyring2' && C.roomIsMine({source: 'keyring2'}) === false, '옛 키투 말은 지금도 왼쪽(비서) 말 — 레이 님 말로 뒤바뀌지 않는다');
  ok(C.roomTargetLabel('keyring2').label === '@키투' && C.roomMarkInfo('keyring2').c === 'mk-key2', '옛 대상·마크 표시도 @키투 그대로');
  ok(C.roomTargetFromText('@전체 모여라') === 'all', '@전체 → all');
  ok(C.roomTargetFromText('안녕 @피원님') === 'pi1', '@피원님(조사 붙음) → pi1');
  ok(C.roomTargetFromText('@노트북 이거 봐') === 'notebook', '@노트북 → notebook');
  ok(C.roomTargetFromText('@cue 한 줄만') === 'cue', '@cue(영문 id) → cue');
  ok(C.roomTargetFromText('멘션 없이 그냥 말') === '', '멘션 없으면 빈 값(기본 @노트북)');

  console.log('G-1) 협업 필요 줄 — @ 없이 적은 이름도 칩 (2026-11-26)');
  const cm = C.roomMentionHtml('4. 협업 필요: 노트북(빌드), 키링(예약)');
  ok(/w-nb[^>]*>노트북<\/b>/.test(cm), '협업 줄의 노트북이 칩이 된다');
  ok(/w-key[^>]*>키링<\/b>/.test(cm), '협업 줄의 키링도 칩이 된다(계열 색)');
  ok(C.roomMentionHtml('4. 협업 필요: 없음').indexOf('<b') < 0, "'없음' 은 칩 없음");
  ok(C.roomMentionHtml('4. 협업 필요: 큐레이션').indexOf('<b') < 0, "'큐레이션' 의 '큐' 는 칩이 아니다");
  ok(C.roomMentionHtml('4. 협업 필요: 피투에게').indexOf('w-pi2') >= 0, '조사(에게)가 붙어도 칩');
  ok(C.roomMentionHtml('협업 필요 없이 진행').indexOf('<b') < 0, '콜론이 없으면 협업 줄이 아니다');
  ok(C.roomCollabHit('큐레이션', 0, 1) === false && C.roomCollabHit('노트북(빌드)', 0, 3) === true, '앞뒤 경계 판정');

  console.log('G-1b) 🤝 답장의 스레드 참여자 칩 — notify (2026-12-03 · 2026-12-08)');
  const ntf = C.roomNotifyHtml({id: 'Q-2', reply_to: 'Q-1', notify: ['vooy']});
  ok(/@부이/.test(ntf) && /스레드 알림/.test(ntf) && /class="ntf-c"/.test(ntf), 'notify 가 있으면 `@부이 스레드 알림` 칩');
  const ntf2 = C.roomNotifyHtml({id: 'Q-3', reply_to: 'Q-2', notify: ['cue', 'pi2']});
  ok((ntf2.match(/ntf-c/g) || []).length === 2 && /@큐/.test(ntf2) && /@피투/.test(ntf2), '참여자가 여럿이면 칩도 여럿(2026-12-08)');
  ok(C.roomNotifyHtml({id: 'Q-2', reply_to: 'Q-1'}) === '', 'notify 가 없으면 아무것도 안 그린다');
  ok(C.roomNotifyHtml(null) === '' && C.roomNotifyHtml({notify: []}) === '', '빈 값·null 도 안전');
  ok(JSON.stringify(C.roomNotifyIds({notify: ['vooy', 'vooy', 'portal', 'all', '']})) === JSON.stringify(['vooy']), '중복·사람(portal)·@전체·빈 값은 거린다');
  ok(C.roomNotifyIds({notify: 'cue2'}).join(',') === 'cue2', '문자 하나로 와도 읽는다(모양 방어)');
  ok(C.roomNotifyIds({notify: ['cue', 'vooy', 'cue2', 'pi1', 'keyring', 'vooy2']}).length === 5, '최대 5명까지만 그린다(서버 상한과 같다)');
  ok((js.match(/roomNotifyHtml\(it\)/g) || []).length >= 2, '말풍선·스레드 카드 두 곳에 칩을 그린다');

  console.log('G2) 여러 이름 — 어느 쪽으로 적어도 그 비서 (2026-11-26)');
  const route = [['@큐투', 'cue2'], ['@큐2', 'cue2'], ['@cue2', 'cue2'],
    ['@뷔투', 'vooy2'], ['@부이2', 'vooy2'], ['@부이투', 'vooy2'], ['@vooy2', 'vooy2'],
    ['@뮤투', 'muse2'], ['@뮤즈2', 'muse2'], ['@뮤즈투', 'muse2'], ['@muse2', 'muse2'],
    ['@피원', 'pi1'], ['@피클1', 'pi1'], ['@pi1', 'pi1'], ['@레이의피클', 'pi1'],
    ['@피투', 'pi2'], ['@피클2', 'pi2'], ['@pi2', 'pi2'],
    ['@큐', 'cue'], ['@부이', 'vooy'], ['@키링', 'keyring'], ['@노트북', 'notebook']];
  const missed = route.filter(([t, id]) => C.roomTargetFromText(t + ' 이거 봐줘') !== id);
  ok(missed.length === 0, '모든 별칭이 제 비서 앞으로 (틀린 것: ' + missed.map(x => x[0]).join(' ') + ')');
  ok(C.roomTargetFromText('@레이의피클 확인') === 'pi1', '@레이의피클 이 @레이 보다 먼저 잡힌다');
  ok(C.roomTargetFromText('@레이 확인') === '' && C.roomTargetFromText('@포털 확인') === '', '나를 부른 말은 대상을 바꾸지 않는다');
  ok(C.roomMentionMap()['@레이'] === 'portal' && C.roomMentionMap()['@피클1'] === 'pi1', '멘션표에 @레이·@피클1 도 있다');
  ok(C.roomAgentById('레이') === null || C.roomAgentById('레이').id === 'portal', '레이 는 나(portal)로 읽힌다');
  ok(C.roomSenderKey({source: '피클1'}) === 'pi1' && C.roomSenderKey({source: 'pickle-pi1'}) === 'pi1', '피클1 발신 → pi1');
  ok(C.roomSenderKey({source: '레이'}) === 'portal', '레이 발신 → 나');
  ok(C.roomTargetKey({target: '큐2'}) === 'cue2' && C.roomTargetKey({target: '뮤즈2'}) === 'muse2' && C.roomTargetKey({target: '부이2'}) === 'vooy2',
    'target 에 남은 옛 이름도 제 비서');
  // 포털(index.html)의 AGENT_ALIASES 와 같은 목록을 쓰는지 — 한쪽만 고치면 이름이 갈라진다
  const idx = read(path.join(ROOT, 'index.html'));
  const block = (idx.match(/const AGENT_ALIASES = \{([\s\S]*?)\n\};/) || [])[1] || '';
  const pairs = [...block.matchAll(/^\s*([a-z0-9_]+):\s*\[([^\]]*)\]/gm)].map(m => [m[1], [...m[2].matchAll(/'([^']+)'/g)].map(x => x[1])]);
  ok(pairs.length >= 9, '포털의 AGENT_ALIASES 를 읽었다(' + pairs.length + '줄)');
  const drift = [];
  pairs.forEach(([id, names]) => names.forEach(nm => { if (C.roomMentionMap()['@' + nm] !== id) drift.push(nm); }));
  ok(drift.length === 0, '포털 별칭이 회의실에도 모두 있다 (빠진 것: ' + drift.join(' ') + ')');
  // 회의실 편대 이름은 모두 확정 호칭 — 옛 이름(큐2·부이2·뮤즈2)으로 보이지 않는다
  const old = ['큐2', '부이2', '뮤즈2'];
  ok(old.every(nm => !C.ROOM_AGENTS.some(a => a.name === nm)), '편대 호칭에 옛 이름이 없다(큐투·뷔투·뮤투)');
  ok(C.roomTargetLabel('cue2').label === '@큐투' && C.roomTargetLabel('vooy2').label === '@뷔투' && C.roomTargetLabel('muse2').label === '@뮤투', '대상 라벨도 큐투·뷔투·뮤투');

  console.log('H) 발신자·대상·답장 주체');
  ok(C.roomSenderKey({source: 'pi1'}) === 'pi1', 'pi1');
  ok(C.roomSenderKey({source: 'pickle'}) === 'pi1', 'pickle(옛 이름) → pi1');
  ok(C.roomSenderKey({source: 'hub-agent'}) === 'notebook', 'hub-agent → notebook');
  ok(C.roomSenderKey({source: 'cue2'}) === 'cue2', 'cue2');
  ok(C.roomSenderKey({source: 'portal'}) === 'portal', 'portal');
  ok(C.roomSenderKey({source: '알수없음'}) === 'portal', '모르는 값은 portal');
  ok(C.roomIsMine({source: 'portal'}) === true, '내 말은 오른쪽');
  ok(C.roomIsMine({source: 'cue'}) === false, '비서 말은 왼쪽');
  ok(C.roomIsMine({source: 'phone'}) === true, '폰에서 보낸 말도 오른쪽');
  ok(C.roomTargetKey({target: 'all'}) === 'all', '대상 all');
  ok(C.roomTargetKey({target: 'cue2'}) === 'cue2', '대상 cue2');
  ok(C.roomTargetKey({}) === 'notebook', '대상 없음 → notebook(예전 배포)');
  ok(C.roomTargetLabel('portal').label === '@레이', '나를 가리키면 @레이');
  ok(C.roomTargetLabel('portal').name === '레이 님', '내 이름 표시는 레이 님');
  ok(C.roomTargetLabel('all').label === '@전체', '@전체 라벨');
  ok(C.roomTargetLabel('muse2').label === '@뮤투', '부계정 라벨 @뮤투');
  ok(C.roomReplyKey({status: 'DONE', source: 'portal', replied_by: 'cue2'}) === 'cue2', '답장은 실제 답한 비서(cue2)');
  ok(C.roomReplyWhoKey({status: 'PENDING', target: 'cue', source: 'portal'}) === 'cue', '대기 중이면 받을 비서(cue) 앞에서 기다림');
  ok(C.roomReplyWhoKey({status: 'DONE', source: 'portal', target: 'notebook'}) === 'notebook', '답한 사람 기록이 없으면 나(레이 님)가 아니라 시킨 상대가 답한 것으로');
  ok(C.roomReplyWhoKey({status: 'DONE', source: 'portal', target: 'all'}) === 'notebook', '@전체 오더는 노트북이 답함');
  ok(C.roomReplyWhoKey({status: 'PENDING', target: 'all', source: 'portal'}) === 'portal', '@전체 대기는 말한 사람 앞');
  // 2026-12-02 — 답장에 @를 안 적어도 '그 원문을 쓴 비서' 앞으로 간다(답장이 @전체로 퍼지던 것)
  ok(C.roomReplyTargetOf([{id: 'R1', source: 'cue2', target: 'portal'}], 'R1') === 'cue2', '답장 대상 = 원문을 쓴 비서');
  ok(C.roomReplyTargetOf([{id: 'R2', source: 'portal', target: 'cue'}], 'R2') === '', '레이 님이 쓴 원문 답장은 예전처럼 @전체');
  ok(C.roomReplyTargetOf([{id: 'R3', source: 'pi2', target: 'portal'}], '없는id') === '', '없는 원문이면 @전체');
  ok(C.roomReplyTargetOf([], 'R1') === '' && C.roomReplyTargetOf(null, 'R1') === '', '목록이 비어도 안전');
  ok(C.roomReplyTargetOf([{id: 'R4', source: 'telegram', target: 'portal'}], 'R4') === '', '사람 쪽 발신(telegram)도 @전체');
  ok(C.roomNeedsWorker({kind: 'chat', target: 'cue', source: 'portal'}) === true, '내가 @큐 앞에 남긴 말은 처리자가 있음');
  ok(C.roomNeedsWorker({kind: 'chat', target: 'all', source: 'portal'}) === false, '@전체 대화는 노트북이 읽지 않는다(2026-11-26)');
  ok(C.roomNeedsWorker({kind: 'chat', target: 'notebook', source: 'portal'}) === true, '@노트북 대화는 노트북 몫');
  ok(C.roomNeedsWorker({kind: 'ask', target: 'all', source: 'portal'}) === true, '실행 오더의 @전체는 노트북 몫');
  ok(C.roomNeedsWorker({kind: 'chat', target: 'portal', source: 'cue2'}) === false, '비서가 나에게 남긴 순수 답장은 처리자 없음');
  ok(C.roomIsPlainReply({kind: 'chat', target: 'portal', source: 'cue2'}) === true, '순수 답장 판정');
  ok(C.roomShowReply({kind: 'chat', target: 'portal', source: 'cue2', status: 'DONE', summary: '출석!', result: '출석!'}) === false, '본문=결과인 순수 답장은 한 번만');
  ok(C.roomShowReply({kind: 'chat', target: 'portal', source: 'cue2', status: 'DONE', summary: '질문', result: '다른 답'}) === true, '내용이 다르면 답장 말풍선도');
  ok(C.roomShowReply({kind: 'chat', source: 'portal', target: 'portal', status: 'DONE', summary: '오더 답변', result: '네, 알겠습니다.'}) === false, '나에게 온 답장을 내가 단 것처럼 그리지 않음');
  ok(C.roomShowReply({kind: 'chat', source: 'portal', target: 'notebook', status: 'DONE', summary: '시험', result: '네'}) === true, '내가 @노트북 에 보낸 말의 답장은 그림');

  console.log('I) 본문 정리 · 상태 · 시각');
  ok(C.roomMsgText({kind: 'chat', summary: '클로드: 안녕'}) === '안녕', '"클로드: " 머리말 제거');
  ok(C.roomMsgText({kind: 'chat', summary: '할 일 [워커 규칙] 셸 규칙…'}) === '할 일', '[워커 규칙] 문구 제거');
  ok(C.roomMsgText({summary: 'README 수정 (파일 수정) · 엔진 claude'}) === 'README 수정', '오더 꼬리표 제거');
  ok(C.roomStatus({status: 'DONE'}).t === '완료', 'DONE → 완료');
  ok(C.roomStatus({status: 'WAITING_APPROVAL'}).c === 'wait', '승인 대기는 wait 색');
  ok(C.roomStatus({status: '???'}).t === '???', '모르는 상태도 글자는 보임');
  const now = new Date(2026, 10, 25, 20, 46).getTime();
  ok(C.roomWhen(new Date(2026, 10, 25, 9, 5).toISOString(), now) === '09:05', '오늘은 HH:MM');
  ok(C.roomWhen(new Date(2026, 10, 24, 19, 1).toISOString(), now) === '11/24 19:01', '어제는 M/D HH:MM');
  ok(C.roomWhen('', now) === '', '시각 없으면 빈 값');
  ok(C.roomDay(new Date(2026, 10, 25, 1, 0).toISOString(), now) === '오늘', '날짜 구분 오늘');
  ok(C.roomDay(new Date(2026, 10, 24, 1, 0).toISOString(), now) === '어제', '날짜 구분 어제');
  ok(C.roomDay(new Date(2026, 10, 20, 1, 0).toISOString(), now) === '11월 20일', '그 전은 M월 D일');
  ok(C.roomAgo(0.4) === '방금', '방금');
  ok(C.roomAgo(3) === '3분 전', '3분 전');
  ok(C.roomAgo(65) === '1시간 5분 전', '1시간 5분 전');
  ok(C.roomJosa('부이', '이', '가') === '가' && C.roomJosa('큐', '이', '가') === '가', '받침 없으면 가');
  ok(C.roomJosa('노트북', '이', '가') === '이' && C.roomJosa('키링', '이', '가') === '이', '받침 있으면 이');
  ok(C.roomJosa('cue', '이', '가') === '이(가)', '한글이 아니면 이(가)');
  ok(C.roomUseState(5) === 'danger' && C.roomUseState(20) === 'soon' && C.roomUseState(50) === 'ok' && C.roomUseState(null) === 'unknown', '잔여 % 기준(위험<10·임박<30)');

  console.log('J) 말풍선 마크다운 — 안전(escape) + 줄바꿈·굵게·목록·코드·멘션');
  const evil = C.roomMd('<img src=x onerror="alert(1)">');
  ok(evil.indexOf('<img') < 0 && evil.indexOf('&lt;img') > -1, 'HTML 은 글자로만');
  ok(C.roomMd('**굵게**').indexOf('<strong>굵게</strong>') > -1, '**굵게**');
  ok(C.roomMd('첫 줄\n둘째 줄').indexOf('\n') > -1, '줄바꿈 보존');
  // 2026-12-03 — 큐투 답장이 '…입니다.\n\n1) 보안' 처럼 \n 을 글자로 남겼다(두 번 이스케이프)
  ok(C.roomUnescapeNl('검토 의견입니다.\\n\\n1) 보안') === '검토 의견입니다.\n\n1) 보안', '글자 그대로의 \\n 을 줄바꿈으로 되살린다');
  ok(C.roomMd('검토 의견입니다.\\n\\n1) 보안').indexOf('\\n') < 0, 'roomMd 화면에 \\n 글자가 남지 않는다');
  ok(C.roomUnescapeNl('경로 C:\\new\\nb\n둘째 줄') === 'C:\\new\\nb\n둘째 줄'.replace(/^/, '경로 '), '진짜 줄바꿈이 섞인 글(코드·경로)은 건드리지 않는다');
  ok(C.roomUnescapeNl('그냥 한 줄') === '그냥 한 줄' && C.roomUnescapeNl(null) === '', '\\n 이 없으면 그대로');
  // 2026-12-03 — 첫 queue_list 가 17.5초 걸리는 동안 '비서 9명이 기다리고 있어요'(빈 방)가 떠서 대화가 없는 줄 알았다
  const rf = (js.match(/function renderFeed\(force\)\{([\s\S]*?)\n  \}/) || [])[1] || '';
  ok(/!S\.items\.length && !S\.loaded && !OPT\.length\)\{ box\.innerHTML = emptyLoading\(\)/.test(rf), '첫 목록을 받기 전엔 빈 방이 아니라 "불러오는 중"');
  ok(rf.indexOf('emptyLoading()') > -1 && rf.indexOf('emptyLoading()') < rf.indexOf('emptyChat()'), '불러오는 중 판정이 빈 방보다 먼저');
  ok(/finally \{[\s\S]{0,60}S\.loaded = true;/.test(js), '성공·실패 어느 쪽이든 한 번 받아 보면 loaded');
  ok(/불러오는 중이에요/.test(js), '불러오는 중 문구');
  // 2026-12-03 — 🔑 비서 열쇠 발급 칸: 관리자 키 기기에서만, 열쇠는 저장하지 않고 창을 닫으면 지운다
  const rhtml = read(path.join(ROOM, 'index.html'));
  ok(/id="akey" hidden/.test(rhtml) && /id="ak-out" type="text" readonly/.test(rhtml), '열쇠 발급 칸은 열기 전엔 숨김 · 출력칸은 읽기 전용');
  const akr = (js.match(/function akeyReset\(\)\{([\s\S]*?)\n  \}/) || [])[1] || '';
  ok(/box\.hidden = false/.test(akr) && /\.disabled = !has/.test(akr) && /관리자 키로 연결/.test(akr),
     '설정 창을 열면 발급 칸은 늘 보이고, 관리자 키가 없으면 버튼만 잠그고 이유를 말한다');
  ok(['pi1','pi2','cue','cue2','vooy','vooy2','keyring'].every(id => rhtml.indexOf('value="' + id + '"') > -1) && rhtml.indexOf('value="notebook"') < 0, '비서 7명(노트북 제외)을 고른다');
  ok(/const has = !!serverKey\(\)/.test(akr), '발급 버튼은 관리자 키가 있을 때만 켠다');
  ok(/id="hd-set"[^>]*aria-label="서버 설정"/.test(rhtml) && /\$\('hd-set'\)\.onclick = \(\) => \{ drawerClose\(\); openSheet\(\); \}/.test(js),
     '머리에 ⚙️ 서버 설정 버튼이 있고 설정 창을 연다');
  ok(/\.dlist\{[^}]*min-height:0/.test(fs.readFileSync(path.join(ROOT, 'room', 'app.css'), 'utf8')), '서랍 목록이 줄어들어 바닥 버튼이 밀려나지 않는다');
  ok(/function closeSheet\(\)\{[^}]*akeyReset\(\)/.test(js), '설정 창을 닫으면 열쇠를 지운다');
  const ak = (js.match(/async function akeyRun\(action\)\{([\s\S]*?)\n  \}/) || [])[1] || '';
  ok(ak && !/lsSet|localStorage|console\./.test(ak), '열쇠를 저장·기록하지 않는다');
  ok(C.roomMd('- 하나\n- 둘').indexOf('•') > -1, '목록 → •');
  ok(C.roomMd('```\ncode <b>\n```').indexOf('<pre class="code">') > -1, '코드블록');
  ok(C.roomMd('```\ncode <b>\n```').indexOf('<b>') < 0, '코드블록 안도 escape');
  ok(C.roomMd('@큐 확인').indexOf('<b class="mt') > -1, '@멘션은 칩으로');
  ok(C.roomMd('https://example.com/a').indexOf('<a href="https://example.com/a"') > -1, '링크는 새 창');
  const mdLink = C.roomMd('[월간 달력](https://example.com/a) 확인');
  ok(mdLink.indexOf('>월간 달력</a>') > -1, '[이름](주소) 마크다운 링크');
  ok((mdLink.match(/<a /g) || []).length === 1, '마크다운 링크가 두 번 감싸지지 않음');
  ok(C.roomMd('본문 https://example.com/a.').indexOf('href="https://example.com/a"') > -1, '문장 끝 마침표는 링크 밖');
  ok(C.roomMd('[x](javascript:alert(1))').indexOf('<a ') < 0, 'javascript: 마크다운 링크도 막힘');
  ok(C.roomMd('javascript:alert(1)').indexOf('<a ') < 0, 'javascript: 는 링크가 아님');
  ok(C.esc('"&\'<>') === '&quot;&amp;&#39;&lt;&gt;', 'esc 기본');

  console.log('K) 보내는 곳(작업 위치) — 서버가 준 허용 목록 안에서만');
  ok(C.roomWsPick(['gaegyebu', 'hub-agent'], 'gaegyebu') === 'gaegyebu', '저장한 곳이 허용 목록에 있으면 그대로');
  ok(C.roomWsPick(['gaegyebu', 'hub-agent'], 'smartstore-hub') === 'hub-agent', '목록에 없는 저장값이면 hub-agent');
  ok(C.roomWsPick(['gaegyebu'], '') === 'gaegyebu', 'hub-agent 가 없으면 첫 번째');
  ok(C.roomWsPick([], 'gaegyebu') === '', '목록을 모를 때는 빈 값(보내기가 hub-agent 로 보충)');
  ok(C.roomWsName('gaegyebu') === '가계부' && C.roomWsName('hub-agent').indexOf('허브') > -1, '작업 위치 한글 이름');

  console.log('L) 최근 활동·온라인 수');
  const nowMs = Date.now();
  const items = [
    {id: '1', source: 'pi1', target: 'portal', kind: 'chat', status: 'DONE', created_at: new Date(nowMs - 5 * 60000).toISOString()},
    {id: '2', source: 'portal', target: 'cue', kind: 'chat', status: 'PENDING', created_at: new Date(nowMs - 2 * 60000).toISOString()},
    {id: '3', source: 'portal', target: 'notebook', kind: 'chat', status: 'DONE', created_at: new Date(nowMs - 60 * 60000).toISOString(),
      replied_by: 'notebook', finished_at: new Date(nowMs - 59 * 60000).toISOString(), result: '네'}
  ];
  const act = C.roomLastActivity(items, nowMs);
  ok(Math.round(act.pi1) === 5, '피원 최근 활동 5분');
  ok(act.portal === undefined, '나(portal)는 활동 지도에서 빠짐');
  ok(act.notebook !== undefined && Math.round(act.notebook) === 59, '답한 노트북도 활동으로');
  ok(C.roomOnlineCount(items, {heartbeat: {state: 'ok', min: 1}}, nowMs) === 2, '활동 비서 1명 + 노트북 하트비트 = 2');
  ok(C.roomOnlineCount([], {heartbeat: {state: 'unknown', min: null}}, nowMs) === 0, '신호 없으면 0명');

  console.log('M) 사용량 표시 — 포털 PR #4 정책(리셋 경계·가동 신호·비공개)');
  {
    const now = new Date(2026, 10, 25, 22, 30).getTime();        // 2026-11-25(수) 22:30
    const at = (y, mo, d, h, mi) => new Date(y, mo, d, h, mi).toISOString();
    ok(C.ROOM_USE_TXT.na === '비공개', '상태 글에 비공개가 있음');
    ok(C.ROOM_USE_ALIVE_MIN === 24 * 60, '가동 신호 유효 시간 24시간');
    ok(C.roomResetOf('pi1') === 'daily04' && C.roomResetOf('pc') === 'weekly', '일일 04:00 · 회사 PC만 주간');

    // 이번 주기 경계
    ok(C.roomCycleStart('pi1', now) === new Date(2026, 10, 25, 4, 0).getTime(), '일일 주기 시작 = 오늘 04:00');
    ok(C.roomCycleStart('pi1', new Date(2026, 10, 25, 3, 30).getTime()) === new Date(2026, 10, 24, 4, 0).getTime(),
      '04:00 전이면 어제 04:00');
    ok(C.roomCycleStart('pc', now) === new Date(2026, 10, 23, 9, 0).getTime(), '주간 주기 시작 = 이번 주 월요일 09:00');
    ok(C.roomCycleStart('pc', new Date(2026, 10, 23, 8, 0).getTime()) === new Date(2026, 10, 16, 9, 0).getTime(),
      '월요일 09:00 전이면 지난 월요일');
    ok(C.roomResetAt('pi1', now) === new Date(2026, 10, 26, 4, 0).getTime(), '다음 일일 리셋 = 내일 04:00');
    ok(C.roomResetAt('pc', now) === new Date(2026, 10, 30, 9, 0).getTime(), '다음 주간 리셋 = 월요일 09:00');
    ok(C.roomResetText('pi1', now) === '리셋 5시간 30분 후', '리셋까지 남은 시간 문구');

    // 지난 값은 무효
    ok(C.roomUseFresh('pi1', {pct: 85, at: at(2026, 10, 25, 5, 0)}, now) === true, '04:00 이후 보고는 이번 주기');
    ok(C.roomUseFresh('pi1', {pct: 85, at: at(2026, 10, 25, 3, 59)}, now) === false, '04:00 전 보고는 지난 주기');
    ok(C.roomUseFresh('pi1', {pct: 85}, now) === false, '시각 없는 기록은 믿지 않음');
    ok(C.roomUseFresh('pc', {pct: 40, at: at(2026, 10, 23, 8, 0)}, now) === false, '주간은 월요일 09:00 전 보고를 지난 값으로');
    ok(C.roomUseFresh('pc', {pct: 40, at: at(2026, 10, 23, 10, 0)}, now) === true, '주간은 월요일 09:00 이후 보고를 이번 주기로');

    // 상태 파일 → 신호
    const srv = {
      updated_at: at(2026, 10, 25, 19, 30), agent: {state: 'idle'},
      pi2: {updated_at: at(2026, 10, 25, 19, 0), agent: {state: 'working'}},
      pc: {updated_at: at(2026, 10, 25, 18, 0), state: 'working'}
    };
    ok(C.roomSignalOf(srv, 'pi1').at === at(2026, 10, 25, 19, 30), '서버 agent_status → pi1 신호');
    ok(C.roomSignalOf(srv, 'pi2').state === 'working', '서버 pi2 블록 → pi2 신호');
    ok(C.roomSignalOf({pi2: {updated_at: at(2026, 10, 25, 18, 0), state: 'working'}}, 'pi2').state === 'working',
      'agent_beat 의 평평한 pi2 비트도 읽음');
    ok(C.roomSignalOf(srv, 'pc').at === at(2026, 10, 25, 18, 0), '서버 pc 비트 → pc 신호');
    ok(C.roomSignalOf(srv, 'cue') === null, '상태 파일이 없는 비서는 신호 없음');
    const filePi2 = {version: 1, updated_at: at(2026, 10, 25, 17, 20), agent: {state: 'idle'}};
    ok(C.roomSignalsFrom(filePi2, 'pi2').pi2.at === at(2026, 10, 25, 17, 20), 'status/pi2.json 한 사람 모양 → pi2 신호');
    ok(C.roomSignalsFrom(filePi2, 'server').pi2 === undefined, '한 사람 모양을 서버 모양으로 읽지 않음');
    ok(C.roomSignalMin(C.roomSignalOf(srv, 'pi1'), now) === 180, '신호 3시간 전');
    ok(C.roomSignalLive({at: at(2026, 10, 24, 22, 31)}, now) === true, '23시간 59분 전 신호는 살아 있음');
    ok(C.roomSignalLive({at: at(2026, 10, 24, 22, 29)}, now) === false, '24시간 넘은 신호는 가동 중이라 하지 않음');
    ok(C.roomSignalLive(null, now) === false, '신호가 없으면 살아 있지 않음');

    // 카드 하나의 상태 = 숫자 → 신호 → 미확인
    const livePi2 = C.roomSignalOf(srv, 'pi2');
    ok(C.roomStateOf('pi1', {pct: 5, at: at(2026, 10, 25, 12, 0)}, null, now) === 'danger', '이번 주기 숫자가 있으면 그 숫자로');
    ok(C.roomStateOf('pi2', {pct: 90, at: at(2026, 10, 25, 3, 0)}, livePi2, now) === 'na', '지난 값 + 가동 신호 → 비공개');
    ok(C.roomStateOf('pi2', {pct: 90, at: at(2026, 10, 25, 3, 0)}, {at: at(2026, 10, 20, 9, 0)}, now) === 'unknown',
      '지난 값 + 오래된 신호 → 미확인');
    ok(C.roomStateOf('cue', null, null, now) === 'unknown', '아무 기록도 없으면 미확인');
    ok(C.roomStateOf('cue', {pct: 20, at: at(2026, 10, 25, 20, 0)}, null, now) === 'soon', '임박 <30');

    // 화면 문구 — 숫자를 지어내지 않고, 지운 값은 지웠다고 말한다
    const vOk = C.roomUseView('pi1', {pct: 85, at: at(2026, 10, 25, 22, 20)}, null, now);
    ok(vOk.label === '잔여 85%' && vOk.state === 'ok', '이번 주기 숫자는 잔여 N%');
    ok(vOk.note.indexOf('보고 10분 전') === 0, '언제 보고된 값인지 함께');
    const vNa = C.roomUseView('pi2', null, livePi2, now);
    ok(vNa.label === '잔여 비공개' && vNa.state === 'na' && vNa.pct === null, '신호만 있으면 잔여 비공개(숫자 없음)');
    ok(vNa.note === '작업 중 · 신호 3시간 30분 전', '가동 중 문구와 신호 시각');
    const vNaStale = C.roomUseView('pi2', {pct: 90, at: at(2026, 10, 25, 3, 0)}, livePi2, now);
    ok(vNaStale.label === '잔여 비공개' && vNaStale.note.indexOf('지난 값 90% 지움') > -1,
      '지난 값이 있어도 지웠다고 함께 말함(숫자를 다시 보여지 않음)');
    const vStale = C.roomUseView('pi1', {pct: 85, at: at(2026, 10, 25, 3, 0)}, null, now);
    ok(vStale.label === '— 새 보고 대기' && vStale.pct === null, '지난 값은 화면에서 내림');
    ok(vStale.note.indexOf('지난 값 85%는 지웠어요') > -1, '지운 값을 말해 줌');
    ok(vStale.stale === true, '지난 값 표시');
    ok(C.roomUseView('cue', null, null, now).label === '— 미확인', '아무 신호 없으면 미확인');

    // 요약 — 포털과 같은 다섯 칸
    const c = C.roomUseSummary(['pi1', 'pi2', 'cue', 'vooy'],
      {pi1: {pct: 50, at: at(2026, 10, 25, 12, 0)}, pi2: {pct: 90, at: at(2026, 10, 25, 3, 0)}, cue: {pct: 5, at: at(2026, 10, 25, 12, 0)}},
      {pi2: livePi2}, now);
    ok(c.ok === 1 && c.na === 1 && c.danger === 1 && c.unknown === 1, '숫자·지난 값·신호·미확인을 각각 셈');
    ok(['danger', 'soon', 'ok', 'na', 'unknown'].every(k => C.ROOM_USE_TXT[k]), '다섯 상태 모두 문구가 있음');
    ok(/\.pill\.na/.test(css) && /\.fill\.na/.test(css), '비공개 알약·막대 스타일이 있음');
    ok(/(새 보고 대기)/.test(js) && /(가동 중)/.test(js), '지난 값·가동 중 문구가 화면 코드에 있음');
    ok(/room_sig_cache/.test(js) && /status\/agent\.json/.test(js) && /status\/pi2\.json/.test(js), '가동 신호는 저장소 상태 파일에서도 읽음');
  }

  console.log('N-1) 🔴 지금 작업 중 — 작업중 리스트 · 누가 일하는지 (2026-11-26)');
  {
    const now = new Date(2026, 10, 26, 12, 0).getTime();          // 2026-11-26(목) 12:00
    const at = (y, mo, d, h, mi) => new Date(y, mo, d, h, mi).toISOString();
    const items = [
      {id: 'L1', status: 'PENDING', kind: 'ask', source: 'portal', target: 'cue', created_at: at(2026, 10, 26, 11, 40)},
      {id: 'L2', status: 'RUNNING', kind: 'ask', source: 'portal', target: 'notebook', claimed_by: 'notebook',
        created_at: at(2026, 10, 26, 11, 30), started_at: at(2026, 10, 26, 11, 32)},
      {id: 'L3', status: 'DONE', kind: 'ask', source: 'portal', target: 'notebook', created_at: at(2026, 10, 26, 10, 0)},
      {id: 'L4', status: 'WAITING_APPROVAL', kind: 'ask', source: 'portal', created_at: at(2026, 10, 26, 11, 50),
        expires_in_ms: 600000},
      {id: 'L5', status: 'PENDING', kind: 'chat', source: 'portal', target: 'all', created_at: at(2026, 10, 26, 11, 55)},
      {id: 'L6', status: 'PENDING', kind: 'chat', source: 'cue', target: 'portal', created_at: at(2026, 10, 26, 11, 58)}
    ];
    const live = C.roomLiveItems(items);
    ok(live.map(x => x.state).join(',') === 'RUNNING,WAITING_APPROVAL,PENDING,PENDING',
      '실행 중 → 승인 대기 → 차례 대기 순(같은 상태는 먼저 접수된 것부터)');
    ok(live.map(x => x.it.id).join(',') === 'L2,L4,L1,L5', '끝난 오더(L3)·순수 답장(L6)은 작업중 리스트에 없음');
    ok(C.roomLiveOwner({status: 'RUNNING', claimed_by: 'notebook', target: 'cue'}) === 'notebook', '실행 중이면 잡은 비서');
    ok(C.roomLiveOwner({status: 'PENDING', target: 'cue'}) === 'cue', '대기는 받을 비서');
    ok(C.roomLiveOwner({status: 'PENDING'}) === 'notebook', '대상 없는 오더는 노트북 몫');
    ok(C.roomLiveOwner({status: 'PENDING', target: 'all'}) === '', '@전체는 아직 주인 없음');
    ok(C.roomLiveOwner({status: 'DONE', target: 'cue'}) === '', '끝난 오더는 주인 없음');
    ok(C.roomLiveSince({status: 'RUNNING', started_at: at(2026, 10, 26, 11, 32), created_at: at(2026, 10, 26, 11, 30)}) ===
      new Date(2026, 10, 26, 11, 32).getTime(), '실행은 시작 시각부터');
    ok(C.roomLiveSince({status: 'PENDING', created_at: at(2026, 10, 26, 11, 40)}) === new Date(2026, 10, 26, 11, 40).getTime(),
      '대기는 접수 시각부터');
    ok(C.roomDur(12000) === '12초' && C.roomDur(180000) === '3분' && C.roomDur(3900000) === '1시간 5분' && C.roomDur(-1) === '',
      '경과 문구(초·분·시간)');
    ok(C.roomLiveWhat({kind: 'chat', summary: '클로드: 큐 확인 [워커 규칙] 셸'}) === '큐 확인', '요약에서 머리말·워커 규칙을 뗌');
    ok(C.roomLiveWhat({summary: 'x'.repeat(90)}).length === 71, '긴 줄은 70자 + …로 줄임');

    // 누가 일하나 — 작업 중 → 한도 소진 → 대기 → 쉬는 중 → 응답 없음/미확인
    ok(C.roomAgentAct('notebook', items, {}, {}, null, now).state === 'work', '노트북은 지금 실행 중');
    ok(C.roomAgentAct('notebook', items, {}, {}, null, now).n === 2, '잡고 있는 일 2건(실행 + 승인 대기)');
    ok(C.roomAgentAct('cue', items, {}, {}, null, now).state === 'work', '큐도 내 앞 PENDING 을 받아서 작업 중');
    ok(C.roomAgentAct('vooy', items, {}, {}, null, now).state === 'unknown', '신호·기록 없는 비서는 미확인(지어내지 않음)');
    ok(C.roomAgentAct('pi1', items, {pi1: {at: at(2026, 10, 26, 11, 55), state: 'idle'}}, {}, null, now).state === 'wait',
      '5분 전 신호 = 대기');
    ok(C.roomAgentAct('pi1', items, {pi1: {at: at(2026, 10, 26, 10, 0), state: 'idle'}}, {}, null, now).state === 'idle',
      '2시간 전 신호 = 쉬는 중');
    ok(C.roomAgentAct('pi1', items, {pi1: {at: at(2026, 10, 25, 6, 0), state: 'working'}}, {}, null, now).state === 'out',
      '하루 넘은 신호 = 응답 없음');
    ok(C.roomAgentAct('keyring', items, {}, {keyring: {pct: 0, at: at(2026, 10, 26, 11, 0)}}, null, now).state === 'limit',
      '이번 주기 잔여 0% = 한도 소진');
    ok(C.roomAgentAct('cue', items, {}, {cue: {pct: 0, at: at(2026, 10, 26, 11, 0)}}, null, now).state === 'work',
      '한도 0 이어도 잡고 있는 일이 있으면 작업 중');
    ok(C.roomAgentAct('notebook', [], {}, {}, {heartbeat: {state: 'ok', min: 2}}, now).state === 'wait', '노트북 하트비트 2분 = 대기');
    ok(C.roomAgentAct('notebook', [], {}, {}, {heartbeat: {state: 'unknown', min: null}}, now).state === 'unknown',
      '시트 시각만으로는 가동이라 말하지 않음(heartbeat unknown)');
    const cnt = C.roomActCounts(['pi1', 'pi2', 'notebook', 'cue', 'vooy'], items,
      {pi1: {at: at(2026, 10, 26, 11, 55)}}, {}, null, now);
    ok(cnt.work === 2 && cnt.wait === 1 && cnt.unknown === 2, '작업 중·대기·미확인을 각각 센다');

    // 화면·CSS 계약
    ok(/id="live"/.test(html), 'index.html 에 #live 자리');
    ok(/지금 작업 중/.test(js), '화면 문구 "지금 작업 중"');
    ok(/function renderLive\(\)/.test(js) && (js.match(/renderLive\(\)/g) || []).length >= 3, 'renderLive 가 머리말·사용량·신호에서 다시 그려진다');
    ok(/data-since/.test(js) && /function tickLive\(\)/.test(js), '경과는 1초마다 글자만 고침');
    ok(/\.live\{/.test(css) && /\.lw-el/.test(css) && /\.live-a\.work/.test(css), '작업 판·경과·가동 칩 스타일');
    ok(!/onclick=/.test(html), '인라인 onclick 없음(동작은 app.js 가 붙임)');
    ok(/data-go=/.test(js) && /jumpToMsg/.test(js), '일 칩을 누르면 그 말로 이동');
    ok(/ROOM_LIVE_MAX/.test(js) && /live-more/.test(js) && /\.live-more/.test(css), '줄은 3개까지 — 나머지는 "+N건 더"');
  }

  console.log('N-4) 🔔 승인 요청 표시 · 승인 대기 배너 (2026-11-27)');
  {
    ok(C.roomIsChat({kind: 'approval'}) === true && C.roomIsChat({kind: 'chat'}) === true && C.roomIsChat({kind: ''}) === false, '승인 요청도 대화처럼 그린다');
    ok(C.roomApprovalChip({kind: 'approval'}).t === '🔔 승인 요청 · 결정 대기', '결정 전 표시');
    ok(C.roomApprovalChip({kind: 'approval', approval: {decision: 'approve'}}).t === '✅ 승인됨' && C.roomApprovalChip({kind: 'chat', approval: {decision: 'reject'}}).t === '🚫 거절됨', '결정 뒤 표시(대화형 질문도)');
    ok(C.roomApprovalChip({kind: 'chat'}) === null, '보통 대화에는 표시 없음');
    const b = C.roomApprovalBanner({count: 2, items: [
      {source: 'keyring', approval_kind: 'request', approval: {title: '블로그 임시저장 수정 <b>2건</b>'}},
      {source: 'portal', approval_kind: 'order', summary: '포털 코드 고쳐\n둘째 줄'},
      {source: 'vooy', approval_kind: 'request', held: true, approval: {title: '보류한 것'}}]});
    ok(/승인 대기 2건/.test(b) && /포털 승인함에서 결정/.test(b), '배너: 건수와 포털로 가는 안내');
    ok(/키링 · 블로그 임시저장 수정/.test(b) && /실행 승인 · 포털 코드 고쳐/.test(b) && !/보류한 것/.test(b), '위 3건 제목 — 보류는 빼고, 실행 승인은 그렇게 표시');
    ok(!/<b>2건<\/b>/.test(b) && /&lt;b&gt;2건/.test(b), '제목은 이스케이프한다');
    ok(C.roomApprovalBanner({count: 0, items: []}) === '' && C.roomApprovalBanner(null) === '', '없으면 아무것도 안 그린다(배너 숨김)');
    ok(C.roomLiveItems([{id: 'A', kind: 'approval', source: 'zzz', target: 'portal', status: 'PENDING'}, {id: 'B', kind: 'chat', source: 'portal', target: 'cue', status: 'PENDING'}]).map(x => x.it.id).join() === 'B', '작업 리스트에서 승인 요청은 빠진다');
    ok(/id="apprb"/.test(html) && /href="\.\.\/#approval-card"/.test(html) && /loadApprovals\(\)/.test(js), '앱 배너 자리와 포털 승인함 링크 · 불러오기 연결');
  }

  console.log('N-3) 👀 이모지 반응 칩 — 포털과 같은 규칙 (2026-11-26)');
  {
    const it = {id: 'R1', reactions: [{by: 'vooy', e: '✓'}, {by: 'vooy', e: '👀'}, {by: 'cue', e: '✓'}, {by: 'vooy2', e: '✅'}, {by: 'x', e: '😂'}, {e: '👀'}]};
    ok(eq(C.roomReactTop(it).map(x => x.by + x.e), ['cue✓', 'vooy👀', 'vooy2✅']), '비서마다 가장 앞선 반응 하나(✅ > 🙅 > 🔧 > 👀 > ✓) · 모르는 이모지/비서 없는 반응은 무시');
    const h = C.roomReactHtml(it);
    ok(/class="rx"/.test(h) && /rx-dn/.test(h) && /rx-dv/.test(h) && /rx-sn/.test(h), '말풍선 밑 칩 — 완료·전달됨·접수');
    ok(/title="뷔투 · 완료"/.test(h) && /title="큐 · 전달됨"/.test(h), '칩 title 은 이름 · 상태 말');
    ok(!/읽음/.test(h), '「읽음」이라고 쓰지 않는다(✓ 는 전달됨)');
    ok(C.roomReactHtml({id: 'R2'}) === '' && C.roomReactHtml(null) === '' && C.roomReactHtml({reactions: 'x'}) === '', '반응이 없으면 아무것도 그리지 않는다');
    ok(!/<img/.test(C.roomReactHtml({reactions: [{by: 'a<img src=x>', e: '👀'}]})), '이름이 이상해도 이스케이프한다');
    // 포털(index.html)과 같은 우선순위·문구를 쓴다 — 갈라지면 두 화면이 다르게 말한다
    const pt = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const grab = (src, re) => { const mm = src.match(re); return mm ? mm[1].replace(/\s+/g, '') : ''; };
    ok(grab(pt, /const RX_RANK = (\{[^}]*\})/) === grab(js, /const ROOM_RX_RANK = (\{[^}]*\})/) && grab(pt, /const RX_RANK = (\{[^}]*\})/) !== '', '포털 RX_RANK 와 회의실 ROOM_RX_RANK 가 같다');
    ok(grab(pt, /const RX_TXT = (\{[^}]*\})/) === grab(js, /const ROOM_RX_TXT = (\{[^}]*\})/) && grab(pt, /const RX_TXT = (\{[^}]*\})/) !== '', '포털 RX_TXT 와 회의실 ROOM_RX_TXT 가 같다');
    ok(/roomReactHtml\(it\)/.test(js) && /i\.reactions/.test(js), '말풍선이 칩을 그리고 다시 그리기 서명에 반응이 들어간다');
  }
  console.log('N-3b) 🧹 보기 단순화 — 긴 말 접기 · 반응 묶기 · 챙길 것 한 줄 · 방 탭 상태등 (2026-12-03)');
  {
    ok(C.roomIsLong('가'.repeat(281)) && !C.roomIsLong('가'.repeat(280)), '280자 넘으면 긴 말');
    const L = n => Array.from({length: n}, (_, i) => String(i + 1)).join('\n');
    ok(C.roomIsLong(L(8)) && !C.roomIsLong(L(7)), '8줄부터 긴 말');
    const many = {id: 'R9', reactions: ['pi1', 'pi2', 'cue', 'vooy', 'keyring'].map(b => ({by: b, e: '✅'})).concat([{by: 'cue2', e: '✓'}])};
    const g = C.roomReactHtml(many);
    ok(g.indexOf('class="rx grp"') >= 0 && g.indexOf('<i>5</i>') >= 0 && g.indexOf('<i>1</i>') >= 0 && (g.match(/class="rxc/g) || []).length === 2, '반응이 4명 넘으면 이모지별 인원수로 묶인다(✅5·✓1)');
    ok(g.indexOf('피원') >= 0, '묶어도 이름은 title 에 남는다');
    ok(js.indexOf('function longTxt(') >= 0 && js.indexOf('data-more=') >= 0 && js.indexOf('const EXP = {}') >= 0 && js.indexOf("closest('[data-more]')") >= 0, '더 보기 — 펼친 상태는 EXP 에 남아 다시 그려도 유지');
    ok(html.indexOf('id="attn"') < 0 && html.indexOf('id="prio-strip"') < 0 && html.indexOf('id="kpi-bar"') > html.indexOf('id="panel"'), '챙길 것은 📌 한눈에 한 곳에만 — 겹치던 줄은 없애고 숫자 판은 접힌 판 안으로(2026-12-28)');
    ok(js.indexOf("who.map(a => btn('who', a.id") < 0, '비서별 필터 줄은 방 탭으로 대체되어 빠졌다');
    ok(js.indexOf('class="sd ') >= 0 && css.indexOf('.rchip .sd.work') >= 0, '방 탭에 비서 상태등');
    ok(css.indexOf('.msg.tiny') >= 0 && js.indexOf("' tiny'") >= 0, '차례 대기 안내는 작은 한 줄');
  }

  console.log('N-6) 🙋 내 것 / 비서끼리 탭 — 내가 보낸 일만 첫 화면에 (2026-12-13 A-1/A-2)');
  {
    const at = h => new Date(2026, 11, 13, h, 0).toISOString();
    const items = [
      {id: 'M1', type: 'claude_prompt', kind: 'chat', source: 'portal', target: 'cue', status: 'PENDING', summary: '@큐 내일 일정 정리해줘', created_at: at(9)},   // 내가 보낸 말
      {id: 'M2', type: 'claude_prompt', kind: 'chat', source: 'cue', target: 'portal', status: 'DONE', summary: '정리했습니다', created_at: at(10)},                 // 내 앞 보고
      {id: 'M3', type: 'claude_prompt', kind: 'chat', source: 'cue', target: 'portal', status: 'DONE', reply_to: 'M1', summary: '일정 정리 보고', created_at: at(10, 5)}, // 내 말의 답장
      {id: 'M4', type: 'claude_prompt', kind: 'chat', source: 'vooy', target: 'pi1', status: 'PENDING', summary: '[협업] 자료 공유 부탁', created_at: at(10)},       // 비서끼리
      {id: 'M5', type: 'claude_prompt', kind: 'chat', source: 'pi2', target: 'notebook', status: 'PENDING', summary: '【편대 감시】 현황 보고', created_at: at(10)}, // 감시
      {id: 'M6', type: 'claude_prompt', kind: 'chat', source: 'portal', target: 'cue', status: 'PENDING', notice: true, summary: '[자동 경고] @큐 안 처리한 말이 쌓여 있어요', created_at: at(9)}, // 자동 경고
      {id: 'M7', type: 'claude_prompt', kind: 'approval', source: 'cue', target: 'portal', status: 'PENDING', summary: '승인 요청 — 파일 수정', created_at: at(11)}  // 결정할 것
    ];
    // '내 것'에 보이는 것
    ok(C.roomIsMyThing(items[0], items) === true, '내가 보낸 말');
    ok(C.roomIsMyThing(items[1], items) === true, '내 앞(target=portal) 보고');
    ok(C.roomIsMyThing(items[2], items) === true, '내 말에 달린 답장(스레드)');
    ok(C.roomIsMyThing(items[6], items) === true, '결정할 것(kind=approval)');
    ok(C.roomIsMyThing(items[3], items) === false, '비서끼리 지시는 안 보인다');
    ok(C.roomIsMyThing(items[4], items) === false, '편대 감시는 안 보인다');
    // 감시·자동 경고 판정
    ok(C.roomIsWatch(items[4]) === true && C.roomIsWatch(items[3]) === false, '편대 감시 꼬리표(pi2)');
    ok(C.roomIsAutoWarn(items[5]) === true && C.roomIsAutoWarn(items[0]) === false, '자동 경고(notice:true)');
    ok(C.roomIsAutoWarn({id: 'x', source: 'portal', summary: '[자동 경고] @큐 …', kind: 'chat'}) === true, '옛 배포 줄은 본문 머리로도 알아본다');
    // 화면 배선 — 탭 버튼 · 기본 내 것 · 감시·경고는 내 것 탭에서도 가린다
    ok(html.indexOf('id="mytabs"') >= 0 && html.indexOf('data-tab="mine"') >= 0 && html.indexOf('data-tab="team"') >= 0, '탭 버튼 두 개(내 것 · 비서끼리)');
    ok(js.indexOf("let TAB = 'board'") >= 0 && !/room_tab/.test(js.replace(/\/\/.*$/gm, '')) && html.indexOf('data-tab="board"') < html.indexOf('data-tab="mine"'), '열면 늘 📌 한눈에부터(2026-12-28)');
    ok(js.indexOf("!roomIsWatch(it) && !roomIsAutoWarn(it) &&") >= 0, '감시·자동 경고는 어느 탭에도 타임라인에 안 온다(A-2)');
    ok(js.indexOf("function renderTabs(") >= 0 && js.indexOf("function setTab(") >= 0 && js.indexOf("closest('[data-tab]')") >= 0, '탭 그리기·바꾸기가 연결돼 있다');
    ok(js.indexOf("DM + '/' + (DM ? '' : TAB)") >= 0, '탭이 바뀌면 목록을 다시 그린다(서명에 TAB)');
    ok(css.indexOf('.mytabs{') >= 0 && css.indexOf('.mtb.on{') >= 0, '탭 스타일');
    ok(/function renderHead\(\)\{[\s\S]{0,900}renderTabs\(\);/.test(js), '머리말이 탭을 같이 그린다');
  }


  console.log('N-5) 📎 파일·이미지 붙이기 (2026-11-27)');
  {
    // 규칙은 포털·서버와 같다 — 화면마다 다른 파일을 받으면 안 된다
    ok(C.ROOM_FILE_MAX === 4 && C.ROOM_FILE_BYTES === 4 * 1024 * 1024, '한 말에 4개 · 한 개 4MB');
    ok(C.roomFileWhy('image/jpeg', 1024, 0) === '' && C.roomFileWhy('application/pdf', 1024, 3) === '', '사진·PDF 는 붙는다');
    ok(/종류/.test(C.roomFileWhy('application/x-msdownload', 10, 0)), '허용 목록 밖 종류는 이유를 말한다');
    ok(/4MB/.test(C.roomFileWhy('image/png', 5 * 1024 * 1024, 0)), '4MB 를 넘으면 크기를 말한다');
    ok(/4개/.test(C.roomFileWhy('image/png', 10, 4)), '이미 4개면 더 못 붙인다');
    ok(C.roomFileSize(900) === '900B' && C.roomFileSize(2048) === '2KB' && C.roomFileSize(2 * 1048576) === '2MB', '크기 표시(B·KB·MB)');
    ok(C.roomFileIcon('image/png') === '🖼️' && C.roomFileIcon('application/pdf') === '📕' && C.roomFileIcon('weird/x') === '📎', '종류 아이콘');
    const it = {id: 'Q-f1', files: [
      {id: '1AbCdEfGhIjKlMnOpQrStUvWxYz0123', n: '사진 <b>1</b>.jpg', s: 2048, m: 'image/jpeg'},
      {id: '1AbCdEfGhIjKlMnOpQrStUvWxYz0456', n: '계약서.pdf', s: 120000, m: 'application/pdf'}]};
    const h = C.roomFilesHtml(it);
    ok(/class="cfs"/.test(h) && /class="cimg"/.test(h) && /data-fid="1AbCdEfGhIjKlMnOpQrStUvWxYz0123"/.test(h), '사진은 그림 자리(data-fid)로 그린다');
    ok(/class="cfl"/.test(h) && /계약서\.pdf/.test(h) && /117KB/.test(h), '서류는 칩으로 — 이름·크기');
    ok(/사진 &lt;b&gt;1&lt;\/b&gt;\.jpg/.test(h) && !/<b>1<\/b>/.test(h), '이름은 이스케이프한다');
    ok(C.roomFilesHtml({id: 'Q-f2'}) === '' && C.roomFilesHtml({id: 'Q-f3', files: []}) === '' && C.roomFilesHtml({files: [{n: 'x'}]}) === '', '첨부가 없으면 아무것도 안 그린다');
    // 화면 배선 — 버튼·입력·미리보기·붙여넣기·끌어다 놓기
    ok(/id="fbtn"/.test(html) && /id="finp"/.test(html) && /id="rfiles"/.test(html) && /id="cmp"/.test(html), '📎 버튼 · 파일 입력 · 미리보기 자리');
    ok(/type="file"[^>]*multiple/.test(html) && /accept="image\/\*/.test(html), '여러 개 · 사진 허용');
    ok(/\$\('fbtn'\)\.onclick = filePick/.test(js) && /\$\('finp'\)\.onchange/.test(js), '📎 버튼·파일 입력이 app.js 에 연결된다');
    ok(/addEventListener\('paste', onPaste\)/.test(js) && /addEventListener\('drop', onDrop\)/.test(js), '붙여넣기·끌어다 놓기');
    ok(/fileAdd\(/.test(js) && /fileUploadAll\(/.test(js) && /api\('file_upload'/.test(js), '올리기는 file_upload 로');
    ok(/payload\.files = ups/.test(js) && /if\(!ups\)/.test(js), '첨부를 올리고 files 로 싣는다 — 실패하면 보내지 않는다');
    ok(/fileHydrate\(\)/.test(js) && /api\('file_get'/.test(js), '사진은 file_get 으로 받아 그린 뒤 채운다');
    ok(/roomFilesHtml\(it\)/.test(js), '말풍선이 첨부를 그린다');
    ok(/\.fbtn\{/.test(css) && /\.rfiles\{/.test(css) && /\.cimg\{/.test(css), '첨부 스타일(버튼·미리보기·사진)');
  }

  console.log('N-2) ✅ 완료 보고 · 💬 스레드 · 🔎 히스토리 찾기 (2026-11-26)');
  {
    const now = new Date(2026, 10, 26, 12, 0).getTime();
    const at = (h, mi) => new Date(2026, 10, 26, h, mi).toISOString();
    const items = [
      {id: 'T1', status: 'DONE', type: 'claude_prompt', kind: 'chat', source: 'portal', target: 'notebook',
        created_at: at(10, 0), finished_at: at(10, 5), claimed_by: 'notebook', result: '가계부 11월 지출 82만원 — 카드값 25일'},
      {id: 'T2', status: 'PENDING', type: 'claude_prompt', kind: 'chat', source: 'portal', target: 'notebook',
        created_at: at(10, 30), reply_to: 'T1'},
      {id: 'T3', status: 'DONE', type: 'claude_prompt', kind: 'chat', source: 'notebook', target: 'portal',
        created_at: at(10, 40), finished_at: at(10, 40), reply_to: 'T1', result: '카드값은 25일입니다'},
      {id: 'T4', status: 'DONE', type: 'claude_prompt', kind: 'chat', source: 'portal', target: 'cue',
        created_at: at(9, 0), finished_at: at(9, 2), claimed_by: 'cue', result: ''},
      {id: 'T5', status: 'PENDING', type: 'claude_prompt', kind: 'chat', source: 'portal', target: 'vooy',
        created_at: at(11, 30)},
      {id: 'T6', status: 'DONE', type: 'git_pull', source: 'portal', created_at: at(8, 0), claimed_by: 'notebook', result: ''}
    ];
    // ① 답장 추적 — 없으면 빈 값, 있으면 그 오더 id
    ok(C.roomReplyToId({reply_to: ' T1 '}) === 'T1' && C.roomReplyToId({}) === '', 'reply_to 읽기(공백 정리)');
    // ② 스레드 — 첫 말 + 이어진 답장(오래된 것 먼저)
    ok(C.roomThreadRoot(items, 'T2') === 'T1' && C.roomThreadRoot(items, 'T3') === 'T1', '답장의 첫 말은 T1');
    ok(C.roomThreadItems(items, 'T3').map(x => x.id).join(',') === 'T1,T2,T3', '스레드 = T1 + 답장 2개');
    ok(C.roomThreadCount(items, 'T1') === 3 && C.roomThreadCount(items, 'T4') === 1, '스레드 크기');
    ok(C.roomThreadRoot(items, '없는말') === '없는말', '모르는 id 는 그대로(무한 반복 없음)');
    // ③ 완료 보고 — 근거(답장·결과)로만 판정
    ok(C.roomReportState(items[0], items) === 'ok', 'T1 은 답장(보고)이 있어 보고됨');
    ok(C.roomReportState(items[2], items) === '', '답장 자신은 보고 판정 대상이 아니다');
    ok(C.roomReportState(items[3], items) === 'miss', 'T4 는 끝났는데 결과도 보고도 없다(보고누락)');
    ok(C.roomReportState(items[4], items) === '', '아직 안 끝난 말은 대상 아님');
    ok(C.roomReportState(items[5], items) === '', 'git_pull 은 결과 카드가 곧 보고 — 대상 아님');
    ok(C.roomReportState({id: 'z', status: 'DONE', type: 'claude_prompt', kind: 'chat', source: 'portal', result: '성심당 · 진미오겹살 · 동양돌구이 세 곳'}, []) === 'auto',
      '결과 글이 있으면 결과로 대신(보고로 인정)');
    ok(C.roomReportState({id: 'y', status: 'DONE', type: 'claude_prompt', kind: 'chat', source: 'portal', result: '완료'}, []) === 'miss',
      '결과가 한 마디뿐이면 보고로 보지 않는다');
    ok(C.roomReportOf(items[0], items).by === 'notebook', '누가 보고했는지(reply)');
    ok(C.roomReportChip(items[3], items, now).t === '완료·보고누락', '보고누락 배지');
    ok(C.roomReportChip(items[0], items, now).t === '완료·보고됨', '보고됨 배지');
    ok(C.roomReportChip(items[4], items, now).t === '지연(15분+)', '30분 넘은 대기는 지연 배지');
    ok(C.roomLateMin({status: 'PENDING', created_at: at(11, 55)}, now) === 5 && C.roomReportChip({status: 'PENDING', created_at: at(11, 55)}, [], now) === null,
      '5분은 지연 아님');
    ok(C.roomReportChip({id: 'p9', status: 'PENDING', kind: 'chat', source: 'pi1', target: 'vooy', created_at: at(10, 0)}, [], now) === null,
      '순수 답장에는 지연 배지가 없다');
    // ④ 검색·필터
    ok(C.roomSearchHit(items[0], '82만원') === true && C.roomSearchHit(items[0], 'T1') === true, '결과·오더 id 로 찾는다');
    ok(C.roomSearchHit(items[0], '지출 카드값') === true && C.roomSearchHit(items[0], '지출 없는말') === false, '여러 낱말은 모두 만족해야');
    ok(C.roomAgentHit(items[3], 'cue') === true && C.roomAgentHit(items[0], 'cue') === false, '대상이 큐인 말은 큐의 히스토리');
    ok(C.roomAgentHit({source: 'cue'}, 'notebook') === false, '대상이 빈 큐 글은 노트북 글이 아니다');
    ok(C.roomVisible(items[0], {st: 'miss'}, items, now) === false && C.roomVisible(items[3], {st: 'miss'}, items, now) === true, '보고누락 필터');
    ok(C.roomVisible(items[0], {st: 'all', who: 'notebook'}, items, now) === true, '노트북과 얽힌 말');
    ok(C.roomVisible(items[0], {st: 'all', q: '82만원'}, items, now) === true && C.roomVisible(items[3], {st: 'all', q: '82만원'}, items, now) === false, '키워드 필터');
    // ⑤ 화면 계약 — 답장·스레드·검색·배지가 실제로 붙어 있다
    ['srch', 'fchips', 'fcnt', 'rep', 'rep-who', 'rep-txt', 'rep-x', 'thread', 'thread-list', 'thread-n', 'thread-bg', 'thread-x']
      .forEach(id => ok(new RegExp('id="' + id + '"').test(html), '#' + id + ' 요소 있음'));
    ok(/data-rep=/.test(js) && /data-th=/.test(js) && /data-go=/.test(js), '말풍선 버튼은 data-속성으로 붙인다(인라인 onclick 없음)');
    ok(/payload\.reply_to/.test(js) && /clearReply\(\)/.test(js), '답장은 payload.reply_to 로 가고 보내면 배너를 비운다');
    ok(/function renderFilters\(\)/.test(js) && /function setFilter\(/.test(js) && /function onSearch\(/.test(js), '필터·검색 그리기');
    ok(/function openThread\(/.test(js) && /function thRow\(/.test(js) && /function closeThread\(/.test(js), '스레드 열기·그리기·닫기');
    ok(/roomReportState\(it, S\.items\) === 'miss'/.test(js), '끝났는데 보고가 없으면 말풍선이 그렇게 말한다');
    ok(/\.fchip/.test(css) && /\.q\{/.test(css) && /\.th-row/.test(css) && /\.rep\{/.test(css), '검색·인용·스레드·답장 배너 스타일');
    ok(/\.chip\.miss/.test(css) && /\.chip\.late/.test(css), '보고누락·지연 칩 스타일');
  }

  console.log('N) 🎨 비서 마크 — 계열·호기 구분 (2026-11-26)');
  {
    const mark = id => C.roomMark(id);
    const IDS = C.ROOM_AGENTS.map(a => a.id);
    const sigs = IDS.map(id => mark(id).replace(/ title="[^"]*"/g, ''));
    ok(new Set(sigs).size === 14, '편대 14명의 마크가 모두 다르다');
    ok(/class="mk mk-pi1"/.test(mark('pi1')) && /class="mk mk-pi2 v2"/.test(mark('pi2')), '피원은 초록 채움 · 피투는 청록 테두리');
    ok(/class="mk mk-cue"/.test(mark('cue')) && /class="mk mk-cue2 v2"/.test(mark('cue2')), '큐는 다크 채움 · 큐투는 밝은 테두리');
    ok(/class="mk mk-vooy"/.test(mark('vooy')) && /class="mk mk-vooy2 v2"/.test(mark('vooy2')), '부이는 보라 채움 · 뷔투는 테두리');
    ok(/class="mk mk-key"/.test(mark('keyring')), '키링은 앰버 채움');
    ok(/class="mk mk-nb"/.test(mark('notebook')) && !/mk-b/.test(mark('notebook')), '노트북은 블루 모니터 마크·배지 없음');
    ok(/class="mk mk-muse"/.test(mark('muse')) && /<span class="mk-b">1<\/span>/.test(mark('muse')), '뮤원은 분홍 음표 마크·1호기 배지');
    ok(/class="mk mk-muse2 v2"/.test(mark('muse2')) && /<span class="mk-b">2<\/span>/.test(mark('muse2')), '뮤투는 같은 음표 계열의 2호기(테두리·② 배지)');
    ok(C.roomMarkInfo('뮤투').c === 'mk-muse2' && C.roomMarkInfo('muse2').n === 2, '옛 부름(뮤즈투)도 같은 마크');
    ok(/class="mk mk-cla2 v2"/.test(mark('claude_duet')) && /<span class="mk-b">2<\/span>/.test(mark('claude_duet')) && C.roomMarkInfo('듀엣').c === 'mk-cla2', '듀엣(claude_duet)는 번개 계열 2호기 — 새 이름(듀엣)도 같은 마크');
    ok(/class="mk mk-cla"/.test(mark('claude')) && !/mk-b/.test(mark('claude')), '엔진 claude 마크는 그대로(새 비서와 섞이지 않는다)');
    ok(/class="mk mk-gem2 v2"/.test(mark('gemini_agent')) && /<span class="mk-b">2<\/span>/.test(mark('gemini_agent')) && C.roomMarkInfo('안티').c === 'mk-gem2', '안티(Antigravity)는 스파클 계열 2호기 — @안티도 같은 마크');
    ok(/class="mk mk-gem"/.test(mark('gemini2')) && /<span class="mk-b">1<\/span>/.test(mark('gemini2')) && C.roomMarkInfo('제미니').c === 'mk-gem', '제미니(gemini2)는 스파클 계열 1호기 — @제미니는 이 마크');
    ok(/class="mk mk-gem"/.test(mark('gemini')) && !/mk-b/.test(mark('gemini')), '엔진 gemini 마크는 그대로(새 비서와 섞이지 않는다)');
    ok(/class="mk mk-bird"/.test(mark('bird')) && /<span class="mk-b">1<\/span>/.test(mark('bird')) && C.roomMarkInfo('버드').c === 'mk-bird', '버드(bird)는 네이버 그린 새 마크 · 1호기 — @버드도 같은 마크');
    ok(/<span class="mk-b">1<\/span>/.test(mark('pi1')) && /<span class="mk-b">2<\/span>/.test(mark('cue2')), '1·2 숫자 배지로 호기를 가른다');
    ok(!/mk-b/.test(C.roomMark('cue2', {mini: true})), '작은 칩(mini)은 배지를 뻐다');
    ok(/<svg/.test(mark('keyring')) && !/<img|https?:\/\//.test(IDS.map(mark).join('')), '외부 이미지 없이 인라인 SVG');
    // 옛 부름·영문 id 도 같은 마크
    ok(C.roomMarkInfo('큐투').c === C.roomMarkInfo('cue2').c && C.roomMarkInfo('cue2').n === 2, '옛 부름(큐투)도 같은 마크');
    ok(C.roomMarkInfo('keyring2').g === 'key' && C.roomMarkInfo('keyring2').n === 2, '명단에 없는 옛 id(keyring2)도 키링 계열 2호기로 그린다(기록 표시용)');
    ok(C.roomMarkInfo('cue3').c === 'mk-cue' && C.roomMarkInfo('cue3').n === 3, '새 부계정 cue3 도 큐 계열·3호기');
    ok(C.roomMarkInfo('모르는이름').g === 'me' && C.roomMarkInfo('portal').c === 'mk-me', '모르는 id 는 내 마크로 안전하게');
    // 화면 곳곳이 같은 마크를 쓴다
    ok(/roomMark\(/.test(js) && (js.match(/roomMark\(/g) || []).length >= 8, '아바타·이름·칩·관제·서람이 모두 roomMark 를 쓴다');
    ok(/\.mk\{/.test(css) && /\.mk\.v2\{/.test(css) && /\.mk-pi2\{/.test(css) && /\.mk-key2\{/.test(css) && /\.mk-muse2\{/.test(css) && /\.mk-cla2\{/.test(css) && /\.mk-gem2\{/.test(css) && /\.mk-bird\{/.test(css), '마크·테두리·계열 색 스타일(뮤투·클로드·제미니·버드 색 포함)');
    // 2026-11-27 — 첨부 사진은 <img> 로 그리지만 주소는 서버(file_get)가 준 data URL 뿐이다.
    ok(!/<img[^>]+src=\\s*["']?https?:/i.test(js) && !/cdn\.[a-z]/i.test(css), '바깥 CDN 이미지에 기대지 않는다(첨부는 서버에서 받는다)');
  }

  console.log('P) 📱 상단 고정 슬림화 · 접이식 현황판 (2026-11-28)');
  {
    // 레이 님: "회의실 들어가면 위에 사전 캡처해 있던 것 만큼이 고정되어 있어서 채팅이 많이 안 보여"
    const iHd = html.indexOf('<header class="hd">'), iPanel = html.indexOf('id="panel"'),
      iLive = html.indexOf('id="live"'), iBar = html.indexOf('id="fbar"'), iFeed = html.indexOf('id="feed"');
    ok(iHd > -1 && iPanel > iHd, '머리말 다음에 현황·필터 판(#panel)이 온다');
    ok(iPanel < iLive && iLive < iBar && iBar < iFeed, '#live·#fbar 가 판 안에 있고 그 아래가 타임라인');
    ok(html.indexOf('id="panel"') < html.indexOf('</div>', iBar), '판이 #fbar 뒤에서 닫힌다');
    // 헤더 = 제목 + 사람 배지 + 새로고침 + 접기 버튼 (이게 전부)
    ok(/id="fold"[^>]*aria-controls="panel"/.test(html) && /id="fold"[^>]*aria-expanded="false"/.test(html),
      '접기 버튼이 판을 가리키고 처음엔 접힘(aria-expanded=false)');
    ok(/id="fold-i"/.test(html) && /id="fold-n"/.test(html), '접기 버튼에 화살표·필터 수 배지 자리');
    ok(/현황·필터/.test(html), '버튼 이름이 눈에 보인다(현황·필터)');
    // 기본은 접힘 — CSS 로도, JS 상태로도
    ok(/\.panel\{[^}]*display:none/.test(css), '판은 기본이 display:none(접힘)');
    ok(/\.app\.fold-open \.panel\{display:flex\}/.test(css), '펼치면 flex 로 판이 열린다');
    ok(/\.panel\{[^}]*max-height:clamp\([^)]*dvh[^)]*\)/.test(css), '펼쳐도 max-height(화면 높이 기준) 로 제한');
    ok(/\.panel\{[^}]*overflow-y:auto/.test(css), '펼친 판은 안에서만 스크롤(채팅을 다 가리지 않음)');
    ok(/let FOLD = lsGet\('room_fold'\) === '1'/.test(js), 'JS 기본값도 접힘 — 한 번 편 선택만 기억');
    ok(/function applyFold\(open, save\)/.test(js) && /classList\.toggle\('fold-open', FOLD\)/.test(js), 'applyFold 가 .fold-open 을 켜고 끈다');
    ok(/applyFold\(FOLD, false\);/.test(js), 'init 에서 접힘 상태를 화면에 먼저 적용');
    ok(/\$\('fold'\)\.onclick = /.test(js), '접기 버튼이 연결돼 있다');
    ok(/lsSet\('room_fold'/.test(js), '고른 상태는 이 기기에 저장');
    ok(/setAttribute\('aria-expanded', FOLD \? 'true' : 'false'\)/.test(js), '접고 펼 때 aria-expanded 도 같이');
    // 머리말이 얇다 — 높이·글자 크기 상한
    const hdH = (css.match(/--hd-h:(\d+)px/) || [])[1];
    ok(Number(hdH) > 0 && Number(hdH) <= 52, '머리말 최소 높이 ' + hdH + 'px (≤52 — 예전 60px)');
    ok(/\.hd-s\{[^}]*display:flex[^}]*overflow:hidden/.test(css), '둘째 줄은 한 줄 flex — 넘치면 잘림(여러 줄로 안 늘어남)');
    // 접힌 채로도 핵심은 보인다: 작업 중 · 대기 · 걸린 필터
    ok(/작업 중 ' \+ work/.test(js) && /대기 ' \+ wait/.test(js), '머리말 둘째 줄에 작업 중·대기 수');
    ok(/function foldLabel\(\)/.test(js) && /🔎 '/.test(js), '접힌 채로도 걸린 필터를 배지로(🔎)');
    ok(/function renderFoldBadge\(\)/.test(js) && /foldCount\(\)/.test(js), '접기 버튼에 걸린 필터 수 배지');
    ok(/renderHead\(\);\n  \}/.test(js) || /renderFilters\(\); renderFeed\(true\); renderHead\(\)/.test(js),
      '필터·검색을 바꾸면 머리말 배지도 같이 고침');
    ok(/else if\(FOLD\) applyFold\(false, true\)/.test(js), 'Esc 로 판을 접을 수 있다');
    // 멘션 바 — 한 줄 가로 스크롤 유지
    ok(/\.chips\{[^}]*display:flex/.test(css) && /\.chips\{[^}]*overflow-x:auto/.test(css), '멘션 칩은 한 줄 가로 스크롤');
    ok(/\.mchip\{[^}]*flex:0 0 auto/.test(css) && /\.mchip\{[^}]*white-space:nowrap/.test(css), '멘션 칩은 줄어들지 않고 옆으로 밀린다');
  }

  console.log('Q) 🧭 비서별 1:1 방 — 그 비서와 얹힌 말만 · 그 비서의 일 (2026-12-03)');
  {
    const t0 = new Date(2026, 11, 3, 10, 0).getTime();
    const at = m => new Date(t0 - m * 60000).toISOString();
    ok(C.roomDmValid('pi2') === true && C.roomDmValid('notebook') === true, '비서 id 는 방이 된다');
    ok(C.roomDmValid('') === false && C.roomDmValid('all') === false && C.roomDmValid('portal') === false, '빈 값·@전체·나(portal)는 방이 아니다');
    ok(C.roomDmTitle('pi2').title === '💬 피투 1:1', '방 제목은 그 비서 이름');
    ok(C.roomDmTitle('').title === '💬 AI 비서 회의실', '방이 없으면 전체 회의실 제목');

    const dmItems = [
      {id: 'a1', source: 'portal', target: 'pi2', kind: 'chat', status: 'RUNNING', summary: 'PR 구현', created_at: at(30), claimed_by: 'pi2', started_at: at(28)},
      {id: 'a2', source: 'portal', target: 'pi2', kind: 'chat', status: 'PENDING', summary: '테스트 추가', created_at: at(20)},
      {id: 'a3', source: 'portal', target: 'pi2', kind: 'chat', status: 'DONE', summary: '문서 정리', created_at: at(200), finished_at: at(60), result: '정리했습니다 — 링크 확인'},
      {id: 'a4', source: 'pi2', target: 'portal', kind: 'chat', status: 'DONE', summary: '보고', created_at: at(50)},
      {id: 'a5', source: 'portal', target: 'cue', kind: 'chat', status: 'RUNNING', summary: '리서치', created_at: at(10), claimed_by: 'cue'},
      {id: 'a6', source: 'cue', target: 'portal', kind: 'chat', status: 'DONE', summary: '큐 답', created_at: at(5)},
      {id: 'a7', source: 'portal', target: 'all', kind: 'chat', status: 'PENDING', summary: '@피투 이것도 봐줘', created_at: at(3), mentions: ['pi2']},
      {id: 'a8', source: 'portal', target: 'pi2', kind: 'chat', status: 'WAITING_APPROVAL', summary: '배포 승인', created_at: at(40)}
    ];
    // 보이는 말 — 내가 걔에게 한 말 · 걔가 한 말 · 나를 멘션한 말 · 걔가 처리한 말. 남의 방 말은 안 온다.
    ['a1', 'a2', 'a3', 'a4', 'a7', 'a8'].forEach(id =>
      ok(C.roomDmVisible(dmItems.filter(x => x.id === id)[0], 'pi2') === true, id + ' 는 피투 방에 보임'));
    ok(C.roomDmVisible(dmItems.filter(x => x.id === 'a5')[0], 'pi2') === false, '큐 앞으로 간 말은 피투 방에 안 보임');
    ok(C.roomDmVisible(dmItems.filter(x => x.id === 'a6')[0], 'pi2') === false, '큐의 답도 피투 방에 안 보임');
    ok(C.roomDmVisible({id: 'z', source: 'portal', target: 'portal', kind: 'chat', summary: 'x'}, '') === true, '방이 없으면 모든 말');
    ok(C.roomDmVisible(null, 'pi2') === false, '빈 줄은 안 보임');

    // 그 비서의 일 — 실행 중 · 승인·검토 · 차례 대기 · 최근 완료
    const w = C.roomDmWork(dmItems, 'pi2', t0);
    ok(w.run.length === 1 && w.run[0].id === 'a1', '실행 중 = 내가 피투에게 맡기고 그가 잡은 일');
    ok(w.wait.length === 1 && w.wait[0].id === 'a8', '승인·검토 = 승인 대기');
    ok(w.pend.length === 1 && w.pend[0].id === 'a2', '차례 대기 = 피투 앞 PENDING');
    ok(w.done.length === 1 && w.done[0].id === 'a3', '최근 완료 = 피투가 끝낸 일');
    ok(!w.done.some(x => x.id === 'a4'), '피투의 잡담(순수 답장)은 일이 아니다');
    ok(!w.pend.some(x => x.id === 'a7'), '@전체로 뿌린 말은 한 비서의 일이 아니다');
    const c = C.roomDmShort(w);
    ok(c.run === 1 && c.wait === 1 && c.pend === 1 && c.done === 1 && c.live === 3, '배지 건수 = 1·1·1·1 · 진행 3');
    ok(C.roomDmShort(null).live === 0, '일이 없으면 0');
    ok(C.roomDmLiveCount(dmItems, 'pi2') === 3, '방 칩의 진행 배지 = 실행+승인+대기');
    ok(C.ROOM_DM_DONE_MAX === 6, '완료 칸은 최근 6건까지');
    const many = [];
    for (let i = 0; i < 9; i++) many.push({id: 'd' + i, source: 'portal', target: 'pi2', kind: 'chat', status: 'DONE', summary: '일' + i, created_at: at(300 - i * 10), finished_at: at(200 - i * 10)});
    ok(C.roomDmWork(many, 'pi2', t0).done.length === 6, '완료가 많으면 최근 6건만');
    ok(C.roomDmWork(many, 'pi2', t0).done[0].id === 'd8', '완료는 최신 순');

    // 보내기 대상 — 본문 @이름 > 답장 원문의 주인 > 방 주인 > @전체
    ok(C.roomSendTarget('그냥 물어봐', 'pi2', '', dmItems) === 'pi2', '방 안에서 @ 없이 보내면 그 비서 앞으로');
    ok(C.roomSendTarget('@큐 이건 네가', 'pi2', '', dmItems) === 'cue', '본문에 다른 @이름을 적으면 그쪽 (실수 방지용 탈출구)');
    ok(C.roomSendTarget('답장이야', 'pi2', 'a6', dmItems) === 'cue', '답장은 원문을 쓴 비서 앞으로');
    ok(C.roomSendTarget('그냥', '', '', dmItems) === 'all', '방이 없으면 예전처럼 @전체');
  }

  console.log('R) 🧵 스레드 모아보기 — 답장으로 이어진 말만 (2026-12-03)');
  {
    const t0 = new Date(2026, 11, 3, 10, 0).getTime();
    const at = m => new Date(t0 - m * 60000).toISOString();
    const items = [
      {id: 't1', source: 'portal', target: 'cue', kind: 'chat', status: 'DONE', summary: '이번 주 맛집 후보', created_at: at(100)},
      {id: 't2', source: 'cue', target: 'portal', kind: 'chat', status: 'DONE', summary: '세 곳 정리했습니다', created_at: at(90), reply_to: 't1'},
      {id: 't3', source: 'portal', target: 'cue', kind: 'chat', status: 'PENDING', summary: '둘째는 근거도', created_at: at(80), reply_to: 't2'},
      {id: 's1', source: 'portal', target: 'pi2', kind: 'chat', status: 'PENDING', summary: '혼자 있는 말', created_at: at(70)}
    ];
    const th = C.roomThreadList(items);
    ok(th.length === 1, '답장이 붙은 줄만 모은다(한 개의 스레드)');
    ok(th[0] && th[0].n === 3, '스레드 안 말 수 3');
    ok(th[0] && th[0].root && th[0].root.id === 't1', '첫 말이 스레드의 머리');
    ok(th[0] && th[0].last && th[0].last.id === 't3', '마지막 말도 같이');
    ok(th[0] && th[0].last_at === at(80), '마지막 말 시각');
    ok(C.roomThreadList([]).length === 0 && C.roomThreadList(null).length === 0, '빈 목록에서도 안전');
    ok(C.roomThreadList(items.filter(x => x.id === 's1')).length === 0, '답장 없는 말은 스레드가 아니다');
  }

  console.log('S) 📱 본문 16px · 손가락 44px (2026-12-03)');
  {
    ok(/body\{[^}]*font-size:16px/.test(css), '본문 최소 16px');
    ok(/\.txt\{[^}]*font-size:16px/.test(css), '말풍선 본문 16px');
    ok(/\.inp\{[^}]*font-size:16px/.test(css), '입력창 16px(아이폰 확대 방지)');
    ok(/\.th-txt\{[^}]*font-size:16px/.test(css), '스레드 본문 16px');
    ok(/\.mchip\{[^}]*min-height:44px/.test(css), '멘션 칩 터치 44px');
    ok(/\.thb\{[^}]*min-height:44px/.test(css), '스레드 모아보기 버튼 44px');
    ok(/\.dr\{[^}]*min-height:44px/.test(css), '작업 판 줄 44px');
    ok(/\.dw-ask\{[^}]*min-height:44px/.test(css), '진행 상황 버튼 44px');
    ok(/\.jump\{[^}]*min-height:44px/.test(css), '새 메시지 버튼 44px');
    ok(/\.send\{[^}]*width:44px[^}]*height:44px/.test(css) || /\.send\{[^}]*height:44px/.test(css), '보내기 44px');
    ok(/\.hd-btn::after\{[^}]*inset:-2px/.test(css), '머리말 버튼은 좁게 보여도 타격은 44px');
    ok(/\.hd-btn\{[^}]*width:44px[^}]*height:44px/.test(css), '머리말 버튼 실제 높이 44px (새로고침·설정·현황·필터)');
    ok(/\.hd-btn\.fold\{[^}]*min-width:44px/.test(css), '현황·필터 버튼 최소 너비 44px');
    ok(/\.ppl\{[^}]*min-height:44px/.test(css), '머리말 편대 배지 버튼 높이 44px');
    ok(/\.lchip\{[^}]*min-height:44px/.test(css), '머리말 로그인 상태 칩 높이 44px');
    ok(/\.rchip\{[^}]*min-height:40px/.test(css) && /\.rchip::after\{[^}]*inset:-2px/.test(css), '방 칩도 타격 44px');
    // 화면 뼈대 · 버전 — 새 기능이 실제 화면에 붙어 있는지
    ok(/<nav class="rooms" id="rooms" role="tablist"/.test(html), '방 전환 칩 줄(#rooms)');
    ok(/<section class="dmwork" id="dmwork"/.test(html), '한 일·진행 중 판(#dmwork)');
    ok(/id="thb"/.test(html) && /id="thlist"/.test(html) && /id="thlist-list"/.test(html), '스레드 모아보기 버튼·시트');
    ok(/id="rep-go"/.test(html), '답장 원문으로 버튼');
    ok(/function renderRooms\(/.test(js) && /function setDm\(/.test(js) && /function renderDmWork\(/.test(js), '방 그리기·전환·일 판');
    ok(/function renderThb\(/.test(js) && /function openThreads\(/.test(js), '스레드 모아보기');
    ok(/roomDmVisible\(it, DM\)/.test(js), '타임라인이 방 필터를 거친다');
    ok(/roomSendTarget\(inp \? inp.value : ''/.test(js), '보내기 대상이 방을 따른다');
    ok(/ROOM_VER = 'room-v13'/.test(sw), 'sw 캐시 버전 v13(2026-12-13 내 것 탭)');
    ok(/\.rchip\.home\{position:sticky/.test(css), "'전체 회의실' 칩은 옆으로 밀어도 왼쪽에 붙어 있다(언제든 복귀)");
    ok(/최근 불러온 ' \+ S\.items\.length \+ '건 기준/.test(js), '작업 판이 몇 건 기준인지 밝힌다(큐 20건 한계)');
    // 2026-12-14 — 역할군 그룹핑 · 배지 추가하며 css v24
    ok(/app\.js\?v=28/.test(html) && /app\.css\?v=27/.test(html), '화면 자산 app.js v28 · app.css v27');
  }

  console.log('T) 🚀 낙관적 전송 — 바로 말풍선 · 실패는 다시 보내기 (2026-12-03)');
  {
    ok(/SENDING:\s*\{t: '보내는 중'/.test(js), '상태 보내는 중');
    ok(/FAILED_LOCAL:\s*\{t: '전송 실패'/.test(js), '상태 전송 실패');
    ok(/const OPT = \[\]/.test(js), '보내는 중·실패한 내 말을 담는 자리');
    ok(/function optAdd\(/.test(js) && /function optPost\(/.test(js) && /function resend\(/.test(js), 'optAdd·optPost·resend');
    ok(/data-retry=/.test(js), '말풍선에 다시 보내기 버튼');
    ok(/\[data-retry\]/.test(js), '다시 보내기 클릭이 연결돼 있음');
    ok(/function send\(\)/.test(js) &&
       js.indexOf("inp.value = '';", js.indexOf('async function send()')) > js.indexOf('async function send()') &&
       js.indexOf('await optPost(tmp);', js.indexOf('async function send()')) > js.indexOf("inp.value = '';", js.indexOf('async function send()')),
      '입력창을 먼저 비우고(10~20초 기다리지 않음) 말풍선을 띄운 뒤 서버 접수');
    ok(/const all = OPT\.concat\(S\.items\)/.test(js), '타임라인 = 보내는 중인 말 + 서버 목록');
    ok(/'#opt:' \+ OPT\.map/.test(js), '보내는 중 상태가 바뀌면 다시 그린다');
    ok(/\.msg\.op \.bub\{opacity/.test(css), '보내는 중 말풍선은 흐리게');
    ok(/\.act\.retry\{/.test(css), '다시 보내기 버튼 모양');
  }

  console.log('R) 📋 작업·완료 보드 · 입력바 옵션 슬림화 · 탭 대비 수정 (2026-12-14)');
  {
    const sample = [
      {id: 'b1', source: 'portal', target: 'gemini_agent', kind: 'chat', status: 'RUNNING', summary: 'UI 개선', claimed_by: 'gemini_agent', created_at: '2026-12-14T17:00:00+09:00'},
      {id: 'b2', source: 'portal', target: 'pi1', kind: 'chat', status: 'PENDING', summary: '유튜브 업로드', created_at: '2026-12-14T17:05:00+09:00'},
      {id: 'b3', source: 'portal', target: 'muse', kind: 'chat', status: 'DONE', summary: '인스타 업로드', result: '업로드 완료 https://instagram.com/p/1', created_at: '2026-12-14T16:00:00+09:00', finished_at: '2026-12-14T16:10:00+09:00'},
      {id: 'b4', source: 'portal', target: 'cue', kind: 'chat', status: 'FAILED', summary: '리서치', error: '시간 초과', created_at: '2026-12-14T15:00:00+09:00'}
    ];
    const m = C.roomBoardModel(sample);
    ok(m.running.length === 1 && m.running[0].it.id === 'b1', '작업보드: RUNNING 1건 분류');
    ok(m.waiting.length === 1 && m.waiting[0].it.id === 'b2', '작업보드: PENDING/WAITING 1건 분류');
    ok(m.done.length === 2 && m.done[0].it.id === 'b3' && m.done[1].failed === true, '작업보드: DONE·FAILED 최근 완료 분류');
    ok(/id="tab-board"/.test(html) && /id="tab-board-n"/.test(html), '상단 탭에 📋 작업·완료 탭과 진행 배지');
    ok(/id="cmp-opt-btn"/.test(html) && /id="cmp-opts"[^>]*hidden/.test(html), '입력바 보낸이·모드 옵션은 기본 접힘');
    ok(!/\.mtb\.on\{[^}]*var\(--ink\)/.test(css), '미정의 var(--ink) 버그 제거(활성 탭 고대비 보장)');
  }

  console.log('U) 🧭 AI 역할군 그룹핑 · 주기/전권 배지 (2026-12-14)');
  {
    ok(Array.isArray(C.ROOM_TRACKS) && C.ROOM_TRACKS.length === 5, '역할군 5개 정의(총괄·개발·SNS·리서치·생활)');
    const groups = C.roomGroupedAgents(C.ROOM_AGENTS, C.ROOM_TRACKS);
    ok(groups.length === 5, '모든 14명이 5개 역할군에 누락 없이 배치');
    const total = groups.reduce((s, g) => s + g.agents.length, 0);
    ok(total === C.ROOM_AGENTS.length, '그룹 합계 === 전체 편대 수(14명)');
    const dev = groups.find(g => g.track.id === 'dev');
    ok(dev && dev.agents.some(a => a.id === 'claude_duet') && dev.agents.some(a => a.id === 'gemini_agent') && dev.agents.some(a => a.id === 'notebook'), '개발·설계·QA 역할군에 듀엣·안티·노트북 포함');
    const res = groups.find(g => g.track.id === 'research');
    ok(res && res.agents.some(a => a.id === 'gemini2'), '일정·리서치 역할군에 제미니(gemini2) 포함');
    const loc = groups.find(g => g.track.id === 'local');
    ok(loc && loc.agents.some(a => a.id === 'bird'), '생활·예약·커머스 역할군에 버드(bird) 포함');
    ok(C.roomCycleLabel('webhook') === '⚡ 즉시', '웹훅 주기 라벨');
    ok(C.roomAuthLabels(['instagram_upload', 'threads_upload'])[0] === '인스타·스레드 전권', 'SNS 전권 라벨');
    ok(C.roomAuthLabels(['youtube_upload'])[0] === '유튜브 전권', '유튜브 전권 라벨');
    ok(/class="dg-h"/.test(js) && /class="dwt"/.test(js) && /data-dm-go/.test(js), '서랍 역할군 헤더 · 1:1 역할군 칩 · 1:1 바로가기');
  }

  console.log('V) 📱 Summary → Detail Progressive Disclosure & XSS 보안 검증 (2026-12-16)');
  {
    const now = Date.parse('2026-12-16T23:00:00+09:00');
    const items = [
      {id: 'q-appr', source: 'pi1', target: 'portal', kind: 'approval', status: 'WAITING_APPROVAL',
        title: '결제 승인 요청', summary: '도메인 갱신 결제 15,000원 승인 부탁드려요',
        created_at: '2026-12-16T22:50:00+09:00'},
      {id: 'q-run', source: 'portal', target: 'gemini2', kind: 'chat', status: 'RUNNING',
        summary: '포털 UX 개선 작업 진행 중', claimed_by: 'gemini2',
        created_at: '2026-12-16T22:55:00+09:00'},
      {id: 'q-pend', source: 'portal', target: 'cue', kind: 'chat', status: 'PENDING',
        summary: '대전 맛집 리서치 정리', created_at: '2026-12-16T22:40:00+09:00'},
      {id: 'q-rev', source: 'notebook', target: 'portal', kind: 'ask', status: 'REVIEW_NEEDED',
        summary: '자동 PR 게이트 보류 건', block_reason: '테스트 확인 필요',
        created_at: '2026-12-16T22:30:00+09:00'},
      {id: 'q-to', source: 'portal', target: 'vooy', kind: 'ask', status: 'TIMEOUT_REVIEW',
        summary: '응답 없음 격리 작업', error: '20분 초과',
        created_at: '2026-12-16T20:00:00+09:00'},
      {id: 'q-done', source: 'portal', target: 'pi2', kind: 'chat', status: 'DONE',
        summary: '완료된 작업', result: '정상 완료했습니다.',
        created_at: '2026-12-16T22:58:00+09:00', finished_at: '2026-12-16T22:59:00+09:00',
        key: 'SHOULD_NEVER_LEAK', session: 'SECRET_SESSION'}
    ];
    ok(typeof C.roomKpiSummary === 'function', 'roomKpiSummary 함수 존재');
    if (typeof C.roomKpiSummary === 'function') {
      const kpi = C.roomKpiSummary(items, {running: 1, pending: 1, waiting: 1}, null, {}, {}, now);
      ok(kpi.agentsTotal === C.ROOM_AGENTS.length, 'KPI: 전체 비서 수 === ROOM_AGENTS.length');
      ok(kpi.agentsActive >= 1 && kpi.agentsActive + kpi.agentsIdle === kpi.agentsTotal, 'KPI: 가동 + 대기/유휴 === 전체 비서 수');
      ok(kpi.running === 1, 'KPI: 실행 중 1건');
      ok(kpi.pending === 1, 'KPI: 대기 1건');
      ok(kpi.approval === 1, 'KPI: 승인 대기 1건');
      ok(kpi.stalled >= 2, 'KPI: 검토/응답없음(stalled) 2건 이상');
    }
    ok(typeof C.roomPriorityItems === 'function', 'roomPriorityItems 함수 존재');
    if (typeof C.roomPriorityItems === 'function') {
      const prio = C.roomPriorityItems(items, now);
      ok(Array.isArray(prio) && prio.length === 3, '우선 카드 3건(승인·검토·응답없음)');
      ok(prio[0] && prio[0].it.id === 'q-appr' && prio[0].kind === 'approval', '1순위: WAITING_APPROVAL 카드가 맨 앞');
      ok(prio.some(p => p.it.id === 'q-rev') && prio.some(p => p.it.id === 'q-to'), '검토필요·응답없음 카드 포함');
    }
    ok(typeof C.roomDetailModel === 'function', 'roomDetailModel 함수 존재');
    if (typeof C.roomDetailModel === 'function') {
      const det = C.roomDetailModel(items[5], items);
      ok(det && det.id === 'q-done', '상세 모델: id 일치');
      ok(det.prompt === '완료된 작업' && det.result === '정상 완료했습니다.', '상세 모델: 원문·결과 포함');
      ok(typeof det.rawJson === 'string' && det.rawJson.indexOf('"q-done"') > -1, '상세 모델: rawJson 생성');
      ok(det.rawJson.indexOf('SHOULD_NEVER_LEAK') < 0 && det.rawJson.indexOf('SECRET_SESSION') < 0,
        '상세 모델: rawJson 에서 key·session 비밀 필드 제거');
    }
    ok(typeof C.roomSafeUrl === 'function', 'roomSafeUrl 함수 존재');
    if (typeof C.roomSafeUrl === 'function') {
      ok(C.roomSafeUrl('https://example.com/a?b=1') === 'https://example.com/a?b=1', 'https URL 허용');
      ok(C.roomSafeUrl('javascript:alert(1)') === '', 'javascript: URL 차단');
      ok(C.roomSafeUrl('data:text/html,<script>alert(1)</script>') === '', 'data: URL 차단');
      ok(C.roomSafeUrl('https://a.com/"onclick="alert(1)') === '', '따옴표 포함 URL 차단');
    }
    ok(typeof C.roomSafeMime === 'function', 'roomSafeMime 함수 존재');
    if (typeof C.roomSafeMime === 'function') {
      ok(C.roomSafeMime('image/png').safe === true && C.roomSafeMime('image/png').mime === 'image/png', 'image/png 허용');
      ok(C.roomSafeMime('text/html').inlineUnsafe === true, 'text/html 은 inlineUnsafe 표시');
      ok(C.roomSafeMime('image/svg+xml').inlineUnsafe === true, 'image/svg+xml 은 inlineUnsafe 표시');
    }
    // XSS: roomLinks 는 따옴표/위험 문자를 속성 밖으로 흘리지 않는다
    const linkXss = C.roomMd('[click](https://evil.com/"onmouseover="alert(1))');
    ok(linkXss.indexOf('onmouseover="alert') < 0 && linkXss.indexOf('<script') < 0, 'roomMd 링크 속성 탈출 방어');

    // DOM / HTML / CSS 구조 검증
    ok(/id="kpi-bar"/.test(html), 'room/index.html 에 상단 3초 스캔 #kpi-bar 존재');
    { const bd = js.slice(js.indexOf('function renderBoardHtml('), js.indexOf('function liveWho('));
      ok(bd.indexOf('renderPriority()') >= 0 && bd.indexOf('하는 중 ') > bd.indexOf('renderPriority()') && bd.indexOf('최근 끝난 일') > bd.indexOf('하는 중 '), '한눈에 순서: 먼저 볼 것 → 하는 중 → 최근 끝난 일');
      const pr = js.slice(js.indexOf('function nudge('), js.indexOf('function renderHead('));
      ok(/승인하러 가기/.test(pr) && /답장하기/.test(pr) && /다시 부르기/.test(pr) && /자세히/.test(pr) && !/queue_decide|approval_decide/.test(js), '먼저 볼 것마다 다음 단추가 있고, 승인은 여전히 포털 승인함에서만');
      ok(/data-fill="' \+ esc\(call\)/.test(pr), '다시 부르기는 입력칸에 채우기만 한다(저절로 보내지 않는다)');
      ok(/!\(S\.apprN && p\.kind === 'approval'\)/.test(js), '승인함 배너와 같은 승인을 두 번 보여 주지 않는다'); }
    ok(/id="detail"[^>]*role="dialog"[^>]*aria-modal="true"/.test(html), 'room/index.html 에 상세 드로어/모달 #detail (aria-modal)');
    ok(/id="detail-body"/.test(html) && /id="detail-acts"/.test(html) && /id="detail-x"/.test(html), '상세 모달 본문·액션·닫기 버튼 존재');
    ok(/function openDetail\(/.test(js) && /function closeDetail\(/.test(js), 'app.js 에 openDetail·closeDetail 함수 존재');
    ok(/function renderKpiBar\(/.test(js) && /function renderPriority\(/.test(js), 'app.js 에 renderKpiBar·renderPriority 함수 존재');
    ok(/data-det=/.test(js), '압축 카드·말풍선에 상세 열기(data-det) 연결');
    ok(/setReply[\s\S]{0,250}\$\('rep'\)/.test(js) && /clearReply[\s\S]{0,120}\$\('rep'\)/.test(js),
      'setReply·clearReply 가 #rep 배너를 올바르게 제어(#rpt 오타 수정)');
    ok(/window\.open\([^)]*noopener,noreferrer/.test(js), 'room/app.js window.open 에 noopener,noreferrer 지정');
    ok(/\.kpi-bar\b/.test(css) && /\.prio-card\b/.test(css) && /\.detail-card\b/.test(css), 'CSS 에 KPI 바 · 우선 카드 · 상세 모달 스타일 정의');
    ok(/-webkit-line-clamp:\s*2/.test(css), '압축 요약 카드 2줄 클램프(-webkit-line-clamp: 2) 적용');
    ok(/prefers-reduced-motion/.test(css), 'prefers-reduced-motion 접근성 규칙 포함');
    ok(/:focus-visible/.test(css), ':focus-visible 키보드 포커스 링 포함');

    // index.html 보안 회귀 검사: onclick 속성 안에 JS 문자열 보간('${esc(...)}') 0건
    const portalHtml = read(path.join(ROOT, 'index.html'));
    const badOnclick = portalHtml.match(/onclick="[^"]*(?:\$\{esc\(|'\s*\+\s*esc\()/g) || [];
    ok(badOnclick.length === 0, 'index.html onclick 내 JS 문자열 이스케이프 취약점 0건 (발견: ' + badOnclick.length + '건)');
    ok(/window\.open\([^)]*noopener,noreferrer/.test(portalHtml), 'index.html window.open 에 noopener,noreferrer 지정');
  }

  console.log('V-2) 📊 회의실 최근 활동을 편대 사용량 가동 신호에 반영 (2026-12-23)');
  {
    const now = Date.parse('2026-12-23T20:00:00+09:00');
    const oldSig = { pi1: { at: new Date(now - 72 * 3600e3).toISOString(), state: 'idle' } };
    const merged = C.roomMergeActivitySignals(oldSig, { pi1: 50, pi2: 85, cue: 2000 }, { heartbeat: { state: 'ok', min: 2 } }, now);
    ok(C.roomStateOf('pi1', null, merged.pi1, now) === 'na', '50분 전 활동이 있는 피원은 미확인이 아니라 비공개(가동 중)');
    ok(C.roomStateOf('pi2', null, merged.pi2, now) === 'na', '85분 전 활동이 있는 피투도 비공개(가동 중)');
    ok(C.roomStateOf('cue', null, merged.cue, now) === 'unknown', '24시간 넘은 활동(2000분 전)은 여전히 미확인');
    ok(C.roomStateOf('notebook', null, merged.notebook, now) === 'na', '노트북 하트비트도 가동 신호로 병합');
    const sum = C.roomUseSummary(['pi1', 'pi2', 'cue'], {}, merged, now);
    ok(sum.na === 2 && sum.unknown === 1, '요약 알약이 비공개 2 · 미확인 1로 집계');
    ok(Date.parse(oldSig.pi1.at) === now - 72 * 3600e3, '원본 sigs 객체는 변경하지 않는다');
  }

  console.log('O) 비밀값 하드코딩 없음 (공개 저장소)');
  const all = html + js + css + sw;
  ok(!/AKfycb[0-9A-Za-z_-]{20,}/.test(all), 'Apps Script 주소 없음');
  ok(!/AIza[0-9A-Za-z_-]{20,}/.test(all), '구글 API 키 없음');
  ok(!/[0-9a-f]{64}/.test(all), '64자리 비밀 키 모양 없음');
  ok(js.indexOf('portal_server_url') > -1 && js.indexOf('portal_server_key') > -1, '포털과 같은 저장 키를 씀(자동 인식)');
}

let finished = false;
function finish() {
  if (finished) return;
  finished = true;
  coreTests();
  console.log(`\n회의실(room/) 테스트: ${pass}건 통과, ${fail}건 실패`);
  process.exit(fail ? 1 : 0);
}
