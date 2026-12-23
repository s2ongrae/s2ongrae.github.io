/* app_v3.js — 묘한살림 운영 대시보드 v3 (9탭 — [오픈 준비]는 prep_view.js)
 * 데이터: data.enc.json (AES-GCM · PBKDF2-SHA256) → 복호화 결과는 메모리에만.
 * 계산: v3_core.js 한 벌(노드 테스트와 같은 코드). 업로드: v3_upload.js(이 기기에서만).
 *
 * 원칙
 *  - 12월(매출 0원)에는 storeMode=PRE_OPEN_PREP 로 홈을 '오픈 준비도'로 바꾼다.
 *    dataMode 기본값은 LIVE(2026-11-22 변경) — 실데이터가 없으면 0건 그대로 보여 준다.
 *    DEMO 는 합성 픽스처로 그래프·경보를 검증하는 스위치이고 [설정·시스템]에서 직접 켠다(상단 주황 배지).
 *  - 쓰기는 이 화면에서 스토어로 나가지 않는다(2027-01-02 이전 WRITE_ENABLED=false).
 *    버튼은 '무엇을 할지 안내 + 읽히는 글 복사'까지만 한다. 승인처럼 보이는데 아무 일도 안 하는 버튼은 두지 않는다.
 *  - 모르는 값은 0 이 아니라 '—'. 시트 미연결을 '이상 없음'으로 보이지 않는다(2026-12-22).
 */
'use strict';

const LS = {
  pass: 'myohan.pass',
  mask: 'myohan.mask',
  tab: 'myohan.tab.v3',
  storeMode: 'myohan.v3.storeMode',
  dataMode: 'myohan.v3.dataMode',
  dataModeVer: 'myohan.v3.dataModeVer',
  orders45: 'myohan.orders',
  closing: 'myohan.closing',
  runbook: 'myohan.runbook',
  traffic: 'myohan.v3.traffic',
  candidates: 'myohan.v3.candidates',
  resale: 'myohan.v3.resale',
  productView: 'myohan.v3.productView',
};

/* 이벤트 배선은 '요소가 있으면 건다'로 한다. 캐시 때문에 HTML 과 JS 버전이 어긋나면
 * querySelector 가 null 을 주는데, 그때 null.addEventListener 로 스크립트 전체가 죽어
 * 화면이 백지가 된다(2026-12-15 실측). 요소가 없으면 그 배선만 건너뛴다. */
function on(sel, type, fn) {
  const el = $(sel);
  if (el) el.addEventListener(type, fn);
  return el;
}

const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const Core = window.V3Core;

let MODEL = null;
let V3 = null;
let MASK = false;
let STORE_MODE = 'PRE_OPEN_PREP';
let DATA_MODE = 'LIVE';
let ORDER_FILTER = null;
let ORDER_QUERY = '';
let PRODUCT_VIEW = { q: '', filter: 'ALL', sort: 'ISSUE' }; // 필터·정렬은 이 기기에 기억, 검색어는 기억하지 않는다
let LIVE_LOADING = false;
let SALES_DAY = null; // 매출 막대에서 고른 날(없으면 오늘)
const UNDO = {};      // 이번에 '발주 완료'로 적은 주문의 원래 상태 — 되돌리기용
const PAGE = 15; // 긴 목록은 15줄씩 — 아래 카드까지 한참 내리지 않게
const SHOWN = { products: PAGE, orders: PAGE, candidates: PAGE };
let UPLOAD = null; // 업로드한 유입 데이터 {rows, channels, keywords, funnel, savedAt, source}
// 시트 직결(P0-3) — GAS 웹앱 클라이언트와 그 결과. 연결이 없으면 null 로 두고 화면이 정직하게 말한다.
const GasClient = (typeof window !== 'undefined' && window.V3Gas) ? window.V3Gas : null;
let GASCLIENT = null;
let LIVE = null;      // dashboardState 결과(5줄·4줄·실주문·실클레임)
let LIVE_AT = null;   // 마지막 시트 조회 시각(ISO)
let TABS_OPEN = false; // 준비 중 탭 펼침

const readLS = (k, f) => { try { const v = localStorage.getItem(k); return v == null ? f : JSON.parse(v); } catch (e) { return f; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 공간 없음 */ } };

/* 2026-11-22 — dataMode 기본값을 DEMO → LIVE 로 바꿨다.
 * 예전 기본값(DEMO)이 이 기기에 저장돼 있어도 사용자가 고른 값이 아니라 초기값이었으므로
 * 한 번만 지워 LIVE 로 올린다. 이후 [설정·시스템]에서 직접 고른 DEMO 는 버전 표식 덕에 그대로 남는다. */
const DATA_MODE_BASELINE = '2026-11-22-live';
function migrateDataModeBaseline() {
  try {
    if (localStorage.getItem(LS.dataModeVer) === DATA_MODE_BASELINE) return;
    if (localStorage.getItem(LS.dataMode) === JSON.stringify('DEMO')) localStorage.removeItem(LS.dataMode);
    localStorage.setItem(LS.dataModeVer, DATA_MODE_BASELINE);
  } catch (e) { /* 저장 공간 없음 */ }
}

const num = (v) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : null);
const fmt = (v) => (num(v) == null ? '—' : num(v).toLocaleString('ko-KR'));
const won = (v) => (num(v) == null ? '—' : `${num(v).toLocaleString('ko-KR')}원`);
const secret = (v, suffix) => (MASK ? '•••' : (num(v) == null ? '—' : `${fmt(v)}${suffix || ''}`));
const pct = (v) => (num(v) == null ? '—' : `${num(v)}%`);

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 1800);
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toast('복사했습니다')).catch(() => fallbackCopy(text));
  } else fallbackCopy(text);
}
function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); toast('복사했습니다'); } catch (e) { toast('복사 실패'); }
  ta.remove();
}

let sheetReturn = null; // 시트를 닫으면 눌렀던 자리로 포커스를 돌려준다
function openSheet(html) {
  $('#sheetIn').innerHTML = html + '<button class="btn ghost block" id="sheetClose" style="margin-top:10px">닫기</button>';
  if ($('#sheet').hidden) sheetReturn = document.activeElement || null;
  $('#sheet').hidden = false;
  document.body.classList.add('sheet-open');
  $('#sheetClose').onclick = closeSheet;
  const box = $('#sheetBox');
  box.scrollTop = 0;
  box.focus();
}
function closeSheet() {
  if ($('#sheet').hidden) return;
  $('#sheet').hidden = true;
  document.body.classList.remove('sheet-open');
  const back = sheetReturn;
  sheetReturn = null;
  if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
}
on('#sheet', 'click', (ev) => { if (ev.target.id === 'sheet') closeSheet(); });
on('#sheetX', 'click', closeSheet);
document.addEventListener('keydown', (ev) => {
  if ($('#sheet').hidden) return;
  if (ev.key === 'Escape') { closeSheet(); return; }
  if (ev.key !== 'Tab') return;
  // 시트가 열려 있는 동안 Tab 이 뒤 화면으로 새지 않게 한다
  const els = $$('button,a[href],input,select,textarea,summary', $('#sheetBox')).filter((e) => !e.disabled && e.offsetParent !== null);
  if (!els.length) return;
  const first = els[0], last = els[els.length - 1];
  if (ev.shiftKey && (document.activeElement === first || document.activeElement === $('#sheetBox'))) { ev.preventDefault(); last.focus(); }
  else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
});

/* ─────────────── 암호 해제 · 부팅 ─────────────── */
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function decryptPayload(payload, passphrase) {
  const salt = b64(payload.kdf.salt);
  const iv = b64(payload.cipher.iv);
  const ct = b64(payload.ct);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: payload.kdf.iterations, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt'],
  );
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return JSON.parse(new TextDecoder().decode(plain));
}

function showLock(message) {
  $('#lockScreen').hidden = false;
  $('#hdr').hidden = true;
  $('#main').hidden = true;
  document.body.classList.add('locked');
  $('#lockErr').textContent = message || '';
  setTimeout(() => { try { $('#pass').focus(); } catch (e) {} }, 120);
  MODEL = null; V3 = null;
}

function showApp() {
  $('#lockScreen').hidden = true;
  $('#lockErr').textContent = '';
  $('#hdr').hidden = false;
  $('#main').hidden = false;
  document.body.classList.remove('locked');
  migrateDataModeBaseline();
  STORE_MODE = readLS(LS.storeMode, (V3.settings || {}).storeMode || 'PRE_OPEN_PREP');
  DATA_MODE = readLS(LS.dataMode, (V3.settings || {}).dataMode || 'LIVE');
  UPLOAD = readLS(LS.traffic, null);
  PRODUCT_VIEW = Object.assign(PRODUCT_VIEW, readLS(LS.productView, {}), { q: '' });
  renderAll();
}

async function boot() {
  MASK = readLS(LS.mask, false) === true; // 암호로 이미 잠겨 있어 매출은 바로 보이는 게 기본. 가리기를 누른 기기는 그대로 가린다
  let payload;
  try {
    const res = await fetch('data.enc.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    payload = await res.json();
  } catch (e) {
    showLock('데이터 파일(data.enc.json)을 불러오지 못했습니다.');
    $('#unlockBtn').disabled = true;
    return;
  }
  const saved = readLS(LS.pass, null);
  if (saved) {
    try {
      MODEL = await decryptPayload(payload, saved);
      V3 = MODEL.v3 || {};
      showApp();
      return;
    } catch (e) { localStorage.removeItem(LS.pass); }
  }
  showLock('');
}

on('#lockForm', 'submit', async (ev) => {
  ev.preventDefault();
  const pass = $('#pass').value;
  if (!pass) return;
  $('#lockErr').textContent = '';
  $('#unlockBtn').disabled = true;
  $('#unlockBtn').textContent = '여는 중…';
  try {
    const res = await fetch('data.enc.json', { cache: 'no-store' });
    const payload = await res.json();
    MODEL = await decryptPayload(payload, pass);
    V3 = MODEL.v3 || {};
    if ($('#remember').checked) writeLS(LS.pass, pass);
    $('#pass').value = '';
    showApp();
    toast('열었습니다');
  } catch (e) {
    $('#lockErr').textContent = '암호가 맞지 않습니다.';
  } finally {
    $('#unlockBtn').disabled = false;
    $('#unlockBtn').textContent = '열기';
  }
});

on('#lockBtn', 'click', () => {
  if (confirm('잠글까요? 이 기기에 기억된 암호도 지웁니다.')) {
    localStorage.removeItem(LS.pass);
    showLock('');
  }
});

/* ─────────────── 공통: 지금 시각 기준 뷰 ─────────────── */
function view() {
  const now = Date.now();
  const bundle = V3.bundle || { orders: [], claims: [], settlements: [], traffic: [] };
  const demo = Core.materializeDemo(bundle, now);
  const live = DATA_MODE === 'LIVE';
  // 업로드한 판매자센터 유입 데이터는 실데이터다 — 모드와 상관없이 먼저 쓴다.
  const traffic = UPLOAD ? { daily: UPLOAD.rows, channels: UPLOAD.channels, keywords: UPLOAD.keywords, funnel: UPLOAD.funnel }
    : (live ? { daily: [], channels: [], keywords: [], funnel: null }
      : { daily: demo.traffic, channels: bundle.channels || [], keywords: bundle.keywords || [], funnel: bundle.funnel || null });
  const products = productsNow();
  const store = MODEL.store || {};
  const link = (o) => Core.linkOrder(o, products, { feePct: store.feeRatePct, reservePct: store.returnReservePct });
  const orders = (live ? ((LIVE && LIVE.orders) || []) : demo.orders).map(link);
  const held = (live && LIVE && LIVE.held ? LIVE.held : []).map(link);
  const liveClaims = (live && LIVE && LIVE.claims) ? LIVE.claims : [];
  const claims = (live ? liveClaims : demo.claims).map((c) => Object.assign({}, c, { sla: Core.claimSla(c, now) }));
  const settlements = live ? [] : demo.settlements;
  const inquiries = live ? [] : (demo.inquiries || []);
  // 시트를 못 읽었으면 0건이 아니라 '모름'이다. 문의·리뷰는 아직 수집 경로가 없다.
  const known = { orders: !live || !!(LIVE && LIVE.orders), claims: !live || !!(LIVE && LIVE.claims), inquiries: !live };
  const widgets = Core.widgets({ orders, claims, inquiries, products, now, known });
  const summary = Core.summarize({ orders, claims, traffic: traffic.daily, now });
  if (!known.orders) ['revenueKrw', 'costKrw', 'feeKrw', 'claimLossKrw', 'netProfitKrw', 'marginPct'].forEach((k) => { summary[k] = null; });
  const annual = live ? null : (bundle.annualNetProfitKrw || summary.netProfitKrw);
  // 채널 정리 — 잠금(2026-12-31)·개업(2027-01-02) 판정과 원장. 원장은 이 기기 localStorage,
  // DEMO에서 저장된 줄이 없으면 합성 표본 4줄로 화면·경보를 검증한다.
  const savedResale = readLS(LS.resale, []);
  const resaleDemo = !savedResale.length && DATA_MODE === 'DEMO';
  const resaleRows = resaleDemo ? Core.resaleDemoRows(now) : savedResale;
  return {
    now, bundle, known, orders, held, claims,
    sales: Core.salesBoard(orders, now, { truncated: !!(live && LIVE && LIVE.truncated) }),
    supplier: Core.supplierBoard({ orders, held, products }), settlements, traffic, products, inquiries, widgets, summary,
    gauges: Core.gauges(annual || 0),
    annualKrw: annual,
    pipeline: Core.pipeline(orders),
    fake: Core.fakeTracking(orders, now),
    rec: Core.reconcile(settlements),
    channels: (V3.settings && V3.settings.channels) || null,
    gate: Core.resaleGate({ now, openingDate: (V3.settings && V3.settings.openingDate) || '2027-01-02' }),
    resale: Core.resaleSummary(resaleRows, now),
    resaleDemo: resaleDemo,
    dDay: V3.settings && V3.settings.openingDate ? Math.round((Date.parse(`${V3.settings.openingDate}T00:00:00+09:00`) - Date.parse(`${new Date(now + 9 * 3600000).toISOString().slice(0, 10)}T00:00:00+09:00`)) / 86400000) : null,
  };
}

/** 원장(37종)에 빌드 스냅샷의 공급가·순익·마진·링크를 붙인다 — 목록에서 바로 보이게 */
function productsNow() {
  const byCode = {};
  ((MODEL && MODEL.skus) || []).forEach((m) => { byCode[m.code] = m; });
  return ((V3.ledger && V3.ledger.skus) || []).map((p) => {
    const m = byCode[p.sku];
    if (!m) return p;
    return Object.assign({}, p, {
      supplyPrice: m.supplyPrice, shipFee: m.shipFee, returnFee: m.returnFee, profitKrw: m.profitKrw, marginPct: m.marginPct,
      breakevenSalePrice: m.breakevenSalePrice, returnImpact: m.returnImpact, storeUrl: m.storeUrl, domesinUrl: m.domesinUrl,
    });
  });
}

function modeBadges() {
  const b = [];
  if (STORE_MODE === 'PRE_OPEN_PREP') b.push('<span class="badge prep">준비모드</span>');
  else b.push('<span class="badge live">실운영</span>');
  // 'LIVE' 초록 배지는 없앴다 — 시트가 끊겨 있어도 초록이라 연결된 것처럼 보였다. 연결 상태는 아래 줄이 말한다.
  if (DATA_MODE === 'DEMO') b.push('<span class="badge demo">예시</span>');
  return b.join('');
}

/** 예시 화면 — 주문이 없을 때 '들어오면 이렇게 보인다'를 미리 본다. 켠 것은 저장하지 않아 다시 열면 내 화면이다 */
function setExample(on) {
  DATA_MODE = on ? 'DEMO' : 'LIVE';
  if (!on) writeLS(LS.dataMode, 'LIVE');
  SALES_DAY = null;
  renderAll();
  goTab('home');
}

/* ─────────────── 시트 직결 (P0-1 · P0-3) ─────────────── */
/** GAS 설정 — 암호문 안(v3.gas) 우선, 없으면 이 기기 저장소. 키는 화면에 가린 값만 쓴다. */
function gasConfig() {
  if (!GasClient) return { ok: false, reason: 'no_client', url: '', key: '', source: null };
  const fromPayload = V3 && V3.gas ? GasClient.normalizeConfig({ url: V3.gas.url, key: V3.gas.key, source: 'payload' }) : null;
  if (fromPayload && fromPayload.ok) return fromPayload;
  const saved = readLS(GasClient.CFG_KEY, null);
  if (saved) return GasClient.normalizeConfig({ url: saved.url, key: saved.key, source: 'device' });
  return fromPayload || { ok: false, reason: 'none', url: '', key: '', source: null };
}

function ensureGasClient() {
  if (!GasClient) return null;
  const cfg = gasConfig();
  if (!cfg.ok) { GASCLIENT = null; return null; }
  if (!GASCLIENT || GASCLIENT.config.url !== cfg.url || GASCLIENT.config.key !== cfg.key) {
    GASCLIENT = GasClient.createClient({ url: cfg.url, key: cfg.key });
  }
  return GASCLIENT;
}

/**
 * 품절·역마진 SKU 수 — 원장(V3.ledger.skus)에는 마진 칸이 없어서(마진은 빌드 스냅샷 MODEL.skus 에만 있다)
 * 빌드 스냅샷으로 센다. 스냅샷이 없으면 원장의 품절만이라도 센다(0 으로 지어내지 않는다).
 */
function stockRiskCount() {
  const rows = (MODEL && Array.isArray(MODEL.skus)) ? MODEL.skus
    : ((V3.ledger && Array.isArray(V3.ledger.skus)) ? V3.ledger.skus : []);
  return rows.filter((s) => s.soldOut || (num(s.marginPct) != null && num(s.marginPct) < 0)).length;
}

/** 상태 5줄에 쓰는 빌드 시점 사실 */
function liveContext() {
  return { now: Date.now(), monitor: MODEL.monitor || null, generatedAt: MODEL.generatedAt };
}

/** 시트 읽기 3종 → 화면 상태. 실패해도 화면을 지우지 않는다(LIVE 에 오류를 남긴다). */
async function refreshLive(force) {
  if (!GasClient) return null;
  const client = ensureGasClient();
  if (!client) { LIVE = null; LIVE_AT = null; renderAll(); return null; }
  LIVE_LOADING = !LIVE;
  if (LIVE_LOADING) renderHome(view());
  let snap;
  try { snap = await GasClient.loadSnapshot(client, { force: force === true }); } finally { LIVE_LOADING = false; }
  LIVE = GasClient.dashboardState({ snapshot: snap, ctx: liveContext() });
  LIVE_AT = new Date().toISOString();
  LIVE.fetchedAt = LIVE_AT;
  renderAll();
  if (typeof syncPrep === 'function') syncPrep().catch(() => {});
  return LIVE;
}

function healthLinesNow() {
  if (!GasClient) return [];
  return GasClient.healthLines(LIVE ? LIVE.health : null, liveContext());
}


/* ─────────────── 렌더: 전체 ─────────────── */
function renderAll() {
  $('#modeBadges').innerHTML = modeBadges();
  $('#maskBtn').setAttribute('aria-pressed', String(!MASK));
  $('#maskText').textContent = MASK ? '금액 보기' : '금액 가리기';
  document.body.classList.toggle('masked', MASK);
  document.body.classList.toggle('live-mode', STORE_MODE === 'LIVE_OPERATION');
  document.body.classList.toggle('prep-mode', STORE_MODE === 'PRE_OPEN_PREP');
  $('#tabs').classList.toggle('show-folded', TABS_OPEN);
  const v = view();
  renderSys(v);
  renderHome(v);
  renderInflow(v);
  renderOrders(v);
  renderClaims(v);
  renderProducts(v);
  renderSourcing(v);
  renderKept();
  renderStoreCard();
  renderSettle(v);
  renderSettings(v);
  if (typeof renderPrep === 'function') renderPrep(); // prep_view.js 를 못 읽었어도 나머지 화면은 산다
  const todo = v.supplier.stop.length + v.supplier.buy.length + v.supplier.invoice.length;
  const c = v.claims.filter((x) => x.status === 'OPEN').length;
  [['#tabOrders', todo], ['#bnavOrders', todo], ['#tabClaims', c], ['#bnavClaims', c]].forEach(([sel, n]) => {
    $(sel).textContent = n ? n : '';
    $(sel).hidden = !n;
  });
}

function renderSys(v) {
  const bar = $('#sysBar');
  let level = MODEL.freshness || 'UNKNOWN';
  let text;
  if (LIVE && LIVE.summary) {
    level = LIVE.summary.level === 'UNKNOWN' ? 'PAUSED' : LIVE.summary.level;
    text = LIVE.summary.text;
  } else {
    // GAS 미연결 — '정상 감시 중' 같은 문구를 쓰지 않는다(사실과 반대).
    const at = MODEL.generatedAt ? new Date(MODEL.generatedAt) : null;
    const stamp = at ? at.toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
    const cfg = gasConfig();
    text = (cfg.reason === 'bad_url' || cfg.reason === 'bad_key' ? '시트 연결 설정 오류(' + cfg.reason + ')' : '시트 미연결')
      + ' — 화면은 ' + stamp + ' 빌드 스냅샷';
    level = 'WARN';
  }
  bar.className = `sysbar${level === 'WARN' ? ' warn' : level === 'CRIT' ? ' crit' : level === 'PAUSED' ? ' paused' : ''}`;
  $('#sysText').textContent = text;
}

/* ─────────────── 홈 ─────────────── */
const LEVEL_CLASS = { GOOD: 'good', WARN: 'warn', CRIT: 'crit', UNKNOWN: 'mute' };
const LEVEL_TEXT = { GOOD: '정상', WARN: '주의', CRIT: '실패', UNKNOWN: '미확인' };

const healthLineHtml = (l) => `<div class="hline"><span class="k">${esc(l.label)}</span><span class="t">${esc(l.text)}</span><span class="pill ${LEVEL_CLASS[l.level] || 'mute'}">${LEVEL_TEXT[l.level] || l.level}</span></div>`;

/** 숫자를 믿으면 안 되는 상태를 홈 맨 위에서 먼저 말한다: 예시·읽는 중·미연결·조회 실패·수집 멈춤 */
function homeNotice(v) {
  const box = (cls, title, body, btns) => `<div class="cta${cls}"><div><b>${title}</b>${body}</div>${btns ? `<span class="cta-b">${btns}</span>` : ''}</div>`;
  const btn = (attr, text, main) => `<button class="btn ${main ? 'primary' : 'ghost'} tiny" type="button" ${attr}>${text}</button>`;
  if (DATA_MODE === 'DEMO') return box(' demo', '예시 화면입니다', '주문과 매출은 모두 가짜 숫자입니다.', btn('data-example="0"', '내 화면으로', true));
  if (LIVE_LOADING) return box('', '시트에서 읽는 중…', '주문·매출을 가져오고 있습니다.', '');
  if (!v.known.orders) {
    if (!gasConfig().ok) return box('', '주문·매출이 아직 안 들어옵니다', '사업장부 시트를 한 번 연결하면 매출, 들어온 주문, 도매처에서 할 일이 여기에 이어집니다.', btn('data-connect="1"', '시트 연결', true) + btn('data-example="1"', '예시 보기'));
    const e = ((LIVE && LIVE.errors) || []).find((x) => x.action === 'orders') || ((LIVE && LIVE.errors) || [])[0];
    return box(' crit', '시트를 읽지 못했습니다', esc(e ? e.message || e.code : '아직 조회하지 않았습니다'), btn('data-refresh="1"', '다시 읽기', true));
  }
  const bad = healthLinesNow().find((l) => (l.key === 'worker' || l.key === 'api') && l.level === 'CRIT');
  if (bad) return box(' crit', '주문 수집이 멈춰 있습니다', `${esc(bad.label)} — ${esc(bad.text)}. 새 주문이 빠져 있을 수 있으니 판매자센터를 확인하세요.`, btn('data-health="1"', '자세히'));
  return '';
}

/** ① 한눈에 — 얼마나 팔렸고, 지금 처리할 게 몇 건인지. 폰 첫 화면에 다 들어와야 한다 */
function renderSales(v) {
  const s = v.sales;
  const plus = (p) => (p.partial ? '+' : ''); // 시트가 최근 100건만 줄 때 — 실제는 이보다 많다
  const growth = s.prevWeek.amount > 0 && !s.prevWeek.partial ? Math.round((s.week.amount / s.prevWeek.amount - 1) * 100) : null;
  const tile = (k, val, sub) => `<div><i>${k}</i><b>${val}</b><span>${sub}</span></div>`;
  const step = (go, n, label, todo) => `<button type="button" data-flow="${go}"${n ? ` class="${todo ? 'todo' : 'on'}"` : ''}><b>${n}</b><span>${label}</span></button>`;
  $('#salesCard').innerHTML = `
    <div class="sum-now">
      <div class="big"><span>오늘 판매</span><b>${s.today.count}건</b><strong>${secret(s.today.amount, '원')}</strong></div>
      <p class="big-sub">어제 ${s.yesterday.count}건 · ${secret(s.yesterday.amount, '원')}</p>
    </div>
    <div class="tiles">
      ${tile('최근 7일', secret(s.week.amount, '원'), `${s.week.count}${plus(s.week)}건${growth == null ? '' : ` · 전주 ${growth > 0 ? '+' : ''}${growth}%`}`)}
      ${tile('최근 30일', secret(s.month.amount, '원'), `${s.month.count}${plus(s.month)}건`)}
      ${tile('예상 순익', s.month.count && s.month.profitUnknown === s.month.count ? '—' : secret(s.month.profit, '원'), s.month.profitUnknown ? `30일 · ${s.month.profitUnknown}건 모름` : '30일')}
    </div>
    <div class="flow" role="group" aria-label="주문 진행">
      ${step('supplier', v.supplier.buy.length, '도매 발주', true)}${step('supplier', v.supplier.invoice.length, '송장 받기', true)}${step('IN_TRANSIT', v.pipeline.IN_TRANSIT, '배송중')}${step('CONFIRMED', v.pipeline.CONFIRMED, '구매확정')}
    </div>`;
}

/** ④ 날짜별 매출과 많이 팔린 상품 */
function renderTrend(v) {
  const s = v.sales;
  const day = SALES_DAY == null ? s.daily.length - 1 : SALES_DAY;
  const picked = s.daily[day];
  const max = Math.max(...s.daily.map((d) => d.amount));
  $('#trendCard').innerHTML = `
    <div class="card-t"><h2>날짜별 매출</h2><span class="hint">최근 14일 · 취소·보류 제외</span></div>
    ${max > 0 ? `
    <div class="bars-now">${picked.label}(${picked.weekday}) <b>${picked.count}건 · ${secret(picked.amount, '원')}</b></div>
    <div class="bars" role="group" aria-label="최근 14일 매출">${s.daily.map((d, i) => `<button type="button" data-day="${i}" aria-pressed="${i === day}" title="${d.label}(${d.weekday}) ${d.count}건" aria-label="${d.label} ${d.weekday}요일 ${d.count}건 ${secret(d.amount, '원')}"><i style="height:${d.amount ? Math.max(4, Math.round((d.amount / max) * 100)) : 0}%"></i></button>`).join('')}</div>
    <div class="bars-x"><span>${s.daily[0].label}</span><span>오늘</span></div>` : '<p class="note">첫 주문부터 날짜별 매출이 여기에 쌓입니다.</p>'}
    ${s.top.length ? `<h3 class="sub-h">많이 팔린 상품 <small>30일</small></h3>${s.top.map((t) => `<button class="line" type="button"${t.sku ? ` data-product="${esc(t.sku)}"` : ''}><span class="n">${esc(t.name)}</span><b>${t.qty}개</b></button>`).join('')}` : ''}
    ${s.month.partial ? '<p class="note">시트가 최근 100건만 보내 줘서 30일 합계는 실제보다 적습니다.</p>' : ''}`;
}

/** 주문이 지금 어디에 있는지 한마디로 */
function orderNow(o) {
  if (o.stage === 'NEW' || o.stage === 'ORDER_WAIT') return ['warn', '도매 발주 필요'];
  if (o.stage === 'DISPATCH_WAIT') return o.trackingNo ? ['mute', '발송 대기'] : ['warn', '송장 받기'];
  if (o.stage === 'IN_TRANSIT') return ['mute', '배송중'];
  return ['good', '구매확정'];
}

/** ② 무슨 주문이 들어왔나 — 최근 결제순 */
function renderNewOrders(v) {
  const recent = v.orders.slice().sort((a, b) => (Date.parse(b.paidAt) || 0) - (Date.parse(a.paidAt) || 0)).slice(0, 5);
  $('#newOrdersCard').innerHTML = `
    <div class="card-t"><h2>들어온 주문</h2><span class="hint">오늘 ${v.sales.today.count}건</span></div>
    ${v.orders.length ? `
    ${recent.map((o) => {
      const [tone, text] = orderNow(o);
      const age = GasClient ? GasClient.ageText(GasClient.ageMin(o.paidAt, v.now)) : '';
      return `<button class="ord" type="button" data-order="${esc(o.productOrderId)}">
        <span class="n">${esc(o.name)}</span><span class="pill ${tone}">${text}</span>
        <span class="m">${esc([o.option, `${o.qty}개`, age].filter(Boolean).join(' · '))}</span><b>${secret(o.amount, '원')}</b>
      </button>`;
    }).join('')}
    <button class="btn ghost block" type="button" data-flow="ALL" style="margin-top:10px">주문 ${v.orders.length}건 전체 보기</button>`
    : `<div class="empty">아직 들어온 주문이 없습니다.<br>${STORE_MODE === 'PRE_OPEN_PREP' ? '개업 전이라 0건이 정상입니다.' : '새 주문은 5분 안에 여기에 나타납니다.'}<br><button class="btn ghost tiny" type="button" data-example="1">주문이 들어오면 어떻게 보이나</button></div>`}`;
}

/** 품절 기록·상품 연결 문제를 발주 전에 말한다 */
function supplyWarning(o) {
  if (!o.src) return '지금 파는 상품 목록에 없습니다 — 도매의신에서 직접 찾으세요';
  if (o.src.soldOut) return '도매 품절 기록이 있습니다 — 재고부터 확인';
  if (o.src.optionSoldOut) return '이 옵션은 도매 품절 기록이 있습니다 — 재고부터 확인';
  if (o.domaesinOrderNo && o.stage !== 'DISPATCH_WAIT') return `도매 주문번호 ${o.domaesinOrderNo} 있음 — 중복 발주인지 확인`;
  return '';
}

/** ③ 그래서 도매처에서 뭘 해야 하나 */
function renderSupplier(v) {
  const b = v.supplier;
  const MAX = 5;
  const todo = b.stop.length + b.buy.length + b.invoice.length;
  const row = (o, meta, btn, warn) => {
    const sla = Core.dispatchSla(o.dispatchDue, v.now);
    return `<div class="job"><button class="n" type="button" data-order="${esc(o.productOrderId)}">${esc(o.name)}</button>
      <span class="m">${meta.filter(Boolean).join(' · ')}${sla.level === 'WARN' || sla.level === 'CRIT' ? ` <span class="pill ${sla.level === 'CRIT' ? 'crit' : 'warn'}">${esc(sla.label)}</span>` : ''}${warn ? `<em>${esc(warn)}</em>` : ''}</span>${btn}</div>`;
  };
  const more = (n) => (n > MAX ? `<button class="more" type="button" data-flow="ALL">${n - MAX}건 더 보기 ›</button>` : '');
  const opt = (o) => `<b>${esc([o.option, `${o.qty}개`].filter(Boolean).join(' · '))}</b>`;
  const group = (title, side, rows) => `<section class="jobs"><h3 class="sub-h">${title}<small>${side}</small></h3>${rows}</section>`;
  const parts = [];
  if (b.stop.length) parts.push(group(`발주 멈추기 ${b.stop.length}건`, '취소·반품 요청', b.stop.map((o) => `<div class="job stop"><span class="n">${esc(o.name)}</span><span class="m">${opt(o)}<em>아직이면 발주하지 말고, 이미 했으면 도매처에 취소부터 요청하세요</em></span><button class="btn ghost tiny" type="button" data-copytext="${esc(o.productOrderId)}">번호 복사</button></div>`).join('')));
  if (b.buy.length) {
    const cost = `예상 결제 ${secret(b.buyCostKrw, '원')}${b.buyCostUnknown ? ` + ${b.buyCostUnknown}건 모름` : ''}`;
    parts.push(group(`도매 주문 넣기 ${b.buy.length}건`, cost, b.buy.slice(0, MAX).map((o) => row(o, [opt(o), `도매 ${secret(o.est.supplyKrw, '원')}`],
      `<button class="btn primary tiny" type="button" data-buy="${esc(o.productOrderId)}">발주하기</button>`, supplyWarning(o))).join('') + more(b.buy.length)
      + (b.buy.length > 1 ? `<button class="btn ghost block" type="button" data-supplier-all="1" style="margin-top:8px">${b.buy.length}건 내용 한꺼번에 복사</button>` : '')));
  }
  if (b.invoice.length) parts.push(group(`송장 받아 넣기 ${b.invoice.length}건`, '도매 발주 끝남', b.invoice.slice(0, MAX).map((o) => row(o, [opt(o), o.domaesinOrderNo ? esc(o.domaesinOrderNo) : ''],
    `<button class="btn ghost tiny" type="button" data-invoice="${esc(o.productOrderId)}">송장 넣기</button>`, '')).join('') + more(b.invoice.length)));
  if (!todo) parts.push(`<div class="empty">${v.known.orders ? '주문 때문에 도매처에서 할 일은 없습니다.' : '주문별 할 일은 시트를 연결하면 나옵니다.'}</div>`);
  if (b.stock.length) parts.push(group(`재입고 확인 ${b.stock.length}종`, `${MODEL.snapshotAt ? new Date(MODEL.snapshotAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) : '날짜 모름'} 기준`, b.stock.slice(0, 4).map((p) => `
    <div class="job"><button class="n" type="button" data-product="${esc(p.sku)}">${esc(p.name)}</button><span class="m">${p.soldOut ? '전체 품절' : `품절 옵션 ${esc(p.soldOptionLabels.map(Core.optionName).join(', '))}`}</span><a class="btn ghost tiny" href="${esc(p.domesinUrl)}" target="_blank" rel="noopener">도매의신</a></div>`).join('')
    + (b.stock.length > 4 ? `<button class="more" type="button" data-more-stock="1">${b.stock.length - 4}종 더 보기 ›</button>` : '')));
  $('#supplierCard').innerHTML = `<div class="card-t"><h2>도매처에서 할 일</h2><span class="hint">${v.known.orders ? (todo ? `${todo}건` : '없음') : '주문 미연결'}</span></div>${parts.join('')}`;
}

/* ─────────────── 이번 주 후보 (2026-12-22) ─────────────── */
const defaultStoreName = '묘한살림';
const storeName = () => (LIVE && LIVE.health && LIVE.health.storeName) || defaultStoreName;
/** 지금 화면에 쓸 후보 묶음 — 예시 / 시트 / 모름(null) */
function candidatesNow() {
  if (DATA_MODE === 'DEMO') return Core.demoCandidates();
  return (LIVE && LIVE.candidates) || null;
}
const costRates = () => ({ feePct: (MODEL.store || {}).feeRatePct, reservePct: (MODEL.store || {}).returnReservePct });
const naverShopUrl = (word) => `https://search.shopping.naver.com/search/all?query=${encodeURIComponent(word)}`;
const candCost = (c) => (c.supplyPrice == null || c.deliveryFee == null ? null : c.supplyPrice + c.deliveryFee);
const candPhoto = (c) => (c.thumbUrl ? `<img class="ph" src="${esc(c.thumbUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="ph" aria-hidden="true">사진 없음</span>');
const candPrice = (c) => (c.minSalePrice == null
  ? `상품값 <b>${secret(c.supplyPrice, '원')}</b> + 배송비 모름`
  : `<b>${secret(c.minSalePrice, '원')}</b>부터 15% 남음 (원가 ${secret(candCost(c), '원')})`);

/** ④ 다음엔 뭘 팔까 — 도매에서 잘 나가는 것 중 팔 수 있는 것만. 고르는 건 사람이다 */
function renderCandidates() {
  const el = $('#candidateCard');
  const d = candidatesNow();
  el.hidden = !d && !(LIVE && LIVE.candidatesOld);
  if (el.hidden) return;
  const head = (hint) => `<div class="card-t"><h2>이번 주 후보</h2><span class="hint">${hint}</span></div>`;
  const btn = (attr, text, main) => `<button class="btn ${main ? 'primary' : 'ghost'} tiny" type="button" ${attr}>${text}</button>`;
  if (!d) {
    el.innerHTML = head('아직 꺼짐') + '<div class="empty">다음에 팔 만한 물건을 매주 찾아 주는 자리입니다.<br>시트 서버를 새 버전으로 올리면 켜집니다.</div>';
    return;
  }
  const run = d.lastRun;
  const miss = (run && run.missing) || [];
  const kept = d.kept.length ? `<button class="more" type="button" data-more="sourcing">담아 둔 후보 ${d.kept.length}개 ›</button>` : '';
  if (!d.seeds.length) {
    el.innerHTML = head('') + `<div class="empty">어떤 물건을 찾아 볼까요?<br>분야를 고르면 도매에서 잘 나가는 것을 매주 찾아 옵니다.<br>${btn('data-fields="1"', '분야 고르기', true)}</div>${kept}`;
    return;
  }
  const again = d.searching ? '<span class="pill warn">찾는 중…</span>' : btn('data-find="1"', '지금 찾기', !d.items.length && !miss.includes('DOMEGGOOK'));
  const tools = `<div class="chips" style="margin:10px 0 0">${again}${btn('data-fields="1"', '분야 바꾸기')}</div>`;
  if (!d.items.length) {
    const why = miss.includes('DOMEGGOOK') ? '도매꾹 키가 없어 아직 못 찾습니다.'
      : !run ? '아직 한 번도 찾지 않았습니다. 매주 월요일 아침에 알아서 찾습니다.'
        : (run.errors || []).length ? `찾다가 실패했습니다 — ${esc(run.errors[0])}`
          : run.saved ? '이번 주 후보를 다 봤습니다. 다음 주에 새로 찾습니다.' : '이번에는 기준에 맞는 물건이 없었습니다. 분야를 바꿔 보세요.';
    el.innerHTML = head(esc(d.seeds.slice(0, 3).join(', '))) + `<div class="empty">${why}${miss.includes('DOMEGGOOK') ? `<br>${btn('data-keyguide="1"', '키 넣는 법', true)}` : ''}</div>${tools}${candUndo()}${kept}`;
    return;
  }
  const dropped = run ? Object.values(run.dropped || {}).reduce((s, n) => s + Number(n || 0), 0) : 0;
  const list = SHOWN.candidates === Infinity ? d.items : d.items.slice(0, 4);
  el.innerHTML = head(`${d.items.length}개${run && run.at ? ` · ${esc(run.at.slice(5, 10).replace('-', '/'))} 찾음` : ''}`)
    + candUndo() + `<div class="cands">${list.map((c) => `<div class="cand">${candPhoto(c)}
      <div><div class="n">${esc(c.title)}</div><div class="m">${candPrice(c)}<br>${esc(c.reason)}${c.caution ? `<em>${esc(c.caution)}</em>` : ''}</div></div>
      <div class="a">${btn(`data-cand="${esc(c.itemNo)}"`, '시세 보고 정하기', true)}${btn(`data-decide="${esc(c.itemNo)}:PASS"`, '넘기기')}</div></div>`).join('')}</div>`
    + (d.items.length > list.length ? `<button class="more" type="button" data-show-more="candidates">${d.items.length - list.length}개 더 보기 ›</button>` : '')
    + tools
    + `<p class="note">${run && run.looked ? `인기상품 ${fmt(run.looked)}개를 보고 못 팔 것 ${fmt(dropped)}개를 뺐습니다. ` : ''}${miss.length ? `<button class="more" type="button" data-keyguide="1">${[miss.includes('SEARCHAD') ? '검색량' : '', miss.includes('NAVER_HUB') ? '추세' : ''].filter(Boolean).join('·')}은 키를 넣으면 같이 나옵니다 ›</button>` : ''}</p>${kept}`;
}

let LAST_PASS = null; // 방금 넘긴 후보 — 잘못 눌렀을 때 한 번에 되돌린다
const candUndo = () => (LAST_PASS && DATA_MODE !== 'DEMO' ? `<div class="chk" style="align-items:center"><span style="flex:1">넘겼습니다 — ${esc(LAST_PASS.title)}</span><button class="btn ghost tiny" type="button" data-decide="${esc(LAST_PASS.itemNo)}:NEW">되돌리기</button></div>` : '');

const findCandidate = (itemNo) => {
  const d = candidatesNow();
  return d ? d.items.concat(d.kept).find((c) => c.itemNo === itemNo) : null;
};

/** 후보 하나를 정하는 순서 — 시세 보기 → 값 넣기 → 담기/넘기기 */
function candidateSheet(itemNo) {
  const c = findCandidate(itemNo);
  if (!c) return;
  const id = esc(c.itemNo);
  const cell = (k, val) => `<div><i>${k}</i><b>${val}</b></div>`;
  openSheet(`<h3>${esc(c.title)}</h3>
    <div class="kv">
      ${cell('원가(배송비 포함)', secret(candCost(c), '원'))}${cell('15% 남는 최소 판매가', secret(c.minSalePrice, '원'))}
      ${cell('월 검색', c.monthlySearch == null ? '모름' : `${fmt(c.monthlySearch)}회`)}${cell('최근 4주', c.trendPct == null ? '모름' : `${c.trendPct > 0 ? '+' : ''}${c.trendPct}%`)}
    </div>
    <p class="note">검색량은 '${esc(c.keyword)}' 기준입니다.</p>
    ${c.caution ? `<div class="chk"><span>${esc(c.caution)}</span></div>` : ''}
    <ol class="steps">
      <li><b>네이버에서 얼마에 파는지 봅니다</b><span>같은 물건 3~5곳의 배송비 포함 가격을 봅니다.</span>
        <div><a class="btn primary tiny" href="${esc(naverShopUrl(c.keyword))}" target="_blank" rel="noopener">네이버 쇼핑에서 보기</a>${c.url ? `<a class="btn ghost tiny" href="${esc(c.url)}" target="_blank" rel="noopener">도매매 상품 보기</a>` : ''}</div></li>
      <li><b>본 가격을 넣습니다</b><span>그 값에 맞춰 팔면 얼마가 남는지 바로 나옵니다.</span>
        <div class="price-in"><input id="candPrice" type="number" inputmode="numeric" min="0" aria-label="네이버에서 본 가격" placeholder="배송비 포함" value="${c.seenPrice || ''}"><span>원</span></div>
        <div class="verdict" id="candVerdict" role="status" hidden></div></li>
      <li><b>정합니다</b><span>담아도 바로 등록되지 않습니다. 등록은 사람이 따로 합니다.</span>
        <div>${c.status === 'KEEP' ? '' : `<button class="btn primary tiny" type="button" data-decide="${id}:KEEP">후보에 담기</button>`}<button class="btn ghost tiny" type="button" data-decide="${id}:PASS">${c.status === 'KEEP' ? '목록에서 빼기' : '넘기기'}</button></div></li>
    </ol>`);
  const show = () => {
    const r = Core.candidateVerdict(c, $('#candPrice').value, costRates());
    const box = $('#candVerdict');
    box.hidden = !r.text;
    box.className = `verdict ${{ CRIT: 'crit', WARN: 'warn' }[r.level] || ''}`;
    box.textContent = r.profitKrw == null ? r.text : `한 개 팔면 ${secret(r.profitKrw, '원')} (${r.marginPct}%). ${r.text}`;
  };
  $('#candPrice').addEventListener('input', show);
  show();
}

async function decideCandidate(itemNo, decision, btn) {
  if (DATA_MODE === 'DEMO') { toast('예시 화면이라 기록하지 않습니다'); return; }
  const client = ensureGasClient();
  const c = findCandidate(itemNo) || (LAST_PASS && LAST_PASS.itemNo === itemNo ? LAST_PASS : null);
  if (!client || !c) return;
  const input = $('#candPrice');
  const seen = input && !$('#sheet').hidden && Number(input.value) > 0 ? Math.round(Number(input.value)) : null;
  btn.disabled = true;
  try {
    await client.decideCandidate(itemNo, decision, seen);
    // 화면은 바로 고친다 — 시트를 다시 읽느라 몇 초씩 기다리게 하지 않는다
    const d = LIVE.candidates;
    const next = Object.assign({}, c, { status: decision, seenPrice: seen || c.seenPrice });
    d.items = d.items.filter((x) => x.itemNo !== itemNo);
    d.kept = d.kept.filter((x) => x.itemNo !== itemNo);
    if (decision === 'KEEP') d.kept.unshift(next);
    if (decision === 'NEW') d.items.unshift(next);
    LAST_PASS = decision === 'PASS' ? next : null;
    if (!$('#sheet').hidden) closeSheet();
    renderAll();
    toast({ KEEP: '후보에 담았습니다', PASS: '넘겼습니다', NEW: '되돌렸습니다' }[decision]);
  } catch (e) {
    btn.disabled = false;
    toast('기록하지 못했습니다 — ' + String((e && e.message) || e).slice(0, 70));
  }
}

async function findNow(btn) {
  if (DATA_MODE === 'DEMO') { toast('예시 화면입니다'); return; }
  const client = ensureGasClient();
  if (!client) return;
  btn.disabled = true;
  try {
    await client.findCandidates();
    LIVE.candidates.searching = true;
    renderAll();
    toast('집 PC에 맡겼습니다 — 2~3분 뒤 새로고침하세요');
  } catch (e) {
    btn.disabled = false;
    toast('맡기지 못했습니다 — ' + String((e && e.message) || e).slice(0, 70));
  }
}

/** 찾을 분야 — 눌러서 고른다. 목록에 없는 것만 글로 넣는다 */
function fieldsSheet() {
  const d = candidatesNow();
  const now = (d && d.seeds) || [];
  const on = (f) => f.seeds.every((s) => now.includes(s));
  const preset = Core.CANDIDATE_FIELDS.flatMap((f) => (on(f) ? f.seeds : []));
  openSheet(`<h3>찾을 분야</h3><p>눌러서 고르세요. 4개까지가 적당합니다.</p>
    <div class="chips" id="fieldChips">${Core.CANDIDATE_FIELDS.map((f, i) => `<button type="button" data-field="${i}" aria-pressed="${on(f)}">${esc(f.label)}</button>`).join('')}</div>
    <div class="field" style="display:block"><label for="fieldExtra">직접 넣기 (쉼표로 구분)</label><input id="fieldExtra" type="text" style="width:100%;margin-top:6px" placeholder="예: 텀블러, 우산꽂이" value="${esc(now.filter((s) => !preset.includes(s)).join(', '))}"></div>
    <button class="btn primary block" type="button" data-savefields="1" style="margin-top:12px">저장</button>`);
}

async function saveFields(btn) {
  if (DATA_MODE === 'DEMO') { toast('예시 화면이라 저장하지 않습니다'); return; }
  const client = ensureGasClient();
  if (!client) { toast('시트를 먼저 연결하세요'); return; }
  const picked = $$('#fieldChips [aria-pressed="true"]').flatMap((b) => Core.CANDIDATE_FIELDS[Number(b.dataset.field)].seeds);
  const extra = $('#fieldExtra').value.split(',').map((s) => s.trim()).filter(Boolean);
  const seeds = [...new Set(picked.concat(extra))];
  if (!seeds.length) { toast('하나 이상 고르세요'); return; }
  if (seeds.length > 12) { toast(`너무 많습니다 — ${seeds.length}개 중 12개까지`); return; }
  btn.disabled = true;
  try {
    await client.saveSetting('CANDIDATE_KEYWORDS', seeds.join(', '));
    LIVE.candidates.seeds = seeds;
    closeSheet();
    renderAll();
    toast('저장했습니다 — [지금 찾기]를 누르면 바로 찾습니다');
  } catch (e) {
    btn.disabled = false;
    toast('저장하지 못했습니다 — ' + String((e && e.message) || e).slice(0, 70));
  }
}

/** 키 안내 — 키는 이 화면에 넣지 않는다. 각자 자기 PC 의 .env 에만 둔다 */
function keyGuide() {
  const d = candidatesNow();
  const miss = (d && d.lastRun && d.lastRun.missing) || [];
  const row = (code, title, gives, url, names) => `<li><b>${title} ${miss.includes(code) ? '<span class="pill warn">없음</span>' : '<span class="pill good">있음</span>'}</b><span>${gives}</span><span><code>${names}</code></span>
    <div><a class="btn ghost tiny" href="${url}" target="_blank" rel="noopener">받으러 가기</a><button class="btn ghost tiny" type="button" data-copytext="${names.split(' ').map((n) => n + '=').join('\n')}">이름 복사</button></div></li>`;
  openSheet(`<h3>후보 찾기에 쓰는 키</h3><p>주문을 모으는 PC의 <code>agent/.env</code> 파일에 넣고 워커를 다시 켜면 됩니다. 이 화면이나 채팅에는 넣지 마세요.</p>
    <ol class="steps">
      ${row('DOMEGGOOK', '도매꾹 Open API', '꼭 필요합니다. 도매 인기상품을 읽습니다.', 'https://openapi.domeggook.com', 'DOMEGGOOK_API_KEY')}
      ${row('SEARCHAD', '네이버 검색광고', '한 달에 몇 번 검색되는지 보여 줍니다.', 'https://searchad.naver.com', 'SEARCHAD_API_KEY SEARCHAD_SECRET_KEY SEARCHAD_CUSTOMER_ID')}
      ${row('NAVER_HUB', 'NAVER API HUB', '요즘 검색이 느는지 주는지 보여 줍니다.', 'https://www.ncloud.com/product/applicationService/NAVER%20API%20HUB', 'NAVER_HUB_CLIENT_ID NAVER_HUB_CLIENT_SECRET')}
    </ol>`);
}

/** 추천·소싱 탭 — 담아 둔 후보 */
function renderKept() {
  const d = candidatesNow();
  const el = $('#keptCard');
  el.hidden = !d;
  if (!d) return;
  el.innerHTML = `<div class="card-t"><h2>담아 둔 후보</h2><span class="hint">${d.kept.length}개</span></div>${d.kept.length ? `<div class="cands">${d.kept.map((c) => {
    const r = Core.candidateVerdict(c, c.seenPrice, costRates());
    return `<div class="cand">${candPhoto(c)}<div><div class="n">${esc(c.title)}</div><div class="m">${candPrice(c)}<br>${c.seenPrice ? `네이버에서 본 값 <b>${secret(c.seenPrice, '원')}</b>${r.profitKrw == null ? '' : ` → 한 개 팔면 ${secret(r.profitKrw, '원')} (${r.marginPct}%)`}` : '네이버 시세를 아직 안 봤습니다'}</div></div>
      <div class="a"><button class="btn ghost tiny" type="button" data-cand="${esc(c.itemNo)}">다시 보기</button>${c.url ? `<a class="btn ghost tiny" href="${esc(c.url)}" target="_blank" rel="noopener">도매매 상품</a>` : ''}</div></div>`;
  }).join('')}</div>` : '<div class="empty">홈의 [이번 주 후보]에서 담으면 여기에 모입니다.</div>'}`;
}

/** 설정 — 이 스토어의 이름과 찾을 분야. 값은 이 스토어의 시트에만 있다 */
function renderStoreCard() {
  const d = LIVE && LIVE.candidates;
  $('#brandName').textContent = storeName();
  $('#brandMark').textContent = storeName().slice(0, 1);
  const el = $('#storeCard');
  el.hidden = !d || DATA_MODE === 'DEMO';
  if (el.hidden || (document.activeElement && document.activeElement.id === 'storeNameIn')) return;
  el.innerHTML = `<div class="card-t"><h2>내 스토어</h2><span class="hint">이 시트에 저장</span></div>
    <div class="field"><label for="storeNameIn">스토어 이름</label><input id="storeNameIn" type="text" maxlength="40" value="${esc((LIVE.health && LIVE.health.storeName) || '')}" placeholder="${esc(defaultStoreName)}" style="flex:2;width:auto"><button class="btn ghost tiny" type="button" data-savename="1">저장</button></div>
    <div class="field"><label>찾을 분야</label><span style="flex:2;font-size:13.5px">${d.seeds.length ? esc(d.seeds.join(', ')) : '아직 안 골랐습니다'}</span><button class="btn ghost tiny" type="button" data-fields="1">바꾸기</button></div>`;
}

async function saveStoreName(btn) {
  const client = ensureGasClient();
  const name = $('#storeNameIn').value.trim().slice(0, 40);
  if (!client || !name) { toast('이름을 넣으세요'); return; }
  btn.disabled = true;
  try {
    await client.saveSetting('STORE_NAME', name);
    if (LIVE.health) LIVE.health.storeName = name;
    renderAll();
    toast('저장했습니다');
  } catch (e) {
    toast('저장하지 못했습니다 — ' + String((e && e.message) || e).slice(0, 70));
  }
  btn.disabled = false;
}

function renderHome(v) {
  const d = new Date(v.now);
  const wd = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
  const waiting = v.dDay != null && v.dDay > 0; // 개업일이 지나면 D-day 와 준비 카드를 치운다
  $('#todayTitle').textContent = `오늘 (${d.getMonth() + 1}/${d.getDate()} ${wd})${waiting ? ` — 개업 D-${v.dDay}` : ''}`;
  $('#todayHint').textContent = DATA_MODE === 'DEMO' ? '예시' : LIVE && LIVE_AT ? `${new Date(LIVE_AT).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 조회` : '시트 미연결';
  $('#connectCta').innerHTML = homeNotice(v);

  // 주문을 모르면 판매·주문 칸을 '—' 로 채우지 않고 접는다. 도매 재고 확인은 주문과 상관없이 할 수 있다.
  $('#salesCard').hidden = !v.known.orders;
  $('#newOrdersCard').hidden = !v.known.orders;
  $('#trendCard').hidden = !v.known.orders;
  if (v.known.orders) { renderSales(v); renderNewOrders(v); renderTrend(v); }
  if (typeof renderTodoCard === 'function') renderTodoCard();
  renderSupplier(v);
  renderCandidates();

  // 그 밖에 챙길 것 — 있는 것만
  const extra = v.widgets.filter((w) => w.count > 0 && w.key !== 'dispatch' && w.key !== 'order_wait');
  $('#widgets').hidden = !extra.length;
  $('#widgets').innerHTML = extra.map((w) => `
    <button class="wg crit" type="button" data-wg="${esc(w.key)}">
      <span class="k">${esc(w.label)}</span>
      <span class="v">${w.count}<small>건</small></span>
      <span class="d">${esc(w.detail)}</span>
    </button>`).join('');

  const lines = healthLinesNow();
  const worst = ['CRIT', 'WARN', 'UNKNOWN'].find((lv) => lines.some((l) => l.level === lv)) || 'GOOD';
  $('#sysWorst').className = `pill ${LEVEL_CLASS[worst]}`;
  $('#sysWorst').textContent = LEVEL_TEXT[worst];
  $('#sysLines').innerHTML = lines.map(healthLineHtml).join('') + '<button class="more" type="button" data-health="1">최근 오류까지 보기 ›</button>';
  const errs = (LIVE && LIVE.errors) || [];
  $('#todayFoot').textContent = [LIVE_AT ? '시트는 5분마다 다시 읽습니다(5분 캐시)' : '', errs.length ? `일부 조회 실패: ${errs.map((e) => e.action + '(' + (e.code || e.message) + ')').join(', ')}` : ''].filter(Boolean).join(' · ');

  $('#prepCard').hidden = !(STORE_MODE === 'PRE_OPEN_PREP' && waiting);
  $('#prepGauges').innerHTML = prepRows(v).map((g) => `
    <div class="gauge ${g.level.toLowerCase()}">
      <div class="g-top"><b>${esc(g.label)}</b><span class="amt">${esc(g.note)}</span><span class="pct">${esc(g.valueText)}</span></div>
      ${g.pct == null ? '' : `<div class="track ${g.level.toLowerCase()}"><i style="width:${Math.min(100, g.pct)}%"></i></div>`}
    </div>`).join('');
}

function prepRows(v) {
  const l = V3.ledger || {};
  const flags = l.flags || {};
  const skus = l.skus || [];
  const risk = stockRiskCount();
  const seoKnown = skus.filter((s) => s.seoScore != null);
  const seoGood = seoKnown.filter((s) => s.seoScore >= 80).length;
  const seoPct = seoKnown.length ? Core.trunc2((seoGood / seoKnown.length) * 100) : null;
  const draft = skus.filter((s) => s.track === 'GLOBAL');
  const draftOk = draft.filter((s) => !s.seoViolations || s.seoViolations.length === 0).length;
  const draftPct = draft.length ? Core.trunc2((draftOk / draft.length) * 100) : null;
  return [
    { label: '개업까지', valueText: v.dDay == null ? '—' : `D-${v.dDay}`, pct: null, level: 'GOOD', note: (V3.settings && V3.settings.openingDate) || '2027-01-02' },
    { label: 'SEO 80점 달성률', valueText: seoPct == null ? '—' : `${seoPct}%`, pct: seoPct, level: seoPct == null ? 'UNKNOWN' : seoPct >= 80 ? 'GOOD' : seoPct >= 60 ? 'WARN' : 'CRIT', note: `${seoGood}/${seoKnown.length}종` },
    { label: '품절·역마진', valueText: `${risk}종`, pct: null, level: risk ? 'CRIT' : 'GOOD', note: risk ? '판매 전 점검' : '이상 없음' },
    { label: '해외 DRAFT 준비율', valueText: draftPct == null ? '—' : `${draftPct}%`, pct: draftPct, level: draftPct == null ? 'UNKNOWN' : draftPct >= 100 ? 'GOOD' : draftPct >= 80 ? 'WARN' : 'CRIT', note: `${draftOk}/${draft.length}종` },
    { label: '채널 사업 물량', valueText: v.gate.locked ? '0건' : '추적', pct: null, level: 'GOOD', note: v.gate.locked ? `당근·번개 · ${v.gate.lockUntil}까지` : '번개 프로상점 원장' },
  ];
}

function render45(v) {
  const count = Math.max(0, Math.min(99, Number(readLS(LS.orders45, 0)) || 0));
  const L = { warn: 35, lock: 42, urgent: 44 };
  const stage = count >= L.urgent ? 'URGENT' : count >= L.lock ? 'LOCK' : count >= L.warn ? 'WARN' : 'NORMAL';
  const suspended = (V3.ledger && V3.ledger.flags && V3.ledger.flags.suspendedCount) || 0;
  const label = suspended >= 45 ? '판매중지 기간' : { NORMAL: '정상', WARN: '유입 중단', LOCK: '판매중지 요청', URGENT: '즉시 중지' }[stage];
  const cls = suspended >= 45 ? 'crit' : stage === 'NORMAL' ? 'good' : stage === 'WARN' ? 'warn' : 'crit';
  $('#gauge45').innerHTML = `
    <div class="gauge ${cls}">
      <div class="g-top"><b>결제완료 누적</b><span class="amt">상한 45건 · 35 유입중단 / 42 판매중지 / 44 긴급</span><span class="pct">${count}건</span></div>
      <div class="track ${cls}"><i style="width:${Math.min(100, (count / 45) * 100)}%"></i></div>
      <div class="g-note">${suspended >= 45 ? '스토어 45종 전부 판매중지 — 재오픈(2027-01-02) 전까지 이 카운터는 쓸 일이 없습니다.' : label}</div>
    </div>
    <div style="display:${suspended >= 45 || (STORE_MODE === 'PRE_OPEN_PREP' && !count) ? 'none' : 'flex'};align-items:center;gap:8px;margin-top:9px">
      <button class="btn ghost tiny" data-g45="-1" aria-label="한 건 빼기">−</button>
      <input id="g45input" type="number" min="0" max="99" value="${count}" aria-label="결제완료 누적 건수" style="width:64px;min-height:44px;text-align:center;border:1px solid var(--line);border-radius:8px;padding:6px;font-weight:700;background:#fdfbf7">
      <button class="btn ghost tiny" data-g45="1" aria-label="한 건 더하기">+</button>
      <span class="muted" style="font-size:12px;margin-left:auto">이 기기에만 저장</span>
    </div>`;
}

/* ─────────────── 차트 ─────────────── */
function trendSvg(daily, opts) {
  const o = opts || {};
  const rows = daily || [];
  if (!rows.length) return '<div class="muted" style="font-size:13px;padding:18px 0;text-align:center">표시할 데이터가 없습니다</div>';
  // 실제 픽셀 폭으로 viewBox 를 잡는다 — 폭이 다른 화면에서 글자가 늘어나지 않게(1:1 스케일).
  const W = Math.max(260, Math.round(o.width || 320));
  const H = Math.max(150, Math.round(o.height || 170));
  const L = 34, R = 10, T = 12, B = 22;
  const bars = rows.map((r) => num(r[o.barKey]) || 0);
  const line = rows.map((r) => num(r[o.lineKey]));
  const maxBar = Math.max(1, ...bars);
  const maxLine = Math.max(1, ...line.filter((x) => x != null));
  const iw = (W - L - R) / rows.length;
  const bw = Math.max(1.2, iw * 0.62);
  const yBar = (v) => T + (H - T - B) * (1 - v / maxBar);
  const yLine = (v) => T + (H - T - B) * (1 - v / maxLine);
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(o.ariaLabel || '추이 그래프')}">`;
  [0, 0.5, 1].forEach((f) => {
    const y = T + (H - T - B) * f;
    svg += `<line class="gl" x1="${L}" y1="${y}" x2="${W - R}" y2="${y}"></line>`;
  });
  rows.forEach((r, i) => {
    const x = L + i * iw + (iw - bw) / 2;
    const y = yBar(bars[i]);
    svg += `<rect class="bar${i >= rows.length - 3 ? ' hot' : ''}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.8, (H - B) - y).toFixed(1)}" rx="1"></rect>`;
  });
  const pts = [];
  rows.forEach((r, i) => {
    if (line[i] == null) return;
    pts.push(`${(L + i * iw + iw / 2).toFixed(1)},${yLine(line[i]).toFixed(1)}`);
  });
  if (pts.length > 1) {
    const area = `${L + iw / 2},${H - B} ${pts.join(' ')} ${L + (rows.length - 1) * iw + iw / 2},${H - B}`;
    svg += `<polygon class="area" points="${area}"></polygon>`;
    svg += `<polyline class="line" points="${pts.join(' ')}"></polyline>`;
    svg += `<circle class="dot" cx="${L + (rows.length - 1) * iw + iw / 2}" cy="${yLine(line[line.length - 1]).toFixed(1)}" r="2.4"></circle>`;
  }
  svg += `<text class="lbl" x="2" y="${T + 8}">${fmt(maxBar)}</text>`;
  svg += `<text class="lbl" x="2" y="${H - B}">0</text>`;
  svg += `<text class="lbl" x="${L}" y="${H - 6}">${esc(rows[0].date.slice(5))}</text>`;
  svg += `<text class="lbl" x="${W - R}" y="${H - 6}" text-anchor="end">${esc(rows[rows.length - 1].date.slice(5))}</text>`;
  svg += `<text class="lbl" x="${W - R}" y="${T + 8}" text-anchor="end">${o.lineLabel || ''} ${fmt(maxLine)}</text>`;
  svg += '</svg>';
  return svg;
}

/* ─────────────── 유입 ─────────────── */
function renderInflow(v) {
  const t = v.traffic;
  const daily = t.daily || [];
  const last = daily[daily.length - 1];
  const prev = daily[daily.length - 2];
  const sumUv = daily.reduce((a, r) => a + (num(r.uv) || 0), 0);
  const sumPv = daily.reduce((a, r) => a + (num(r.pv) || 0), 0);
  const sumOrders = daily.reduce((a, r) => a + (num(r.orders) || 0), 0);
  const cvr = Core.cvrOf(sumUv, sumOrders);
  // 체류·이탈은 파일에 그 열이 없으면 0이 아니라 '미확인'이다(0과 없는 값을 섞지 않는다)
  const dwellRows = daily.filter((r) => num(r.dwellSec) != null);
  const bounceRows = daily.filter((r) => num(r.bouncePct) != null);
  const dwell = dwellRows.length ? Math.round(dwellRows.reduce((a, r) => a + Number(r.dwellSec), 0) / dwellRows.length) : null;
  const bounce = bounceRows.length ? Math.round(bounceRows.reduce((a, r) => a + Number(r.bouncePct), 0) / bounceRows.length) : null;

  $('#inflowSrc').textContent = UPLOAD
    ? `업로드 ${new Date(UPLOAD.savedAt).toLocaleDateString('ko-KR')} · ${UPLOAD.rows.length}일`
    : (DATA_MODE === 'DEMO' ? 'DEMO 데이터' : '데이터 없음');
  // LIVE 기본값에서는 되돌릴 데모가 없다 — 지울 업로드가 있을 때만 '업로드 지우기'로 둔다.
  const resetBtn = $('#inflowUseDemo');
  resetBtn.textContent = DATA_MODE === 'DEMO' ? '데모 데이터로 되돌리기' : '업로드 지우기';
  resetBtn.hidden = !UPLOAD && DATA_MODE !== 'DEMO';
  $('#inflowKpis').innerHTML = `
    <div class="kpi"><i>순방문자(UV)</i><b>${fmt(last ? last.uv : null)}<small>명</small></b><div class="sub">${prev && last ? `전일 ${last.uv - prev.uv >= 0 ? '+' : ''}${fmt(last.uv - prev.uv)}` : '전일 비교 없음'}</div></div>
    <div class="kpi ${{ GOOD: 'good', WARN: 'warn', CRIT: 'crit' }[Core.kpiLevel('cvr', cvr)] || ''}"><i>전환율</i><b>${pct(cvr)}</b><div class="sub">결제 ${fmt(sumOrders)}건 / UV ${fmt(sumUv)}</div></div>
    <div class="kpi"><i>체류·이탈</i><b>${dwell == null ? '—' : `${dwell}s`}</b><div class="sub">이탈률 ${bounce == null ? '—' : `${bounce}%`}</div></div>`;
  const inEl = $('#inflowChart');
  inEl.innerHTML = trendSvg(daily.slice(-28), { barKey: 'uv', lineKey: 'cvr', barLabel: 'UV', lineLabel: 'CVR', width: inEl.clientWidth || 320, height: inEl.clientWidth > 900 ? 240 : 170, ariaLabel: '방문자와 전환율 추이' });
  $('#inflowTrendHint').textContent = daily.length ? `${daily.length}일 누적 · 최근 28일 표시` : '업로드 필요';

  const ch = t.channels || [];
  const chSum = ch.reduce((a, c) => a + (num(c.uv) || 0), 0) || 1;
  $('#channelTable').innerHTML = `
    <thead><tr><th>경로</th><th class="num">UV</th><th class="num">비중</th><th class="num">결제</th><th class="num">CVR</th></tr></thead>
    <tbody>${ch.length ? ch.map((c) => `
      <tr>
        <td class="name">${esc(c.channel)}${c.marketingLink ? ' <span class="pill demo">4.63%</span>' : ''}</td>
        <td class="num">${fmt(c.uv)}</td>
        <td class="num">${Core.trunc2(((num(c.uv) || 0) / chSum) * 100)}%</td>
        <td class="num">${fmt(c.orders)}</td>
        <td class="num">${pct(Core.cvrOf(c.uv, c.orders))}</td>
      </tr>`).join('') : '<tr><td colspan="5" class="muted">데이터 없음</td></tr>'}</tbody>`;

  const kw = (t.keywords || []).slice(0, 12);
  $('#kwHint').textContent = (t.keywords || []).length ? `TOP ${kw.length}` : '';
  $('#keywordTable').innerHTML = `
    <thead><tr><th>검색어</th><th class="num">UV</th><th class="num">결제</th><th class="num">CVR</th></tr></thead>
    <tbody>${kw.length ? kw.map((k) => `<tr><td class="name">${esc(k.keyword)}</td><td class="num">${fmt(k.uv)}</td><td class="num">${fmt(k.orders)}</td><td class="num">${pct(Core.cvrOf(k.uv, k.orders))}</td></tr>`).join('') : '<tr><td colspan="4" class="muted">데이터 없음</td></tr>'}</tbody>`;

  const f = t.funnel;
  $('#funnel').innerHTML = f ? [
    ['상품조회', f.views, '#cbb695'],
    ['장바구니', f.cart, '#d8b98a'],
    ['결제완료', f.paid, '#2f7a4f'],
  ].map(([label, val, color]) => {
    const p = f.views > 0 ? Math.round((val / f.views) * 1000) / 10 : 0;
    return `<div style="display:grid;gap:3px;margin-bottom:8px">
      <div style="display:flex;font-size:12.5px"><span>${label}</span><span style="margin-left:auto;font-weight:800">${fmt(val)}</span></div>
      <div class="track"><i style="width:${Math.max(1, p)}%;background:${color}"></i></div>
      <div class="muted" style="font-size:12px">조회 대비 ${p}%</div>
    </div>`;
  }).join('') : '<div class="muted" style="font-size:13px">퍼널 데이터가 없습니다 — 쇼핑행동분석 표가 포함된 파일을 올려 주세요.</div>';
}

/* ─────────────── 주문 ─────────────── */
const STAGE_LABEL = { NEW: '신규', ORDER_WAIT: '발주대기', DISPATCH_WAIT: '발송대기', IN_TRANSIT: '배송중', CONFIRMED: '구매확정' };
// 트랙은 픽스처(DEMO)에만 있다. 실주문(시트)에는 없어서 '' — '국내'로 지어내지 않는다.
const trackLabel = (t) => (t === 'GLOBAL' ? '해외' : t === 'DOMESTIC' ? '국내' : '');

function orderEmptyText() {
  const errs = (LIVE && LIVE.errors) || [];
  if (LIVE) {
    if (errs.length) return `주문 0건 — 다만 시트 조회 일부가 실패했습니다(${esc(errs.map((e) => e.action).join(', '))}). 위 상태줄의 커머스API 줄을 먼저 보세요.`;
    return STORE_MODE === 'PRE_OPEN_PREP'
      ? '12월 준비 모드 — 시트 Orders 0행. 주문이 들어오면 1분 폴링이 시트에 쓰고 이 화면이 5분 안에 읽습니다.'
      : '처리 대기 0건 — 시트 Orders 가 비어 있습니다.';
  }
  return STORE_MODE === 'PRE_OPEN_PREP'
    ? '시트가 연결되지 않아 주문 수를 알 수 없습니다(0건이 아닙니다). 개업 전이라 급한 일은 아닙니다.'
    : '시트가 연결되지 않아 주문 수를 알 수 없습니다(0건이 아닙니다). 지금 연결하세요.';
}

function renderOrders(v) {
  const open = v.pipeline;
  const soon = Core.dueSoonOrders(v.orders, v.now);
  $('#orderSummary').innerHTML = v.orders.length
    ? `<div class="banner live"><span>📦</span><div>진행 <b>${open.NEW + open.ORDER_WAIT + open.DISPATCH_WAIT + open.IN_TRANSIT}건</b> · 발주대기 <b>${open.ORDER_WAIT}건</b> · 하루 안에 보내야 할 주문 <b>${soon.length}건</b></div></div>`
    : `<div class="banner prep"><span>📦</span><div>${orderEmptyText()}${v.known.orders ? '' : '<br><button class="btn ghost tiny" type="button" data-connect="1" style="margin-top:8px">시트 연결</button>'}</div></div>`;

  $('#pipeline').innerHTML = Object.keys(STAGE_LABEL).map((k) => `
    <button type="button" data-stage="${k}" aria-pressed="${ORDER_FILTER === k}">
      <span class="s">${STAGE_LABEL[k]}</span><span class="c">${v.known.orders ? (v.pipeline[k] || 0) : '—'}</span>
    </button>`).join('');

  $('#dispatchCard').hidden = !soon.length && !v.fake.length; // 급한 게 없으면 자리를 차지하지 않는다
  $('#dispatchList').innerHTML = [
    ...soon.map(({ order: o, sla }) => `
      <div class="item">
        <div class="row1"><button class="nm" type="button" data-order="${esc(o.productOrderId)}">${esc(o.name)}</button><span class="pill ${sla.level === 'CRIT' ? 'crit' : 'warn'}">${esc(sla.label)}</span></div>
        <div class="meta"><span>${STAGE_LABEL[o.stage]}</span><span>${esc([trackLabel(o.track), o.option, `${o.qty}개`].filter(Boolean).join(' · '))}</span><span>도매 <b>${esc(o.domaesinOrderNo || '미발주')}</b></span></div>
        <div class="acts">${orderActions(o)}</div>
      </div>`),
    ...v.fake.map((o) => `
      <div class="item">
        <div class="row1"><button class="nm" type="button" data-order="${esc(o.productOrderId)}">${esc(o.name)}</button><span class="pill crit">24h 미집화</span></div>
        <div class="meta"><span>발송 ${new Date(o.dispatchedAt).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit' })}</span><span>택배사가 아직 가져가지 않았습니다 — 송장번호 확인</span></div>
      </div>`),
  ].join('');

  const list = Core.queryOrders(v.orders, { q: ORDER_QUERY, stage: ORDER_FILTER });
  $('#orderCount').textContent = !v.known.orders ? '시트 미연결' : `${list.length}건${ORDER_FILTER ? ` · ${STAGE_LABEL[ORDER_FILTER]}` : ''}${list.length !== v.orders.length ? ` / 전체 ${v.orders.length}건` : ''}`;
  $('#orderEmpty').innerHTML = list.length ? '' : `<div class="empty">${v.orders.length
    ? `조건에 맞는 주문이 없습니다.<br><button class="btn ghost tiny" type="button" data-clear="orders">검색·필터 지우기</button>`
    : (v.known.orders ? '아직 주문이 없습니다.' : '시트를 연결하면 주문이 여기에 나옵니다.')}</div>`;
  $('#orderTable').innerHTML = !list.length ? '' : `
    <thead><tr><th>상품 · 주문번호</th><th class="num">금액</th><th class="num">예상 순익</th><th>택배</th><th>기한</th><th>단계</th></tr></thead>
    <tbody>${list.slice(0, SHOWN.orders).map((o) => {
      const sla = Core.dispatchSla(o.dispatchDue, v.now);
      const due = o.stage === 'CONFIRMED' ? '<span class="pill good">완료</span>'
        : o.stage === 'IN_TRANSIT' ? `<span class="pill ${o.collectedAt ? 'good' : 'warn'}">${o.collectedAt ? '배송중' : '집화 대기'}</span>`
          : `<span class="pill ${sla.level === 'CRIT' ? 'crit' : sla.level === 'WARN' ? 'warn' : 'good'}">${esc(sla.label)}</span>`;
      return `<tr data-order="${esc(o.productOrderId)}">
        <td class="name"><button class="rowbtn" type="button">${esc(o.name)}</button><span class="sub">${esc([o.option, `${o.qty}개`, trackLabel(o.track), o.productOrderId].filter(Boolean).join(' · '))}</span></td>
        <td class="num money" data-l="금액">${secret(o.amount)}</td>
        <td class="num money" data-l="예상 순익">${secret(o.est.profitKrw)}</td>
        <td data-l="택배">${esc(o.courier || '—')}</td>
        <td data-l="기한">${due}</td>
        <td class="flags"><span class="pill ${o.stage === 'CONFIRMED' ? 'good' : o.stage === 'NEW' || o.stage === 'ORDER_WAIT' ? 'warn' : 'mute'}">${STAGE_LABEL[o.stage]}</span></td>
      </tr>`;
    }).join('')}</tbody>`;

  $('#orderMore').innerHTML = moreButton('orders', list.length);

  renderRunbook();
}

function moreButton(key, total) {
  const left = total - SHOWN[key];
  return left > 0 ? `<button class="btn ghost block" type="button" data-show-more="${key}" style="margin-top:10px">${left}개 더 보기</button>` : '';
}

/** 단계마다 지금 할 일 하나만 버튼으로 준다 */
function orderActions(o) {
  const id = esc(o.productOrderId);
  if (o.stage === 'NEW' || o.stage === 'ORDER_WAIT') return `<button class="btn primary tiny" type="button" data-buy="${id}">도매 발주하기</button>`;
  if (o.stage === 'DISPATCH_WAIT') return `<button class="btn primary tiny" type="button" data-invoice="${id}">송장 넣기</button>`;
  return '';
}

function orderSheet(productOrderId) {
  const v = view();
  const o = v.orders.find((x) => x.productOrderId === productOrderId);
  if (!o) return;
  const sla = Core.dispatchSla(o.dispatchDue, v.now);
  const todo = ['NEW', 'ORDER_WAIT', 'DISPATCH_WAIT'].includes(o.stage);
  const msg = o.stage === 'NEW' || o.stage === 'ORDER_WAIT' ? RUNBOOK[0].copy : RUNBOOK[2].copy;
  const cell = (k, val) => `<div><i>${k}</i><b>${val}</b></div>`;
  openSheet(`<h3>${esc(o.name)}</h3>
    <p>${esc([o.option, `${o.qty}개`].filter(Boolean).join(' · '))}</p>
    <div class="kv">
      ${cell('단계', esc(STAGE_LABEL[o.stage]))}${cell('발송기한', todo ? esc(sla.label) : '—')}
      ${cell('결제금액', secret(o.amount, '원'))}${cell('예상 순익', secret(o.est.profitKrw, '원'))}
      ${cell('도매 예상 결제', secret(o.est.supplyKrw, '원'))}${cell('도매 주문', esc(o.domaesinOrderNo || (o.stage === 'NEW' || o.stage === 'ORDER_WAIT' ? '미발주' : '번호 기록 없음')))}${cell('송장', esc([o.courier, o.trackingNo].filter(Boolean).join(' ') || '없음'))}
    </div>
    <div class="sheet-acts">
      ${orderActions(o)}
      ${o.src && o.src.url ? `<a class="btn ghost" href="${esc(o.src.url)}" target="_blank" rel="noopener">도매의신 상품 열기</a>` : ''}
      <button class="btn ghost" type="button" data-copytext="${esc(o.productOrderId)}">주문번호 복사 · ${esc(o.productOrderId)}</button>
      ${o.stage === 'CONFIRMED' ? '' : `<button class="btn ghost" type="button" data-copytext="${esc(msg)}">고객 안내문구 복사</button>`}
    </div>`);
}

const RUNBOOK = [
  { t: '주문 확인 · 도매처 실재고/단가 대조', min: '2분', body: '신규 주문의 상품·옵션·수량을 확인하고, 도매의신에서 지금도 살 수 있는지(품절 아님)와 공급가가 그대로인지 본다.', chk: '도매처 결제액(배송비 포함)이 정산 예정액보다 작은가?', copy: '안녕하세요, 묘한살림입니다 :) 주문해 주신 상품 확인되었습니다. 꼼꼼히 검수해서 안전하게 출고하겠습니다!' },
  { t: '발주확인 · 도매의신 위탁 발주', min: '4분', body: '스마트스토어에서 [발주확인]을 누르고, 도매의신 주문서에 받는 분 이름·연락처·주소·배송메모를 그대로 넣어 결제한다.', chk: '결제자가 아니라 "받는 분" 이름·번호·주소가 정확히 들어갔는가?', copy: '[위탁발송] 거래명세서·가격표·홍보물은 동봉하지 말아 주세요. 파손 주의 부탁드립니다.' },
  { t: '송장 수집 · 발송처리', min: '2분', body: '도매의신에서 출고되면 송장번호를 복사해 스마트스토어 [발송처리]에 택배사와 송장번호를 넣는다. 발송기한은 결제+3영업일이다.', chk: '택배사가 실제 출고 택배사와 같은가?', copy: '고객님, 주문하신 상품이 오늘 출고되었습니다! 택배사 사정에 따라 보통 1~2영업일 안에 받아보실 수 있어요. 감사합니다 :)' },
  { t: '배송 추적 · CS·반품 방어', min: '1분', body: '집화·배송완료를 확인하고, 파손·오배송 클레임은 사진을 먼저 요청한다. 단순변심 반품은 왕복 배송비를 먼저 안내한다.', chk: '반품 안내 전에 이 상품의 왕복 반품비를 확인했는가?', copy: '단순변심 반품은 왕복 배송비가 발생합니다. 상품 파손·오배송이라면 박스와 상품 사진을 톡톡으로 보내주세요. 확인 후 바로 처리해 드리겠습니다.' },
  { t: '일일 마감 · 45건 게이지 확인', min: '1분', body: '오늘 건수·매출을 정산·세무 탭의 일일 마감에 넣고, 결제완료 누적을 게이지에 반영한다.', chk: '취소·반품 확정 건이 누적 카운트에 반영됐는가?', copy: '[날짜] 신규 0건 / 누적 00건 / 도매 발주 완료 / 특이사항 없음' },
];

function renderRunbook() {
  const done = readLS(LS.runbook, []);
  $('#runbook').innerHTML = RUNBOOK.map((s, i) => `
    <div class="step${done.includes(i) ? ' done' : ''}">
      <button class="step-top" type="button" aria-expanded="false"><span class="step-no">${done.includes(i) ? '✓' : i + 1}</span><span class="step-t">${esc(s.t)}</span><span class="step-min">${esc(s.min)}</span><span class="muted" style="font-size:12px">▾</span></button>
      <div class="step-body" hidden>
        <p style="margin:0">${esc(s.body)}</p>
        <div class="chk"><span>⚠️</span><span>${esc(s.chk)}</span></div>
        <button class="copy" data-copy="${esc(s.copy)}">${esc(s.copy)}</button>
        <button class="btn ghost tiny" data-done="${i}">${done.includes(i) ? '완료 취소' : '이 단계 완료'}</button>
      </div>
    </div>`).join('');
  $('#rbProg').textContent = `${done.length} / ${RUNBOOK.length} 완료`;
}

/* ─────────────── 클레임 ─────────────── */
// 화면 픽스처는 영어 키, GAS load_claims 는 한글 유형('취소'·'반품'·'교환')을 준다 — 둘 다 읽는다.
const TYPE_LABEL = { CHANGE_OF_MIND: '단순변심', DEFECT: '파손·불량', CUSTOMS_HOLD: '통관보류', '취소': '취소', '반품': '반품', '교환': '교환' };
const FAULT_LABEL = { BUYER: '구매자', SELLER: '판매자', WHOLESALER: '도매처' };
const GRADE_LABEL = { DOMESTIC_STD: '국내 일반', DOMESTIC_LARGE: '국내 대형', GLOBAL: '해외' };
const MSG = {
  MSG_RETURN_SIMPLE_DOM: '단순변심 반품 접수 안내드립니다. 상품 미개봉·구성품 완비 상태에 한해 수령 후 7일 이내 반품이 가능하며, 왕복 택배비 6,000원(대형 상품 10,000원)이 환불 금액에서 자동 차감됩니다. 지정 택배사 수거 접수를 진행해 드렸으니 문 앞에 포장해 두시면 기사님이 방문 수거합니다.',
  MSG_RETURN_DEFECT: '제품 수령 과정에서 불편을 드려 죄송합니다. 신속한 처리를 위해 ① 외부 택배 박스 송장 사진 1장 ② 불량·파손 부위 사진 1장을 톡톡으로 보내주시면, 확인 즉시 추가 비용 없이 전액 환불 또는 새 상품 재발송을 진행해 드리겠습니다.',
  MSG_CUSTOMS_HOLD: "주문하신 상품이 세관 통관 과정에서 '수취인 성함·연락처와 개인통관고유부호 불일치'로 보류되었습니다. 모바일 관세청 앱 또는 unipass.customs.go.kr에서 수취인 본인 명의 부호를 확인하신 후, 보세창고 보관료 발생 방지를 위해 [보류통보일+3영업일 15:00]까지 톡톡으로 [수취인명 / 연락처 / P로 시작하는 13자리 부호]를 회신해 주세요. 기한 내 미회신 시 관세청 규정에 따라 반송·폐기 실비가 청구될 수 있습니다.",
};

function renderClaims(v) {
  const open = v.claims.filter((c) => c.status === 'OPEN');
  const over = open.filter((c) => c.sla.level === 'CRIT');
  const deduct = open.reduce((a, c) => a + (num(c.deductKrw) || 0), 0);
  $('#claimSummary').innerHTML = v.claims.length
    ? `<div class="banner ${over.length ? 'demo' : 'live'}"><span>${over.length ? '⏰' : '✅'}</span><div>미처리 <b>${open.length}건</b> · SLA 초과 <b>${over.length}건</b> · 예상 차감액 <b>${secret(deduct, '원')}</b>${over.length ? ' — 24시간이 지난 클레임부터 처리하세요.' : ''}</div></div>`
    : `<div class="banner prep"><span>${v.known.claims ? '✅' : '🔌'}</span><div>${v.known.claims ? '미처리 클레임 0건입니다. 문의·리뷰는 아직 자동으로 모으지 않으니 톡톡에서 확인하세요.' : '시트 미연결 — 클레임 수를 알 수 없습니다(0건이 아닙니다).<br><button class="btn ghost tiny" type="button" data-connect="1" style="margin-top:8px">시트 연결</button>'}</div></div>`;

  $('#claimList').innerHTML = open.length ? open.map((c) => `
    <div class="item">
      <div class="row1"><span class="nm">${esc(claimTitle(c))}</span>
        <span class="pill ${c.sla.level === 'CRIT' ? 'crit' : c.sla.level === 'WARN' ? 'warn' : c.sla.level === 'GOOD' ? 'good' : 'mute'}">${c.sla.level === 'UNKNOWN' ? 'SLA 미확인' : c.sla.level === 'CRIT' ? `SLA ${Math.abs(c.sla.hoursLeft)}h 초과` : `SLA ${c.sla.hoursLeft}h`}</span></div>
      <div class="meta"><span>${esc(c.productOrderId)}</span>${c.grade ? `<span>${esc(GRADE_LABEL[c.grade] || c.grade)}</span>` : ''}<span>차감 <b>${secret(c.deductKrw, '원')}</b></span><span>${c.action === 'RETRIEVE' || c.refundCapKrw === 0 ? '전액 회수' : `환불상한 <b>${secret(c.refundCapKrw, '원')}</b>`}</span><span>순익 <b class="secretv">${secret(c.netProfitDeltaKrw, '원')}</b></span></div>
      <div class="acts">
        <button class="btn ghost tiny" data-copytext="${esc(MSG[c.messageKey] || '')}">안내문구 복사</button>
        <button class="btn primary tiny" type="button" data-claim="${esc(c.claimId)}">처리 순서 보기</button>
      </div>
    </div>`).join('') : `<div class="muted" style="font-size:13px">${v.known.claims ? '미처리 클레임이 없습니다.' : '— (시트 미연결)'}</div>`;

  $('#inquiryList').innerHTML = v.inquiries.length ? v.inquiries.map((q) => `
    <div class="item">
      <div class="row1"><span class="nm">${esc(q.title)}</span><span class="pill ${q.answered ? 'good' : 'crit'}">${q.answered ? '답변 완료' : '미답변'}</span></div>
      <div class="meta"><span>${esc(q.productOrderId)}</span><span>${q.askedAgoMin != null ? `${Math.floor(q.askedAgoMin / 60)}시간 전 접수` : ''}</span></div>
    </div>`).join('') : `<div class="muted" style="font-size:13px">${v.known.inquiries ? '문의가 없습니다.' : '문의는 아직 자동으로 모으지 않습니다 — 톡톡에서 확인하세요.'}</div>`;

  calcClaim();
}

/** 유형·귀책 — 실클레임은 귀책이 비어 있을 수 있다(빈 꼬리표를 남기지 않는다) */
function claimTitle(c) {
  return [TYPE_LABEL[c.type] || c.type, FAULT_LABEL[c.fault] || c.fault].filter(Boolean).join(' · ') || '유형 미확인';
}

function calcClaim() {
  const p = {
    type: $('#clType').value,
    fault: $('#clFault').value,
    grade: $('#clGrade').value,
    salePrice: num($('#clSale').value),
    supplyPrice: num($('#clSupply').value) || 0,
    orderProfitKrw: num($('#clProfit').value),
    options: {},
  };
  const extra = num($('#clFee').value) || 0;
  if (p.type === 'CUSTOMS_HOLD') p.options.disposalFeeKrw = extra;
  else if (p.grade === 'GLOBAL' && p.type === 'CHANGE_OF_MIND') p.options.roundTripFeeKrw = extra || 15000;
  else if (p.grade === 'GLOBAL' && p.type === 'DEFECT') p.options.internationalFreightKrw = extra;
  const r = Core.claimPreview(p);
  $('#clDeduct').textContent = secret(r.deductKrw, '원');
  $('#clCap').textContent = r.action === 'RETRIEVE' ? '전액 회수' : (r.refundCapKrw == null ? '—' : secret(r.refundCapKrw, '원'));
  $('#clDelta').textContent = r.netProfitDeltaKrw == null ? '—' : secret(r.netProfitDeltaKrw, '원');
  $('#clAction').textContent = { RETRIEVE: '회수', SCRAP: '폐기', PARTIAL_REFUND: '부분환불', REJECT: '거절', BLOCKED_ALREADY_ORDERED: '승인 차단' }[r.action] || r.action;
  const vd = $('#clVerdict');
  vd.className = `verdict${r.blocked || r.action === 'REJECT' ? ' crit' : r.action === 'PARTIAL_REFUND' ? ' warn' : ''}`;
  vd.textContent = r.blocked
    ? '기발주 건입니다. 도매의신 취소완료를 확인한 뒤 승인하세요.'
    : (r.reasons.length ? r.reasons.join(' · ') : '계산 결과 없음');
  $('#clMsgWrap').innerHTML = r.messageKey ? `<button class="copy" data-copytext="${esc(MSG[r.messageKey])}">${esc(MSG[r.messageKey])}</button>` : '';
}

/* ─────────────── 상품·SEO ─────────────── */
function renderProducts(v) {
  const all = v.products || [];
  const count = (f) => Core.queryProducts(all, { filter: f }).length;
  const suspended = all.filter((p) => p.status === 'SUSPENSION').length;
  const domestic = all.filter((p) => p.track === 'DOMESTIC').length;
  const allSuspended = suspended > 0 && suspended === domestic;
  $('#productHint').textContent = allSuspended ? `국내 ${suspended}종 모두 판매중지` : `판매중지 ${suspended}종`;
  $('#productSort').value = PRODUCT_VIEW.sort;
  $('#trackChips').innerHTML = [['ALL', '전체'], ['ISSUE', '손볼 것'], ['DOMESTIC', '국내'], ['GLOBAL', '해외']]
    .map(([k, label]) => `<button type="button" class="chip" data-track="${k}" aria-pressed="${PRODUCT_VIEW.filter === k}">${label} ${k === 'ALL' ? all.length : count(k)}</button>`).join('');
  const rows = Core.queryProducts(all, PRODUCT_VIEW);
  $('#productCount').textContent = `${rows.length}종${MASK ? ' · 금액은 위의 [금액 보기]를 누르면 나옵니다' : ''}`;
  $('#productEmpty').innerHTML = rows.length ? '' : `<div class="empty">${PRODUCT_VIEW.filter === 'ISSUE' && !PRODUCT_VIEW.q ? '손볼 상품이 없습니다.' : '조건에 맞는 상품이 없습니다.'}<br><button class="btn ghost tiny" type="button" data-clear="products">검색·필터 지우기</button></div>`;
  $('#productTable').innerHTML = !rows.length ? '' : `
    <thead><tr><th>상품</th><th class="num">판매가</th><th class="num">순익</th><th class="num">마진</th><th class="num">SEO</th><th>상태</th></tr></thead>
    <tbody>${rows.slice(0, SHOWN.products).map((p) => {
      const pills = Core.productIssues(p).map((i) => `<span class="pill ${i.level === 'CRIT' ? 'crit' : 'warn'}">${esc(i.text)}</span>`);
      if (p.status === 'DRAFT') pills.push('<span class="pill mute">등록 전</span>');
      else if (p.status !== 'SUSPENSION') pills.push('<span class="pill good">판매중</span>');
      else if (!allSuspended) pills.push('<span class="pill crit">판매중지</span>'); // 전부 중지면 줄마다 되풀이하지 않는다
      return `<tr data-product="${esc(p.sku)}">
        <td class="name"><button class="rowbtn" type="button">${esc(p.name)}</button><span class="sub">${p.track === 'GLOBAL' ? '해외' : '국내'} · ${esc(p.sku)}</span></td>
        <td class="num money" data-l="판매가">${secret(p.salePrice)}</td>
        <td class="num money" data-l="순익">${secret(p.profitKrw)}</td>
        <td class="num" data-l="마진">${pct(p.marginPct)}</td>
        <td class="num${Core.productIssues(p).some((i) => i.key === 'seo') ? ' dup' : ''}" data-l="SEO">${p.seoScore == null ? '—' : p.seoScore}</td>
        <td class="flags">${pills.join('')}</td>
      </tr>`;
    }).join('')}</tbody>`;
  $('#productMore').innerHTML = moreButton('products', rows.length);
  renderMarginCalc();
}

function setProductView(patch) {
  PRODUCT_VIEW = Object.assign({}, PRODUCT_VIEW, patch);
  SHOWN.products = PAGE;
  writeLS(LS.productView, { filter: PRODUCT_VIEW.filter, sort: PRODUCT_VIEW.sort });
  renderProducts(view());
}

function productSheet(sku) {
  const p = productsNow().find((x) => x.sku === sku);
  if (!p) return;
  const issues = Core.productIssues(p);
  const cell = (k, val) => `<div><i>${k}</i><b>${val}</b></div>`;
  const seoNotes = (p.seoViolations || []).filter(Boolean);
  const calcAt = ((MODEL && MODEL.skus) || []).findIndex((m) => m.code === sku);
  openSheet(`<h3>${esc(p.name)}</h3>
    <p>${p.track === 'GLOBAL' ? '해외' : '국내'} · ${esc(p.sku)} · ${p.status === 'SUSPENSION' ? '판매중지' : p.status === 'DRAFT' ? '등록 전' : '판매중'}</p>
    ${issues.length ? `<div>${issues.map((i) => `<span class="pill ${i.level === 'CRIT' ? 'crit' : 'warn'}">${esc(i.text)}</span>`).join(' ')}</div>` : ''}
    <div class="kv">
      ${cell('판매가', secret(p.salePrice, '원'))}${cell('공급가+배송', num(p.supplyPrice) == null ? '—' : secret(p.supplyPrice + (num(p.shipFee) || 0), '원'))}
      ${cell('한 건 순익', secret(p.profitKrw, '원'))}${cell('마진', pct(p.marginPct))}
      ${cell('마진 15% 최소가', secret(p.breakevenSalePrice, '원'))}${cell('반품 1건 손실', p.returnImpact ? `순익 ${p.returnImpact.unitsOfProfit}건분` : '—')}
      ${cell('SEO', p.seoScore == null ? '미측정' : `${p.seoScore}점`)}${cell('품절 옵션', esc((p.soldOptionLabels || []).map(Core.optionName).join(', ') || (p.soldOut ? '전체 품절' : '없음')))}
    </div>
    ${seoNotes.length ? `<p class="note"><b>SEO 보완</b> ${esc(seoNotes.join(' · '))}</p>` : ''}
    ${(p.optionMissing || []).length ? `<p class="note"><b>스토어에 없는 옵션</b> ${esc(p.optionMissing.join(' · '))}</p>` : ''}
    <p class="note">공급가·품절은 ${esc(MODEL.snapshotAt ? new Date(MODEL.snapshotAt).toLocaleDateString('ko-KR') : '확인 전')} 기준입니다. 판매가를 바꾸기 전에 도매의신에서 다시 확인하세요.</p>
    <div class="sheet-acts">
      ${p.domesinUrl ? `<a class="btn primary" href="${esc(p.domesinUrl)}" target="_blank" rel="noopener">도매의신에서 확인</a>` : ''}
      ${p.storeUrl ? `<a class="btn ghost" href="${esc(p.storeUrl)}" target="_blank" rel="noopener">스토어 상품 페이지</a>` : ''}
      ${calcAt >= 0 ? `<button class="btn ghost" type="button" data-calc="${calcAt}">이 상품으로 마진 계산</button>` : ''}
    </div>`);
}

function renderMarginCalc() {
  const list = (MODEL.skus || []).slice();
  const pick = $('#cPick');
  if (!pick.dataset.filled) {
    pick.innerHTML = '<option value="">직접 입력</option>' + list.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join('');
    pick.dataset.filled = '1';
  }
  if (list.length && !pick.dataset.init) {
    const low = list.slice().sort((a, b) => (num(a.marginPct) ?? 999) - (num(b.marginPct) ?? 999))[0];
    pick.value = String(list.indexOf(low));
    pick.dataset.init = '1';
    fillMargin(low);
  }
}

function fillMargin(s) {
  $('#cSale').value = num(s.salePrice) ?? '';
  $('#cSupply').value = num(s.supplyPrice) ?? '';
  $('#cShip').value = num(s.shipFee) ?? 0;
  $('#cReturn').value = num(s.returnFee) ?? '';
  calcMargin();
}

function calcMargin() {
  const sale = num($('#cSale').value);
  const supply = num($('#cSupply').value);
  const ship = num($('#cShip').value) || 0;
  const ret = num($('#cReturn').value);
  const feePct = (MODEL.store && MODEL.store.feeRatePct) || 4.95;
  const resPct = (MODEL.store && MODEL.store.returnReservePct) || 4;
  if (!sale || sale <= 0 || supply == null) {
    $('#oProfit').textContent = '-'; $('#oMargin').textContent = '-'; $('#oBreakeven').textContent = '-'; $('#oReturn').textContent = '-';
    $('#oVerdict').className = 'verdict'; $('#oVerdict').textContent = '판매가와 공급가를 넣으면 판정이 나옵니다.';
    return;
  }
  const profit = Math.round(sale - supply - ship - sale * (feePct / 100) - sale * (resPct / 100));
  const margin = Math.round((profit / sale) * 1000) / 10;
  const div = 1 - feePct / 100 - resPct / 100 - 0.15;
  const be = div > 0 ? Math.ceil((supply + ship) / div) : null;
  const rt = ret ? ret * 2 : null;
  $('#oProfit').textContent = secret(profit, '원');
  $('#oMargin').textContent = `${margin}%`;
  $('#oBreakeven').textContent = be == null ? '—' : secret(be, '원');
  $('#oReturn').textContent = rt == null ? '—' : secret(rt, '원');
  const vd = $('#oVerdict');
  if (margin < 0) { vd.className = 'verdict crit'; vd.textContent = `역마진입니다. 한 건 팔 때마다 ${secret(Math.abs(profit), '원')}이 나갑니다.`; }
  else if (margin < 8) { vd.className = 'verdict crit'; vd.textContent = `마진 ${margin}% — 심각선(8%) 미만. 판매중지 검토 대상입니다.`; }
  else if (margin < 15) { vd.className = 'verdict warn'; vd.textContent = `마진 ${margin}% — 주의선(15%) 미만. 광고를 태우지 말고 묶음배송용으로만 두세요.`; }
  else { vd.className = 'verdict'; vd.textContent = `마진 ${margin}% — 기준(15%)을 넘습니다.`; }
}

/* ─────────────── 추천·소싱 ─────────────── */
function renderSourcing(v) {
  const base = (v.bundle.candidates || []);
  const saved = readLS(LS.candidates, {});
  const list = base.map((c) => Object.assign({}, c, saved[c.key] || {}));
  const verified = list.filter((c) => c.status === 'VERIFIED');
  const pending = list.filter((c) => c.status !== 'VERIFIED');
  $('#sourcingBanner').innerHTML = `<div class="banner ${DATA_MODE === 'DEMO' ? 'demo' : 'prep'}"><span>🌱</span><div>실측 완료 후보 <b>${verified.length}종</b> · 실측 대기 <b>${pending.length}종</b>. 75점 이상 + 원가·배송비 실측(evidenceUrl)이 있어야 승격합니다. ${STORE_MODE === 'PRE_OPEN_PREP' ? '12월에는 등록하지 않고 DRAFT로만 쌓습니다.' : ''}</div></div>`;
  $('#candidateList').innerHTML = list.map((c) => `
    <div class="item">
      <div class="row1"><span class="nm">${esc(c.name)}</span>
        <span class="pill ${c.status === 'VERIFIED' ? 'good' : 'warn'}">${c.status === 'VERIFIED' ? '실측 완료' : '실측 대기'}</span></div>
      <div class="meta"><span>점수 <b>${c.score}</b></span><span>마진 <b>${pct(c.marginPct)}</b></span><span>원가 ${c.unitKrw == null ? '—' : secret(c.unitKrw)}</span><span>배송 ${c.shipKrw == null ? '—' : secret(c.shipKrw)}</span>${c.badge ? `<span class="pill demo">${esc(c.badge)}</span>` : ''}</div>
      <div class="acts">
        ${c.evidenceUrl ? `<a class="btn ghost tiny" href="${esc(c.evidenceUrl)}" target="_blank" rel="noopener">원본 ↗</a>` : ''}
        ${c.status === 'VERIFIED' ? '' : `<button class="btn primary tiny" data-measure="${esc(c.key)}">실측 입력</button>`}
      </div>
    </div>`).join('');
  $('#gatePanel').innerHTML = `
    <div class="gauge"><div class="g-top"><b>1. 실측</b><span class="amt">단가·배송비·evidenceUrl</span><span class="pct">${verified.length}/${list.length}</span></div><div class="track ${verified.length === list.length ? '' : 'warn'}"><i style="width:${list.length ? (verified.length / list.length) * 100 : 0}%"></i></div></div>
    <div class="gauge"><div class="g-top"><b>2. QA·CS 게이트</b><span class="amt">표시광고·해외 고지 7종</span><span class="pct">자동</span></div><div class="track"><i style="width:100%"></i></div></div>
    <div class="gauge"><div class="g-top"><b>3. 등록</b><span class="amt">2027-01-02 사업자등록 후</span><span class="pct">잠금</span></div><div class="track crit"><i style="width:0%"></i></div></div>
    <p class="note">등록·판매상태 변경은 12월에 쓰지 않습니다(청년창업 감면 방어). 승격은 DRAFT 원장에만 쌓입니다.</p>`;
}

/* ─────────────── 정산·세무 ─────────────── */
function renderSettle(v) {
  const s = v.summary;
  const neg = (x) => (num(x) == null ? null : -x || 0); // 모르는 원가를 0 으로 바꾸지 않는다
  const rows = [
    ['매출', s.revenueKrw, '#6f4f31'],
    ['판매수수료', neg(s.feeKrw), '#b0895f'],
    ['원가', neg(s.costKrw), '#a9701c'],
    ['반품손실', neg(s.claimLossKrw), '#b2372f'],
    ['실순익', s.netProfitKrw, '#2f7a4f'],
  ];
  const max = Math.max(1, ...rows.map((r) => Math.abs(r[1])));
  $('#pnlHint').textContent = DATA_MODE === 'DEMO' ? 'DEMO 30건 기준' : !v.known.orders ? '시트 미연결' : s.netProfitKrw == null ? '원가 미수집 — 순익은 시트에서 확인' : '시트 주문 기준';
  $('#pnl').innerHTML = rows.map(([label, val, color]) => `
    <div style="display:grid;gap:3px;margin-bottom:8px">
      <div style="display:flex;font-size:12.5px"><span>${label}</span><span style="margin-left:auto;font-weight:800" class="${label === '실순익' ? 'secretv' : ''}">${secret(val)}</span></div>
      <div class="track"><i style="width:${Math.min(100, (Math.abs(val) / max) * 100)}%;background:${color}"></i></div>
    </div>`).join('') + `<p class="note">이익률 ${pct(s.marginPct)} · 객단가 ${secret(s.aovKrw, '원')} · 30일 반품률 ${pct(s.returnRatePct)}${DATA_MODE === 'DEMO' ? ' (DEMO 표본 30건·클레임 6건이라 실제보다 높게 보입니다)' : ''}</p>`;

  const rec = v.rec;
  $('#settleHint').textContent = rec.rows.length ? `일치 ${rec.matched} · 차이 ${rec.diffs}` : '정산 데이터 없음';
  $('#settleTable').innerHTML = rec.rows.length ? `
    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px">${Object.keys(rec.byCause).map((c) => `<span class="pill ${rec.byCause[c] ? 'warn' : 'mute'}">${esc(c)} ${rec.byCause[c]}</span>`).join('')}</div>
    <div class="tbl-wrap"><table class="t">
      <thead><tr><th>정산일</th><th>주문</th><th class="num">예상</th><th class="num">실제</th><th class="num">차이</th><th>원인</th></tr></thead>
      <tbody>${rec.rows.map((r) => `<tr>
        <td>${esc(r.settleDate)}</td><td>${esc(r.orderId)}</td>
        <td class="num">${secret(r.expectedKrw)}</td><td class="num">${secret(r.actualKrw)}</td>
        <td class="num">${r.diffKrw === 0 ? '0' : (MASK ? '•••' : `${fmt(r.diffKrw)}`)}</td>
        <td>${r.matched ? '<span class="pill good">일치</span>' : `<span class="pill warn">${esc(r.diffCause)}</span>`}</td>
      </tr>`).join('')}</tbody>
    </table></div>` : `<div class="muted" style="font-size:13px">${STORE_MODE === 'PRE_OPEN_PREP' ? '12월은 확정 정산 0건 — 첫 구매확정 +1영업일 이후 채워집니다.' : '정산 API 연결 후 표시됩니다.'}</div>`;

  $('#taxDetail').innerHTML = v.gauges.map((g) => `
    <div class="gauge ${g.level.toLowerCase()}">
      <div class="g-top"><b>${esc(g.label)}</b><span class="amt">${secret(v.annualKrw)} / ${fmt(g.baseKrw)}</span><span class="pct">${g.pct}%</span></div>
      <div class="track ${g.level.toLowerCase()}"><i style="width:${Math.min(100, Math.max(0, g.pct))}%"></i></div>
      <div class="g-note">${esc(g.note)} · 남은 여유 ${secret(g.remainKrw)}</div>
    </div>`).join('') + `<p class="note">기준은 <b>연 순익</b>입니다. 12월은 매출 0원이라 게이지도 0이며, DEMO에서는 시뮬레이션 값(${secret(v.annualKrw)})으로 경보 색을 확인합니다.</p>`;

  render45(v);
  renderResale(v);
  renderClosing();
}

/* ─────────────── 채널 정리 · 번개 정산 ─────────────── */
const RESALE_ACTIONS = {
  INSPECTED_GRADE: [['LIST', '번개 게시']],
  LISTED_BUNJANG_PRO: [['DROP', '감가 적용'], ['SELL', '판매 완료']],
  PRICE_DROPPED: [['SELL', '판매 완료']],
  SOLD_PENDING: [['SETTLE', '정산 반영']],
  SETTLED_LEDGERED: [],
  WRITTEN_OFF: [],
};

function renderResale(v) {
  const g = v.gate;
  const ch = v.channels || {};
  const daangn = ch.daangn || {};
  const bunjang = ch.bunjang || {};
  const minPrice = num(bunjang.minListPriceKrw) || Core.RESALE.MIN_LIST_PRICE_KRW;
  const s = v.resale;

  $('#resaleHint').textContent = g.locked ? `${g.lockUntil}까지 잠금 · 개업 ${g.openingDate}` : '번개 프로상점 실현 손익';
  $('#resaleGuard').innerHTML = g.locked
    ? `<div class="banner prep"><span>🔒</span><div><b>${esc(g.lockUntil)}까지 사입·재판매 0건</b> — 청년창업 세액감면 방어 기간입니다. 당근 70도는 <b>개인 전용</b>(사업 물량 0건), 번개도 전환 전입니다. ${esc(g.openingDate)} 개업 후 번개 프로상점 정산을 여기에 적습니다${g.dDay != null ? ` · <b>D-${g.dDay}</b>` : ''}.</div></div>`
    : `<div class="banner live"><span>✅</span><div><b>추적 중</b> — 2026년 재판매 0건 유지 확인. 번개 프로상점('그 외' ${Core.trunc2((bunjang.catRates && bunjang.catRates.ETC || 0.10) * 100)}% + 배송비 3.5%) 정산을 원장에 적으면 실현 손익이 잡힙니다. 당근 70도는 계속 <b>개인 전용</b>입니다.</div></div>`;

  $('#resaleKpis').innerHTML = `
    <div class="kpi"><i>게시중</i><b>${s.listed}<small>건</small></b><div class="sub">원장 ${s.total}건</div></div>
    <div class="kpi"><i>판매</i><b>${s.sold}<small>건</small></b><div class="sub">정산 대기 ${s.pending}건</div></div>
    <div class="kpi ${s.realizedNetKrw > 0 ? 'good' : s.realizedNetKrw < 0 ? 'crit' : ''}"><i>실현 순익</i><b class="secretv">${secret(s.realizedNetKrw)}</b><div class="sub">정산 반영 ${s.settled}건 · 마진 ${pct(s.realizedMarginPct)}</div></div>
    <div class="kpi ${s.alertCount ? 'warn' : ''}"><i>경보</i><b>${s.alertCount}<small>건</small></b><div class="sub">감가·손절·역마진</div></div>`;

  $('#resaleSrc').textContent = v.resaleDemo ? 'DEMO 표본 — 합성 값' : (s.total ? '이 기기에 저장' : '원장 비어 있음');
  // 개업 전에는 원장에 줄을 만들지 않는다(DEMO에서도 같다 — 같은 기기 저장소를 쓰므로 가짜 줄이 남는다).
  $('#resaleAdd').disabled = g.locked;
  $('#resaleAdd').title = g.locked ? `${g.lockUntil}까지 사입·재판매 0건 — 개업 후 입력` : '';

  $('#resaleList').innerHTML = s.rows.length ? s.rows.map((r) => {
    const acts = v.resaleDemo ? ''
      : (RESALE_ACTIONS[r.status] || []).map(([code, label]) => `<button class="btn ${code === 'SELL' || code === 'SETTLE' ? 'primary' : 'ghost'} tiny" data-rs="${esc(r.assetId)}:${code}">${label}</button>`).join('')
        + `<button class="btn danger tiny" data-rs="${esc(r.assetId)}:DEL">삭제</button>`;
    return `<div class="item">
      <div class="row1"><span class="nm">${esc(r.productName || r.assetId)}</span>
        <span class="pill ${r.status === 'SETTLED_LEDGERED' ? 'good' : r.status === 'WRITTEN_OFF' ? 'mute' : r.status === 'SOLD_PENDING' ? 'warn' : 'demo'}">${esc(r.statusLabel)}</span></div>
      <div class="meta"><span>${esc(r.assetId)}</span><span>${esc(r.originLabel)}</span><span>등급 ${esc(r.grade || '—')}</span><span>${r.sold ? '판매가' : '게시가'} <b>${secret(r.priceKrw, '원')}</b></span><span>원가 ${secret(r.cogsKrw, '원')}</span><span>${r.sold ? '실현' : r.status === 'WRITTEN_OFF' ? '처분' : '예상'} 순익 <b>${secret(r.netProfitKrw, '원')}</b></span><span>${pct(r.marginPct)}</span>${r.daysListed != null ? `<span>${r.daysListed}일</span>` : ''}${r.dropDay ? `<span>감가 ${esc(r.dropDay.slice(5))}</span>` : ''}</div>
      ${r.alerts.map((a) => `<div class="chk"${a.level === 'CRIT' ? ' style="background:var(--crit-soft);color:#8a2620"' : ''}><span>${a.level === 'CRIT' ? '❗' : '⚠️'}</span><span>${esc(a.text)}</span></div>`).join('')}
      ${acts ? `<div class="acts">${acts}</div>` : ''}
    </div>`;
  }).join('') : `<div class="muted" style="font-size:13px">${g.locked ? `원장은 ${esc(g.openingDate)} 개업 후 사용합니다. 지금은 번개도 당근도 사업 물량을 두지 않습니다.` : '원장이 비어 있습니다 — [자산 추가]로 번개 게시·정산을 적으세요.'}</div>`;

  resaleCalc();
}

function resaleCalc() {
  const price = num($('#rsPrice').value);
  const cogs = num($('#rsCogs').value) || 0;
  const catRate = Number($('#rsCat').value) || Core.RESALE.CAT_RATES.ETC;
  const mode = $('#rsShip').value;
  const sellerShip = mode === 'FREE_SELLER' ? 3200 : 0;
  const buyerShip = mode === 'PAID_BUYER' ? 3200 : mode === 'HALF' ? 1800 : 0;
  const net = Core.bunjangNetProfit({ price, cogsKrw: cogs, catRate, buyerShipKrw: buyerShip, sellerShipKrw: sellerShip });
  const margin = price ? Core.trunc2((net / price) * 100) : null;
  const bep = Core.bunjangBepPrice({ cogsKrw: cogs, sellerShipKrw: sellerShip, catRate });
  const target = Core.bunjangTargetPrice({ cogsKrw: cogs, sellerShipKrw: sellerShip, catRate, marginPct: 20 });
  const store = Core.storeNetProfit({ price, cogsKrw: cogs });
  $('#rsNet').textContent = won(net);
  $('#rsMargin').textContent = pct(margin);
  $('#rsBep').textContent = won(bep);
  $('#rsTarget').textContent = won(target);
  $('#rsStore').textContent = won(store);
  $('#rsGap').textContent = net == null || store == null ? '—' : won(store - net);
  const vd = $('#rsVerdict');
  if (!price) { vd.className = 'verdict'; vd.textContent = '판매가를 넣으면 판정이 나옵니다.'; }
  else if (net < 0) { vd.className = 'verdict crit'; vd.textContent = `역마진 ${won(Math.abs(net))} — 이 가격으로 번개 정리 금지. 손익분기 ${won(bep)} 이상으로 올리거나 스토어 묶음으로 흡수하세요.`; }
  else if (mode === 'FREE_SELLER' && price < Core.RESALE.MIN_LIST_PRICE_KRW) { vd.className = 'verdict warn'; vd.textContent = `${won(Core.RESALE.MIN_LIST_PRICE_KRW)} 미만 — 번개 정리 부적합. 스토어 묶음·세트로 처리하세요.`; }
  else if (margin != null && margin < 20) { vd.className = 'verdict warn'; vd.textContent = `순마진 ${margin}% — 목표(20%) 미만. 목표 가격은 ${won(target)}입니다.`; }
  else { vd.className = 'verdict'; vd.textContent = `순마진 ${margin}% — 목표(20%) 이상. 번개로 소진해도 남습니다.`; }
}

function resaleSave(rows) {
  writeLS(LS.resale, rows);
  renderSettle(view());
}

function resaleAddSheet() {
  const g = view().gate;
  if (g.locked) { toast(`${g.lockUntil}까지 사입·재판매 0건 — 개업 후 입력`); return; }
  const today = Core.kstToday(Date.now());
  openSheet(`<h3>자산 추가 — 사입·잔여재고·반품 회수</h3>
    <p class="note">당근에는 올리지 않습니다(사업 물량 0건). 채널은 <b>번개 프로상점</b> 하나입니다.</p>
    <div class="field"><label for="raName">상품명</label><input id="raName" type="text" style="flex:1;width:auto" placeholder="예: 골판지 스크래쳐 3개입"></div>
    <div class="field"><label for="raOrigin">유입</label><select id="raOrigin">${Object.keys(Core.RESALE.ORIGIN).map((k) => `<option value="${k}">${esc(Core.RESALE.ORIGIN[k])}</option>`).join('')}</select></div>
    <div class="field"><label for="raGrade">등급</label><select id="raGrade"><option value="S">S 미개봉</option><option value="A" selected>A 단순개봉</option><option value="B">B 박스손상</option></select></div>
    <div class="field"><label for="raCogs">매입원가</label><input id="raCogs" type="number" inputmode="numeric" placeholder="0"></div>
    <div class="field"><label for="raRetail">스토어 정가</label><input id="raRetail" type="number" inputmode="numeric" placeholder="0"></div>
    <div class="field"><label for="raCat">카테고리</label><select id="raCat"><option value="0.10">그 외 10%</option><option value="0.08">패션·가죽 8%</option><option value="0.06">디지털·가전·차량 6%</option></select></div>
    <div class="field"><label for="raMode">배송</label><select id="raMode"><option value="FREE_SELLER">판매자 무료(3,200)</option><option value="PAID_BUYER">구매자 결제</option><option value="HALF">반값택배(1,800)</option></select></div>
    <div class="field"><label for="raList">게시가</label><input id="raList" type="number" inputmode="numeric" placeholder="비우면 검수 대기"></div>
    <div class="field"><label for="raQty">수량</label><input id="raQty" type="number" inputmode="numeric" value="1"></div>
    <button class="btn primary block" id="raSave" style="margin-top:9px">원장에 추가</button>`);
  $('#raSave').onclick = () => {
    const name = $('#raName').value.trim();
    const cogs = num($('#raCogs').value);
    if (!name) { toast('상품명을 넣어 주세요'); return; }
    if (cogs == null) { toast('매입원가를 넣어 주세요'); return; }
    const all = readLS(LS.resale, []);
    const listPrice = num($('#raList').value);
    const mode = $('#raMode').value;
    const seq = all.filter((r) => String(r.assetId).indexOf(`R-${today.replace(/-/g, '')}`) === 0).length + 1;
    all.push({
      assetId: `R-${today.replace(/-/g, '')}-${String(seq).padStart(3, '0')}`,
      originType: $('#raOrigin').value, productName: name, grade: $('#raGrade').value,
      cogsKrw: cogs, retailPriceKrw: num($('#raRetail').value), catRate: Number($('#raCat').value),
      shippingMode: mode, listedAt: listPrice != null ? today : null, qty: num($('#raQty').value) || 1,
      listPriceKrw: listPrice, buyerShipFeeKrw: mode === 'PAID_BUYER' ? 3200 : mode === 'HALF' ? 1800 : 0,
      sellerShipCostKrw: mode === 'FREE_SELLER' ? 3200 : 0,
      receiptType: 'NONE', status: listPrice != null ? 'LISTED_BUNJANG_PRO' : 'INSPECTED_GRADE', note: '',
    });
    resaleSave(all);
    closeSheet();
    toast('원장에 추가했습니다');
  };
}

function resaleSellSheet(assetId) {
  const r = view().resale.rows.find((x) => x.assetId === assetId);
  if (!r) return;
  const today = Core.kstToday(Date.now());
  openSheet(`<h3>판매 완료 기록</h3>
    <p>${esc(r.productName)} · 게시가 ${secret(r.listPriceKrw, '원')} · 원가 ${secret(r.cogsKrw, '원')}</p>
    <div class="field"><label for="rsSellPrice">실판매가</label><input id="rsSellPrice" type="number" inputmode="numeric" value="${num(r.listPriceKrw) ?? ''}"></div>
    <div class="field"><label for="rsSellReceipt">증빙</label><select id="rsSellReceipt"><option value="PG_AUTO">PG 자동(카드·번개페이)</option><option value="CASH_RECEIPT">현금영수증 자진발급</option><option value="NONE">미기재 — 주간 마감에서 처리</option></select></div>
    <div class="out"><div class="box"><i>실현 순익</i><b id="rsSellNet">—</b></div><div class="box"><i>순마진</i><b id="rsSellMargin">—</b></div></div>
    <p class="note">판매로 적고, 입금·구매확정 뒤 [정산 반영]을 눌러 실현 손익에 넣습니다. 번개페이 카드결제분은 PG가 매출자료를 넘기므로 현금영수증을 중복 발급하지 않습니다.</p>
    <button class="btn primary block" id="rsSellSave" style="margin-top:9px">판매로 기록</button>`);
  const calc = () => {
    const price = num($('#rsSellPrice').value);
    const net = Core.bunjangNetProfit({ price, cogsKrw: r.cogsKrw, catRate: r.catRate, buyerShipKrw: r.buyerShipFeeKrw, sellerShipKrw: r.sellerShipCostKrw });
    $('#rsSellNet').textContent = won(net);
    $('#rsSellMargin').textContent = pct(price ? Core.trunc2((net / price) * 100) : null);
  };
  on('#rsSellPrice', 'input', calc);
  calc();
  $('#rsSellSave').onclick = () => {
    const price = num($('#rsSellPrice').value);
    if (!price) { toast('실판매가를 넣어 주세요'); return; }
    const all = readLS(LS.resale, []).map((x) => (x.assetId === assetId
      ? Object.assign({}, x, { status: 'SOLD_PENDING', soldAt: today, soldPriceKrw: price, receiptType: $('#rsSellReceipt').value })
      : x));
    resaleSave(all);
    closeSheet();
    toast('판매로 기록 — 정산 반영 대기');
  };
}

function resaleAction(assetId, action) {
  const all = readLS(LS.resale, []);
  const row = all.find((x) => x.assetId === assetId);
  if (!row) return;
  if (action === 'SELL') { resaleSellSheet(assetId); return; }
  if (action === 'DEL') {
    if (!confirm(`${row.productName || assetId} 줄을 원장에서 지울까요? (증빙·정산 이력도 함께 사라집니다)`)) return;
    resaleSave(all.filter((x) => x.assetId !== assetId));
    toast('삭제했습니다');
    return;
  }
  const today = Core.kstToday(Date.now());
  const patch = action === 'LIST' ? { status: 'LISTED_BUNJANG_PRO', listedAt: row.listedAt || today }
    : action === 'DROP' ? { status: 'PRICE_DROPPED', lastDropAt: today }
      : action === 'SETTLE' ? { status: 'SETTLED_LEDGERED' } : null;
  if (!patch) return;
  resaleSave(all.map((x) => (x.assetId === assetId ? Object.assign({}, x, patch) : x)));
  toast({ LIST: '번개 게시로 기록', DROP: '감가 적용으로 기록', SETTLE: '정산 반영 — 실현 손익에 넣었습니다' }[action]);
}

function renderClosing() {
  $('#dDate').value = $('#dDate').value || new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const all = readLS(LS.closing, []);
  const month = String($('#dDate').value).slice(0, 7);
  const rows = all.filter((r) => String(r.date).slice(0, 7) === month).sort((a, b) => (a.date < b.date ? 1 : -1));
  const orders = rows.reduce((a, r) => a + (Number(r.orders) || 0), 0);
  const sales = rows.reduce((a, r) => a + (Number(r.sales) || 0), 0);
  $('#closeEntries').innerHTML = rows.length
    ? `${rows.length}일 · ${orders}건 · ${secret(sales, '원')}` + rows.slice(0, 5).map((r) => `<div class="muted" style="font-size:12px">${esc(r.date.slice(5))} · ${r.orders}건 · ${secret(r.sales, '원')}</div>`).join('')
    : '<span class="muted" style="font-size:12.5px">이번 달 기록이 없습니다.</span>';
}

/* ─────────────── 설정 ─────────────── */
function renderSettings(v) {
  $('#storeMode').value = STORE_MODE;
  $('#dataMode').value = DATA_MODE;
  $('#modeNote').textContent = 'PRE_OPEN_PREP은 매출 0원 구간에서 오탐 경보를 숨기고 홈을 오픈 준비도로 바꿉니다. dataMode 기본값은 LIVE(실데이터, 없으면 0건)이고, DEMO는 합성 픽스처로 그래프·경보를 검증할 때만 직접 켜는 스위치입니다(상단 주황 배지 고정).';
  const slot = (V3.ledger && V3.ledger.slot) || {};
  $('#slotPanel').innerHTML = `
    <div class="gauge ${slot.level === 'RED' ? 'crit' : slot.level === 'YELLOW' ? 'warn' : ''}">
      <div class="g-top"><b>판매상품비중</b><span class="amt">${slot.sold_skus_13m || 0} / ${slot.denominator_slots || 0} (필요 ${slot.required_sold_skus || 0})</span><span class="pct">${slot.ratio_pct == null ? '—' : slot.ratio_pct + '%'}</span></div>
      <div class="track ${slot.level === 'RED' ? 'crit' : slot.level === 'YELLOW' ? 'warn' : ''}"><i style="width:${Math.min(100, ((slot.ratio_pct || 0) / 3.5) * 100)}%"></i></div>
      <div class="g-note">안전선 3.5% (3.49% 차단 / 3.50% 통과) · 활성 슬롯 ${slot.active_slots || 0} / 상한 ${slot.slot_cap || 40} · 여유 ${slot.headroom_slots || 0}개</div>
    </div>
    <p class="note">${(slot.denominator_slots || 0) === 0 ? '등록·판매중 상품이 0 — 판매상품비중 판정 보류(재오픈 후 계산).' : (slot.block_new_listing ? '지금은 신규 등록이 잠깁니다(3.5% 미만).' : '신규 등록 여유가 있습니다.')} 12월에는 등록을 하지 않고 2027-01-02 이후 재개합니다.</p>`;
  // ── 정직 패널(P0-1): 홈과 같은 5줄 ──
  const lines = healthLinesNow();
  $('#healthHint').textContent = LIVE ? '시트 실값' : '시트 미연결';
  $('#healthPanel').innerHTML = lines.length
    ? lines.map((l) => `<div class="hline"><span class="k">${esc(l.label)}</span><span class="t">${esc(l.text)}</span><span class="pill ${LEVEL_CLASS[l.level] || 'mute'}">${LEVEL_TEXT[l.level] || l.level}</span></div>`).join('')
    : '<div class="muted" style="font-size:13px">상태 계산기를 불러오지 못했습니다.</div>';

  // ── GAS 연결 상태 ──
  const cfg = gasConfig();
  const gst = GASCLIENT ? GASCLIENT.state() : null;
  const reasonText = {
    no_client: 'gas_client.js 를 불러오지 못했습니다',
    no_url: '웹앱 URL 이 없습니다',
    bad_url: '웹앱 URL 형식이 아닙니다(/exec 로 끝나는 script.google.com 주소)',
    bad_key: '기기키가 16자 미만입니다',
    none: '아직 연결하지 않았습니다',
  }[cfg.reason] || '';
  $('#gasPanel').innerHTML = cfg.ok
    ? `<div class="hline"><span class="k">상태</span><span class="t">연결됨 (${esc(cfg.source === 'payload' ? '암호문 안 설정' : '이 기기 저장')}) · 키 ${esc(GasClient.maskKey(cfg.key))}</span><span class="pill ${LIVE ? 'good' : 'warn'}">${LIVE ? '조회됨' : '미조회'}</span></div>
       <div class="hline"><span class="k">마지막 조회</span><span class="t">${esc(LIVE_AT ? new Date(LIVE_AT).toLocaleString('ko-KR') : '—')}${gst && gst.lastError ? ' · 최근 오류 ' + esc(gst.lastError.code || gst.lastError.action) : ''}</span></div>`
    : `<div class="banner prep"><span>🔌</span><div><b>시트 미연결</b> — ${esc(reasonText)}. 홈의 숫자는 지금 "모름"입니다. 아래에 웹앱 URL 과 기기키를 넣으면 바로 읽습니다.</div></div>`;
  if (GasClient) {
    const input = $('#gasUrl');
    if (input && !input.value && cfg.url) input.value = cfg.url;
  }

  $('#systemPanel').innerHTML = `
    <div class="item"><div class="meta"><span>화면 데이터</span><span><b>${MODEL.generatedAt ? new Date(MODEL.generatedAt).toLocaleString('ko-KR') : '—'}</b> 빌드</span></div><div class="meta"><span>도매의신 스냅샷</span><span>${MODEL.snapshotAt ? new Date(MODEL.snapshotAt).toLocaleString('ko-KR') : '—'} (${MODEL.freshness || '—'})</span></div></div>
    <div class="item"><div class="meta"><span>시트 Orders</span><span>${LIVE && LIVE.health && LIVE.health.counts ? `<b>${fmt(LIVE.health.counts.orders)}</b>행` : '<b>미확인</b>'}</span></div><div class="meta"><span>공인IP</span><span>${LIVE && LIVE.health && LIVE.health.agentIp ? `<b>${esc(LIVE.health.agentIp)}</b> · heartbeat ${esc(GasClient.ageText(LIVE.health.heartbeatAgeMin))}` : '<b>미확인</b>'}</span></div></div>
    <div class="item"><div class="meta"><span>최근 24h 오류</span><span>${LIVE && LIVE.health && LIVE.health.alerts24h ? `<b>${LIVE.health.alerts24h.total}</b>건${LIVE.health.alerts24h.byCode && LIVE.health.alerts24h.byCode.length ? ' (' + esc(LIVE.health.alerts24h.byCode[0].code) + ')' : ''}` : '<b>미확인</b>'}</span></div><div class="meta"><span>도매예치금</span><span><b>미확인</b> — 결제 방식 확인 전</span></div></div>
    <div class="item"><div class="meta"><span>쓰기</span><span>${LIVE && LIVE.health ? (LIVE.health.writeAllowed ? '허용' : '잠금(WRITE_ENABLED=' + (LIVE.health.writeEnabled ? 'TRUE' : 'FALSE') + ', 개업 ' + esc(LIVE.health.openingDate) + ')') : '잠금(2027-01-02 이전)'}</span></div></div>`;
  $('#writePanel').innerHTML = `
    <div class="banner prep"><span>🔒</span><div><b>WRITE_ENABLED = false</b> — 2027-01-02 이전에는 어떤 경로로도 스토어로 쓰지 않습니다. 예외는 [발주 완료로 기록] 하나이고, 스토어가 아니라 우리 시트의 상태 칸만 바꿉니다.</div></div>
    <div class="banner prep" style="margin-top:8px"><span>🥕</span><div><b>채널도 같은 날짜까지 0건</b> — 당근 70도는 개인 전용, 번개는 프로상점 전환(1/6~1/7) 전입니다. 사입·재판매 목적 매입·판매가 2026년에 1건이라도 있으면 세액감면 시계가 앞당겨집니다.</div></div>
    <p class="note">안전장치: 1회 30건 상한 · 호출 간격 1,200ms 직렬 · 무변경 호출 차단 · 변경 후 재조회 대조 · 감사 로그(Audit).</p>`;
}

/* ─────────────── 오늘 4줄 · 정직 패널 동작 (P0-1 · P1-5) ─────────────── */
async function refreshNow(force) {
  const btn = $('#todayRefresh');
  if (btn) { btn.disabled = true; btn.textContent = '읽는 중…'; }
  try {
    const r = await refreshLive(force !== false);
    toast(r ? '시트에서 읽었습니다' : '시트 미연결 — 설정·시스템에서 연결하세요');
    return r;
  } catch (e) {
    toast('조회 실패 — ' + String((e && e.message) || e).slice(0, 50));
    return null;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '새로고침'; }
  }
}

/** 시스템 줄을 누르면 5줄 전체 + 최근 오류 + 시트 링크 */
function openHealthSheet() {
  const lines = healthLinesNow();
  const h = LIVE && LIVE.health ? LIVE.health : null;
  const alerts = h && h.alerts24h ? h.alerts24h : null;
  openSheet(`<h3>시스템 실제 상태 — 5줄</h3>
    <p class="note">말이 아니라 시트에 적힌 사실입니다. 값이 없으면 “미확인”으로 둡니다.</p>
    ${lines.length ? lines.map((l) => `<div class="hline"><span class="k">${esc(l.label)}</span><span class="t">${esc(l.text)}</span><span class="pill ${LEVEL_CLASS[l.level] || 'mute'}">${LEVEL_TEXT[l.level] || l.level}</span></div>`).join('') : '<p class="muted">상태를 계산할 수 없습니다.</p>'}
    ${alerts ? `<p class="note">최근 24시간 오류 <b>${alerts.total}건</b>${alerts.byCode && alerts.byCode.length ? ' · ' + alerts.byCode.map((c) => esc(c.code) + ' ' + c.count24h + '건').join(' · ') : ''}${alerts.latest ? '<br>최신: ' + esc(alerts.latest.ts) + ' ' + esc(alerts.latest.code) : ''}</p>` : ''}
    ${(LIVE && LIVE.recentLogs && LIVE.recentLogs.length) ? `<p class="note" style="margin-top:10px"><b>최근 실행 기록</b></p>` + LIVE.recentLogs.map((l) => `<div class="hline"><span class="k">${esc(String(l.ts).slice(5, 16))}</span><span class="t">${esc(l.action || l.job)}${l.detail ? ' — ' + esc(l.detail) : ''}</span><span class="pill ${l.ok === 'FALSE' ? 'crit' : l.level === 'WARN' ? 'warn' : 'mute'}">${esc(l.level || (l.ok === 'FALSE' ? 'FAIL' : 'OK'))}</span></div>`).join('') : ''}
    ${h && h.sheetUrl ? `<a class="btn primary block" href="${esc(h.sheetUrl)}" target="_blank" rel="noopener" style="margin-top:9px">사업장부 시트 열기</a>` : ''}
    <button class="btn ghost block" id="healthRefresh" style="margin-top:6px">지금 다시 읽기(캐시 무시)</button>`);
  const b = $('#healthRefresh');
  if (b) b.onclick = async () => { closeSheet(); await refreshNow(true); openHealthSheet(); };
}

/** ② 도매 발주 — 도매의신에 옮겨 적을 글을 복사한다(발주·결제는 사람이 한다).
 *  구매확정 단계는 넣지 않는다 — 예전에는 끝난 주문까지 함께 복사돼 중복 발주로 이어질 수 있었다. */
function copySupplierInfo(productOrderId) {
  const v = view();
  const list = productOrderId ? v.orders.filter((o) => o.productOrderId === productOrderId) : v.supplier.buy;
  if (!list.length) { toast(v.known.orders ? '도매 발주할 주문이 없습니다' : '시트 미연결 — 주문을 알 수 없습니다'); return; }
  copyText(Core.supplierText(list));
}

const DOMESIN_HOME = 'https://domesin.com/';

/** 도매 발주 — 주문 하나를 끝내는 순서. 결제는 사람이 도매의신에서 하고, 여기서는 끝난 것만 시트에 적는다 */
function buySheet(productOrderId) {
  const v = view();
  const o = v.orders.find((x) => x.productOrderId === productOrderId);
  if (!o) return;
  const id = esc(o.productOrderId);
  const cell = (k, val) => `<div><i>${k}</i><b>${val}</b></div>`;
  const warn = supplyWarning(o);
  const foreign = o.src && !o.src.url;
  openSheet(`<h3>도매 발주 — ${esc(o.name)}</h3>
    <div class="kv">
      ${cell('옵션', esc(o.option || '없음'))}${cell('수량', `${o.qty}개`)}
      ${cell('도매 예상 결제', secret(o.est.supplyKrw, '원'))}${cell('예상 순익', secret(o.est.profitKrw, '원'))}
      ${cell('고객 결제', secret(o.amount, '원'))}${cell('발송기한', esc(Core.dispatchSla(o.dispatchDue, v.now).label))}
    </div>
    ${warn ? `<div class="chk"><span>${esc(warn)}</span></div>` : ''}
    <ol class="steps">
      <li><b>${o.status === 'CONFIRMED' ? '배송지를 봅니다' : '발주확인을 누르고 배송지를 봅니다'}</b><span>받는 분 주소는 개인정보라 이 화면에 두지 않습니다.</span>
        <div><a class="btn ghost tiny" href="https://sell.smartstore.naver.com/" target="_blank" rel="noopener">판매자센터 열기</a><button class="btn ghost tiny" type="button" data-copytext="${id}">주문번호 복사</button></div></li>
      <li><b>${foreign ? '해외 공급처에서 주문합니다' : '도매의신에서 같은 옵션으로 주문합니다'}</b><span>공급가가 위 금액과 다르면 멈추고 마진부터 다시 봅니다.</span>
        <div>${foreign ? '' : `<a class="btn primary tiny" href="${esc(o.src ? o.src.url : DOMESIN_HOME)}" target="_blank" rel="noopener">${o.src ? '도매의신 상품 열기' : '도매의신 열기'}</a>`}<button class="btn ghost tiny" type="button" data-supplier="${id}">주문 내용 복사</button><button class="btn ghost tiny" type="button" data-copytext="${esc(RUNBOOK[1].copy)}">배송메모 복사</button></div></li>
      <li><b>결제했으면 적어 둡니다</b><span>시트 상태가 '도매 발주 완료'로 바뀌고 송장 받을 목록으로 넘어갑니다.</span>
        <div><button class="btn primary tiny" type="button" data-ordered="${id}">발주 완료로 기록</button></div></li>
    </ol>`);
}

/** 발주 완료 기록·되돌리기 — 우리 시트의 상태 칸만 바꾼다(스토어·도매처에는 아무것도 보내지 않는다) */
async function markOrdered(productOrderId, to, btn) {
  if (DATA_MODE === 'DEMO') { toast('예시 화면이라 기록하지 않습니다'); return; }
  const client = ensureGasClient();
  if (!client) { toast('시트를 먼저 연결하세요'); return; }
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = '기록 중…';
  try {
    const r = await client.markOrder(productOrderId, to);
    if (to === 'SUPPLIER_ORDERED') UNDO[productOrderId] = r.from; else delete UNDO[productOrderId];
    closeSheet();
    await refreshLive(true);
    toast(to === 'SUPPLIER_ORDERED' ? '발주 완료로 적었습니다' : '되돌렸습니다');
  } catch (e) {
    btn.disabled = false;
    btn.textContent = label;
    toast('기록하지 못했습니다 — ' + String((e && e.message) || e).slice(0, 70));
  }
}

/** ③ 송장 — 시트 Orders 로 보내 붙여넣게 한다(자동 TRACKED 안내) */
function openTrackingSheet(productOrderId) {
  const url = LIVE && LIVE.health ? LIVE.health.sheetUrl : null;
  const o = productOrderId ? view().orders.find((x) => x.productOrderId === productOrderId) : null;
  const id = o ? esc(o.productOrderId) : '';
  openSheet(`<h3>송장 넣기${o ? ` — ${esc(o.name)}` : ''}</h3>
    ${o ? `<p>${esc([o.option, `${o.qty}개`, o.domaesinOrderNo].filter(Boolean).join(' · '))}</p>
    <div class="sheet-acts" style="margin-bottom:10px"><a class="btn ghost" href="${DOMESIN_HOME}" target="_blank" rel="noopener">도매의신에서 송장 확인</a><button class="btn ghost" type="button" data-copytext="${id}">주문번호 복사 · ${id}</button>${UNDO[o.productOrderId] ? `<button class="btn danger" type="button" data-unorder="${id}">발주 완료 되돌리기</button>` : ''}</div>` : ''}
    <p><b>Orders</b> 탭에서 해당 행의 <code>tracking_no</code>(송장번호)와 <code>carrier</code>(택배사)를 채우면 상태가 자동으로 <b>TRACKED</b> 로 바뀝니다. 그러면 11:00·16:00 발송처리 잡이 집어 갑니다.</p>
    <p class="note">취소·반품·HOLD·이미 발송(DISPATCHED) 상태는 건드리지 않습니다. 송장만 넣고 택배사를 비우면 전이되지 않습니다(반쪽 입력 방지).</p>
    ${url ? `<a class="btn primary block" href="${esc(url)}" target="_blank" rel="noopener">사업장부 시트 열기</a>` : '<p class="muted" style="font-size:13px">시트 주소를 알려면 GAS 를 먼저 연결해야 합니다.</p>'}`);
}

/** .env 두 줄을 한 번에 붙여넣으면 주소와 키 칸에 나눠 넣는다 */
['#gasUrl', '#gasKey'].forEach((sel) => on(sel, 'paste', (ev) => {
  const got = GasClient && ev.clipboardData ? GasClient.parseConnectText(ev.clipboardData.getData('text')) : null;
  if (!got || !got.url || !got.key) return;
  ev.preventDefault();
  $('#gasUrl').value = got.url;
  $('#gasKey').value = got.key;
  toast('주소와 키를 알아봤습니다 — [이 기기에 연결]을 누르세요');
}));

on('#todayRefresh', 'click', () => { refreshNow(true); });
on('#tabsToggle', 'click', () => {
  TABS_OPEN = !TABS_OPEN;
  $('#tabs').classList.toggle('show-folded', TABS_OPEN);
});

/* GAS 연결 — URL·기기키는 이 기기에만 저장하고 화면에는 가린 값만 보인다 */
on('#gasSave', 'click', async () => {
  if (!GasClient) { toast('gas_client.js 가 없습니다'); return; }
  const cfg = GasClient.normalizeConfig({ url: $('#gasUrl').value, key: $('#gasKey').value, source: 'device' });
  if (!cfg.ok) {
    toast(cfg.reason === 'bad_url' ? '웹앱 URL 형식이 아닙니다(/exec 확인)' : cfg.reason === 'bad_key' ? '기기키가 16자 미만입니다' : '웹앱 URL 을 넣어 주세요');
    return;
  }
  writeLS(GasClient.CFG_KEY, { url: cfg.url, key: cfg.key });
  $('#gasKey').value = '';
  GASCLIENT = null;
  const r = await refreshNow(true);
  renderSettings(view());
  if (!r) toast('저장은 했지만 조회가 실패했습니다 — URL·키·배포 권한을 확인하세요');
});

on('#gasTest', 'click', async () => {
  if (!GasClient) { toast('gas_client.js 가 없습니다'); return; }
  const typed = GasClient.normalizeConfig({ url: $('#gasUrl').value, key: $('#gasKey').value });
  const cfg = typed.ok ? typed : gasConfig();
  if (!cfg.ok) { toast('웹앱 URL 과 기기키를 넣어 주세요'); return; }
  const c = GasClient.createClient({ url: cfg.url, key: cfg.key });
  try {
    const health = await c.call('load_system_health', {}, { force: true });
    const lines = GasClient.healthLines(health, liveContext());
    toast('연결됨 — ' + lines[0].text);
  } catch (e) {
    toast('실패: ' + String((e && e.message) || e).slice(0, 70));
  }
});

on('#gasClear', 'click', () => {
  if (!GasClient) return;
  if (!confirm('이 기기에 저장한 GAS URL·기기키를 지울까요? (암호문 안 설정은 그대로입니다)')) return;
  localStorage.removeItem(GasClient.CFG_KEY);
  GASCLIENT = null;
  LIVE = null;
  LIVE_AT = null;
  renderAll();
  toast('지웠습니다');
});

/* ─────────────── 이벤트 ─────────────── */
/* 하단 메뉴 5칸에 못 들어간 탭 */
const MORE_TABS = [
  { go: 'prep', t: '오픈 준비', d: '할 일, 새 상품, 복사할 글, 리뷰' },
  { go: 'claims', t: '클레임·CS', d: '반품·교환 처리 순서, 차감액 계산' },
  { go: 'inflow', t: '유입', d: '방문자·검색어 파일 올려 보기' },
  { go: 'sourcing', t: '추천·소싱', d: '새 상품 후보와 실측 입력' },
  { go: 'settings', t: '설정·시스템', d: '시트 연결, 워커 상태' },
];
const TABS = ['home', 'prep', 'inflow', 'orders', 'claims', 'products', 'sourcing', 'settle', 'settings'];
const hashTab = () => { const h = typeof location === 'undefined' ? '' : String(location.hash || '').slice(1); return TABS.includes(h) ? h : null; };

function openMore() {
  const open = view().claims.filter((c) => c.status === 'OPEN').length;
  openSheet(`<h3>더보기</h3><div class="menu-list">${MORE_TABS.map((m) => `<button type="button" data-more="${m.go}"><span>${m.t}<small>${m.d}</small></span>${m.go === 'claims' && open ? `<span class="n">${open}</span>` : ''}</button>`).join('')}</div>`);
}

/** 시트 연결 칸으로 바로 데려간다 */
function goConnect() {
  goTab('settings');
  const el = $('#gasUrl');
  if (el && el.scrollIntoView) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); }
}

/** @param {{replace:boolean, fromPop:boolean}} opts 주소에 탭을 남겨 뒤로가기·바로가기(#orders)가 되게 한다 */
function goTab(name, opts) {
  if (typeof history !== 'undefined' && !(opts && opts.fromPop) && hashTab() !== name) {
    history[opts && opts.replace ? 'replaceState' : 'pushState'](null, '', '#' + name);
  }
  // 접혀 있는 '준비 중' 탭으로 들어가면 탭바도 펼친다 — 지금 어디에 있는지 보이게.
  const folded = $$('#tabs button[data-fold]').some((b) => b.dataset.go === name);
  if (folded && STORE_MODE !== 'LIVE_OPERATION') {
    TABS_OPEN = true;
    $('#tabs').classList.add('show-folded');
  }
  $$('section[data-tab]').forEach((s) => { s.hidden = s.dataset.tab !== name; });
  const mark = (b, isOn) => { if (isOn) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); };
  $$('#tabs button[data-go], #bnav button[data-go]').forEach((b) => mark(b, b.dataset.go === name));
  if ($('#bnavMore')) mark($('#bnavMore'), MORE_TABS.some((m) => m.go === name));
  // 폰에서 탭이 가로로 넘칠 때 활성 탭이 보이게 스크롤한다(페이지 스크롤이 아니라 탭바만).
  const nav = $('#tabs');
  const active = nav.querySelector(`button[data-go="${name}"]`);
  if (nav && active) {
    const navRect = nav.getBoundingClientRect();
    const left = active.getBoundingClientRect().left - navRect.left + nav.scrollLeft; // 스크롤 내용 안에서의 위치
    const w = active.offsetWidth;
    if (left < nav.scrollLeft) nav.scrollLeft = Math.max(0, left - 4);
    else if (left + w > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = left + w - nav.clientWidth + 4;
  }
  writeLS(LS.tab, name);
  // 숨겨진 탭은 clientWidth 가 0 이라 차트를 320px 로 그린다 → 보이게 된 뒤 다시 그린다.
  const v = view();
  if (name === 'home') renderHome(v);
  else if (name === 'inflow') renderInflow(v);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

on('#tabs', 'click', (ev) => {
  const b = ev.target.closest('button[data-go]');
  if (b) goTab(b.dataset.go);
});

on('#bnav', 'click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.go) goTab(b.dataset.go); else openMore();
});
window.addEventListener('popstate', () => {
  if (!MODEL) return;
  // 시트가 열려 있으면 뒤로가기는 시트만 닫는다
  if (!$('#sheet').hidden) {
    closeSheet();
    const cur = $$('section[data-tab]').find((x) => !x.hidden);
    if (cur && hashTab() !== cur.dataset.tab) history.pushState(null, '', '#' + cur.dataset.tab);
    return;
  }
  goTab(hashTab() || 'home', { fromPop: true });
});

on('#orderSearch', 'input', (ev) => { ORDER_QUERY = ev.target.value; SHOWN.orders = PAGE; renderOrders(view()); });
on('#productSearch', 'input', (ev) => { PRODUCT_VIEW.q = ev.target.value; SHOWN.products = PAGE; renderProducts(view()); });
on('#productSort', 'change', (ev) => setProductView({ sort: ev.target.value }));

on('#maskBtn', 'click', () => {
  MASK = !MASK;
  writeLS(LS.mask, MASK);
  renderAll();
  toast(MASK ? '금액을 가립니다' : '금액을 보여 줍니다');
});

on('#refreshInfo', 'click', () => {
  openSheet(`<h3>데이터 갱신 안내</h3>
    <p><b>주문·클레임</b>은 시트에서 바로 읽습니다(<b>5분 캐시</b>, 마지막 조회 ${esc(LIVE_AT ? new Date(LIVE_AT).toLocaleString('ko-KR') : '—')}). 새로 읽으려면 홈의 <b>새로고침</b>을 누르세요.</p>
    <p><b>상품·마진·품절</b>은 화면 빌드 <b>${esc(MODEL.generatedAt ? new Date(MODEL.generatedAt).toLocaleString('ko-KR') : '—')}</b> 기준입니다. 도매의신 숫자는 하루 두 번(09:00·18:00) 감시한 스냅샷이고, <b>${esc(String((MODEL.thresholds && MODEL.thresholds.staleWarnHours) || 16))}시간</b>이 지나면 흐려집니다.</p>
    <p>DEMO 모드의 주문·클레임·정산·유입은 <b>합성 데이터</b>입니다(설정·시스템의 개발자용 스위치).</p>
    <p>갱신: 피클에게 <code>묘한살림 대시보드 갱신</code>이라고 하면 새 스냅샷으로 다시 만들어 이 페이지에 올립니다.</p>`);
});

// 도매처가 사진을 내리면 깨진 그림 대신 '사진 없음'
document.addEventListener('error', (ev) => {
  const img = ev.target;
  if (img && img.tagName === 'IMG' && img.className === 'ph') img.outerHTML = candPhoto({});
}, true);

document.addEventListener('click', (ev) => {
  if (typeof prepClick === 'function' && prepClick(ev)) return;
  const t = ev.target.closest('[data-copytext]');
  if (t) { copyText(t.getAttribute('data-copytext')); return; }
  const c = ev.target.closest('[data-copy]');
  if (c) { copyText(c.getAttribute('data-copy')); return; }
  const w = ev.target.closest('[data-wg]');
  if (w) {
    if (w.dataset.wg === 'order_wait') { ORDER_FILTER = 'ORDER_WAIT'; renderOrders(view()); }
    if (w.dataset.wg === 'dispatch') { ORDER_FILTER = null; renderOrders(view()); }
    if (w.dataset.wg === 'stock_risk') setProductView({ filter: 'ISSUE' });
    const map = { dispatch: 'orders', order_wait: 'orders', claim_sla: 'claims', unanswered: 'claims', stock_risk: 'products', customs: 'claims' };
    goTab(map[w.dataset.wg] || 'home');
    return;
  }
  const st = ev.target.closest('[data-stage]');
  if (st) {
    ORDER_FILTER = ORDER_FILTER === st.dataset.stage ? null : st.dataset.stage;
    SHOWN.orders = PAGE;
    renderOrders(view());
    return;
  }
  const tr = ev.target.closest('[data-track]');
  if (tr) { setProductView({ filter: tr.dataset.track }); return; }
  if (ev.target.closest('[data-connect]')) { goConnect(); return; }
  const ex = ev.target.closest('[data-example]');
  if (ex) { setExample(ex.dataset.example === '1'); return; }
  if (ev.target.closest('[data-refresh]')) { refreshNow(true); return; }
  if (ev.target.closest('[data-health]')) { openHealthSheet(); return; }
  const day = ev.target.closest('[data-day]');
  if (day) { SALES_DAY = Number(day.dataset.day); renderTrend(view()); return; }
  const flow = ev.target.closest('[data-flow]');
  if (flow) {
    if (flow.dataset.flow === 'supplier') { $('#supplierCard').scrollIntoView({ block: 'start' }); return; }
    ORDER_FILTER = flow.dataset.flow === 'ALL' ? null : flow.dataset.flow;
    SHOWN.orders = PAGE;
    renderOrders(view());
    goTab('orders');
    return;
  }
  if (ev.target.closest('[data-more-stock]')) { setProductView({ filter: 'ISSUE' }); goTab('products'); return; }
  const cand = ev.target.closest('[data-cand]');
  if (cand) { candidateSheet(cand.dataset.cand); return; }
  const dec = ev.target.closest('[data-decide]');
  if (dec) { const [no, what] = dec.dataset.decide.split(':'); decideCandidate(no, what, dec); return; }
  const find = ev.target.closest('[data-find]');
  if (find) { findNow(find); return; }
  if (ev.target.closest('[data-fields]')) { fieldsSheet(); return; }
  if (ev.target.closest('[data-keyguide]')) { keyGuide(); return; }
  const chip = ev.target.closest('[data-field]');
  if (chip) { chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true')); return; }
  const sf = ev.target.closest('[data-savefields]');
  if (sf) { saveFields(sf); return; }
  const sn = ev.target.closest('[data-savename]');
  if (sn) { saveStoreName(sn); return; }
  const buy = ev.target.closest('[data-buy]');
  if (buy) { buySheet(buy.dataset.buy); return; }
  const ordered = ev.target.closest('[data-ordered]');
  if (ordered) { markOrdered(ordered.dataset.ordered, 'SUPPLIER_ORDERED', ordered); return; }
  const undo = ev.target.closest('[data-unorder]');
  if (undo) { markOrdered(undo.dataset.unorder, UNDO[undo.dataset.unorder], undo); return; }
  if (ev.target.closest('[data-supplier-all]')) { copySupplierInfo(); return; }
  const more = ev.target.closest('[data-more]');
  if (more) { closeSheet(); goTab(more.dataset.more); return; }
  const sm = ev.target.closest('[data-show-more]');
  if (sm) {
    const key = sm.dataset.showMore;
    SHOWN[key] = Infinity;
    if (key === 'orders') renderOrders(view()); else if (key === 'candidates') renderCandidates(); else renderProducts(view());
    return;
  }
  const clr = ev.target.closest('[data-clear]');
  if (clr) {
    if (clr.dataset.clear === 'orders') { ORDER_QUERY = ''; ORDER_FILTER = null; $('#orderSearch').value = ''; renderOrders(view()); }
    else { $('#productSearch').value = ''; setProductView({ q: '', filter: 'ALL' }); }
    return;
  }
  const calc = ev.target.closest('[data-calc]');
  if (calc) {
    closeSheet();
    $('#cPick').value = calc.dataset.calc;
    fillMargin(MODEL.skus[Number(calc.dataset.calc)]);
    $('#marginCard').scrollIntoView({ block: 'center' });
    return;
  }
  const sup = ev.target.closest('[data-supplier]');
  if (sup) { copySupplierInfo(sup.dataset.supplier); return; }
  const inv = ev.target.closest('[data-invoice]');
  if (inv) { openTrackingSheet(inv.dataset.invoice); return; }
  const od = ev.target.closest('[data-order]');
  if (od) { orderSheet(od.dataset.order); return; }
  const pd = ev.target.closest('[data-product]');
  if (pd) { productSheet(pd.dataset.product); return; }
  const g45 = ev.target.closest('[data-g45]');
  if (g45) {
    const cur = Number(readLS(LS.orders45, 0)) || 0;
    writeLS(LS.orders45, Math.max(0, Math.min(99, cur + Number(g45.dataset.g45))));
    render45(view());
    return;
  }
  const done = ev.target.closest('[data-done]');
  if (done) {
    const i = Number(done.dataset.done);
    const list = readLS(LS.runbook, []);
    writeLS(LS.runbook, list.includes(i) ? list.filter((x) => x !== i) : list.concat(i));
    renderRunbook();
    return;
  }
  const top = ev.target.closest('.step-top');
  if (top) {
    const body = top.parentElement.querySelector('.step-body');
    body.hidden = !body.hidden;
    top.setAttribute('aria-expanded', String(!body.hidden));
    return;
  }
  const cl = ev.target.closest('[data-claim]');
  if (cl) {
    claimSheet(cl.dataset.claim);
    return;
  }
  const ms = ev.target.closest('[data-measure]');
  if (ms) { measureSheet(ms.dataset.measure); return; }
  const rs = ev.target.closest('[data-rs]');
  if (rs) { const [id, action] = rs.dataset.rs.split(':'); resaleAction(id, action); return; }
});

/** 클레임 처리 순서 — 이 화면은 승인하지 않는다(자동 반품승인 금지). 볼 것과 할 곳만 알려 준다 */
function claimSheet(claimId) {
  const c = view().claims.find((x) => x.claimId === claimId);
  if (!c) return;
  const steps = [
    '도매처에 이미 발주한 주문이면, 도매 취소완료부터 확인합니다.',
    c.messageKey === 'MSG_RETURN_DEFECT' ? '송장 사진 1장과 파손 부위 사진 1장을 받습니다.' : '반품 사유와 상품 상태(미개봉·구성품)를 확인합니다.',
    '아래 안내문구를 복사해 톡톡으로 보냅니다.',
    '판매자센터에서 직접 승인하거나 보류합니다.',
  ];
  openSheet(`<h3>${esc(claimTitle(c))} 처리 순서</h3>
    <div class="kv"><div><i>구매자 차감</i><b>${secret(c.deductKrw, '원')}</b></div><div><i>환불 상한</i><b>${c.action === 'RETRIEVE' || c.refundCapKrw === 0 ? '회수 후 전액 환불' : secret(c.refundCapKrw, '원')}</b></div></div>
    <ol style="margin:0;padding-left:20px;font-size:14px;line-height:1.7">${steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
    <p class="note">이 화면은 승인·보류를 대신 누르지 않습니다. 증빙 없이 거부하면 네이버 직권 환불·페널티로 이어질 수 있습니다.</p>
    <div class="sheet-acts">
      <button class="btn primary" type="button" data-copytext="${esc(MSG[c.messageKey] || '')}">안내문구 복사</button>
      <button class="btn ghost" type="button" data-copytext="${esc(c.productOrderId)}">주문번호 복사 · ${esc(c.productOrderId)}</button>
      <a class="btn ghost" href="https://sell.smartstore.naver.com/" target="_blank" rel="noopener">판매자센터 열기</a>
    </div>`);
}

function measureSheet(key) {
  openSheet(`<h3>실측 입력</h3>
    <p class="note">단가·배송비·근거 URL을 넣으면 VERIFIED 로 바뀝니다(이 기기 저장).</p>
    <div class="field"><label for="mUnit">단가(원)</label><input id="mUnit" type="number" inputmode="numeric"></div>
    <div class="field"><label for="mShip">배송비(원)</label><input id="mShip" type="number" inputmode="numeric" value="0"></div>
    <div class="field"><label for="mUrl">근거 URL</label><input id="mUrl" type="url" placeholder="https://" style="flex:1;width:auto"></div>
    <button class="btn primary block" id="mSave" style="margin-top:9px">저장</button>`);
  $('#mSave').onclick = () => {
    const unit = num($('#mUnit').value);
    const ship = num($('#mShip').value) || 0;
    const url = $('#mUrl').value.trim();
    if (!unit || !/^https:\/\//.test(url)) { toast('단가와 https 근거 URL이 필요합니다'); return; }
    const all = readLS(LS.candidates, {});
    all[key] = { status: 'VERIFIED', unitKrw: unit, shipKrw: ship, evidenceUrl: url };
    writeLS(LS.candidates, all);
    closeSheet();
    renderSourcing(view());
    toast('실측 저장 — VERIFIED');
  };
}

on('#storeMode', 'change', (e) => {
  STORE_MODE = e.target.value;
  writeLS(LS.storeMode, STORE_MODE);
  renderAll();
  toast(STORE_MODE === 'PRE_OPEN_PREP' ? '오픈 준비 모드' : '실운영 모드');
});
on('#dataMode', 'change', (e) => {
  DATA_MODE = e.target.value;
  writeLS(LS.dataMode, DATA_MODE);
  renderAll();
  toast(DATA_MODE === 'DEMO' ? 'DEMO 시뮬레이션' : 'LIVE (실데이터 미연결)');
});

/* 유입 업로드 */
async function handleFile(file) {
  if (!file) return;
  const buf = new Uint8Array(await file.arrayBuffer());
  const res = await window.V3Upload.parseFile({ name: file.name, bytes: buf }, { inflate: window.V3Upload.browserInflate });
  applyUpload(res, file.name);
}

function applyUpload(res, label) {
  if (!res || !res.ok) {
    const code = res && res.code;
    toast(code === 'ERR_SCHEMA_MISMATCH' ? `열 이름을 못 읽었습니다 (${(res.missing || []).join(', ')})` : '파일을 읽지 못했습니다');
    openSheet(`<h3>업로드 실패 — ${esc(code || '알 수 없음')}</h3>
      <p>${esc((res && res.warnings || []).join(' / ') || '형식이 맞지 않습니다.')}</p>
      <p class="note">판매자센터 → 데이터분석 → 유입분석 표에 <b>날짜 · 순방문자 · 결제건수</b> 열이 있어야 합니다. 8.49% 확률의 열 이름 변경에 대비해, 안 되면 4칸 수동 입력으로 대체합니다.</p>
      <button class="btn ghost block" id="manualForm">수동 입력 열기</button>`);
    if ($('#manualForm')) $('#manualForm').onclick = () => { closeSheet(); goTab('inflow'); };
    return;
  }
  UPLOAD = { rows: res.rows, channels: res.channels, keywords: res.keywords, funnel: res.funnel, savedAt: new Date().toISOString(), source: label || '업로드' };
  writeLS(LS.traffic, UPLOAD);
  renderAll(); // 홈 KPI·추이도 같은 데이터를 쓴다
  goTab('inflow');
  toast(`${res.rows.length}일 치를 읽었습니다`);
}

on('#inflowFile', 'change', (e) => { handleFile(e.target.files && e.target.files[0]); e.target.value = ''; });

on('#inflowParse', 'click', async () => {
  const text = $('#inflowPaste').value.trim();
  if (!text) { toast('붙여넣은 표가 없습니다'); return; }
  const res = await window.V3Upload.parseFile({ text });
  applyUpload(res, '붙여넣기');
});

on('#inflowUseDemo', 'click', () => {
  UPLOAD = null;
  localStorage.removeItem(LS.traffic);
  renderAll(); // 다른 탭(홈 KPI)도 데모로 돌아가야 한다
  goTab('inflow');
  toast('데모 유입 데이터로 되돌렸습니다');
});

/* 클레임 계산기 */
['clType', 'clFault', 'clGrade', 'clSale', 'clSupply', 'clProfit', 'clFee'].forEach((id) => {
  on('#' + id, 'input', calcClaim);
  on('#' + id, 'change', calcClaim);
});

/* 마진 계산기 */
on('#cPick', 'change', (e) => {
  const i = Number(e.target.value);
  if (Number.isInteger(i) && MODEL.skus[i]) fillMargin(MODEL.skus[i]);
});
['cSale', 'cSupply', 'cShip', 'cReturn'].forEach((id) => {
  on('#' + id, 'input', calcMargin);
});

/* 채널 정리 · 번개 계산기 */
on('#resaleAdd', 'click', resaleAddSheet);
['rsPrice', 'rsCogs'].forEach((id) => on('#' + id, 'input', resaleCalc));
['rsCat', 'rsShip'].forEach((id) => on('#' + id, 'change', resaleCalc));

/* 일일 마감 */
on('#dSave', 'click', () => {
  const date = $('#dDate').value || new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const entry = { date, orders: Number($('#dOrders').value) || 0, sales: Number($('#dSales').value) || 0, returns: Number($('#dReturns').value) || 0 };
  const all = readLS(LS.closing, []);
  const prev = all.find((r) => r.date === date);
  const delta = entry.orders - (prev ? Number(prev.orders) || 0 : 0);
  writeLS(LS.closing, all.filter((r) => r.date !== date).concat([entry]));
  const g = Number(readLS(LS.orders45, 0)) || 0;
  writeLS(LS.orders45, Math.max(0, Math.min(99, g + delta)));
  $('#dOrders').value = ''; $('#dSales').value = ''; $('#dReturns').value = '';
  renderSettle(view());
  toast(`${date.slice(5)} 마감 저장`);
});
on('#dDate', 'change', renderClosing);
on('#main', 'change', (ev) => {
  if (ev.target && ev.target.id === 'g45input') {
    writeLS(LS.orders45, Math.max(0, Math.min(99, Number(ev.target.value) || 0)));
    render45(view());
  }
});

/* 창 폭이 바뀌면 차트를 다시 그린다(픽셀 폭 기준 viewBox) */
let resizeTimer = null;
window.addEventListener('resize', () => {
  if (!MODEL) return;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const v = view();
    renderHome(v);
    renderInflow(v);
  }, 180);
});

/* 열어 둔 동안 새 주문이 저절로 들어오게 — 5분마다, 그리고 다시 화면을 볼 때 */
const autoRefresh = () => { if (MODEL && !document.hidden && DATA_MODE === 'LIVE' && gasConfig().ok) refreshLive().catch(() => {}); };
document.addEventListener('visibilitychange', autoRefresh);
if (typeof setInterval === 'function') setInterval(autoRefresh, 5 * 60000 + 2000);

/* 시작 */
boot().then(() => {
  if (!MODEL) return;
  const last = readLS(LS.tab, 'home');
  goTab(hashTab() || (TABS.includes(last) ? last : 'home'), { replace: true });
  // 시트 직결(P0-3) — 첫 화면을 먼저 그린 뒤 백그라운드로 읽는다(암호 해제·렌더를 막지 않는다).
  refreshLive().catch(() => {});
}).catch((err) => {
  // 어떤 이유로든 여는 데 실패하면 백지 대신 이유를 보여 준다.
  try {
    showLock('화면을 여는 중 오류가 났습니다 — 새로고침해 주세요. (' + String((err && err.message) || err).slice(0, 80) + ')');
  } catch (e) { /* 잠금 화면조차 못 그리면 브라우저 콘솔에 남는다 */ }
});
