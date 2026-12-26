#!/usr/bin/env python3
"""주간 성과 → 다음 주 기획 폐루프 집계 초안 (2026-12-26, 비서실 구조 개선 ②).

매주 월요일 한 표로 묶는 표준 리포트를 만든다. 초안·읽기 전용 집계만 한다(발행·예약 안 함).

입력 (전부 선택 — 없으면 '확인 안 됨/연결 안 됨'으로 표시)
  --analytics  content-hub analytics-collect 보고서 JSON(`report-YYYY-MM-DD.json`, rows[]) 또는
               Analytics_Daily 시트 덤프( [ {..컬럼..} ] 또는 {values:[[헤더],[행..]]} )
               컬럼: brand, content_id, external_id, source, channel, collected_date,
                     views, reach, likes, comments, shares, saves, score, revenue_krw, revenue_source
  --funnel     플래너북 유입 JSON: go_clicks{total,by_source}, signups, signup_rate_pct,
               milestones{ms_sample_start,ms_first_customer,ms_first_contract},
               inquiries{support_mail,instagram_dm,threads,other}
  --coupang    쿠팡 파트너스(추적코드 AF6983630) 대시보드 내보내기 CSV/JSON
               컬럼: date, item, channel, clicks, orders, commission_krw
  --formats    포맷 라벨 매핑 JSON: {"<content_id 또는 external_id>": "플래너북 고퀄 릴스"}
  --week       2026-12-21:2026-12-27 (월~일, KST)  [기본: 지난주 월~일]
  --min-posts  포맷 판정 최소 게시물 수 (기본 2)
  --out        리포트 md 출력 경로 (기본: stdout)

사용
  python3 work/ai-office-upgrade-20261226/weekly_loop.py --week 2026-12-21:2026-12-27 \
      --analytics tools/analytics/out/report-2026-12-28.json \
      --funnel work/ai-office-upgrade-20261226/funnel_2026-12-27.json \
      --coupang exports/coupang_partners_2026-12-27.csv --out weekly_report_2026-12-27.md
  python3 work/ai-office-upgrade-20261226/weekly_loop.py --demo --out work/ai-office-upgrade-20261226/weekly_loop_sample_report.md
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import statistics
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

KST = "Asia/Seoul"
UNKNOWN = "확인 안 됨"
NOT_CONNECTED = "연결 안 됨"


def parse_week(s: str | None) -> tuple[date, date]:
    if s:
        a, _, b = s.partition(":")
        return date.fromisoformat(a.strip()), date.fromisoformat(b.strip())
    today = date.today()
    monday = today - timedelta(days=today.weekday() + 7)
    return monday, monday + timedelta(days=6)


def num(v) -> float:
    if v in (None, ""):
        return 0.0
    try:
        return float(str(v).replace(",", ""))
    except ValueError:
        return 0.0


def load_analytics(path: str | None) -> list[dict]:
    if not path:
        return []
    p = Path(path)
    if not p.is_absolute():
        cand = Path.cwd() / p
        p = cand if cand.exists() else p
    d = json.loads(p.read_text(encoding="utf-8"))
    if isinstance(d, dict) and "rows" in d:
        return list(d["rows"])
    if isinstance(d, dict) and "values" in d:
        vals = d["values"]
        if not vals:
            return []
        hdr = [str(h) for h in vals[0]]
        return [dict(zip(hdr, r)) for r in vals[1:]]
    if isinstance(d, list):
        if d and isinstance(d[0], list):
            hdr = [str(h) for h in d[0]]
            return [dict(zip(hdr, r)) for r in d[1:]]
        return d
    raise ValueError(f"analytics 형식을 모른다: {path}")


def row_date(r: dict) -> str:
    v = str(r.get("collected_date") or r.get("collected_at") or "")
    return v[:10]


def pick_latest(rows: list[dict], start: date, end: date) -> dict[tuple, dict]:
    """(source, channel, external_id) 마다 기간 안 마지막 수집 행 하나."""
    latest: dict[tuple, dict] = {}
    for r in rows:
        ds = row_date(r)
        if not ds:
            continue
        try:
            d = date.fromisoformat(ds)
        except ValueError:
            continue
        if not (start <= d <= end):
            continue
        key = (r.get("source", ""), r.get("channel", ""), str(r.get("external_id") or r.get("content_id") or ""))
        cur = latest.get(key)
        if cur is None or ds >= row_date(cur):
            latest[key] = r
    return latest


def aggregate_formats(latest: dict[tuple, dict], formats: dict[str, str]) -> list[dict]:
    groups: dict[str, list[dict]] = defaultdict(list)
    for (source, channel, ext), r in latest.items():
        label = formats.get(str(r.get("content_id") or "")) or formats.get(ext) \
            or f"{source}:{channel}"
        groups[label].append(r)
    out = []
    for label, rs in groups.items():
        views = [num(r.get("views")) for r in rs]
        eng = [num(r.get("likes")) + num(r.get("comments")) + num(r.get("shares")) + num(r.get("saves")) for r in rs]
        er = [e / v for e, v in zip(eng, views) if v > 0]
        scores = [num(r.get("score")) for r in rs]
        out.append({
            "format": label,
            "posts": len(rs),
            "views_sum": int(sum(views)),
            "views_median": int(statistics.median(views)) if views else 0,
            "eng_rate_avg": round(sum(er) / len(er), 4) if er else None,
            "saves": int(sum(num(r.get("saves")) for r in rs)),
            "shares": int(sum(num(r.get("shares")) for r in rs)),
            "score_avg": round(sum(scores) / len(scores), 1) if scores else 0.0,
            "revenue_krw": int(sum(num(r.get("revenue_krw")) for r in rs if r.get("revenue_source") in ("ypp", "confirmed"))),
        })
    return sorted(out, key=lambda x: (x["score_avg"], x["views_median"]), reverse=True)


def classify(formats: list[dict], min_posts: int) -> dict:
    judged = [f for f in formats if f["posts"] >= min_posts]
    small = [f for f in formats if f["posts"] < min_posts]
    if not judged:
        return {"top": [], "bottom": [], "keep": [], "small": small}
    n = len(judged)
    k = max(1, math.ceil(n * 0.2)) if n >= 2 else 0
    if n == 1:
        return {"top": judged[:1], "bottom": [], "keep": [], "small": small}
    top = judged[:k]
    bottom = judged[-k:]
    keep = judged[k:n - k]
    return {"top": top, "bottom": bottom, "keep": keep, "small": small}


def fmt_pct(v) -> str:
    if v is None:
        return UNKNOWN
    return f"{v * 100:.2f}%"


def load_funnel(path: str | None) -> dict:
    if not path:
        return {}
    p = Path(path)
    if not p.is_absolute():
        cand = Path.cwd() / p
        p = cand if cand.exists() else p
    return json.loads(p.read_text(encoding="utf-8"))


def load_coupang(path: str | None) -> list[dict]:
    if not path:
        return []
    p = Path(path)
    if not p.is_absolute():
        cand = Path.cwd() / p
        p = cand if cand.exists() else p
    text = p.read_text(encoding="utf-8-sig")
    if p.suffix.lower() == ".json":
        d = json.loads(text)
        return d if isinstance(d, list) else d.get("rows", [])
    return list(csv.DictReader(io.StringIO(text)))


def build_report(*, start: date, end: date, formats: list[dict], cls: dict, funnel: dict,
                 coupang: list[dict], min_posts: int, analytics_ok: bool, notes: list[str]) -> str:
    L: list[str] = []
    L.append(f"# 주간 성과 → 다음 주 기획 루프 · {start.isoformat()} ~ {end.isoformat()} (월~일, KST)")
    L.append("")
    L.append("> 자동 집계 초안 · 실제 수집값만 · 발행/예약은 레이 님 승인 뒤 `muse`/`muse2` 담당.")
    L.append("")

    # ① 결론
    L.append("## ① 이번 주 결론 (자동)")
    if not analytics_ok:
        L.append(f"- 자동 수집 성과 데이터: {NOT_CONNECTED} — analytics-collect 보고서 또는 Analytics_Daily 덤프를 넣어 주세요.")
    else:
        tops = ", ".join(f["format"] for f in cls["top"]) or "없음(판정 가능 포맷 부족)"
        bots = ", ".join(f["format"] for f in cls["bottom"]) or "없음"
        L.append(f"- **복제 후보(상위 20%)**: {tops} → 다음 주 대본·릴스 2건 배정 (`muse`·`muse2`)")
        L.append(f"- **컷 검토(하위 20%)**: {bots} → 2주 휴지 또는 포맷 폐기")
        L.append(f"- 판정 기준: 최근 수집 행 기준(포맷별 최소 {min_posts}편 이상) · 점수(0~100) → 중위 조회 → 반응")
    L.append("")

    # ② 포맷 표
    L.append("## ② 포맷별 성과 (Analytics_Daily 최신 행)")
    if formats:
        L.append("")
        L.append("| 포맷 | 편수 | 조회 합 | 조회 중위 | 반응률 | 저장 | 공유 | 점수 | 수익(원) | 판정 |")
        L.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|---|")
        top_ids = {id(f) for f in cls["top"]}
        bot_ids = {id(f) for f in cls["bottom"]}
        small_ids = {id(f) for f in cls["small"]}
        for f in formats:
            if id(f) in top_ids:
                verdict = "복제 후보"
            elif id(f) in bot_ids:
                verdict = "컷 검토"
            elif id(f) in small_ids:
                verdict = f"표본 부족(<{min_posts})"
            else:
                verdict = "유지"
            L.append(f"| {f['format']} | {f['posts']} | {f['views_sum']:,} | {f['views_median']:,} | "
                     f"{fmt_pct(f['eng_rate_avg'])} | {f['saves']:,} | {f['shares']:,} | {f['score_avg']} | "
                     f"{f['revenue_krw']:,} | {verdict} |")
    else:
        L.append("")
        L.append(f"- 유튜브·인스타 자동 수집 행 없음: {NOT_CONNECTED}")
    L.append("")

    # ③ 플래너북 유입·문의
    L.append("## ③ 플래너북 유입 · 문의")
    if funnel:
        gc = funnel.get("go_clicks") or {}
        by = gc.get("by_source") or {}
        bys = ", ".join(f"{k} {v}" for k, v in by.items()) if by else "출처별 값 없음"
        L.append("")
        L.append("| 지표 | 이번 주 | 출처 |")
        L.append("|---|---:|---|")
        L.append(f"| `/go/` 클릭 합 | {gc.get('total', UNKNOWN)} | 판매자 앱 `#/funnel` · funnel_events |")
        L.append(f"| 출처별 클릭 | {bys} | 같음 |")
        L.append(f"| 신규 가입 | {funnel.get('signups', UNKNOWN)} | 어드민 가입자 · 가입 완료 |")
        L.append(f"| 링크→가입 전환율 | {funnel.get('signup_rate_pct', UNKNOWN)} | 자동 귀속 미구현(링크 클릭만 셈) — 참고값 |")
        ms = funnel.get("milestones") or {}
        L.append(f"| 첫 주 이정표 | 샘플 시작 {ms.get('ms_sample_start', UNKNOWN)} · 첫 고객 {ms.get('ms_first_customer', UNKNOWN)} · 첫 계약 {ms.get('ms_first_contract', UNKNOWN)} | funnel_events(횟수) |")
        iq = funnel.get("inquiries") or {}
        L.append(f"| 문의 | support@ 메일 {iq.get('support_mail', UNKNOWN)} · 인스타 DM {iq.get('instagram_dm', UNKNOWN)} · 스레드 {iq.get('threads', UNKNOWN)} · 기타 {iq.get('other', UNKNOWN)} | 메일·DM 수동 집계 |")
    else:
        L.append("")
        L.append(f"- 플래너북 유입 입력 없음: {NOT_CONNECTED} (`--funnel` JSON을 넣으면 채워진다)")
        L.append("- 소스: 판매자 앱 `#/funnel`(최근 7·30·90일 출처별 `/go/` 클릭) · 어드민 가입자 · `funnel_events` 이정표 3종(`ms_sample_start`·`ms_first_customer`·`ms_first_contract`) · `support@plannerbook.kr` 메일.")  # 공개 저장소 privacy-guard: allow (공개 문의 메일)
    L.append("")

    # ④ 쿠팡 파트너스
    L.append("## ④ 쿠팡 파트너스 (`AF6983630`)")
    if coupang:
        tot_c = sum(num(r.get("clicks")) for r in coupang)
        tot_o = sum(num(r.get("orders")) for r in coupang)
        tot_k = sum(num(r.get("commission_krw")) for r in coupang)
        by_ch: dict[str, dict] = defaultdict(lambda: {"clicks": 0.0, "orders": 0.0, "commission_krw": 0.0})
        for r in coupang:
            ch = (r.get("channel") or "미상")
            by_ch[ch]["clicks"] += num(r.get("clicks"))
            by_ch[ch]["orders"] += num(r.get("orders"))
            by_ch[ch]["commission_krw"] += num(r.get("commission_krw"))
        L.append("")
        L.append("| 채널 | 클릭 | 주문 | 수수료(원) |")
        L.append("|---|---:|---:|---:|")
        for ch, v in sorted(by_ch.items(), key=lambda kv: -kv[1]["clicks"]):
            L.append(f"| {ch} | {int(v['clicks']):,} | {int(v['orders']):,} | {int(v['commission_krw']):,} |")
        L.append(f"| **합계** | **{int(tot_c):,}** | **{int(tot_o):,}** | **{int(tot_k):,}** |")
    else:
        L.append("")
        L.append(f"- 쿠팡 파트너스 입력 없음: {NOT_CONNECTED} — 대시보드 내보내기(CSV)를 `--coupang`으로 넣는다.")
    L.append("")

    # ⑤ 다음 주 결정
    L.append("## ⑤ 다음 주 결정 (제안 — 발행은 레이 님 승인 뒤)")
    if cls["top"]:
        L.append(f"1. 상위 포맷 **{cls['top'][0]['format']}** 그대로 복제: 다음 주 대본 2건(월·목) → `muse`/`muse2`")
    else:
        L.append("1. 상위 포맷 없음 → 다음 주는 기존 1순위 포맷 유지(판정 데이터 축적)")
    if cls["bottom"]:
        L.append(f"2. 하위 포맷 **{cls['bottom'][0]['format']}** 2주 휴지·컷 검토 (댓글·저장 반응이 다음 주에도 바닥이면 폐기)")
    else:
        L.append("2. 하위 포맷 없음(판정 가능 포맷 부족)")
    L.append("3. 플래너북 유입: `/go/` 클릭 상위 출처 1곳에 다음 주 콘텐츠 1건 집중(출처 값이 있을 때)")
    L.append("4. 금지 규칙 재확인: 금지 문구 0건 · AI 표시 문구 유지 · 승인 전 예약·발행 금지")
    L.append("")

    # ⑥ 데이터 품질
    L.append("## ⑥ 데이터 품질·비고")
    L.append("- 자동 수집: 유튜브 Data API(조회·좋아요·댓글·구독자) / 인스타 Graph(조회·도달·저장·공유) · GitHub Actions `analytics-collect` 06:10 KST.")
    L.append("- 수동: 네이버 블로그·클립·당근 통계(공개 API 없음) · 판매자 앱 `#/funnel` · 어드민 가입자 · `support@` 메일 · 쿠팡 파트너스 대시보드.")
    L.append("- 확인 못 한 값은 지어내지 않고 '확인 안 됨'으로 둔다. `revenue_source`가 `ypp`·`confirmed`인 금액만 수익으로 센다.")
    for n in notes:
        L.append(f"- {n}")
    L.append("")
    return "\n".join(L)


SAMPLE = {
    "week": "2026-12-21:2026-12-27",
    "analytics_rows": [
        # (샘플 값 — 실제 수치 아님, 형식 검증용)
        {"source": "instagram", "channel": "reels", "external_id": "S1", "content_id": "c1", "collected_date": "2026-12-24",
         "views": 4200, "likes": 120, "comments": 8, "shares": 22, "saves": 41, "score": 74, "revenue_krw": 0, "revenue_source": ""},
        {"source": "instagram", "channel": "reels", "external_id": "S2", "content_id": "c2", "collected_date": "2026-12-26",
         "views": 5100, "likes": 160, "comments": 10, "shares": 30, "saves": 52, "score": 81, "revenue_krw": 0, "revenue_source": ""},
        {"source": "youtube", "channel": "shorts", "external_id": "Y1", "content_id": "c3", "collected_date": "2026-12-24",
         "views": 1200, "likes": 30, "comments": 2, "shares": 4, "saves": 0, "score": 52, "revenue_krw": 0, "revenue_source": ""},
        {"source": "youtube", "channel": "shorts", "external_id": "Y2", "content_id": "c4", "collected_date": "2026-12-25",
         "views": 900, "likes": 18, "comments": 1, "shares": 2, "saves": 0, "score": 44, "revenue_krw": 0, "revenue_source": ""},
    ],
    "formats_map": {"c1": "플래너북 고퀄 릴스(샘플)", "c2": "플래너북 고퀄 릴스(샘플)", "c3": "쿠팡 쇼핑 숏폼(샘플)", "c4": "쿠팡 쇼핑 숏폼(샘플)"},
    "funnel": {
        "go_clicks": {"total": 37, "by_source": {"reels": 20, "shorts": 12, "blog": 5}},
        "signups": 2, "signup_rate_pct": "확인 안 됨",
        "milestones": {"ms_sample_start": 2, "ms_first_customer": 1, "ms_first_contract": 0},
        "inquiries": {"support_mail": 1, "instagram_dm": 0, "threads": 0, "other": 0},
    },
    "coupang": [
        {"date": "2026-12-22", "item": "샘플상품A", "channel": "instagram", "clicks": 12, "orders": 1, "commission_krw": 320},
        {"date": "2026-12-24", "item": "샘플상품B", "channel": "youtube", "clicks": 9, "orders": 0, "commission_krw": 0},
    ],
}


def main() -> int:
    ap = argparse.ArgumentParser(description="주간 성과 → 다음 주 기획 폐루프 집계 초안")
    ap.add_argument("--analytics", default=None, help="analytics-collect report JSON 또는 Analytics_Daily 덤프")
    ap.add_argument("--funnel", default=None, help="플래너북 유입 JSON")
    ap.add_argument("--coupang", default=None, help="쿠팡 파트너스 CSV/JSON")
    ap.add_argument("--formats", default=None, help="포맷 라벨 매핑 JSON")
    ap.add_argument("--week", default=None, help="YYYY-MM-DD:YYYY-MM-DD (월~일)")
    ap.add_argument("--min-posts", type=int, default=2)
    ap.add_argument("--out", default=None, help="리포트 md 출력 경로")
    ap.add_argument("--demo", action="store_true", help="샘플 데이터(실제 수치 아님)로 형식 검증")
    args = ap.parse_args()

    notes: list[str] = []
    try:
        if args.demo:
            start_s, end_s = SAMPLE["week"].split(":")
            start, end = date.fromisoformat(start_s), date.fromisoformat(end_s)
            rows, funnel, coupang = SAMPLE["analytics_rows"], SAMPLE["funnel"], SAMPLE["coupang"]
            formats_map = SAMPLE["formats_map"]
            notes.append("**샘플 데이터로 만든 형식 검증용 리포트 — 실제 수치 아님.**")
        else:
            start, end = parse_week(args.week)
            rows = load_analytics(args.analytics)
            funnel = load_funnel(args.funnel)
            coupang = load_coupang(args.coupang)
            formats_map = {}
            if args.formats:
                fp = Path(args.formats)
                if not fp.is_absolute() and (Path.cwd() / fp).exists():
                    fp = Path.cwd() / fp
                formats_map = json.loads(fp.read_text(encoding="utf-8"))

        latest = pick_latest(rows, start, end) if rows else {}
        formats = aggregate_formats(latest, formats_map) if latest else []
        cls = classify(formats, args.min_posts)
        report = build_report(start=start, end=end, formats=formats, cls=cls, funnel=funnel,
                              coupang=coupang, min_posts=args.min_posts,
                              analytics_ok=bool(formats), notes=notes)
        if args.out:
            outp = Path(args.out)
            if not outp.is_absolute():
                outp = Path.cwd() / outp
            outp.parent.mkdir(parents=True, exist_ok=True)
            outp.write_text(report + "\n", encoding="utf-8")
            print(f"[OK] report written: {outp} ({len(report)} chars)")
            if args.demo:
                print("[SAMPLE]샘플 데이터 기반 — 실제 수치 아님")
        else:
            print(report)
        return 0
    except Exception as e:  # noqa: BLE001
        print(f"ERROR: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
