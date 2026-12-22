# 현황판 상세 규칙

> 2026-12-22 `CLAUDE.md` 에서 옮겼다. 새 규칙과 결정(날짜·이유)은 여기에 적는다.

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
