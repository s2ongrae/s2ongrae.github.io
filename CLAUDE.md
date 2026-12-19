# 개인 포털 (s2ongrae.github.io)

보험관리툴·사전진단툴·콘텐츠 허브로 가는 허브 + 캘린더·할 일(Google Tasks)·메모(Keep 스타일). GitHub Pages 로 `index.html` 을 배포하고, 서버는 Google Apps Script 웹 앱(`apps-script/Code.gs`)이다. 메모는 Drive `김성래포털/포털_메모.json` 에 저장한다.

> **이 저장소는 공개다(GitHub Pages).** 서버 주소·비밀 키는 코드·문서·테스트에 넣지 않는다. 각 기기의 ⚙️ 서버 설정에서 입력해 localStorage 에만 있다. 보험관리툴과 **주소도 키도 별개**다.

## 💬 비서실(회의실)·오더함 요약 (상세는 `docs/ROOM_DETAILS.md`)

- **회의실** = 포털 `#order-card`(오더함이 카톡방이 됨) + 전용 앱 `room/`. 비서 14명(피원·피투·큐·큐투·부이·뷔투·키링·뮤원·뮤투·듀엣·안티·제미니·노트북·버드)과 `@전체`. 명단 정본은 **`agents.json`** → `npm run sync-agents` 로 `Code.gs`·`index.html`·`room/` 에 동기화(`npm test` 가 불일치를 막는다).
- **비서를 더하거나 역할을 바꾸면 지시문도 같이**: `docs/agents/<id>.md` 의 회의실 명단·인계 순서·"누가 뭘 맡나" 줄과 운영 문서(PROTOCOL·ONBOARDING·PLAYBOOK) 표를 고친다. `tests/agent_docs.test.js` 가 정본과 대조해 빠진 곳을 잡는다.
- **🌉 열쇠 없는 비서는 브리지 한 명이 받는다(2026-12-17)**: 버드(`bird`)는 `queue_inbox` 를 못 불러 `agents.json` 의 `bridge:"gemini2"` → 서버 `QQ_BRIDGE`. `@버드` 말은 제미니 받은편지함에 `items[].bridge` 로 뜨고 제미니의 👀·🔧 가 버드의 접수로 세어진다. `[버드 요청]` 보고자료는 서랍으로 나누지 않고 뿌리 폴더에.
- **규칙은 세 곳이 같다**: 포털 `index.html` · 서버 `apps-script/Code.gs` · 전용 앱 `room/`. 한 곳만 고치면 화면이 갈라진다(`tests/room.test.js`·`portal_integration` 이 대조).
- **서버 큐**: 오더·대화는 `Command_Queue` 시트(22칸, 노트북 `CommandQueue.gs` 와 100% 호환). 대화는 `kind:'chat'`+`target`, 승인은 `kind:'approval'`(🔔 승인함), 반응은 `Reactions` 탭. 비서는 개별 `kr-` 열쇠 또는 공용 `ag-` 열쇠, **듀엣(`claude_duet`)은 열쇠 없이 시트로**.
- **지켜야 할 것**: 노트북은 남의 오더를 집지 않는다 · 확인만 하는 답장 대신 이모지 반응 · 착수 보고는 원글을 닫지 않는다 · 승인 전 실행 금지 · 대화는 자르지 않는다(10,000자) · 시트·주소·열쇠는 코드에 두지 않는다.
- **배포할 때** `SERVER_VERSION` 을 올리고(`ping` 으로 확인) GAS 새 버전을 올린다. 작업 관제 카드·수익 카드는 제거됐다.

## 어느 PC에서 열어도 (2026-11-19)

- **시작 전에 `git pull --ff-only` 한 번.** 회사 PC와 집 노트북이 같은 `main` 을 쓴다. force·merge 로 밀지 말고, 갈라지면 멈추고 알린다.
- **구글 드라이브·OneDrive 폴더 안의 `.git` 은 만지지 않는다.** 회사 PC 코드는 `C:\dev`, 집 노트북은 기존 로컬 폴더. 드라이브는 문서·산출물 보관 전용이고 `.env`·키 파일은 드라이브 밖(`%USERPROFILE%\.freellmapi.key`)에 둔다.
- 두 기기가 같은 파일을 동시에 고치지 않는다: 코드 작업은 한 곳(집 노트북 워커 또는 회사 PC)에서만 돌리고, 커밋하면 `pcbeat hook` 이 포털 관제에 알린다.
- 게이트: 워커는 `main` 에 올리기 전에 시험·문법과 **최근 30분 원격 터치**를 확인한다(겹치거나 시험을 못 돌렸으면 `auto-review/<order_id>` 로 보류).

## 작업 규칙 (반드시)

- 수정 후 `npm test` (정적 검사 + 명단 동기화 검사 + 테스트 18종 — 목록은 `tests/run-all.js`) 가 전부 ✅ 인지 확인한다. 처음이면 `npm install`.
- 실패하면 앱 버그인지 테스트 실수인지 먼저 가려서 말한다. 검사를 약하게 만들어 통과시키지 않는다.
- 새 기능·수정에는 테스트를 같이 추가하고, 가능하면 고치기 전 파일에서 실제로 실패하는지 확인한다.
- **PR 을 머지하면 `CHANGELOG.md` 한 줄은 자동으로 남는다**(워크플로 → `tools/changelog.js`, 머지 후 `main` 에 커밋). 그러니 그 줄을 손으로 고치지 말고 **PR 제목은 한 일을 드러내게 쓰고, 본문 첫 줄을 한 줄 요약**으로 쓴다(그 첫 줄이 기록된다). 워크플로 초안은 `tools/changelog-workflow.yml` — `.github/workflows/changelog.yml` 로 옮겨야 돈다(GitHub App `workflows` 권한 때문에 이 저장소 자동화가 직접 못 만든다).
- 화면에 넣는 값은 `esc()` 로 (캘린더 초대 제목은 다른 사람이 정할 수 있는 값이다). 메모 색상은 허용 목록(`MEMO_COLORS`)만.
- 사용자는 "메모는 날아가면 안 된다"고 했다. 메모 저장·동기화 로직은 특히 조심하고, 바꾸면 테스트를 늘린다.

## 구조

- `index.html`: 헤더(보험관리툴·사전진단툴·콘텐츠 허브·스마트스토어 링크 — 폰에서는 아이콘만, ⚙️ 서버, 상태등 3개) / 할 일(목록 탭, 추가, 완료, 삭제) / 캘린더(월 보기, 날짜 클릭 → 일정 보기·추가·삭제) / 메모(추가·편집·색상·고정·삭제) / 🤖 노트북 오더함(오더 접수·승인/거절·결과 타임라인).
- 서버 호출은 `serverCall(action, payload)` 하나로 통일 — **`key`(64자 키)가 있으면 키, 없으면 `session`(구글 로그인)** 하나만 싣는다. 할 일·캘린더용 `post()` 는 예외 대신 `{ok:false, code:'noconfig'|'unauthorized'|'trial_limited'|'session_scope'}` 를 돌려준다.
- 서버 설정이 없으면 서버 요청을 보내지 않고 이 기기 메모만 보여준다(로그인 문을 띄운다).
- 🔐 서버 인증: 사람은 **구글 원클릭 로그인**(`gis_login` → 12시간 서명 세션. **관리자 이메일만 들어온다 — 2026-12-14 부터 체험 없이 그 밖의 계정은 막는다**, `AUTH_ALLOW_TRIAL=1` 속성이면 예전 3일 체험)으로, 비서·자동화는 예전 64자 비밀 키로 들어온다. 판정 규칙은 `apps-script/GisAuth.gs`(순수 모듈 — Node 시험과 GAS 가 같은 파일을 쓴다), 설계·발급 절차는 `docs/GOOGLE_GIS_AUTH_SPEC.md`, 명단은 Drive `김성래포털/포털_인증.json`.
  · 브라우저 쪽 공통 규칙은 **`auth-client.js`** 한 곳(열쇠 없는 세 문·세션 저장·화면 판정·GIS 버튼) — 포털과 `/room/` 이 같이 쓴다. 클라이언트 ID·이메일을 코드에 쓰지 않는다(서버 `auth_config` 만).
  · **세션으로 여는 데이터 액션은 `Code.gs` 의 `SESSION_SCOPE` 표에 있는 것만.** 표에 없으면 `session_scope`. 개인 데이터(메모·일정·오더)는 **관리자 역할만**(다른 계정에 레이 님 개인정보가 새지 않게) — 사용자별 분리 전까지. 키와 세션이 같이 오면 **키가 이긴다**.
  · 시험: `tests/gis_auth.test.js` · `tests/gis_server.test.js` · `tests/gis_session.test.js`(권한 범위) · `tests/gis_ui.test.js`(화면·배선). 표를 고치면 세 곳(`Code.gs`·`auth-client.js` `state()`·스펙 §8-1)을 같이 고친다.

## 사전진단툴 (`prediag/index.html` → https://s2ongrae.github.io/prediag/)

- **다른 앱(가계부·보험관리툴·포털)으로 가는 링크를 이 화면에 넣지 않는다**(고객이 직접 쓰는 화면이라서, 사용자 결정 2026-11-06). 반대로 세 앱의 헤더에는 이 툴로 가는 🩺 링크가 있다. `tests/prediag.test.js` 가 지킨다.
- 고객이 직접 채우는 4단계(기본정보 → 알릴의무 → 리스크 진단 → 제출). 예전엔 Netlify(`dreamy-chebakia-206c7a.netlify.app`)에 파일만 있었고, 2026-11 이 저장소로 옮겼다.
- React 18 + Babel standalone(브라우저에서 JSX 변환). 계산 함수는 `// <PREDIAG_CORE>` 일반 스크립트 구간에 있고 `tests/prediag.test.js` 가 그 구간을 뽑아 검증한다(표시 지우지 말 것).
- 보험나이: 주민번호 앞 6자리 + 뒷자리 첫 숫자(세기·성별)로 생년월일 → 만 나이 + 직전 생일 후 6개월 이상이면 +1 (`insAgeFromRrn`). "만 ○세"로 표시하지 않는다(보험나이는 만 나이가 아님).
- 제출은 Formspree(`FORMSPREE_ID`)로 설계사 메일에 간다. **주민번호는 앞 6자리 + 뒷자리 첫 1자리(총 7자리)만 받는다(사용자 결정 2026-11-20 — 보험나이·성별 계산에 그것이면 충분. 전체 번호는 가입 신청 때만)**. 대신 "암호화되어 안전" 같은 사실과 다른 문구는 쓰지 않는다. 건강 정보(알릴의무)는 민감정보라 별도 동의 체크는 아직 없음(사용자에게 제안만 함).
- Formspree 에 허용 도메인을 걸어 두었다면 `s2ongrae.github.io` 를 추가해야 전송된다.

## 폰 화면 (2026-11-15)

- **헤더는 폰(≤700px)에서 한 줄**이다: 브랜드(8px) · 링크 4개는 아이콘만 · ⚙️는 아이콘만(`.header-right .app-link span` 숨김). 긴 날짜(`#today-str`)는 폰에서 숨긴다(달력에 있음). **아이콘 폭이 아슬아슬해서 함부로 늘리지 말 것** — 390·375·360px 에서 겹치지 않는 것이 기준이고, 349px 이하에서는 브랜드를 숨긴다. 상태등 칩은 폰에서 34px 높이로 키워 손가락으로 누르기 쉽게.
- **폰 달력(≤560px)은 칸에 글자를 넣지 않는다**: 일정 있는 날은 점(`.day-dots`, 하루 4개까지·색은 칩과 같은 순서)만, 이름은 달력 아래 `이번 달 일정 N일 · M건` 접이식 목록(`.cal-agenda`, `renderCalAgenda`)에서 읽는다. 두 글자로 잘린 칸 글자("가…")가 오히려 못 읽었기 때문. 목록 행을 누르면 그 날 일정 모달이 열린다. 데스크톱은 지금처럼 칸에 글자를 그대로 보여준다(`.day-ev`).
- **hover 가 없는 화면**(`@media(hover:none)`)에서는 `.memo-card-actions`(📌 고정)를 늘 보이게 — `opacity:0` 이면 폰에서 버튼이 사라진다.
- 폰에서는 카드 여백 16px, 모달 여백 20px·겹침 12px, 체크박스 20px, 달력 ‹오늘› 버튼 36px 높이, 페이지 아래 `env(safe-area-inset-bottom)`.
- 테스트: `portal_integration` N2)절이 점·목록·접이식 제목·이스케이프·폰 전용 CSS 를 지킨다. 폰 CSS 를 바꿀 때 `day-dots`/`cal-agenda` 규칙 문자열도 같이 고친다(정규식으로 검사).

## 메모 동기화
- **2026-11-15 점검으로 고친 규칙 (`memo-safety` 테스트)**: 메모 편집·삭제·고정은 목록 위치가 아니라 **메모 id** 로 찾는다(`editId`, `data-id` — 편집 중 동기화로 순서가 바뀌면 다른 메모를 덮어썼음). `lsSet` 은 성공 여부를 돌려주고 저장 공간이 차면 체크포인트를 비운 뒤 재시도, `commitMemoBase` 는 메모가 이 기기에 저장되지 않았으면 기준을 바꾸지 않는다. `_syncMemosOnce` 는 저장 전에 받은 Drive 상태를 기준으로 남긴다(충돌 후 재시도 때 다른 기기 최신 메모를 덮어쓰던 문제). 할 일 추가·완료는 `d.ok` 를 확인하고 실패하면 입력을 남긴다. 사전진단툴 외부 스크립트 3개는 cdnjs 공식 SRI(sha512) + `crossorigin` — 버전을 바꾸면 해시도 새로.


- `// <MEMO_CORE>` ~ `// </MEMO_CORE>` 구간은 순수 함수다. 테스트가 이 구간을 뽑아 검증하므로 표시를 지우지 않는다.
- 메모 = `{id, title, body, color, pinned, updatedAt}`. 예전 메모(id 없음)는 내용 해시로 고정 id 를 붙인다(`normalizeMemoList`) → 어느 기기에서든 같은 id.
- 3-way 병합(`mergeMemos`)은 보험관리툴과 같은 규칙 + 삭제 기록(60일). 순서: 서버에서 새로 온 메모(최신순) → 이 기기 순서.
- 이 기기: `portal_memos_v3`(예전 `portal_memos_v2` 를 이어받음), `portal_memo_tombs`, `portal_memo_base`, 체크포인트 `portal_mcp_*`(최대 3개, ⚙️ 창에서 복원). 서버 주소·키: `portal_server_url`, `portal_server_key`.
- 저장은 즉시 로컬 + 1초 뒤 동기화(`persistMemos`). 체크포인트 복원은 force 저장.

## 상단 링크·상태등 (2026-11-15)

- 헤더 링크는 **4개 고정 순서**: 보험관리툴 · 사전진단툴 · 🎬 콘텐츠 허브(`s2ongrae.github.io/content-hub/`) · 🛍️ 스마트스토어. (`/gaegyebu/` 헤더 링크는 404·개인 재무 데이터 비공개 결정으로 2026-12-19 제거 — 오더 작업 위치 `gaegyebu` 는 그대로 둔다.)
- **스마트스토어는 주소를 넣기 전엔 열리지 않는다**: `localStorage.portal_store_url`(https 만) → 없으면 `.off` 점선 + 클릭 시 "⚙️ 설정에 넣어주세요" 안내만. 주소는 ⚙️ 창의 "이 링크만 저장"으로 저장한다(서버 연결 테스트와 무관).
- **상태등 3개** = 노트북 응답 · 밀린 명령 · 토스 동기화. 서버 `queue_status` 한 번으로 읽고 **이 기기에 5분 캐시**(`portal_qstatus_cache`). 배지 클릭 = 강제 새로고침.
- **빨간 에러를 보여 주지 않는 경우**: ① 서버 설정 전(`reason:'noconfig'`) ② 서버가 아직 `queue_status` 를 모르는 예전 배포(`reason:'unsupported'`) → 셋 다 `미연결 (세팅 대기)` + 무엇을 하면 되는지 title 로 안내.
- **연결된 응답만 5분 캐시(2026-11-27 고침)**: 예전엔 실패(`connected:false`)도 `portal_qstatus_cache` 에 담아 5분간 반복 호출을 막았는데, **한 번의 일시 타임아웃·오류가 5분 동안 `미연결 (세팅 대기)` 로 굳었다**. 지금은 `data.ok && data.connected === true` 일 때만 담고, `qstatFresh` 도 `connected === true` 인 캐시만 신선하다고 본다(예전 버전이 남긴 실패 캐시는 무시하고 즉시 다시 받아옴). 실패는 캐시하지 않으므로 탭 복귀·새로고침·배지 클릭 때마다 서버를 다시 부른다 — 서버가 다시 살아나면 바로 초록이 된다.
- **실패 이유를 구분해 안내한다(2026-11-27)**: `unsupported`(예전 배포 → 재배포 안내) · `auth`(키 오류 → ⚙️ 키 다시 입력) · `error`(일시 오류 → 눌러서 다시 확인) · `noconfig`(설정 전). 일시 오류를 '예전 배포 — 재배포'라고 잘못 말하지 않는다.
- 임계값(Code.gs): 노트북 초록 5분 이내 / 노랑 1시간 이내 / 빨강 그 뒤. 밀린 명령은 TIMEOUT_REVIEW 1건 이상, PENDING 15분 초과 = 빨강, PENDING 2건 이상·승인 대기 1건 이상 = 노랑. 토스는 1일 이내 초록 / 3일까지 노랑 / 4일+ 빨강.
- **시트 시각은 '노트북 생존'의 근거가 아니다(2026-11-18 개정)**: 노트북 `heartbeat.json` 은 노트북 디스크에만 있어서, `HEARTBEAT_FILE_ID` 가 없으면 `queue_status` 는 `heartbeat:{state:'unknown', source:'sheet', approx:true, reason:'no_heartbeat', min, at}` 로 답한다. 화면은 노트북 배지를 **회색 '신호 없음'** 으로 두고 시트 활동을 '오더를 넣은 흔적'으로만 title·보조줄에 적는다. 피클이 오더를 넣기만 해도 초록이 되던 거짓 안심을 없앴다(실전점검 2026-11-18 P0).
- **검토 필요(REVIEW_NEEDED) 카드**: 차단 사유·변경 요약·바뀐 파일·브랜치와 compare 링크에 더해 `[⧉ 병합 1줄 복사]` 버튼(`ordMergeCmd` → `git fetch && git merge origin/auto-review/<id>`)을 둔다. 브랜치 칸이 비면 오더 id 로 만들고, `main` 같은 다른 브랜치는 받지 않는다. 클립보드는 https 에서만 동작하므로 실패하면 임시 입력칸 선택 복사 → 안내 순서로 떨어진다.

## ☀️ 오늘의 브리핑 — 어제·오늘·앞으로 (2026-12-03, 레이 님 "일일 브리핑처럼")

- 포털 카드 순서(2026-12-08 검토): 🔔 승인함(결정할 것, 비면 한 줄) → ☀️ 오늘의 브리핑 `#day-card` → 🤖 비서 현황(`#brief-card`, 예전 이름 '오늘 브리핑' — 두 카드가 같은 이름이라 헷갈려 바꿈). `#day-card` 는 맨 위가 아니라 승인함 아래다.
- 포털 맨 위 `#day-card`. 서버를 새로 부르지 않고 이미 읽는 값을 화면에서 합친다: 할 일(`DAY_TASKS` ← `renderTasks`) · 일정(`dayLoad` 가 이번 달(+7일 뒤가 다음 달이면 그 달)을 `getCalendarEvents` 로 읽음) · 오더함(`ORD_ITEMS`) · 승인함(`APPR`). 계산은 순수 함수 `dayModel(now, tasks, evMap, items, appr)`.
- 세 칸(`<details>`): ⏪ 어제 한 일(어제 `DONE` 오더를 작업 위치로 🛒🎬📒🏦🖥️📋 묶음 + 대표 한 줄) · ▶️ 오늘(일정·오늘까지 할 일·실행 중·대기·결정 대기, 기본 펼침) · ⏩ 앞으로 7일. '비서 한마디'(`#day-hint`)는 규칙 문장(결정 대기 → 오늘 일정 → 오늘 할 일, 최대 3개 — 토큰 0원, 재료 없으면 지어내지 않음).
- **한계**: 어제 한 일은 `queue_list` 최근 20건 안에서만 센다(화면이 '최근 N건 기록 안에서 센 결과'라고 밝힌다). 정확히 세려면 서버에 읽기 전용 `daily_digest`(어제 DONE 집계)가 필요 — **2026-12-03 에 `daily_digest` 로 추가함(재배포 필요)**.
- **`daily_digest`(서버 `2026-12-03.digest`, 읽기 전용·세션 owner)**: 최근 1,000줄에서 그 날(기본 한국 어제) `DONE` 이 된 일을 작업 위치·종류별로 센다(대화는 `chats_done` 으로 따로, payload·시트 ID 안 내보냄). 화면은 이게 오면 `exact` 로 표시하고, 예전 배포면 최근 오더 20건으로 어림한다. 테스트 `portal_server` **34-d)절**.
- 테스트: `portal_integration` **AM)절**.

## 서버 (Code.gs)

- POST 전용, 모든 요청에 비밀 키. `doGet` 은 안내 문구만.
- 동작: `ping`, `getTaskLists`, `getTasks`, `addTask`, `completeTask`, `deleteTask`, `getCalendarEvents`(ym), `createEvent`, `deleteEvent`, `cal_list` / `cal_create` / `cal_update`(🗓️ 비서·큐 전담 일정 API — 2026-11-26, **삭제는 없다**), `loadMemos`, `saveMemos`(baseRev, force), `queue_status`(읽기 전용), `agent_status`(읽기 전용 — 드라이브 피클 상태 + `direct`·`pc` 비트 + `beat_targets`), `queue_list` / `queue_enqueue` / `queue_decide` / `queue_claim` / `queue_done`(오더함), `agent_beat`(기기 상태 비트 — `target:'direct'|'pc'`, `stale_min` 5~240, `source`), `usage_get` / `usage_set` / `usage_report`(📊 비서 사용량), `agents_get` / `agent_save`(👥 참여 비서 명부·담당), `webhook_set`(🔔 외부 비서 웹훅 주소 — ScriptProperties), `reward_summary` / `reward_list` / `reward_add` / `reward_remove`(💰 수익 기록 — 2026-12-07, 아래 「💰 수익 현황」). GET 읽기는 `ping`·`queue_status`·`queue_list`·`queue_head`·`queue_brief`·`queue_inbox`·`approval_list`·`usage_get`·`agents_get`·`webhook_last`·`auth_link`·`reward_summary` 열두 개(`GET_ACTIONS`).
- **일정 API(2026-11-26)**: 큐가 직접 부른다. 날짜는 'YYYY-MM-DD'(종일)·'YYYY-MM-DDTHH:mm'·공백 형식, 시간대 생략 시 `Asia/Seoul`. **종일 `end` 는 마지막 날(포함)** — `cal_list` 결과를 `cal_update` 에 그대로 넣어도 하루 밀리지 않는다. `cal_create` 는 같은 제목·같은 시작이면 `duplicate:true` 로 기존 id 를 돌려주고(`allowDuplicate:true` 로 해제), `cal_update` 는 안 보낸 값을 그대로 둔다. 기간 상한 62일. **삭제 액션은 없다** — 지우는 일은 화면(`deleteEvent`)에서만.
- **`agent_beat`(2026-11-18)**: `target` 이 없으면 `direct` — 예전 `$PROFILE free` 함수와 그대로 호환된다. 파일은 `포털_agent_직접.json` / `포털_agent_pc.json` 두 장(같은 스키마·이력 8건·`qqMask_` 가림). `agent_status` 는 둘을 `direct`·`pc` 블록으로 내려주고 `beat_targets` 로 **이 배포가 pc 를 아는지** 알려준다(화면이 재배포 안내를 고를 때 씀).
- **오더함은 `work/hub-agent/gas/CommandQueue.gs` 와 100% 호환**이어야 한다: 같은 22칸(`CQ_COLS`), 같은 상태값(`PENDING`·`WAITING_APPROVAL`·`RUNNING`·`DONE`·`FAILED`·`REJECTED`·`EXPIRED`·`TIMEOUT_REVIEW`), 같은 `Audit_Log` 11칸, 같은 payload 해시(canonical JSON 의 SHA-256 — 워커 `lib/approval.js` 와 같은 값). 바꿀 때는 양쪽을 같이 고친다.
- 오더함 화이트리스트는 `git_pull`·`toss_sync`·`claude_prompt` 셋뿐(`QQ_TYPES`). `git_push`·`smartstore_api_relay` 는 포털에서 접수하지 않는다. 작업 위치는 `QUEUE_WORKSPACES`(선택, 없으면 `gaegyebu,content-hub,insurance-manager,smartstore-hub`).
- `claude_prompt` 의 payload 는 `{prompt, mode}` 이고, 엔진을 골랐으면 `engine` 이 더 붙는다(`{prompt, mode, engine}`). **payload 해시는 engine 까지 묶는다** — 승인 뒤 엔진이 바뀌면 노트북이 거절한다.
- 오더함은 시트를 **쓰기도** 한다 — 쓰기는 `getScriptLock()` 안에서만(못 잡으면 `busy`). 이 잠금은 워커 스크립트의 잠금과 별개라서, 승인은 `WAITING_APPROVAL` 줄만 건드리고 쓰기 전에 그 줄을 다시 읽어 판단한다. 시트 ID 는 여전히 스크립트 속성에만.
- `queue_status` 는 시트·드라이브를 **읽기만** 한다. 시트 ID·파일 ID 는 **스크립트 속성**에만: `QUEUE_SHEET_ID`(Command_Queue 가 있는 스프레드시트), `HEARTBEAT_FILE_ID`(선택). 응답에 ID 는 넣지 않고, 못 읽어도 예외 대신 `state:'unknown'`.
- 토스 동기화 날짜는 드라이브 `가계부/가계부_주식스냅샷.json` 의 `latest.date`(없으면 파일 수정 시각)에서 읽는다 — 가계부 서버와 같은 파일이라 추가 설정이 없다.
- 입력 검사: 월·날짜·시간 형식, ID 길이, 제목 길이. 종료 시간이 없거나 시작보다 빠르면 1시간짜리로.
- 메모 저장: 잠금, rev 확인, 절반 아래로 줄면 `shrink` 거부, 하루 1회 백업(14일), 손상 파일 보호.
- Apps Script 서비스(+)에 **Tasks API** 가 추가돼 있어야 한다.

## 📡 현황판 `/board/` (2026-12-15, 사용자 "AI 한도·플래너북 서버를 한곳에서, 폰에서도")

- 화면 `board/`(index.html·app.js·app.css), 들어가는 곳은 포털 상태줄 맨 앞 `📡 현황판` · 폰 앱 아이콘 길게 누르기(manifest `shortcuts`). 별도 앱(manifest)으로 만들지 않는다 — 포털 scope 안이라 설치가 막힌다.
- 흐름: 집 노트북 `hub-agent/notebook-agent/lib/status_board.js` 가 15분마다 `board_push` → 드라이브 `포털_현황판.json`(비공개) → 화면이 `board_get`(관리자만). **플래너북 접속·DB(`/api/health`)는 서버가 직접** 본다(화면을 열 때, 5분 캐시 · ⟳ 는 1분).
- 열쇠 `board`(회의실 ⚙️ → 🔑 → 📡 현황판 수집기): `ping`·`board_push` 만. 비서 공통 목록(`AGENT_ALLOWED`)도 안 열린다.
- 숫자를 만들지 않는다: 모르면 `state:'unknown'` → '확인 안 됨', 초기화가 지난 한도는 옛 %를 지우고 '새 값 기다리는 중', 보고가 45분 넘게 끊기면 흐리게 + '보고가 멈췄어요'만 말한다.
- 브라우저에서 GitHub API 를 부르지 않는다(예전 관제 카드가 시간당 60회 한도로 깨진 이유). 노트북이 `gh` 로 읽어 올린다.
- 프로젝트 카드(2026-12-16): 열린 PR·최근 작업은 노트북이 `gh` 로, 할 일 초안은 `hub-agent/notebook-agent/seeds/board-projects.json`. 화면에서 고치면 `board_note`(관리자만)가 `포털_현황판_할일.json` 에 저장하고 그때부터 초안 대신 그것을 쓴다. `base`(내가 본 저장 시각)가 다르면 `conflict`.
- 직접 적는 한도(2026-12-16): 제미나이 앱·Flow·클로드 API·GCP 요금은 자동으로 읽지 못해 `board_manual` 로 적는다(`포털_현황판_직접.json`). 항목은 서버 `BD_MANUAL` 과 화면 `MANUAL` 을 같이 고친다. 안티그래비티(`agy usage`)와 제미나이 앱은 한도가 따로다.
- 플래너북 사용자 합계(2026-12-16): 노트북이 읽어 `board.users` 로 올린다. 서버 `BD_USER_KEYS` 의 숫자 칸만 저장하고 이름·메일은 담지 않는다.
- 시험 `tests/board.test.js`. 남은 단계: Cloud Run/Cloud SQL 사용량 · 텔레그램 알림.

## 💰 수익 현황 (2026-12-07, 레이 님 "오늘 얼마 벌었는지 / 무엇을 해서 / 누적은")

- **화면 카드는 2026-12-16 제거** — 레이 님 "쌀먹 대시보드 없애.. 별로여 돈도 안벌리고". `#reward-card`·`renderReward`·`rewardLoad`·`rewardAdd`·`rewardRemove`·`rw-*` CSS 와 `bootData` 의 `rewardLoad()` 호출을 지웠고 `portal_integration` AN)절(화면 시험)도 함께 정리했다. **서버 API 와 `Rewards_Log` 는 그대로** — 비서 열쇠·파트너스 정산 대사(`tools/partner_reconcile.js`)가 계속 쓴다. 아래는 지운 화면의 사양 기록이다.
- (지운 화면) 오늘의 브리핑 **바로 아래** `#reward-card`. 서버 `reward_summary` 한 번으로 ⓐ 오늘·이번 달·누적 타일 ⓑ 최근 7일 막대 ⓒ 실행 중인 루틴 칩 ⓓ 내역 표(일시·유형·플랫폼·내용·금액)를 그린다. ⟳ 은 `rewardLoad(true)`, 1분 캐시(`RW_TTL`).
- **저장은 Google Sheets 한 탭 `Rewards_Log`** — 14칸 `id·date·at·kind·platform·label·amount·unit·status·memo·dedupe_key·source·created_at·updated_at`. 탭이 없으면 **첫 요청이 머리글과 함께 만든다**(자동 초기화). 다른 내용이 든 탭은 덮어쓰지 않고 `schema` 로 거절한다.
- 시트 ID 는 **스크립트 속성에만**: `REWARD_SHEET_ID`(전용 시트) → 없으면 `QUEUE_SHEET_ID`(오더함과 같은 스프레드시트에 탭만 추가). 둘 다 없으면 `noconfig` — 화면은 "QUEUE_SHEET_ID 를 넣으면 켜져요"로 안내한다.
- **원과 포인트를 섞지 않는다**: `amount` + `unit`(`KRW`|`POINT`)로 저장하고 합계도 따로 센다(`today:{krw,point,count}`). 합계에 드는 것은 상태 `done` 뿐 — `running`·`planned`·`failed` 는 루틴 칩과 내역에만 보이고 금액은 흐리게 표시한다.
- 유형 코드는 `survey`·`quiz`·`attendance`·`affiliate`·`etc`(설문·퀴즈·출석·제휴·기타), 한글 이름도 받는다(`제휴`·`파트너스` → `affiliate`). **제휴는 파트너스 정산 수익이라 `unit:'KRW'` 로만 넣는다**(포인트와 섞으면 거짓 숫자가 된다). `dedupe_key` 는 정산 확정 건 기준 `aff:{프로그램}:{정산월}:{정산ID}`. 서버 `RW_KINDS`·`RW_STATUS` 와 화면 `RW_KIND` 의 이름이 같아야 한다(다르면 두 화면이 다르게 부른다).
- `reward_add`: 날짜(`date` YYYY-MM-DD, 없으면 오늘)·시각(`at` YYYY-MM-DDTHH:mm, 없으면 지금 — 다른 날이면 00:00)·금액 0~1,000만·`dedupe_key`(80자). **같은 dedupe_key 는 새 줄을 만들지 않고 기존 줄을 돌려준다**(자동화가 같은 보상을 두 번 보고해도 한 줄). 응답에 갱신된 `summary` 가 실려 화면이 한 번 더 읽지 않는다.
- `reward_remove`: 줄을 지우지 않고 `status='deleted'` 로만 바꾼다(오타를 시트에서 되돌릴 수 있게). 두 번 지워도 `already:true`, 없는 id 는 `not_found`.
- 쓰기는 `LockService` 잠금 안에서만, 읽기는 잠금 없이. 시트는 최근 `RW_MAX_ROWS`(5,000)줄까지만 읽는다. 응답에 시트 ID 는 없다.
- **세션 권한**: 네 액션 모두 `SESSION_SCOPE` `owner`(관리자 역할만) — 체험 계정에 레이 님 수익이 새지 않게. 읽기 `reward_summary` 만 `GET_ACTIONS` 에 있다(비서가 가볍게 훑는 길), 쓰기 2종은 POST 전용.
- **비서 열쇠(2026-12-10)**: `AGENT_ALLOWED` 에 `reward_summary`·`reward_list`·`reward_add` 를 열었다(예전엔 비서 키로 부르면 `code:'scope'`). 읽기는 오늘·누적 요약과 목록까지, 쓰기는 **자기 이름으로만** — `agentPin_` 이 `source` 를 `agent:<id>` 로 덮어 본문의 `source`(portal·다른 비서)로 사칭할 수 없고, `dedupe_key` 중복 방지도 그대로 탄다. **`reward_remove` 와 `status:'deleted'` 는 열지 않는다**(지우기는 사람 몫 — AGENT_ALLOWED 밖 · `rwItem_` 이 `bad_status`). GET 은 `reward_summary` 만(목록·기록은 POST 전용). 테스트 `portal_server` **37-3)절**. 배포 필요(`SERVER_VERSION` = `2026-12-10.reward-agent`).
- 예전 배포면 "알 수 없는 요청" → 화면이 **Code.gs 재배포**를 안내하고 빈 칸으로 남는다(빨간 오류 아님). `SERVER_VERSION` 은 `2026-12-10.reward-agent`.
- 테스트: `portal_server` **37)절**(자동 초기화·중복 키·원/포인트 분리·기간/유형 필터·입력 검사 14종·지우기·권한·GET·남의 탭 보호) · **37-2)절**(제휴 유형 — 한글 이름·별칭·유형별 합계·중복 키·목록 필터·손으로 넣은 줄·모르는 유형 거절). 화면 시험(`portal_integration` AN)절)은 카드 제거와 함께 2026-12-16 지웠다.

## 🤝 파트너스 정산 대사 (2026-12-08, 레이 님 `Q-20261208-155316-4xxb`)

- 매월 **15일 네이버 쇼핑커넥트(22일 마감 → 익월 15일 입금) · 25일 쿠팡/세시간전** 정산서와 `Rewards_Log` 제휴 기록을 **±0원**으로 맞춘다. 도구 `tools/partner_reconcile.js`, 스펙 `docs/PARTNER_SETTLEMENT_RECONCILIATION_SPEC.md`, 예시 `docs/examples/partner-settlement-2026-11.sample.json`.
- 차액 3분류: **원천세 3.3%**(기록을 세전으로 넣음) · **취소·반품**(done 으로 남은 취소 건) · **이월**(다음 달로 넘어감 / 지난달 이월분 입금). 후보 금액의 **정확한 조합**이 맞을 때만 설명으로 인정하고, 아니면 `unexplained`(종료 코드 2)로 남긴다 — 억지 분류 금지, 모르는 값은 사람에게.
- 입력: 정산서 JSON(`net_krw` 지급액 · `gross/tax/cancel/carry/carry_in` 선택 · `items[].id` 면 건별 대사) + `Rewards_Log` CSV(14칸 머리글까지 복사). 기록의 정산 키는 `aff:{프로그램}:{정산월}:{정산ID}` 이고, 정산ID 로 찾은 줄은 키의 월이 달라도 인정하되 경고한다.
- **읽기 전용** — `reward_add`/`reward_remove` 를 대신 부르지 않는다. 리포트의 `actions` 로 무엇을 할지(넣을 금액·정산 키·지울 id)만 알려 준다. 쓰기는 레이 님 승인 뒤(설계안 §5.3 `reward_report`).
- 정산서·CSV 에는 계좌·주민번호가 섞이기 쉽다 — 공개 저장소·슬랙·포털에 올리지 않고 작업 공간에서만 쓴다.
- 쿠팡·세시간전의 마감일·정산 대상 월은 **확인 전이라 비워 둔다**(`PROGRAMS.coupang.close_day === null`) — 지어내지 않는다.
- 시험: `tests/partner_reconcile.test.js` **69건**(표·달력·±0원·3분류·조합·건별·CSV·CLI·입력 오류). `npm test` 에 포함.

## 배포

- 앱: `index.html` 을 GitHub 에 올리면 끝.
- 서버: `apps-script/` 에서 clasp 로 배포한다. `clasp push` → `clasp version "설명"` → `clasp list-deployments` 에서 `@HEAD` 가 아닌 배포 id 로 `clasp redeploy <id> -V <새 버전> -d "설명"`. `apps-script/.clasp.json` 은 git 에 안 올린다. 편집기로 할 때는 Code.gs 를 붙여 넣고 배포 관리 → 새 버전. 보안 설정을 처음 할 때만 새 배포 + `createSecretKey` + 옛 배포 보관.
- **`queue_status`·오더함을 처음 배포할 때**: `SpreadsheetApp` 을 쓰므로 권한 승인을 한 번 다시 받아야 한다(배포 관리 → 새 버전 → 승인). 그리고 스크립트 속성에 `QUEUE_SHEET_ID` 를 넣어야 상태등·오더함이 켜진다. 배포 전에는 화면이 `미연결 (세팅 대기)` / 재배포 안내로 남는다(정상).

## 홈 화면 앱 아이콘 (PWA, 2026-11-15)

- 폰 홈 화면에 "김성래 포털"(라벨 "성래포털") 앱처럼 추가된다. `manifest.webmanifest`(뿌리) — `start_url`·`scope` 는 `./`, `display: standalone`, `background_color #F0F4FF`·`theme_color #FFFFFF`(헤더가 흰색이라 상태바도 흰색).
- 아이콘 `icons/icon-192.png`·`icons/icon-512.png`: 남색 그라데이션 + 골드 `P` 모노그램 + 얇은 골드 링. 꽉 찬 배경 + 가운데 글자라 `purpose: any maskable` — 안드로이드가 동그라미·스퀘어클로 잘라도 안전(링 r=374/1024 < 안전 반지름 410). `index.html` head 에 manifest·icon·apple-touch-icon·theme-color·mobile-web-app-capable.
- **Service Worker 는 일부러 넣지 않는다** — 캐시가 꼬여 예전 화면이 남는 걸 막으려고. 나중에 오프라인 캐시가 필요하면 버전 붙인 SW 를 따로 설계한다(지금은 금지). `tests/pwa.test.js` 가 이 금지와 매니페스트·아이콘 실제 크기를 지킨다.
- **`id` 는 루리 `/` 로 못박았다(2026-11-28)** — `./` 를 풀면 같은 값이지만, `start_url` 을 나중에 건드려도 설치된 앱의 정체성이 따라 움직이지 않게 한다.

## 📲 두 앱의 설치 충돌 — 포털(`/`)과 회의실(`/room/`) (2026-11-28, 사용자 "설치 눌르려는데 이미 있다고 안 깔리고 포털만 열려")

- **증상**: 폰 Chrome 에서 `https://s2ongrae.github.io/room/` 를 열고 "앱 설치"를 누르면 **"이미 설치됨"** 이 뜨고 **포털 앱만** 열린다.
- **원인(브라우저 쪽 — 코드 버그 아님)**: 포털 앱의 `scope` 가 뿌리 `./`(=`/`)라 `/room/` 을 **감싼다**(중첩 scope). Chrome 문서가 같은 증상을 그대로 적었다 — web.dev 「Building multiple PWAs on the same domain」: *Installation Promotion: … the browser won't show the install promotional banners … the workaround is to install the inner app manually or **install the inner app first, before the outer app*** · *Link Capturing: The outer app may capture URLs that belong to the inner app*. `manifest.id` 로 정체성은 갈리지만(`/` vs `/room/`) scope 중첩은 남는다.
- **코드 쪽에서 지킨 것**: 두 매니페스트의 `id` 가 서로 다르고(포털 `/`, 회의실 `/room/`) · 회의실 `start_url`·`scope` 는 `/room/` · 회의실 SW 등록 scope 는 `./`(=`/room/`) · 뿌리에는 SW 가 없다(가로챌 것 없음). `tests/pwa.test.js` **E)절**이 이걸 잠근다.
- **폰에서 지금 설치하는 길(코드 변경 없이)**: ① Chrome 설정 → 앱 → **'성래포털' 삭제**(대화상자의 *사이트 데이터도 삭제* 는 **체크하지 않는다** — localStorage 의 서버 주소·키가 지워진다) ② `s2ongrae.github.io/room/` 열고 메뉴 → **앱 설치** → "AI 회의실" ③ 다시 `s2ongrae.github.io` 열고 앱 설치 → 포털 재설치. 안쪽 앱을 먼저 깔면 바깥 앱은 문제없이 깔린다.
- **근본 수정(미적용 — 결정 필요)**: 포털 앱 `scope` 를 `/index.html` 로 좁히면 중첩이 사라져 `/room/` 이 그냥 설치된다. 대신 포털 앱이 `/` 링크를 더는 붙잡지 않고, 매니페스트가 바뀐 뒤 앱을 한 번 열어 WebAPK 업데이트를 받아야 한다. 가장 권장되는 방식은 **별도 origin**(서브도메인·다른 호스팅)에 회의실 앱을 두는 것 — 그러면 충돌이 원천적으로 없다.
- 참고: Chrome 은 **108(안드로이드)부터 메뉴 설치에 Service Worker 를 요구하지 않는다** — 그래서 뿌리에 SW 가 없어도 포털이 WebAPK 로 설치됐고, 그 scope(`/`)가 문제의 바깥 앱이 됐다.

## 테스트

- `tests/lib/portal_fake_server.js`: 가짜 CalendarApp·Tasks·DriveApp 위에서 실제 Code.gs 실행.
- `portal_integration.test.js` 는 포털 스크립트 전체를 가짜 브라우저에서 돌린다. 시간대 Asia/Seoul 고정.
- 테스트 종류: `portal_server`, `portal_merge`(메모 병합 규칙), `portal_integration`, `prediag`, `memo-safety`, `pwa`(홈 화면 아이콘). `queue_status`·상태등은 `portal_server` 8)절과 `portal_integration` Q)절이, 오더함은 `portal_server` 9)절과 `portal_integration` R)절이 검증한다(가짜 시트·가짜 heartbeat·가짜 스냅샷). **Q④-1 은 일시 실패를 5분 캐시에 담지 않는 회귀 테스트** — 실패를 캐시하도록 되돌리면 7건이 깨진다.
- `tests/lib/portal_fake_server.js` 의 가짜 스프레드시트는 `getRange().getValues/setValues`·`appendRow`·`insertSheet` 까지 흉내 낸다 — 오더함 쓰기를 실제 Code.gs 로 돌려 시트 배열을 직접 확인한다.


## 에이전트 동시 작업 규칙 (피클·집 노트북·회사 PC 공통, 2026-11-19)

- **시작**: `git pull --ff-only` → 같은 기기에서 `agent-lock lock <레포> "작업명"` → `pcbeat start "작업명" <프로젝트>`. ff 불가·잠금 충돌이면 **멈추고 보고**한다(임의 merge·force 금지).
- **같은 레포를 병렬로** 해야 하면 `agent-lock wt <레포> <작업이름>`(로컬 워크트리·브랜치 `agent/<기기>/<작업>`), 끝나면 테스트 후 `agent-lock wtdone`.
- **끝**: 테스트 → 한 가지씩 커밋 → 즉시 `git push` → `agent-lock unlock <레포>` → `pcbeat done`.
- **금지**: `push --force`·`reset --hard`·충돌 파일 통째 덮어쓰기·남의 `agent/…`·`auto/…` 브랜치 수정·`status/agent.json` 직접 수정(피클 전용). 키·주소·고객 정보는 어디에도 넣지 않는다.
- 전체 규칙·한계·설치: `s2ongrae.github.io` 의 `docs/AGENT_COORDINATION.md`, 도구 `tools/agent-lock.ps1`.

### 🌿 어사이드(aside) 버튼 (2026-11-25)

집 노트북의 로컬 자동화(`aside` — 무신사·카카오 체험단, 공공퀴즈, 네이버·알리 출첵)를 포털에서 원탭으로 부른다.

- **`apps-script/Code.gs` 는 건드리지 않는다(웹훅 v36 유지).** 포털 서버는 `claude_prompt` 만 받으므로,
  새 오더 타입 대신 **회의실 한 줄 명령**을 기존 봉투에 실어 보낸다 — `type:'claude_prompt'` +
  `payload:{kind:'chat', prompt:'🌿어사이드 <작업>'}` (`quickAside(job)`). `target` 은 서버가 notebook 기본으로 둔다.
- 화면: ① `빠른 오더`(`ORD_PRESETS`)에 `🌿 어사이드`(입력칸을 `🌿어사이드 상태` 로 채움 — 다른 칩과 같은 규칙)
  ② `뭘 시킬 수 있나` 의 `🌿 어사이드 — 집 노트북 자동화` 칸에 버튼 6개(상태·무신사·카카오·공공퀴즈·네이버·알리) — **누르면 바로 접수**(원탭).
- 상태 확인은 아무것도 실행하지 않아 확인창이 없고, 실행 작업은 `confirm` 한 번 뒤 보낸다(외부 사이트에 실제로 반영됨).
- **작업 낱말(`ASIDE_JOBS[].word`)은 노트북 `hub-agent/notebook-agent/lib/aside.js` 의 표와 같아야 한다**(`🌿어사이드 무신사` → `musinsa`).
  바꾸면 양쪽을 같이 고치고 `tests/portal_integration` Y)절도 같이 고친다.
- 결과는 노트북이 같은 회의실로 자동 보고한다(`kind:'chat'`, `target:'portal'` 한 줄 — 서버가 전달 완료로 닫는다).
- `ORD_TYPE_LABEL/ICON` 에 `aside_run`(🌿 어사이드)을 넣어 큐에 `aside_run` 오더가 보여도 읽힌다.
- 작업 위치(`workspace`)는 서버 양식상 필요한 칸일 뿐, 어사이드 실행에는 쓰이지 않는다(현재 고른 위치가 그대로 실린다).

## ECC 스킬 (2026-11-19)

- `affaan-m/ECC` v2.2.3에서 포털에 맞는 2개만 골라 `.claude/skills/ecc-*/`에 넣었다 — `ecc-security-review`(공개 저장소·GAS 키·`esc()` 누락·민감정보 노출) · `ecc-make-interfaces-feel-better`(폰 헤더·칩·달력의 여백·터치·모션).
- 본문은 영어 원문 그대로, 앞머리에 이 레포 기준 한국어 메모. 고른 이유·갱신은 `.claude/skills/ECC.md`. **부딪히면 이 CLAUDE.md의 폰 화면·메모 동기화 규칙이 우선한다.**

