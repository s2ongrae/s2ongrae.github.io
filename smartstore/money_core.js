/* money_core.js — [정산] 탭의 돈 계산과 리뷰 답글 초안 (브라우저·노드 공용, 화면을 만지지 않는다)
 * 지출 장부 한 벌: { 번호: [날짜, 종류, 금액, 상품코드, 메모, 적은 시각(ms)] } — 지운 줄은 종류가 '' 로 남는다.
 * 기기 두 대에서 적어도 줄마다 나중에 적은 쪽이 남는다. 시트에는 한 달씩 Settings.LEDGER_YYYYMM 에 적는다.
 * 모르는 도매값을 0 으로 치지 않는다. 모르는 주문은 남은 돈에서 빼고 몇 건인지 말한다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.V3Money = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KINDS = [['AD', '광고비'], ['PACK', '포장재'], ['SAMPLE', '샘플·촬영'], ['RETURN', '반품 택배비'], ['POINT', '리뷰 포인트'], ['ETC', '그 밖에']];
  const KIND_LABEL = Object.fromEntries(KINDS);
  const MEMO_MAX = 40;
  const AMOUNT_MAX = 100000000;
  const SHEET_CELL_MAX = 48000; // 시트 한 칸은 5만 자까지
  const LEDGER_KEY = /^LEDGER_\d{6}$/;
  const KEEP_MARGIN = 15;       // CLAUDE.md 절대 규칙 9 — 등록 기준과 같은 숫자
  const RETURN_STOP = 5;        // 한 달 반품 5건이면 판매중지 검토 (smartstore-ops 5장)
  const FEE_SLACK_PCT = 2;      // 수수료는 들어온 길에 따라 달라 이만큼은 같은 것으로 본다

  const ID = /^[a-z0-9]{6,24}$/;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const list = (v) => (Array.isArray(v) ? v : []);
  const val = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const sum = (rows, f) => rows.reduce((a, r) => a + (f(r) || 0), 0);
  const oneLine = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
  const realDay = (d) => DAY.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
  const kstMonth = (at) => { const t = Date.parse(at); return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 7) : null; };
  const kstDate = (at) => { const t = Date.parse(at); return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ''; };
  const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;

  /* ── 지출 장부 ── */
  function safeDay(d) { try { return realDay(String(d)); } catch (e) { return false; } }
  function checkEntry(e, today) {
    const amount = val(String((e || {}).a == null ? '' : e.a).replace(/[,\s원]/g, ''));
    if (!KIND_LABEL[e.k]) return { ok: false, error: '무엇에 쓴 돈인지 골라 주세요' };
    if (!(amount > 0)) return { ok: false, error: '금액을 적어 주세요' };
    if (amount > AMOUNT_MAX) return { ok: false, error: '금액이 너무 큽니다. 다시 확인해 주세요' };
    if (!safeDay(e.d)) return { ok: false, error: '날짜를 확인해 주세요' };
    if (today && e.d > today) return { ok: false, error: '아직 오지 않은 날짜입니다' };
    return { ok: true, entry: [e.d, e.k, Math.round(amount), oneLine(e.p, 30), oneLine(e.m, MEMO_MAX)] };
  }
  const addEntry = (ledger, id, entry, at) => Object.assign({}, ledger, { [id]: entry.concat(at) });
  function removeEntry(ledger, id, at) {
    const row = (ledger || {})[id];
    return row ? Object.assign({}, ledger, { [id]: [row[0], '', 0, '', '', at] }) : (ledger || {});
  }
  /** 모양이 다른 줄은 버린다. 글 자체를 못 읽으면 null — 빈 장부로 덮어쓰지 않게 부르는 쪽이 멈춘다 */
  function parseLedger(text) {
    if (text === null || text === undefined || text === '') return {};
    let raw;
    try { raw = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return null; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    Object.keys(raw).forEach((id) => {
      const r = raw[id];
      if (!ID.test(id) || !Array.isArray(r) || r.length !== 6 || !safeDay(r[0]) || !Number.isFinite(r[5])) return;
      if (r[1] === '') { out[id] = [r[0], '', 0, '', '', r[5]]; return; }
      const c = checkEntry({ d: r[0], k: r[1], a: r[2], p: r[3], m: r[4] });
      if (c.ok) out[id] = c.entry.concat(r[5]);
    });
    return out;
  }
  function mergeLedger(a, b) {
    const out = Object.assign({}, a);
    Object.keys(b || {}).forEach((id) => { if (!out[id] || b[id][5] > out[id][5]) out[id] = b[id]; });
    return out;
  }
  const sameLedger = (a, b) => {
    const ka = Object.keys(a || {});
    return ka.length === Object.keys(b || {}).length && ka.every((id) => b[id] && b[id][5] === a[id][5]);
  };
  function splitByMonth(ledger) {
    const out = {};
    Object.keys(ledger || {}).forEach((id) => {
      const key = `LEDGER_${ledger[id][0].slice(0, 4)}${ledger[id][0].slice(5, 7)}`;
      (out[key] = out[key] || {})[id] = ledger[id];
    });
    return out;
  }
  function monthEntries(ledger, ym) {
    return Object.keys(ledger || {}).filter((id) => ledger[id][1] && ledger[id][0].slice(0, 7) === ym)
      .map((id) => { const r = ledger[id]; return { id, date: r[0], kind: r[1], label: KIND_LABEL[r[1]], amount: r[2], sku: r[3], memo: r[4], at: r[5] }; })
      .sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
  }

  /* ── 남은 돈 ── */
  /** 홈의 예상 순익(V3Core.linkOrder)·agent/vat.js 와 같은 식: (매출 - 도매값 - 수수료) × 10/11 - 반품충당.
   *  반올림도 똑같이 한 번만 하고, 그 차이를 부가세 줄에 담아 화면의 줄을 더하면 남은 돈이 나온다 */
  function orderMoney(o, rates) {
    const amount = val(o.amount) || 0;
    const supply = o.est ? val(o.est.supplyKrw) : val(o.supplyCost);
    const rawFee = val(o.fee) != null ? val(o.fee) : amount * rates.feePct / 100;
    const rawReserve = amount * rates.reservePct / 100;
    const fee = Math.round(rawFee);
    const reserve = Math.round(rawReserve);
    const vat = supply == null ? null : amount - supply - fee - reserve - Math.round((amount - supply - rawFee) * 10 / 11 - rawReserve);
    return { amount, supply, fee, reserve, vat };
  }
  /** 반품비는 매출의 몇 %를 미리 떼어 둔다. 실제로 적은 반품비가 더 크면 그 금액을 쓴다 — 두 번 빼지 않는다 */
  function tally(moneys, spent) {
    const known = moneys.filter((m) => m.supply != null);
    const t = {
      count: moneys.length, unknown: moneys.length - known.length,
      revenue: sum(moneys, (m) => m.amount), knownRevenue: sum(known, (m) => m.amount),
      supply: sum(known, (m) => m.supply), fee: sum(known, (m) => m.fee), vat: sum(known, (m) => m.vat),
      returns: Math.max(sum(known, (m) => m.reserve), sum(spent, (e) => (e.kind === 'RETURN' ? e.amount : 0))),
      expense: sum(spent, (e) => (e.kind === 'RETURN' ? 0 : e.amount)),
    };
    t.left = t.knownRevenue - t.supply - t.fee - t.vat - t.returns - t.expense; // 쓴 돈에 든 부가세는 증빙이 있어야 돌려받으므로 빼 주지 않는다
    t.marginPct = t.knownRevenue > 0 ? Math.round((t.left / t.knownRevenue) * 1000) / 10 : null;
    return t;
  }
  const ratesOf = (r) => ({ feePct: val((r || {}).feePct) == null ? 4.95 : val(r.feePct), reservePct: val((r || {}).reservePct) == null ? 4 : val(r.reservePct) });

  function monthBoard(d) {
    const rates = ratesOf(d.rates);
    const orders = list(d.orders).filter((o) => kstMonth(o.paidAt) === d.ym);
    const spent = monthEntries(d.ledger, d.ym);
    const byKind = KINDS.map(([kind, label]) => ({ kind, label, amount: sum(spent, (e) => (e.kind === kind ? e.amount : 0)) })).filter((k) => k.amount);
    const oldest = list(d.orders).map((o) => kstDate(o.paidAt)).filter(Boolean).sort()[0] || '';
    return Object.assign(tally(orders.map((o) => orderMoney(o, rates)), spent), {
      ym: d.ym, entries: spent, byKind, spentAll: sum(spent, (e) => e.amount),
      partial: Boolean(d.truncated && oldest && oldest >= `${d.ym}-01`),
    });
  }

  /* ── 상품 성적표 ── */
  function verdictOf(r) {
    if (r.returnCount >= RETURN_STOP) return ['STOP', `이달 반품이 ${r.returnCount}건입니다. 판매중지부터 생각하세요`];
    if (!r.count && !r.returnCount) return ['WAIT', `${won(r.spent)} 썼고 아직 팔리지 않았습니다`];
    if (r.count && r.unknown === r.count) return ['UNKNOWN', '도매값을 몰라 판단하지 않습니다'];
    if (r.left < 0) return ['STOP', '팔수록 손해입니다. 값이나 지출부터 고치세요'];
    if (r.returnCount >= 2 && (r.returnCount / r.sold) * 100 > 6) return ['FIX', `${r.sold}건 중 ${r.returnCount}건이 반품입니다. 이유부터 보세요`];
    if (r.marginPct != null && r.marginPct < KEEP_MARGIN) return ['FIX', `부가세까지 빼고 남는 비율이 기준 ${KEEP_MARGIN}%보다 낮습니다`];
    if (r.count >= 3) return ['KEEP', '계속 팔아도 됩니다'];
    return ['EARLY', `아직 ${r.count}건이라 더 지켜보세요`];
  }
  const VERDICT_ORDER = ['STOP', 'FIX', 'WAIT', 'KEEP', 'EARLY', 'UNKNOWN'];
  /** 한 달 치 상품별 판매·반품·지출을 모아 계속 팔지 말한다. 팔리지도 돈이 들지도 않은 상품은 넣지 않는다 */
  function productBoard(d) {
    const rates = ratesOf(d.rates);
    const by = {};
    const row = (sku, name) => { const k = sku || name; return by[k] || (by[k] = { sku: sku || '', name, qty: 0, moneys: [], returned: {} }); };
    const nameOf = {};
    list(d.products).forEach((p) => { nameOf[p.sku] = p.name; });
    const of = (o) => { const sku = (o.src && o.src.sku) || o.sku || ''; return row(sku, nameOf[sku] || o.name || '(상품명 없음)'); };
    const inMonth = (o) => kstMonth(o.paidAt) === d.ym;
    const known = {};
    list(d.orders).forEach((o) => {
      known[o.productOrderId] = o;
      if (inMonth(o)) { const r = of(o); r.qty += val(o.qty) || 1; r.moneys.push(orderMoney(o, rates)); }
    });
    list(d.returned).filter(inMonth).forEach((o) => { of(o).returned[o.productOrderId] = 1; });
    list(d.claims).filter((c) => /반품|RETURN|CHANGE_OF_MIND|DEFECT/.test(String(c.type || ''))).forEach((c) => {
      const o = known[c.productOrderId];
      if (o && inMonth(o)) of(o).returned[c.productOrderId] = 1;
    });
    const spent = monthEntries(d.ledger, d.ym).filter((e) => e.sku);
    spent.forEach((e) => row(e.sku, nameOf[e.sku] || e.sku));
    return Object.keys(by).map((k) => {
      const r = by[k];
      const mine = spent.filter((e) => e.sku && e.sku === r.sku);
      const out = Object.assign(tally(r.moneys, mine), { sku: r.sku, name: r.name, qty: r.qty, returnCount: Object.keys(r.returned).length, spent: sum(mine, (e) => e.amount) });
      out.sold = out.count + Object.keys(r.returned).filter((id) => !known[id]).length; // 반품이 끝나 주문 목록에서 빠진 것까지
      const [level, text] = verdictOf(out);
      return Object.assign(out, { level, text });
    }).sort((a, b) => VERDICT_ORDER.indexOf(a.level) - VERDICT_ORDER.indexOf(b.level) || b.left - a.left);
  }

  /* ── 정산 파일 ── */
  const COLS = {
    no: ['상품주문번호'],
    order: ['주문번호'],
    net: ['정산예정금액', '정산완료금액', '실정산금액', '최종정산금액', '정산금액'],
    base: ['정산기준금액', '상품결제금액', '결제금액', '판매금액', '매출금액'],
    date: ['정산완료일', '정산예정일', '정산일', '정산기준일'],
    name: ['상품명'],
  };
  const head = (v) => String(v == null ? '' : v).replace(/[()[\]\s]/g, '');
  function mapCols(row) {
    const cells = list(row).map(head);
    const map = {};
    const used = {};
    [true, false].forEach((exact) => Object.keys(COLS).forEach((f) => {
      if (map[f] != null) return;
      COLS[f].some((name) => {
        const i = cells.findIndex((c, n) => c && !used[n] && (exact ? c === name : c.includes(name) && !(f === 'order' && c.includes('상품주문번호'))));
        if (i >= 0) { map[f] = i; used[i] = true; }
        return i >= 0;
      });
    }));
    return map;
  }
  const numberOf = (v) => { if (typeof v === 'number') return Number.isFinite(v) ? v : null; const s = String(v == null ? '' : v).replace(/[₩,원\s]/g, ''); return s && Number.isFinite(Number(s)) ? Number(s) : null; };
  function dayText(v) {
    if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
    const m = /(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})/.exec(String(v == null ? '' : v));
    return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
  }
  /**
   * 정산 표 → 주문별 정산액. 주문번호·상품명·금액·날짜만 꺼내고 구매자 이름 같은 칸은 읽어 두지 않는다.
   * 열 이름을 못 찾으면 지어내지 않고 PICK 을 돌려준다 — 화면에서 사람이 고른다.
   * @param {{row:number,no:number,net:number}} pick 사람이 고른 칸
   */
  function readSettle(matrix, pick) {
    const rows = list(matrix);
    let at = -1;
    let map = {};
    if (pick) { at = pick.row; map = { no: pick.no, net: pick.net }; } else {
      for (let i = 0; i < Math.min(15, rows.length) && at < 0; i += 1) {
        // 제목이 두 줄로 나뉜 표: 아래 줄이 비었으면 윗줄 이름을 쓴다
        const two = list(rows[i]).map((c, n) => head((rows[i + 1] || [])[n]) || c);
        [[rows[i], i], [two, i + 1]].some(([r, end]) => {
          const m = mapCols(r);
          if ((m.no == null && m.order == null) || m.net == null) return false;
          map = m; at = end;
          return true;
        });
      }
    }
    if (at < 0) {
      const texts = (r) => list(r).filter((c) => typeof c === 'string' && head(c) && !/^[\d.,-]+$/.test(head(c))).length;
      const guess = rows.slice(0, 15).reduce((best, r, i) => (texts(r) > texts(rows[best]) ? i : best), 0);
      if (!rows.length || texts(rows[guess]) < 2) return { ok: false, code: 'EMPTY' };
      return { ok: false, code: 'PICK', row: guess, headers: list(rows[guess]).map((c, i) => ({ i, name: oneLine(c, 30) })).filter((h) => h.name) };
    }
    const byOrder = map.no == null;
    const key = byOrder ? map.order : map.no;
    const out = {};
    let broken = 0;
    rows.slice(at + 1).forEach((r) => {
      const no = String(r[key] == null ? '' : r[key]).trim();
      if (/^\d(\.\d+)?e\+\d+$/i.test(no)) { broken += 1; return; }
      const net = numberOf(r[map.net]);
      if (!/^[A-Za-z0-9-]{6,}$/.test(no) || !/\d/.test(no) || net == null) return;
      const t = out[no] || (out[no] = { no, date: '', base: null, net: 0, name: '' });
      t.net += net;
      if (map.base != null) { const b = numberOf(r[map.base]); if (b != null) t.base = (t.base || 0) + b; }
      const d = map.date == null ? '' : dayText(r[map.date]);
      if (d > t.date) t.date = d;
      if (map.name != null && !t.name) t.name = oneLine(r[map.name], 60);
    });
    const found = Object.keys(out).map((k) => out[k]);
    if (!found.length) return { ok: false, code: broken ? 'BROKEN_NUMBERS' : 'EMPTY' };
    return { ok: true, byOrder, broken, rows: found };
  }

  /** 우리가 셈한 금액과 실제 정산액을 맞춰 보고 다른 것만 꺼낸다 */
  function compareSettle(file, orders, ratesIn) {
    const rates = ratesOf(ratesIn);
    const mine = {};
    list(orders).forEach((o) => {
      const k = file.byOrder ? o.orderId : o.productOrderId;
      if (!k) return;
      const m = orderMoney(o, rates);
      const t = mine[k] || (mine[k] = { amount: 0, fee: 0, name: o.name, id: o.productOrderId, stage: o.stage, paidAt: o.paidAt });
      t.amount += m.amount; t.fee += m.fee;
    });
    const rows = list(file.rows).map((r) => {
      const o = mine[r.no];
      const amount = o ? o.amount : r.base;
      const expected = o ? o.amount - o.fee : r.base > 0 ? Math.round(r.base * (1 - rates.feePct / 100)) : null;
      const diff = expected == null ? null : r.net - expected;
      const slack = amount > 0 ? Math.max(100, amount * FEE_SLACK_PCT / 100) : 100;
      const state = r.net < 0 ? 'BACK' : diff == null ? 'UNKNOWN' : diff < -slack ? 'LESS' : diff > slack ? 'MORE' : 'OK';
      return { no: r.no, date: r.date, net: r.net, amount, expected, diff, state, name: o ? o.name : r.name || '', id: o ? o.id : '' };
    });
    const of = (s) => rows.filter((r) => r.state === s);
    // 뗀 비율은 주문마다 셈해 가운데 값을 쓴다 — 한 건이 크게 달라도 전체가 높아 보이지 않게
    const pcts = rows.filter((r) => r.net > 0 && r.amount > 0).map((r) => (1 - r.net / r.amount) * 100).sort((a, b) => a - b);
    const mid = pcts.length ? (pcts[(pcts.length - 1) >> 1] + pcts[pcts.length >> 1]) / 2 : null;
    const dates = rows.map((r) => r.date).filter(Boolean).sort();
    const last = dates[dates.length - 1] || '';
    // 자동 구매확정까지 넉넉히 20일. 그보다 오래된 배송 주문이 파일에 없으면 한 번 볼 만하다
    const limit = last ? new Date(Date.parse(`${last}T00:00:00Z`) - 20 * 86400000).toISOString().slice(0, 10) : '';
    const inFile = new Set(rows.map((r) => r.no));
    const missing = !limit ? [] : Object.keys(mine).filter((k) => !inFile.has(k) && ['IN_TRANSIT', 'CONFIRMED'].includes(mine[k].stage))
      .map((k) => ({ no: k, id: mine[k].id, name: mine[k].name, amount: mine[k].amount, date: kstDate(mine[k].paidAt) }))
      .filter((o) => o.date && o.date <= limit && o.date >= (dates[0] ? new Date(Date.parse(`${dates[0]}T00:00:00Z`) - 20 * 86400000).toISOString().slice(0, 10) : ''));
    return {
      count: rows.length, from: dates[0] || '', to: last, net: sum(rows, (r) => r.net),
      feePct: mid == null ? null : Math.round(mid * 100) / 100, ourFeePct: rates.feePct,
      check: of('LESS').sort((a, b) => a.diff - b.diff), back: of('BACK'), more: of('MORE'),
      okCount: of('OK').length, unknown: of('UNKNOWN').length, missing,
    };
  }

  /* ── 리뷰 답글 초안 ── */
  // 다친 사람이나 동물이 있거나 불이 난 이야기는 답글보다 판매를 멈추는 일이 먼저다
  const DANGER = /다쳤|다쳐|다침|삼켰|삼킨|삼켜|화상|감전|연기가|불이 붙|불이 났|피가 나|응급실|병원에/;
  // [좋다는 말, 그때 답할 말, 나쁘다는 말, 그때 답할 말] — 배송이 빨랐다는 리뷰에 늦어서 죄송하다고 하지 않게 나눠 본다
  const TOPICS = [
    [/재구매|또 살|또 샀|또 주문|하나 더 (샀|주문)|추가로 (샀|주문)/, '다시 찾아 주셔서 더 고맙습니다.', null, ''],
    [null, '', /파손|깨져|깨진|부서|찢어|찢긴|불량|고장|망가|흠집|안 ?돼요|작동(이|을)? 안/, '받으신 상품에 문제가 있어 많이 속상하셨을 것 같습니다.'],
    [null, '', /다른 (게|것|상품|색)|잘못 왔|오배송|빠져 있|누락/, '주문하신 것과 다르게 도착했다면 바로잡아 드리겠습니다.'],
    [/(배송|택배|도착).{0,8}(빠르|빨라|빨랐|빨리|금방)|(빠른|빨리|금방) ?(배송|도착|왔)/, '빨리 받아 보셨다니 다행입니다.', /(배송|택배|도착).{0,8}(늦|느리|느려|안 ?와|오래|지연)|늦게 (왔|도착)/, '받으시기까지 오래 기다리시게 해 죄송합니다.'],
    [/냄새.{0,6}(안 ?나|없)/, '냄새 걱정 없이 쓰고 계신다니 다행입니다.', /냄새.{0,6}(나|심|독|고약|지독)/, '냄새로 불편하셨다니 죄송합니다. 상태를 확인하고 싶습니다.'],
    [/(사이즈|크기).{0,8}(딱|맞|적당|좋)/, '크기가 잘 맞는다니 다행입니다.', /(생각보다|너무|좀|많이).{0,6}(작|커요|크네|큰)|(사이즈|크기).{0,8}(작|안 ?맞)/, '크기가 생각하신 것과 달라 아쉬우셨을 것 같습니다.'],
    [/(색|색상|모양|디자인).{0,8}(예쁘|예뻐|이쁘|이뻐|좋|마음에)/, '색과 모양이 마음에 드셨다니 기쁩니다.', /(사진|색|색상).{0,8}(달라|다르|다릅|틀려)/, '사진으로 보신 것과 달라 실망하셨을 것 같습니다.'],
    [/(냥|고양이|강아지|댕댕|아이).{0,14}(좋아|잘 ?(놀|써|쓰|자|들어)|환장|만족)/, '아이가 잘 쓰고 있다니 저희도 기쁩니다.', /(냥|고양이|강아지|댕댕|아이).{0,14}(안 ?(써|쓰|들어|놀)|관심(이|도)? ?없|싫어|무서워)/, '아이가 잘 쓰지 않아 아쉬우셨을 것 같습니다.'],
    [/튼튼|탄탄|견고|두툼/, '튼튼하게 느끼셨다니 다행입니다.', /약해|약하|얇아|얇네|허술|헐거|품질이|마감이 (별로|안)/, '만듦새가 기대에 못 미쳐 죄송합니다.'],
  ];
  const OPEN_GOOD = ['시간 내어 후기 남겨 주셔서 고맙습니다.', '써 보신 이야기를 들려주셔서 고맙습니다.', '정성껏 적어 주신 후기 잘 읽었습니다.'];
  const CLOSE_GOOD = ['쓰시다가 궁금한 점이 생기면 톡톡으로 편하게 물어봐 주세요.', '불편한 점이 생기면 언제든 톡톡으로 알려 주세요.', '오래 잘 쓰시길 바랍니다.'];
  const CLOSE_BAD = '톡톡으로 사진이나 상황을 알려 주시면 교환이나 반품을 바로 도와드리겠습니다.';
  const MASK_PHONE = /0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g;

  /** @returns {{level:'GOOD'|'HOLD'|'DANGER', draft:string, steps:string[]}} HOLD·DANGER 는 답글보다 먼저 할 일이 있다 */
  function replyDraft(input) {
    const text = oneLine((input || {}).text, 1000);
    const star = val((input || {}).star);
    const danger = DANGER.test(text);
    const low = danger || (star != null && star <= 3);
    const lines = (bad) => TOPICS.filter((t) => t[bad ? 2 : 0] && t[bad ? 2 : 0].test(text) && !(!bad && t[2] && t[2].test(text))).map((t) => t[bad ? 3 : 1]).slice(0, 2);
    const pick = (arr) => arr[Array.from(text).reduce((a, c) => (a * 31 + c.codePointAt(0)) % 9973, 7) % arr.length];
    if (low) {
      return {
        level: danger ? 'DANGER' : 'HOLD',
        draft: danger ? '많이 놀라셨을 텐데 괜찮으신지 걱정됩니다. 톡톡으로 상황을 알려 주시면 바로 확인하고 도와드리겠습니다.' : ['불편을 드려 죄송합니다.', ...lines(true), CLOSE_BAD].join(' '),
        steps: danger
          ? ['이 상품 판매를 멈출지 바로 정하세요.', '톡톡으로 다친 곳이 없는지, 어떤 상황이었는지 먼저 물어보세요.', '사진을 받아 도매처에 알리고, 같은 상품 주문을 확인하세요.', '답글은 상황을 안 뒤에 올리세요.']
          : ['톡톡으로 먼저 어떤 점이 불편했는지 물어보세요.', '교환이나 반품이 필요하면 그것부터 처리하세요.', '해결한 뒤에 아래 답글을 고쳐서 올리세요.'],
      };
    }
    return { level: 'GOOD', draft: [pick(OPEN_GOOD), ...lines(false), pick(CLOSE_GOOD)].join(' '), steps: [] };
  }
  /** 클로드 같은 AI 에게 더 다듬어 달라고 할 때 붙여 넣을 글 */
  function replyPrompt(input) {
    const text = oneLine((input || {}).text, 1000).replace(MASK_PHONE, '(번호 가림)');
    return ['스마트스토어 리뷰에 달 답글을 써 줘.', '', `별점: ${val((input || {}).star) || '모름'}`, `리뷰: ${text}`, `지금 초안: ${replyDraft(input).draft}`, '',
      '지킬 것', '- 두세 문장, 존댓말, 리뷰에 나온 이야기를 한 가지는 짚기', '- 별점을 올려 달라거나 리뷰를 지워 달라고 하지 않기', '- 확인하지 않은 효과나 성능을 말하지 않기', '- 이름, 전화번호, 주문번호를 쓰지 않기'].join('\n');
  }

  /* ── 글과 표로 내보내기 ── */
  /** 오늘 상황을 글로. AI 나 가족에게 그대로 붙여 보낼 수 있게 주문번호와 구매자 정보는 넣지 않는다 */
  function dayBrief(d) {
    const money = (n) => (d.hideMoney ? '' : ` ${won(n)}`);
    const s = d.sales;
    const lines = [`${d.store} ${Number(d.date.slice(5, 7))}월 ${Number(d.date.slice(8, 10))}일 상황`, ''];
    if (!d.known) lines.push('- 주문을 읽지 못해 판매와 할 일은 모름');
    else {
      lines.push(`- 오늘 판매 ${s.today.count}건${money(s.today.amount)}, 어제 ${s.yesterday.count}건${money(s.yesterday.amount)}`,
        `- 최근 7일 ${s.week.count}건${money(s.week.amount)}, 그 앞 7일 ${s.prevWeek.count}건${money(s.prevWeek.amount)}`);
      if (!d.hideMoney) lines.push(`- 이번 달 남은 돈 ${won(d.month.left)} (쓴 돈 ${won(d.month.spentAll)})`);
      lines.push(`- 도매 주문 넣을 것 ${d.supplier.buy.length}건, 송장 받을 것 ${d.supplier.invoice.length}건, 발주 멈출 것 ${d.supplier.stop.length}건, 처리할 반품·교환 ${d.claims}건`);
    }
    const names = (rows, f) => rows.slice(0, 5).map(f).concat(rows.length > 5 ? [`  - 그 밖에 ${rows.length - 5}개`] : []);
    if (d.supplier.stock.length) lines.push(`- 도매 품절로 재입고를 볼 상품 ${d.supplier.stock.length}종`);
    if (d.fix.length) lines.push('- 손볼 상품', ...names(d.fix, (r) => `  - ${r.name}: ${d.hideMoney ? r.text.replace(/[\d,]+원/g, '얼마') : r.text}`));
    if (d.todo.length) lines.push('- 오픈 준비로 오늘 할 일', ...names(d.todo, (t) => `  - ${t}`));
    return lines.concat('', '이 상황에서 오늘 먼저 할 일 세 가지를 이유와 함께 순서대로 알려 줘.').join('\n');
  }
  const cell = (v) => { const s = String(v == null ? '' : v); const safe = /^[=+\-@\t]/.test(s) && !/^-?\d+$/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  /** 세금 신고 때 볼 표. 구매자 정보는 넣지 않는다 */
  function monthCsv(d) {
    const rates = ratesOf(d.rates);
    const sales = list(d.orders).filter((o) => kstMonth(o.paidAt) === d.ym).map((o) => { const m = orderMoney(o, rates); return [kstDate(o.paidAt), '판매', o.name, o.productOrderId, m.amount, m.supply == null ? '모름' : m.supply, m.fee, '']; });
    const spent = monthEntries(d.ledger, d.ym).map((e) => [e.date, '지출', e.label, e.sku, -e.amount, '', '', e.memo]);
    return '\uFEFF' + [['날짜', '구분', '내용', '번호', '금액', '도매값(예상)', '수수료(예상)', '메모']].concat(sales.concat(spent).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))).map((r) => r.map(cell).join(',')).join('\r\n');
  }

  return {
    KINDS, KIND_LABEL, LEDGER_KEY, SHEET_CELL_MAX,
    checkEntry, addEntry, removeEntry, parseLedger, mergeLedger, sameLedger, splitByMonth, monthEntries,
    monthBoard, productBoard, readSettle, compareSettle, replyDraft, replyPrompt, dayBrief, monthCsv, kstMonth,
  };
}));
