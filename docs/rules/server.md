# 서버·인증·배포 상세 규칙

> 2026-12-22 `CLAUDE.md` 에서 옮겼다. 새 규칙과 결정(날짜·이유)은 여기에 적는다.

## 서버 (Code.gs)

- POST 전용, 모든 요청에 비밀 키. `doGet` 은 안내 문구만.
- 동작: `ping`, `getTaskLists`, `getTasks`, `addTask`, `completeTask`, `deleteTask`, `getCalendarEvents`(ym), `createEvent`, `deleteEvent`, `cal_list` / `cal_create` / `cal_update`(🗓️ 비서·큐 전담 일정 API — 2026-11-26, **삭제는 없다**), `loadMemos`, `saveMemos`(baseRev, force), `queue_status`(읽기 전용), `agent_status`(읽기 전용 — 드라이브 피클 상태 + `direct`·`pc` 비트 + `beat_targets`), `queue_list` / `queue_enqueue` / `queue_decide` / `queue_claim` / `queue_done`(오더함), `agent_beat`(기기 상태 비트 — `target:'direct'|'pc'`, `stale_min` 5~240, `source`), `usage_get` / `usage_set` / `usage_report`(📊 비서 사용량), `agents_get` / `agent_save`(👥 참여 비서 명부·담당), `webhook_set`(🔔 외부 비서 웹훅 주소 — ScriptProperties), `reward_summary` / `reward_list` / `reward_add` / `reward_remove`(💰 수익 기록 — 2026-12-07, `docs/rules/rewards.md`). GET 읽기는 `ping`·`queue_status`·`queue_list`·`queue_head`·`queue_brief`·`queue_inbox`·`approval_list`·`usage_get`·`agents_get`·`webhook_last`·`auth_link`·`reward_summary`·`report_list` (정본은 `Code.gs` 의 `GET_ACTIONS`. GET 쓰기 폴백은 `GET_WRITE_ACTIONS`).
- **일정 API(2026-11-26)**: 큐가 직접 부른다. 날짜는 'YYYY-MM-DD'(종일)·'YYYY-MM-DDTHH:mm'·공백 형식, 시간대 생략 시 `Asia/Seoul`. **종일 `end` 는 마지막 날(포함)** — `cal_list` 결과를 `cal_update` 에 그대로 넣어도 하루 밀리지 않는다. `cal_create` 는 같은 제목·같은 시작이면 `duplicate:true` 로 기존 id 를 돌려주고(`allowDuplicate:true` 로 해제), `cal_update` 는 안 보낸 값을 그대로 둔다. 기간 상한 62일. **삭제 액션은 없다** — 지우는 일은 화면(`deleteEvent`)에서만.
- **`agent_beat`(2026-11-18)**: `target` 이 없으면 `direct` — 예전 `$PROFILE free` 함수와 그대로 호환된다. 파일은 `포털_agent_직접.json` / `포털_agent_pc.json` 두 장(같은 스키마·이력 8건·`qqMask_` 가림). `agent_status` 는 둘을 `direct`·`pc` 블록으로 내려주고 `beat_targets` 로 **이 배포가 pc 를 아는지** 알려준다(화면이 재배포 안내를 고를 때 씀).
- **오더함은 `work/hub-agent/gas/CommandQueue.gs` 와 100% 호환**이어야 한다: 같은 22칸(`CQ_COLS`), 같은 상태값(`PENDING`·`WAITING_APPROVAL`·`RUNNING`·`DONE`·`FAILED`·`REJECTED`·`EXPIRED`·`TIMEOUT_REVIEW`), 같은 `Audit_Log` 11칸, 같은 payload 해시(canonical JSON 의 SHA-256 — 워커 `lib/approval.js` 와 같은 값). 바꿀 때는 양쪽을 같이 고친다.
- 오더함 화이트리스트는 `git_pull`·`toss_sync`·`claude_prompt`·`content_render`·`content_draft`(2026-12-27 추가. 허브 AI 초안이 여기서 전부 거절되고 있었다)·`product_extract`(2026-12-28 추가. 허브 상품 수집, 같은 이유)뿐(`QQ_TYPES`). `git_push`·`smartstore_api_relay` 는 포털에서 접수하지 않는다. 작업 위치는 `QUEUE_WORKSPACES`(선택, 없으면 `gaegyebu,content-hub,insurance-manager,smartstore-hub`).
- `claude_prompt` 의 payload 는 `{prompt, mode}` 이고, 엔진을 골랐으면 `engine` 이 더 붙는다(`{prompt, mode, engine}`). **payload 해시는 engine 까지 묶는다** — 승인 뒤 엔진이 바뀌면 노트북이 거절한다.
- 오더함은 시트를 **쓰기도** 한다 — 쓰기는 `getScriptLock()` 안에서만(못 잡으면 `busy`). 이 잠금은 워커 스크립트의 잠금과 별개라서, 승인은 `WAITING_APPROVAL` 줄만 건드리고 쓰기 전에 그 줄을 다시 읽어 판단한다. 시트 ID 는 여전히 스크립트 속성에만.
- `queue_status` 는 시트·드라이브를 **읽기만** 한다. 시트 ID·파일 ID 는 **스크립트 속성**에만: `QUEUE_SHEET_ID`(Command_Queue 가 있는 스프레드시트), `HEARTBEAT_FILE_ID`(선택). 응답에 ID 는 넣지 않고, 못 읽어도 예외 대신 `state:'unknown'`.
- 토스 동기화 날짜는 드라이브 `가계부/가계부_주식스냅샷.json` 의 `latest.date`(없으면 파일 수정 시각)에서 읽는다 — 가계부 서버와 같은 파일이라 추가 설정이 없다.
- 입력 검사: 월·날짜·시간 형식, ID 길이, 제목 길이. 종료 시간이 없거나 시작보다 빠르면 1시간짜리로.
- 메모 저장: 잠금, rev 확인, 절반 아래로 줄면 `shrink` 거부, 하루 1회 백업(14일), 손상 파일 보호.
- Apps Script 서비스(+)에 **Tasks API** 가 추가돼 있어야 한다.

## 🔐 서버 인증

- 🔐 서버 인증: 사람은 **구글 원클릭 로그인**(`gis_login` → 12시간 서명 세션. **관리자 이메일만 들어온다 — 2026-12-14 부터 체험 없이 그 밖의 계정은 막는다**, `AUTH_ALLOW_TRIAL=1` 속성이면 예전 3일 체험)으로, 비서·자동화는 예전 64자 비밀 키로 들어온다. 판정 규칙은 `apps-script/GisAuth.gs`(순수 모듈 — Node 시험과 GAS 가 같은 파일을 쓴다), 설계·발급 절차는 `docs/GOOGLE_GIS_AUTH_SPEC.md`, 명단은 Drive `김성래포털/포털_인증.json`.
  · 브라우저 쪽 공통 규칙은 **`auth-client.js`** 한 곳(열쇠 없는 세 문·세션 저장·화면 판정·GIS 버튼) — 포털과 `/room/` 이 같이 쓴다. 클라이언트 ID·이메일을 코드에 쓰지 않는다(서버 `auth_config` 만).
  · **세션으로 여는 데이터 액션은 `Code.gs` 의 `SESSION_SCOPE` 표에 있는 것만.** 표에 없으면 `session_scope`. 개인 데이터(메모·일정·오더)는 **관리자 역할만**(다른 계정에 레이 님 개인정보가 새지 않게) — 사용자별 분리 전까지. 키와 세션이 같이 오면 **키가 이긴다**.
  · 시험: `tests/gis_auth.test.js` · `tests/gis_server.test.js` · `tests/gis_session.test.js`(권한 범위) · `tests/gis_ui.test.js`(화면·배선). 표를 고치면 세 곳(`Code.gs`·`auth-client.js` `state()`·스펙 §8-1)을 같이 고친다.

## 배포

- 앱: `index.html` 을 GitHub 에 올리면 끝.
- 서버: `apps-script/` 에서 clasp 로 배포한다. `clasp push` → `clasp version "설명"` → `clasp list-deployments` 에서 `@HEAD` 가 아닌 배포 id 로 `clasp redeploy <id> -V <새 버전> -d "설명"`. `apps-script/.clasp.json` 은 git 에 안 올린다. 편집기로 할 때는 Code.gs 를 붙여 넣고 배포 관리 → 새 버전. 보안 설정을 처음 할 때만 새 배포 + `createSecretKey` + 옛 배포 보관.
- **`queue_status`·오더함을 처음 배포할 때**: `SpreadsheetApp` 을 쓰므로 권한 승인을 한 번 다시 받아야 한다(배포 관리 → 새 버전 → 승인). 그리고 스크립트 속성에 `QUEUE_SHEET_ID` 를 넣어야 상태등·오더함이 켜진다. 배포 전에는 화면이 `미연결 (세팅 대기)` / 재배포 안내로 남는다(정상).
