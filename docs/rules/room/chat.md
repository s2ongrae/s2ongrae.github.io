# 대화·멘션·답장·스레드

> `docs/ROOM_DETAILS.md` 에서 주제별로 나눈 문서다(2026-12-24). 내용은 그대로 옮겼고, 제거된 화면의 기록도 남아 있다. 현재 동작은 코드와 시험이 기준이다.

- **@멘션 → 대상**: 칩을 누르지 않고 본문에 `@큐`·`@키링`·`@부이2` 라고 써도 그 비서 앞으로 간다(`ordTargetFromText`, 서버도 `qqMentionOf_` 로 한 번 더).
  명시한 `payload.target` 이 있으면 그게 우선이고, `@전체` 는 `all` 이다. 이메일 속 `@` 는 멘션으로 보지 않는다.
- **노트북은 남의 오더를 집지 않는다(2026-11-25)**: 같은 시트를 쓰므로 노트북 워커(CommandQueue `poll_commands`)가
  `payload.target` 이 cue·vooy·keyring·pi1·portal 같은 오더까지 집어 가 엉뚱한 답을 달았다(부이 제보).
  이제 `cqForNotebook_()` 이 **비었거나 notebook·all** 인 PENDING 만 집고, 워커(`lib/targets.js`)도 한 번 더 본다.
  포털 `queue_claim` 은 원래부터 `target=나|all` 만 집는다. **CommandQueue.gs 재배포가 있어야 서버 쪽 가드가 켜진다.**
- **`[워커 규칙]` 문구는 화면에 보이지 않는다(2026-11-25, v31)**: 큐가 프롬프트 끝에 붙이던 셸 안내가 말풍선·요약에 그대로 나와 시인성을 해쳤다.
  · 대화(`payload.kind='chat'`)에는 **붙이지 않는다**(답장이라 셸 규칙이 필요 없다) — `qqWithWorkerNote_` 가 건너뛴다.
  · `qqSummary_` 는 저장된 프롬프트에서 `\s*\[워커 규칙\][\s\S]*$` 를 떼고 요약한다(**이미 저장된 옛 줄도 같이 깨끗해진다** — 요약은 저장값이 아니라 payload 에서 매번 만든다). 대화 요약에는 `클로드: ` 접두사도 붙이지 않는다.
  · 화면은 `ordStripNote`/`ordSumLine`(index.html)으로 말풍선·실행 중 카드·관제 카드·오더 요약에서 문구를 한 번 더 뗀다(옛 줄·다른 경로 방어).
  · 같은 규칙을 노트북 쪽 `hub-agent/gas/CommandQueue.gs`(`cqWithWorkerNote_`·`cqPayloadSummary_`)와 `lib/approval.js` 에도 넣었다 — **양쪽 재배포가 있어야 완전**하다.
- **말풍선 주체는 '답한 비서'(2026-11-25, v32)**: 답장·진행·결과 말풍선의 이름·마크는 원 질문자 `source` 가 아니라
  `replied_by`/`claimed_by` 다(`ordReplyKey`·`ordReplyWhoKey`). 노트북이 답한 말이 `🌐 포털` 로 보여 "내가 답하려는 것 같다"로 읽혔다.
  RUNNING·PENDING 이면 받을 비서(`ordTargetKey`)가 왼쪽에 선다.
- **순수 답장에는 대기 말풍선을 달지 않는다(2026-11-25, v32)**: 비서가 포털·다른 비서 앞에 남긴 `kind='chat'` 답장은 아무도 집지 않는다.
  `ordIsPlainReply` = 대화 + 남이 보냄 + 아무도 처리하지 않음(`ordNeedsWorker`). 이런 줄은 두 번째 말풍선도, `대기` 배지도,
  대기 건수(머리말·오더 큐·노트북 카드·프로젝트 통계·자동 확인)도 만들지 않는다(결과·사유가 따로 있으면 보여준다).
  기다리는 상대가 노트북이 아니면 문구가 그 이름을 말한다(`@큐가 다음 확인 때 읽어요`). 대화 실패는 사유만 적어 내 말과 겹치지 않는다.
  서버는 **포털(사람) 앞 대화를 접수 순간 DONE** 으로 닫고(`qqDeliveredOnly_`), `queue_head` 에 `replied_by`·`reply_to` 를 싣고,
  답장이 달린 원글에 `answer_by`/`answered_at` 을 붙인다. 새 대화가 PENDING 으로 쌓이지 않는다.
- **멘션·답장 추적(2026-11-25, v27)**: `qqItem_` 이 `mentions`(본문·대상에서 뽑은 id 배열, 최대 6)·`reply_to`·`replied_by` 를 준다.
  `queue_enqueue` payload 에 `reply_to:'Q-…'` 를 실으면 그 오더에 답장한 것으로 기록되고, 원본 항목에는 `queue_list` 가 `replied_by`(답장한 source)·`replied_at` 을 붙인다(최근 1,000행 기준, payload 문자열만 싸게 본다).
- **긴 말도 자르지 않는다(2026-11-26, v38)**: 대화(`kind='chat'`)는 예전 `qqSummary_` 가 160자에서, `qqItem_.result`·`queue_done` 이 500자에서
  문장 중간을 끊었다. 이제 **대화 본문·답장은 자르지 않고**(`QQ_CELL_MAX` 50,000자 — 구글 시트 셀 한도만 방어선) **줄바꿈도 보존**한다.
  `qqMask_` 는 `max` 를 주지 않으면 셀 한도만 적용한다. 웹훅 본문은 기존 `{id,target,mentions,summary,created_at}` 에 **`prompt`(원문 전체)** 를 더한다(기존 키 그대로 — 호환).
- **'협업 필요' 줄의 이름도 자동 멘션(2026-11-26, 사용자 지시)** — 4항목 보고서의 `4. 협업 필요: 노트북(구현), pi2(PR 머지)` 처럼 **@ 없이** 적은 비서 이름도 `mentions` 에 들어간다.
  `qqCollabMentions_` 가 **협업 줄 안에서만**(줄 머리부터 빈 줄·다음 번호 항목 전까지, 줄바꿈 목록 포함) 이름을 알아보고, `qqMentionIds_` 가 본문 @멘션과 합쳐 **최대 9개**로 준다(자기 자신 `source` 제외 · `협업 필요: 없음` 무시 · 중복 하나로).
  이름 앞뒤 경계를 보므로 `큐레이션` 의 `큐` 나 `pi2x` 는 멘션이 아니고, 한글 조사(`노트북이`·`피투에게`)는 붙어도 된다. 명부(`포털_비서목록.json`)에 새로 붙은 비서 이름도 그대로 알아본다.
  `queue_list.mentions`·웹훅 본문 `mentions`·웹훅 발사 조건이 모두 같은 목록을 쓴다 — 협업 줄 이름만으로도 그 비서가 깨어난다. 화면은 `ordMentionHtml`(포털)·`roomMentionHtml`(회의실)이 그 줄의 이름을 `mt-*` 칩으로 그린다. `queue_list.mention_auto:true` = 이 배포가 그 규칙을 안다는 표시.
- **봉투(bare) 필드 승계 · 발신자 보정 · 요약 자르기 제거(2026-11-26)** — 비서가 `{type, kind:'chat', target:'portal', summary, payload:{prompt}}` 처럼 **payload 바깥**에 적어 보내도 `kind`·`target`·`mode`·`engine`·`reply_to`·`replied_by` 를 payload 로 옮긴다(`qqEnvelopeOf_`, payload 안 값이 우선).
  예전엔 바깥 `kind` 가 조용히 사라져 대화가 **`클로드: …` 160자 오더 요약**으로 저장되고 `target` 이 본문 @멘션으로 덮였다(2026-11-26 실측 `Q-20261126-133851-0rgv`). `qqSummary_` 의 `클로드: ` 접두사·160자 컷은 없앴다 — 자르는 기준은 시트 셀 한도(`QQ_CELL_MAX`) 하나다.
  `source` 를 빼먹은 답장은 `qqSourceFor_` 가 ①`replied_by`(비서 id) ②명시한 `source`(포털 UI 는 늘 `portal`) ③`reply_to` 원글의 `target`(비서일 때) 순으로 채운다 — 비서 답장이 노란 '내 말(portal)' 말풍선이 되지 않는다.
  같은 규칙이 `hub-agent` 의 `gas/CommandQueue.gs`(`cqEnvelopeOf_`·`cqSourceOf_`·`cqCollabMentions_`)·`notebook-agent/lib/approval.js` 에도 있다 — **양쪽 재배포가 있어야 완전**하다.
- **대화는 @노트북을 직접 부를 때만 노트북이 읽는다(2026-11-26)**: 토큰을 아끼기 위해 `kind='chat'` 은 `target==='notebook'` 일 때만 노트북 워커가 집는다.
  `target='all'`·빈 대상·본문 멘션만 있는 대화는 노트북 몫이 아니다(다른 비서가 웹훅·자기 창구로 읽는다). 실행 오더(`git_pull`·`toss_sync`·`content_render`·일반 `claude_prompt`)는 예전대로 빈 대상·notebook·all 이면 노트북이 집는다.
  같은 규칙이 `hub-agent` 의 `lib/targets.js`(`forNotebook`)·`gas/CommandQueue.gs`(`cqForNotebook_`)에 있다. 회의실 **기본 대상은 `all`**(저장 키 `portal_ord_target_v2`) — 노트북을 부르려면 `@노트북` 칩을 직접 고른다.
  **단, 엔진 이름(`gemini`·`claude`)으로 부른 대화는 노트북이 집는다**(2026-12-06 1단계 — 엔진이 집 노트북에서 돈다. 워커의 `CQ_CHAT_ALIASES`·`targets.js` `isChatEngineAlias`).
- **✅ 완료 보고·지연·보고누락 (2026-11-26, 사용자 "애들이 처리했으면 했다고 결과보고를 안 하는 놈이 있다")**: 끝난 오더에 「보고」가 있는지를 화면이 한 곳에서 판정한다.
  · **보고** = 그 오더에 달린 후속 말(`reply_to` = 오더 id) 또는 결과 글(`result`/`error`). 서버 `queue_list` 는 항목마다 `answered:true/false` 를 준다(최근 1,000행의 `reply_to` 스캔, `answer_by`·`answered_at` 은 그대로).
  · 상태(`ordReportState`·`roomReportState`) = `ok`(후속 보고 있음) · `auto`(결과 글이 보고 역할) · `miss`(끝났는데 둘 다 없음) · `''`(대상 아님: `git_pull`·`toss_sync` 같은 기계 작업, 답장 자신, 순수 답장). 결과가 12자 미만('완료')이면 보고로 보지 않는다(`ORD_REPORT_MIN`·`ROOM_REPORT_MIN`).
  · 배지(`ordReportChip`·`roomReportChip`) = `완료·보고됨` · `완료·보고누락`(빨강) · `지연(15분+)`(차례·실행이 15분 넘음 — 답장만 남기고 `queue_done` 을 안 찍은 줄이 여기서 보인다). 머리말 `#ord-count` 에 `보고누락 N`.
  · 보고누락 말에는 **경고 카드**(`data-report-missing`)를 그리고 `📣 결과 보고 요청` 버튼이 입력칸에 요청 말을 **채우기만** 한다(`ordAskReport`, 자동 전송 없음). 결과·보고가 있는 말에는 카드를 만들지 않는다(중복 없음).
  · 상태 필터에 **`보고누락`** 칩(`ORD_FILTER='miss'`)·회의실 PWA(`st:'miss'`)가 같은 규칙을 쓴다.
- **보고 규칙은 저장되는 프롬프트에 붙이지 않는다(2026-11-26)**: `Code.gs` 의 `QQ_REPORT_RULE` 을 `queue_enqueue`·`queue_claim`·`queue_done` **응답**과 웹훅 본문(`report_rule`)에 실어 준다. 프롬프트에 붙이면 승인 해시·중복 판정·다른 화면 본문이 다 바뀌고 토큰도 늘어난다. `queue_done` 은 결과가 비었을 때 `needs_report:true` + `hint` 를 돌려준다(비서가 한 줄이라도 남기게).
- **💬 스레드 (2026-11-26)**: `ordThreadRoot`(reply_to 사슬을 거슬러 첫 말) · `ordThreadItems`(첫 말 + 이어진 답장 전부, 오래된 것 먼저) · `ordThreadBtn`(이어진 말 2개 이상일 때만 `💬 스레드 N`). 누르면 `#ord-thread` 모달(overlay)에 그 대화만 그린다 — `ordThreadRow` 는 id 없이 그려 타임라인의 `#chat-*` 와 겹치지 않고, `↗ 타임라인에서`(ordThreadJump)·`↩ 답장` 버튼이 있다. 회의실 PWA 는 `roomThreadRoot`·`roomThreadItems` + `#thread` 시트.
- **🔎 역할·키워드 히스토리 (2026-11-26)**: `#ord-q` 검색칸(`ordSearchInput`)은 말·결과·오류·오더 id·대상에서 공백으로 나눈 낱말을 모두 만족하는 말만 남긴다. 비서 칩은 **그 비서와 얽힌 말**(보냄·받음·명시된 대상·처리·답장·멘션)을 보여준다(`ordSenderMatches` 확장 — 대상 칸이 빈 옛 줄은 '노트북'으로 읽지만 그걸로 치면 모든 글이 노트북 것이 되므로 **명시된 대상만** 본다). 나(portal)에게 온 말은 '내가 한 말'이 아니라서 `portal` 칩에는 안 들어간다. 라벨은 `레이 님`(포털 아님).
- 테스트: `portal_server` 14)절(발신·대상·대화·멘션 필터·**대용량 target 필터 사전 거르기 500행**) · 15)절(사용량·pi 비트) · **16)절(명부·부분 사용량 보고·sources_seen·@이름 대상)** · **17)절(GET 읽기·claim/done·mentions·reply_to·duty)** · **18)절(협업 필요 자동 멘션·source 보정·봉투 필드 승계·긴 글 자르기 없음)** · `portal_integration` **V)절**(회의실·말풍선·필터·전송·사용량·비서 추가·XSS) · **W)절(큐·부이·키링 기본·배지·서버 명부 공유·자동 합류·빼기 전파)** · **X)절(닉네임·이모지 머리·부계정 자동 이름·담당 표시)** · **10)절(외부 비서 웹훅 — 발사 조건·무한루프·본문 규격·실패 격리)** · **19)절(answered·report_rule·needs_report)** · `portal_integration` **AF)절(스레드·비서별·키워드 히스토리)** · **AG)절(완료 보고 배지·필터·보고 요청)** · `room` **N-2)절(같은 규칙 + 검색·답장·스레드 계약)** · **27)절(구조 3건 — 발신자가 달라도 원글 닫기·1,000행 스캔·`missing_target` 거절)**.
