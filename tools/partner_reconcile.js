#!/usr/bin/env node
'use strict';
/**
 * 파트너스 정산 대사 — 프로그램 정산서 vs 포털 `Rewards_Log` 를 **±0원**으로 맞춘다.
 *
 * 왜 필요한가
 *   파트너스 수익은 프로그램 대시보드에서만 확정된다(로그인 UI 라 자동 수집 불가).
 *   그래서 사람이 정산서 숫자를 옮겨 적고, 이 스크립트가 `Rewards_Log`(kind='affiliate')와
 *   비교해 **왜 다른지**를 세 갈래(취소·반품 / 원천세 3.3% / 이월)로 가른다.
 *   기록을 대신 쓰지는 않는다 — 고칠 것이 있으면 `actions` 로 알려 주기만 한다.
 *
 * 정산 주기 (2026-12-08 기준)
 *   · 매월 15일 — 네이버 쇼핑커넥트 (22일 마감 → 익월 15일 입금)
 *   · 매월 25일 — 쿠팡 파트너스 · 세시간전 (마감일은 프로그램 공지 확인)
 *
 * 사용법
 *   node tools/partner_reconcile.js --input 정산.json
 *   node tools/partner_reconcile.js --input 정산.json --json            # JSON 만
 *   node tools/partner_reconcile.js --input 정산.json --out 대사.md      # 리포트 저장
 *   node tools/partner_reconcile.js --settlement 정산.json --rewards Rewards_Log.csv
 *   node tools/partner_reconcile.js --calendar --today 2026-12-15        # 그날 대사할 프로그램
 *
 * 입력 형식·판정 규칙은 `docs/PARTNER_SETTLEMENT_RECONCILIATION_SPEC.md` 가 원본이다.
 * 시험: `tests/partner_reconcile.test.js` (`npm test` 에 포함)
 */

const VERSION = '2026-12-08.v1';

// ── 프로그램 표 ────────────────────────────────────────────────────────────
//  label·payout_day 는 레이 님 오더(2026-12-08 `Q-20261208-155316-4xxb`)와
//  설계안(`work/partners-pipeline-design-20261208.md`)에서 온 값이다.
//  close_day 는 **확인된 것만** 적는다 — 모르면 null(지어내지 않는다).
const PROGRAMS = {
  naver_sc: {
    key: 'naver_sc',
    label: '네이버 쇼핑커넥트',
    payout_day: 15,
    close_day: 22,                 // 22일 마감 → 익월 15일 입금 (2026-12-08 피원 조사)
    settles_next_month: true,      // 지급月의 **직전 달** 수익을 정산한다
    aliases: ['naver_sc', 'naver_connect', 'shopping_connect', 'naver', '네이버 쇼핑커넥트', '네이버쇼핑커넥트', '쇼핑커넥트', 'naver.me'],
  },
  coupang: {
    key: 'coupang',
    label: '쿠팡 파트너스',
    payout_day: 25,
    close_day: null,               // 확인 필요 (프로그램 공지)
    settles_next_month: null,      // 확인 필요 — 달력이 월을 단정하지 않는다
    aliases: ['coupang', 'coupang_partners', '쿠팡', '쿠팡 파트너스', '쿠팡파트너스', 'coupa.ng'],
  },
  seigan: {
    key: 'seigan',
    label: '세시간전',
    payout_day: 25,
    close_day: null,
    settles_next_month: null,
    aliases: ['seigan', 'segi', '세시간전', '3시간전'],
  },
};
const PROGRAM_ORDER = ['naver_sc', 'coupang', 'seigan'];

// ── 값 다루기 ──────────────────────────────────────────────────────────────
function str(v) { return v == null ? '' : String(v).trim(); }

/** '12,500원' · '₩12,500' · 12500 → 12500 (정수 원). 못 읽으면 0. */
function won(v) {
  if (typeof v === 'number') return isFinite(v) ? Math.round(v) : 0;
  const s = str(v).replace(/[,\s₩원]/g, '').replace(/P$/i, '');
  if (!s) return 0;
  const n = Number(s);
  return isFinite(n) ? Math.round(n) : 0;
}

/** 소득세 3% + 지방소득세 10% — 원단위 절사(한국 원천징수 3.3% 의 실제 계산). */
function withholding33(gross) {
  const g = Math.max(0, Math.round(Number(gross) || 0));
  const income = Math.floor(g * 0.03);
  return income + Math.floor(income * 0.1);
}

/** '2026-11' · '2026-11-01' · '2026. 11. 15.' → '2026-11' / '2026-11-15' */
function isoDate(v) {
  const s = str(v);
  if (!s) return '';
  const m = s.match(/^(\d{4})[.\-\/]\s?(\d{1,2})(?:[.\-\/]\s?(\d{1,2}))?/);
  if (!m) return '';
  const mm = String(Number(m[2])).padStart(2, '0');
  return m[3] ? `${m[1]}-${mm}-${String(Number(m[3])).padStart(2, '0')}` : `${m[1]}-${mm}`;
}
function normMonth(v) {
  const d = isoDate(v);
  if (/^\d{4}-\d{2}$/.test(d)) return d;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d.slice(0, 7);
  return '';
}
function monthOfDate(v) {
  const d = isoDate(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(0, 7) : '';
}

/** 프로그램 이름·별칭·플랫폼 글자 → 프로그램 키. 모르면 ''. */
function normalizeProgram(v) {
  const s = str(v).toLowerCase().replace(/\s+/g, '');
  if (!s) return '';
  for (const key of PROGRAM_ORDER) {
    const p = PROGRAMS[key];
    if (s === key) return key;
    if (p.aliases.some(a => a.toLowerCase().replace(/\s+/g, '') === s)) return key;
  }
  return '';
}
function programInfo(v) {
  const key = normalizeProgram(v);
  return key ? PROGRAMS[key] : null;
}
function programLabel(v) {
  const p = programInfo(v);
  return p ? p.label : str(v);
}

/** `aff:{프로그램}:{정산월}:{정산ID}` → { program, month, id }. 형식이 다르면 null. */
function parseDedupeKey(v) {
  const s = str(v);
  const m = s.match(/^aff:([^:]+):([^:]*):?(.*)$/i);
  if (!m) return null;
  return { program: str(m[1]), month: normMonth(m[2]) || str(m[2]), id: str(m[3]) };
}
function affiliateDedupeKey(program, month, id) {
  const key = normalizeProgram(program) || str(program).toLowerCase().replace(/[:\s]+/g, '_');
  return `aff:${key}:${normMonth(month) || month}:${str(id)}`;
}

// ── Rewards_Log 행 정규화 ──────────────────────────────────────────────────
const KIND_ALIAS = {
  affiliate: 'affiliate', '제휴': 'affiliate', '파트너스': 'affiliate', '어필리에이트': 'affiliate',
  survey: 'survey', '설문': 'survey', quiz: 'quiz', '퀴즈': 'quiz',
  attendance: 'attendance', '출석': 'attendance', '출첵': 'attendance', etc: 'etc', '기타': 'etc',
};
const UNIT_ALIAS = { krw: 'KRW', '원': 'KRW', won: 'KRW', rp: 'KRW', point: 'POINT', '포인트': 'POINT', p: 'POINT' };
const STATUS_ALIAS = {
  done: 'done', '완료': 'done', running: 'running', '진행 중': 'running', '진행중': 'running',
  planned: 'planned', '예정': 'planned', failed: 'failed', '실패': 'failed',
  deleted: 'deleted', '지움': 'deleted', '삭제': 'deleted',
};

function normalizeRewardRow(r) {
  r = r || {};
  const unitRaw = str(r.unit).toLowerCase();
  const kindRaw = str(r.kind).toLowerCase();
  const statusRaw = str(r.status).toLowerCase();
  return {
    id: str(r.id),
    date: isoDate(r.date),
    kind: KIND_ALIAS[kindRaw] || kindRaw,
    platform: str(r.platform),
    label: str(r.label),
    amount: won(r.amount),
    unit: UNIT_ALIAS[unitRaw] || (unitRaw ? unitRaw.toUpperCase() : 'KRW'),
    status: STATUS_ALIAS[statusRaw] || statusRaw,
    memo: str(r.memo),
    dedupe_key: str(r.dedupe_key),
    source: str(r.source),
  };
}

function splitCsvLine(line, delim) {
  const out = []; let cur = ''; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/** 시트에서 복사한 표(머리글 줄 있음) → 객체 배열. 탭·쉼표 둘 다 받는다. */
function parseCsv(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() !== '');
  if (!lines.length) return [];
  const delim = lines[0].split('\t').length > lines[0].split(',').length ? '\t' : ',';
  const headers = splitCsvLine(lines[0], delim).map(h => h.trim().toLowerCase());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delim);
    const o = {};
    headers.forEach((h, j) => { o[h] = str(cells[j]); });
    rows.push(o);
  }
  return rows;
}

/** `Rewards_Log` CSV/TSV → 정규화된 기록 행. 머리글이 없으면 던진다. */
function parseRewardsCsv(text) {
  const raw = parseCsv(text);
  if (!raw.length) return [];
  const first = raw[0];
  if (!('id' in first) || !('amount' in first)) {
    throw new Error('Rewards_Log 표의 머리글(id·amount …)을 찾지 못했어요 — 14칸 머리글 줄까지 함께 복사해 주세요.');
  }
  return raw.map(normalizeRewardRow);
}

// ── 행 ↔ 프로그램·정산월 ───────────────────────────────────────────────────
function rowProgramKey(row) {
  const dk = parseDedupeKey(row.dedupe_key);
  if (dk) {
    const n = normalizeProgram(dk.program);
    return n || dk.program.toLowerCase();
  }
  return normalizeProgram(row.platform);
}
function rowMonth(row) {
  const dk = parseDedupeKey(row.dedupe_key);
  if (dk && /^\d{4}-\d{2}$/.test(dk.month)) return dk.month;
  return monthOfDate(row.date);
}

// ── 불일치 3분류 ───────────────────────────────────────────────────────────
//  diff = (Rewards_Log 완료 합계) − (정산서 지급액). 양수 = 기록이 더 많다.
//  후보를 금액으로 만들고, 후보 **조합**이 diff 와 정확히 맞는지 본다(±0원).
const CLASS_LABEL = {
  tax: '원천세 3.3%',
  cancel: '취소·반품',
  carry: '이월 (다음 달로 넘어감)',
  carry_in: '이월 (지난달 이월분이 이번에 입금)',
};

function classifyDiff(diff, cand) {
  diff = Math.round(Number(diff) || 0);
  if (diff === 0) return { status: 'match', classes: [], explained_krw: 0, residual_krw: 0, ambiguous: [] };
  const list = [
    { code: 'tax', krw: Math.max(0, won(cand.tax)), sign: 1 },
    { code: 'cancel', krw: Math.max(0, won(cand.cancel)), sign: 1 },
    { code: 'carry', krw: Math.max(0, won(cand.carry)), sign: 1 },
    { code: 'carry_in', krw: Math.max(0, won(cand.carry_in)), sign: -1 },
  ].filter(c => c.krw > 0);

  const matches = [];
  const n = list.length;
  for (let size = 1; size <= n && matches.length < 2; size++) {
    for (let mask = 0; mask < (1 << n); mask++) {
      let bits = 0, sum = 0, picked = [];
      for (let i = 0; i < n; i++) if (mask & (1 << i)) { bits++; sum += list[i].sign * list[i].krw; picked.push(list[i]); }
      if (bits !== size) continue;
      if (sum === diff) matches.push(picked);
      if (matches.length > 1) break;
    }
  }
  if (matches.length) {
    const picked = matches[0];
    return {
      status: 'explained',
      classes: picked.map(c => ({ code: c.code, label: CLASS_LABEL[c.code], krw: c.sign * c.krw, sign: c.sign })),
      explained_krw: diff,
      residual_krw: 0,
      ambiguous: matches.length > 1 ? matches[1].map(c => ({ code: c.code, label: CLASS_LABEL[c.code], krw: c.sign * c.krw })) : [],
    };
  }
  return {
    status: 'unexplained',
    classes: [],
    explained_krw: 0,
    residual_krw: diff,
    ambiguous: [],
    candidates: list.map(c => ({ code: c.code, label: CLASS_LABEL[c.code], krw: c.sign * c.krw })),
  };
}

// ── 대사 본체 ──────────────────────────────────────────────────────────────
function resolveProgramInput(p) {
  const key = normalizeProgram(p.program || p.key || p.label);
  if (!key) return { error: 'unknown_program', given: str(p.program || p.key || p.label) };
  const info = PROGRAMS[key];
  const st = p.statement && typeof p.statement === 'object' ? p.statement : p;
  const items = Array.isArray(p.items) ? p.items : (Array.isArray(st.items) ? st.items : []);
  const month = normMonth(p.settlement_month) || '';
  return { key, info, st, items, month };
}

function itemAmounts(it) {
  const gross = won(it.gross_krw != null ? it.gross_krw : it.gross);
  let cancel = won(it.cancel_krw != null ? it.cancel_krw : it.cancel);
  const carry = won(it.carry_krw != null ? it.carry_krw : it.carry);
  const carryIn = won(it.carry_in_krw != null ? it.carry_in_krw : it.carry_in);
  const status = str(it.status).toLowerCase();
  const cancelled = status === 'cancelled' || status === '취소' || status === 'canceled';
  let tax = it.tax_krw != null ? won(it.tax_krw) : null;
  let net = it.net_krw != null ? won(it.net_krw) : (it.net != null ? won(it.net) : null);
  if (cancelled) cancel = cancel || gross;
  if (net == null) {
    net = cancelled ? 0 : gross - (tax == null ? withholding33(gross) : tax) - cancel - carry + carryIn;
  }
  if (tax == null && gross) {
    const implied = gross - net - cancel - carry + carryIn;
    if (implied > 0 && implied <= gross) tax = implied;
  }
  return { gross, tax: tax || 0, cancel, carry, carryIn, net, cancelled };
}

function reconcile(input, opts) {
  opts = opts || {};
  const src = input && typeof input === 'object' ? input : {};
  const rowsAll = (Array.isArray(src.rewards) ? src.rewards : []).map(normalizeRewardRow);
  const month = normMonth(src.settlement_month || src.month);
  const report = {
    version: VERSION,
    generated_at: str(src.generated_at) || null,
    settlement_month: month || null,
    payout_date: isoDate(src.payout_date) || null,
    ok: true,
    errors: [],
    warnings: [],
    programs: [],
    totals: { statement_net_krw: 0, log_done_krw: 0, diff_krw: 0, unexplained_krw: 0, programs: 0, matched: 0, explained: 0, unexplained: 0 },
  };
  if (!month) {
    report.ok = false;
    report.errors.push({ code: 'settlement_month_required', message: 'settlement_month(예: 2026-11)가 필요해요.' });
    return report;
  }
  const list = Array.isArray(src.programs) ? src.programs : [];
  if (!list.length) {
    report.ok = false;
    report.errors.push({ code: 'programs_required', message: 'programs 에 정산서가 들어간 프로그램이 하나도 없어요.' });
    return report;
  }

  // 같은 정산을 두 줄로 적은 경우(사람이 시트를 손으로 고칠 때 생긴다) — 경고만, 합계는 그대로 센다.
  const seenKey = {};
  rowsAll.forEach(r => {
    if (r.kind !== 'affiliate' || !r.dedupe_key || r.status === 'deleted') return;
    if (seenKey[r.dedupe_key]) report.warnings.push({ code: 'duplicate_dedupe_key', dedupe_key: r.dedupe_key, ids: [seenKey[r.dedupe_key], r.id] });
    else seenKey[r.dedupe_key] = r.id;
  });

  for (const p of list) {
    const rp = resolveProgramInput(p);
    if (rp.error) {
      report.ok = false;
      report.errors.push({ code: rp.error, message: `모르는 프로그램 '${rp.given}' — ${PROGRAM_ORDER.join(' · ')} 중 하나로 적어 주세요.`, program: rp.given });
      continue;
    }
    const { key, info, st, items } = rp;
    const pMonth = rp.month || month;
    const label = str(st.label) || info.label;

    // ── 정산서 숫자 ──
    const stGross = st.gross_krw != null ? won(st.gross_krw) : (items.length ? items.reduce((s, it) => s + itemAmounts(it).gross, 0) : 0);
    const stCancel = st.cancel_krw != null ? won(st.cancel_krw) : items.reduce((s, it) => s + itemAmounts(it).cancel, 0);
    const stCarry = st.carry_krw != null ? won(st.carry_krw) : items.reduce((s, it) => s + itemAmounts(it).carry, 0);
    const stCarryIn = st.carry_in_krw != null ? won(st.carry_in_krw) : items.reduce((s, it) => s + itemAmounts(it).carryIn, 0);
    let stTax = st.tax_krw != null ? won(st.tax_krw) : null;
    let stNet = st.net_krw != null ? won(st.net_krw) : (st.net != null ? won(st.net) : null);
    if (stNet == null) {
      if (!stGross) {
        report.ok = false;
        report.errors.push({ code: 'no_statement_amount', program: key, message: `${label}: 정산서 지급액(net_krw)이나 세전 총액(gross_krw)이 필요해요.` });
        report.programs.push({ program: key, label, error: 'no_statement_amount' });
        continue;
      }
      stNet = stGross - (stTax == null ? withholding33(stGross) : stTax) - stCancel - stCarry + stCarryIn;
    }
    if (stTax == null && stGross) {
      const implied = stGross - stNet - stCancel - stCarry + stCarryIn;
      if (implied > 0 && implied <= stGross) stTax = implied;
    }
    stTax = stTax || 0;

    // ── 기록(Rewards_Log) ──
    const programRows = rowsAll.filter(r => r.kind === 'affiliate' && rowProgramKey(r) === key);
    const monthRows = programRows.filter(r => rowMonth(r) === pMonth);

    // ── 건별 대사(정산서에 정산ID 가 있을 때) ──
    //  정산ID 로 찾은 줄은 dedupe_key 의 정산월이 달라도 기록으로 인정한다(월이 틀렸다는 경고만 남긴다).
    const itemIds = new Set();
    const issues = [];
    const matchedRows = [];
    if (items.length) {
      const byId = {};
      programRows.forEach(r => {
        const dk = parseDedupeKey(r.dedupe_key);
        if (dk && dk.id) (byId[dk.id] = byId[dk.id] || []).push(r);
      });
      items.forEach(it => {
        const id = str(it.id || it.settlement_id);
        const am = itemAmounts(it);
        const memo = str(it.memo || it.label);
        if (!id) return;
        itemIds.add(id);
        const hits = (byId[id] || []).filter(r => r.status !== 'deleted');
        if (!hits.length) {
          if (am.net > 0 && str(it.status).toLowerCase() !== 'carried') {
            issues.push({
              code: 'missing_in_log', settlement_id: id, expected_krw: am.net,
              action: {
                type: 'reward_add',
                payload: {
                  kind: 'affiliate', platform: label, label: memo || `${pMonth} 정산 ${id}`,
                  amount: am.net, unit: 'KRW', status: 'done',
                  dedupe_key: affiliateDedupeKey(key, pMonth, id),
                },
              },
            });
          }
          return;
        }
        if (hits.length > 1) report.warnings.push({ code: 'duplicate_settlement_row', settlement_id: id, ids: hits.map(h => h.id) });
        hits.forEach(h => {
          matchedRows.push(h);
          if (rowMonth(h) !== pMonth) report.warnings.push({ code: 'month_mismatch', settlement_id: id, row_id: h.id, row_month: rowMonth(h), settlement_month: pMonth });
        });
        const row = hits[0];
        const rowAmt = row.amount;
        const d = rowAmt - am.net;
        if (d === 0) return;
        const iv = classifyDiff(d, { tax: am.tax, cancel: am.cancel, carry: am.carry, carry_in: am.carryIn });
        const onlyCancel = iv.classes.length === 1 && iv.classes[0].code === 'cancel';
        issues.push({
          code: iv.status === 'explained' ? 'amount_explained' : 'amount_diff',
          settlement_id: id, row_id: row.id, logged_krw: rowAmt, statement_krw: am.net, diff_krw: d,
          classes: iv.classes, status: iv.status,
          action: iv.status === 'explained'
            ? (onlyCancel
              ? {
                type: 'fix_record',
                reason: '취소·반품 — 지급되지 않은 정산이에요',
                steps: [{ action: 'reward_remove', id: row.id }],
                note: '시트에서 status 를 failed 로 바꿔도 합계에서 빠져요(지우지 않고 남길 수 있어요).',
              }
              : {
                type: 'fix_record',
                reason: `${iv.classes.map(c => c.label).join(' + ')} — 기록 금액이 정산서 지급액과 달라요`,
                steps: [
                  { action: 'reward_remove', id: row.id },
                  {
                    action: 'reward_add',
                    payload: {
                      kind: 'affiliate', platform: label, label: memo || `${pMonth} 정산 ${id}`,
                      amount: am.net, unit: 'KRW', status: 'done',
                      dedupe_key: affiliateDedupeKey(key, pMonth, id),
                    },
                  },
                ],
              })
            : null,
        });
      });
    }

    // 합계는 '이번 달 기록' + '정산ID 로 찾은 줄'을 함께 센다(둘이 겹쳐도 한 번만).
    const effectiveRows = monthRows.concat(matchedRows.filter(r => monthRows.indexOf(r) < 0));
    const doneRows = effectiveRows.filter(r => r.status === 'done' && r.unit !== 'POINT');
    const logDone = doneRows.reduce((s, r) => s + r.amount, 0);
    const diff = logDone - stNet;
    const verdict = classifyDiff(diff, { tax: stTax, cancel: stCancel, carry: stCarry, carry_in: stCarryIn });

    const strayRows = monthRows.filter(r => {
      if (!items.length) return false;
      const dk = parseDedupeKey(r.dedupe_key);
      return r.status !== 'deleted' && r.status !== 'running' && r.status !== 'planned' &&
        (!dk || !dk.id || !itemIds.has(dk.id));
    });
    if (strayRows.length) {
      issues.push({
        code: 'missing_in_statement', rows: strayRows.map(r => ({ id: r.id, amount: r.amount, status: r.status, dedupe_key: r.dedupe_key })),
        hint: '기록에는 있는데 정산서에 없는 줄이에요 — 취소·반품이면 failed, 다음 달 이월이면 running 으로 두는 것이 맞아요.',
      });
    }

    // ── 고칠 일(사람이 확인할 것) ──
    const actions = issues.map(i => i.action).filter(Boolean);
    if (verdict.status === 'unexplained') {
      const runningRows = monthRows.filter(r => r.status === 'running' || r.status === 'planned');
      const runningSum = runningRows.reduce((s, r) => s + r.amount, 0);
      if (diff < 0 && runningSum >= -diff && runningSum > 0) {
        actions.push({
          type: 'confirm_status',
          reason: '정산서는 지급됐는데 기록이 진행 중(running)이에요 — 정산서와 맞으면 done 으로 바꿔 주세요',
          rows: runningRows.map(r => r.id),
        });
      }
      if (diff > 0) {
        actions.push({
          type: 'confirm_record',
          reason: '기록이 정산서보다 많아요 — 취소·반품이면 failed, 이월이면 running 으로 바꾸거나, 정산서에 세전 금액(gross_krw)을 넣어 주세요',
        });
      } else if (!(diff < 0 && runningSum >= -diff && runningSum > 0)) {
        actions.push({ type: 'confirm_record', reason: '정산서가 기록보다 많아요 — 빠진 정산 건이 있으면 reward_add 로 넣어 주세요' });
      }
    }

    const hint = [];
    if (verdict.status === 'explained' && verdict.ambiguous.length) {
      hint.push(`차액이 두 갈래로 설명돼요(${verdict.classes.map(c => c.label).join(', ')} / ${verdict.ambiguous.map(c => c.label).join(', ')}) — 정산서를 확인해 주세요.`);
    }
    if (verdict.status === 'unexplained') {
      hint.push(`설명되지 않는 차액 ₩${fmt(diff)} — 정산서와 기록을 나란히 보고 사람이 판단해야 해요.`);
      const c = verdict.candidates || [];
      if (c.length) hint.push(`정산서에 적힌 후보: ${c.map(x => `${x.label} ₩${fmt(x.krw)}`).join(' · ')}`);
    }
    if (!monthRows.length) {
      const months = Array.from(new Set(programRows.map(rowMonth).filter(Boolean))).sort();
      hint.push(months.length
        ? `${pMonth} 기준 제휴 기록이 0건이에요 — 이 프로그램 기록의 정산월: ${months.join(', ')}. dedupe_key 의 정산월이 맞는지 확인해 주세요.`
        : `${pMonth} 기준 제휴 기록이 0건이에요 — 포털에 kind='affiliate' 로 기록했는지, dedupe_key 의 정산월(${pMonth})이 맞는지 확인해 주세요.`);
    }

    report.programs.push({
      program: key,
      label,
      settlement_month: pMonth,
      payout_day: info.payout_day,
      statement: { gross_krw: stGross, tax_krw: stTax, cancel_krw: stCancel, carry_krw: stCarry, carry_in_krw: stCarryIn, net_krw: stNet },
      log: { done_krw: logDone, done_count: doneRows.length, rows: effectiveRows.length, running_krw: effectiveRows.filter(r => r.status === 'running').reduce((s, r) => s + r.amount, 0) },
      diff_krw: diff,
      status: verdict.status,
      classes: verdict.classes,
      ambiguous: verdict.ambiguous,
      residual_krw: verdict.residual_krw,
      issues,
      actions,
      hint,
    });

    report.totals.programs++;
    report.totals.statement_net_krw += stNet;
    report.totals.log_done_krw += logDone;
    report.totals.diff_krw += diff;
    report.totals.unexplained_krw += verdict.status === 'unexplained' ? Math.abs(verdict.residual_krw) : 0;
    if (verdict.status === 'match') report.totals.matched++;
    else if (verdict.status === 'explained') report.totals.explained++;
    else report.totals.unexplained++;
    if (verdict.status === 'unexplained' || issues.some(i => i.code === 'amount_diff' || i.code === 'missing_in_statement')) report.ok = false;
  }
  if (report.errors.length) report.ok = false;
  return report;
}

// ── 달력(그날 대사할 프로그램) ─────────────────────────────────────────────
function prevMonth(month) {
  const m = normMonth(month);
  if (!m) return '';
  const y = Number(m.slice(0, 4)); const mm = Number(m.slice(5, 7));
  const d = new Date(Date.UTC(y, mm - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * 그날(YYYY-MM-DD) 정산 대사할 프로그램. 지급일이 맞는 것만 돌려준다.
 * 정산 대상 월은 **확인된 프로그램만** 단정한다(네이버 쇼핑커넥트 = 직전 달). 나머지는 null + 확인 필요.
 */
function duePrograms(day) {
  const d = isoDate(day);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return [];
  const dd = Number(d.slice(8, 10));
  const thisMonth = d.slice(0, 7);
  const out = [];
  PROGRAM_ORDER.forEach(key => {
    const p = PROGRAMS[key];
    if (p.payout_day !== dd) return;
    out.push({
      program: key,
      label: p.label,
      payout_day: p.payout_day,
      settlement_month: p.settles_next_month === true ? prevMonth(thisMonth) : null,
      month_rule: p.settles_next_month === true ? '지급월의 직전 달 수익' : '프로그램 공지 확인 필요',
    });
  });
  return out;
}

// ── 리포트(마크다운) ───────────────────────────────────────────────────────
function fmt(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR'); }
function sign(n) { return n > 0 ? '+' : (n < 0 ? '−' : '±'); }
const MARK = { match: '✅ 일치', explained: '🧾 설명됨', unexplained: '⚠️ 확인 필요' };

function renderMarkdown(report) {
  if (!report || !report.programs) return '# 파트너스 정산 대사\n\n대사할 프로그램이 없어요.\n';
  const L = [];
  L.push(`# 파트너스 정산 대사 — ${report.settlement_month || '(월 미지정)'}분${report.payout_date ? ` · 지급일 ${report.payout_date}` : ''}`);
  L.push('');
  L.push('프로그램 정산서(대시보드에서 사람이 옮긴 숫자)와 포털 `Rewards_Log`(제휴 기록)를 **±0원**으로 맞춘 결과예요.');
  L.push('기록을 대신 고치지 않습니다 — 아래 「고칠 일」을 사람이 확인하고 포털에서 반영해 주세요.');
  L.push('');
  L.push(`- 정산서 지급 합계: **₩${fmt(report.totals.statement_net_krw)}**`);
  L.push(`- 기록 완료 합계: **₩${fmt(report.totals.log_done_krw)}**`);
  L.push(`- 차이: **${sign(report.totals.diff_krw)}₩${fmt(Math.abs(report.totals.diff_krw))}** ${report.ok ? '✅' : '⚠️'}`);
  L.push(`- 판정: 일치 ${report.totals.matched} · 설명됨 ${report.totals.explained} · 확인 필요 ${report.totals.unexplained}`);
  L.push('');
  if (report.errors.length) {
    L.push('## ⛔ 입력에서 막힌 것');
    report.errors.forEach(e => L.push(`- ${e.message}`));
    L.push('');
  }
  L.push('| 프로그램 | 정산서 지급 | 기록(완료) | 차이 | 판정 |');
  L.push('|---|---:|---:|---:|---|');
  report.programs.forEach(p => {
    if (p.error) { L.push(`| ${p.program} | — | — | — | ⛔ ${p.error} |`); return; }
    L.push(`| ${p.label} | ₩${fmt(p.statement.net_krw)} | ₩${fmt(p.log.done_krw)} | ${sign(p.diff_krw)}₩${fmt(Math.abs(p.diff_krw))} | ${MARK[p.status] || p.status} |`);
  });
  L.push('');
  report.programs.forEach(p => {
    if (p.error) return;
    L.push(`## ${p.label} — ${MARK[p.status] || p.status}`);
    L.push('');
    L.push(`- 정산 대상: ${p.settlement_month} · 지급일: 매월 ${p.payout_day}일`);
    if (p.statement.gross_krw) L.push(`- 정산서: 세전 ₩${fmt(p.statement.gross_krw)} · 원천세 ₩${fmt(p.statement.tax_krw)} · 취소·반품 ₩${fmt(p.statement.cancel_krw)} · 이월 ₩${fmt(p.statement.carry_krw)} → 지급 ₩${fmt(p.statement.net_krw)}`);
    else L.push(`- 정산서 지급액: ₩${fmt(p.statement.net_krw)}`);
    L.push(`- 기록: 완료 ${p.log.done_count}건 ₩${fmt(p.log.done_krw)}${p.log.running_krw ? ` · 진행 중 ₩${fmt(p.log.running_krw)}` : ''}`);
    L.push(`- 차이: ${sign(p.diff_krw)}₩${fmt(Math.abs(p.diff_krw))}`);
    if (p.classes.length) {
      L.push(`- 갈래: ${p.classes.map(c => `${c.label} ${sign(c.krw)}₩${fmt(Math.abs(c.krw))}`).join(' · ')}`);
    }
    p.hint.forEach(h => L.push(`- ${h}`));
    if (p.actions.length) {
      L.push('');
      L.push('**고칠 일**');
      p.actions.forEach(a => {
        if (a.type === 'reward_add') L.push(`- ➕ 기록 추가: ${a.payload.platform} · ₩${fmt(a.payload.amount)} · \`${a.payload.dedupe_key}\``);
        else if (a.type === 'fix_record') {
          const rm = a.steps.filter(s => s.action === 'reward_remove').map(s => s.id).join(', ');
          const add = a.steps.filter(s => s.action === 'reward_add')[0];
          L.push(`- ✏️ 기록 정정(${a.reason}): ${rm} ${add ? `지우고 ₩${fmt(add.payload.amount)} 로 다시 기록` : '지우기(또는 status=failed)'}${a.note ? ` — ${a.note}` : ''}`);
        }
        else L.push(`- 👀 ${a.reason}${a.rows ? ` (${a.rows.join(', ')})` : ''}`);
      });
    }
    const issueBullets = p.issues.filter(i => i.code === 'missing_in_log' || i.code === 'missing_in_statement' || i.code === 'amount_diff');
    if (issueBullets.length) {
      L.push('');
      L.push('**건별**');
      issueBullets.forEach(i => {
        if (i.code === 'missing_in_log') L.push(`- ${i.settlement_id}: 정산서에만 있음(₩${fmt(i.expected_krw)}) — 기록이 없어요`);
        else if (i.code === 'missing_in_statement') L.push(`- 정산서에 없음: ${i.rows.map(r => `${r.id}(₩${fmt(r.amount)}, ${r.status})`).join(', ')}`);
        else L.push(`- ${i.settlement_id}: 기록 ₩${fmt(i.logged_krw)} vs 정산서 ₩${fmt(i.statement_krw)} (${sign(i.diff_krw)}₩${fmt(Math.abs(i.diff_krw))})`);
      });
    }
    L.push('');
  });
  if (report.warnings.length) {
    L.push('## 참고');
    report.warnings.forEach(w => {
      if (w.code === 'duplicate_dedupe_key') L.push(`- 같은 정산 키가 두 줄: \`${w.dedupe_key}\` (${w.ids.join(', ')}) — 한 줄은 지워 주세요`);
      else if (w.code === 'duplicate_settlement_row') L.push(`- 정산 ${w.settlement_id} 기록이 여러 줄: ${w.ids.join(', ')}`);
      else if (w.code === 'month_mismatch') L.push(`- 정산 ${w.settlement_id} 기록(${w.row_id})의 dedupe_key 정산월이 ${w.row_month} 이에요(정산서는 ${w.settlement_month}) — 기록은 인정했지만 키를 고쳐 주세요`);
    });
    L.push('');
  }
  L.push('---');
  L.push(`파트너스 정산 대사 ${report.version} · 생성 ${report.generated_at || new Date().toISOString()}`);
  return L.join('\n') + '\n';
}

// ── CLI ────────────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { o[key] = next; i++; } else o[key] = true;
  }
  return o;
}

function readJson(file) {
  const fs = require('fs');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function main(argv) {
  const fs = require('fs');
  const args = parseArgs(argv || process.argv.slice(2));
  if (args.help || args.h) { console.log(require('fs').readFileSync(__filename, 'utf8').split('*/')[0].replace(/^[\s\S]*?\/\*\*/, '')); return 0; }

  if (args.calendar) {
    const today = isoDate(args.today) || new Date().toISOString().slice(0, 10);
    const due = duePrograms(today);
    if (args.json) { console.log(JSON.stringify({ today, due }, null, 2)); return 0; }
    console.log(`📅 ${today} 정산 대사`);
    if (!due.length) console.log('- 오늘은 정산 대사일이 아니에요 (15일 네이버 쇼핑커넥트 · 25일 쿠팡/세시간전)');
    due.forEach(d => console.log(`- ${d.label}: ${d.settlement_month ? `${d.settlement_month}분` : '정산 대상 월 확인 필요'} (${d.month_rule})`));
    return 0;
  }

  let input = null;
  try {
    if (args.input) input = readJson(args.input);
    else if (args.settlement) input = readJson(args.settlement);
    else { console.error('정산서 JSON 이 필요해요: --input <file> (또는 --settlement <file>)'); return 1; }
  } catch (e) {
    console.error('입력 JSON 을 읽지 못했어요:', e.message);
    return 1;
  }
  if (args.rewards) {
    try {
      input = Object.assign({}, input, { rewards: parseRewardsCsv(fs.readFileSync(args.rewards, 'utf8')) });
    } catch (e) {
      console.error('Rewards_Log 표를 읽지 못했어요:', e.message);
      return 1;
    }
  }
  const report = reconcile(input);
  if (args.out) fs.writeFileSync(args.out, args.json ? JSON.stringify(report, null, 2) : renderMarkdown(report), 'utf8');
  if (args.json) console.log(JSON.stringify(report, null, 2));
  else if (!args.out) process.stdout.write(renderMarkdown(report));
  if (!args.out && !args.json) {
    if (!report.ok) console.error(`\n⚠️ 확인할 것이 남았어요 (미분류 ₩${fmt(report.totals.unexplained_krw)}).`);
    else if (report.totals.diff_krw === 0) console.error('\n✅ ±0원 — 대사가 맞았어요.');
    else console.error('\n🧾 차액은 모두 설명됐어요 — 기록 정정은 포털에서 반영해 주세요.');
  }
  return report.errors.length ? 1 : (report.ok ? 0 : 2);
}

module.exports = {
  VERSION, PROGRAMS, PROGRAM_ORDER, CLASS_LABEL,
  won, withholding33, isoDate, normMonth, monthOfDate, prevMonth,
  normalizeProgram, programInfo, programLabel, parseDedupeKey, affiliateDedupeKey,
  normalizeRewardRow, parseCsv, parseRewardsCsv, rowProgramKey, rowMonth,
  classifyDiff, reconcile, duePrograms, renderMarkdown, parseArgs, main,
};

if (require.main === module) process.exit(main());
