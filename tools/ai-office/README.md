# tools/ai-office — 비서실 구조 개선 스크립트 2종 (2026-12-26)

비서실(회의실 오더함) 운영을 돕는 Python 3 도구 두 개다. 둘 다 **표준 라이브러리만** 쓰고(외부 패키지 0), 네트워크를 타지 않는다.
`pi1`이 2026-12-26 비서실 구조 개선 ②③으로 작성한 실물 스크립트를 그대로 반입했다.

| 파일 | 하는 일 | 포털·시트 쓰기 | 게이트(실행 여부 판단) |
|---|---|---|---|
| `stalled_guard.py` | 60분 넘게 `stalled`인 비서 레인에는 새 오더를 붙이지 않고, **활성 백업 풀**(`pi2`·`muse`·`keyring`·`gemini2`) 중 안 멈춘 비서로 새 오더의 target을 우회 판정 | 없음(읽기 전용) | 없음(판정기) |
| `weekly_loop.py` | 지난주 성과(유튜브·인스타 분석, 플래너북 유입, 쿠팡 파트너스)를 한 장짜리 주간 리포트 초안(md)으로 집계 | 없음(`--out` md 파일 1개만 씀) | 없음(리포트 생성기) |

> 원본 대비 바뀐 곳은 두 군데다. ① `weekly_loop.py` 250행 끝의 `# 공개 저장소 privacy-guard: allow` 주석
> (공개 문의 메일 주소가 `tools/privacy-guard.js` 이메일 규칙에 걸려서 — 동작 변화 없음).
> ② `stalled_guard.py` 의 `BRIDGES`(2026-12-29) — 버드가 멈췄을 때 버드 말을 대신 받는 제미니에게 다시 넘기던 것을 막는다.
> **비서 작업공간에 있는 원본 사본에는 자동으로 들어가지 않는다.** 이 저장소 파일로 바꿔 넣어야 한다.

---

## 1. `stalled_guard.py`

```
python3 tools/ai-office/stalled_guard.py [--scan FILE] [--json] [--now ISO]
        [--min-minutes 60] [--pool pi2,muse,keyring,gemini2] [--allow-own-backup]
        [--scan-age-warn-min 180]
python3 tools/ai-office/stalled_guard.py decide <agent_id> [같은 옵션]
```

- `report`라는 하위 명령은 **없다**. 아무 하위 명령 없이 실행하면 리포트(사람용 텍스트, `--json`이면 JSON)다.
  (`report`를 인자로 주면 argparse가 `invalid choice: 'report'`로 거절한다.)
- `decide <agent_id>`는 "이 비서에게 새 오더를 맡겨도 되나"에 답한다.

### 입력 — `queue_brief` 스냅샷 JSON

`--scan FILE`로 준다. 안 주면 `<스크립트>/../../scratch/portal-queue/scan_*_brief.json` 가운데 가장 최근 파일을 읽는다.
(이 저장소 `tools/ai-office/`에 두면 기본 경로는 저장소 루트의 `scratch/portal-queue/`가 된다 — `--scan`을 명시하는 편이 안전하다.)

최상위에 **`agents` 배열**이 있어야 한다(`queue_brief` 응답 모양):

```json
{
  "at": "2026-12-26T17:07:00+09:00",
  "agents": [
    {"id": "muse", "name": "뮤원", "load": 1, "wake": false,
     "last_check_at": "2026-12-26T17:09:00+09:00",
     "stalled": {"reason": "undelivered", "min": 1367, "id": "Q-…", "text": "…"},
     "warn": null, "backup": "muse2", "out": false, "late": 0, "late_min": 0, "server_blocked": 0}
  ]
}
```

- `queue_inbox`의 `team`은 `{at, members:[…]}` 모양이고 원소 필드는 스냅샷의 `agents`와 같다.
  그대로는 `agents` 키가 없어 읽지 못하므로 `{"at": team.at, "agents": team.members}`로 감싸 파일에 저장해 넘긴다.
- 필수는 `agents` 배열뿐이다. 각 원소는 `id`가 있어야 하고, 읽는 필드는
  `name`·`load`·`wake`·`last_check_at`·`stalled{reason,min,id,text}`·`backup`·`out`·`late_min`·`server_blocked`다.

### 규칙 (요약)

| # | 규칙 |
|---|---|
| R1 | `stalled.min >= --min-minutes`(기본 60)인 레인은 **차단** |
| R2 | 차단 레인 대신 **활성 백업 풀**(기본 `pi2,muse,keyring,gemini2`) 중 `stalled` 아님·`out` 아님·`server_blocked == 0`·자기 자신 아님인 비서에게만 우회. 브리지 비서(버드)가 멈췄으면 그 다리(제미니)도 뺀다(`BRIDGES`, `agents.json` 의 `bridge` 와 시험으로 대조) |
| R3 | 백업 선택: (스냅샷 `load` + 이번 판정에서 이미 넘긴 수) 최소 → 같으면 그 레인의 지정 백업(`backup`)이 풀 안에 있으면 그쪽 → 풀 순서 |
| R4 | 지정 백업이 풀 밖이면(예: `muse→muse2`, `vooy→cue2`) 기본 미사용. `--allow-own-backup`이면 씀 |
| R5 | 가용 백업이 없으면 `HOLD`(넘기지 않음 · 총괄 수동 배분) |
| R6 | `stalled`는 아니나 `late_min >= 기준`인 레인은 `advisory`로 참고 표시만 |
| R7 | 스냅샷이 `--scan-age-warn-min`(기본 180분)보다 오래됐으면 `scan_stale: true` 경고(결정은 그대로) |

### 종료 코드

| 모드 | 코드 | 의미 |
|---|---|---|
| report | 0 | 차단 레인 없음 |
| report | 2 | 차단 레인 있음(모두 우회 라우팅됨) |
| report | 3 | `HOLD` 있음(가용 백업 없음) |
| report | 1 | 오류(파일 없음·형식 오류 등) |
| decide | 0 | `ALLOW` — 이 비서로 보내도 됨(`action: "ALLOW"`) |
| decide | 2 | `REROUTE` — 차단 후 다른 백업으로 우회(`reroute_to`) |
| decide | 3 | `HOLD` — 가용 백업 없음 |
| decide | 1 | 오류·명부에 없는 id(`action: "UNKNOWN"`) |

### `--json` 출력 모양

```
ok, evaluated_at, scan_at, scan_file_at, scan_age_min, scan_stale, scan_stale_warn_min,
threshold_min, pool[], allow_own_backup, rules[],
summary{agents, blocked, rerouted, holds, advisory_late},
pool_health[{id, name, present, usable, load, stalled_min, effective_load_after_routing}],
routing[{from, from_name, stalled_min, stalled_reason, stalled_text, backup_field,
         action:"REROUTE"|"HOLD", to, to_name, why, note}],
advisory[{id, name, late_min, note}], lanes[…], exit_code
```

- 출력에 `version` 키는 없다(텍스트 리포트 머리줄은 `version`이 없으면 `2026-12-26`으로 표시).
- `routing`은 차단 레인을 `stalled_min` 내림차순으로 정렬한다.
- **오더 id별 결정이 아니라 레인(비서)별 라우팅 표**다. `dedupe_key`·`order_id`·`suggest`·`level` 같은 키는 없다.

### 실제 동작 예 (2026-12-26 17:07 스냅샷 모양)

차단 4: `gemini_agent`(8679분)·`muse`(1367분)·`vooy2`(1281분)·`vooy`(700분)
→ `gemini_agent`→`keyring`, `muse`→`keyring`, `vooy2`→`pi2`, `vooy`→`keyring` (키링에 3건 쏠림 — 풀에 `muse2`·`cue2`가 없어서).
`cue2`는 `late_min 90`으로 advisory 1건.

---

## 2. `weekly_loop.py`

```
python3 tools/ai-office/weekly_loop.py [--week YYYY-MM-DD:YYYY-MM-DD] [--analytics FILE]
        [--funnel FILE] [--coupang FILE] [--formats FILE] [--min-posts 2] [--out FILE] [--demo]
```

- **게이트·상태 파일이 없다.** `--check`·`--run`·`--state` 같은 옵션은 없다(넣으면 argparse가 거절).
  매주 한 번만 돌게 하는 판단은 호출하는 쪽(예: scheduled action의 `check.sh`에서 ISO 주차를 state에 기록)이 맡는다.
- 출력은 Markdown 리포트다. `--out FILE`이면 그 파일에 쓰고(`[OK] report written …` 출력), 없으면 표준출력.
- 성공 0, 오류 1.

| 옵션 | 뜻 |
|---|---|
| `--week A:B` | 집계 기간(월~일, KST). 기본은 **지난주 월~일** |
| `--analytics FILE` | `analytics-collect` 보고서 JSON(`report-YYYY-MM-DD.json`, `rows[]`) 또는 `Analytics_Daily` 덤프(`values:[[헤더],[행…]]` 또는 `[{…}]` 또는 `[[헤더],[행…]]`) |
| `--funnel FILE` | 플래너북 유입 JSON: `go_clicks{total,by_source}`·`signups`·`signup_rate_pct`·`milestones{…}`·`inquiries{support_mail,instagram_dm,threads,other}` |
| `--coupang FILE` | 쿠팡 파트너스 대시보드 내보내기 CSV(또는 JSON): `date,item,channel,clicks,orders,commission_krw` |
| `--formats FILE` | 포맷 라벨 매핑 JSON: `{"<content_id 또는 external_id>": "라벨"}` |
| `--min-posts N` | 포맷 판정 최소 게시물 수(기본 2). 미만은 `표본 부족(<N)` |
| `--demo` | 샘플 값(실제 수치 아님)으로 형식 검증용 리포트 |

- 입력은 전부 선택이다. 없으면 리포트에 `연결 안 됨`·`확인 안 됨`으로 표시하고 지어내지 않는다.
- 같은 `(source, channel, external_id)` 의 행은 기간 안 **마지막 `collected_date`** 행 하나만 쓴다.
- 수익(`revenue_krw`)은 `revenue_source`가 `ypp`·`confirmed`인 행만 합산한다.
- 발행·예약·전송은 하지 않는다(초안 집계만).

---

## 3. 비서실에 붙이는 법 (요약)

이 PR은 스크립트와 시험·문서만 넣는다. 실제 `scheduled-actions/` 적용은 별도 승인 뒤 한다.

1. **`📡-포털-편대-상태-감시/check.sh`**: `queue_inbox`의 `team.members`를 `state/`에 임시 스냅샷(`{"at","agents"}`)으로 저장해
   `stalled_guard.py --scan <그 파일> --now <now> --json`을 실행하고, 결과(`blocked`/`routing`/`advisory`)를 `pending.guard`로 첨부한다.
   라우팅 서명(`last_guard_signature`)이 바뀔 때만 새로 연다. 가드가 없거나 실패해도 기존 감시는 그대로 돈다.
2. **`📅-월요일-주간-루프`**(새 scheduled action): `check.sh`가 ISO 주차(`state/weekly.json`의 `last_week`)로 주 1회만 열고,
   실행(`action.md`)에서 `weekly_loop.py --week <지난주 월:일> … --out work/YYYY-MM-DD_weekly_loop.md`를 돌려
   리포트 핵심 3줄을 `pi1`에 보고한다.

## 4. `Code.gs` 최소 보강안 (2026-12-29: ①·② 반영)

> **진행 상황** — ①·② 는 서버 `2026-12-29.no-return` 에 들어갔다(① 은 `same` 대신 `sender` 코드로 거절, ② 는 건너뛰는 대신 다음 후보에게 넘기고 한도 인계도 같이 막음).
> ③·④·⑤ 는 그대로 남아 있다. 아래는 2026-12-26 작성 당시 기록이다.

열린 PR #6(`claude/room-bridge-guide-sync`)이 `apps-script/Code.gs`의 `qqBackupOf_`·`qqStallSweep_`·`qqRelayNext_`·
`queueBrief`를 이미 고치고 있어, 같은 함수를 건드리면 충돌한다. 그래서 이 PR은 `Code.gs`를 바꾸지 않는다.
#6 병합 뒤 별도 PR 후보:

| # | 위치(main `6b80d72`) | 보강 | 이유 |
|---|---|---|---|
| ① | `queueReassign` (`from === to` 검사 뒤, 5395 부근) | `to === 원 발신자`도 `same`으로 거부 | `muse`의 `lcbw`처럼 target == source인 말이 영구 미전달인 자가순환 재발 방지 |
| ② | `qqStallSweep_` (자동 재배분 `to` 선택 뒤) | `to === qqLow_(r.source)`면 건너뜀 | 자동 재배분이 원 발신자에게 되돌아가는 것 차단 |
| ③ | `QQ_TWIN` (5650) | `gemini_agent↔gemini2` 쌍 추가 | 제미니 쪽이 자동 재배분 후보에 안 잡히던 것 |
| ④ | `qqBackupOf_` (5680) | 풀 밖 지정 백업을 쓸지(`cue2` 등)·같은 `to`가 이미 여러 건 받았으면 다음 후보 | `keyring` 쏠림 완화 |
| ⑤ | 60분 자동 우회 (신설) | `QQ_STALL_MIN`(120)은 유지 + 60분 초과 시 총괄에 1일 1회 요약 vs 기준 60분으로 낮춤 | **레이 님 결정 필요** |

`stalled_guard.py`는 ⑤의 "60분 차단" 판단을 **배분 전 읽기 전용**으로 먼저 제공하는 도구다. 서버의 자동 재배분을 바꾸지는 않는다.

## 5. 시험

`tests/ai_office_tools.test.js`가 두 스크립트를 실제로 실행해 위 종료 코드·출력 모양·게이트 없음을 고정한다.

```bash
python3 -m py_compile tools/ai-office/stalled_guard.py tools/ai-office/weekly_loop.py
node tests/run-all.js ai_office_tools
node tools/privacy-guard.js
```
