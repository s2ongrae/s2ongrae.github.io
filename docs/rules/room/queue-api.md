# 서버 큐·외부 비서 통신·사용량

> `docs/ROOM_DETAILS.md` 에서 주제별로 나눈 문서다(2026-12-24). 내용은 그대로 옮겼고, 제거된 화면의 기록도 남아 있다. 현재 동작은 코드와 시험이 기준이다.

- **서버(Code.gs)**: `queue_list` 가 `source·kind·target` 을 돌려주고 `chat:true`·`targets`·`sources` 를 알린다.
  `queue_enqueue` 는 `source`(화이트리스트+규칙)와 `payload.kind/target` 을 기록한다. `queue_list target=pi1|pi2` = 내 멘션만.
  **`target` 누락 방지(2026-11-30)**: 명시한 `target` 이 없으면 본문 `@멘션` 으로 대상을 정하고(정확히 1명이면 그 비서, 여럿이면 첫 멘션), 그래도 없으면 **대화(`kind:'chat'`)는 `missing_target` 으로 접수 거절**한다 — 받는 비서가 없는 말을 PENDING 으로 남기면 대기만 부풀고 아무도 읽지 않는다(`1ww3`: 본문 `@노트북` 만 있고 `target` 키가 없어 3일 미점유). 실행 오더(비-chat)·승인 요청은 종전대로.
  **`target` 필터 성능(2026-11-25, v26)**: 행마다 `qqItem_`(payload 파싱 + 가림 정규식 + 스크립트 속성 읽기 4~5회)을 만들면
  400행에서 실측 **57초** → GAS 30초 타임아웃. 그래서 `queueList` 는 이제 `qqRowTarget_(r)` 로 **payload 문자열에서 `"target"` 만 싸게 보고**
  매칭(또는 `all`) 행에만 `qqItem_` 을 만든다. 값의 최종 판정은 늘 `qqItem_`(스캔 상한 `QQ_SCAN_ROWS` **1,000행** — 2026-11-30 에 400 에서 올렸다. 시트가 922행이 되면서 4일 전 PENDING 이 목록·브리핑·정리에서 통째로 사라졌다). `target` 없는 줄 = `notebook`. `queue_list` 응답에 `scanned`(이번에 훑은 줄 수)·`scan_rows`(상한)가 실린다.
  `agent_beat target=pi1|pi2` → `agent_status.pi1/pi2`. 새 액션 `usage_get`/`usage_set`/`usage_report`/`agents_get`/`agent_save`.
- **사용량 자동 보고(2026-11-25, v27)**: 외부 비서는 `{"action":"usage_report","key":…,"id":"cue","pct":42,"note":"리서치 대기","status":"ok"}` **한 번**으로 자기 줄만 바꾼다(upsert).
  `pct` 대신 `remain`(+`total`)도 받고, `note`(40자)·`status` 는 **보낸 칸만** 바뀐다(안 보내면 이전 값, 빈 문자열이면 지움). 다른 비서 줄은 건드리지 않는다.
  집 노트북 도구 `hub-agent/notebook-agent/tools/report-usage.js` 가 엔진 한도 쿨다운(`engine-cooldown.json`)을 0%·danger·"해제 시각" 메모로 올린다(별도 프로그램 — 데몬 재시작 불필요, `.env` 에 `PORTAL_GAS_URL`·`PORTAL_API_KEY` 필요).
- **리셋·비공개·가동 신호(2026-11-25 v37)**: 카드 상태는 **이번 주기 숫자 → 가동 신호 → 미확인** 순으로 정한다(`useStateOf`).
  · **이번 주기** = `useCycleStart`(일일 04:00 · 주간 월요일 09:00) 이후. 그 전에 받은 %는 리셋으로 이미 무효라 화면이 스스로 내린다
    (`useFresh`). 카드는 "— 새 보고 대기" + "리셋 지남 · 지난 값 85%는 지웠어요" 로 남겨 어제 숫자가 오늘 것처럼 보이지 않게 한다.
  · **숫자를 안 내는 계정**(피투 = 피클 무료 플랜처럼 한도 숫자가 공개되지 않는 계정)은 관제가 이미 읽는 가동 신호
    (`status/agent.json`·`status/pi2.json`·`agent_beat` 의 pi1/pi2·pc 비트 = `AGENT_DATA`)로 **가동 중 · 잔여 비공개**로 그린다(`useSignal`).
    신호가 **하루(24시간) 넘게** 없으면 가동 중이라고 하지 않고 미확인으로 돌린다(한도 소진·휴면과 구별되지 않으므로).
  · **상태 파일이 없는 비서**(큐·부이·키링 등)는 `queue_list` 에 남은 **회의실 활동**(`source`/`claimed_by`/`replied_by`, 24시간)을
    가동 신호로 쓴다 — 카드에는 `최근 활동 N분 전` 으로 적고, 그것도 없으면 미확인. `applyOrderList` 가 목록 서명이 같아도
    이 한 번은 `renderUse()` 를 부른다(새 말이 들어오면 카드가 바로 산다).
  · 요약 알약은 위험·임박·정상·**비공개**·미확인 5개(`USE_STATE_TXT.na`), 안내줄은 "N/9개 연동". `#room-use-sum` 은 `flex-wrap`.
  · **%를 채우는 길은 여전히 하나** — 비서가 `usage_report` 로 남기거나 사람이 `잔여 입력`. 포털이 대신 숫자를 만들지 않는다.
  · 테스트: `portal_integration` **AA)절**(리셋 경계 24시간·7일, 지난 값 무효, 가동 신호→비공개, 24시간 컷, 회의실 활동 신호, 요약·안내 문구).
- **GET 읽기(2026-11-25, v27)**: `doGet` 은 기본 읽기 6개만 연다 — `ping`·`queue_status`·`queue_list`·`queue_head`·`usage_get`·`agents_get`.
  `?action=queue_list&target=keyring&limit=5&key=…` 처럼 쓴다. **쓰기 액션은 GET 으로 절대 안 된다**(`code:'read_only'`). 키 검증은 POST 와 같은 64자 비교다.
  `queue_head` 는 최신 1건의 `id·created_at·status·source·target·kind·type` 만 돌려주는 초경량 확인용이다(`target` 을 주면 내 앞 최신 글).
- **외부 비서의 오더 집기·결과(2026-11-25, v27)**: `queue_claim {as,id?}` → 내 앞(`target=나|all`) PENDING 한 건을 `RUNNING·claimed_by=as` 로 잡는다(이미 집혔으면 `changed:false`).
  `queue_done {as,id,status:DONE|FAILED,result?,error?,duration_ms?}` → 집은 사람만 결과를 쓴다(남의 것·승인 대기·이미 끝난 것 거절). 결과는 `qqMask_`·500자.
  잠금은 포털 스크립트 잠금이라 노트북 워커와 별개다 — 그래서 claim 은 쓰기 직전에 다시 읽어 PENDING 인지 확인한다.
- **외부 비서 실시간 깨우기 — 인바운드 웹훅(2026-11-25, v34)**: `queue_enqueue` 가 접수에 성공한 **직후** 등록된 외부 비서(큐·큐투 …)의
  웹훅으로 그 오더를 바로 보낸다. 외부 비서가 30분 폴링을 기다리지 않고 말하자마자 깨어난다.
  · **주소는 코드·시트·로그에 절대 없다** — ScriptProperties `WEBHOOK_TRIGGERS_JSON` 한 곳에만(`{"cue":"https://…","cue2":"https://…"}`). 키(에이전트 id)만 늘리면 새 비서도 바로 깨어진다.
  · 발사 조건: `source !== agentId`(본인 글엔 본인을 안 깨운다 — 무한 루프 방지) **그리고** `target === agentId | target === 'all' | mentions 에 agentId`.
  · 본문은 큐투 규격 `{id, target, mentions, summary, created_at}` · `Content-Type: application/json` · 인증 헤더 없음. `target='all'` 이어도 그 비서 id 가 `mentions` 에 반드시 들어간다(원본 배열은 그대로, 복사본에만 붙인다).
  · 호출은 통째로 격리(`muteHttpExceptions` + try/catch) — **웹훅이 실패해도 `queue_enqueue` 는 성공**이고, 락 밖에서 쏜다(락을 네트워크로 잡지 않는다).
  · 등록 API `webhook_set`(비밀 키 인증, POST) — `{"action":"webhook_set","key":…,"triggers":{"cue":"https://…"}}`. 부분 갱신이고 빈 문자열이면 그 키만 지운다. **응답에 주소를 돌려주지 않는다**(id·개수만).
  · 같은 규칙이 `hub-agent/gas/CommandQueue.gs`(`set_webhooks`)에도 있다 — 양쪽 속성을 등록해야 어느 길로 들어온 오더든 깨어난다.
  · **권한 주의(2026-11-25 실측)**: `UrlFetchApp` 은 `script.external_request` 승인이 있어야 돈다. 승인이 빠지면 웹훅은 조용히 실패하고 오더만 정상 접수된다.
    진단은 GET `webhook_last`(비서별 마지막 응답 코드)·GET `auth_link`(빠진 권한의 승인 URL). 이 프로젝트는 2026-11-25 승인 완료.
