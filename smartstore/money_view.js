/* money_view.js — [정산] 탭의 남은 돈·쓴 돈·상품 성적표·정산 파일, [클레임·CS] 탭의 리뷰 답글. 계산은 money_core.js.
 * app_v3.js 보다 먼저 읽힌다. $·esc·secret 같은 도우미는 app_v3.js 것을 부를 때 쓴다.
 *
 * 쓴 돈은 이 기기에 적고, 시트가 연결돼 있으면 Settings.LEDGER_YYYYMM 에도 적어 폰과 PC 가 같게 한다.
 * 정산 파일은 이 기기에서만 읽고 주문번호·상품명·날짜·금액만 남긴다. 리뷰 답글은 초안만 만들고 올리지 않는다.
 */
'use strict';

const Money = window.V3Money;
const LEDGER_LS = 'myohan.v3.ledger';
const SETTLE_LS = 'myohan.v3.settleFile';
const VERDICT = { STOP: ['crit', '멈추기'], FIX: ['warn', '고치기'], WAIT: ['warn', '안 팔림'], KEEP: ['good', '계속'], EARLY: ['mute', '지켜보기'], UNKNOWN: ['mute', '모름'] };

let LEDGER = null;
let MONEY_YM = null;       // 보고 있는 달. null 이면 이번 달
let LEDGER_KIND = 'AD';
let LEDGER_UNDO = null;    // 방금 지운 줄
let LEDGER_SYNC = 'LOCAL'; // LOCAL(이 기기만) · SAVING · SAVED · FAILED
let SCORE_ALL = false;
let SETTLE_PICK = null;    // 열 이름을 못 찾아 사람이 고르는 중인 표
let REPLY_STAR = 5;
let ledgerTimer = null;
let ledgerBusy = false;
let ledgerAgain = false;

const isDemo = () => DATA_MODE === 'DEMO';
const kstToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const thisMonth = () => kstToday().slice(0, 7);
const moneyMonth = () => MONEY_YM || thisMonth();
const monthName = (ym) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
const shiftMonth = (ym, n) => { const d = new Date(`${ym}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const dayLabel = (iso) => (iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '');

function ledgerNow() {
  if (isDemo()) { // 예시 화면은 예시 지출로 그린다. 내 장부는 건드리지 않는다
    const d = kstToday();
    return { demo01: [d, 'AD', 12000, '', '검색광고', 1], demo02: [d, 'PACK', 4800, '', '박스 20장', 2] };
  }
  if (!LEDGER) LEDGER = Money.parseLedger(readLS(LEDGER_LS, {})) || {};
  return LEDGER;
}
const moneyInput = (v, ym) => ({ orders: v.orders, returned: v.returned, claims: v.claims, products: v.products, truncated: v.truncated, ledger: ledgerNow(), ym: ym || moneyMonth(), rates: costRates() });

/* ─────────── 저장 ─────────── */
function saveLedger(next) {
  LEDGER = next;
  writeLS(LEDGER_LS, LEDGER);
  if (!ensureGasClient()) { LEDGER_SYNC = 'LOCAL'; return; }
  LEDGER_SYNC = 'SAVING';
  clearTimeout(ledgerTimer);
  ledgerTimer = setTimeout(() => { syncLedger().catch(() => {}); }, 1200);
}

/** 시트의 장부를 먼저 읽어 합친 뒤, 달라진 달만 적는다 — 다른 기기에서 적은 줄을 지우지 않는다 */
async function syncLedger() {
  const client = isDemo() ? null : ensureGasClient();
  if (!client || !client.loadSettings) return;
  if (ledgerBusy) { ledgerAgain = true; return; }
  ledgerBusy = true;
  try {
    const settings = await client.loadSettings();
    const remote = {};
    Object.keys(settings).filter((k) => Money.LEDGER_KEY.test(k)).forEach((k) => {
      remote[k] = Money.parseLedger(settings[k]);
      if (!remote[k]) throw new Error(`시트의 ${k} 를 읽을 수 없습니다`);
    });
    const had = ledgerNow();
    LEDGER = Object.values(remote).reduce(Money.mergeLedger, had);
    if (!Money.sameLedger(LEDGER, had)) writeLS(LEDGER_LS, LEDGER);
    const months = Money.splitByMonth(LEDGER);
    for (const k of Object.keys(months)) {
      if (Money.sameLedger(months[k], remote[k] || {})) continue;
      const text = JSON.stringify(months[k]);
      if (text.length > Money.SHEET_CELL_MAX) throw new Error('한 달 기록이 시트 한 칸보다 깁니다');
      await client.saveSetting(k, text);
    }
    LEDGER_SYNC = 'SAVED';
    refreshMoney();
  } catch (e) {
    LEDGER_SYNC = 'FAILED';
    renderLedgerSync();
  }
  ledgerBusy = false;
  if (ledgerAgain) { ledgerAgain = false; syncLedger().catch(() => {}); }
}

function renderLedgerSync() {
  $('#lgSync').textContent = isDemo() ? '예시입니다. 여기서 적은 것은 저장하지 않습니다.' : {
    LOCAL: '이 기기에만 저장됩니다. 시트를 연결하면 폰과 PC 가 같아집니다.', SAVING: '저장하는 중입니다.',
    SAVED: '시트에 저장했습니다. 다른 기기에서도 같게 보입니다.', FAILED: '시트에 저장하지 못해 이 기기에만 남겼습니다. 다음 새로고침 때 다시 보냅니다.',
  }[LEDGER_SYNC];
}

function refreshMoney() {
  const v = view();
  renderMoney(v);
  if (v.known.orders) renderSales(v);
}

/* ─────────── 정산 탭 ─────────── */
function renderMoney(v) {
  renderMoneyCard(v);
  renderLedger(v);
  renderScore(v);
  renderSettleFile(v);
  renderReply();
}

function renderMoneyCard(v) {
  const ym = moneyMonth();
  const b = Money.monthBoard(moneyInput(v));
  const known = v.known.orders;
  const rows = [
    known ? ['매출', b.knownRevenue, 'in', `${b.count - b.unknown}건`] : null,
    known ? ['도매값과 배송비', b.supply, '', ''] : null,
    known ? ['네이버 수수료', b.fee, '', `${costRates().feePct}%로 셈`] : null,
    known ? (b.vat < 0 ? ['돌려받을 부가세', -b.vat, 'plus', ''] : ['부가세', b.vat, '', '신고할 때 냄']) : null,
    ['반품에 드는 돈', b.returns, '', known ? `매출의 ${costRates().reservePct}%를 미리 뺌` : '적은 금액'],
    ['쓴 돈', b.expense, '', b.byKind.filter((k) => k.kind !== 'RETURN').map((k) => k.label).join(', ')],
  ].filter((r) => r && (r[1] || r[2] === 'in'));
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const notes = [
    !known ? '주문을 읽지 못해 쓴 돈만 셌습니다. 시트를 연결하면 판매도 함께 계산합니다.' : '',
    b.unknown ? `도매값을 모르는 주문 ${b.unknown}건(${secret(b.revenue - b.knownRevenue, '원')})은 여기에 넣지 않았습니다.` : '',
    known && b.partial ? '시트가 최근 100건만 보내 줘서 이 달 앞부분 주문이 빠졌을 수 있습니다.' : '',
    known && b.vat > 0 ? '부가세는 7월과 1월에 신고하면서 냅니다. 그때까지 통장에 있어도 쓰지 말고 남겨 두세요.' : '',
    known && b.count ? '도매값, 수수료, 부가세는 예상입니다. 실제로 들어온 돈은 정산 파일로 맞춰 보세요.' : '',
  ].filter(Boolean);
  $('#moneyCard').innerHTML = `
    <div class="mo-h"><button class="icon-btn" type="button" data-money-month="-1" aria-label="앞 달 보기">‹</button><h2>${monthName(ym)}</h2><button class="icon-btn" type="button" data-money-month="1" aria-label="다음 달 보기"${ym >= thisMonth() ? ' disabled' : ''}>›</button></div>
    <div class="big mo-big"><span>${known ? '남은 돈' : '쓴 돈'}</span><b class="${known && b.left < 0 ? 'neg' : ''}">${secret(known ? b.left : b.spentAll, '원')}</b></div>
    <p class="big-sub">${known ? (b.count ? `${b.count}건 팔림${b.marginPct == null ? '' : ` · 매출의 ${b.marginPct}%가 남음`}` : b.spentAll ? '아직 판매가 없어 쓴 돈만 있습니다' : '아직 판매도 쓴 돈도 없습니다') : `${b.entries.length}건 적음`}</p>
    ${rows.some((r) => r[1]) ? `<div class="mo-rows">${rows.map(([label, amount, kind, sub]) => `<div class="mo-r ${kind}"><span>${label}${sub ? ` <small>${esc(sub)}</small>` : ''}</span><b>${kind || !amount || MASK ? '' : '-'}${secret(amount, '원')}</b><i style="width:${Math.max(amount ? 1 : 0, (amount / max) * 100)}%"></i></div>`).join('')}</div>` : ''}
    ${notes.map((n) => `<p class="note">${n}</p>`).join('')}
    ${b.count || b.entries.length ? '<button class="btn ghost block" type="button" data-money="csv" style="margin-top:12px">이 달 내역을 엑셀용 파일로 받기</button>' : ''}`;
}

function renderLedger(v) {
  const ym = moneyMonth();
  const rows = Money.monthEntries(ledgerNow(), ym);
  $('#lgKinds').innerHTML = Money.KINDS.map(([k, label]) => `<button type="button" class="chip" data-money-kind="${k}" aria-pressed="${LEDGER_KIND === k}">${label}</button>`).join('');
  if (!$('#lgDate').value) $('#lgDate').value = kstToday();
  $('#lgDate').max = kstToday();
  const sku = $('#lgSku');
  if (document.activeElement !== sku) { // 고르는 중이면 목록을 바꾸지 않는다
    const picked = sku.value;
    sku.innerHTML = '<option value="">상품 전체에 쓴 돈</option>' + (v.products || []).map((p) => `<option value="${esc(p.sku)}">${esc(p.name)}</option>`).join('');
    sku.value = picked;
  }
  const name = {};
  (v.products || []).forEach((p) => { name[p.sku] = p.name; });
  const total = rows.reduce((a, r) => a + r.amount, 0);
  $('#lgHint').textContent = rows.length ? `${Number(ym.slice(5))}월 ${rows.length}건` : '';
  $('#lgList').innerHTML = `${LEDGER_UNDO ? '<div class="lg-undo"><span>지웠습니다</span><button class="btn ghost tiny" type="button" data-money="undo">되돌리기</button></div>' : ''}
    ${rows.length ? `<h3 class="sub-h">${monthName(ym)}에 쓴 돈<small>${secret(total, '원')}</small></h3>${rows.map((r) => `<div class="lg-r"><span><b>${r.label}</b><small>${esc([dayLabel(r.date), r.memo, r.sku ? (name[r.sku] || r.sku) : ''].filter(Boolean).join(' · '))}</small></span><strong>${secret(r.amount, '원')}</strong><button class="btn ghost tiny" type="button" data-money-del="${esc(r.id)}" aria-label="${esc(`${r.label} ${MASK ? '' : r.amount + '원 '}지우기`)}">지우기</button></div>`).join('')}`
    : `<div class="empty">${monthName(ym)}에 적은 돈이 없습니다.<br>샘플을 사거나 박스를 산 것부터 적어 두면 진짜 남은 돈이 나옵니다.</div>`}`;
  renderLedgerSync();
}

function addLedger() {
  const res = Money.checkEntry({ d: $('#lgDate').value, k: LEDGER_KIND, a: $('#lgAmount').value, p: $('#lgSku').value, m: $('#lgMemo').value }, kstToday());
  $('#lgErr').textContent = res.ok ? '' : res.error;
  if (!res.ok) return;
  if (isDemo()) { toast('예시 화면에서는 저장하지 않습니다'); return; }
  const now = Date.now();
  const id = now.toString(36) + Math.random().toString(36).slice(2, 6).padEnd(4, '0');
  LEDGER_UNDO = null;
  MONEY_YM = res.entry[0].slice(0, 7) === thisMonth() ? null : res.entry[0].slice(0, 7); // 지난달 것을 적었으면 그 달을 보여 준다
  saveLedger(Money.addEntry(ledgerNow(), id, res.entry, now));
  $('#lgAmount').value = '';
  $('#lgMemo').value = '';
  $('#lgSku').value = ''; // 다음에 적을 돈이 엉뚱한 상품에 붙지 않게
  refreshMoney();
  toast(`${Money.KIND_LABEL[res.entry[1]]} ${fmt(res.entry[2])}원을 적었습니다`);
}

function removeLedger(id) {
  if (isDemo()) { toast('예시 화면에서는 지우지 않습니다'); return; }
  const row = ledgerNow()[id];
  if (!row) return;
  LEDGER_UNDO = { id, entry: row.slice(0, 5) };
  saveLedger(Money.removeEntry(ledgerNow(), id, Date.now()));
  refreshMoney();
}

function renderScore(v) {
  const ym = moneyMonth();
  const rows = v.known.orders ? Money.productBoard(moneyInput(v)) : [];
  const sold = new Set(rows.filter((r) => r.count).map((r) => r.sku));
  const idle = (v.products || []).filter((p) => p.status !== 'SUSPENSION' && p.status !== 'DRAFT' && !sold.has(p.sku)).length;
  const shown = SCORE_ALL ? rows : rows.slice(0, 6);
  $('#scoreCard').innerHTML = `<div class="card-t"><h2>상품 성적표</h2><span class="hint">${rows.length ? `${Number(ym.slice(5))}월 ${rows.length}종` : ''}</span></div>
    ${rows.length ? shown.map((r) => {
      const [tone, label] = VERDICT[r.level];
      const facts = [r.sold ? `${r.count}건 팔림` : '', r.returnCount ? `반품 ${r.returnCount}건` : '', r.count && r.unknown < r.count && r.marginPct != null ? `${r.marginPct}% 남음` : ''].filter(Boolean).join(' · ');
      return `<button class="sc" type="button"${r.sku ? ` data-product="${esc(r.sku)}"` : ''}><span class="pill ${tone}">${label}</span><span class="n">${esc(r.name)}</span><b class="${r.left < 0 ? 'neg' : ''}">${r.count && r.unknown === r.count ? '—' : secret(r.left, '원')}</b><span class="m">${esc(MASK ? r.text.replace(/[\d,]+원/g, '•••') : r.text)}${facts ? `<small>${facts}</small>` : ''}</span></button>`;
    }).join('') + (rows.length > shown.length ? `<button class="more" type="button" data-money="scoreall">${rows.length - shown.length}종 더 보기 ›</button>` : '')
      + (idle ? `<p class="note">판매중인데 이 달에 아직 안 팔린 상품이 ${idle}종 있습니다.</p>` : '')
    : `<div class="empty">${v.known.orders ? `${monthName(ym)}에 팔린 상품이 없습니다.<br>팔리기 시작하면 상품마다 남은 돈을 셈해 계속 팔지, 고칠지, 멈출지 알려 줍니다.${isDemo() ? '' : '<br><button class="btn ghost tiny" type="button" data-example="1">예시로 보기</button>'}` : '시트를 연결하면 상품마다 남은 돈을 셈합니다.'}</div>`}`;
}

/* ─────────── 정산 파일 ─────────── */
/** 예시 화면은 예시 정산으로 같은 표를 그린다 */
function settleFileNow(v) {
  if (isDemo()) return { ok: true, byOrder: false, rows: v.settlements.map((s) => ({ no: String(s.orderId), date: s.settleDate, base: null, net: s.actualKrw })) };
  const saved = readLS(SETTLE_LS, null);
  return saved && Array.isArray(saved.rows) ? { ok: true, byOrder: saved.byOrder, rows: saved.rows.map((r) => ({ no: r[0], date: r[1], base: r[2], net: r[3], name: r[4] })) } : null;
}

function renderSettleFile(v) {
  const el = $('#sfResult');
  if (SETTLE_PICK) {
    const opts = () => `<option value="">고르기</option>${SETTLE_PICK.headers.map((h) => `<option value="${h.i}">${esc(h.name)}</option>`).join('')}`;
    el.innerHTML = `<div class="sf-pick"><b>열 이름을 못 알아봤습니다</b><p class="note">아래 두 가지만 골라 주세요.</p>
      <div class="field"><label for="sfNo">주문번호가 있는 칸</label><select id="sfNo">${opts()}</select></div>
      <div class="field"><label for="sfNet">들어온 금액이 있는 칸</label><select id="sfNet">${opts()}</select></div>
      <button class="btn primary block" type="button" data-money="pick" style="margin-top:10px">이대로 읽기</button></div>`;
    $('#sfHint').textContent = '';
    return;
  }
  const f = settleFileNow(v);
  if (!f || !f.rows.length) { el.innerHTML = ''; $('#sfHint').textContent = ''; return; }
  const c = Money.compareSettle(f, v.orders, costRates());
  $('#sfHint').textContent = c.from ? `${dayLabel(c.from)} ~ ${dayLabel(c.to)}` : `${c.count}건`;
  const row = (r, right, sub) => `<div class="lg-r"><span><b>${esc(r.name || '우리 목록에 없는 주문')}</b><small>${esc([r.no, dayLabel(r.date), sub].filter(Boolean).join(' · '))}</small></span><strong>${right}</strong><button class="btn ghost tiny" type="button" data-copytext="${esc(r.no)}">번호 복사</button></div>`;
  const group = (title, side, rows) => (rows.length ? `<h3 class="sub-h">${title} ${rows.length}건<small>${side}</small></h3>${rows.slice(0, 20).join('')}${rows.length > 20 ? `<p class="note">${rows.length - 20}건이 더 있습니다. 위에서부터 확인하세요.</p>` : ''}` : '');
  const over = c.feePct != null && c.feePct > c.ourFeePct + 0.5;
  el.innerHTML = `
    <div class="tiles sf-t"><div><i>들어온 돈</i><b>${secret(c.net, '원')}</b><span>${c.count}건</span></div><div><i>보통 뗀 비율</i><b>${c.feePct == null ? '—' : `${c.feePct}%`}</b><span>계산은 ${c.ourFeePct}%</span></div><div><i>확인할 것</i><b>${c.check.length + c.missing.length}건</b><span>${c.okCount}건은 맞음</span></div></div>
    ${over ? `<div class="banner demo"><div>주문마다 뗀 비율이 계산보다 ${Math.round((c.feePct - c.ourFeePct) * 10) / 10}%p 높습니다. 상품마다 남는 돈이 그만큼 적습니다.</div></div>` : ''}
    ${group('덜 들어온 주문', '예상과의 차이', c.check.map((r) => row(r, secret(r.diff, '원'), MASK ? '' : `예상 ${fmt(r.expected)} · 실제 ${fmt(r.net)}`)))}
    ${group('아직 안 들어온 것 같은 주문', '보낸 지 20일 넘음', c.missing.map((r) => row(r, secret(r.amount, '원'), '파일에 없음')))}
    ${group('돌려준 돈', '반품·취소', c.back.map((r) => row(r, secret(r.net, '원'), '')))}
    ${group('더 들어온 주문', '예상과의 차이', c.more.map((r) => row(r, `${MASK ? '' : '+'}${secret(r.diff, '원')}`, '')))}
    ${!c.check.length && !c.missing.length && c.okCount ? '<p class="note"><b>덜 들어온 주문이 없습니다.</b></p>' : ''}
    ${c.unknown ? `<p class="note">${c.unknown}건은 우리 주문 목록에 없고 판매금액 칸도 없어 맞춰 보지 못했습니다.</p>` : ''}
    <p class="note">수수료는 손님이 들어온 길에 따라 달라서 판매금액의 2%까지는 맞는 것으로 봅니다.</p>
    ${isDemo() ? '' : '<button class="btn ghost tiny" type="button" data-money="settleclear" style="margin-top:8px">읽은 내용 지우기</button>'}`;
}

/** 파일 → 표. 구매자 이름이 든 표 전체는 어디에도 저장하지 않는다 */
async function settleMatrix(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const U = window.V3Upload;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const sheets = await U.readXlsx(bytes, U.browserInflate);
    return sheets.sort((a, b) => b.rows.length - a.rows.length)[0].rows;
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('LOCKED');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { text = new TextDecoder('euc-kr').decode(bytes); }
  return U.parseCsv(text);
}

function takeSettle(matrix, pick) {
  const res = Money.readSettle(matrix, pick);
  if (res.code === 'PICK') { SETTLE_PICK = Object.assign(res, { matrix }); renderSettleFile(view()); return; }
  if (!res.ok) {
    SETTLE_PICK = null;
    renderSettleFile(view());
    openSheet(`<h3>정산 내역을 읽지 못했습니다</h3><p>${res.code === 'BROKEN_NUMBERS' ? '엑셀에서 다시 저장하면서 주문번호가 2.02E+15 처럼 줄었습니다. 판매자센터에서 받은 파일을 그대로 올려 주세요.' : '주문번호와 정산금액이 있는 표가 아닙니다. 판매자센터의 정산 내역에서 주문별(건별) 파일을 받아 올려 주세요.'}</p>`);
    return;
  }
  SETTLE_PICK = null;
  writeLS(SETTLE_LS, { savedAt: new Date().toISOString(), byOrder: res.byOrder, rows: res.rows.slice(0, 3000).map((r) => [r.no, r.date, r.base, r.net, r.name]) });
  renderSettleFile(view());
  toast(`${res.rows.length}건을 맞춰 봤습니다`);
}

async function readSettleFile(file) {
  if (!file) return;
  if (isDemo()) { toast('예시 화면에서는 파일을 읽지 않습니다'); return; }
  try { takeSettle(await settleMatrix(file)); } catch (e) {
    openSheet(`<h3>파일을 열지 못했습니다</h3><p>${e && e.message === 'LOCKED' ? '암호가 걸렸거나 옛 형식(.xls)입니다. 엑셀에서 열어 암호 없이 .xlsx 로 저장하거나, 표를 복사해 아래 칸에 붙여 넣으세요.' : '파일이 깨졌거나 처음 보는 형식입니다. 표를 복사해 아래 칸에 붙여 넣어 보세요.'}</p>`);
  }
}

/* ─────────── 리뷰 답글 ─────────── */
function renderReply() {
  const text = $('#rpText').value.trim();
  $('#rpStars').innerHTML = [5, 4, 3, 2, 1].map((n) => `<button type="button" class="chip" data-money-star="${n}" aria-pressed="${REPLY_STAR === n}">${n}점</button>`).join('');
  if (!text) { $('#rpOut').innerHTML = ''; return; }
  const r = Money.replyDraft({ star: REPLY_STAR, text });
  $('#rpOut').innerHTML = `${r.level === 'GOOD' ? '' : `<div class="rp-stop ${r.level === 'DANGER' ? 'crit' : ''}"><b>${r.level === 'DANGER' ? '다친 이야기가 있습니다. 답글보다 먼저 할 일' : '바로 올리지 말고 먼저 할 일'}</b><ol>${r.steps.map((s) => `<li>${s}</li>`).join('')}</ol></div>`}
    <p class="rp-d">${esc(r.draft)}</p>
    <div class="mo-b"><button class="btn ${r.level === 'GOOD' ? 'primary' : 'ghost'}" type="button" data-copytext="${esc(r.draft)}">답글 복사</button><button class="btn ghost" type="button" data-copytext="${esc(Money.replyPrompt({ star: REPLY_STAR, text }))}">AI에게 다듬어 달라고 할 글 복사</button></div>`;
}

/* ─────────── 홈 ─────────── */
/** 판매 카드 맨 아래 한 줄 — 이번 달에 진짜 남은 돈 */
function moneyLine(v) {
  const b = Money.monthBoard(moneyInput(v, thisMonth()));
  return `<div class="mo-line"><button type="button" class="mo-go" data-money="open"><span>이번 달 남은 돈</span><b class="${b.left < 0 ? 'neg' : ''}">${secret(b.left, '원')}</b><small>${b.spentAll ? `쓴 돈 ${secret(b.spentAll, '원')} 뺌` : '쓴 돈은 아직 안 적음'} ›</small></button>
    <div class="mo-b"><button class="btn ghost tiny" type="button" data-money="write">쓴 돈 적기</button><button class="btn ghost tiny" type="button" data-money="brief">오늘 상황 복사</button></div></div>`;
}

function briefNow() {
  const v = view();
  const p = typeof prepData === 'function' ? prepData() : null;
  return Money.dayBrief({
    store: storeName(), date: kstToday(), known: v.known.orders, hideMoney: MASK, sales: v.sales, supplier: v.supplier,
    month: Money.monthBoard(moneyInput(v, thisMonth())), claims: v.claims.filter((c) => c.status === 'OPEN').length,
    fix: v.known.orders ? Money.productBoard(moneyInput(v, thisMonth())).filter((r) => ['STOP', 'FIX', 'WAIT'].includes(r.level)) : [],
    todo: p ? Prep.todoView(p.todo, prepMarks(), prepToday()).due.map((d) => d.item.title) : [],
  });
}

function saveCsv() {
  const ym = moneyMonth();
  const url = URL.createObjectURL(new Blob([Money.monthCsv(moneyInput(view()))], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `판매와쓴돈_${ym}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** app_v3.js 의 클릭 처리에서 부른다. 처리했으면 true */
function moneyClick(ev) {
  const hit = (attr) => ev.target.closest(`[data-${attr}]`);
  let el = hit('money-kind');
  if (el) { LEDGER_KIND = el.dataset.moneyKind; renderLedger(view()); return true; }
  if ((el = hit('money-star'))) { REPLY_STAR = Number(el.dataset.moneyStar); renderReply(); return true; }
  if ((el = hit('money-del'))) { removeLedger(el.dataset.moneyDel); return true; }
  if ((el = hit('money-month'))) {
    const next = shiftMonth(moneyMonth(), Number(el.dataset.moneyMonth));
    MONEY_YM = next >= thisMonth() ? null : next;
    LEDGER_UNDO = null;
    SCORE_ALL = false;
    renderMoney(view());
    return true;
  }
  if (!(el = hit('money'))) return false;
  const what = el.dataset.money;
  if (what === 'open' || what === 'write') {
    MONEY_YM = null;
    renderMoney(view());
    goTab('settle');
    if (what === 'write') { $('#ledgerCard').scrollIntoView({ block: 'start' }); $('#lgAmount').focus({ preventScroll: true }); }
  } else if (what === 'brief') copyText(briefNow());
  else if (what === 'csv') saveCsv();
  else if (what === 'scoreall') { SCORE_ALL = true; renderScore(view()); }
  else if (what === 'undo' && LEDGER_UNDO) {
    const u = LEDGER_UNDO;
    LEDGER_UNDO = null;
    saveLedger(Money.addEntry(ledgerNow(), u.id, u.entry, Date.now()));
    refreshMoney();
  } else if (what === 'pick') {
    const no = $('#sfNo').value;
    const net = $('#sfNet').value;
    if (no === '' || net === '' || no === net) { toast('서로 다른 두 칸을 골라 주세요'); return true; }
    takeSettle(SETTLE_PICK.matrix, { row: SETTLE_PICK.row, no: Number(no), net: Number(net) });
  } else if (what === 'settleclear') { localStorage.removeItem(SETTLE_LS); renderSettleFile(view()); }
  return true;
}

/** 입력칸 배선 — app_v3.js 의 on() 이 있어야 해서 거기서 한 번 부른다 */
function wireMoney() {
  on('#lgAdd', 'click', addLedger);
  ['lgAmount', 'lgMemo'].forEach((id) => on('#' + id, 'keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) addLedger(); }));
  on('#sfFile', 'change', (e) => { readSettleFile(e.target.files && e.target.files[0]); e.target.value = ''; });
  on('#sfParse', 'click', () => {
    const text = $('#sfPaste').value.trim();
    if (!text) { toast('붙여 넣은 표가 없습니다'); return; }
    if (isDemo()) { toast('예시 화면에서는 읽지 않습니다'); return; }
    takeSettle(window.V3Upload.parseCsv(text));
    $('#sfPaste').value = '';
  });
  on('#rpText', 'input', renderReply);
}
