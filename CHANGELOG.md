# CHANGELOG

`s2ongrae/s2ongrae.github.io`(포털·회의실)에 **머지된 PR** 기록입니다. 최신이 위입니다.

- **자동 기록**: PR 이 머지되면 `.github/workflows/changelog.yml` 이 `tools/changelog.js` 로 아래 `changelog:begin` 바로 밑에 한 줄(`날짜 · PR 번호·링크 · 제목 — 본문 첫 줄`)을 넣고 `main` 에 커밋합니다. 손으로 고치지 않습니다. 지금은 워크플로 초안만 `tools/changelog-workflow.yml` 에 있고(`.github/workflows/*` 는 GitHub App `workflows` 권한이 없어 자동 푸시 거부), 그 파일을 `.github/workflows/changelog.yml` 로 옮기면 켜집니다.
- **요약이 어색하면** 그 줄을 고치지 말고 그 PR 의 본문 첫 줄을 고친 뒤, 필요하면 `node tools/changelog.js --pr <번호> --write` 를 한 번 돌립니다(같은 번호는 두 번 들어가지 않습니다).
- **2026-12-19 이전 머지분**은 PR 제목만으로 소급 정리했습니다(본문 요약 없음). 아래 25건.

- **"옛 #번호"** 는 2026-12-23 저장소를 새로 만들기 전의 PR 번호입니다. 링크가 없고, 새 저장소의 PR 번호와 겹쳐도 다른 PR 입니다.

## 최근 변경

<!-- changelog:begin -->
- 2027-01-02 · [#47](https://github.com/s2ongrae/s2ongrae.github.io/pull/47) fix(smartstore): 모바일 하단 버튼 가림 여백 수정 · 옛 2027-01-02 문구 현행화(1/4 신고·1/12 재오픈) — 모바일 하단 탭바(.bnav)가 설정의 [이 기기에 연결] 버튼 줄을 덮지 않게 하단 여백을 넓히고, 옛 2027-01-02 문구를 1/4 통신판매업 신고·2027-01-12 재오픈 기준으로 고쳤다.
- 2027-01-02 · [#46](https://github.com/s2ongrae/s2ongrae.github.io/pull/46) chore(smartstore): 구버전 smartstore/app.js 제거 — 화면 미참조 레거시 정리 — 묘한살림 관리 화면이 더 이상 불러오지 않는 구버전 smartstore/app.js(41KB·875줄)를 지우고, 남아 있던 유일한 참조(부가세 테스트)를 실제 화면 스크립트 appv3.js 기준으로 정리했습니다.
- 2027-01-02 · [#45](https://github.com/s2ongrae/s2ongrae.github.io/pull/45) feat(shop): 쿠팡 파트너스 단축 링크 7개 · 가격 변동 2건 반영 (2027-01-02) — /shop/ 쿠팡 파트너스 단축 링크 7개와 가격 변동 2건(COVERONE 7,800원 · 레토 10,320원)을 반영하고 제휴 카드 7장을 live 로 전환합니다.
- 2027-01-01 · [#44](https://github.com/s2ongrae/s2ongrae.github.io/pull/44) style(shop,shell): unslop P1~P5 — 4px 그리드·radius 8/12·SVG 아이콘·모션 곡선 — 포털 오더 Q-20270101-161740-5dz4 — /shop/·/shell/ unslop 감사 리포트(work/unslopauditportalshopshell2027-01-01.md, main @ d4ae12…
- 2027-01-01 · [#42](https://github.com/s2ongrae/s2ongrae.github.io/pull/42) fix(shop): 경미 QA 3건 — 제목 2줄 말줄임 · .cta/.soon 44px 터치 · 제휴 0장일 때 .disc 숨김 (im6u) — /shop/ 경미 QA 3건 — 제목 2줄 말줄임, .cta/.soon 터치 높이 44px, 쿠팡 제휴 카드 0장이면 .disc 대가성 배너 숨김
- 2027-01-01 · [#43](https://github.com/s2ongrae/s2ongrae.github.io/pull/43) test(portal): 한도 인계 테스트 고정 미래 날짜를 상대 시각으로 (날짜 경과로 깨지던 11건) — tests/portalserver.test.js 34-b) 한도 인계 릴레이 블록의 기준 시각이 고정 미래 날짜였다.
- 2026-12-31 · [#10](https://github.com/s2ongrae/s2ongrae.github.io/pull/10) docs: 병합 주체 표현을 통일 (AGENT_COORDINATION.md) — 피클 비서실(피원 위임 서브에이전트) / 클라우드
- 2026-12-29 · [#41](https://github.com/s2ongrae/s2ongrae.github.io/pull/41) feat(shop): /shop/ 쿠팡 제휴 + 묘한살림 직판 동시 노출 — product-contracts.json 원장 · [광고/제휴] 배지 · 곧 오픈(1월 중순) 라벨 · #slug 딥링크 (wmvm) — 포털 오더 Q-20261229-162901-wmvm 2번 항목 반영 — 레이 님 2026-12-29 16:29 승인("니 추천대로 싹다 진행해").
- 2026-12-29 · [#40](https://github.com/s2ongrae/s2ongrae.github.io/pull/40) feat(shop): /shop/ 전면 리디자인 — 인스타·오늘의집 감성 2열 그리드, 유효 링크만 노출·미니멀 빈 화면 — /shop/ 전면 리디자인 — 인스타·오늘의집 감성 2열 그리드, 유효 링크 상품만 노출·미니멀 빈 화면·대가성 배너 정리
- 2026-12-29 · [#38](https://github.com/s2ongrae/s2ongrae.github.io/pull/38) 스마트스토어 관리툴의 단순변심 반품 안내 문구 수정 — 단순변심 반품 안내가 포장만 연 상품도 7일 안에 반품할 수 있다고 바르게 나옵니다.
- 2026-12-29 · [#37](https://github.com/s2ongrae/s2ongrae.github.io/pull/37) 스마트스토어 관리툴 정산 탭의 남은 돈에 부가세 반영 — 정산 탭의 남은 돈과 상품 성적표가 부가세까지 뺀 금액으로 나옵니다.
- 2026-12-29 · [#36](https://github.com/s2ongrae/s2ongrae.github.io/pull/36) 비서실: 넘긴 일이 부탁한 비서에게 되돌아가 사라지던 버그 수정 — 비서가 다른 비서에게 부탁한 일이 재배분 때 부탁한 비서에게 되돌아가 아무에게도 안 보이던 것을 고쳤다.
- 2026-12-29 · [#35](https://github.com/s2ongrae/s2ongrae.github.io/pull/35) feat(shop): @daejeon_daily 상품 링크 허브(/shop/) — 쿠팡 파트너스 대가성 문구·'링크 준비 중'·단점 먼저 카드 — @daejeondaily 쿠팡 파트너스 상품 링크 허브(/shop/) 초안 — 공정위 대가성 문구 맨 위 고정, 링크 미발급 상품은 '링크 준비 중'만, 단점 먼저 카드 7장(11·12탄 + 1월 예정 5선).
- 2026-12-28 · [#32](https://github.com/s2ongrae/s2ongrae.github.io/pull/32) feat(portal): 통합 프로젝트 허브에 GCP · 클라우드 사용량·비용 점검 카드 추가 — 포털 프로젝트 탭의 통합 프로젝트 허브에 GCP · 클라우드 사용량/비용 점검 카드(콘솔 직결 링크·연동 준비 상태)를 추가한다.
- 2026-12-28 · [#34](https://github.com/s2ongrae/s2ongrae.github.io/pull/34) fix(smartstore): 화면 순익 계산에 일반과세 부가세 반영 — 스마트스토어 화면의 순익·마진·손익분기 계산이 일반과세 부가세를 빼도록 고쳤다.
- 2026-12-28 · [#31](https://github.com/s2ongrae/s2ongrae.github.io/pull/31) feat(portal): 포털 탭 5개와 급한 것만 모은 메인, 프로젝트별 할 일·대시보드, 비서실 한눈에 화면 — 포털을 탭 5개로 나눠 메인에는 급한 것만 모으고, 프로젝트마다 할 일과 대시보드가 생기고, 비서실은 중요한 것만 먼저 보인다.
- 2026-12-28 · [#33](https://github.com/s2ongrae/s2ongrae.github.io/pull/33) feat(skills): AI 학습·스킬 공유함(/skills/) — 스킬 감사 현황·공유 로그·보안 주의보 — 포털에 AI 편대가 학습·스킬을 공유하고 외부 스킬의 감사·반영 현황을 한눈에 확인하는 /skills/ 정적 페이지를 추가합니다.
- 2026-12-28 · [#30](https://github.com/s2ongrae/s2ongrae.github.io/pull/30) refactor(portal): 2차 다이어트 — hero 삭제 · 덮어쓰기 CSS 정리 · 비서 현황/회의실 기본 접힘 · 모바일 입력줄 넘침 수정 (eptx) — 포털 2차 다이어트 — 장식 hero 삭제 · 덮어쓰기 CSS 53규칙 정리 · 비서 현황/인라인 회의실 기본 접힘 + /room/ 링크 · 390px .add-btn 넘침 수정
- 2026-12-28 · [#29](https://github.com/s2ongrae/s2ongrae.github.io/pull/29) fix(smartstore): 포털 미러에 레이필드 일정 반영 — 1/4 통신판매업 신고·일반과세 (허브 PR #31 동기화) — 피원(서브에이전트) — 레이 님 지시("나머지 할수잇는거 다하고 검토비교해서 가져와쥬ㅓ")에 따른 smartstore-hub PR 31(d713b81) 포털 smartstore/ 미러 동기화
- 2026-12-28 · [#28](https://github.com/s2ongrae/s2ongrae.github.io/pull/28) feat(portal): 통합 프로젝트 허브 홈 1차 개편 — 첫 화면 5카드 · 헤더 링크 정리 · 셸 다크 대비 — 포털 첫 화면 맨 위에 통합 프로젝트 허브 5카드를 신설하고, 5탭 셸·허브와 겹치던 헤더 링크를 정리했다.
- 2026-12-28 · [#27](https://github.com/s2ongrae/s2ongrae.github.io/pull/27) fix(오더함): 콘텐츠 허브 상품 수집(product_extract)을 받는다 — Claude Code (노트북)
- 2026-12-28 · [#20](https://github.com/s2ongrae/s2ongrae.github.io/pull/20) 비서 지시문 8개에 프로젝트 소식 남기기 안내 추가 — 현황판에 소식을 남기는 방법을 비서 8명의 지시문 원본에 넣습니다. 지금은 공통 규칙 문서에만 있어, 지시문을 통째로 다시 붙여 넣으면 안내가 사라집니다.
- 2026-12-28 · [#19](https://github.com/s2ongrae/s2ongrae.github.io/pull/19) feat(smartstore): 쉬운 관리 화면 반영 — Claude Code (노트북)
- 2026-12-28 · [#26](https://github.com/s2ongrae/s2ongrae.github.io/pull/26) fix(pages): 공개 서빙 차단 — _config.yml exclude 에 apps-script·room/README.md 추가 — 공개로 서빙되던 apps-script/ 와 room/README.md 를 GitHub Pages 서빙에서 빼도록 config.yml exclude 에 2줄 추가
- 2026-12-28 · [#25](https://github.com/s2ongrae/s2ongrae.github.io/pull/25) feat(watch): 워치 대시보드 순정 타일 v2 리디자인 — 2페이지 타일·KPI·원형 새로고침 — 갤럭시 워치 대시보드(/watch/)를 Wear OS / One UI Watch 순정 타일 감성으로 전면 리디자인한 v2입니다.
- 2026-12-27 · [#24](https://github.com/s2ongrae/s2ongrae.github.io/pull/24) feat(watch): 갤럭시 워치 전용 피원 대시보드(/watch/) — 원형 AMOLED 초경량 한 장 — 갤럭시 워치에서 바로 여는 피원 대시보드 /watch/ 추가 — 5탭 상태 핑·오늘 요약·빠른 이동, 공개 비민감 0건, 기존 화면 무수정
- 2026-12-27 · [#23](https://github.com/s2ongrae/s2ongrae.github.io/pull/23) docs(편대): 안티(gemini_agent)·제미니(gemini2) 키↔표시명 매핑표 추가·거꾸로 적힌 문구 정리 — geminiagent(안티)·gemini2(제미니) 키↔표시명 매핑표를 규칙 문서에 넣고 거꾸로 적힌 문구·테스트 설명을 바로잡음 (키·라우팅 값은 그대로)
- 2026-12-27 · [#22](https://github.com/s2ongrae/s2ongrae.github.io/pull/22) fix(shell): 셸을 모든 폭에서 상단 고정 49px 밴드로 통일 — 고정 헤더·입력바·하단 메뉴 겹침 수정 — 5탭 셸을 모든 폭에서 상단 고정 49px 밴드로 통일 — 페이지 고정 헤더·입력바·하단 메뉴 겹침 수정
- 2026-12-27 · [#21](https://github.com/s2ongrae/s2ongrae.github.io/pull/21) feat(shell): 포털·비서실·스토어에 통합 5탭 셸 연결, docs/ 공개 차단(_config.yml) — 포털·비서실·스토어에 통합 5탭 셸 2줄 연결 + config.yml 로 docs/ 공개 서빙 차단
- 2026-12-27 · [#18](https://github.com/s2ongrae/s2ongrae.github.io/pull/18) feat(shell): 통합 5탭 셸 프로토타입·PWA 5단축어·정적 셸 SW·위젯 스냅샷 스키마 (#1gcy) — 통합 5탭 셸 프로토타입(shell/ · CSS+JS 3,903B)과 루트 PWA 5단축어 · 정적 셸 전용 Service Worker · 위젯 요약 스냅샷 스키마를 추가합니다(포털 오더 Q-20261227-201…
- 2026-12-27 · [#17](https://github.com/s2ongrae/s2ongrae.github.io/pull/17) fix(changelog): HTML 주석·'한 줄 요약:' 라벨을 요약에서 건너뛴다 — 피투(pi2) 서브에이전트 · 포털 오더 Q-20261227-172723-flct
- 2026-12-27 · [#13](https://github.com/s2ongrae/s2ongrae.github.io/pull/13) fix(오더함): 콘텐츠 허브 AI 초안(content_draft)을 받는다 — Claude Code (노트북)
- 2026-12-27 · [#12](https://github.com/s2ongrae/s2ongrae.github.io/pull/12) 현황판: 프로젝트별 끝난 일·하는 중 정리, 비서 소식과 아이디어 칸 추가 — 현황판 프로젝트 카드에서 하는 중·다음 할 일·끝난 일을 나눠 보고, 비서와 소식·아이디어를 한 줄씩 나눌 수 있다.
- 2026-12-26 · [#2](https://github.com/s2ongrae/s2ongrae.github.io/pull/2) 작업 안내를 main 직접 푸시에서 PR 병합 방식으로 변경 — <!-- claude-projects-attribution: {"githublogin":"s2ongrae"} -->
- 2026-12-26 · [#6](https://github.com/s2ongrae/s2ongrae.github.io/pull/6) 비서실: 버드 일 재배분 버그와 듀엣 총괄 버그 수정, 지시문 자동 동기화 — 비서실에서 진행 중인 버드 일이 다른 비서에게 넘어가던 것과 듀엣이 총괄로 뽑히던 것을 고치고, 명단·담당 줄이 지시문까지 자동으로 맞춰지게 했다.
- 2026-12-26 · [#11](https://github.com/s2ongrae/s2ongrae.github.io/pull/11) feat(portal): 비서실 stalled_guard.py·weekly_loop.py 실물 반입과 연동 시험·문서 — 비서실 구조 개선 ②③ 실물 스크립트 2종(stalledguard.py·weeklyloop.py)을 tools/ai-office/에 반입하고, 실물 CLI 계약을 고정하는 시험과 사용 문서를 더했습니다.
- 2026-12-24 · [#9](https://github.com/s2ongrae/s2ongrae.github.io/pull/9) 포트폴리오 AI 메일함 소개에 학습 기능 추가 — <!-- claude-projects-attribution: {"githublogin":"s2ongrae"} -->
- 2026-12-24 · [#8](https://github.com/s2ongrae/s2ongrae.github.io/pull/8) 포트폴리오 페이지 안의 메뉴를 왼쪽으로 옮겨 큰 메뉴와 구분 — <!-- claude-projects-attribution: {"githublogin":"s2ongrae"} -->
- 2026-12-24 · [#7](https://github.com/s2ongrae/s2ongrae.github.io/pull/7) fix(현황판·회의실): 사용·남음 병기, 만료 수동값·한도 소진 표시, 회의실 활동 신호 반영 — 현황판 AI 한도에 사용·남음 %를 함께 표시하고, 만료된 수동값·FreeLLMAPI 한도 소진·회의실 활동 신호를 정확하게 맞췄다.
- 2026-12-23 · [#5](https://github.com/s2ongrae/s2ongrae.github.io/pull/5) 스마트스토어 관리툴 정산 탭에 이번 달 남은 돈과 상품 성적표 추가 — 정산 탭에서 이번 달 남은 돈, 쓴 돈, 상품 성적표를 보고 리뷰 답글 초안을 만들 수 있습니다.
- 2026-12-23 · [#4](https://github.com/s2ongrae/s2ongrae.github.io/pull/4) 스마트스토어 관리툴에 오픈 준비 탭과 지금 할 일 추가 — 스마트스토어 관리툴에 [오픈 준비] 탭과 홈 [지금 할 일]을 넣었다. 화면 파일만 바뀌고, 준비 자료는 암호문을 갱신한 뒤에 보인다.
- 2026-12-23 · [#3](https://github.com/s2ongrae/s2ongrae.github.io/pull/3) 포트폴리오에 영업팀 경험 추가, 대학 계약 문구 삭제 — 포트폴리오 문구를 사실에 맞게 고치고 팀 경험을 더했습니다. 디자인은 그대로입니다.
- 2026-12-23 · [#1](https://github.com/s2ongrae/s2ongrae.github.io/pull/1) 포트폴리오 디자인과 움직임 개선 — 포트폴리오 다섯 탭의 디자인을 다듬고, 고객사를 점으로 보여 주는 첫 화면과 움직임을 넣었습니다.
- 2026-12-22 · 옛 #89 chore: 종료한 보험관리툴을 오더함·회의실·브리핑에서 제거 — 종료한 보험관리툴(insurance-manager)을 오더 대상·자동 승인 목록과 화면에서 뺐습니다.
- 2026-12-22 · 옛 #88 fix(seo): sitemap 에서 /content-hub/ 제거 — 비노출(noindex) 전환 반영 — sitemap.xml 에서 https://s2ongrae.github.io/content-hub/ 한 줄을 빼고, content-hub 가 sitemap 에 없는지 회귀 시험을 추가합니다.
- 2026-12-22 · 옛 #87 fix(portal): 가계부 헤더 링크를 새 Workers 주소(gaegyebu.s2ongrae.workers.dev)로 복구 — 가계부가 공개 GitHub Pages(https://s2ongrae.github.io/gaegyebu/, 404)에서 비공개 Cloudflare Workers(https://gaegyebu.s2ongrae.work…
- 2026-12-21 · 옛 #86 fix(portfolio): 모바일 터치 영역 44px·작은 글자 12px 상향 — 포트폴리오 모바일 터치 영역을 44px 이상으로 넓히고 12px 미만 작은 글자를 12px로 올렸습니다.
- 2026-12-19 · 옛 #78 fix(portal): 404 인 가계부(/gaegyebu/) 헤더 링크 제거
- 2026-12-19 · 옛 #77 fix(prediag): 모바일 핀치 줌 허용 · 선택지 div(onClick)를 시맨틱 button으로 교체 (접근성 P1)
- 2026-12-18 · 옛 #74 fix(font): Pretendard 400 에러 수정 — Google Fonts 를 jsDelivr CDN(v1.3.9)으로 교체 (포털·/smartstore/)
- 2026-12-18 · 옛 #76 chore(smartstore): 대시보드 동기화 — smartstore-hub #18·#19·#20 (체크박스 CSS·Pretendard CDN)
- 2026-12-18 · 옛 #75 fix(prediag): 개인정보 보유기간·국외 이전 고지 보완 및 동의 체크박스 분리
- 2026-12-18 · 옛 #73 fix(web): 웹앱 탭 아이콘 링크 추가 · 포털·회의실 상단 버튼 터치 높이 44px
- 2026-12-18 · 옛 #72 fix(portfolio): 데모 예시 기관명 5종을 가상명으로 교체 — 실존 법인 오인 방지
- 2026-12-17 · 옛 #71 feat(portfolio): 실제 쓰던 툴 화면 모양으로 데모 업그레이드 — 영업 대시보드·자동화 실행·설계 과정
- 2026-12-17 · 옛 #70 feat(portfolio): 김성래 웹 포트폴리오·자기소개 페이지 추가 (/portfolio/)
- 2026-12-17 · 옛 #67 feat(prediag): 공시실 기반 최상위 인수 등급 판정 엔진 및 고지의무 개선 (P0 4건 반영)
- 2026-12-17 · 옛 #69 fix(편대): 키투(keyring2) 제거 뒤처리 — 옛 기록이 브리핑·자동 합류로 되살아나지 않게
- 2026-12-17 · 옛 #68 feat(편대): 🗑️ 키투(keyring2) 명단에서 제거 — 레이 님 결정(12/17 12:12)
- 2026-12-17 · 옛 #66 feat(room,portal): mobile-first Summary -> Detail UX & XSS security hardening
- 2026-12-16 · 옛 #65 feat(편대): 버드(bird) 합류 — 네이버 생태계 전담 · 드라이브 15분 브리지
- 2026-12-16 · 옛 #64 feat(편대): 제미니(gemini2) 10분 주기·역할 경계 반영
- 2026-12-16 · 옛 #63 feat(편대): 제미니(gemini2) 합류 · 기존 Antigravity 표시명 제미니→안티
- 2026-12-16 · 옛 #62 [UI] 현황판 — 중요한 것만 먼저 보이게
- 2026-12-16 · 옛 #61 [ADD] 쓰기 거부 기록과 큐 배지 분리 + 미확인 누적 요약(총괄 1인)
- 2026-12-16 · 옛 #60 [FIX] 주소 열쇠(?key=)를 비서 열쇠·큐 쓰기 4종으로 좁힘 — 마스터 키 거절
- 2026-12-16 · 옛 #59 fix(apps-script): 본문 열쇠가 자리표시자여도 주소 열쇠로 판정 — 뮤투 쓰기 잔여 차단 대비
- 2026-12-16 · 옛 #58 fix(apps-script): 뮤투(muse2) GET 쓰기 폴백 — queue_claim 허용 + muse2 명단 추가
- 2026-12-16 · 옛 #56 [FIX] 현황판 사용자 칸 이름 — "이용 중"
- 2026-12-16 · 옛 #57 fix(apps-script): doPost 가 주소(쿼리)의 key 도 받게 — 뮤투 회의실 쓰기 차단 해소
- 2026-12-16 · 옛 #54 [ADD] 현황판에 플래너북 사용자 합계
- 2026-12-16 · 옛 #55 chore(portal): 💰 수익 현황(쌀먹) 카드 제거 — 화면·CSS·JS·화면 시험
<!-- changelog:end -->

## 읽는 법

- 한 줄 = `- 날짜 · [#번호](PR 링크) 제목 — 요약`.
- 날짜는 한국 시간(KST) 머지 날짜입니다.
- 배포가 따로 필요한 변경(GAS `Code.gs`)은 PR 설명에 적힌 재배포 여부를 함께 봅니다.
