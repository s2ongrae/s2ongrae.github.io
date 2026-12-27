/* prep_core.js — [오픈 준비] 탭의 계산 (브라우저·노드 공용, 화면을 만지지 않는다)
 * 체크 기록 한 벌: { 항목번호: [값, 적은 시각(ms)] }
 *   t: 할 일 · r: 다시 여는 상품 · c: 확인할 것 · s: 찍을 사진 · x: 보낸 글  → 값 1/0
 *   a: 공급처 답(글) · d: 새 상품 등록 끝 1/0 · n: 리뷰 개수(숫자)
 * 기기 두 대에서 적어도 항목마다 나중에 적은 쪽이 남는다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.V3Prep = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ANSWER_MAX = 200;
  const ID = /^[a-z]:[A-Za-z0-9_:]{1,40}$/;
  const list = (v) => (Array.isArray(v) ? v : []);
  const valueOf = (marks, id) => { const m = (marks || {})[id]; return m ? m[0] : null; };
  const isOn = (marks, id) => valueOf(marks, id) === 1;

  function cleanValue(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.max(0, Math.min(99999, Math.round(v))) : 0;
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, ANSWER_MAX);
  }
  function setMark(marks, id, value, at) {
    if (!ID.test(id)) return marks || {};
    return Object.assign({}, marks, { [id]: [cleanValue(value), at] });
  }
  /** 모양이 다른 줄은 버린다. 글 자체를 못 읽으면 null — 빈 기록으로 덮어쓰지 않게 부르는 쪽이 멈춘다 */
  function parseMarks(text) {
    if (text === null || text === undefined || text === '') return {};
    let raw;
    try { raw = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return null; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    Object.keys(raw).forEach((id) => {
      const m = raw[id];
      if (ID.test(id) && Array.isArray(m) && Number.isFinite(m[1]) && ['number', 'string'].includes(typeof m[0])) out[id] = [cleanValue(m[0]), m[1]];
    });
    return out;
  }
  function mergeMarks(a, b) {
    const out = Object.assign({}, a);
    Object.keys(b || {}).forEach((id) => { if (!out[id] || b[id][1] > out[id][1]) out[id] = b[id]; });
    return out;
  }
  const sameMarks = (a, b) => {
    const ka = Object.keys(a || {});
    return ka.length === Object.keys(b || {}).length && ka.every((id) => b[id] && b[id][0] === a[id][0] && b[id][1] === a[id][1]);
  };

  /** 할 일 — 날짜가 된 것부터. 문서에서 이미 끝낸 항목은 화면에서 되돌리지 않은 한 끝난 것으로 본다 */
  function todoView(groups, marks, today) {
    const rows = list(groups).map((g) => {
      const items = list(g.items).map((it) => { const m = valueOf(marks, it.id); return Object.assign({}, it, { on: m === null ? Boolean(it.done) : m === 1 }); });
      const left = items.filter((x) => !x.on);
      const state = !left.length ? 'DONE' : !g.from ? 'LATER' : g.from <= today ? 'NOW' : 'LATER';
      return Object.assign({}, g, { items, left: left.length, state, late: Boolean(left.length && g.to && g.to < today) });
    });
    const flat = rows.flatMap((g) => g.items);
    const due = rows.filter((g) => g.state === 'NOW').flatMap((g) => g.items.filter((x) => !x.on).map((item) => ({ item, group: g })));
    return { groups: rows, due, total: flat.length, done: flat.filter((x) => x.on).length, next: rows.find((g) => g.state === 'LATER') || null };
  }

  /** 클로드에게 그대로 붙여 넣는 부탁 */
  const askText = (it) => `스마트스토어 할 일 "${it.title}"을 docs/REOPEN_RUNBOOK.md 에 적힌 대로 해 줘. 스토어에 쓰는 일은 하기 전에 먼저 물어보고, 끝나면 결과를 쉬운 말로 알려 줘.`;

  function reopenView(rows, marks, opts) {
    const o = opts || {};
    const all = list(rows).map((r) => { const left = r.steps.filter((s) => !isOn(marks, s.id)).length; return Object.assign({}, r, { left }); });
    const q = String(o.q || '').replace(/\s/g, '').toLowerCase();
    const hit = (r) => !q || (r.name + r.steps[0].text + r.code + r.no).replace(/\s/g, '').toLowerCase().includes(q);
    return {
      rows: all.filter((r) => (o.filter === 'LEFT' ? r.left > 0 : true) && hit(r)),
      total: all.length, done: all.filter((r) => !r.left).length,
    };
  }

  const itemView = (it, marks) => Object.assign({}, it, {
    leftConfirm: it.confirm.filter((c) => !isOn(marks, c.id)).length,
    leftShots: it.shots.filter((s) => !isOn(marks, s.id)).length,
    listed: isOn(marks, `d:${it.code}`),
  });
  /** 시세를 본 지 며칠 지났나 */
  const marketAge = (it, today) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${it.market.at}T00:00:00Z`)) / 86400000);

  function itemsView(items, marks, opts) {
    const o = opts || {};
    const all = list(items).map((it) => itemView(it, marks));
    const q = String(o.q || '').replace(/\s/g, '').toLowerCase();
    const FILTER = { FIRST: (x) => x.first, CONFIRM: (x) => x.leftConfirm > 0, SHOTS: (x) => x.leftShots > 0, READY: (x) => !x.leftConfirm && !x.leftShots && !x.listed, LISTED: (x) => x.listed };
    const count = (k) => (FILTER[k] ? all.filter(FILTER[k]).length : all.length);
    const rows = all.filter((x) => (FILTER[o.filter] ? FILTER[o.filter](x) : true))
      .filter((x) => !q || (x.label + x.name + x.code).replace(/\s/g, '').toLowerCase().includes(q))
      .sort((a, z) => (a.listed - z.listed) || (z.first - a.first) || (z.profit - a.profit));
    return {
      rows, count, total: all.length, listed: all.filter((x) => x.listed).length,
      leftConfirm: all.reduce((n, x) => n + x.leftConfirm, 0), leftShots: all.reduce((n, x) => n + x.leftShots, 0),
    };
  }

  /** 받은 답을 상품별로 모은 글 — AI 나 다른 사람에게 그대로 넘긴다 */
  function answersText(items, marks) {
    return list(items).map((it) => {
      const lines = it.confirm.map((c) => { const a = valueOf(marks, c.id.replace(/^c:/, 'a:')); return a ? `- ${c.text}\n  → ${a}` : null; }).filter(Boolean);
      return lines.length ? `[${it.code}] ${it.label}\n${lines.join('\n')}` : null;
    }).filter(Boolean).join('\n\n');
  }
  const answerCount = (items, marks) => list(items).reduce((n, it) => n + it.confirm.filter((c) => valueOf(marks, c.id.replace(/^c:/, 'a:'))).length, 0);
  const specText = (it) => it.spec.map(([k, v]) => `${k}: ${v}`).join('\n');

  function reviewView(review, marks) {
    const r = review || { wave: [], rest: [] };
    const wave = list(r.wave).map((w) => {
      const n = Number(valueOf(marks, w.id)) || 0;
      return Object.assign({}, w, { n, pct: Math.min(100, Math.round((n / r.goal) * 100)), stage: n >= r.goal ? 'GOAL' : n >= r.adStart ? 'AD' : 'COLLECT' });
    });
    return { wave, total: wave.reduce((a, w) => a + w.n, 0), adReady: wave.filter((w) => w.stage !== 'COLLECT').length };
  }

  return { ANSWER_MAX, valueOf, isOn, setMark, parseMarks, mergeMarks, sameMarks, todoView, askText, reopenView, itemsView, itemView, marketAge, answersText, answerCount, specText, reviewView };
}));
