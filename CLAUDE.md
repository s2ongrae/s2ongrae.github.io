# 개인 포털 (s2ongrae.github.io)

가계부·사전진단툴·콘텐츠 허브로 가는 허브 + 캘린더·할 일(Google Tasks)·메모 + 비서 회의실. GitHub Pages 로 `index.html` 을 배포하고, 서버는 Google Apps Script(`apps-script/Code.gs`)다.

> **이 저장소는 공개다.** 서버 주소·비밀 키·시트 ID·개인정보는 코드·문서·테스트·커밋에 넣지 않는다. 주소와 키는 각 기기 localStorage, ID 는 스크립트 속성에만 둔다.

## 고치기 전에 읽을 문서

아래 기능을 고치기 전에 해당 문서를 **먼저 읽는다**. 사용자 결정, 사고 기록, 되돌리면 안 되는 것이 거기 있다.

| 고칠 것 | 문서 |
|---|---|
| 포털 첫 화면: 헤더·상태등·폰 CSS·달력·오늘의 브리핑 | `docs/rules/home.md` |
| `Code.gs`: 액션·권한·일정 API·오더함 호환, 로그인(`GisAuth.gs`·`auth-client.js`), **배포** | `docs/rules/server.md` |
| 메모 저장·병합·체크포인트 | `docs/rules/memo.md` |
| 회의실·오더함·비서(`room/`) | `docs/ROOM_DETAILS.md`(목차) → 맞는 `docs/rules/room/*.md` 한 장 |
| 현황판 `board/` | `docs/rules/board.md` |
| `Rewards_Log`·`reward_*`·파트너스 정산 대사 | `docs/rules/rewards.md` |
| 사전진단툴 `prediag/` | `docs/rules/prediag.md` |
| 매니페스트·아이콘·앱 설치 | `docs/rules/pwa.md` |
| 통합 5탭 셸·PWA 단축어·위젯 스냅샷(`shell/`·`sw.js`) | `docs/rules/shell.md` |
| 갤럭시 워치 대시보드(`watch/`) | `docs/rules/watch.md` |
| AI 학습·스킬 공유함(`skills/`) | `docs/rules/skills.md` |
| @daejeon_daily 상품 링크 허브 · 묘한살림 직판 동시 노출(`shop/`) | `docs/rules/shop.md` |
| 어사이드 버튼(집 노트북 자동화) | `docs/rules/aside.md` |
| 가짜 서버·시험 추가 | `docs/rules/testing.md` |

## 작업 규칙 (반드시)

- 수정 후 `npm test` 가 전부 ✅ 인지 확인한다. 처음이면 `npm install`.
- 실패하면 앱 버그인지 테스트 실수인지 먼저 가려서 말한다. 검사를 약하게 만들어 통과시키지 않는다.
- 새 기능·수정에는 테스트를 같이 추가하고, 가능하면 고치기 전 파일에서 실제로 실패하는지 확인한다.
- **PR 을 머지하면 `CHANGELOG.md` 한 줄은 자동으로 남는다**(`.github/workflows/changelog.yml` → `tools/changelog.js`). 그 줄은 손으로 고치지 않는다. **PR 제목은 한 일을 드러내게, 본문 첫 줄은 한 줄 요약**으로 쓴다(그 첫 줄이 기록된다).
- 새 규칙·결정은 위 표의 문서에 날짜와 이유를 붙여 적는다. 이 파일에는 모든 작업에 필요한 것만 둔다.

## 어디를 고쳐도 지킬 것

- 화면에 넣는 값은 `esc()` 로(캘린더 초대 제목은 다른 사람이 정할 수 있는 값이다). 메모 색상은 `MEMO_COLORS` 만.
- 사용자는 "메모는 날아가면 안 된다"고 했다. 메모 저장·동기화를 바꾸면 테스트를 늘린다.
- `// <MEMO_CORE>`·`// <PREDIAG_CORE>` 구간 표시는 테스트가 떼어 쓰므로 그대로 둔다.
- 서버 호출은 `serverCall()` 하나로. 세션으로 여는 액션은 `SESSION_SCOPE` 표에 있는 것만이고, 개인 데이터는 관리자 역할만 본다.
- 오더함은 `hub-agent` 의 `CommandQueue.gs` 와 100% 호환이어야 한다. 바꾸면 양쪽을 같이 고친다.
- 고객이 쓰는 `prediag/` 에는 다른 앱 링크를 넣지 않는다. 포털 뿌리 Service Worker(`sw.js`)는 **정적 셸만 캐싱**한다(데이터 API·가계부 인증·`/room/`·다른 origin 금지, 등록은 `/shell/` 페이지에서만 — `docs/rules/shell.md`). 회의실 `/room/` SW 는 별개.
- 모르는 숫자나 상태는 지어내지 않고 '확인 안 됨'으로 보여준다.

## 💬 비서실(회의실)·오더함 요약 (상세는 `docs/ROOM_DETAILS.md` 목차에서 고른다)

- **회의실** = 포털 `#order-card`(오더함이 카톡방이 됨) + 전용 앱 `room/`. 비서 14명(피원·피투·큐·큐투·부이·뷔투·키링·뮤원·뮤투·듀엣·안티·제미니·노트북·버드)과 `@전체`. 명단 정본은 **`agents.json`** → `npm run sync-agents` 로 `Code.gs`·`index.html`·`room/` 에 동기화(`npm test` 가 불일치를 막는다). **키≠표시명(2026-12-27)**: `gemini_agent` = **안티**(Antigravity · 설계·보안·UI/UX·QA · 한도 적어 직접 오더 자제) · `gemini2` = **제미니**(Gemini 앱 · 리서치·교차검증) · `@안티`·`@안티그래비티`→`gemini_agent`, `@제미니`→`gemini2`, 엔진 `@노트북제미나이`→`gemini`(agy).
- **비서를 더하거나 역할을 바꾸면 지시문도 같이**: 명단·인계 순서·"누가 뭘 맡나" 줄은 `agents.json`(담당은 `duty`, 지시문에 더 자세히 쓸 때만 `guideDuty`)을 고치고 `npm run sync-agents` 를 돌리면 지시문까지 채워진다 — 그 줄은 손으로 고치지 않는다. 손으로 고칠 것은 운영 문서(ONBOARDING·PLAYBOOK) 표와 그 비서 지시문 본문이다. `tests/agent_docs.test.js` 가 정본과 대조해 빠진 곳을 잡는다.
- **규칙은 세 곳이 같다**: 포털 `index.html` · 서버 `apps-script/Code.gs` · 전용 앱 `room/`. 한 곳만 고치면 화면이 갈라진다(`tests/room.test.js`·`portal_integration` 이 대조).
- **서버 큐**: 오더·대화는 `Command_Queue` 시트(22칸, 노트북 `CommandQueue.gs` 와 100% 호환). 대화는 `kind:'chat'`+`target`, 승인은 `kind:'approval'`(🔔 승인함), 반응은 `Reactions` 탭. 비서는 개별 `kr-` 열쇠 또는 공용 `ag-` 열쇠, **듀엣(`claude_duet`)은 열쇠 없이 시트로**.
- **지켜야 할 것**: 노트북은 남의 오더를 집지 않는다 · 확인만 하는 답장 대신 이모지 반응 · 착수 보고는 원글을 닫지 않는다 · 승인 전 실행 금지 · 대화는 자르지 않는다(10,000자) · 시트·주소·열쇠는 코드에 두지 않는다.
- **배포할 때** `SERVER_VERSION` 을 올리고(`ping` 으로 확인) GAS 새 버전을 올린다. 작업 관제 카드·수익 카드는 제거됐다.

## 배포

- 앱: 작업 브랜치에 푸시 → 드래프트 PR → `npm test`·CI 통과 → 드래프트 해제 → **사용자가 정하면 병합**. `main` 에 병합되면 GitHub Pages 가 배포한다. `main` 에 직접 푸시하지 않는다.
- 서버(GAS): `SERVER_VERSION` 을 올리고 기존 배포 id 를 갱신한다(URL 유지). 회사 PC 기본 clasp 는 회사 계정이라 **`--user personal`** 을 꼭 붙인다. 명령 순서는 `AGENTS.md`, 첫 배포 권한은 `docs/rules/server.md`.

## 어느 PC에서 열어도 (2026-11-19)

- **시작 전에 `git pull --ff-only` 한 번.** 회사 PC와 집 노트북이 같은 `main` 을 쓴다. force·merge 로 밀지 말고, 갈라지면 멈추고 알린다.
- **구글 드라이브·OneDrive 폴더 안의 `.git` 은 만지지 않는다.** 회사 PC 코드는 `C:\dev`, 집 노트북은 기존 로컬 폴더. 드라이브는 문서·산출물 보관 전용이고 `.env`·키 파일은 드라이브 밖(`%USERPROFILE%\.freellmapi.key`)에 둔다.
- 두 기기가 같은 파일을 동시에 고치지 않는다: 코드 작업은 한 곳(집 노트북 워커 또는 회사 PC)에서만 돌리고, 커밋하면 `pcbeat hook` 이 포털 관제에 알린다.
- 게이트: 노트북 워커는 포털 `main` 에 직접 올리지 않는다. 자동 편집은 항상 `auto-review/<order_id>` 브랜치에 보류하고 사람이 검토한다(`hub-agent` 의 `postgate.js`).

## 에이전트 동시 작업 규칙 (피클·집 노트북·회사 PC 공통, 2026-11-19)

- **시작**: `git pull --ff-only` → 같은 기기에서 `agent-lock lock <레포> "작업명"` → `pcbeat start "작업명" <프로젝트>`. ff 불가·잠금 충돌이면 **멈추고 보고**한다(임의 merge·force 금지).
- **같은 레포를 병렬로** 해야 하면 `agent-lock wt <레포> <작업이름>`(로컬 워크트리·브랜치 `agent/<기기>/<작업>`), 끝나면 테스트 후 PR 로 올린다(`agent-lock wtdone` 은 `main` 에 바로 합치므로 쓰지 않는다).
- **끝**: 테스트 → 한 가지씩 커밋 → 즉시 작업 브랜치를 `git push` 하고 PR 갱신 → `agent-lock unlock <레포>` → `pcbeat done`.
- **금지**: `main` 직접 푸시·`push --force`·`reset --hard`·충돌 파일 통째 덮어쓰기·남의 `agent/…`·`auto/…` 브랜치 수정·`status/agent.json` 직접 수정(피클 전용). 키·주소·고객 정보는 어디에도 넣지 않는다.
- 전체 규칙·한계·설치: `s2ongrae.github.io` 의 `docs/AGENT_COORDINATION.md`, 도구 `tools/agent-lock.ps1`.

## ECC 스킬 (2026-11-19)

- `affaan-m/ECC` v2.2.3에서 포털에 맞는 2개만 골라 `.claude/skills/ecc-*/`에 넣었다 — `ecc-security-review`(공개 저장소·GAS 키·`esc()` 누락·민감정보 노출) · `ecc-make-interfaces-feel-better`(폰 헤더·칩·달력의 여백·터치·모션).
- 본문은 영어 원문 그대로, 앞머리에 이 레포 기준 한국어 메모. 고른 이유·갱신은 `.claude/skills/ECC.md`. **부딪히면 `docs/rules/home.md`·`memo.md` 규칙이 우선한다.**
