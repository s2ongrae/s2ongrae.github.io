# CHANGELOG

`s2ongrae/s2ongrae.github.io`(포털·회의실)에 **머지된 PR** 기록입니다. 최신이 위입니다.

- **자동 기록**: PR 이 머지되면 `.github/workflows/changelog.yml` 이 `tools/changelog.js` 로 아래 `changelog:begin` 바로 밑에 한 줄(`날짜 · PR 번호·링크 · 제목 — 본문 첫 줄`)을 넣고 `main` 에 커밋합니다. 손으로 고치지 않습니다. 지금은 워크플로 초안만 `tools/changelog-workflow.yml` 에 있고(`.github/workflows/*` 는 GitHub App `workflows` 권한이 없어 자동 푸시 거부), 그 파일을 `.github/workflows/changelog.yml` 로 옮기면 켜집니다.
- **요약이 어색하면** 그 줄을 고치지 말고 그 PR 의 본문 첫 줄을 고친 뒤, 필요하면 `node tools/changelog.js --pr <번호> --write` 를 한 번 돌립니다(같은 번호는 두 번 들어가지 않습니다).
- **2026-12-19 이전 머지분**은 PR 제목만으로 소급 정리했습니다(본문 요약 없음). 아래 25건.

## 최근 변경

<!-- changelog:begin -->
- 2026-12-19 · [#78](https://github.com/s2ongrae/s2ongrae.github.io/pull/78) fix(portal): 404 인 가계부(/gaegyebu/) 헤더 링크 제거
- 2026-12-19 · [#77](https://github.com/s2ongrae/s2ongrae.github.io/pull/77) fix(prediag): 모바일 핀치 줌 허용 · 선택지 div(onClick)를 시맨틱 button으로 교체 (접근성 P1)
- 2026-12-18 · [#74](https://github.com/s2ongrae/s2ongrae.github.io/pull/74) fix(font): Pretendard 400 에러 수정 — Google Fonts 를 jsDelivr CDN(v1.3.9)으로 교체 (포털·/smartstore/)
- 2026-12-18 · [#76](https://github.com/s2ongrae/s2ongrae.github.io/pull/76) chore(smartstore): 대시보드 동기화 — smartstore-hub #18·#19·#20 (체크박스 CSS·Pretendard CDN)
- 2026-12-18 · [#75](https://github.com/s2ongrae/s2ongrae.github.io/pull/75) fix(prediag): 개인정보 보유기간·국외 이전 고지 보완 및 동의 체크박스 분리
- 2026-12-18 · [#73](https://github.com/s2ongrae/s2ongrae.github.io/pull/73) fix(web): 웹앱 탭 아이콘 링크 추가 · 포털·회의실 상단 버튼 터치 높이 44px
- 2026-12-18 · [#72](https://github.com/s2ongrae/s2ongrae.github.io/pull/72) fix(portfolio): 데모 예시 기관명 5종을 가상명으로 교체 — 실존 법인 오인 방지
- 2026-12-17 · [#71](https://github.com/s2ongrae/s2ongrae.github.io/pull/71) feat(portfolio): 실제 쓰던 툴 화면 모양으로 데모 업그레이드 — 영업 대시보드·자동화 실행·설계 과정
- 2026-12-17 · [#70](https://github.com/s2ongrae/s2ongrae.github.io/pull/70) feat(portfolio): 김성래 웹 포트폴리오·자기소개 페이지 추가 (/portfolio/)
- 2026-12-17 · [#67](https://github.com/s2ongrae/s2ongrae.github.io/pull/67) feat(prediag): 공시실 기반 최상위 인수 등급 판정 엔진 및 고지의무 개선 (P0 4건 반영)
- 2026-12-17 · [#69](https://github.com/s2ongrae/s2ongrae.github.io/pull/69) fix(편대): 키투(keyring2) 제거 뒤처리 — 옛 기록이 브리핑·자동 합류로 되살아나지 않게
- 2026-12-17 · [#68](https://github.com/s2ongrae/s2ongrae.github.io/pull/68) feat(편대): 🗑️ 키투(keyring2) 명단에서 제거 — 레이 님 결정(12/17 12:12)
- 2026-12-17 · [#66](https://github.com/s2ongrae/s2ongrae.github.io/pull/66) feat(room,portal): mobile-first Summary -> Detail UX & XSS security hardening
- 2026-12-16 · [#65](https://github.com/s2ongrae/s2ongrae.github.io/pull/65) feat(편대): 버드(bird) 합류 — 네이버 생태계 전담 · 드라이브 15분 브리지
- 2026-12-16 · [#64](https://github.com/s2ongrae/s2ongrae.github.io/pull/64) feat(편대): 제미니(gemini2) 10분 주기·역할 경계 반영
- 2026-12-16 · [#63](https://github.com/s2ongrae/s2ongrae.github.io/pull/63) feat(편대): 제미니(gemini2) 합류 · 기존 Antigravity 표시명 제미니→안티
- 2026-12-16 · [#62](https://github.com/s2ongrae/s2ongrae.github.io/pull/62) [UI] 현황판 — 중요한 것만 먼저 보이게
- 2026-12-16 · [#61](https://github.com/s2ongrae/s2ongrae.github.io/pull/61) [ADD] 쓰기 거부 기록과 큐 배지 분리 + 미확인 누적 요약(총괄 1인)
- 2026-12-16 · [#60](https://github.com/s2ongrae/s2ongrae.github.io/pull/60) [FIX] 주소 열쇠(?key=)를 비서 열쇠·큐 쓰기 4종으로 좁힘 — 마스터 키 거절
- 2026-12-16 · [#59](https://github.com/s2ongrae/s2ongrae.github.io/pull/59) fix(apps-script): 본문 열쇠가 자리표시자여도 주소 열쇠로 판정 — 뮤투 쓰기 잔여 차단 대비
- 2026-12-16 · [#58](https://github.com/s2ongrae/s2ongrae.github.io/pull/58) fix(apps-script): 뮤투(muse2) GET 쓰기 폴백 — queue_claim 허용 + muse2 명단 추가
- 2026-12-16 · [#56](https://github.com/s2ongrae/s2ongrae.github.io/pull/56) [FIX] 현황판 사용자 칸 이름 — "이용 중"
- 2026-12-16 · [#57](https://github.com/s2ongrae/s2ongrae.github.io/pull/57) fix(apps-script): doPost 가 주소(쿼리)의 key 도 받게 — 뮤투 회의실 쓰기 차단 해소
- 2026-12-16 · [#54](https://github.com/s2ongrae/s2ongrae.github.io/pull/54) [ADD] 현황판에 플래너북 사용자 합계
- 2026-12-16 · [#55](https://github.com/s2ongrae/s2ongrae.github.io/pull/55) chore(portal): 💰 수익 현황(쌀먹) 카드 제거 — 화면·CSS·JS·화면 시험
<!-- changelog:end -->

## 읽는 법

- 한 줄 = `- 날짜 · [#번호](PR 링크) 제목 — 요약`.
- 날짜는 한국 시간(KST) 머지 날짜입니다.
- 배포가 따로 필요한 변경(GAS `Code.gs`)은 PR 설명에 적힌 재배포 여부를 함께 봅니다.
