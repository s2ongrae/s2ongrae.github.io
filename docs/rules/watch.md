# 갤럭시 워치 전용 대시보드 (`watch/`) — 2026-12-27 · 2026-12-28 v2 타일 리디자인

> 레이 님 지시("갤럭시 워치에 피클 깔고싶어")로 만든 **Wear OS 원형 화면용 초경량 대시보드**다.
> 공식 피클 Wear OS 앱은 없으므로, 갤럭시 워치 브라우저(삼성 인터넷)에서 바로 여는 `https://s2ongrae.github.io/watch/` 한 장으로
> 상태 확인·오늘 요약·빠른 이동을 제공한다. **기존 `index.html`·`room/`·`smartstore/`·`sw.js`·루트 `manifest.webmanifest` 는 한 글자도 바꾸지 않았다**(독립 디렉터리).

## 파일

| 파일 | 역할 | 크기 |
|---|---|---|
| `watch/index.html` | 화면 한 장 — HTML+CSS+JS 인라인, 외부 CDN·폰트·라이브러리 0, `noindex, nofollow` | 약 12KB (15KB 이하, gzip 약 4.3KB) |
| `watch/status.json` | 공개 비민감 요약 스냅샷 (`updated_at`·`headline`·`items` 최대 3개 `label`/`value`) | 약 0.3KB |
| `watch/manifest.webmanifest` | `name: 피원 워치`, `short_name: 피원`, `start_url/scope/id: /watch/`, `display: standalone`, 배경·테마 `#000000` | 약 0.6KB |

## 화면 v2 — 스와이프 2페이지 (`scroll-snap-type: y mandatory`, 각 `100dvh`)

레이 님 피드백("디자인 별로고 사용성 좋게 다시 해주세여")으로 2026-12-28 전면 리디자인했다.
세로로 긴 리스트(910px 스크롤)를 버리고, **원형 360~450px 베젤 안에 페이지당 한 화면씩 딱 맞게** 들어온다.
배경 순수 AMOLED `#000000`, 카드 서피스 `#181C22`, hover/active `#222832`, `:active { transform: scale(0.95) }`, 안전 여백 `padding: 20px 24px`.

1. **1페이지 — 메인 대시보드(한눈에 보기)**
   - 최상단 중앙: 날짜(`12.28 월`, 작고 은은한 회색 `#8B95A7`) + 온라인/오프라인 점(`navigator.onLine` + `online`/`offline` 이벤트, 녹색 `#22C55E`/회색 `#6B7280`).
   - 중앙 상단: 큰 디지털 시계(KST, 1초 갱신, 46px bold, `tabular-nums`, 순백 `#FFFFFF`) + 오른쪽 초록색 `ㄹ` 미니 배지(inline SVG 24px — 피원 캐릭터).
   - 중앙~하단: **2×2 둥근 타일 그리드**(터치 높이 72px, `border-radius: 22px`). 각 타일 = inline SVG 아이콘 20px + 굵은 라벨 15px + 우상단 상태 도트(정상=에메랄드 `#22C55E`+glow, 확인 안 됨=회색 `#6B7280`). 탭하면 바로 이동.
     - 포털 `/` · 비서실 `/room/` · 스토어 `/smartstore/` · 콘텐츠 `/content-hub/`
   - 최하단 중앙: 2점 페이지 인디케이터(● ○).
2. **2페이지 — 오늘 요약 & 빠른 실행**
   - 상단: `오늘 요약` + 기준 시각 `HH:MM`(작게, `updated_at` KST).
   - 중앙: 큰 숫자 KPI 3칸 가로 카드(`대기` / `오늘` / `콘텐츠`, 26px bold) — `status.json`의 `headline`(필요하면 `items`)에서 숫자만 파싱, 없거나 실패하면 `–`. 아래 한 줄 요약 칩(`headline`, 최대 2줄).
   - 하단 액션 바: `가계부 ↗`(외부 링크 새 탭 + `noopener noreferrer`) · 중앙 원형 60px 새로고침 버튼(회전 SVG 아이콘 + `aria-label="새로고침"`) · `레이 보드`(`/board/`).
   - 최하단: 2점 인디케이터(○ ●).

### 5탭 상태 핑 (같은 origin 4곳 HEAD, 가계부는 외부 링크만)

포털(`/`) · 비서실(`/room/`) · 스토어(`/smartstore/`) · 콘텐츠(`/content-hub/`) 는 **같은 origin 이라 HEAD 핑**(`method:'HEAD'`, `cache:'no-store'`, 4.5초 `AbortController` 타임아웃)으로 실제 응답(2xx=에메랄드 도트, 실패·타임아웃=회색)을 즉시 표시한다.
가계부(`https://gaegyebu.s2ongrae.workers.dev/`)는 **외부 origin 이라 핑하지 않고 링크로만** 둔다(CORS 헤더가 없어 fetch 하면 콘솔 오류가 난다 · 새 탭 + `noopener noreferrer`).
도트 상태는 스크린리더용 `.sr` 텍스트(`정상`/`확인 안 됨`)로도 읽힌다.

### 오늘 요약 (`watch/status.json`)

`watch/status.json` 을 `cache:'no-store'` 로 읽어 `headline`(요약 칩)과 `items`(최대 3개, KPI 보조 파싱)를 표시하고, 기준 시각은 `updated_at` 의 KST `HH:MM`.
실패하면 지어내지 않고 `확인 안 됨` · KPI `–` · `불러오기 실패` 로 표시한다. 새로고침 버튼이 핑·요약을 다시 돌린다(도는 동안 아이콘 회전).
모든 값은 `textContent` 로만 넣는다(`innerHTML` 없음). 저장소·쿠키·서비스워커 등록 없음(루트 `/sw.js` 는 `/shell/` 허용 목록만 캐싱하므로 `/watch/` 와 무관).
360/390/416/450px 원형 베젤에서 모서리 잘림 0건·가로 넘침 0건을 Playwright 로 실측했다.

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
- 2026-12-28: **v2 타일 리디자인** — 사용자 "디자인 별로고 사용성 좋게 다시 해주세여" → `scroll-snap` 2페이지(메인 타일 그리드 / 오늘 요약·빠른 실행), 카드 서피스 `#181C22`, 2×2 타일 72px·radius 22px, 시계 46px+초록 `ㄹ` 배지, KPI 3칸(`대기`/`오늘`/`콘텐츠`) 파싱, 원형 60px 새로고침 버튼. 크기 예산 8KB→15KB(외부 CDN·폰트 0 유지), `status.json`·`manifest.webmanifest`·다른 디렉터리 무수정. `tests/watch.test.js` 를 새 구조에 맞게 갱신.
