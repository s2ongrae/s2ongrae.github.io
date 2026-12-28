/* v3_core.js — 스마트스토어 대시보드 v3 계산 코어 (브라우저·노드 공용)
 * ─────────────────────────────────────────────────────────────
 * 이 파일 하나가 v3의 모든 판정을 낸다: 데모 픽스처 시간 정렬, 발송기한 SLA, 반품률,
 * 6대 위젯, 4대 세무 게이지, KPI, 클레임 미리보기, 주문 파이프라인 집계,
 * 그리고 채널 정리(사입·번개 프로상점) 순익·감가·경보.
 * 브라우저는 <script src="v3_core.js"> 로, 노드는 agent/kpi_rollup.js 가 require 한다.
 * 그래서 화면과 테스트가 같은 숫자를 본다(두 벌 계산 금지).
 *
 * 규칙: 값을 지어내지 않는다 — 모르면 null, 0이면 0. 기준값·문구는 설계서 v3.0 §4-7~4-9.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.V3Core = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TRACK = { DOMESTIC: 'DOMESTIC', GLOBAL: 'GLOBAL' };
  var STAGE = { NEW: 'NEW', ORDER_WAIT: 'ORDER_WAIT', DISPATCH_WAIT: 'DISPATCH_WAIT', IN_TRANSIT: 'IN_TRANSIT', CONFIRMED: 'CONFIRMED' };
  var STAGE_LABEL = { NEW: '신규', ORDER_WAIT: '발주대기', DISPATCH_WAIT: '발송대기', IN_TRANSIT: '배송중', CONFIRMED: '구매확정' };

  /** 4대 게이지 기준값(원) — 설계서 §4-8 정본 */
  var GAUGE_BASE = {
    VAT_FREE: { baseKrw: 48000000, label: '부가세 납부면제', warnPct: 80, dangerPct: 95, note: '간이과세 부가세 납부면제 상한' },
    SIMPLE_TAX: { baseKrw: 104000000, label: '간이과세 유지', warnPct: 80, dangerPct: 95, note: '간이→일반과세 전환 매출 절벽' },
    NHIS: { baseKrw: 16530000, label: '건보료 추가부과', warnPct: 85, dangerPct: 100, note: '보수외소득 2,000만 초과 시작선(근로소득금액 2,779.8만 반영)' },
    INCOME_TAX: { baseKrw: 21010000, label: '종합소득세 24% 구간', warnPct: 90, dangerPct: 100, note: '24% + 지방세 2.4% = 26.4%' },
  };

  var RETURN_RATE = { warnPct: 3.5, dangerPct: 6.0 };
  var KPI_LIMITS = { cvrGoodPct: 2.0, cvrWarnPct: 1.0, aovGoodKrw: 15000, aovWarnKrw: 10000, marginGoodPct: 15, marginWarnPct: 8 };

  function num(v, d) {
    var n = Number(v);
    return isFinite(n) ? n : (d === undefined ? null : d);
  }
  /** null·''·숫자 아님 → null. num() 은 null 을 0 으로 읽으므로 '모름'을 가려야 할 때 쓴다 */
  function val(v) { return v === null || v === undefined || v === '' ? null : num(v, null); }
  function round0(n) { return Math.round(num(n, 0)); }
  /** % 소수 2자리 — 자른다(내림). 84.997% → 84.99% (설계서 경계값 표기와 같게) */
  function trunc2(n) { return Math.floor(num(n, 0) * 100) / 100; }
  function pctOf(part, whole) {
    var p = num(part);
    var w = num(whole);
    if (p == null || w == null || w <= 0) return null;
    return trunc2((p / w) * 100);
  }
  function cvrOf(uv, orders) {
    var p = pctOf(orders, uv);
    return p == null ? null : Math.round(p * 10) / 10;
  }
  function dayKey(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function isoMinusMinutes(nowMs, minutes) { return new Date(nowMs - minutes * 60000).toISOString(); }
  function dateMinusDays(nowMs, days) {
    var d = new Date(nowMs - days * 86400000);
    return dayKey(d.getTime());
  }

  /** 발송기한 SLA — 여유 24시간 초과=D-2(정상), 24시간 이내=D-1(주의), 지남=D-0(위험) */
  function dispatchSla(dueAt, nowMs) {
    var due = Date.parse(dueAt);
    var now = num(nowMs, Date.now());
    if (!isFinite(due)) return { level: 'UNKNOWN', hoursLeft: null, label: '기한 미확인', code: 'UNKNOWN' };
    var h = (due - now) / 3600000;
    var level = h > 24 ? 'GOOD' : h > 0 ? 'WARN' : 'CRIT';
    var code = h > 24 ? 'D2' : h > 0 ? 'D1' : 'D0';
    var hoursLeft = Math.round(h * 100) / 100;
    var label = h > 24 ? 'D-2 여유' : h > 0 ? 'D-1 ' + Math.floor(h) + 'h' + String(Math.floor((h % 1) * 60)).padStart(2, '0') + 'm' : 'D-0 기한 지남';
    return { level: level, hoursLeft: hoursLeft, label: label, code: code };
  }

  /** 30일 반품률 — 3.5% 이하 정상, 3.5~6.0% 주의, 6.0% 초과 위험 */
  function returnRateLevel(pct) {
    if (pct === null || pct === undefined || pct === '') return 'UNKNOWN';
    var p = num(pct);
    if (p == null) return 'UNKNOWN';
    if (p > RETURN_RATE.dangerPct) return 'CRIT';
    if (p > RETURN_RATE.warnPct) return 'WARN';
    return 'GOOD';
  }

  /** 세무·건보 게이지 4종 */
  function gauges(annualNetProfitKrw, opts) {
    var o = opts || {};
    var cur = num(annualNetProfitKrw, 0);
    return Object.keys(GAUGE_BASE).map(function (key) {
      var g = GAUGE_BASE[key];
      var pct = trunc2((cur / g.baseKrw) * 100);
      var level = pct >= g.dangerPct ? 'CRIT' : pct >= g.warnPct ? 'WARN' : 'GOOD';
      return {
        key: key, label: g.label, baseKrw: g.baseKrw, currentKrw: cur, pct: pct, level: level,
        warnPct: g.warnPct, dangerPct: g.dangerPct, note: g.note,
        remainKrw: Math.max(0, g.baseKrw - cur),
      };
    });
  }

  /** KPI 판정 — CVR·객단가·순이익률 */
  function kpiLevel(kind, value) {
    var v = val(value);
    if (v == null) return 'UNKNOWN';
    if (kind === 'cvr') return v >= KPI_LIMITS.cvrGoodPct ? 'GOOD' : v >= KPI_LIMITS.cvrWarnPct ? 'WARN' : 'CRIT';
    if (kind === 'aov') return v >= KPI_LIMITS.aovGoodKrw ? 'GOOD' : v >= KPI_LIMITS.aovWarnKrw ? 'WARN' : 'CRIT';
    if (kind === 'margin') return v >= KPI_LIMITS.marginGoodPct ? 'GOOD' : v >= KPI_LIMITS.marginWarnPct ? 'WARN' : 'CRIT';
    return 'UNKNOWN';
  }

  /** 데모 픽스처(상대 오프셋) → 지금 시각 기준 절대 시각 */
  function materializeDemo(bundle, nowMs) {
    var now = num(nowMs, Date.now());
    var b = bundle || {};
    var orders = (b.orders || []).map(function (o) {
      var paidMs = now - num(o.paidAgoMin, 0) * 60000;
      var dueMs = now + num(o.dueInMin, 0) * 60000;
      return Object.assign({}, o, {
        domaesinOrderNo: o.stage === 'ORDER_WAIT' ? null : o.domaesinOrderNo, // 발주 전인데 도매 번호가 있는 표본이라 중복 경고가 뜬다
        paidAt: new Date(paidMs).toISOString(),
        dispatchDue: new Date(dueMs).toISOString(),
        dispatchedAt: o.dispatchedAgoMin != null ? isoMinusMinutes(now, o.dispatchedAgoMin) : null,
        collectedAt: o.collectedAgoMin != null ? isoMinusMinutes(now, o.collectedAgoMin) : null,
        deliveredAt: o.deliveredAgoMin != null ? isoMinusMinutes(now, o.deliveredAgoMin) : null,
      });
    });
    var claims = (b.claims || []).map(function (c) {
      return Object.assign({}, c, {
        requestedAt: isoMinusMinutes(now, num(c.requestedAgoMin, 0)),
        slaDueAt: new Date(now - num(c.requestedAgoMin, 0) * 60000 + num(c.slaHours, 24) * 3600000).toISOString(),
      });
    });
    var settlements = (b.settlements || []).map(function (s) {
      return Object.assign({}, s, { settleDate: dateMinusDays(now, num(s.settleAgoDays, 0)) });
    });
    var traffic = (b.traffic || []).map(function (t) {
      return Object.assign({}, t, { date: dateMinusDays(now, num(t.dayAgo, 0)) });
    }).sort(function (a, c) { return a.date < c.date ? -1 : 1; });
    return { orders: orders, claims: claims, settlements: settlements, traffic: traffic, inquiries: b.inquiries || [], candidates: b.candidates || [] };
  }

  /** 주문 파이프라인 — 5단계별 건수 */
  function pipeline(orders) {
    var out = { NEW: 0, ORDER_WAIT: 0, DISPATCH_WAIT: 0, IN_TRANSIT: 0, CONFIRMED: 0, total: 0 };
    (orders || []).forEach(function (o) {
      if (out[o.stage] != null) out[o.stage] += 1;
      out.total += 1;
    });
    out.list = Object.keys(STAGE).map(function (k) { return { stage: k, label: STAGE_LABEL[k], count: out[k] }; });
    return out;
  }

  /** 발송 추적 경고 — 발송 후 24시간이 지나도 집화 기록이 없으면 가송장 */
  function fakeTracking(orders, nowMs) {
    var now = num(nowMs, Date.now());
    return (orders || []).filter(function (o) {
      if (!o.dispatchedAt || o.collectedAt) return false;
      return now - Date.parse(o.dispatchedAt) > 24 * 3600000;
    });
  }

  /** 클레임 SLA — 요청 + slaHours 남은 시간. slaDueAt 이 비면 requestedAt + slaHours 로 계산한다(없으면 UNKNOWN) */
  function claimSla(claim, nowMs) {
    var now = num(nowMs, Date.now());
    var c = claim || {};
    var due = Date.parse(c.slaDueAt);
    if (!isFinite(due)) {
      var req = Date.parse(c.requestedAt);
      var sh = num(c.slaHours, 24);
      if (sh == null || !(sh > 0)) sh = 24;
      if (isFinite(req)) due = req + sh * 3600000;
    }
    if (!isFinite(due)) return { level: 'UNKNOWN', hoursLeft: null };
    var h = Math.round(((due - now) / 3600000) * 10) / 10;
    return { level: h < 0 ? 'CRIT' : h <= 12 ? 'WARN' : 'GOOD', hoursLeft: h };
  }

  /**
   * 반품·교환 미리보기 — agent/return_cost.js calcClaim 과 같은 규칙(테스트가 대조한다).
   * @param {{type,fault,grade,salePrice,supplyPrice,orderProfitKrw,feeKrw,options}} p
   */
  function claimPreview(p) {
    var i = p || {};
    var o = i.options || {};
    var type = String(i.type || '');
    var fault = String(i.fault || (type === 'DEFECT' ? 'SELLER' : 'BUYER'));
    var grade = String(i.grade || 'DOMESTIC_STD');
    var sale = num(i.salePrice);
    var supply = num(i.supplyPrice, 0);
    var fee = num(i.feeKrw, Math.round(sale * 0.0495));
    var profit = num(i.orderProfitKrw);
    function out(x) {
      return {
        ok: x.ok !== false, action: x.action || 'REVIEW',
        deductKrw: Math.max(0, round0(x.deductKrw)), refundCapKrw: x.refundCapKrw == null ? null : Math.max(0, round0(x.refundCapKrw)),
        netProfitDeltaKrw: x.netProfitDeltaKrw == null ? null : round0(x.netProfitDeltaKrw),
        messageKey: x.messageKey || null, reasons: x.reasons || [], blocked: !!x.blocked,
      };
    }
    if (['CHANGE_OF_MIND', 'DEFECT', 'CUSTOMS_HOLD'].indexOf(type) < 0) return out({ ok: false, action: 'REJECT', reasons: ['알 수 없는 유형'] });
    if (!(sale > 0)) return out({ ok: false, action: 'REJECT', reasons: ['판매가 없음'] });
    if (o.alreadyOrdered && type !== 'CUSTOMS_HOLD') return out({ ok: false, action: 'BLOCKED_ALREADY_ORDERED', blocked: true, reasons: ['기발주 건 — 도매 취소완료 확인 전 승인 금지'] });

    if (type === 'CUSTOMS_HOLD') {
      var disposal = num(o.disposalFeeKrw, 0);
      var capH = sale - disposal;
      if (capH <= 0) return out({ ok: true, action: 'SCRAP', deductKrw: 0, refundCapKrw: 0, netProfitDeltaKrw: 0, messageKey: 'MSG_CUSTOMS_HOLD', reasons: ['반송·폐기 실비가 결제액 이상'] });
      return out({ ok: true, action: 'PARTIAL_REFUND', deductKrw: 0, refundCapKrw: capH, netProfitDeltaKrw: -disposal, messageKey: 'MSG_CUSTOMS_HOLD', reasons: ['관세청 반송·폐기 실비 ' + disposal + '원 공제'] });
    }
    if (type === 'CHANGE_OF_MIND') {
      if (grade === 'GLOBAL') {
        var rtMin = num(o.roundTripFeeMinKrw, 15000);
        var rtMax = num(o.roundTripFeeMaxKrw, 30000);
        var rt = Math.min(rtMax, Math.max(rtMin, num(o.roundTripFeeKrw, rtMin)));
        var capG = sale - rt;
        if (capG <= 0) return out({ ok: true, action: 'REJECT', deductKrw: rt, refundCapKrw: 0, netProfitDeltaKrw: 0, messageKey: 'MSG_RETURN_SIMPLE_DOM', reasons: ['실비가 결제액 이상 — 반품 불가'] });
        return out({ ok: true, action: 'SCRAP', deductKrw: rt, refundCapKrw: capG, netProfitDeltaKrw: 0, messageKey: 'MSG_RETURN_SIMPLE_DOM', reasons: ['해외 단순변심 실비 차감'] });
      }
      var trip = (o.large || grade === 'DOMESTIC_LARGE') ? 10000 : 6000;
      return out({ ok: true, action: 'RETRIEVE', deductKrw: trip, refundCapKrw: 0, netProfitDeltaKrw: profit == null ? null : trip - 3500 - profit, messageKey: 'MSG_RETURN_SIMPLE_DOM', reasons: ['왕복 ' + trip + '원 차감'] });
    }
    var partialCap = Math.min(2500, Math.floor(sale * 0.2));
    if (grade === 'GLOBAL') {
      var freight = num(o.internationalFreightKrw, 0);
      return out({ ok: true, action: 'SCRAP', deductKrw: 0, refundCapKrw: Math.floor(sale * 0.2), netProfitDeltaKrw: -(supply + freight + fee), messageKey: 'MSG_RETURN_DEFECT', reasons: ['해외 파손 무회수 폐기'] });
    }
    if (supply < 3500) return out({ ok: true, action: 'SCRAP', deductKrw: 0, refundCapKrw: partialCap, netProfitDeltaKrw: -(supply + fee), messageKey: 'MSG_RETURN_DEFECT', reasons: ['원가 3,500원 미만 — 무회수 폐기'] });
    return out({ ok: true, action: 'RETRIEVE', deductKrw: 0, refundCapKrw: partialCap, netProfitDeltaKrw: o.wholesalerAcknowledged === true ? -supply : -(supply + 6000), messageKey: 'MSG_RETURN_DEFECT', reasons: ['회수 후 도매 청구'] });
  }

  /**
   * 홈 6대 위젯.
   * known 으로 '모르는 값'을 알려 주면 0 대신 null(화면은 —)을 준다. 시트 미연결을 '0건 · 이상 없음'으로 보이지 않게.
   * @param {{orders, claims, inquiries, products, now, customsHolds, known:{orders,claims,inquiries}}} d
   */
  function widgets(d) {
    var x = d || {};
    var now = num(x.now, Date.now());
    var orders = x.orders || [];
    var claims = x.claims || [];
    var products = x.products || [];
    var inquiries = x.inquiries || [];
    var open = orders.filter(function (o) { return o.stage !== STAGE.CONFIRMED; });
    var known = x.known || {};
    var knows = function (k) { return known[k] !== false; };

    var dispatch = dueSoonOrders(orders, now).map(function (d2) { return { id: d2.order.productOrderId, sla: d2.sla, name: d2.order.name }; });
    var orderWait = open.filter(function (o) { return o.stage === STAGE.ORDER_WAIT; });
    var slaOver = claims.filter(function (c) { return c.status === 'OPEN' && claimSla(c, now).level === 'CRIT'; });
    var unanswered = inquiries.filter(function (q) { return !q.answered; });
    var lowReviews = (x.reviews || []).filter(function (r) { return num(r.rating, 5) <= 3 && !r.replied; });
    var stock = products.filter(function (p) { return p.soldOut || (num(p.marginPct) != null && num(p.marginPct) < 0); });
    var customs = claims.filter(function (c) { return c.type === 'CUSTOMS_HOLD' && c.status === 'OPEN'; });

    var SOURCE = { dispatch: 'orders', order_wait: 'orders', claim_sla: 'claims', customs: 'claims', unanswered: 'inquiries' };
    function w(key, label, count, detail, href) {
      if (SOURCE[key] && !knows(SOURCE[key])) {
        return { key: key, label: label, count: null, level: 'UNKNOWN', detail: SOURCE[key] === 'inquiries' ? '자동 수집 전 — 톡톡에서 확인' : '시트 미연결', href: href || null };
      }
      var n = num(count, 0);
      return { key: key, label: label, count: n, level: n > 0 ? 'CRIT' : 'GOOD', detail: detail, href: href || null };
    }
    return [
      w('dispatch', '발송임박 D-0·D-1', dispatch.length, dispatch.length ? dispatch.map(function (o) { return o.name + ' ' + o.sla.label; }).slice(0, 3).join(' · ') : '기한 내 발송분 없음', '#orders'),
      w('order_wait', '도매 발주대기', orderWait.length, orderWait.length ? '원가·잔액 확인 후 21:00 배치' : '발주 대기 없음', '#orders'),
      w('claim_sla', '클레임 SLA 초과', slaOver.length, slaOver.length ? '24시간 넘긴 클레임 — 오늘 처리' : '기한 내 처리 중', '#claims'),
      w('unanswered', '미답변 문의·리뷰', unanswered.length + lowReviews.length, (unanswered.length || lowReviews.length) ? '문의 ' + unanswered.length + ' · 3점↓ ' + lowReviews.length : '미답변 없음', '#claims'),
      w('stock_risk', '품절·역마진', stock.length, stock.length ? stock.slice(0, 3).map(function (p) { return p.name; }).join(' · ') : '이상 없음', '#products'),
      w('customs', '통관보류(PCCC)', customs.length, customs.length ? '고유부호 회신 기한 확인' : '보류 0건', '#claims'),
    ];
  }

  /** 데모·실데이터 공통 요약 — 홈 KPI 3열 + 정산 */
  function summarize(d) {
    var x = d || {};
    var now = num(x.now, Date.now());
    var orders = (x.orders || []).filter(function (o) { return o.stage !== 'CANCELED'; });
    var paid = orders.filter(function (o) { return ['DISPATCH_WAIT', 'IN_TRANSIT', 'CONFIRMED'].indexOf(o.stage) >= 0; });
    var revenue = paid.reduce(function (a, o) { return a + (num(o.amount, 0) || 0); }, 0);
    var cost = paid.reduce(function (a, o) { return a + (num(o.supplyCost, 0) || 0); }, 0);
    var fee = paid.reduce(function (a, o) { return a + (num(o.fee, 0) || 0); }, 0);
    var returns = (x.claims || []).reduce(function (a, c) { return a + Math.max(0, -(num(c.netProfitDeltaKrw, 0) || 0)); }, 0);
    // 실주문은 원가·수수료를 주지 않는다 — 모르는 원가를 0 으로 치면 매출이 통째로 순익이 된다.
    var costKnown = paid.every(function (o) { return val(o.supplyCost) != null && val(o.fee) != null; });
    var net = costKnown ? revenue - cost - fee - returns : null;
    var traffic = x.traffic || [];
    var uv = traffic.length ? traffic[traffic.length - 1].uv : null;
    var uvPeriod = traffic.reduce(function (a, r) { return a + (num(r.uv, 0) || 0); }, 0);
    var paidCount = paid.length;
    var cnt = paidCount;
    return {
      revenueKrw: revenue,
      costKrw: costKnown ? cost : null,
      feeKrw: costKnown ? fee : null,
      claimLossKrw: returns,
      netProfitKrw: net,
      marginPct: revenue > 0 && net != null ? trunc2((net / revenue) * 100) : null,
      uv: uv,
      uvPeriod: uvPeriod || null,
      paidCount: cnt,
      cvrPct: uvPeriod ? cvrOf(uvPeriod, cnt) : null,
      aovKrw: cnt ? Math.round(revenue / cnt) : null,
      returnRatePct: cnt ? trunc2(((x.claims || []).length / cnt) * 100) : null,
    };
  }

  /**
   * 채널 정리·번개 프로상점 — 상수 정본은 config/myohan_policy.json 의 channels 블록.
   * 기획서(downloads/묘한살림_당근70도_번개장터_연계기획_20261121.md) §3-B·5-B~5-F.
   * 당근 70도는 사업 물량을 올리지 않으므로 상태값에 LISTED_CARROT 를 두지 않는다(§5-B).
   */
  var RESALE = {
    LOCK_UNTIL: '2026-12-31',        // 사입·재판매 0건 유지(청년창업 세액감면)
    OPENING_DATE: '2027-01-02',      // 일반과세 개업 · 번개 프로상점 전환(1/4 신고 뒤)
    CAT_RATES: { DIGITAL: 0.06, FASHION: 0.08, ETC: 0.10 },
    BUYER_SHIP_FEE_RATE: 0.035,      // 구매자가 별도 결제한 배송비의 3.5%
    MIN_LIST_PRICE_KRW: 15000,       // 이 아래는 번개 정리 부적합(스토어 묶음으로)
    DROP_AFTER_DAYS: 14,
    WRITE_OFF_AFTER_DAYS: 28,
    DROP_PCT: 15,
    STOP_LOSS_PCT: 70,
    STORE_FEE_PCT: 4.95,
    STORE_SHIP_KRW: 3000,            // 스토어 무료배송의 배송비 내재
    GRADE_RANGE: { S: [75, 80], A: [60, 65], B: [45, 55] },
    ORIGIN: { RETURN: '반품 회수', TEST_LOT: '사입 테스트', BULK_SLOW: '잔여·부진재고', PERSONAL: '개인 불용품' },
    STATUS: {
      INSPECTED_GRADE: '검수·등급 완료',
      LISTED_BUNJANG_PRO: '번개 게시중',
      PRICE_DROPPED: '감가 적용',
      SOLD_PENDING: '판매·입금 대기',
      SETTLED_LEDGERED: '정산 반영',
      WRITTEN_OFF: '처분·폐기',
    },
    LIVE: ['INSPECTED_GRADE', 'LISTED_BUNJANG_PRO', 'PRICE_DROPPED', 'SOLD_PENDING'],
    SOLD: ['SOLD_PENDING', 'SETTLED_LEDGERED'],
  };

  /** 10 또는 0.1 → 0.10. 모르는 값은 '그 외' 10% */
  function catRateOf(v) {
    var n = num(v);
    if (n == null || n <= 0) return RESALE.CAT_RATES.ETC;
    return n > 1 ? n / 100 : n;
  }

  /**
   * 번개 프로상점 순이익 (§3-C)
   *   순이익 = P − P×r − B×3.5% − S_seller − C
   * @param {{price,cogs,catRate,buyerShipKrw,sellerShipKrw}} p
   */
  function bunjangNetProfit(p) {
    var i = p || {};
    var price = num(i.price);
    var cogs = num(i.cogsKrw, 0);
    if (price == null) return null;
    var r = catRateOf(i.catRate);
    var buyerShip = num(i.buyerShipKrw, 0);
    var sellerShip = num(i.sellerShipKrw, 0);
    // 수수료는 건별로 원 단위 반올림한다(기획서 §3-C 표와 1원까지 같게).
    var catFee = round0(price * r);
    var shipFeeComm = round0(buyerShip * RESALE.BUYER_SHIP_FEE_RATE);
    return price - catFee - shipFeeComm - sellerShip - cogs;
  }

  /** 손익분기 판매가 — (C + S_seller) ÷ (1 − r) */
  function bunjangBepPrice(p) {
    var i = p || {};
    var cost = num(i.cogsKrw, 0) + num(i.sellerShipKrw, 0);
    var div = 1 - catRateOf(i.catRate);
    if (!(div > 0)) return null;
    return Math.ceil(cost / div);
  }

  /** 목표마진 판매가 — (C + S_seller) ÷ (1 − r − m) */
  function bunjangTargetPrice(p) {
    var i = p || {};
    var cost = num(i.cogsKrw, 0) + num(i.sellerShipKrw, 0);
    var m = num(i.marginPct, 20) / 100;
    var div = 1 - catRateOf(i.catRate) - m;
    if (!(div > 0)) return null;
    return Math.ceil(cost / div);
  }

  /** 같은 가격을 스토어에서 팔 때의 순익 — 수수료 4.95% + 배송비 내재 3,000 */
  function storeNetProfit(p) {
    var i = p || {};
    var price = num(i.price);
    if (price == null) return null;
    var feePct = num(i.feePct, RESALE.STORE_FEE_PCT);
    var ship = num(i.shipKrw, RESALE.STORE_SHIP_KRW);
    return price - round0(price * (feePct / 100)) - ship - num(i.cogsKrw, 0);
  }

  /** 등급별 게시가 범위 (§5-F) — 정가 대비 % */
  function resaleGradeRange(p) {
    var i = p || {};
    var retail = num(i.retailPriceKrw);
    var range = RESALE.GRADE_RANGE[String(i.grade || 'A')] || RESALE.GRADE_RANGE.A;
    if (retail == null || retail <= 0) return null;
    return { minKrw: Math.round((retail * range[0]) / 100), maxKrw: Math.round((retail * range[1]) / 100) };
  }

  /** KST 날짜 문자열 → 그날 0시(ms) */
  function kstDayMs(day) {
    var t = Date.parse(String(day || '').slice(0, 10) + 'T00:00:00+09:00');
    return isFinite(t) ? t : null;
  }
  function kstToday(nowMs) {
    return new Date(num(nowMs, Date.now()) + 9 * 3600000).toISOString().slice(0, 10);
  }
  function daysBetweenKst(fromDay, nowMs) {
    var a = kstDayMs(fromDay);
    var b = kstDayMs(kstToday(nowMs));
    if (a == null || b == null) return null;
    return Math.round((b - a) / 86400000);
  }

  /**
   * 채널 잠금 판정 — 2026-12-31까지 사입·재판매 0건, 2027-01-02 개업 후 추적 시작.
   * @param {{openingDate, now}} d
   */
  function resaleGate(d) {
    var x = d || {};
    var today = kstToday(x.now);
    var lockUntil = x.lockUntil || RESALE.LOCK_UNTIL;
    var openingDate = x.openingDate || RESALE.OPENING_DATE;
    var openMs = kstDayMs(openingDate);
    var dDay = openMs == null ? null : Math.round((openMs - kstDayMs(today)) / 86400000);
    return {
      today: today,
      lockUntil: lockUntil,
      openingDate: openingDate,
      locked: today <= lockUntil,        // 잠금: 2026-12-31 포함
      preOpen: today < openingDate,       // 개업 전(추적 시작 전)
      dDay: dDay,
    };
  }

  /**
   * 원장 한 줄 → 화면·경보에 쓰는 모양 (§5-D 경보 5종)
   * @param {object} r assetId·originType·productName·grade·cogsKrw·retailPriceKrw·catRate·
   *                   shippingMode·listedAt·listPriceKrw·soldAt·soldPriceKrw·
   *                   buyerShipFeeKrw·sellerShipCostKrw·receiptType·status
   * @param {number} nowMs
   */
  function resaleRow(r, nowMs) {
    var x = r || {};
    var now = num(nowMs, Date.now());
    var status = RESALE.STATUS[x.status] ? x.status : 'INSPECTED_GRADE';
    var sold = RESALE.SOLD.indexOf(status) >= 0;
    var price = sold ? num(x.soldPriceKrw, num(x.listPriceKrw)) : num(x.listPriceKrw);
    var net = bunjangNetProfit({
      price: price, cogsKrw: x.cogsKrw, catRate: x.catRate,
      buyerShipKrw: x.buyerShipFeeKrw, sellerShipKrw: x.sellerShipCostKrw,
    });
    var margin = price ? trunc2((net / price) * 100) : null;
    var days = x.listedAt ? daysBetweenKst(x.listedAt, now) : null;
    var dropDay = x.listedAt ? kstToday(kstDayMs(x.listedAt) + RESALE.DROP_AFTER_DAYS * 86400000) : null;
    var alerts = [];
    var listed = RESALE.LIVE.indexOf(status) >= 0;
    if (status === 'LISTED_BUNJANG_PRO' || status === 'PRICE_DROPPED') {
      if (days != null && days >= RESALE.DROP_AFTER_DAYS) alerts.push({ level: 'WARN', code: 'DROP_DUE', text: '감가 적용 시점' });
    }
    if (status !== 'WRITTEN_OFF' && x.shippingMode === 'FREE_SELLER' && num(x.listPriceKrw) != null && num(x.listPriceKrw) < RESALE.MIN_LIST_PRICE_KRW) {
      alerts.push({ level: 'WARN', code: 'PRICE_TOO_LOW', text: '15,000원 미만 — 번개 정리 부적합' });
    }
    if (listed && days != null && days >= RESALE.WRITE_OFF_AFTER_DAYS && RESALE.SOLD.indexOf(status) < 0) {
      alerts.push({ level: 'CRIT', code: 'WRITE_OFF', text: '묶음처분·손절 검토' });
    }
    if (status !== 'WRITTEN_OFF' && net != null && net < 0) alerts.push({ level: 'CRIT', code: 'NEGATIVE_MARGIN', text: '역마진 — 가격 재산정' });
    if (sold && x.receiptType === 'NONE') alerts.push({ level: 'WARN', code: 'NO_RECEIPT', text: '증빙 미기재 — 주간 마감에서 처리' });
    return Object.assign({}, x, {
      status: status, statusLabel: RESALE.STATUS[status],
      originLabel: RESALE.ORIGIN[x.originType] || '기타',
      sold: sold, priceKrw: price, netProfitKrw: net, marginPct: margin, estimated: !sold,
      daysListed: days, dropDay: dropDay, alerts: alerts,
      level: alerts.some(function (a) { return a.level === 'CRIT'; }) ? 'CRIT' : alerts.length ? 'WARN' : 'GOOD',
    });
  }

  /** 원장 요약 — 게시·판매·정산·실현 순익 */
  function resaleSummary(rows, nowMs) {
    var list = (rows || []).map(function (r) { return resaleRow(r, nowMs); });
    var listed = list.filter(function (r) { return r.status === 'LISTED_BUNJANG_PRO' || r.status === 'PRICE_DROPPED'; });
    var sold = list.filter(function (r) { return RESALE.SOLD.indexOf(r.status) >= 0; });
    var settled = list.filter(function (r) { return r.status === 'SETTLED_LEDGERED'; });
    var realized = settled.reduce(function (a, r) { return a + (num(r.netProfitKrw, 0) || 0); }, 0);
    var revenue = settled.reduce(function (a, r) { return a + (num(r.priceKrw, 0) || 0); }, 0);
    return {
      rows: list,
      total: list.length,
      listed: listed.length,
      sold: sold.length,
      settled: settled.length,
      pending: sold.length - settled.length,
      realizedNetKrw: realized,
      realizedMarginPct: revenue > 0 ? trunc2((realized / revenue) * 100) : null,
      alertCount: list.filter(function (r) { return r.alerts.length > 0; }).length,
    };
  }

  /**
   * DEMO 표본 4줄 — 화면·경보를 실데이터 없이 검증한다(값은 합성, 시간은 상대 오프셋).
   * 실데이터는 개업(2027-01-02) 후 사용자가 입력하거나 GAS Resale_Ledger 가 채운다.
   */
  function resaleDemoRows(nowMs) {
    var now = num(nowMs, Date.now());
    var day = function (ago) { return kstToday(now - ago * 86400000); };
    return [
      { assetId: 'R-DEMO-001', originType: 'TEST_LOT', productName: '골판지 스크래쳐 3개입(사입 테스트)', grade: 'S',
        cogsKrw: 7500, retailPriceKrw: 19900, catRate: 0.10, shippingMode: 'FREE_SELLER',
        listedAt: day(4), qty: 3, listPriceKrw: 15000, buyerShipFeeKrw: 0, sellerShipCostKrw: 3200,
        receiptType: 'NONE', status: 'LISTED_BUNJANG_PRO', note: 'DEMO 표본' },
      { assetId: 'R-DEMO-002', originType: 'BULK_SLOW', productName: '차량 세차 드라이 타월(잔여)', grade: 'A',
        cogsKrw: 4900, retailPriceKrw: 9900, catRate: 0.06, shippingMode: 'FREE_SELLER',
        listedAt: day(16), qty: 2, listPriceKrw: 7900, buyerShipFeeKrw: 0, sellerShipCostKrw: 3200,
        receiptType: 'NONE', status: 'PRICE_DROPPED', note: 'DEMO 표본 · 15,000원 미만' },
      { assetId: 'R-DEMO-003', originType: 'RETURN', productName: '고양이 숨숨집(반품 회수·박스손상)', grade: 'B',
        cogsKrw: 9950, retailPriceKrw: 24900, catRate: 0.10, shippingMode: 'HALF',
        listedAt: day(6), qty: 1, listPriceKrw: 13900, buyerShipFeeKrw: 1800, sellerShipCostKrw: 0,
        receiptType: 'PG_AUTO', status: 'SETTLED_LEDGERED', soldAt: day(2), soldPriceKrw: 12900, note: 'DEMO 표본' },
      { assetId: 'R-DEMO-004', originType: 'TEST_LOT', productName: '휠 브러시(사입 테스트·처분 완료)', grade: 'S',
        cogsKrw: 3660, retailPriceKrw: 9900, catRate: 0.10, shippingMode: 'FREE_SELLER',
        listedAt: day(40), qty: 1, listPriceKrw: 7500, buyerShipFeeKrw: 0, sellerShipCostKrw: 3200,
        receiptType: 'NONE', status: 'WRITTEN_OFF', note: 'DEMO 표본 · 28일 미판매로 묶음처분' },
    ];
  }

  /** 정산 대사 — 12건 중 우리 계산과 실제 정산의 차이를 4원인으로 태깅 */
  var DIFF_CAUSES = ['취소·반품 미반영', '반품배송비 중복 공제', '쿠폰 판매자 분담', '지급보류·유보금'];
  function reconcile(settlements) {
    var rows = (settlements || []).map(function (s) {
      var exp = num(s.expectedKrw, 0);
      var act = num(s.actualKrw, 0);
      return {
        settleId: s.settleId, orderId: s.orderId, settleDate: s.settleDate,
        expectedKrw: exp, actualKrw: act, diffKrw: act - exp,
        diffCause: s.diffCause || (act === exp ? null : '원인 미분류'),
        matched: act === exp,
      };
    });
    var byCause = {};
    DIFF_CAUSES.forEach(function (c) { byCause[c] = 0; });
    rows.forEach(function (r) { if (r.diffCause && byCause[r.diffCause] != null) byCause[r.diffCause] += 1; });
    return { rows: rows, matched: rows.filter(function (r) { return r.matched; }).length, diffs: rows.filter(function (r) { return !r.matched; }).length, byCause: byCause };
  }

  /* ── 목록 검색·필터·정렬(2026-12-22) ─────────────────────── */
  var ISSUE_LIMITS = { marginPct: 15, seoScore: 80 };
  var TODO_STAGES = [STAGE.NEW, STAGE.ORDER_WAIT, STAGE.DISPATCH_WAIT];

  /** 띄어쓰기·하이픈·대소문자를 지운 비교용 문자열 */
  function norm(v) { return String(v == null ? '' : v).toLowerCase().replace(/[\s-]+/g, ''); }
  /** 검색어의 낱말이 모두 들어 있으면 참(빈 검색어는 항상 참) */
  function matchText(q, fields) {
    var hay = (fields || []).map(norm).join('|');
    return String(q == null ? '' : q).split(/\s+/).map(norm).filter(Boolean).every(function (t) { return hay.indexOf(t) >= 0; });
  }

  /** 상품에서 손볼 점 — 값이 없는 항목(미측정)은 문제로 세지 않는다 */
  function productIssues(p) {
    var x = p || {};
    var out = [];
    var add = function (key, level, text) { out.push({ key: key, level: level, text: text }); };
    var margin = val(x.marginPct);
    var seo = val(x.seoScore);
    if (x.soldOut) add('sold_out', 'CRIT', '품절');
    if (margin != null && margin < 0) add('loss', 'CRIT', '역마진');
    else if (margin != null && margin < ISSUE_LIMITS.marginPct) add('margin', 'WARN', '마진 ' + ISSUE_LIMITS.marginPct + '% 미만');
    if (x.soldOptionLabels && x.soldOptionLabels.length) add('option_sold', 'WARN', '옵션 품절 ' + x.soldOptionLabels.length);
    if (x.optionMissing && x.optionMissing.length) add('option_missing', 'WARN', '옵션 누락 ' + x.optionMissing.length);
    if (seo != null && seo < ISSUE_LIMITS.seoScore) add('seo', 'WARN', 'SEO ' + seo + '점');
    return out;
  }
  function issueRank(p) {
    return productIssues(p).reduce(function (a, i) { return a + (i.level === 'CRIT' ? 100 : 1); }, 0);
  }

  /** 값이 없는 줄은 정렬 방향과 상관없이 뒤로 */
  function byNumber(key, dir) {
    return function (a, b) {
      var x = val(a[key]), y = val(b[key]);
      if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0);
      return (x - y) * dir;
    };
  }
  var PRODUCT_SORTS = {
    ISSUE: function (a, b) { return issueRank(b) - issueRank(a); },
    MARGIN_ASC: byNumber('marginPct', 1),
    PROFIT_DESC: byNumber('profitKrw', -1),
    PRICE_DESC: byNumber('salePrice', -1),
    SEO_ASC: byNumber('seoScore', 1),
    NAME: function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'ko'); },
  };

  /** @param {Array} list @param {{q, filter:'ALL'|'ISSUE'|'DOMESTIC'|'GLOBAL', sort}} opts */
  function queryProducts(list, opts) {
    var o = opts || {};
    var filter = o.filter || 'ALL';
    return (list || []).filter(function (p) {
      if (filter === 'ISSUE' && !productIssues(p).length) return false;
      if ((filter === 'DOMESTIC' || filter === 'GLOBAL') && p.track !== filter) return false;
      return matchText(o.q, [p.name, p.sku, p.supplierCode, p.productNo]);
    }).sort(PRODUCT_SORTS[o.sort] || PRODUCT_SORTS.ISSUE);
  }

  /** 주문 — 처리할 것을 기한순으로 먼저, 배송중·구매확정은 뒤로 */
  function queryOrders(list, opts) {
    var o = opts || {};
    var rank = function (x) { return TODO_STAGES.indexOf(x.stage) >= 0 ? 0 : x.stage === STAGE.IN_TRANSIT ? 1 : 2; };
    var due = function (x) { var t = Date.parse(x.dispatchDue); return isFinite(t) ? t : Infinity; };
    return (list || []).filter(function (x) {
      if (o.stage && x.stage !== o.stage) return false;
      return matchText(o.q, [x.name, x.option, x.productOrderId, x.orderId, x.sku, x.trackingNo, x.courier, x.domaesinOrderNo]);
    }).sort(function (a, b) {
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (rank(a) > 0) return 0;
      var x = due(a), y = due(b);
      return x === y ? 0 : x - y;
    });
  }

  /** 발송 기한이 하루 안이거나 지난 주문 — 아직 도매 발주를 안 한 주문도 포함한다(가장 위험한 건이다) */
  function dueSoonOrders(orders, nowMs) {
    return (orders || []).filter(function (o) { return TODO_STAGES.indexOf(o.stage) >= 0; })
      .map(function (o) { return { order: o, sla: dispatchSla(o.dispatchDue, nowMs) }; })
      .filter(function (x) { return x.sla.level === 'CRIT' || x.sla.level === 'WARN'; })
      .sort(function (a, b) { return a.sla.hoursLeft - b.sla.hoursLeft; });
  }

  /* ── 주문 ↔ 상품 ↔ 도매처 연결(2026-12-22) ─────────────────── */
  var ORDER_COST = { feePct: 4.95, reservePct: 4 }; // build_dashboard.js 마진 계산과 같은 수수료·반품충당

  /** 주문이 어느 상품인지 — 상품코드·상품번호가 먼저, 없으면 이름이 하나로 딱 맞을 때만. 애매하면 잇지 않는다 */
  function findProduct(order, products) {
    var o = order || {};
    var list = products || [];
    var sku = norm(o.sku);
    if (sku) {
      var bySku = list.filter(function (p) { return norm(p.sku) === sku || norm(p.productNo) === sku; });
      if (bySku.length === 1) return bySku[0];
    }
    var name = norm(o.name);
    var byName = name ? list.filter(function (p) { return norm(p.name) === name; }) : [];
    return byName.length === 1 ? byName[0] : null;
  }

  /** 도매 옵션명 '02골골브러쉬-화이트 (품절상품)' → '화이트'. 붙임표가 없으면 그대로(1M 같은 규격을 자르지 않는다) */
  function optionName(label) {
    var s = String(label == null ? '' : label).replace(/\([^)]*품절[^)]*\)/g, '').trim();
    var tail = s.split('-').pop().trim();
    return tail || s;
  }

  /** 주문 옵션이 도매 품절 기록에 있는지 — '색상: 그레이' 같은 표기는 조각으로 나눠 똑같을 때만 */
  function optionSoldOut(option, product) {
    var parts = String(option || '').split(/[:/,|]/).map(norm).filter(Boolean);
    return ((product && product.soldOptionLabels) || []).some(function (l) { return parts.indexOf(norm(l)) >= 0 || parts.indexOf(norm(optionName(l))) >= 0; });
  }

  /**
   * 주문에 도매 링크·예상 원가·예상 순익을 붙인다. 실제 원가(supplyCost)는 건드리지 않는다 — 정산에 추정값이 섞이면 안 된다.
   * 상품을 못 찾으면 src 는 null, est 값도 null 이다.
   */
  function linkOrder(order, products, cost) {
    var o = order || {};
    var c = cost || {};
    var p = findProduct(o, products);
    var qty = num(o.qty, 1) || 1;
    var amount = val(o.amount);
    var supply = val(o.supplyCost);
    if (supply == null && p && val(p.supplyPrice) != null) supply = val(p.supplyPrice) * qty + (val(p.shipFee) || 0);
    var profit = val(o.profitKrw);
    if (profit == null && supply != null && amount > 0) {
      profit = Math.round((amount - supply - amount * num(c.feePct, ORDER_COST.feePct) / 100) * 10 / 11 - amount * num(c.reservePct, ORDER_COST.reservePct) / 100);
    }
    return Object.assign({}, o, {
      src: p ? { sku: p.sku, name: p.name, track: p.track || null, url: p.domesinUrl || null, storeUrl: p.storeUrl || null, soldOut: !!p.soldOut, optionSoldOut: optionSoldOut(o.option, p) } : null,
      est: { supplyKrw: supply, profitKrw: profit },
    });
  }

  function kstDay(ms) { return Math.floor((ms + 9 * 3600000) / 86400000); }

  /**
   * 얼마나 팔렸나 — 결제일(KST) 기준. 취소·보류 주문은 부르는 쪽에서 빼고 넘긴다.
   * truncated: 시트가 최근 100건만 줄 때 true. 그보다 앞선 기간의 합계는 partial 로 표시한다(적게 나온 숫자를 전부인 척하지 않는다).
   */
  function salesBoard(orders, nowMs, opts) {
    var now = num(nowMs, Date.now());
    var today = kstDay(now);
    var rows = (orders || []).map(function (o) {
      var t = Date.parse(o.paidAt);
      return { o: o, day: isFinite(t) ? kstDay(t) : null };
    }).filter(function (r) { return r.day != null && r.day <= today; });
    var oldest = rows.reduce(function (a, r) { return Math.min(a, r.day); }, today);
    var cut = !!(opts && opts.truncated);
    function sum(from, to) {
      var out = { count: 0, amount: 0, profit: 0, profitUnknown: 0, partial: cut && oldest >= from };
      rows.forEach(function (r) {
        if (r.day < from || r.day > to) return;
        out.count += 1;
        out.amount += num(r.o.amount, 0) || 0;
        var p = r.o.est ? val(r.o.est.profitKrw) : val(r.o.profitKrw);
        if (p == null) out.profitUnknown += 1; else out.profit += p;
      });
      return out;
    }
    var daily = [];
    for (var d = today - 13; d <= today; d += 1) {
      var s = sum(d, d);
      var dt = new Date(d * 86400000);
      daily.push({ label: (dt.getUTCMonth() + 1) + '/' + dt.getUTCDate(), weekday: '일월화수목금토'.charAt(dt.getUTCDay()), count: s.count, amount: s.amount });
    }
    var byName = {};
    rows.forEach(function (r) {
      if (r.day < today - 29) return;
      var k = r.o.name || '(상품명 없음)';
      var t = byName[k] || (byName[k] = { name: k, sku: (r.o.src && r.o.src.sku) || r.o.sku || '', qty: 0, amount: 0 });
      t.qty += num(r.o.qty, 1) || 1;
      t.amount += num(r.o.amount, 0) || 0;
    });
    return {
      today: sum(today, today), yesterday: sum(today - 1, today - 1),
      week: sum(today - 6, today), prevWeek: sum(today - 13, today - 7), month: sum(today - 29, today),
      daily: daily,
      top: Object.keys(byName).map(function (k) { return byName[k]; }).sort(function (a, b) { return b.qty - a.qty || b.amount - a.amount; }).slice(0, 3),
    };
  }

  /**
   * 도매처에서 할 일 — 주문을 다음 행동별로 나눈다. 급한 기한이 먼저.
   *  stop: 취소·반품 요청이 걸린 주문(발주 금지·도매 취소) / buy: 도매 주문을 넣을 것 / invoice: 송장을 받아 올 것 / stock: 품절 기록이 있는 상품
   */
  function supplierBoard(d) {
    var x = d || {};
    var due = function (o) { var t = Date.parse(o.dispatchDue); return isFinite(t) ? t : Infinity; };
    var byDue = function (a, b) { var p = due(a), q = due(b); return p === q ? 0 : p - q; };
    var orders = x.orders || [];
    var buy = orders.filter(function (o) { return o.stage === STAGE.NEW || o.stage === STAGE.ORDER_WAIT; }).sort(byDue);
    var known = buy.filter(function (o) { return o.est && val(o.est.supplyKrw) != null; });
    return {
      stop: x.held || [],
      buy: buy,
      buyCostKrw: known.reduce(function (a, o) { return a + o.est.supplyKrw; }, 0),
      buyCostUnknown: buy.length - known.length,
      invoice: orders.filter(function (o) { return o.stage === STAGE.DISPATCH_WAIT && !o.trackingNo; }).sort(byDue),
      stock: (x.products || []).filter(function (p) { return p.domesinUrl && (p.soldOut || (p.soldOptionLabels || []).length); }),
    };
  }

  /* ── 이번 주 후보 (2026-12-22) ── */
  /**
   * 네이버에서 본 값(배송비 포함)에 맞춰 팔면 얼마가 남나. 원가를 모르면 판정하지 않는다.
   * 기준 15% 는 CLAUDE.md 절대 규칙 9 — 그 아래면 등록하지 않는다.
   */
  function candidateVerdict(cand, price, cost) {
    var c = cand || {};
    var k = cost || {};
    var p = val(price);
    if (val(c.supplyPrice) == null || val(c.deliveryFee) == null) return { level: 'UNKNOWN', profitKrw: null, marginPct: null, text: '배송비를 몰라 계산하지 않았습니다. 도매매에서 확인하세요.' };
    if (!(p > 0)) return { level: 'UNKNOWN', profitKrw: null, marginPct: null, text: '' };
    var profit = Math.round((p - c.supplyPrice - c.deliveryFee - p * num(k.feePct, ORDER_COST.feePct) / 100) * 10 / 11 - p * num(k.reservePct, ORDER_COST.reservePct) / 100);
    var margin = Math.round((profit / p) * 1000) / 10;
    if (profit < 0) return { level: 'CRIT', profitKrw: profit, marginPct: margin, text: '팔수록 손해라 넘기는 게 맞습니다.' };
    if (margin < 15) return { level: 'WARN', profitKrw: profit, marginPct: margin, text: '기준 15%가 안 되니 넘기는 편이 낫습니다.' };
    return { level: 'GOOD', profitKrw: profit, marginPct: margin, text: '담아 둘 만합니다.' };
  }

  /** 처음 고를 때 누르기만 하면 되는 분야. 규제가 많은 것(식품·화장품·아이용품·전기제품)은 넣지 않는다 */
  var CANDIDATE_FIELDS = [
    { label: '고양이 용품', seeds: ['고양이 장난감', '고양이 스크래쳐', '고양이 방석'] },
    { label: '강아지 용품', seeds: ['강아지 장난감', '강아지 방석', '강아지 하네스'] },
    { label: '수납·정리', seeds: ['수납함', '서랍 정리함', '신발 정리대'] },
    { label: '주방', seeds: ['주방 정리대', '도마', '밀폐용기'] },
    { label: '욕실·청소', seeds: ['욕실 선반', '발매트', '청소 브러쉬'] },
    { label: '차량', seeds: ['차량용 수납함', '차량용 컵홀더', '차량용 핸들커버'] },
    { label: '책상·문구', seeds: ['책상 정리함', '모니터 받침대', '필통'] },
    { label: '캠핑·나들이', seeds: ['캠핑 의자', '돗자리', '캠핑 수납가방'] },
  ];

  function demoCandidates() {
    var row = function (n, title, keyword, supply, fee, min, seed, rank, search, comp, trend, status) {
      return {
        itemNo: 'DEMO-' + n, title: title, keyword: keyword, url: '', thumbUrl: '', supplyPrice: supply, deliveryFee: fee, minSalePrice: min,
        seed: seed, rank: rank, monthlySearch: search, competition: comp, trendPct: trend, caution: '', status: status || 'NEW', seenPrice: null,
        reason: '도매 인기 ' + rank + '위(' + seed + ') · 월 검색 ' + search.toLocaleString('ko-KR') + '회 · 최근 4주 ' + (trend > 0 ? '+' : '') + trend + '% · 광고 경쟁 ' + comp,
      };
    };
    return {
      seeds: ['고양이 장난감', '수납함'], lastRun: { at: '', missing: [], dropped: {}, looked: 100 }, searching: false,
      items: [
        row(1, '예시) 고양이 터널 접이식 장난감', '고양이 터널', 6200, 3000, 12098, '고양이 장난감', 2, 8100, '중간', 34),
        row(2, '예시) 틈새 수납함 3단 이동식', '틈새 수납함', 9800, 3500, 17489, '수납함', 1, 22400, '높음', 8),
        row(3, '예시) 고양이 낚싯대 깃털 리필', '고양이 낚싯대', 1900, 3000, 6444, '고양이 장난감', 5, 6700, '낮음', 21),
      ],
      kept: [],
    };
  }

  /** 도매의신 주문서에 옮겨 적을 글. 구매자 정보는 이 화면에 없으므로 넣지 않는다 */
  function supplierText(orders) {
    var list = orders || [];
    if (!list.length) return '';
    return ['도매 발주 ' + list.length + '건'].concat(list.map(function (o, i) {
      var head = [o.name, o.option, (num(o.qty) || 1) + '개'].filter(Boolean).join(' / ');
      var ids = ['주문 ' + o.productOrderId].concat(o.sku ? ['상품코드 ' + o.sku] : []).join(' · ');
      var link = o.src && o.src.url ? '\n   ' + o.src.url : '';
      return (i + 1) + ') ' + head + '\n   ' + ids + link + (o.domaesinOrderNo ? '\n   ※ 도매 주문번호 ' + o.domaesinOrderNo + ' 있음 — 중복 발주인지 확인' : '');
    })).join('\n');
  }

  return {
    ISSUE_LIMITS: ISSUE_LIMITS, matchText: matchText, productIssues: productIssues, queryProducts: queryProducts,
    queryOrders: queryOrders, dueSoonOrders: dueSoonOrders, supplierText: supplierText,
    optionName: optionName, findProduct: findProduct, linkOrder: linkOrder, salesBoard: salesBoard, supplierBoard: supplierBoard,
    candidateVerdict: candidateVerdict, CANDIDATE_FIELDS: CANDIDATE_FIELDS, demoCandidates: demoCandidates,
    TRACK: TRACK, STAGE: STAGE, STAGE_LABEL: STAGE_LABEL,
    GAUGE_BASE: GAUGE_BASE, RETURN_RATE: RETURN_RATE, KPI_LIMITS: KPI_LIMITS, DIFF_CAUSES: DIFF_CAUSES,
    RESALE: RESALE,
    num: num, trunc2: trunc2, pctOf: pctOf, cvrOf: cvrOf, dayKey: dayKey, kstToday: kstToday,
    dispatchSla: dispatchSla, returnRateLevel: returnRateLevel, gauges: gauges, kpiLevel: kpiLevel,
    materializeDemo: materializeDemo, pipeline: pipeline, fakeTracking: fakeTracking, claimSla: claimSla,
    claimPreview: claimPreview, widgets: widgets, summarize: summarize, reconcile: reconcile,
    catRateOf: catRateOf, bunjangNetProfit: bunjangNetProfit, bunjangBepPrice: bunjangBepPrice,
    bunjangTargetPrice: bunjangTargetPrice, storeNetProfit: storeNetProfit, resaleGradeRange: resaleGradeRange,
    resaleGate: resaleGate, resaleRow: resaleRow, resaleSummary: resaleSummary, resaleDemoRows: resaleDemoRows,
  };
}));
