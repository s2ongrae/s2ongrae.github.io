# 회의실 화면·전용 앱

> `docs/ROOM_DETAILS.md` 에서 주제별로 나눈 문서다(2026-12-24). 내용은 그대로 옮겼고, 제거된 화면의 기록도 남아 있다. 현재 동작은 코드와 시험이 기준이다.

## 💬 비서 통합 회의실 (2026-11-25) — 오더함이 카톡방이 됐다

`#order-card` 하나가 `# 비서-통합-회의실` 이다(예전 「🤖 노트북 오더함」을 그 안에 품고 있다 — 같은 DOM id 유지).
- **머리말**: 참여 비서 수(`#room-people`) · 사용량 요약 · ⟳(목록) · 🔄(관제·사용량까지).
- **📊 비서 사용량**(`#room-use` details): 비서별 남은 % 게이지 · 리셋 남은 시간(일일 04:00 · 주간 월 09:00) · `잔여 입력` ·
  `＋ 비서 추가`/🗑. 값은 이 기기 `localStorage.portal_use_v1` 이 기본이고, 서버가 알면 `usage_set`/`usage_report` 로 Drive
  `김성래포털/포털_비서사용량.json` 에도 남긴다(at 이 더 최근인 값이 이김). **사람이 안 넣어도 비서가 자기 줄을 보고한다**(v27 — 아래). **토큰 0원.**
- **타임라인**: 오더 하나가 말풍선 두 개다 — 오른쪽(`chat-row out`) = 보낸 말, 왼쪽(`chat-row in`) = 비서의 진행·승인·답장·결과.
  **비서가 낸 말은 오른쪽이 아니라 왼쪽에 그린다(2026-11-25 v28)** — `chatOut(it, !ordIsMine(it))` 로 `chat-row in`·`chat-bubble side-in`, 아바타는 그 비서 **마크**(`agentMark` — 계열 색·글리프 + 1·2 배지, 2026-11-26). 오른쪽 파란 말풍선은 `source`가 portal·phone·telegram(레이 님)일 때만.
  `ordVisible()` 필터(상태: 전체/진행/승인/끝남 · 발신: 전체/피원/피투/포털)를 거쳐 **오래된 것 위 → 새 것 아래**로 그린다.
  **왼쪽 말풍선 머리(2026-11-25 v28 · 2026-11-26 마크)**: 그 말을 낸 비서의 **닉네임·마크**를 그린다 — 피클(오이·초록) 피원·피투 / 큐(손·슬레이트) / 부이(V·바이올렛) / 키링(열쇠·앰버) / 뮤즈(음표·핑크) 뮤원·뮤투 / 노트북(모니터·블루).
  **🎨 비서 마크(2026-11-26)**: `agentMark(id)` 한 곳이 아바타·이름 배지·대상 칩·발신 필터·지금 작업 중·사용량 카드·역할표를 모두 그린다. **계열 = 글리프+색**, **호기 = 1호기 채움 / 2호기 밝은 바탕+계열 테두리+숫자 배지**(색을 못 가려도 모양·숫자로 읽힌다). 외부 CDN 없이 인라인 SVG(`MARK_GLYPH`) — 오프라인·작은 화면에서 안 깨진다. `icon`(이모지)은 **데이터·select option·토스트**에만 남는다. 회의실 PWA 는 `roomMark`/`ROOM_GLYPH` 로 같은 규칙을 복제한다(`<ROOM_CORE>` 안, DOM 없음).
  예전처럼 모든 왼쪽 말풍선이 '🏠 집 노트북'으로 보이지 않는다(`ordSenderKey` 가 발신 id 를 명부에서 찾는다).
  **부계정 비서 자동 이름(2026-11-25 v28)**: `cue2` · `vooy2` · `muse2` · `pi3` · `*_2` 처럼 번호가 붙은 id 는 `agentAutoInfo()` 가 베이스 이름+번호·같은 담당으로 읽고, 마크는 `markInfo()` 가 **같은 계열 + 2호기 테두리 + 숫자 배지**로 그린다(큐/큐투 · 부이/뷔투 · 키링/키투 · 피3). 코드 수정 없이 합류된다.
- **입력바**: 프리셋(`ORD_PRESETS`, 채우기만) · 대상 칩(`@전체 @피원 @피투 @노트북 @노트북제미나이 @정품클로드 … @듀엣`) · 모드(💬대화 / 📦오더 / ✏️수정 — 체크박스 `#ord-edit-mode` 와 같은 값을 본다) · 발신 select.
  **🧩 엔진 이름 대상(2026-12-06 · 통합 비서실 1단계)**: `ORD_ENGINE_TARGETS` 의 `@노트북제미나이`(target=`gemini`→`agy` — 2026-12-14 부터 이 이름표; `@제미니` 는 비서 `gemini2`, `@안티`·`@안티그래비티` 는 비서 `gemini_agent`)·`@정품클로드`(target=`claude`→`claude` — 2026-12-14 부터 이 이름표; `@클로드` 는 비서 `claude_duet`) 칩은 **비서가 아니라 엔진**이다 — 집 노트북에서 돌기 때문에 노트북이 집고(`ordTargetKey`→`notebook`), 화면에는 부른 이름 그대로 보인다(`ordTargetView`); 말풍선 라벨·검색·검색이 그 이름을 쓴다. 보낼 때 엔진도 그 이름에 고정한다(`payload.engine`). 이름을 불렀는데 그 엔진이 막히면 **다른 엔진으로 대신 답하지 않고 사유를 답한다**(워커 `lib/chat.js`). 답장 첫 줄에는 `〔agy · 제미나이〕` 같은 엔진 꼬리표가 붙는다(㉠ · 발신자 분리는 2단계). 회의실 PWA 는 `ROOM_ENGINE_TARGETS` 로 같은 id·이름을 복제한다 — 한쪽만 고치면 이름이 갈라진다.
- **대화(kind='chat')**: `claude_prompt` + `payload.kind='chat'` + `target`. 노트북(`hub-agent lib/chat.js`)이 코드가 아니라
  "이렇게 하겠습니다" 답장을 `result` 에 쓴다. 같은 큐·같은 시트 규격이라 **Queue 타입 추가 없음**.
- **피투 상태 파일**: `status/pi2.json`(피원은 지금처럼 `status/agent.json`). 카드 6칸 = 직접·허브·회사PC·피원·피투·오더 큐.
- **화면 리뉴얼(2026-11-25, v35)**: 머리말(`room-title-wrap` + `#ord-count`) · 접이식 **비서 사용량**(`#room-use`, 요약 숫자는 머리말 `#room-use-sum` 한 곳에서만 — `.use-sum` 은 테스트가 내용을 보므로 남겨 두고 숨긴다) · **역할표**(`#room-roles`/`#role-table`, `renderRoles()` — 명부만 고치면 카드·멘션·표가 같이 바뀐다) · 타임라인(`room-chat` 안 `#ord-list`) · 입력바(`#room-tools` + `#room-plus`).
  폰(≤700px)은 빠른 오더·대상 칸을 `#room-plus`(＋)로 접고(`aria-expanded`), 입력바만 `position:sticky` 로 붙는다 — 카드는 `overflow:clip` 이라 `room-chat` 이 스크롤 컨테이너가 되지 않는다(`overflow:hidden` 으로 바꾸면 sticky 가 죽는다).
  **깨면 안 되는 계약(테스트가 문자열로 본다)**: `class="order-card room-card"` · `<details class="room-use"` · `chat-row in/out` · `chat-av` · `chat-bubble side-in` · `chat-day` · `mt mt-…` · `who w-…` · `#room-people`·`#ord-presets`·`#ord-mentions`·`#ord-mode`·`#ord-who` · `#room-live`(지금 작업 중 판).
- **🔴 지금 작업 중(2026-11-26)**: 회의실 머리말 바로 아래 `#room-live`(`renderLive()`)가 **지금 도는 일**과 **누가 일하는지**를 한 판에 보여준다.
  · **작업중 리스트** = 처리할 사람이 있는 오더(`RUNNING`·`WAITING_APPROVAL`·`REVIEW_NEEDED`·`PENDING`)를 `실행 중 → 승인 → 검토 → 차례 대기` 순으로 한 줄씩.
    줄에는 **담당(마크+이름) · 요청 요약(70자, `[워커 규칙]`·`클로드:` 제거) · 상태 알약 · 경과**(`.ord-elapsed` 1초 갱신, 승인은 `.ord-cd` 카운트다운)이 들어가고, 1시간 넘게 신호가 없으면 `⚠ 정체 의심`.
    순수 답장(`ordIsPlainReply`)은 일이 아니라서 뺀다 — 머리말 '대기' 수와 같은 규칙.
  · **담당 판정(`ordLiveOwner`)**: 실행 중이면 잡은 사람(`claimed_by`), 아니면 받을 사람(`payload.target`). `@전체`는 아직 주인 없어 `👥 전체`,
    대상 칸이 빈 옛 줄은 본문 `@이름`(`ordTargetFromText`)으로 한 번 더 본다. 명부에 없는 부계정도 `agentAutoInfo` 로 이름이, `markInfo` 로 마크가 붙는다.
  · **가동 상태(`ordAgentAct`)**: ① 그 일을 잡고 있나(**작업 중**) → ② 이번 주기 잔여 0%(**한도 소진**) → ③ 30분 안 신호·회의실 활동(**대기**)
    → ④ 하루 안 신호(**쉬는 중**) → ⑤ 하루 넘음(**응답 없음**) → ⑥ 근거 없음(**미확인**). 신호는 `status/agent.json`·`status/pi2.json`·`agent_beat`(=`AGENT_DATA`),
    상태 파일이 없는 비서는 **회의실 활동**(`source`/`claimed_by`/`replied_by`), 노트북은 `queue_status` 하트비트(`state:'unknown'` 은 신호로 안 침)까지 본다.
    **숫자·상태를 지어내지 않는다** — 근거가 없으면 미확인으로 남긴다.
  · 비서 칩(`.rl-ag`)을 누르면 `ordFilterSet` 으로 **그 비서의 말만** 보이게 하고 타임라인으로 내려간다. 작업 줄을 누르면 `ordJumpTo(id)` 로 그 말풍선으로 간다.
  · 다시 그리기는 `LIVE_SIG`(오더 id·상태·담당·beat + 상태별 인원 + 필터 + 분) 로 막는다 — 달라진 게 없으면 칩 가로 스크롤이 튀지 않게.
  · 머리말 `#ord-count` 는 `실행 N · 승인 N · 검토 N · 대기 N`(`대기` = PENDING 만), `#room-people` 은 `👥 N명 · 🔴 작업 N`.
  · `room/` PWA 도 같은 규칙을 `<ROOM_CORE>` 의 `roomLiveItems`·`roomLiveOwner`·`roomAgentAct`·`roomActCounts`·`roomDur` 로 갖고 `#live` 판에 그린다(1초 `tickLive`, 일 칩 → `jumpToMsg`).
  · 테스트: `portal_integration` **AB)절**(정렬·담당·6상태·줄 내용·정체·이스케이프·빈 판·배지·칩 필터) · `room` **N-1)절**(같은 규칙 + `#live` 계약).
- **죽은 CSS 정리(2026-11-26)**: 카톡 타임라인으로 바뀌며 쓰이지 않게 된 옛 오더 카드 스타일(`.ord-compose`·`.ord-item`/`.st-*`·`.ord-ic`·`.ord-main`·`.ord-line`·`.ord-type`·`.ord-text`)을 지웠다.
  `.mt-*`·`.w-*` 는 클래스 이름을 코드가 조합해 만들므로(`mt-${cls}`) 지금도 살아 있다.

## 전용 앱 — AI 비서 회의실 (`room/`, 2026-11-25)

- **📌 한눈에가 첫 화면(2026-12-28, 사용자 "비서실 개복잡해 필요한 내용만 딱딱")**: 폰에서 머리 아래로 승인 배너·숫자 판·우선 카드·방 고르기·탭·챙길 것 줄이 쌓여 대화 칸이 24px 만 남던 것을 정리했다(390×844 기준 512px).
  · 탭 순서는 `📌 한눈에`(`board`, 열면 늘 여기) → `💬 대화`(`mine`) → `👥 비서끼리`(`team`). 한눈에는 먼저 볼 것 → 하는 중 → 최근 끝난 일 5건.
  · 먼저 볼 것에는 이유 한 줄과 다음 단추가 붙는다: 승인=포털 승인함으로 · 답 없음/보고 누락=`다시 부르기`(입력칸에 채우기만) · 검토=`답장하기`. **승인은 지금처럼 포털 승인함에서만** 한다.
  · `#attn`·`#prio-strip` 은 없앴고 `#kpi-bar` 는 접힌 판(`#panel`) 안으로 옮겼다. 방 고르기와 멘션 줄은 대화 탭이나 글을 쓸 때만 나온다(`.app.at-board`).
  · 큐·대화·비서 연결 방식은 바꾸지 않았다.

- 포털 회의실을 **폰 홈 화면 앱**으로 따로 띄우는 화면이다: `https://s2ongrae.github.io/room/`. 포털의 다른 메뉴(달력·주식·보험)는 없다 — 방 제목·편대/사용량 서랍·타임라인·입력바뿐.
- **회의실 규칙은 세 곳이 같아야 한다(2026-11-26 개정)**: 포털 회의실(`index.html`) · 서버(`apps-script/Code.gs`) · 전용 앱(`room/`). 예전에는 "room/ 안에서만 고친다"였지만, 완료 보고·스레드·히스토리 필터처럼 **규칙이 걸린 기능**은 세 곳을 같이 고친다 — 한쪽만 고치면 두 화면이 다른 말을 한다(`tests/room.test.js` N-2)절과 `portal_integration` AF·AG)절이 잡는다. 전용 앱만의 화면·스타일(매니페스트·SW·아이콘 등)은 지금처럼 `room/` 안에서 끝낸다.
- 회의실 상단 `#fbar`(검색 `#srch` + `#fchips` + `#fcnt`)로 비서·상태(보고누락 포함)·키워드를 한 번에 거른다. 말풍선 `data-rep`(↩ 답장 → `#rep` 배너, `payload.reply_to`) · `data-th`(💬 스레드 → `#thread` 시트) · `data-go`(원문으로 이동). 인라인 `onclick` 은 쓰지 않는다(테스트).
- 같은 큐·같은 키를 쓴다: `queue_list`(limit ≤ 20) · `usage_get` · `queue_status` · 전송은 `queue_enqueue`(`type:'claude_prompt'`, `payload.kind:'chat'`, `payload.target`). 인증은 포털과 같은 localStorage `portal_server_url`·`portal_server_key` 라서 포털에 넣은 기기면 자동 인식된다. **주소·키는 코드에 넣지 않는다.**
- 편대 14명(피원·피투·노트북·큐·큐투·부이·뷔투·키링·뮤원·뮤투·듀엣·안티·제미니·버드)과 `@전체` 멘션 칩은 `app.js` 의 `ROOM_AGENTS`·`ROOM_CHIPS` 한 곳에서만 고친다.
- 앱 안에서 승인·오더 실행은 하지 않는다(대화 전용). 승인은 포털 회의실에서.
- `sw.js` 는 **네트워크 우선**이라 예전 화면이 남지 않는다(캐시는 오프라인 껍데기용, `room-` 접두사만 지운다).
- 테스트: `node tests/room.test.js` (매니페스트·아이콘·SW·문법·`<ROOM_CORE>` 순수 로직 150건). `npm test` 에 포함돼 있다.
