# 노트북 오더함·작업 관제

> `docs/ROOM_DETAILS.md` 에서 주제별로 나눈 문서다(2026-12-24). 내용은 그대로 옮겼고, 제거된 화면의 기록도 남아 있다. 현재 동작은 코드와 시험이 기준이다.

## 🤖 노트북 오더함 (2026-11-15)

- 페이지 맨 아래 `「🤖 노트북 오더함」` 카드 하나로 **오더 접수 → 승인/거절 → 결과 확인**을 포털 안에서 끝낸다(텔레그램·슬랙 없이). 오더는 `Command_Queue` 시트에 쌓이고 노트북(`hub-agent` 워커)이 집어 가 실행한다.
- 화면: 작업 위치 선택(`ord-ws`) · **AI 엔진 선택(`ord-engine`)** · `[🔄 코드 최신화]`(git_pull) · `[📈 토스 동기화]`(toss_sync) · **오더 도움말 패널(`ord-help`)** · 메모형 입력창 + `[오더 보내기]`(claude_prompt) · `파일 수정 허용` 체크 · 타임라인(`ord-list`) + `⟳` 새로고침.
- **자동 확인(2026-11-16)**: PENDING·RUNNING·WAITING_APPROVAL 오더가 있을 때만, 탭이 보일 때(`document.hidden` 아닐 때)만 **20초 간격**으로 `queue_list` 를 다시 읽는다(`ordPollSchedule`). 남은 오더가 없으면 즉시 끄고, **30회(10분) 넘게 변화가 없으면 스스로 멈춘다** — `ord-paused` 에 "자동 갱신을 멈췄어요 … ⟳" 안내. `⟳`(사람이 직접 부르는 `loadOrders()`)는 이 카운터를 처음부터 다시 센다. 자동 확인 실패(`loadOrders({silent:true})`)는 목록·안내를 지우지 않는다. 다른 요청이 돌고 있으면(`ORD_BUSY`) 그 차례는 **호출 수에 세지 않고** 넘긴다. 타이머는 `setTimeout` 사슬 + `unref`(테스트·백그라운드에서 프로세스를 붙잡지 않게) — **`setInterval` 은 쓰지 않는다**.
- **승인 카운트다운(2026-11-16)**: 승인 대기 카드는 `data-until`(받은 시각 + `expires_in_ms`)을 들고, 1초마다 `.ord-cd` 글자만 "⏳ 9분 30초 남음"으로 바꾼다(목록 전체를 다시 그리지 않음). 3분 아래면 `.soon`, 지나면 `.over` + "승인 시간이 지났어요" → 30초에 한 번만 서버와 맞춘다(서버가 그 줄을 읽을 때 `EXPIRED` 로 바꾼다).
- **다시 실행(2026-11-16)**: `git_pull`·`toss_sync` 가 FAILED·TIMEOUT_REVIEW·EXPIRED 면 카드에 `[🔄 다시 실행]` — 같은 종류로 원탭 재접수(서버 중복 차단은 그대로).
- **최근 보낸 오더(2026-11-16)**: 서버는 payload 원문을 돌려주지 않으므로(개인정보) **이 기기 `localStorage.portal_ord_recent` 에만** 마지막 5개를 `{t, at}` 로 남긴다(중복은 맨 앞으로). **하루(24시간)가 지난 글은 열 때 버린다**. 칩을 누르면 입력칸을 **채우기만** 하고, `🗑` 로 이 기기 기록을 지운다. 자동 전송은 없다.
- **입력 방어(2026-11-16)**: 2,000자(서버 `QQ_MAX_PROMPT`) 카운터 — 넘으면 빨갛게 표시하고 **보내지 않는다**(서버 거절 전에 막음). 높이는 `requestAnimationFrame` 으로 한 번만 계산(최대 180px) — 타자마다 reflow 하지 않는다. 보내는 동안 `[보내는 중...]` 으로 잠가 연타 중복을 막는다(`ORD_SEND_BUSY`). 승인·전송은 `ORD_EPOCH` 를 올려 **그 전에 시작한 목록 응답이 늦게 와도 덮어쓰지 않는다**.
- **실행 엔진 배지(2026-11-16)**: 결과가 `[agy] …` 처럼 엔진 이름으로 시작하면(워커가 붙임) 카드에 `⚡ agy`/`⚡ claude`/`⚡ 게이트웨이` 칩 — 폴백이 일어났는지 한눈에 보인다. `claude_prompt` 결과에만 붙인다.
- **목록 다시 그리기**: `ordSig`(id·status·result·error·duration)가 같으면 `renderOrderHead` 만 다시 쓰고 목록 HTML 은 건드리지 않는다(깜빡임·스크롤 튐 방지). 그릴 때 `ord-list` 의 `scrollTop` 을 지킨다.
- **탭 복귀(2026-11-16)**: `visibilitychange` → `ordOnShow()` — 카운트다운 재계산, 실행 중 오더가 있으면 1회 확인, 상태등 캐시가 5분을 넘겼을 때만 `queue_status` 1회.
- **AI 엔진 선택(2026-11-15)**: `자동 (정품 Claude→agy→FreeLLMAPI)` · `정품 Claude` · `제미나이 agy` · `FreeLLMAPI`. 값은 `payload.engine` 으로 가는데 **`auto` 는 싣지 않는다**(워커 기본값과 같은 뜻이라 오더 모양을 안 바꿈). 고른 엔진은 `localStorage.portal_ord_engine` 에 기억한다.
  - 엔진 선택이 노트북까지 닿으려면 **Code.gs 재배포가 필요**하다(`qqPayloadOf_` 가 engine 을 싣도록 고침). 예전 배포여도 화면은 그대로 동작하고 엔진값만 무시된다(오더는 auto 로 실행).
  - 서버는 `QQ_ENGINES = ['auto','claude','agy','freellmapi']` 로 검사하고 **모르는 이름은 `bad_request`**(조용히 auto 로 바꾸지 않음). `queue_list` 응답에 `engines` 를 함께 준다(화면은 고정 목록도 갖고 있어 예전 서버에서도 그려진다).
- **오더 도움말 패널(2026-11-15)**: `ord-help`(details) 안에 4갈래 — 🔄 저장소·최신화 / 📈 가계부·돈 / 🔎 조회·분석(파일 안 고침) / ✏️ 파일 수정(승인 필요).
  예시 버튼(`.ord-ex`)은 `ordExample(this)` 로 `data-fill` 글을 입력칸에 **채우기만** 하고(저절로 보내지 않음), `data-edit="1"` 이면 `파일 수정 허용` 체크까지 켠다. 예시는 사용자가 확인하고 보낸다.
- **`파일 수정 허용`(mode=edit)은 절대 바로 실행하지 않는다** → `WAITING_APPROVAL` 로 세우고 15분 안에 `[✅ 승인]`을 눌러야 `PENDING` 으로 내려간다(지나면 `EXPIRED`). 승인은 payload 해시에 묶여 있다(`approval_hash`).
- 목록은 최근 18건(최대 20). **payload 원문은 내보내지 않는다** — 주민·전화번호는 `[REDACTED]`, 내용은 한 줄 요약. 결과·오류도 같은 규칙으로 가린다.
- 서버가 예전 배포(오더함 모름)·`QUEUE_SHEET_ID` 미설정·시트 칸 부족·통신 실패면 **빨간 에러 대신 안내**(`ord-note`). `loadOrders()` 는 설정 전엔 요청을 보내지 않는다.
- 화면 값은 전부 `esc()` (오더 내용·결과·상태 모두 밖에서 온 글). 새로 그리는 함수는 `renderOrders`/`applyOrderList`/`renderOrderNotice` 하나씩만 거친다.
- 테스트: `portal_server` 9)절(규격·화이트리스트·해시·중복·만료·감사·잠금) · `portal_integration` R)절(그리기·승인/거절·Enter·XSS·안내 상태) · **S)절(자동 확인 조건·10분 상한·카운트다운·다시 실행·최근 글 5개·2,000자 방어·전송 잠금·늦은 응답 차단·탭 복귀)**. 가짜 스프레드시트는 `tests/lib/portal_fake_server.js` 가 읽기/쓰기(`appendRow`·`getRange().setValues`)까지 흉내 낸다.

## 🖥️ 작업 관제 (2026-11-17)

- 오더함 **위**에 `「🖥️ 작업 관제」` 카드(`#mon-card`) 하나. 기기 카드 4개(`#mon-cards`) + 통합 이력(`#mon-feed`) + `⟳`(`monRefresh(true)`).
  - **🤖 피클** = `status/agent.json`(공개, 개인정보 없음) 또는 서버 `agent_status`(드라이브 비공개 파일). 진행 중이면 작업·프로젝트·경과(1초), 30분 넘게 갱신이 없으면 **응답 없음**, 쉬는 중이면 마지막으로 끝낸 일과 결과.
  - **🏠 집 노트북** = `queue_status` 의 `heartbeat` + `queue_list` 의 `RUNNING` 오더. 실행 중이면 종류·작업 위치·요약, `⏱ 경과`(1초마다), 접수 시각. 하트비트가 10분 넘게 끊기면 **응답 없음**.
  - **💻 회사 PC** = 두 신호를 함께 본다. ① **PC 비트**(`agent_beat target=pc`, 드라이브 `포털_agent_pc.json`)가 있으면 그걸 먼저 — 비공개(Private) 저장소(`smartstore-hub`) 작업과 커밋 전 로컬 작업까지 보인다. 작업 중이면 프로젝트·작업명·경과(1초)·출처(`직접 표시`/`커밋 알림`), `stale_min`(직접 30분·커밋 120분)을 넘기면 **미확인**, idle 이면 마지막 작업. ② 비트가 없으면 지금처럼 브라우저가 GitHub(`api.github.com`)을 직접 읽은 **공개 저장소 4곳**(가계부·콘텐츠 허브·보험관리툴·포털)의 커밋·CI — 가장 최근 푸시가 10분 이내=방금 작업 / 1시간 이내=최근 작업 / 그 뒤=조용함.
  - **회사 PC 1줄 리포터(`tools/pc-beat.ps1`)**: 공개 파일이라 **키·서버 주소를 넣지 않는다**. 키는 그 PC 의 `%USERPROFILE%\.portal-beat.json`(또는 `PC_BEAT_URL`·`PC_BEAT_KEY` 환경변수)에만. `setup`(주소·키를 마스킹 입력으로 받아 저장 + `$PROFILE` 에 `pcbeat` 함수 + 자기 자신을 `%LOCALAPPDATA%\pc-beat.ps1` 로 복사) · `start "작업명" [프로젝트]` · `done` · `hook`(그 레포 `.git/hooks/post-commit` — 커밋 제목으로 `source=commit`·`stale 120`) · `test` · `status`. 보내기 전에 전화·메일·주민번호·32자 hex 를 `***` 로 가리고(`<PCBEAT_MASK>` 구간을 테스트가 같은 정규식으로 검증), 커밋 훅은 셸 `&` 로 **비동기**라 커밋을 붙잡지 않는다. 보내기 실패는 조용히 넘어간다(작업을 막지 않음).
  - **📋 오더 큐 · 자동화** = `queue_list` 가 주는 건수(PENDING·RUNNING·승인 대기·TIMEOUT_REVIEW·누적 완료/실패) + 오늘 끝낸 건수 + 자동 확인 상태.
- **정체 의심(`ordStale`)**: `RUNNING` 인데 `claimed_at`(없으면 `created_at`)부터 **20분**(워커 `CQ.STALE_MS`) 넘으면 노랑 `정체 의심`, **1시간** 넘으면 빨강 `멈춘 것 같아요`. 시트의 RUNNING 은 노트북이 죽어도 지워지지 않으므로(포털이 쓸 수 없음) 이 배지가 그 자리를 메운다. 오더 카드에도 `⚠ ⏱ …째 정체 의심` 배지.
- **생애주기(`ordSteps`)**: 오더마다 `① 접수 › ② 실행(차례/실행 중/승인 대기) › ③ 결과(끝냄/실패/실행 안 함)` 알약 3개. `PENDING`=② 실행 차례, `RUNNING`=② 실행 중, `DONE`=①②③ done, `FAILED`/`TIMEOUT_REVIEW`=③ 실패, `REJECTED`/`EXPIRED`=② 실행 안 함.
- **프로젝트 묶음(2026-11-17)**: `PROJ_LIST` = `smartstore`(🛒 묘한살림) · `content`(🎬 콘텐츠허브) · `gaegyebu`(📒 가계부) · `portal`(🖥️ 포털·연동) · `life`(📋 생활·행정). 오더는 `PROJ_OF_WS[workspace]`(토스 동기화는 가계부, 작업 위치가 없으면 생활·행정), 커밋은 `PROJ_OF_REPO`, 피클 작업은 `task.project`. `#mon-proj` 칩이 프로젝트별 `진행 N · 승인 N · 예정 N` 을 보여주고 누르면 `MON_PROJ` 필터(이력에만 적용).
- **통합 이력(`monEvents`)**: 오더 이벤트(끝난 오더는 `finished_at`, 그 외 `created_at`) · GitHub 커밋 · 피클 작업(`agentEvents`)을 시간 내림차순으로 섞어 최대 24건. 출처 배지 = `🤖 피클` / `🏠 노트북` / `💻 회사 PC` / `⚡ 에이전트`(`Merge pull request #N from …/agent/…` 커밋만). 갈래 버튼(`data-f` = all/pk/nb/pc/ag)은 `MON_FILTER`.
- **피클 상태 파일 규격(`status/agent.json`)**: `{version, updated_at, agent:{state:'working|idle', task, project, started_at, id}, tasks:[{id, project, title, state:'working|done|failed|planned', started_at, ended_at, result}]}`. **공개 저장소이므로 사람 이름·전화·계좌·금액 상세는 쓰지 않는다**(제목은 일 종류만). 피클이 일을 시작·끝낼 때 이 파일을 직접 덮어쓴다. 서버로도 읽으려면 드라이브 `김성래포털/포털_에이전트상태.json` 에 같은 모양으로 두면 `agent_status` 가 읽어 주고(`min`·`stale` 계산, 전화·주민 가림), 포털은 둘 중 `updated_at` 이 더 최신인 쪽을 쓴다.
- **GitHub 호출 예절**: 커밋 5분(`GH_TTL`)·CI 15분(`GH_RUN_TTL`) 캐시를 `localStorage.portal_gh_cache` 에. 로그인 없이 **시간당 60회**뿐이라 `⟳` 없이는 캐시가 신선하면 부르지 않는다. 403/429 면 `limited` → "호출 한도" 안내 + 저장된 기록 유지. **`ghCanFetch()` = https 페이지에서만**(http·파일로 열면 브라우저가 섞인 요청을 막음) — 테스트 가짜 화면에는 `location` 이 없어 자동 호출이 일어나지 않는다. 피클 상태 파일은 `agentCanFetch()`(http/https) 로 같은 방식으로 막는다.
- **그리기 규칙**: `monRender()` 는 `ordSig`+오더시각+건수+GitHub/상태등/피클 시각+필터 서명이 같으면 아무것도 안 건드린다. 경과 시간은 `ordTick` 이 `.ord-elapsed[data-since]` 글자만 1초마다 바꾼다(`ordTickStart` 는 `.ord-cd` 또는 `.ord-elapsed` 가 있을 때만 타이머).
- **서버 확장(재배포 필요)**: `Code.gs` `qqItem_` 가 `claimed_at`·`claimed_by` 를, `heartbeatStatus_` 가 `current`·`current_type`·`daemon`·`processed`·`polls`·`version` 을, `agentStatus()` 가 드라이브 `포털_에이전트상태.json`(읽기 전용·가림)을 준다. 예전 배포여도 화면은 그대로 동작하고(접수 시각 기준·하트비트·피클 서버 기록 없음), 재배포하면 경과 시간이 정확해지고 오더 목록에 없어도 하트비트만으로 "지금 작업"이 보인다.
- 테스트: `portal_integration` **T)절**(정체 의심 임계값·생애주기·카드 4개·CI 표기·통합 이력 정렬/필터/이스케이프·다시 그리기 서명·GitHub 미호출) · **U)절**(프로젝트 묶음·칩·필터, 피클 카드 3상태, 피클 이력) · `portal_server` 8)절(하트비트 현재 작업) · ⑬-2(claimed 필드) · 10)절(agent_status 가림/상한/예외).
