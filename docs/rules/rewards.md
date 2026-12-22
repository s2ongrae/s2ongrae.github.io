# 수익 기록·파트너스 정산 상세 규칙

> 2026-12-22 `CLAUDE.md` 에서 옮겼다. 새 규칙과 결정(날짜·이유)은 여기에 적는다.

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
