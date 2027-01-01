# 통합 5탭 셸 · PWA · 위젯 스냅샷 (2026-12-27)

> 2026-12-27 레이 님 직접 지시(포털 오더 `1gcy` + `tx6x` + `svdh`)로 만든 **통합 5탭 셸**이다. 본체(shell/·sw.js·manifest shortcuts)는 PR #18 로 병합·배포했고, 같은 날 레이 님 지시("다 진행하고 검토하고 데이터도 잘 남아있나 보고해")로 포털 `index.html` · `room/index.html` · `smartstore/index.html` 에 셸 두 줄을 붙였고 `content-hub`(다른 저장소)는 절대 URL(`https://s2ongrae.github.io/shell/shell.css?v=20261227`)로 붙였다. 루트 `_config.yml` 로 `docs/`·`tests/`·`tools/` 공개 서빙을 막았다(라이브 `docs/rules/pwa.md` 404 확인).

## 읽기 전용 실측 (2026-12-27, `origin/main` `8f72c6d` 기준 · 라이브 확인)
- **크기**: 루트 `index.html` **416,465B** 한 파일(인라인 CSS·JS 3스크립트, 외부는 Pretendard CDN·구글 로그인 클라이언트·`auth-client.js` 12.5KB), `room/app.js` 207,883B · `room/app.css` 68,401B · `smartstore/index.html` 53,532B · `prediag/index.html` 110,412B — 저장소 정적 파일 합계 약 3.40MB(HTML·JS·CSS 최대 6개가 대부분).
- **연결 구조**: `/room/`(같은 저장소)·`/smartstore/`(같은 저장소)는 절대경로 링크, `/content-hub/` 는 **다른 저장소 `s2ongrae/content-hub` 의 GitHub Pages 프로젝트 사이트**(라이브 `index.html` 11,004B), 가계부는 `https://gaegyebu.s2ongrae.workers.dev`(Cloudflare Workers, 158,491B) — 넷 다 `<a>` 링크로만 연결되고 iframe·공용 번들·공유 JS 는 없다.
- **기존 PWA**: 루트 `manifest.webmanifest` 있음(`id: /`, `name: 김성래 포털`, `short_name: 성래포털`, `start_url·scope: ./`, `display: standalone`, 아이콘 192·512, `shortcuts` 1개=현황판) · 루트 `sw.js` 는 없음(404, 규칙상 금지였음) · `room/` 은 자체 `manifest.webmanifest`(`id·scope·start_url: /room/`) + `room/sw.js`(`room-v13`, scope `/room/`, 네트워크 우선, `room-*` 캐시만 삭제) · `content-hub` 는 자기 저장소에만 매니페스트(`id: ./`) · `smartstore`·`board`·`prediag` 는 매니페스트 없음.

## 5탭 (초경량 공통 셸)
- 파일: `shell/shell.css` **1,442B** + `shell/shell.js` **2,461B** = **3,903B**(gzip 2,093B). **독립 파일이라 넣지 않은 페이지는 영향 0**(포털 `index.html`·`room/`·`smartstore/`·`prediag/` 는 이번 PR 에서 한 글자도 안 바꿨다).
- 페이지에 두 줄만 넣으면 **모든 폭에서 상단 고정 48px 밴드**가 붙는다(2026-12-27 2차 보정 · 2027-01-01 4px 그리드 정합으로 49→48px): `<link rel="stylesheet" href="/shell/shell.css">` + `<script src="/shell/shell.js" defer></script>`.
- **겹침 방지 계약(상단 밴드)**: `body.has-pnav{padding-top:48px}` 로 본문을 내리고, 페이지 자체 고정 헤더 `.header`(포털)·`.hdr`(스마트스토어)·`.appbar`(콘텐츠허브) 는 `top:48px`, 전체높이 앱 `.app`(회의실)은 `height:calc(100dvh - 48px)` 로 내린다. _초기 프로토타입의 모바일 하단 고정 탭은 회의실 입력바·스마트스토어 하단 메뉴·콘텐츠허브 하단 탭을 덮어서(2026-12-27 실측) 폐지._
- 프로토타입 화면: `/shell/` (`shell/index.html`, noindex) — 5탭과 분리 링크를 직접 눌러 보는 셸 페이지. 여기서만 `/sw.js` 를 등록한다.

| 탭 | 링크 | 비고 |
|---|---|---|
| 포털 | `/` | 루트 포털(캘린더·할 일·메모) |
| 비서실 | `/room/` | AI 비서 회의실(자체 PWA) |
| 콘텐츠 | `/content-hub/` | 다른 저장소 `s2ongrae/content-hub` Pages |
| 스토어 | `/smartstore/` | 묘한살림 운영 대시보드(공개 스토어 URL 은 개업 전이라 미정) |
| 가계부 | `https://gaegyebu.s2ongrae.workers.dev/` | **외부 origin** — 새 탭 + `noopener noreferrer` |

## 보안 경계 (공개 Pages 에 금융·개인 데이터·인증 코드 0)
- **가계부**: 진입점(링크)만 통일한다. 데이터·인증은 Cloudflare Workers 에서 그대로 끝난다 — 공개 Pages 에 가계부 코드·키·토큰·금액을 두지 않는다.
- **판매자 어드민(`apps/admin`)**: `https://admin.plannerbook.kr/` 로만 연결(5탭에 넣지 않고 셸 페이지의 '보안 분리 링크'에 둔다). 역시 외부 origin, 새 탭 + `noopener noreferrer`.
- `shell.js` 의 외부 주소는 가계부 하나뿐이고, `shell.js`·`shell/index.html` 에는 `fetch`·저장소·쿠키·서버 주소·키가 없다.

## PWA · Service Worker 정책 (2026-12-27 변경)
- 루트 `manifest.webmanifest` 의 `shortcuts` 를 **5개**로: 포털(`./`) · 비서실(`./room/`) · 콘텐츠(`./content-hub/`) · 스토어(`./smartstore/`) · 가계부(`https://gaegyebu.s2ongrae.workers.dev/`). `id: /` · `scope: ./` · `start_url: ./` · 아이콘 2개는 기존 설치 앱 정체성 보호를 위해 그대로 둔다.
  - 가계부 shortcut 은 외부 origin URL 이다 — 브라우저가 외부 shortcut 을 무시하더라도 셸 5탭은 그대로 동작한다.
- 루트 `sw.js` (`pwa-shell-v1`, scope `/`) — **정적 셸만 캐싱**한다(2026-11-15 의 '뿌리 SW 금지'를 이 지시로 대체):
  - 허용 목록: `/shell/` · `/shell/index.html` · `/shell/shell.css` · `/shell/shell.js` · `/manifest.webmanifest` · `/icons/icon-192.png` · `/icons/icon-512.png` 뿐.
  - 허용 목록 밖은 `respondWith` 자체를 하지 않는다 → **데이터 API(Apps Script)·가계부 인증·`/room/`·`/content-hub/`·`/smartstore/`·`/prediag/`·`/board/`·`/status/`·다른 origin** 은 손대지 않고 브라우저 기본 네트워크 그대로.
  - GET 이 아닌 요청·`Authorization` 헤더가 있는 요청·다른 origin 은 즉시 통과시킨다.
  - 네트워크 우선(`cache: 'no-store'`) + 실패 시 캐시(오프라인 껍데기) — 캐시가 예전 화면을 붙잡지 않는다. 캐시 이름이 `pwa-shell-` 접두사라 `room-` 캐시와 겹치지 않는다.
  - 등록은 `/shell/` 페이지에서만 한다(포털 `index.html` 에는 등록 코드 없음 — 포털 지연 0 유지, `clients.claim()` 도 하지 않음).
- **`/room/` PWA 충돌 점검**: 회의실 매니페스트(`id·scope·start_url = /room/`)와 `room/sw.js`(scope `/room/`, `room-v*` 캐시만 정리)는 손대지 않았다. 루트 매니페스트 `scope: ./` 가 `/room/` 을 감싸는 중첩 scope 는 예전부터 문서화된 브라우저 한계 그대로다(README `docs/rules/pwa.md`). 루트 SW 는 `/room/` 경로를 허용 목록에 두지 않고 `/room/` 요청을 가로채지 않으므로 회의실 SW 와 scope·캐시 충돌이 없다.

## 위젯용 요약 스냅샷 스키마
- 예시 파일: `shell/status-summary.example.json` (스키마 `portal.widget.status-summary/v1`).
- 담는 것: 생성 시각(KST ISO) · 탭 5개(`id`·`label`·`state`: `ok|busy|warn|prep|external|unknown` · `badge`: 정수 또는 null) · 건수(`open_orders`·`due_today`·`content_queued` 같은 음수 아닌 정수) · `updated_text` · `notice`.
- **담지 않는 것(민감정보 0건)**: 금액·잔액·계좌·거래내역, 이메일·전화번호·주소·이름, 토큰·키·쿠키·인증코드·비밀번호. 가계부 탭은 숫자 없이 `state: "external"` 만 둔다(외부 앱이 자기 위젯을 따로 낸다).
- 실제 홈 화면 위젯은 안드로이드 네이티브(또는 추후 PWA 위젯 API) 몫이다 — 이 스키마는 위젯이 읽을 공개 스냅샷의 모양만 정한다.

## 다음에 할 일(결정 필요)
- ~~셸 다크모드 대비 점검~~ → **2026-12-28 최소 수정, 2027-01-01 강조색 블루 단일화**: `shell.css` 의 다크 밴드를 content-hub 팔레트로 맞췄다 — `background:var(--pnav-bg,#0b1220)` · `border-color:var(--pnav-line,#253349)` · 글자 `#a3b3c9` · 현재 탭 `#60a5fa`(라이트 `#2563eb` 와 같은 블루 계열, 2027-01-01 이전 `#ffb066`). 라이트에서도 `--pnav-bg`/`--pnav-line` 토큰으로 페이지가 자기 헤더 색을 넘길 수 있다(기본 `#fff`/`#dde3f0`). 상단 48px 밴드·겹침 0 계약은 그대로. 포털·room·smartstore 는 `shell.css?v=20261228a` 로 캐시만 올렸다(`content-hub` 는 자기 저장소에서 `?v=` 를 올릴 것).
- ~~포털 `index.html`·`room/`·`smartstore/` 에 셸 두 줄을 실제로 넣어 배포할지~~ → **완료**(2026-12-27, 페이지마다 `?v=20261227` 포함 2줄 + 주석 1줄). `content-hub` 도 완료.
- ~~페이지 자체 고정 메뉴·헤더와의 겹침 검토~~ → **보정 완료**(2026-12-27 2차 · 2027-01-01 48px 정합): 셸을 모든 폭에서 상단 48px 고정 밴드로 통일하고 `shell.css` 에서 `.header`·`.hdr`·`.appbar` 의 `top:48px`, `.app` 높이 `calc(100dvh - 48px)` 를 잡았다. 페이지 4곳은 `?v=20261227b` 로 캐시만 올림(페이지 로직 무수정). 남은 검토: 셸 z-index 90 이 회의실 `.sheet`(z 50)·스마트스토어 `.sheet`(z 40) 같은 자체 모달 위에 떠 보이는지.
- **2027-01-01 unslop 정리**: 5탭 아이콘 이모지(🏠💬🎬🛍️📒)를 16px 인라인 SVG(`stroke:currentColor`, `aria-hidden="true"`)로 바꿨다 — `shell/index.html` 정적 5개 + `shell.js` `TABS[].icon` 경로 데이터. `shell/index.html` 은 Pretendard CDN 을 `<link>` 로 실제 로딩하고 `word-break:keep-all` 을 셸 페이지·`.pnav` 에 적용, 4px 그리드 밖 px(15·19·14·13·10·18·6·150px 등)를 정리, `.sep a` 에 `min-height:44px` 를 줬다. `shell.css` 는 48px 밴드·블루 강조색(`#60a5fa`)·`gap:4px`·`12/16px` 글자. 바이트 예산(CSS ≤2,000B · JS ≤2,600B · 합계 ≤4,500B)은 그대로 지킨다(현재 CSS 1,811B · JS 2,378B · 합계 4,189B).
- 루트 SW 를 계속 둘지(오프라인 껍데기 범위를 `/shell/` 밖으로 넓힐지).
- 공개 스토어(네이버 스마트스토어) 주소가 열리면 `스토어` 탭·shortcut 의 `./smartstore/` 를 실제 스토어로 바꿀지(지금은 운영 대시보드 링크).
