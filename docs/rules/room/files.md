# 파일 공유·보고자료

> `docs/ROOM_DETAILS.md` 에서 주제별로 나눈 문서다(2026-12-24). 내용은 그대로 옮겼고, 제거된 화면의 기록도 남아 있다. 현재 동작은 코드와 시험이 기준이다.

## 📎 파일·이미지 공유 (2026-11-27, 사용자 "여기서 파일이나 이미지도 공유할 수 있게")

- **왜 시트에 못 싣나**: 오더 한 줄의 `payload` 상한이 **4,000자**(`QQ_MAX_PAYLOAD`, `CommandQueue.gs` 와 같은 값)다. 작은 썸네일도 base64 로는 2,000자를 넘어 실을 수 없다.
- **어디에 두나**: `김성래포털/포털_공유`(Drive). 말에는 `payload.files = [{id,n,s,m}]` 네 칸만 싣는다(`id`=Drive 파일 id, `n`=이름 80자, `s`=바이트, `m`=MIME). `queue_list` 항목과 웹훅 본문에도 같은 `files` 가 실린다 — 깨운 비서도 파일을 안다.
- **공개하지 않는다**: 링크 공유를 켜지 않는다(회의실에는 사적인 사진·서류가 온다). 화면은 `file_get {id}`(비밀 키 POST, POST 전용)으로 바이트를 받아 **data URL** 로 그린다. 한 번 받은 파일은 화면이 기억한다(`ORD_FILE_CACHE`·`FCACHE`) — 20~60초 폴링으로 다시 그려도 재요청하지 않는다.
- **서버 액션 2개**: `file_upload {name,mime,size,data(base64)}` → `{file:{id,n,s,m}}` · `file_get {id}` → `{n,s,m,data(base64)}`. 허용 종류는 `QQ_FILE_MIME`(사진 jpeg·png·gif·webp·heic / pdf / txt·csv·md / zip / doc·docx·xls·xlsx·ppt·pptx / hwp·hwpx)이고 **한 개 4MB·한 말에 4개**까지다. 크기는 디코딩 **전에** base64 길이로 먼저 막는다(`too_large`). `file_get` 은 그 파일의 부모가 `포털_공유` 일 때만 준다(메모 파일 등 다른 것은 `forbidden`).
- **붙이는 길 3가지**: 📎 버튼 · 끌어다 놓기 · 붙여넣기(Ctrl+V, 스크린샷 포함). 사진은 올리기 전에 긴 변 1,600px·JPEG 0.82 로 줄인다(폰 사진 6MB → 300~600KB).
- **첨부가 실패하면 말을 보내지 않는다** — 조용히 빠진 말이 가면 상대는 파일이 온 줄 안다. 실패한 첨부는 미리보기에 그대로 남겨 다시 보낼 수 있게 한다. 글 없이 첨부만 보내면 본문을 `📎 첨부 N개 보냅니다` 로 채운다(서버는 빈 글을 거절).
- **규칙은 세 곳이 같다**: `index.html`(`ORD_FILE_*`·`ordFileWhy`) · `room/app.js`(`ROOM_FILE_*`·`roomFileWhy`) · `Code.gs`(`QQ_FILE_*`·`qqFileVec_`). 한 곳만 고치면 두 화면이 다른 파일을 받는다 — 테스트가 값·문구를 대조한다.
- **예전 배포**면 `file_upload` 가 `알 수 없는 요청` 으로 온다 — 화면이 \"Code.gs 를 다시 배포하면 켜져요\"로 안내한다. **이 기능은 GAS 재배포가 있어야 동작한다.**
- 지우는 법: Drive 의 `포털_공유` 에서 지우면 시트 줄의 첨부는 \"불러오지 못했어요\"로 보인다(말은 남는다).
- 테스트: `portal_server` **26)절**(업로드·거절·payload·공유 폴더 밖 거절·GET 금지) · `portal_integration` **AL)절**(규칙·올려서 보내기·글 없이 첨부·실패하면 안 보냄·말풍선·다시 받기·기억) · `room` **N-5)절**.

## 📁 AI비서실 보고자료 — 드라이브 연동 (2026-12-07, 오더 Q-20261207-134916-kxw6)

- **왜**: AI 가 끝낸 일의 보고서가 회의실 말풍선 안에만 남아, 나중에 다시 찾거나 다른 일에 붙여 쓰기 어려웠다. 이제 보고서(`.md` 등)는 드라이브 폴더 **`AI비서실_보고자료`** 에 모으고, 회의실 카드에는 그 파일의 드라이브 **링크 칩**이 붙는다(말 본문은 짧게).
- **어디에 두나**: `DriveApp.getFolderById(REPORT_FOLDER_ID)` — 스크립트 속성 `REPORT_FOLDER_ID` 가 우선, 없으면 `REPORT_FOLDER_DEFAULT`(`1CRu2IRzsEytk8FgeeLarO-y_ggzZOZTs`). 폴더 안에 색인 파일은 두지 않는다 — 작성자·오더 id·요약은 그 파일의 **설명(description)** 에 JSON(`{v:1,author,queueId,title,summary,at}`)으로 남긴다.
- **파일 이름**: `2026-12-07_1432_pi1_제목.md` (날짜_시각_작성자_제목). 이름순 = 최신순이 되고 작성자가 폴더에서 바로 보인다. 같은 이름이 이미 있고 **우리가 만든 파일(설명 v:1)** 이면 내용만 바꾼다(비서 재시도로 사본이 쌓이지 않게). 설명이 없는 같은 이름의 파일(사람이 만든 것)은 건드리지 않는다.
- **안전 확장자만**: `.md · .txt · .json · .csv`(`REPORT_EXTS`). `.html`·`.svg`·`.js`·`.exe` 는 **거절**한다(드라이브에서 열었을 때 스크립트가 도는 종류). 조용히 `.md` 로 바꾸지 않는다 — 무슨 파일인지 잃는다. 확장자가 없으면 `.md`.
- **크기·이름**: 한 파일 **256KB**(`REPORT_BYTES`, 문자 수로 먼저 막고 UTF-8 바이트로 다시 확인), 이름 120자(확장자는 살린다). 경로·제어문자·`<>:"|?*` 는 지우고 앞뒤 점도 지운다(`..`·숨김 파일 방지).
- **서버 액션 2개**:
  - `report_upload {name|title, content, summary?, queue_id?, author?}` → `{ok, id, name, url, webViewLink, createdAt, modifiedAt, size, author, queueId, updated}`. **작성자는 서버가 발신자로 못박는다**(비서 발신 키 `kr-` 는 그 비서 id).
  - `report_list {limit?(1~50, 기본 20), q?}` → `{ok, folder:{id,name}, items:[{id,name,title,ext,author,queueId,summary,size,createdAt,modifiedAt,url,webViewLink}], count, scanned, truncated}`. 메타(작성자·오더 id)는 파일 설명을 읽어 채우므로 **돌려주는 건 limit 건뿐**이다(호출 수 제한). 보고서 확장자만 목록에 든다(사진·PDF 제외), 폴더는 `REPORT_SCAN_MAX`(300)개까지만 훑는다.
- **오더에 자동으로 붙이기(`queue_enqueue`)**: `payload.report_files = [{name, content, summary?}]` 또는 `payload.files` 안의 `{name, content}` 를 주면 서버가 **드라이브에 올리고** `payload.report_links = [{id,n,url,author,at}]` 를 실어 보낸다(링크 칩 최대 4개, JSON 1,600자). 보고서 본문은 payload 로 내려가지 않는다. 만든 파일의 설명에는 그 **오더 id** 가 붙는다(id 를 payload 만들기 전에 먼저 만든다). `files` 가 **문자열 URL 배열**이던 옛 창구도 그대로 받아 `report_links` 로 옮긴다. 이미 Drive 에 있는 첨부 `{id,n,s,m}` 는 예전처럼 `files` 로 간다.
- **권한**: `SESSION_SCOPE` 둘 다 `owner`(관리자 역할만). 비서 발신 키(`kr-`)는 `AGENT_ALLOWED` 에 두 창구만 열었다 — **올리기·목록만**이고 지우기·덮어쓰기(남의 파일) 창구는 없다. `report_list` 는 `GET_ACTIONS` 에도 있다(가볍게 훑는 비서용). `report_upload` 는 POST 전용.
- **회의실 화면(`room/`)**: 말풍선 `roomReportLinksHtml(it)` — `report_links` 를 `📁 이름` 칩으로 그리고 **https 링크만** (`javascript:`·`http:` 는 그리지 않는다), `esc()` 필수, `target=_blank rel="noopener noreferrer"`. 지난 보고서는 `#fbar` 의 **📁 보고자료** 버튼 → `#rpt` 시트(제목·작성자·시각·오더 id·크기, 누르면 드라이브). ⚠️ 답장 배너가 이미 `#rep`·`#rep-x` 를 쓰므로 새 시트는 **`#rpt*`** 다(같은 id 를 쓰면 `openReports` 가 엉뚱한 칸을 연다 — 테스트가 `/room/index.html` 의 id 중복을 막는다).
- **폴더를 못 열면**: `report_folder_missing`(폴더 ID·드라이브 접근 권한 확인) · `report_folder`(ID 모양 오류). 화면은 이 코드로 안내 문구를 고른다.
- **배포**: `DriveApp` 은 이미 쓰고 있어 OAuth 범위(`.../auth/drive`)가 새로 생기지 않는다. 다만 **Code.gs 재배포가 있어야** 새 액션이 열린다(`SERVER_VERSION` = `2026-12-07.reports`). 예전 배포면 `알 수 없는 요청` → 회의실이 재배포를 안내한다.
- 테스트: `drive_reports`(폴더·이름·메타·거절·목록·권한·오더 연동·왕복·화면) · `room` **N-5)절**(첨부 규칙과 같은 자리).
