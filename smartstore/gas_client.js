/* gas_client.js — 대시보드 ↔ 시트(GAS 웹앱) 직결 (P0-1·P0-3, 2026-12-15)
 * ─────────────────────────────────────────────────────────────
 * 진단(2026-12-15): 화면은 11/22 정적 스냅샷만 읽어서, 주문이 들어와도 계속 0건이었고
 * "3분 주기 자동 감시 중" 같은 사실과 다른 문구를 보여 줬다. 이 파일이 그 둘을 끝낸다.
 *
 * 구조
 *  - GAS 웹앱에 POST(text/plain)로 {action, deviceKey, payload} 를 보낸다 — 프리플라이트 회피
 *    (agent/gas.js 와 같은 방식). 읽기 전용 액션 3개만 쓴다:
 *      load_system_health(워커·IP·dry·쓰기잠금·최근 24h 오류)
 *      load_orders_v3(주문 파이프라인·송장)
 *      load_claims(미처리 클레임)
 *  - 기기키는 **요청 본문에만** 실린다(URL·로그·화면에 남기지 않는다). 설정 화면에는 가린 값만 보인다.
 *  - 5분 캐시: 같은 액션을 5분 안에 다시 부르면 메모리 캐시를 쓴다(폰에서 열 때마다 GAS 를 두드리지 않는다).
 *  - 값이 없으면 null 로 둔다. '정상'·0건으로 지어내지 않는다(화면이 거짓말하지 않는 것이 목적).
 *
 * 브라우저는 <script src="gas_client.js"> → window.V3Gas, 노드는 require('../web/gas_client.js').
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.V3Gas = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CFG_KEY = 'myohan.v3.gas';          // 이 기기에 저장하는 GAS 설정(암호문에 없을 때)
  var DEFAULT_TTL_MS = 5 * 60 * 1000;     // 5분 캐시
  var WORKER_OK_MIN = 10;                 // heartbeat 10분 이내 = 살아 있음(agent 가 5분마다 보낸다)
  var WORKER_WARN_MIN = 30;
  var TRACKING_NEEDED = ['PAYED', 'CONFIRMED', 'SUPPLIER_ORDERED', 'DELAYED'];

  function num(v, d) {
    var n = Number(v);
    return isFinite(n) ? n : (d === undefined ? null : d);
  }
  function up(v) { return String(v == null ? '' : v).trim().toUpperCase(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /** GAS 설정 검증 — url 은 script.google.com 웹앱 /exec(또는 /dev), key 는 16자 이상 */
  function normalizeConfig(raw) {
    var c = raw || {};
    var url = String(c.url || '').trim();
    var key = String(c.key || c.deviceKey || '').trim();
    if (!url) return { ok: false, reason: 'no_url', url: '', key: '', source: c.source || null };
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/(exec|dev)$/.test(url)) {
      return { ok: false, reason: 'bad_url', url: url, key: '', source: c.source || null };
    }
    if (key.length < 16) return { ok: false, reason: 'bad_key', url: url, key: '', source: c.source || null };
    return { ok: true, reason: '', url: url, key: key, source: c.source || null };
  }

  /** 화면·로그에 남기는 표시용 — 키 전체는 어디에도 찍지 않는다 */
  function maskKey(key) {
    var k = String(key || '');
    if (k.length < 10) return k ? '••••' : '';
    return k.slice(0, 3) + '••••' + k.slice(-4);
  }

  function requestBody(action, key, payload) {
    var body = {
      action: String(action),
      deviceKey: String(key || ''),
      k: String(key || ''),
      requestId: 'web-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
    };
    if (payload !== undefined && payload !== null) body.payload = payload;
    return body;
  }

  /**
   * GAS 호출 클라이언트. fetch 를 주입할 수 있어 노드 시험에서 실제 네트워크 없이 돈다.
   * @param {{url,key,fetch,now,ttlMs}} opts
   */
  function createClient(opts) {
    var o = opts || {};
    var cfg = normalizeConfig({ url: o.url, key: o.key });
    var ttlMs = o.ttlMs == null ? DEFAULT_TTL_MS : Number(o.ttlMs);
    var fetchImpl = o.fetch || (typeof fetch === 'function' ? fetch.bind(null) : null);
    var nowFn = o.now || function () { return Date.now(); };
    var cache = {};
    var stats = { calls: 0, errors: 0, lastAt: null, lastError: null, lastCacheHitAt: null };

    function configured() { return cfg.ok; }

    async function raw(action, payload) {
      if (!cfg.ok) throw new Error('GAS 설정 없음(' + cfg.reason + ')');
      if (!fetchImpl) throw new Error('fetch 를 쓸 수 없습니다');
      var res = await fetchImpl(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(requestBody(action, cfg.key, payload)),
        redirect: 'follow',
        cache: 'no-store',
      });
      stats.calls += 1;
      stats.lastAt = new Date(nowFn()).toISOString();
      var text;
      try { text = await res.text(); } catch (e) { text = ''; }
      if (!res.ok) throw new Error('GAS HTTP ' + res.status + (text ? ' ' + String(text).slice(0, 80) : ''));
      var json;
      try { json = JSON.parse(text); } catch (e) {
        // 로그인 페이지·오류 페이지가 오면 HTML 이 온다 — 상태를 지어내지 않고 이유를 남긴다
        throw new Error('GAS 응답이 JSON 이 아닙니다(배포 접근 권한 확인): ' + String(text).slice(0, 60).replace(/\s+/g, ' '));
      }
      if (json && json.ok === false) {
        var e2 = new Error(String(json.error || 'GAS 오류') + (json.detail ? ' — ' + json.detail : ''));
        e2.code = String(json.error || 'ERR_UNKNOWN');
        throw e2;
      }
      return json && Object.prototype.hasOwnProperty.call(json, 'data') ? json.data : json;
    }

    /** 5분 캐시 — force 면 캐시를 건너뛴다 */
    async function call(action, payload, opts2) {
      var o2 = opts2 || {};
      var cacheKey = action + '|' + JSON.stringify(payload || {});
      var hit = cache[cacheKey];
      var t = nowFn();
      if (!o2.force && hit && t - hit.at < ttlMs) {
        stats.lastCacheHitAt = new Date(t).toISOString();
        return hit.data;
      }
      try {
        var data = await raw(action, payload);
        cache[cacheKey] = { at: t, data: data };
        stats.lastError = null;
        return data;
      } catch (err) {
        stats.errors += 1;
        stats.lastError = { at: new Date(t).toISOString(), action: action, code: (err && err.code) || null, message: String((err && err.message) || err).slice(0, 200) };
        throw err;
      }
    }

    function clearCache() { cache = {}; }
    function state() {
      return {
        configured: cfg.ok, reason: cfg.reason, url: cfg.url, keyMasked: maskKey(cfg.key),
        calls: stats.calls, errors: stats.errors, lastAt: stats.lastAt, lastError: stats.lastError, lastCacheHitAt: stats.lastCacheHitAt,
        ttlMs: ttlMs,
      };
    }
    return { configured: configured, call: call, raw: raw, clearCache: clearCache, state: state, config: cfg };
  }

  /**
   * 읽기 3종을 한 번에. 하나가 실패해도 나머지는 살린다(부분 성공을 버리지 않는다).
   * @return {{ok:boolean, health:object|null, orders:Array|null, claims:Array|null, errors:Array}}
   */
  async function loadSnapshot(client, opts) {
    var o = opts || {};
    var out = { ok: false, health: null, orders: null, claims: null, errors: [] };
    if (!client || !client.configured()) {
      out.errors.push({ action: 'config', message: 'GAS 웹앱 URL·기기키가 없습니다' });
      return out;
    }
    var jobs = [
      ['health', 'load_system_health', {}],
      ['orders', 'load_orders_v3', { limit: o.orderLimit || 100 }],
      ['claims', 'load_claims', { claimStatus: 'OPEN', limit: 100 }],
    ];
    var results = await Promise.all(jobs.map(function (j) {
      return client.call(j[1], j[2], { force: o.force === true }).then(
        function (d) { return { key: j[0], data: d }; },
        function (e) { return { key: j[0], error: e }; },
      );
    }));
    results.forEach(function (r) {
      if (r.error) {
        out.errors.push({ action: r.key, code: (r.error && r.error.code) || null, message: String((r.error && r.error.message) || r.error).slice(0, 200) });
        return;
      }
      if (r.key === 'health') out.health = r.data || null;
      if (r.key === 'orders') out.orders = (r.data && r.data.orders) || null;
      if (r.key === 'claims') out.claims = (r.data && r.data.claims) || null;
    });
    out.ok = !!(out.health || out.orders);
    return out;
  }

  /* ── 시각 표기 ───────────────────────────────────────────── */
  function parseMs(v) {
    if (v == null || v === '') return 0;
    var t = Date.parse(String(v));
    return isFinite(t) ? t : 0;
  }
  function ageMin(iso, nowMs) {
    var t = parseMs(iso);
    if (!t) return null;
    return Math.round(((nowMs - t) / 60000) * 10) / 10;
  }
  function hhmm(v) {
    var t = parseMs(v);
    if (!t) return '';
    var d = new Date(t);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function mdhm(v) {
    var t = parseMs(v);
    if (!t) return '';
    var d = new Date(t);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function ageText(min) {
    if (min == null) return '기록 없음';
    if (min < 1) return '방금';
    if (min < 60) return Math.round(min) + '분 전';
    if (min < 60 * 24) return Math.round(min / 60) + '시간 전';
    return Math.round(min / (60 * 24)) + '일 전';
  }

  /* ── 정직 패널 5줄 ────────────────────────────────────────── */
  /**
   * @param {object|null} health load_system_health 응답
   * @param {{now, monitor, generatedAt, gasState}} ctx
   * @return {Array<{key,label,text,level}>}
   */
  function healthLines(health, ctx) {
    var c = ctx || {};
    var now = num(c.now, Date.now());
    var h = health || null;
    var lines = [];

    // 1) 워커(집 노트북) — heartbeat
    if (!h) {
      lines.push({ key: 'worker', label: '워커', text: '시트 상태를 읽지 못했습니다', level: 'UNKNOWN' });
    } else if (!h.heartbeat) {
      lines.push({ key: 'worker', label: '워커', text: 'heartbeat 기록 없음 — 노트북 agent.js 가 돈 적이 없습니다', level: 'CRIT' });
    } else {
      var age = num(h.heartbeatAgeMin);
      var level = age == null ? 'UNKNOWN' : age <= WORKER_OK_MIN ? 'GOOD' : age <= WORKER_WARN_MIN ? 'WARN' : 'CRIT';
      var head = age != null && age <= WORKER_OK_MIN ? '노트북 살아있음' : age != null && age <= WORKER_WARN_MIN ? '노트북 응답 지연' : '노트북 멈춤';
      lines.push({ key: 'worker', label: '워커', text: head + '(' + ageText(age) + ')', level: level });
    }

    // 2) 커머스API — 마지막 성공 vs 마지막 오류 (오류가 더 최근이면 실패 중)
    if (!h) {
      lines.push({ key: 'api', label: '커머스API', text: '—', level: 'UNKNOWN' });
    } else {
      var okAge = num(h.lastPollOkAgeMin);
      var err = h.lastPollError || null;
      var errMs = parseMs(err && err.at);
      var okMs = parseMs(h.lastPollOkAt);
      if (err && (!okMs || errMs >= okMs)) {
        lines.push({
          key: 'api', label: '커머스API',
          text: '실패 · ' + (err.code || '오류') + (err.at ? ' · ' + hhmm(err.at) : ''),
          level: 'CRIT',
        });
      } else if (okMs) {
        lines.push({
          key: 'api', label: '커머스API',
          text: '마지막 성공 ' + ageText(okAge) + (err ? ' (이전 오류 ' + (err.code || '') + ')' : ''),
          level: okAge != null && okAge <= 60 ? 'GOOD' : 'WARN',
        });
      } else {
        lines.push({ key: 'api', label: '커머스API', text: '성공 이력 없음 — 첫 조회가 아직 성공한 적 없습니다', level: 'CRIT' });
      }
    }

    // 3) 주문 반영 — dry 면 시트에 저장되지 않는다(이게 0건의 진짜 이유일 수 있다)
    if (!h) {
      lines.push({ key: 'order_sync', label: '주문 반영', text: '—', level: 'UNKNOWN' });
    } else {
      var syncing = h.orderSync === true || h.dry === false;
      var rows = h.counts && h.counts.orders;
      lines.push({
        key: 'order_sync', label: '주문 반영',
        text: (syncing ? '시트에 기록 중' : '시트에 저장하지 않음(dry)') + (rows == null ? '' : ' · Orders ' + rows + '행'),
        level: syncing ? 'GOOD' : 'WARN',
      });
    }

    // 4) 품절·공급가 감시 — config(빌드 시점) 기준. GAS 는 이 값을 모른다.
    var m = c.monitor || null;
    if (!m) {
      lines.push({ key: 'monitor', label: '품절 감시', text: '—', level: 'UNKNOWN' });
    } else if (m.paused) {
      lines.push({ key: 'monitor', label: '품절 감시', text: '일시중지' + (m.pausedUntil ? ' · ' + m.pausedUntil + ' 재개' : ''), level: 'WARN' });
    } else {
      lines.push({ key: 'monitor', label: '품절 감시', text: '하루 2회(09:00·18:00) 감시 중', level: 'GOOD' });
    }

    // 5) 화면 데이터 — 정적 스냅샷 빌드 시각 + 시트 조회 시각
    var built = c.generatedAt ? mdhm(c.generatedAt) : '';
    var gasAt = h ? hhmm(h.at) : '';
    lines.push({
      key: 'snapshot', label: '화면 데이터',
      text: (built ? '빌드 ' + built : '빌드 시각 없음') + (gasAt ? ' · 시트 ' + gasAt + ' 조회' : ' · 시트 미연결'),
      level: gasAt ? 'GOOD' : 'UNKNOWN',
    });

    return lines;
  }

  /** 한 줄 요약(헤더 상태바) — 워커·API 만 짧게 */
  function healthSummary(health, ctx) {
    var lines = healthLines(health, ctx);
    var byKey = {};
    lines.forEach(function (l) { byKey[l.key] = l; });
    var worker = byKey.worker;
    var api = byKey.api;
    var level = 'GOOD';
    [worker, api].forEach(function (l) {
      if (!l) return;
      if (l.level === 'CRIT') level = 'CRIT';
      else if (l.level === 'WARN' && level !== 'CRIT') level = 'WARN';
      else if (l.level === 'UNKNOWN' && level === 'GOOD') level = 'UNKNOWN';
    });
    var text = [worker ? worker.text : '워커 —', api ? api.text : '커머스API —'].join(' · ');
    return { level: level, text: text, lines: lines };
  }

  /* ── 주문 버킷(오늘 4줄의 숫자) ───────────────────────────── */
  /**
   * 실주문 행(load_orders_v3)에서 오늘 할 일 숫자를 센다. 모르는 값은 null(0 으로 지어내지 않는다).
   * @param {Array} rows
   * @param {number} nowMs
   */
  function orderBuckets(rows, nowMs) {
    var now = num(nowMs, Date.now());
    var list = rows || null;
    if (!list) return null;
    var b = { total: list.length, newCount: 0, orderWait: 0, confirmed: 0, supplierOrdered: 0, noTracking: 0, dueSoon: 0, tracked: 0, dispatched: 0, closed: 0 };
    list.forEach(function (o) {
      var s = up(o.status);
      if (s === 'CANCELED' || s === 'RETURNED' || s === 'HOLD') { b.closed += 1; return; }
      var due = parseMs(o.dueAt || o.dispatchDue);
      var hasTracking = String(o.trackingNo || o.trackingNumber || '').trim() !== '';
      if (s === 'PAYED') {
        var paid = parseMs(o.paidAt);
        if (paid && now - paid > 15 * 60000) b.orderWait += 1; else b.newCount += 1;
      }
      if (s === 'CONFIRMED') b.confirmed += 1;
      if (s === 'SUPPLIER_ORDERED' || s === 'DELAYED') {
        b.supplierOrdered += 1;
        if (!hasTracking) b.noTracking += 1;
      }
      if (s === 'TRACKED') b.tracked += 1;
      if (s === 'DISPATCHED') b.dispatched += 1;
      if (!hasTracking && TRACKING_NEEDED.indexOf(s) >= 0 && due && due - now <= 24 * 3600000) b.dueSoon += 1;
    });
    return b;
  }

  /**
   * 홈 「오늘 4줄」 — 각 줄 = 상태 + 숫자 + 버튼 1개. 모르는 숫자는 null → 화면이 '—'.
   * @param {{buckets, stockRisk, monitor, openingDate, now}} input
   */
  function todayRows(input) {
    var i = input || {};
    var b = i.buckets || null;
    var mon = i.monitor || null;
    // null/'' 는 '모른다'이지 0 이 아니다 — Number(null) 이 0 이 되어 '이상 없음'으로 둔갑하는 것을 막는다
    var risk = (i.stockRisk === null || i.stockRisk === undefined || i.stockRisk === '') ? null : num(i.stockRisk);
    var nz = function (v) { return v == null ? '—' : String(v); };
    var risks = [];
    if (risk != null) risks.push(risk);
    var rows = [
      {
        key: 'orders', no: '①', title: '주문 확인',
        detail: '신규 ' + nz(b ? b.newCount : null) + ' · 발주대기 ' + nz(b ? b.orderWait : null),
        action: '주문', go: 'orders', level: b && (b.newCount + b.orderWait) > 0 ? 'CRIT' : 'GOOD',
        hint: '신규 = 결제 후 15분 이내, 발주대기 = 15분 지난 결제완료',
      },
      {
        key: 'supplier', no: '②', title: '도매 발주',
        detail: '미발주 ' + nz(b ? b.confirmed : null) + ' (도매의신)',
        action: '복사', act: 'copy-supplier', level: b && b.confirmed > 0 ? 'CRIT' : 'GOOD',
        hint: '발주확인(스토어)은 끝났고 도매의신 발주를 아직 안 한 건',
      },
      {
        key: 'tracking', no: '③', title: '송장 반영',
        detail: '송장 없음 ' + nz(b ? b.noTracking : null) + ' · 기한임박 ' + nz(b ? b.dueSoon : null),
        action: '송장', act: 'open-sheet', level: b && (b.noTracking + b.dueSoon) > 0 ? 'WARN' : 'GOOD',
        hint: '시트 Orders 탭에 송장번호·택배사를 붙여넣으면 자동으로 TRACKED → 11:00·16:00 발송처리',
      },
      {
        key: 'stock', no: '④', title: '품절·역마진',
        detail: (risk == null ? '—' : (risk > 0 ? risk + '종' : '이상 없음 0')) + (mon && mon.paused ? ' (감시 ' + (mon.pausedUntil ? mon.pausedUntil + ' 재개' : '일시중지') + ')' : ' (감시 중)'),
        action: '상품', go: 'products', level: risk > 0 ? 'CRIT' : 'GOOD',
        hint: '판매중지·품절·역마진 SKU 수(빌드 시점 원장 기준)',
      },
    ];
    return rows;
  }

  /* ── 실데이터 → 화면 모델 ────────────────────────────────── */
  function mapOrder(row) {
    var o = row || {};
    var stage = up(o.stage);
    return {
      productOrderId: String(o.productOrderId || ''),
      orderId: String(o.orderId || ''),
      sku: String(o.sku || ''),
      name: String(o.productName || '(상품명 없음)'),
      option: String(o.option || ''),
      qty: num(o.qty, 1) || 1,
      amount: num(o.amount, 0) || 0,
      supplyCost: null,      // 공급가는 시트 OrderItems 에 있고 load_orders_v3 는 주지 않는다 → '—'
      fee: null,
      profitKrw: null,
      track: null,           // 트랙(국내/해외)은 실주문에 없다 → 화면에서 표시하지 않는다
      stage: ['NEW', 'ORDER_WAIT', 'DISPATCH_WAIT', 'IN_TRANSIT', 'CONFIRMED'].indexOf(stage) >= 0 ? stage : null,
      status: up(o.status),
      paidAt: o.paidAt || null,
      dispatchDue: o.dueAt || null,
      domaesinOrderNo: o.domaesinOrderNo || null,
      courier: String(o.courier || ''),
      trackingNo: String(o.trackingNo || ''),
    };
  }

  function messageKeyOf(claim) {
    var type = String((claim && claim.type) || '');
    var reason = String((claim && claim.reason) || '');
    if (/통관|PCCC|CUSTOMS/i.test(reason) || /CUSTOMS/.test(up(type))) return 'MSG_CUSTOMS_HOLD';
    if (/파손|불량|오배송|DEFECT/.test(reason + type)) return 'MSG_RETURN_DEFECT';
    return 'MSG_RETURN_SIMPLE_DOM';
  }

  /**
   * 클레임 기한 — GAS `load_claims` 의 `dueAt` 은 Claims.due_at(사람이 적는 칸)에서 오고,
   * 폴러가 적은 클레임은 이 칸이 빈 값이다(toClaimRow). 그때는 GAS 가 함께 주는
   * `slaHours`(없으면 24시간)로 `requestedAt + sla` 를 계산한다. 요청 시각조차 없으면 null — 지어내지 않는다.
   */
  function slaDueFrom(requestedAt, slaHours) {
    var t = parseMs(requestedAt);
    if (!t) return null;
    var h = num(slaHours, 24);
    if (h == null || !(h > 0)) h = 24;
    return new Date(t + h * 3600000).toISOString();
  }

  function mapClaim(row) {
    var c = row || {};
    return {
      claimId: String(c.claimId || ''),
      productOrderId: String(c.productOrderId || ''),
      type: String(c.type || ''),
      fault: c.fault || null,
      grade: c.grade || null,
      deductKrw: num(c.deductKrw),
      deductSource: c.deductSource || null,
      refundCapKrw: num(c.refundCapKrw),
      netProfitDeltaKrw: num(c.netProfitDeltaKrw),
      messageKey: messageKeyOf(c),
      status: up(c.status) || 'OPEN',
      reason: String(c.reason || ''),
      requestedAt: c.requestedAt || null,
      slaDueAt: c.dueAt || c.slaDueAt || slaDueFrom(c.requestedAt, c.slaHours),
      slaHours: num(c.slaHours),
    };
  }

  /** 실주문 목록 → 화면 주문(5단계 밖 상태는 목록에서 뺀다 — 취소·보류는 따로 센다) */
  function mapOrders(rows) {
    return (rows || []).map(mapOrder).filter(function (o) { return !!o.stage; });
  }

  /**
   * load_snapshot 결과 + 빌드 스냅샷 → 홈이 쓸 상태 묶음.
   * @param {{snapshot, ctx}} input snapshot=loadSnapshot 결과, ctx={now, monitor, generatedAt, stockRisk, openingDate}
   */
  function dashboardState(input) {
    var i = input || {};
    var snap = i.snapshot || {};
    var ctx = i.ctx || {};
    var now = num(ctx.now, Date.now());
    var health = snap.health || null;
    var liveOrders = snap.orders ? mapOrders(snap.orders) : null;
    var buckets = orderBuckets(snap.orders, now);
    return {
      health: health,
      lines: healthLines(health, {
        now: now, monitor: ctx.monitor, generatedAt: ctx.generatedAt,
      }),
      summary: healthSummary(health, { now: now, monitor: ctx.monitor, generatedAt: ctx.generatedAt }),
      orders: liveOrders,
      claims: snap.claims ? snap.claims.map(mapClaim) : null,
      buckets: buckets,
      rows: todayRows({ buckets: buckets, stockRisk: ctx.stockRisk, monitor: ctx.monitor, openingDate: ctx.openingDate, now: now }),
      recentLogs: (health && health.recentLogs) || [],
      errors: snap.errors || [],
      live: !!(snap.orders || snap.health),
    };
  }

  return {
    CFG_KEY: CFG_KEY,
    DEFAULT_TTL_MS: DEFAULT_TTL_MS,
    normalizeConfig: normalizeConfig,
    maskKey: maskKey,
    requestBody: requestBody,
    createClient: createClient,
    loadSnapshot: loadSnapshot,
    healthLines: healthLines,
    healthSummary: healthSummary,
    orderBuckets: orderBuckets,
    todayRows: todayRows,
    mapOrder: mapOrder,
    mapOrders: mapOrders,
    mapClaim: mapClaim,
    slaDueFrom: slaDueFrom,
    dashboardState: dashboardState,
    ageMin: ageMin,
    ageText: ageText,
    parseMs: parseMs,
  };
}));
