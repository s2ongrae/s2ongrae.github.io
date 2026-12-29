#!/usr/bin/env python3
"""비서실 stalled 자동 우회 가드 (2026-12-26, 비서실 구조 개선 ③).

`stalled` 60분 초과 레인(비서)에는 새 오더를 붙이지 않고(차단), 활성 백업
(`pi2·muse·keyring·gemini2`) 중 지금 멈추지 않은 비서에게 넘긴다.

입력: 포털 `queue_brief` 스냅샷 JSON (기본: scratch/portal-queue/scan_*_brief.json 중 최신)
      각 agent: id, name, load, wake, last_check_at, stalled{reason,min,id,text}|null,
                warn, backup, out, late, late_min, server_blocked
읽기 전용이다. 포털·시트에 아무것도 쓰지 않는다. 출력 JSON을 다른 오더 배분
스크립트가 읽어 target을 바꿔 쓰게 한다.

규칙 (RULE_TEXT)
  R1. stalled.min >= 60(기본, --min-minutes) 인 레인은 차단한다.
  R2. 차단 레인에 새 오더가 오면 활성 백업 풀(pi2·muse·keyring·gemini2) 중
      · stalled 아님 · out 아님 · server_blocked 0 인 비서에게만 넘긴다.
      브리지 비서(버드)가 멈췄으면 그 다리(제미니)도 뺀다 — 버드 앞 말을 받는 쪽이 제미니라 같은 자리에 다시 쌓인다.
  R3. 풀 안에서 고를 때는 (스냅샷 load + 이번에 이미 넘긴 수)가 가장 작은 쪽.
      같으면 그 레인의 지정 백업(backup 필드)이 풀 안에 있을 때 그쪽 → 풀 순서.
  R4. 레인의 지정 백업이 풀 밖이면(예: muse→muse2) 쓰지 않는다(옵션 --allow-own-backup 로 허용).
  R5. 풀에 가용 백업이 없으면 넘기지 않고 보류(HOLD) — 총괄(pi1)에게 수동 배분 요청.
  R6. stalled 는 아니지만 late_min >= 60 인 레인은 참고(ADVISORY)로만 표시한다.
  R7. 스냅샷이 오래됐으면(기본 180분) stale 경고를 단다 — 결정은 그대로 내되
      실제 배분 전 최신 스냅샷으로 다시 돌려야 한다.

사용
  python3 work/ai-office-upgrade-20261226/stalled_guard.py [report] [--scan FILE] [--json]
  python3 work/ai-office-upgrade-20261226/stalled_guard.py decide <agent_id> [--scan FILE] [--json]
  옵션: --min-minutes 60  --pool pi2,muse,keyring,gemini2  --allow-own-backup
        --scan-age-warn-min 180  --now 2026-12-26T16:00:00+09:00

종료 코드
  report: 0 차단 레인 없음 · 2 차단 레인 있음(모두 백업 라우팅됨) · 3 백업 없어 보류 있음 · 1 오류
  decide: 0 이 대상으로 보내도 됨(ALLOW) · 2 차단 후 다른 백업으로 우회(REROUTE) · 3 보류(HOLD)
"""
from __future__ import annotations

import argparse
import glob
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
WORKSPACE = SCRIPT_DIR.parents[1]
SCAN_GLOB = str(WORKSPACE / "scratch" / "portal-queue" / "scan_*_brief.json")
KST = timezone(timedelta(hours=9))

DEFAULT_POOL = ["pi2", "muse", "keyring", "gemini2"]
# 받은편지함 없이 다른 비서(다리)가 대신 받아 주는 비서. agents.json 의 bridge 와 같아야 한다(tests/ai_office_tools.test.js 가 대조).
BRIDGES = {"bird": "gemini2"}
DEFAULT_MIN_MINUTES = 60
DEFAULT_SCAN_AGE_WARN_MIN = 180

RULE_TEXT = [
    "R1 stalled.min>=60 레인 차단(신규 오더 금지)",
    "R2 활성 백업 풀(pi2·muse·keyring·gemini2) 중 멈추지 않은 비서에게만 우회",
    "R3 백업 선택: (load+이미 넘긴 수) 최소 → 지정 백업(풀 안) → 풀 순서",
    "R4 지정 백업이 풀 밖이면 기본 미사용(--allow-own-backup 로 허용)",
    "R5 가용 백업 없으면 보류(HOLD) · 총괄(pi1) 수동 배분",
    "R6 stalled 아닌 late_min>=60 레인은 참고 표시만",
    "R7 스냅샷 180분 초과면 stale 경고",
]


def parse_time(s: str | None) -> datetime | None:
    if not s:
        return None
    try:
        t = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if t.tzinfo is None:
            t = t.replace(tzinfo=KST)
        return t
    except ValueError:
        return None


def find_latest_scan() -> Path:
    cands = sorted(glob.glob(SCAN_GLOB), key=lambda p: Path(p).stat().st_mtime, reverse=True)
    if not cands:
        raise FileNotFoundError(f"스캔 스냅샷이 없다: {SCAN_GLOB}")
    return Path(cands[0])


def load_scan(path: Path) -> dict:
    d = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(d, dict) or "agents" not in d:
        raise ValueError(f"queue_brief 스냅샷 형식이 아니다(agents 없음): {path}")
    return d


def lane_minutes(a: dict) -> int:
    st = a.get("stalled")
    if isinstance(st, dict):
        try:
            return int(st.get("min") or 0)
        except (TypeError, ValueError):
            return 0
    return 0


def is_blocked(a: dict, min_minutes: int) -> bool:
    st = a.get("stalled")
    if not isinstance(st, dict):
        return False
    return lane_minutes(a) >= min_minutes


def unavailable(a: dict, min_minutes: int) -> bool:
    if is_blocked(a, min_minutes):
        return True
    if a.get("out") is True:
        return True
    try:
        if int(a.get("server_blocked") or 0) > 0:
            return True
    except (TypeError, ValueError):
        pass
    return False


def pick_backup(lane: dict, agents: list[dict], pool: list[str], eff: dict[str, float],
                min_minutes: int, allow_own_backup: bool) -> tuple[dict | None, str, str]:
    """(백업 agent, 근거, 참고)."""
    by_id = {a["id"]: a for a in agents}
    own_id = (lane.get("backup") or "").strip()
    via = BRIDGES.get(lane["id"])
    own = by_id.get(own_id) if own_id and own_id != via else None
    own_healthy = bool(own) and own["id"] != lane["id"] and not unavailable(own, min_minutes)

    pool_healthy = [by_id[pid] for pid in pool
                    if pid in by_id and pid not in (lane["id"], via) and not unavailable(by_id[pid], min_minutes)]

    note = ""
    if own_healthy and own_id not in pool and not allow_own_backup:
        note = f"지정 백업 {own_id}는 활성 풀 밖이라 미사용"
        own_healthy = False

    if own_healthy and own_id not in pool and allow_own_backup:
        return own, f"지정 백업 {own_id}(--allow-own-backup)", note

    if own_healthy and own_id in pool:
        # 풀 안 지정 백업: effective load가 최소와 같거나 가장 낮을 때 우선
        best_min = min(eff.get(a["id"], 0) for a in pool_healthy)
        if eff.get(own_id, 0) <= best_min:
            return own, f"지정 백업 {own_id}(활성 풀·가용·부하 최소)", note

    if pool_healthy:
        def key(a: dict):
            return (eff.get(a["id"], 0), pool.index(a["id"]))
        cand = sorted(pool_healthy, key=key)[0]
        why = "활성 풀 가용 백업 중 부하 최소"
        if cand["id"] == own_id:
            why = "지정 백업(활성 풀)"
        return cand, why, note

    return None, "활성 풀에 가용 백업 없음", note


def evaluate(scan: dict, *, pool: list[str] | None = None, min_minutes: int = DEFAULT_MIN_MINUTES,
             allow_own_backup: bool = False, now: datetime | None = None,
             scan_age_warn_min: int = DEFAULT_SCAN_AGE_WARN_MIN) -> dict:
    pool = pool or list(DEFAULT_POOL)
    agents = [a for a in scan.get("agents", []) if a.get("id")]
    scan_at = parse_time(scan.get("at"))
    now_t = now or datetime.now(KST)

    eff: dict[str, float] = {}
    for a in agents:
        try:
            eff[a["id"]] = float(a.get("load") or 0)
        except (TypeError, ValueError):
            eff[a["id"]] = 0.0

    blocked = [a for a in agents if is_blocked(a, min_minutes)]
    blocked_sorted = sorted(blocked, key=lambda a: -lane_minutes(a))

    lanes: list[dict] = []
    routing: list[dict] = []
    for a in agents:
        st = a.get("stalled")
        status = "healthy"
        if is_blocked(a, min_minutes):
            status = "blocked"
        elif a.get("out") is True or int(a.get("server_blocked") or 0) > 0:
            status = "unavailable"
        elif isinstance(st, dict) and st:
            status = "stalled_under_threshold"
        late_min = 0
        try:
            late_min = int(a.get("late_min") or 0)
        except (TypeError, ValueError):
            late_min = 0
        advisory = status != "blocked" and late_min >= min_minutes
        lanes.append({
            "id": a["id"], "name": a.get("name"), "status": status,
            "stalled": st, "stalled_min": lane_minutes(a) if isinstance(st, dict) else 0,
            "load": a.get("load"), "wake": a.get("wake"), "last_check_at": a.get("last_check_at"),
            "backup_field": a.get("backup") or None, "late_min": late_min,
            "advisory_late": advisory,
        })

    for lane in blocked_sorted:
        dest, why, note = pick_backup(lane, agents, pool, eff, min_minutes, allow_own_backup)
        row = {
            "from": lane["id"], "from_name": lane.get("name"),
            "stalled_min": lane_minutes(lane),
            "stalled_reason": (lane.get("stalled") or {}).get("reason"),
            "stalled_text": (lane.get("stalled") or {}).get("text"),
            "backup_field": lane.get("backup") or None,
            "action": "REROUTE" if dest else "HOLD",
            "to": dest["id"] if dest else None, "to_name": dest.get("name") if dest else None,
            "why": why, "note": note,
        }
        routing.append(row)
        if dest:
            eff[dest["id"]] = eff.get(dest["id"], 0.0) + 1

    pool_health = []
    by_id = {a["id"]: a for a in agents}
    for pid in pool:
        a = by_id.get(pid)
        if not a:
            pool_health.append({"id": pid, "present": False, "usable": False})
            continue
        pool_health.append({
            "id": pid, "name": a.get("name"), "present": True,
            "usable": not unavailable(a, min_minutes) and not is_blocked(a, min_minutes),
            "load": a.get("load"), "stalled_min": lane_minutes(a) if a.get("stalled") else 0,
            "effective_load_after_routing": eff.get(pid),
        })

    age_min = None
    scan_stale = False
    if scan_at:
        age_min = round((now_t - scan_at).total_seconds() / 60.0, 1)
        scan_stale = age_min > scan_age_warn_min

    holds = [r for r in routing if r["action"] == "HOLD"]
    return {
        "ok": True,
        "evaluated_at": now_t.isoformat(timespec="seconds"),
        "scan_at": scan.get("at"),
        "scan_file_at": scan.get("_path"),
        "scan_age_min": age_min,
        "scan_stale": scan_stale,
        "scan_stale_warn_min": scan_age_warn_min,
        "threshold_min": min_minutes,
        "pool": pool,
        "allow_own_backup": allow_own_backup,
        "rules": RULE_TEXT,
        "summary": {
            "agents": len(agents),
            "blocked": len(blocked),
            "rerouted": len(routing) - len(holds),
            "holds": len(holds),
            "advisory_late": sum(1 for l in lanes if l["advisory_late"]),
        },
        "pool_health": pool_health,
        "routing": routing,
        "advisory": [
            {"id": l["id"], "name": l["name"], "late_min": l["late_min"],
             "note": "stalled 표시는 없으나 미확인 누적 시간이 기준을 넘음 — 참고"}
            for l in lanes if l["advisory_late"]
        ],
        "lanes": lanes,
        "exit_code": 3 if holds else (2 if blocked else 0),
    }


def fmt_report(rep: dict) -> str:
    lines: list[str] = []
    lines.append(f"🛡️ stalled 가드 — 기준 {rep['version'] if 'version' in rep else '2026-12-26'} · "
                 f"스캔 {rep['scan_at']} · 기준 {rep['threshold_min']}분 · 풀 {'/'.join(rep['pool'])}")
    if rep["scan_stale"]:
        lines.append(f"⚠ 스캔이 {rep['scan_age_min']}분 지났다(stale) — 실제 배분 전 최신 스냅샷으로 다시 실행.")
    s = rep["summary"]
    lines.append(f"차단 {s['blocked']} · 우회 {s['rerouted']} · 보류 {s['holds']} · 참고(late) {s['advisory_late']}")
    lines.append("")
    lines.append("백업 가능(활성 풀): " + ", ".join(
        f"{p['id']}({'OK' if p['usable'] else '사용불가'}, load {p['load']})" for p in rep["pool_health"]))
    lines.append("")
    if rep["routing"]:
        lines.append("차단 → 우회")
        for r in rep["routing"]:
            arrow = f"→ {r['to']} ({r['why']})" if r["to"] else "→ HOLD (가용 백업 없음 · 총괄 수동 배분)"
            note = f" [{r['note']}]" if r.get("note") else ""
            lines.append(f"  - {r['from']} ({r['from_name']}) stalled {r['stalled_min']}분 "
                         f"[{r['stalled_reason']}] {arrow}{note}")
    else:
        lines.append("차단된 레인 없음 ✅")
    if rep["advisory"]:
        lines.append("")
        lines.append("참고(차단 아님 · late 누적):")
        for a in rep["advisory"]:
            lines.append(f"  - {a['id']} ({a['name']}) late {a['late_min']}분 — {a['note']}")
    return "\n".join(lines)


def cmd_report(args) -> int:
    scan_path = Path(args.scan) if args.scan else find_latest_scan()
    scan = load_scan(scan_path)
    scan["_path"] = str(scan_path)
    rep = evaluate(scan, pool=[x.strip() for x in args.pool.split(",") if x.strip()],
                   min_minutes=args.min_minutes, allow_own_backup=args.allow_own_backup,
                   now=parse_time(args.now) if args.now else None,
                   scan_age_warn_min=args.scan_age_warn_min)
    if args.json:
        print(json.dumps(rep, ensure_ascii=False, indent=2))
    else:
        print(fmt_report(rep))
    return rep["exit_code"]


def cmd_decide(args) -> int:
    scan_path = Path(args.scan) if args.scan else find_latest_scan()
    scan = load_scan(scan_path)
    scan["_path"] = str(scan_path)
    rep = evaluate(scan, pool=[x.strip() for x in args.pool.split(",") if x.strip()],
                   min_minutes=args.min_minutes, allow_own_backup=args.allow_own_backup,
                   now=parse_time(args.now) if args.now else None,
                   scan_age_warn_min=args.scan_age_warn_min)
    target = args.agent
    by_id = {a["id"]: a for a in scan.get("agents", [])}
    if target not in by_id:
        out = {"target": target, "allow": False, "action": "UNKNOWN", "reason": "명부에 없는 비서 id"}
        print(json.dumps(out, ensure_ascii=False, indent=2) if args.json else f"UNKNOWN: {target} — {out['reason']}")
        return 1
    a = by_id[target]
    if not is_blocked(a, args.min_minutes):
        note = ""
        if a.get("out") is True or int(a.get("server_blocked") or 0) > 0:
            note = " (단, out/server_blocked 라 배분 전 확인 필요)"
        out = {"target": target, "allow": True, "action": "ALLOW", "reason": f"stalled {lane_minutes(a)}분 < {args.min_minutes}분{note}"}
        print(json.dumps(out, ensure_ascii=False, indent=2)) if args.json else print(
            f"ALLOW ✅ {target}: {out['reason']}")
        return 0
    row = next((r for r in rep["routing"] if r["from"] == target), None)
    if row and row["to"]:
        out = {"target": target, "allow": False, "action": "REROUTE", "reroute_to": row["to"],
               "reason": f"stalled {row['stalled_min']}분 [{row['stalled_reason']}] → {row['to']} ({row['why']})"}
        print(json.dumps(out, ensure_ascii=False, indent=2)) if args.json else print(
            f"REROUTE ↩ {target}는 stalled {row['stalled_min']}분 → {row['to']} 로 넘긴다 ({row['why']})")
        return 2
    out = {"target": target, "allow": False, "action": "HOLD", "reroute_to": None,
           "reason": f"stalled {lane_minutes(a)}분 · 가용 활성 백업 없음 → 총괄(pi1) 수동 배분"}
    print(json.dumps(out, ensure_ascii=False, indent=2)) if args.json else print(f"HOLD ⏸ {target}: {out['reason']}")
    return 3


def main() -> int:
    ap = argparse.ArgumentParser(description="비서실 stalled 60분 초과 레인 차단·활성 백업 우회 가드")
    ap.add_argument("--scan", default=None, help="queue_brief 스냅샷 JSON (기본: 최신 scan_*_brief.json)")
    ap.add_argument("--min-minutes", type=int, default=DEFAULT_MIN_MINUTES)
    ap.add_argument("--pool", default=",".join(DEFAULT_POOL))
    ap.add_argument("--allow-own-backup", action="store_true")
    ap.add_argument("--scan-age-warn-min", type=int, default=DEFAULT_SCAN_AGE_WARN_MIN)
    ap.add_argument("--now", default=None, help="기준 시각 ISO (기본: 실제 지금)")
    ap.add_argument("--json", action="store_true")
    sub = ap.add_subparsers(dest="cmd")
    p_dec = sub.add_parser("decide", help="이 비서에게 새 오더를 보내도 되는지")
    p_dec.add_argument("agent")
    # 하위 명령 뒤에도 같은 옵션을 쓸 수 있게 (SUPPRESS: 안 주면 위 기본값 유지)
    p_dec.add_argument("--scan", default=argparse.SUPPRESS)
    p_dec.add_argument("--min-minutes", type=int, default=argparse.SUPPRESS)
    p_dec.add_argument("--pool", default=argparse.SUPPRESS)
    p_dec.add_argument("--allow-own-backup", action="store_true", default=argparse.SUPPRESS)
    p_dec.add_argument("--scan-age-warn-min", type=int, default=argparse.SUPPRESS)
    p_dec.add_argument("--now", default=argparse.SUPPRESS)
    p_dec.add_argument("--json", action="store_true", default=argparse.SUPPRESS)
    args = ap.parse_args()
    try:
        if args.cmd == "decide":
            return cmd_decide(args)
        return cmd_report(args)
    except Exception as e:  # noqa: BLE001
        print(f"ERROR: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
