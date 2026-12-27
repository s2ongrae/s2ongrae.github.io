# 갤럭시 워치 전용 대시보드 (`watch/`) — 2026-12-27

> 레이 님 지시("갤럭시 워치에 피클 깔고싶어")로 만든 **Wear OS 원형 화면용 초경량 대시보드**다.
> 공식 피클 Wear OS 앱은 없으므로, 갤럭시 워치 브라우저(삼성 인터넷)에서 바로 여는 `https://s2ongrae.github.io/watch/` 한 장으로
> 상태 확인·오늘 요약·빠른 이동을 제공한다. **기존 `index.html`·`room/`·`smartstore/`·`sw.js`·루트 `manifest.webmanifest` 는 한 글자도 바꾸지 않았다**(독립 디렉터리).

## 파일

| 파일 | 역할 | 크기 |
|---|---|---|
| `watch/index.html` | 화면 한 장 — HTML+CSS+JS 인라인, 외부 CDN·폰트·라이브러리 0, `noindex, nofollow` | 약 7.9KB (gzip 약 3.3KB) |
| `watch/status.json` | 공개 비민감 요약 스냅샷 (`updated_at`·`headline`·`items` 최대 3개 `label`/`value`) | 약 0.3KB |
| `watch/manifest.webmanifest` | `name: 피원 워치`, `short_name: 피원`, `start_url/scope/id: /watch/`, `display: standalone`, 배경·테마 `#000000` | 약 0.6KB |

## 화면 (360~450px 원형 · AMOLED `#000000`, `padding: 28px 22px`)

1. **시계·배지** — KST 현재 시각(1초 갱신, `Intl` 없이 UTC+9 계산) · 날짜·요일 · 온라인/오프라인 점(`navigator.onLine` + `online`/`offline` 이벤트).
2. **5탭 상태** — 포털(`/`) · 비서실(`/room/`) · 스토어(`/smartstore/`) · 콘텐츠(`/content-hub/`) 는 **같은 origin 이라 HEAD 핑**으로 실제 응답(2xx=녹색, 실패·타임아웃=회색)을 즉시 표시한다. 가계부(`https://gaegyebu.s2ongrae.workers.dev/`)는 **외부 origin 이라 핑하지 않고 링크로만** 둔다(CORS 헤더가 없어 fetch 하면 콘솔 오류가 난다 · 새 탭 + `noopener noreferrer`). 각 줄을 누르면 해당 화면이 열린다.
3. **오늘 요약** — `watch/status.json` 을 `cache:'no-store'` 로 읽어 `headline` + `items`(최대 3개)를 큰 글씨로 표시, 기준 시각은 `updated_at` 의 KST `HH:MM`. 실패하면 지어내지 않고 `확인 안 됨` 으로 표시한다. **새로고침 버튼(높이 56px)** 이 핑·요약을 다시 돌린다.
4. **빠른 이동(높이 56px 필 버튼)** — 포털 열기(`/`) · 비서실 열기(`/room/`) · 레이 보드(`/board/`).

모든 값은 `textContent` 로만 넣는다(`innerHTML` 없음). 저장소·쿠키·서비스워커 등록 없음(루트 `/sw.js` 는 `/shell/` 허용 목록만 캐싱하므로 `/watch/` 와 무관).

## 보안 경계 (공개 Pages — 민감정보 0건)

- `watch/status.json` 에는 **금액·잔액·계좌·이메일·전화번호·주소·이름·토큰·키·고객정보·사적 대화 원문을 넣지 않는다.** 건수와 비민감 짧은 키워드(예: `아침 브리핑 09:00`)만 둔다. `tests/watch.test.js` 와 `tools/privacy-guard.js` 가 막는다.
- `status.json` 은 **정적 스냅샷**이다(백엔드 없음). 갱신은 파일을 고쳐 커밋하거나, 나중에 스케줄러가 같은 스키마로 쓰게 한다. 화면은 `updated_at` 을 그대로 보여 주므로 오래된 값임이 드러난다.
- 피클 본사 비공개 채팅 API 는 추측·위조·역공학하지 않는다.
- `watch/` 는 `robots.txt` 에서 Disallow 하지 않는다(noindex 메타를 크롤러가 읽게 — `docs/rules/shell.md`·`tests/seo.test.js` 와 같은 원칙). sitemap 에도 넣지 않는다.

## 갤럭시 워치에서 쓰는 법 (실제 3줄)

1. 워치에서 **삼성 인터넷** → 주소창에 `s2ongrae.github.io/watch/` 입력(또는 폰에서 링크를 워치로 공유).
2. 메뉴 → **페이지를 북마크/홈 화면에 추가** → 홈 화면 아이콘으로 바로 열기.
3. (선택) **Wear OS HTTP Shortcuts** 같은 위젯 앱으로 같은 주소를 원터치 타일로 둔다.

## 결정 기록

- 2026-12-27: 루트·room 매니페스트와 셸(`shell/`)은 무수정, `watch/` 만 새로 추가(Wear OS 원형·다크 AMOLED·8KB 이하·외부 요청 0). 5탭 중 가계부만 외부 링크(핑 안 함), 같은 origin 4곳은 HEAD 핑.
