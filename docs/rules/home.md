# 포털 첫 화면 상세 규칙

> 2026-12-22 `CLAUDE.md` 에서 옮겼다. 새 규칙과 결정(날짜·이유)은 여기에 적는다.

## 구조

- `index.html`: 헤더(사전진단툴 링크 1개 — 폰에서는 아이콘만, ⚙️ 서버, 상태등 3개, 🗂️ 탭 5개) / **메인**: 승인함 · 지금 볼 것 · 오늘의 브리핑 / **할 일·일정**: 할 일 · 캘린더 / **프로젝트**: 프로젝트별 할 일 · 통합 프로젝트 허브(6카드 — GCP 포함) / **비서**: 비서 현황(목록은 기본 접힘) · 비서 통합 회의실(본문은 기본 접힘 · 머리에 `/room/` 링크) / **메모**.
- 서버 호출은 `serverCall(action, payload)` 하나로 통일 — **`key`(64자 키)가 있으면 키, 없으면 `session`(구글 로그인)** 하나만 싣는다. 할 일·캘린더용 `post()` 는 예외 대신 `{ok:false, code:'noconfig'|'unauthorized'|'trial_limited'|'session_scope'}` 를 돌려준다.
- 서버 설정이 없으면 서버 요청을 보내지 않고 이 기기 메모만 보여준다(로그인 문을 띄운다).

## 🗂️ 포털 탭 5개 (2026-12-28, 사용자 "탭도 좀 세분화하고 중요한 메인 보는 곳이랑 따로따로 잘좀 정보 취합될수있게")

- 카드 묶음마다 `data-pt="home|todo|projects|agents|memo"` 를 붙이고 `ptabShow()` 가 하나만 보여 준다. **새 카드를 `.page` 바로 아래에 더하면 `data-pt` 를 꼭 붙인다** — 없으면 모든 탭에 보인다.
- 탭은 주소다(`/#todo`). 카드 id 로 온 주소(`/#approval-card` — 비서실이 쓴다, `/#order-card`)는 그 카드가 있는 탭을 연다. 모르는 주소는 메인.
- 다른 탭의 카드로 건너뛰는 코드는 이동 전에 `ptabOpen('탭')` 을 부른다(`roomFoldOpen` · `apprFocus`). 주소를 같이 바꿔 뒤로 가기로 돌아온다.
- 탭 이름과 같은 id, `id="main"` 은 쓰지 않는다(`board/app.js` 는 `#main` 이 있으면 현황판으로 알고 켜진다).
- **메인에는 결정할 것과 급한 것만**: 승인함 → 지금 볼 것(`#focus-card`, 고장 → 막힘 → 중요 ★ → 병합 기다림 → 주의, 7줄까지) → 오늘의 브리핑. 보통 할 일은 넣지 않는다.
- 탭 숫자: 메인=결정 대기, 할 일·일정=지금 고른 목록의 남은 할 일, 프로젝트=막힘+중요+병합 기다림, 비서=밀린 말. 0 이거나 모르면 비운다.
- 폰에서는 상태등 줄을 메인에서만 보인다(고정 헤더 212px → 다른 탭 150px).
- 테스트: `portal_integration` **AT)절** · `board` E)절 `focusView`.

## 📌 프로젝트별 할 일 (2026-12-28, 사용자 "포털 들어가면 각 플젝마다 해야할일 중요한일 이런거 잘 체크되게")

- `#proj-card`. 프로젝트마다 막힌 것·할 일 3개(중요한 일 먼저)·병합 기다림을 보여 주고 그 자리에서 체크한다. 카드 이름을 누르면 `/board/#<id>` 대시보드.
- 프로젝트 탭에 있다. 허브는 바로 가기라 할 일 아래에 둔다(내용은 그대로).
- 그리는 코드는 `board/app.js`(`homeView` · 메인 탭은 `focusView`)와 `board/home.js` 다. `index.html` 에는 자리와 `projLoad()` 만 둔다. `bootData()` 가 로그인 뒤에 부르고, 값은 `board_get` 한 번으로 읽는다(다시 보면 5분마다).

## 📉 2차 다이어트 (2026-12-28, eptx)

레이 님 "그리고 필요없는것들도 좀 덜어내고 잘 만들어봐"(포털 2차 다이어트)로 한 것 — 동작·계약(id·localStorage 키·auth-client.js·49px 5탭 셸·status/agent.json·pi2.json·gaegyebu 보안 분리)은 그대로 두고 무엇이 화면을 먹는지만 덜었다. 설계 문서: `/workspace/work/2026-12-28_portal_diet_plan_eptx.md`.

- **삭제 — `.portal-hero`**: "일하는 흐름을, 한곳에 모으다" 장식 블록 + hero-art(YOUR SPACE · SEONGRAE'S HUB). 통합 프로젝트 허브가 첫 화면을 맡으면서 필요 없어졌다. 본문 14줄 · CSS 40여 줄. 테스트·스크립트 참조 0.
- **삭제 — 덮어쓰기된 CSS 53개 규칙(약 4.2KB)**: 같은 선택자·같은 @media 안에서 뒤 규칙이 모든 속성을 다시 선언하는 앞 규칙과, Hub 리디자인 `:root` 가 덮는 앞 테마 토큰(`--red`·`--gold`·`--purple` 계열만 남기고 `--bg`·`--blue`·--teal 등은 나중 값만)을 걷어냈다. **계산 스타일은 390·1440px 에서 0 diff**(computed-style 스냅숏으로 확인).
- **삭제 — 고아 주석·죽은 변수**: 2026-11-27 에 지운 관제 카드(`#mon-card`)의 남은 doc 주석(~30줄)과 안 쓰는 상수 `USE_DEFS`·`ORD_FILE_BUSY`·`AGENT_STALE_MIN`.
- **접기 — `#brief-card` 비서 전원 목록**: `<details class="brief-fold" id="brief-fold">` 로 기본 접힘. 요약 알약(`#brief-sum`)·배지(`#brief-badge`)·새로고침은 접힌 상태에서도 위에 남는다. 안쪽 id(`brief-list`·`brief-note`)는 그대로라 `briefLoad()`·AH) 테스트 변경 0.
- **접기 + `/room/` 링크 — 인라인 회의실 `#order-card`**: `.room-body` 를 `<details class="room-fold" id="room-fold">` 로 기본 접힘. 머리말에 **`전용 회의실 ↗`**(`href="/room/"`) 링크를 붙여 같은 큐를 전용 앱에서도 연다. 안쪽 id(`room-live`·`room-use`·`room-roles`·`ord-inp`·`ord-send` …)는 그대로라 `portal_integration` 824건 전부 통과.
- **보완 — 접힌 회의실 자동 펼침(2026-12-28, PR #30 보완·rzim)**: `roomFoldOpen()` 이 `#room-fold.open = true` 로 먼저 펼친 뒤 이동·포커스한다 — 브리핑 줄(`briefPick`→`ordFilterSet`) · 닫을까요(`briefPickClose`) · 승인함 `↗ 회의실`(`apprJump`→`ordJumpTo`) · 말풍선 점프(`ordJumpTo`) · 답장·오더로·예시·빠른 오더·최근 오더·보고 요청(`ordReply`·`ordPromote`·`ordExample`·`ordPreset`·`ordRecentFill`·`ordAskReport`) · 잔여 입력(`useAddStart`·`useEditStart`). `portal_integration` AH)③-b 가 확인한다.
- **넘침 수정 — `.task-input{min-width:0}`**: 390px 에서 input 기본 최소폭(286px) 때문에 `.add-btn` 오른쪽이 398px 로 화면 밖(가로 넘침)으로 밀려나던 것 → 358px(카드 안)으로 들어왔다. 390px 가로 넘침 0.
- **결과(측정, headless Chrome)**: 390px 문서 높이 **3,703px → 2,470px(−1,233px, −33%)** · 1440px **3,376px → 2,247px(−1,129px)** · `index.html` **424,942B → 416,627B(−8,315B, −2.0%)** · 6,702줄 → 6,563줄(−139줄).
- **2차 후속 검토(이번 PR 제외)**: ① 인라인 회의실 `#order-card` 의 JS·CSS(~150KB 추정)를 `/room/` 으로 완전 이관 — `portal_integration` 회의실 테스트 ~600건 재작성 필요. ② `#brief-card` 와 `#day-card` 의 '오늘' 정보 통합. ③ 헤더 상태등을 페이지 안으로 옮기기(모바일 두 번째 줄 → 44px 터치 계약과 Q) 테스트 충돌).

## 폰 화면 (2026-11-15)

- **헤더는 폰(≤700px)에서 한 줄**이다: 브랜드(8px) · 링크(사전진단툴)는 아이콘만 · ⚙️는 아이콘만(`.header-right .app-link span` 숨김). 긴 날짜(`#today-str`)는 폰에서 숨긴다(달력에 있음). **아이콘 폭이 아슬아슬해서 함부로 늘리지 말 것** — 390·375·360px 에서 겹치지 않는 것이 기준이고, 349px 이하에서는 브랜드를 숨긴다. 상태등 칩은 폰에서 34px 높이로 키워 손가락으로 누르기 쉽게.
- **폰 달력(≤560px)은 칸에 글자를 넣지 않는다**: 일정 있는 날은 점(`.day-dots`, 하루 4개까지·색은 칩과 같은 순서)만, 이름은 달력 아래 `이번 달 일정 N일 · M건` 접이식 목록(`.cal-agenda`, `renderCalAgenda`)에서 읽는다. 두 글자로 잘린 칸 글자("가…")가 오히려 못 읽었기 때문. 목록 행을 누르면 그 날 일정 모달이 열린다. 데스크톱은 지금처럼 칸에 글자를 그대로 보여준다(`.day-ev`).
- **hover 가 없는 화면**(`@media(hover:none)`)에서는 `.memo-card-actions`(📌 고정)를 늘 보이게 — `opacity:0` 이면 폰에서 버튼이 사라진다.
- 폰에서는 카드 여백 16px, 모달 여백 20px·겹침 12px, 체크박스 20px, 달력 ‹오늘› 버튼 36px 높이, 페이지 아래 `env(safe-area-inset-bottom)`.
- 테스트: `portal_integration` N2)절이 점·목록·접이식 제목·이스케이프·폰 전용 CSS 를 지킨다. 폰 CSS 를 바꿀 때 `day-dots`/`cal-agenda` 규칙 문자열도 같이 고친다(정규식으로 검사).

## 상단 링크·상태등 (2026-11-15 · 2026-12-28 개정)

- **헤더 링크는 1개만: 🩺 사전진단툴**(`https://s2ongrae.github.io/prediag/`). 2026-12-28 레이 님 "포털은 내가 가계부던 스마트스토어건 컨텐츠허브건 프로젝트 관리들 다 하나에서 할 수 있게 하자"로, 5탭 셸·통합 프로젝트 허브와 겹치던 헤더 링크 3개(가계부·콘텐츠 허브·스마트스토어)를 헤더에서 뺐다. 죽은 링크였던 스마트스토어(`portal_store_url` 없으면 `.off` 안내)는 묘한살림 카드의 `/smartstore/` 직결로 대신한다. 사전진단툴은 고객 화면이라 5탭·허브에 넣지 않고 헤더에 남긴다.

### 🏗️ 통합 프로젝트 허브 `#project-hub` (2026-12-28)

- 프로젝트 탭에서 프로젝트별 할 일 아래에 있다(처음에는 첫 화면 맨 위였다). 6카드 그리드: **① 🏢 레이필드 · 플래너북**(상호 `레이필드 (Rayfield)` · 개업일 `2027-01-02` · 다음 일정 `1/4` 통신판매업 신고 · `1/20` 부가세 확인 · `plannerbook.kr`·`admin.plannerbook.kr` 새 탭 링크) **② 🤖 비서실**(`/room/`) **③ 🎬 콘텐츠 허브**(`/content-hub/`) **④ 🛒 묘한살림**(`판매중지 · 준비중` 배지 · `1/4` 통신판매업 신고 후 오픈 안내 · `/smartstore/`) **⑤ 💰 가계부**(`보안 분리 ↗` 배지 · `gaegyebu.s2ongrae.workers.dev` 새 탭 `noopener noreferrer`) **⑥ ☁️ GCP · 클라우드**(`실시간 미연결 · 콘솔 확인` 배지 · 확인 대상 `plannerbook-prod` · 콘솔 링크 3개, 새 탭 `noopener noreferrer`).
- **GCP 카드 (2026-12-28, 레이 님 "프로젝트 대시보드에 GCP 내용도 볼수있게해놔 사용량이나 이런것도 체크해야하니까")**: Billing API 실연동 전이라 **실측 없는 비용·사용량 숫자는 넣지 않는다**(`0원`·`$0` 같은 자리표시 금지). 프로젝트명은 저장소·문서에 실제 있는 `plannerbook-prod` 만 `확인 대상`으로 적고 나머지는 `미연결`이다. 향후 실연동은 GCP Billing Export → Apps Script/시트 경로, 최소 권한은 **Read-only Billing Viewer**(`roles/billing.viewer`). `board/` 의 `직접 적는 한도`(`gcp_krw`)와 별개로 이 카드는 링크·상태만 보여준다.
- **보안**: 허브는 링크·고정 문구만 둔다 — 가계부는 `<a>` 링크뿐(fetch·iframe 금지, 금액·계좌 없음), 공개 Pages 에 데이터·인증 코드 0. 카드에 `fetch`·`XMLHttpRequest`를 넣지 않는다.
- **반응형**: PC 3열 → ≤900px 2열 → ≤520px 2열(레이필드·GCP 카드는 `grid-column:1/-1` 로 전체 폭) → ≤340px 1열. 카드 액션 `.hub-act` 는 **min-height 44px**. 그리드·카드에 `min-width:0`(가로 넘침 0).
- **다크/라이트 자동**: 기본 밝은 카드, `@media(prefers-color-scheme:dark)` 에서 `.hub` 판넬 `#0b1220` · 카드 `#131d2f` · 선 `#253349` · 글자 `#e9eff9`(content-hub 팔레트). 포털 본문은 아직 밝음 — 다크 통일은 2단계(M8).
- **스마트스토어 주소(`portal_store_url`)**: ⚙️ 서버 설정의 "이 링크만 저장"으로 넣으면 묘한살림 카드의 `#store-link`("판매자센터 ↗")가 보인다(없으면 `hidden`). `storeClick()`·`storeUrl()`·`storeUrlOk()`·`localStorage.portal_store_url` 키는 그대로다.
- 테스트: `portal_integration` **P) 헤더 링크 · P2) 통합 프로젝트 허브** · **Q)⑥ 스마트스토어 링크**.

### 이전 기록 — 헤더 링크 4개 (2026-11-15 ~ 2026-12-28)

- 헤더 링크 4개 고정 순서였다: 가계부(`https://gaegyebu.s2ongrae.workers.dev`) · 사전진단툴 · 🎬 콘텐츠 허브 · 🛍️ 스마트스토어. (보험관리툴은 플래너북으로 옮겨 2026-12-22 사이트를 끄고 저장소를 보관 처리하며 뺐다. 가계부는 2026-12-19 공개 Pages 에서 비공개 전환하며 죽은 `/gaegyebu/` 링크를 뺐다가, 2026-12-22 Cloudflare Workers 새 주소로 복구. 옛 `/gaegyebu/` 경로는 404·비공개 유지 — robots.txt Disallow 도 그대로. 오더 작업 위치 `gaegyebu` 는 그대로 둔다.)
- **스마트스토어는 주소를 넣기 전엔 열리지 않는다**: `localStorage.portal_store_url`(https 만) → 없으면 `.off` 점선 + 클릭 시 "⚙️ 설정에 넣어주세요" 안내만. 주소는 ⚙️ 창의 "이 링크만 저장"으로 저장한다(서버 연결 테스트와 무관). → 2026-12-28 부터는 헤더가 아니라 묘한살림 카드의 판매자센터 링크가 같은 규칙을 따른다.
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
