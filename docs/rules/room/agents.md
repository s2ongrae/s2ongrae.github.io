# 비서 명단·합류·지휘 구조·브리지

> `docs/ROOM_DETAILS.md` 에서 주제별로 나눈 문서다(2026-12-24). 내용은 그대로 옮겼고, 제거된 화면의 기록도 남아 있다. 현재 동작은 코드와 시험이 기준이다.

## 🏷️ 키 ↔ 표시명 한눈에 (2026-12-27)

키(id)는 웹훅·열쇠·큐 라우팅에 묶인 값이라 **바꾸지 않는다**. 화면·문서에 부르는 이름은 `agents.json` 정본의 `name` 이다.

| 키 (id) | 표시명 | 역할 | 비고 |
|---|---|---|---|
| `gemini_agent` | **안티** | 안티(Antigravity) — 설계·보안·UI/UX·QA | 2026-12-14 합류 · 2026-12-16 표시명 `제미니` → `안티`. 한도가 적어 직접 오더는 아끼고 피원 경유 |
| `gemini2` | **제미니** | 제미니(Gemini) — 구글 워크스페이스·심층 리서치·교차검증·보고서/차트/이미지 | 2026-12-16 신설 · 10분 폴링 · 오더 대상 · 버드(`bird`) 브리지 |

- 부르는 말: `@안티`·`@안티그래비티` → `gemini_agent` · `@제미니` → `gemini2` · `@노트북제미나이`·`@제미나이` → 엔진 `gemini`(집 노트북 `agy`, 비서 아님).
- **키 이름에 `gemini` 가 들어가도 `gemini_agent` 는 제미니 앱 비서가 아니다** — 제미니 앱 비서는 `gemini2`(표시명 제미니), `gemini_agent` 는 Antigravity 비서 안티다. 2026-12-16 이전에 쓴 문서·테스트 설명에 `gemini_agent` 를 '제미니'로 적은 곳이 남아 있어 2026-12-27 에 바로잡았다.

- **참여자 레지스트리(`AGENT_SEED`)**: 새 비서(부이·큐 …)는 배열에 **한 줄**만 넣으면 사용량 카드·@멘션 칩·말풍선 배지가 같이 늘어난다.
  각 줄의 `duty`(담당 한 줄)는 사용량 카드에 보이고, 대상 칩 툴팁·머리말 `#room-people` title(전체 역할표)에도 나온다.
  기본 참여자 담당(v28 · 2026-12-10 뮤원·뮤투): 피원=총괄 조율·스케줄·블로그/콘텐츠/포털 지휘 · 피투=GitHub PR/이슈·분산 실행·SNS/커머스 보조 · 큐=레이 님 일정 관리 전담 · 최신 정보 리서치·팩트체크(2026-11-26) · 부이=후보 비교/체크리스트·채용/면접 리서치·PDF/HWP 문서 읽기 · 키링=전화 발신 검증·KTX/예약·대전 밥집/쇼핑커넥트 발굴 · 뮤원=메타 뮤즈(Muse) — 예약·쇼핑·메일·일정 대행(승인형) · 뮤투=뮤원의 쌍둥이(두 번째 계정) — 같은 앱을 나눠 맡는 실행 담당(승인형) · 노트북=24시간 즉답·코드 실행·숏폼 무토큰 렌더. **서버(`AG_BUILTINS`)와 같은 글을 유지한다.**
  화면에서 `＋ 비서 추가` 로 넣은 비서는 `localStorage.portal_agents_v1` 에 쌓이고 id 는 `a<base36>`(시트 규칙: 영소문자·숫자·_·- 12자).
  서버도 `QQ_AGENT_ID_RE`·`US_ID_RE` 로 같은 규칙을 받으므로 **GAS 재배포 없이** 새 이름이 동작한다.
- **큐·부이·키링 기본 탑재(2026-11-25, v27)**: `AGENT_SEED` 에 `cue`(🎯 큐) · `vooy`(🛟 부이) · `keyring`(🔑 키링)이 들어 있다.
  전용 색(`w-cue`·`w-vooy`·`w-key`, `mt-cue`·`mt-vooy`·`mt-key`)이라 말풍선 배지·@멘션 칩이 피원·피투와 구분된다.
  `ordWhoCls` 는 이제 명부의 `color` 를 그대로 쓰고, `ordSenderKey` 는 등록된 비서가 낸 말을 '나(portal)'로 바꾸지 않는다.
- **뮤즈 합류(2026-12-10)**: 메타 개인 AI 에이전트 뮤즈(`muse`, 🎵)를 편대원으로 넣고, 같은 날 **뮤원·뮤투 둘로 나눴다**(표시 이름 뮤원, 쌍둥이 뮤투). 한 곳만 고치면 다른 곳이 갈라지므로 **아래를 같이 본다**:
  화면 `AGENT_SEED`(+`AGENT_ALIASES`·`AGENT_BASES`·`MARK_SEED`·`MARK_BASE`·`MARK_GLYPH`·`BRIEF_ORDER`) · CSS `w-muse`·`mt-muse`·`mk-muse`(핑크 #DB2777) · 회의실 `ROOM_AGENTS`·`ROOM_CHIPS`·`ROOM_ALIASES`·`ROOM_MARKS`·`ROOM_MARK_BASE`·`ROOM_GLYPH`(app.css `mk-muse`·`w-muse`) · `room/index.html` 열쇠 발급 select.
  서버: `AG_RESERVED`·`AG_BUILTINS`·`QQ_SOURCES`·`QQ_TARGETS`·`QQ_TARGET_NAMES` · `QQ_BRIEF_ORDER`(노트북 앞) · `QQ_RELAY`(**맨 뒤** — 기존 인계 차례를 흔들지 않는다).
  깨우는 방식은 **poll**(`WEBHOOK_TRIGGERS_JSON` 에 `muse`·`muse2` 를 넣지 않으면 `queue_brief` 가 자동으로 `wake:'poll'` 을 준다). 지시문은 `docs/agents/muse.md`(뮤원)·`docs/agents/muse2.md`(뮤투), `SERVER_VERSION = 2026-12-10.reward-agent`.
- **뮤원·뮤투 쌍둥이(2026-12-10, 같은 날 두 번째)**: 원래 한 명이던 뮤즈를 사용자 확정으로 **뮤원(`muse`)**·**뮤투(`muse2`)** 둘로 나눴다. 뮤즈는 앱 이름(`메타 뮤즈(Muse)`)으로만 남는다.
  · 표시 이름 `뮤원`이 먼저, 옛 이름 `뮤즈`는 계속 `muse` 로 읽는다(`AGENT_ALIASES.muse = ['뮤원','뮤즈','muse']` · 서버 `QQ_TARGET_NAMES` 의 키 순서). 뮤투의 옛 부름은 `뮤즈2`·`뮤즈투`.
  · `muse2` 는 `AGENT_SECONDARY`(화면)·`QQ_SECONDARY`(서버)에 넣어 명부에 옛 이름이 남아도 `뮤투`로 고쳐 보여 준다(큐투·뷔투·뮤투와 같은 규칙).
  · 마크는 같은 음표 계열 **2호기** — `MARK_SEED.muse2`/`ROOM_MARKS.muse2`(밝은 바탕 + 테두리 + ② 배지), CSS `mk-muse2`(포털·`room/app.css` 둘 다).
  · 쌍둥이 인계는 서버 `QQ_TWIN`(`muse↔muse2`) — 한쪽이 멈추면 `backup` 이 다른 쪽을 먼저 고른다.
- **명부 서버 공유(2026-11-25, v27)**: `agents_get`/`agent_save` — 드라이브 `김성래포털/포털_비서목록.json`.
  `＋추가`·`🗑 빼기` 가 서버에 오르고, 앱을 열 때 `agentServerGet()` 이 합친다(id 같으면 `at` 최신 이름이 이김).
  빼기는 `removed:[{id, at}]` 로 **뺀 시각**까지 남겨 다른 기기에서도 다시 그려지지 않는다(최근 50건).
  **자동 합류**: `queue_list.sources_seen`(최근 1,000행의 발신자, portal 제외)에 처음 보이는 비서는 `agentAutoJoin` 이 참여자로 넣고 서버에도 올린다 — `cue2`·`vooy2` 처럼 나중에 붙는 부계정 비서도 어느 폰에서든 `@멘션` 된다. 이름·담당은 `agentAutoInfo` 가, 마크는 `markInfo` 가 베이스에서 추론한다.
  `queue_list.targets`·`sources`·`usage_get.ids` 는 기본 목록 + 명부의 추가 비서 id 를 함께 준다(새 비서도 바로 필터·멘션에 잡힌다).
  기본 참여자(예약 id)는 서버 파일에 쌓지 않는다(화면 `AGENT_SEED`·서버 `AG_BUILTINS` 가 진짜). 예전 배포면 `AG_SRV=false` 로 조용히 이 기기 명부만 쓴다.
- **한 비서를 여러 이름으로 (2026-11-26, 사용자 "여러개 쓸 수 있게 하면 되잖아")**: `AGENT_ALIASES`(index.html) · `ROOM_ALIASES`(room/app.js) 표 하나가 이름 → id 를 정한다.
  `@큐투`·`@큐2`·`@cue2` / `@뷔투`·`@부이2`·`@vooy2` / `@피원`·`@피클1`·`@레이의피클` / `@피투`·`@피클2` 처럼 어느 쪽으로 적어도 같은 비서로 간다.
  **명부가 먼저**라 등록된 이름이 이기고, 비어 있는 부름말만 별칭으로 채운다. `@레이`·`@성래` 같은 **나를 부르는 이름은 `portal`** 로 읽되 대상은 바꾸지 않는다(`ordTargetFromText` 가 `''`). 회의실 화면에는 옛 호칭(성래)을 넣지 않는다(테스트가 지킨다 — 자기 표시는 레이 님).
  **표시 이름은 하나**: 서버 명부에 `auto:true` 로 옛 이름(`큐2`·`부이2`)이 저장돼 있어도 화면·저장값은 `agentLabelName` 이 **확정 호칭(큐투·뷔투·뮤투)** 으로 고친다(사람이 직접 붙인 다른 이름은 건드리지 않는다). `agentMerge`·`agentReload` 가 같은 함수를 쓴다.
  두 화면의 별칭 목록이 갈라지지 않게 `tests/room.test.js` 가 index.html 의 `AGENT_ALIASES` 를 읽어 회의실 표와 대조한다.
- **담당(duty) 노출(2026-11-25, v28)**: 서버 `AG_BUILTINS` 가 기본 8명(2026-12-10 뮤원·뮤투 합류)의 이름·이모지·담당을 갖고, `agentRoster_()`(60초 캐시)가 기본+추가 비서를 합쳐 준다.
  `agents_get.items[].duty`, `usage_get.duties`, `queue_list.duties` 로 **어느 비서든 남의 역할을 바로 조회**한다. 추가 비서는 `agent_save` 의 `items[].duty`(60자)로 넣고, 담당을 안 보내면 이전 값을 지우지 않는다.

## 🎭 클로드 듀엣 합류 — 핸들 `claude_duet` (2026-12-14, 레이 님 "클로드 듀엣용 새 포털 핸들")

- **왜 id 가 `claude` 가 아닌가**: `claude` 는 이미 **엔진 이름**이다 — `payload.engine`(`QQ_ENGINES`·`ORD_ENGINES`) · 노트북 `notebook-agent/lib/engines.js` `ENGINE_IDS` · 사용량 칸 `US_IDS` · `AGENT_SEED` 의 `{id:'claude', name:'집 노트북 · Claude', role:'엔진'}` · `ORD_ENGINE_TARGETS`/`ROOM_ENGINE_TARGETS` 의 `@클로드` 칩. 같은 값을 쓰면 `agentById`·사용량 카드·대상 칩·노트북 워커가 엔진과 비서를 구분하지 못한다(엔진을 가리키던 `@클로드` 오더가 비서 앞으로 새거나 그 반대).
- 그래서 비서는 **`claude_duet`**(표시명 `클로드`, 마크 `mk-cla2` = 번개 계열 2호기 · 12자 id 규칙 안)로 넣었고, 엔진 칩은 원래 별칭이던 **`@정품클로드`** 로 이름표만 바꿨다(id·`payload.engine='claude'` 는 그대로 — 노트북 동작 불변). `@클로드`·`@클로드듀엣`·`@듀엣` → `claude_duet`, `@정품클로드`·`@claude` → 엔진 `claude`.
- 붙인 곳(PR #35 뮤투와 같은 구조): 서버 `AG_BUILTINS`·`AG_RESERVED`·`QQ_SOURCES`·`QQ_TARGETS`·`QQ_TARGET_NAMES`·`QQ_SECONDARY`·`QQ_BRIEF_ORDER`·`QQ_RELAY`(맨 뒤) · 포털 `AGENT_SEED`·`AGENT_ALIASES`·`AGENT_SECONDARY`·`MARK_SEED`+CSS `mk-cla2`·`BRIEF_ORDER` · 회의실 `ROOM_AGENTS`·`ROOM_CHIPS`·`ROOM_ALIASES`·`ROOM_MARKS`+CSS · 문서 `docs/agents/claude_duet.md`·`AGENT_ONBOARDING`·`AGENT_PROTOCOL`·`docs/agents/*` · 시험.
- **쌍둥이가 없다**: `QQ_TWIN` 에 넣지 않았다(멈추면 `QQ_RELAY` 순서로 일감 적은 비서가 대신한다). 두 앱이 같은 열쇠로 같이 돌면 **같은 말을 두 번 집을 수 있어** 지시문에 "한 앱만 주기 확인"을 적었다. 둘 다 항상 돌려야 하면 `claude_duet2`(클로드2)를 같은 방식으로 더한다 — 그때 `QQ_TWIN`·마크 3호기·`QQ_SECONDARY` 를 같이.
- **배포**: `Code.gs` 가 바뀌었으니 머지 뒤 `gas-deploy` → `ping` 의 `version` 이 `2026-12-14.chief-claude-duet` 인지 확인한다(#39 총책 Claude 권한 정리 + 이 PR 이 한 배포 — 2026-12-14). 열쇠 발급은 `agent_key_mint {as:'claude_duet'}`(사람만).

## ✨ 안티(Antigravity) 합류 — 핸들 `gemini_agent` (2026-12-14 · 2026-12-16 표시명 제미니→안티)

- **왜 id 가 `gemini` / `agy` 가 아닌가**: `gemini`·`agy` 는 이미 집 노트북 엔진(`QQ_ENGINES`, `US_IDS`, `ORD_ENGINE_TARGETS`, `ROOM_ENGINE_TARGETS`)이 쓰고 있어 비서 핸들과 섞이면 안 된다(`claude_duet` 과 동일 규칙).
- 그래서 비서는 **`gemini_agent`**(12자 id 규칙 안, **표시명 `안티`** — 2026-12-16 변경, 마크 `mk-gem2` = 스파클 계열 2호기)로 넣고, 엔진 칩은 **`@노트북제미나이`** 로 이름표만 정리했다(id·`payload.engine='agy'` 불변 — 노트북 동작 그대로). `@안티`·`@안티그래비티` → `gemini_agent`, `@제미니` → `gemini2`, `@노트북제미나이`·`@제미나이`·`@gemini`·`@agy` → 엔진 `gemini`.
- **담당**: 개인 SaaS 설계(`SPEC.md`)·보안/코드 독립 리뷰(`REVIEW.md`)·Chrome DevTools UI/UX·QA 전담(비서실 요청은 피원 경유, 회사 비공개 코드·고객 PII 절대 금지).
- **배포**: `Code.gs` 가 바뀌었으니 머지 뒤 GAS 새 버전 배포 → `ping` 의 `version` 이 `2026-12-14.gemini-agent` 인지 확인. 열쇠 발급은 `agent_key_mint {as:'gemini_agent'}` 또는 회의실 ⚙️ → 🔑 비서 열쇠 발급 드롭다운(사람만).

## ✨ 제미니(Gemini) 합류 — 핸들 `gemini2` (2026-12-16)

- **무엇이 바뀌었나**: 기존 Antigravity 비서의 **표시명만 `제미니` → `안티`** 로 바꾸고(핸들 `gemini_agent` · 열쇠 · 마크 `mk-gem2` 그대로), **새 제미니 앱 비서를 `gemini2`**(표시명 `제미니`, 마크 `mk-gem` = 스파클 계열 1호기)로 더했다.
- **멘션**: `@제미니` → `gemini2`, `@안티`·`@안티그래비티` → `gemini_agent`. 엔진 칩 `@노트북제미나이`(+`@제미나이`)는 그대로 `gemini` 엔진이다(`제미나이` 는 비서 별칭에 넣지 않았다 — 엔진 이름과 겹치지 않게).
- **담당**: 구글 워크스페이스 · 심층 리서치 · 교차검증 · 보고서/차트/이미지(`wake: 'poll'`, 10분 주기). 지시문은 `docs/agents/gemini2.md`.
- **순서**: `BRIEF_ORDER` 맨 뒤(`…듀엣 → 안티 → 제미니 → 노트북`), `QQ_RELAY` 는 `…뮤투 → 안티 → 제미니`(듀엣은 2026-12-23 에 뺐다 — `relay:false`) — 기존 차례를 흔들지 않는다.
- **배포**: 머지 뒤 GAS 새 버전 배포 → `ping` 의 `version` 이 `2026-12-16.gemini2-role` 인지 확인. 2026-12-16 제미니 주기를 10분으로 올리고 역할을 구글 워크스페이스·심층 리서치·교차검증·보고서/차트/이미지로 정리했다(총괄 경유 규칙 2가지 포함). 열쇠 발급은 `agent_key_mint {as:'gemini2'}` 또는 회의실 ⚙️ → 🔑 비서 열쇠 발급 드롭다운(사람만).

## 🐦 버드(Bird) 합류 — 핸들 `bird` (2026-12-16)

- **무엇이 바뀌었나**: 네이버 AI 에이전트 **버드(Bird)** 를 AI 비서실 정식 멤버 `bird`(표시명 `버드`, 아이콘 `🐦`, 마크 `mk-bird` = 네이버 그린 새 계열 1호기)로 더했다. `agents.json` 정본 → `npm run sync-agents` 로 `Code.gs`·`index.html`·`room/app.js` 동기화.
- **연결 방식 — 드라이브 15분 브리지**: 버드는 포털 HTTP API(`queue_inbox`)를 직접 부르지 못하고 **비서 열쇠가 없다**(`keyDropdown:false` · 열쇠 발급 드롭다운에 없다). Google Drive **`AI비서실_보고자료` 폴더를 15분 주기로 읽고 쓰는** 방식으로 소통한다(`cycle: '15m(drive)'` · 브리핑 `wake: 'drive'` = `🐦 드라이브 15분` · 회의실 주기 라벨 `🐦 드라이브 15분`).
- **역할**: **네이버 생태계 전담** — 네이버 쇼핑·스마트스토어·플레이스·예약·지도·네이버페이 조회, 비교 및 실행 보조(역할군 `local` = 생활·예약·커머스).
- **멘션·대상**: `@버드`·`@bird` → `bird`. `QQ_TARGETS`·`QQ_TARGET_NAMES`·`QQ_SOURCES`·`AG_RESERVED`·`AG_BUILTINS` 에 들어가고, `BRIEF_ORDER` 맨 뒤(`…제미니 → 노트북 → 버드`).
- **드라이브 브리지 규칙**: 회의실에서 **`@버드` 가 호출되면** 그 말이 브리지 비서 **제미니(`gemini2`) 한 명**(서버 `QQ_BRIDGE` — `@버드` 말이 제미니 받은편지함에 `bridge:'bird'` 로 뜬다)의 받은편지함에 뜨고, 제미니가 `AI비서실_보고자료` **뿌리** 폴더에 이름에 **`[버드 요청]`** 이 든 요청 문서를 만들어 전달한다. 버드는 완료 후 같은 폴더에 **`YYYY-MM-DD_버드_<한글제목>`** 형식으로 결과 문서를 올리고(4항목: 프로젝트·한 일·결과물·협업 필요), 브리지 비서가 그 링크를 원 회의실 말에 `reply_to` 로 보고하고 원글을 닫는다(대리 종결). 지시문은 [`docs/agents/bird.md`](./agents/bird.md).
- **승인·보안**: 결제·과금, 예약 확정, 외부 발송·공식 게시, 계정 로그인·인증, 기존 데이터 삭제, 개인정보 공유, 운영 머지·배포는 **레이 님 사전 최종 승인 필수**(포털 🔔 승인함 경유 — 버드는 직접 못 쓰므로 브리지 비서가 올린다). 문서에 회사 비공개 코드·보험 고객 개인정보·API 키·토큰·비밀번호를 적지 않는다.
- **운영 경계**: `relay:false` — 드라이브 15분 브리지라 `QQ_RELAY` 한도 인계 순서에서 빠지고, `wake:'drive'` 라 `no_check` 멈춤 판정에서 빠진다(미전달·접수 없음 판정은 그대로 — 브리지가 처리한다). 자동 재배분의 백업 후보(`qqBackupOf_`)에서도 뺐다.
- **🌉 브리지 서버 배선(2026-12-17, `2026-12-17.bird-bridge`)**: #65 의 브리지는 문서에만 있었다 — `@버드` 말은 `target:bird` 로 쌓이는데 버드는 `queue_inbox` 를 못 부르고 제미니 받은편지함에도 안 떠서, 2시간 뒤 멈춤 판정으로 엉뚱한 비서에게 재배분될 길이었다. 지금은 ① 정본 `agents.json` 의 `bridge:"gemini2"` → `sync-agents` → `QQ_BRIDGE` ② `queue_inbox` 가 버드 앞 열린 말을 제미니에게 `items[].bridge:'bird'`(참고용 아님)로 싣고 `bridge_rule` 을 같이 준다 ③ 브리핑·멈춤 판정이 제미니의 ✓·👀·🔧 를 버드의 전달·접수로 센다 ④ 이름에 `[버드 요청]` 이 든 보고자료는 서랍(생활·묘한살림)으로 나누지 않고 뿌리에 둔다(버드·`report_list` 는 뿌리만 본다). 시험 `portal_server` 44)절 · `drive_reports` B-2)절.
- **배포**: `Code.gs` 가 바뀌었으니 GAS 새 버전 배포 → `ping` 의 `version` 이 `2026-12-17.bird-bridge` 인지 확인.

## 🧩 비서 명단 단일 정본(`agents.json`) + 비서 공용 열쇠 1개(`ag-`) (2026-12-14)

- **비서 추가 단순화**: 새 비서를 추가하거나 담당/별칭을 바꿀 때 **`agents.json` 한 파일만 고치고 `npm run sync-agents`** 를 실행하면 `apps-script/Code.gs` · `index.html` · `room/app.js` · `room/index.html`(열쇠 드롭다운 포함) 의 `<AGENTS_SYNC:*>` 구간 18곳이 자동 동기화된다. `npm test`(`npm run check`)가 `--check` 로 불일치를 자동 차단한다.
- **비서 공용 열쇠 1개(`ag-...`)**: 회의실 ⚙️ → 🔑 비서 열쇠 발급에서 **`🔑 공용 비서 열쇠 (모든 비서 1개 통합)`**(`as:'*'`)을 1회 발급하면, 새 AI 를 붙일 때마다 열쇠를 새로 발급하지 않고 **같은 `ag-` 열쇠 + `as: "<비서id>"`** 만 실어 바로 연결할 수 있다.
  - **안전 경계**: 공용 열쇠는 `AGENT_ALLOWED`(회의실 대화·받은편지함·반응·보고자료)만 허용하고, 메모·캘린더·할 일·승인 결정·`AGENT_EXTRA`·GET 쓰기·`as:'portal'`/`notebook` 사칭은 서버가 차단한다. 기존 개별 `kr-` 열쇠도 100% 그대로 호환된다.
  - **폐기**: `agent_key_revoke {as:'*'}` 한 번으로 즉시 무효화.
  - **배포**: `Code.gs` 새 버전 배포 → `ping` 의 `version` 이 `2026-12-14.shared-agent-key` 인지 확인.

## 🗂️ 클로드 듀엣 — 열쇠 없이 시트로 (2026-12-14, 레이 님 "굳이 키 없어도 될거같은데")

- 클로드 듀엣(`claude_duet`)은 비서 열쇠를 쓰지 않는다. 레이 님이 부를 때 Command Hub `Command_Queue` 를 시트로 읽고, 답은 `Claude_Outbox` 탭에 한 줄로 적는다. 서버 `claudeOutboxPump()`(5분 트리거)가 `source:'claude_duet'` 로 회의실에 올린다(예전엔 `claude` = 엔진 이름이라 바꿨다).
- 보낼 함 칸: `at · target · prompt · reply_to · status · queue_id · note · done · emoji`. 예전 7칸 탭이면 `done`·`emoji` 를 머리글 끝에 스스로 붙인다. 처리한 줄이 있으면 `qqCheckMark_('claude_duet')`.
- 브리핑 `wake` 는 `'sheet'`(`🗂️ 부를 때 시트 확인`) — `no_check` 멈춤 판정에서 빠진다(시트 읽기는 서버에 흔적이 없다). 미전달·접수 없음 판정은 그대로.
- **배포**: 머지 뒤 GAS 새 버전 배포 → `ping` 의 `version` 이 `2026-12-14.duet-sheet` 인지 확인.

## 🧭 지휘 구조 확정 — 역할 칩 · 하루 두 번 보고 · 듀엣 문지기 (2026-12-14, 레이 님 19:10 지시)

- **지휘 구조**: 피원(pi1)=평소 지휘 · 피투(pi2)=지휘 대신(피원 한도 끝·멈춤 인계, `QQ_TWIN` 에 pi1↔pi2 추가) · 클로드 듀엣=외부일 때만 지휘(토큰 아끼기) · 플래너북 코드=플래너북 프로젝트 Claude(클라우드, 회의실에 없음, 드라이브 정리본만 읽음). 정본은 `agents.json` → `npm run sync-agents`.
- **🏷️ 역할 칩**: 받는 사람을 **역할**로 부른다 — `@총괄보조`(pi1·pi2)·`@조사`(cue·cue2)·`@비교문서`(vooy·vooy2)·`@생활`(keyring)·`@홍보`(muse·muse2). 회의실·포털 대상 칩 맨 앞 5개, 개인 칩은 **「더 보기」** 뒤로 접힘(room `ROOM_ROLE_CHIPS`·`ROOM_CHIPS_VISIBLE` / portal `ORD_ROLE_TARGETS`·`ORD_CHIPS_VISIBLE`). 서버 접수 때(`queueEnqueue`) `qqRoleAssign_` 이 두 계정 중 한가한 쪽(①out·멈춤 아님 ②unread 적은 쪽 ③같으면 번갈아 ④하루 3× 몰림 보정 — `QQ_ROLE_PROP`)에 놓고 `payload.role` 에 역할 이름을 남긴다. **2-0절 확정: 배정은 '두 계정 중 한가한 쪽'까지만 — 그 밖의 자동 재배분 확대는 하지 않는다.**
- **🚪 듀엣 문지기(`duet_gate`)**: 비서 열쇠·공용 열쇠로 `target: claude_duet`(@클로드·@듀엣) 접수는 서버가 거절한다(`agentEnqueueGuard_` — portal 만 허용). 자동 재배분(`qqBackupOf_`)·멈춤 판정(`qqStallOf_`)·스톨 스윕(`qqStallSweep_`)·하루 보고에서도 듀엣은 빠진다. 레이 님이 부르기 전엔 듀엣이 일을 안 받는다. `@클로드` 별칭은 쓰지 않는다(명단 이름 '클로드'는 남고 `@듀엣` 로 부른다).
- **☀️ 하루 두 번 한 장 보고**: `dailyBriefPost_()`(08:00·22:00 KST)가 `queue_brief`+`approval_list` 로 초안(끝난 일/고르실 것/밀린 것 48h)을 만들어 **portal 앞으로**(notice) 올리고 **피원(pi1) 받은편지함**에도 넣는다 — 피원이 플래너북 정리본 링크를 붙여 답장. 듀엣 앞으로는 보내지 않는다. **트리거는 레이 님이 편집기에서 `installDailyBriefTrigger()` 를 한 번 실행할 때만 생긴다(켜기 전엔 아무 것도 올라오지 않는다 — 자동 설치 금지).** 끄기: `removeDailyBriefTrigger()`.
- **플래너북 정리본 규칙(pi1.md)**: 피원이 비서 결과를 합쳐 하루 한 파일 `AI비서실_보고자료/플래너북/YYYY-MM-DD_피원_플래너북정리.md`(같은 날 덮어쓰기 — report_upload 규칙). '@aside'·'클로드 전달용 작업팩'은 만들지 않는다.
- **배포**: `ping` 의 `version` 이 **`2026-12-14.chief-roles`** 인지 확인. 보고 트리거는 편집기에서 `installDailyBriefTrigger()` 1회 실행(대표 할 일).

## 🌉 브리지 (CLAUDE.md 요약에서 옮김, 2026-12-22)

- **🌉 열쇠 없는 비서는 브리지 한 명이 받는다(2026-12-17)**: 버드(`bird`)는 `queue_inbox` 를 못 불러 `agents.json` 의 `bridge:"gemini2"` → 서버 `QQ_BRIDGE`. `@버드` 말은 제미니 받은편지함에 `items[].bridge` 로 뜨고 제미니의 👀·🔧 가 버드의 접수로 세어진다. `[버드 요청]` 보고자료는 서랍으로 나누지 않고 뿌리 폴더에.
- **브리지 뒷마무리(2026-12-23, 서버 `2026-12-23.bridge-stall`)**: 반응을 볼 때는 언제나 `qqActsFor_(by, owner)` 로 본다(본인 또는 그 비서의 브리지). 브리핑 한 곳만 그렇게 세고 재배분·묵은 정리·'닫을까요?'·접수 시간은 버드 본인 반응만 찾아서, 버드 말 하나가 2시간 밀리면 제미니가 🔧 로 진행 중인 버드 일까지 통째로 다른 비서에게 넘어갔다. 버드 앞 `[자동 경고]` 는 제미니에게 보내고, 버드의 대신할 비서에서 제미니를 뺀다(제미니 앞으로 바뀌면 bridge 표시가 사라진다). 정말 2시간 넘게 아무도 안 가져간 버드 말은 예전처럼 다른 비서에게 넘어간다. 시험 `portal_server` 46)절.
- **듀엣은 한도 인계 순서에 없다(2026-12-23)**: `relay:false`. 순서에 있을 때는 앞 비서가 모두 막히면 열쇠도 도구도 없는 듀엣이 '지금 총괄'로 뽑혔고, 순서를 보고 듀엣에게 넘긴 말은 `duet_gate` 가 거절했다. 다음 차례는 안티다.
