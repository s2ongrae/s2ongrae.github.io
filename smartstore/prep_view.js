/* prep_view.js — 홈의 [지금 할 일]과 [오픈 준비] 탭 화면. 계산은 prep_core.js.
 * app_v3.js 보다 먼저 읽힌다. $·esc·openSheet 같은 도우미는 app_v3.js 것을 부를 때 쓴다.
 *
 * 체크는 이 기기에 적고, 시트가 연결돼 있으면 시트 Settings.PREP_MARKS 에도 적어 폰과 PC 가 같게 한다.
 * 스토어와 공급처에는 아무것도 보내지 않는다. 글은 복사까지만 하고 보내는 것은 사람이 한다.
 */
'use strict';

const Prep = window.V3Prep;
const PREP_KEY = 'myohan.v3.prep';
const PREP_VIEW_KEY = 'myohan.v3.prepView';
const PREP_SETTING = 'PREP_MARKS';
const PREP_PLACES = { laptop: '집 노트북', seller: '판매자센터', web: '웹', pc: '컴퓨터', phone: '휴대폰' };

let PREP_MARKS = null;
let PREP_SEG = 'todo';
const PREP_Q = { items: '', reopen: '' };
const PREP_FILTER = { items: 'ALL', reopen: 'LEFT' };
let PREP_OPEN = null;     // 펼쳐 둔 '다시 여는 상품'
let PREP_SHEET = null;    // 창에 띄운 새 상품
let PREP_PAGES = null;    // 푼 상세 초안
let PREP_SYNC = 'LOCAL';  // LOCAL(이 기기만) · SAVING · SAVED · FAILED
let TODO_REST = false;     // 홈에서 이어서 할 일을 펼쳐 두었나
let prepTimer = null;
let prepBusy = false;
let prepAgain = false;

const prepData = () => (V3 && V3.prep) || null;
const prepToday = () => Core.dayKey(new Date());
function prepMarks() {
  if (!PREP_MARKS) {
    PREP_MARKS = Prep.parseMarks(readLS(PREP_KEY, {})) || {};
    const seg = readLS(PREP_VIEW_KEY, 'todo');
    if (['todo', 'reopen', 'items', 'copy', 'review'].includes(seg)) PREP_SEG = seg;
  }
  return PREP_MARKS;
}
const prepOn = (id) => Prep.isOn(prepMarks(), id);
const md = (iso) => (iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '');
const copyBtn = (text, label) => `<button class="btn ghost tiny" type="button" data-copytext="${esc(text)}">${label || '복사'}</button>`;
const checkBtn = (id, on, html) => `<button class="ck-b" type="button" role="checkbox" aria-checked="${on}" data-mark="${esc(id)}"><i aria-hidden="true"></i><span>${html}</span></button>`;

/* ─────────── 저장 ─────────── */
function setPrepMark(id, value) {
  PREP_MARKS = Prep.setMark(prepMarks(), id, value, Date.now());
  writeLS(PREP_KEY, PREP_MARKS);
  if (DATA_MODE !== 'LIVE' || !ensureGasClient()) { PREP_SYNC = 'LOCAL'; return; }
  PREP_SYNC = 'SAVING';
  clearTimeout(prepTimer);
  prepTimer = setTimeout(() => { syncPrep().catch(() => {}); }, 1200);
}

/** 시트에 있는 기록을 먼저 읽어 합친 뒤에 적는다 — 다른 기기에서 체크한 것을 지우지 않는다 */
async function syncPrep() {
  const client = DATA_MODE === 'LIVE' && prepData() ? ensureGasClient() : null;
  if (!client || !client.loadSetting) return;
  if (prepBusy) { prepAgain = true; return; }
  prepBusy = true;
  const before = PREP_SYNC;
  try {
    const remote = Prep.parseMarks(await client.loadSetting(PREP_SETTING));
    if (!remote) throw new Error('시트의 준비 기록을 읽을 수 없습니다');
    const had = prepMarks();
    PREP_MARKS = Prep.mergeMarks(had, remote);
    const changed = !Prep.sameMarks(PREP_MARKS, had);
    if (changed) writeLS(PREP_KEY, PREP_MARKS);
    if (!Prep.sameMarks(PREP_MARKS, remote)) await client.saveSetting(PREP_SETTING, JSON.stringify(PREP_MARKS));
    PREP_SYNC = 'SAVED';
    if (changed) refreshPrep(); else renderPrepSync();
  } catch (e) {
    PREP_SYNC = 'FAILED';
    if (before !== 'FAILED') renderPrepSync();
  }
  prepBusy = false;
  if (prepAgain) { prepAgain = false; syncPrep().catch(() => {}); }
}

function renderPrepSync() {
  const text = { LOCAL: '체크는 이 기기에만 저장됩니다. 시트를 연결하면 폰과 PC 가 같아집니다.', SAVING: '저장하는 중입니다.', SAVED: '시트에 저장했습니다. 다른 기기에서도 같게 보입니다.', FAILED: '시트에 저장하지 못해 이 기기에만 남겼습니다. 다음 새로고침 때 다시 보냅니다.' }[PREP_SYNC];
  $('#prepSync').textContent = prepData() ? text : '';
}

/* ─────────── 홈 ─────────── */
/** brief 면 제목만 — 홈에서는 맨 앞 것만 풀어 보여 준다 */
function todoRow(it, brief) {
  const acts = [
    it.go ? `<button class="btn ghost tiny" type="button" data-prep="${esc(it.go)}">${{ reopen: '상품 목록 열기', items: '새 상품 열기', copy: '복사할 글 열기', review: '리뷰 금액 보기' }[it.go] || '열기'}</button>` : '',
    it.cmds.length ? copyBtn(Prep.askText(it), '듀엣에게 맡길 말 복사') : '',
  ].join('');
  return `<div class="ck${it.on ? ' on' : ''}">${checkBtn(it.id, it.on, `<b>${esc(it.title)}</b>${it.place ? ` <em>${PREP_PLACES[it.place]}</em>` : ''}`)}
    ${it.on || brief ? '' : `<p>${esc(it.say)}</p>${acts ? `<div class="ck-a">${acts}</div>` : ''}${it.cmds.length ? `<details class="cmd"><summary>직접 칠 명령 보기</summary>${it.cmds.map((c) => `<code>${esc(c)}</code>${copyBtn(c, '명령 복사')}`).join('')}</details>` : ''}`}</div>`;
}

function renderTodoCard() {
  const el = $('#todoCard');
  const p = prepData();
  const v = p ? Prep.todoView(p.todo, prepMarks(), prepToday()) : null;
  el.hidden = !v || (!v.due.length && !v.next);
  if (el.hidden) return;
  const items = Prep.itemsView(p.items, prepMarks());
  const reopen = Prep.reopenView(p.reopen, prepMarks());
  const rest = v.due.slice(1);
  // 문을 열기 전에는 할 일이 먼저, 문을 연 뒤에는 판매가 먼저다
  const sales = $('#salesCard');
  if (p.reopenAt && prepToday() >= p.reopenAt) sales.after(el); else sales.before(el);
  const next = v.next ? `${esc(v.next.name)} ${v.next.left}개${v.next.from ? ` · ${md(v.next.from)}부터` : v.next.when ? ` · ${esc(v.next.when)}` : ''}` : '';
  el.innerHTML = `<div class="card-t"><h2>지금 할 일 하나</h2><span class="hint">${v.total}개 중 ${v.done}개 끝</span></div>
    <div class="track"><i style="width:${v.total ? Math.round((v.done / v.total) * 100) : 0}%"></i></div>
    ${v.due.length ? `<div class="now">${todoRow(v.due[0].item)}</div>` : '<div class="empty">오늘 할 일은 끝났습니다.</div>'}
    ${rest.length ? `<details class="rest"${TODO_REST ? ' open' : ''}><summary>이어서 할 일 ${rest.length}개</summary>${rest.map((d) => todoRow(d.item, true)).join('')}</details>` : ''}
    <button class="more" type="button" data-prep="todo">날짜별 순서 보기 ›</button>
    ${next ? `<p class="note"><b>다음</b> ${next}</p>` : ''}
    <div class="prep-go">
      <button type="button" data-prep="reopen"><i>다시 여는 상품</i><b>${reopen.done < reopen.total ? `${reopen.total - reopen.done}종` : '끝'}</b><span>${reopen.done < reopen.total ? '고칠 것이 남음' : '모두 고쳤습니다'}</span></button>
      <button type="button" data-prep="items"><i>새 상품</i><b>${items.total - items.listed}종</b><span>확인할 것 ${items.leftConfirm}개</span></button>
    </div>`;
}

/* ─────────── 탭 ─────────── */
function renderPrep() {
  const p = prepData();
  $('#prepNone').hidden = Boolean(p);
  $('#prepSeg').hidden = !p;
  if (!p) { $('#prepBody').innerHTML = ''; renderPrepSync(); return; }
  prepMarks();
  const typing = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.prepsearch;
  if (typing) { renderPrepList(); renderPrepSync(); return; } // 찾는 말을 치는 중이면 입력칸은 그대로 둔다
  $('#prepSeg').innerHTML = [['todo', '할 일'], ['reopen', `다시 여는 ${p.reopen.length}종`], ['items', `새 상품 ${p.items.length}종`], ['copy', '복사할 글'], ['review', '리뷰 모으기']]
    .map(([k, label]) => `<button type="button" class="chip" data-prep="${k}" aria-pressed="${PREP_SEG === k}">${label}</button>`).join('');
  $('#prepBody').innerHTML = { todo: todoSeg, reopen: reopenSeg, items: itemsSeg, copy: copySeg, review: reviewSeg }[PREP_SEG](p);
  if (PREP_SEG === 'items' || PREP_SEG === 'reopen') renderPrepList();
  renderPrepSync();
}

function todoSeg(p) {
  const v = Prep.todoView(p.todo, prepMarks(), prepToday());
  return v.groups.map((g) => {
    const when = g.from ? `${md(g.from)}${g.to && g.to !== g.from ? ` ~ ${md(g.to)}` : g.to ? '' : ' 뒤'}` : g.when || '';
    return `<details class="card grp"${g.state === 'NOW' ? ' open' : ''}><summary><h2>${esc(g.name)}</h2><span class="hint">${esc(when)}</span>
      <span class="pill ${g.state === 'DONE' ? 'good' : g.late ? 'crit' : g.state === 'NOW' ? 'warn' : 'mute'}">${g.state === 'DONE' ? '끝' : `${g.left}개 남음`}</span></summary>${g.items.map((it) => todoRow(it)).join('')}</details>`;
  }).join('');
}

const prepToolbar = (key, placeholder, chips) => `<div class="toolbar"><label class="search"><span class="sr">상품 찾기</span><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" data-prepsearch="${key}" value="${esc(PREP_Q[key])}" placeholder="${placeholder}" autocomplete="off" enterkeyhint="search"></label></div>
  <div class="chips" role="group" aria-label="거르기">${chips.map(([k, label]) => `<button type="button" class="chip" data-pfilter="${key}:${k}" aria-pressed="${PREP_FILTER[key] === k}">${label}</button>`).join('')}</div>`;

function reopenSeg(p) {
  const v = Prep.reopenView(p.reopen, prepMarks());
  return `<div class="card"><div class="card-t"><h2>다시 여는 상품</h2><span class="hint">${v.total}종 중 ${v.done}종 끝</span></div>
    <p class="note" style="margin:0 0 10px">판매자센터에서 상품을 하나 열고, 여기 적힌 대로 고친 뒤 체크하세요. 판매중으로 바꾸는 것은 통신판매업 신고(1월 4일) 뒤, 재오픈(1월 12일 예정) 때입니다.</p>
    ${prepToolbar('reopen', '상품명 · 상품번호', [['LEFT', `남은 것 ${v.total - v.done}`], ['ALL', `전체 ${v.total}`]])}<div id="prepList"></div></div>`;
}

function reopenRow(r, open) {
  return `<details class="rp" data-rp="${esc(r.code)}"${open ? ' open' : ''}><summary><b>${esc(r.name)}</b><span class="pill ${r.left ? 'warn' : 'good'}">${r.left ? `${r.left}개 남음` : '끝'}</span></summary>
    <div class="ck-a">${copyBtn(r.no, '상품번호 복사')}${r.rep ? '<span class="pill good">대표상품</span>' : ''}</div>
    ${r.steps.map((s) => `<div class="ck line${prepOn(s.id) ? ' on' : ''}">${checkBtn(s.id, prepOn(s.id), `<em>${esc(s.label)}</em> ${s.key === 'price' ? `${secret(s.from)} → <b>${secret(s.to, '원')}</b>` : `<b>${esc(s.text)}</b>`}`)}${s.copy ? copyBtn(s.copy) : ''}</div>`).join('')}
  </details>`;
}

function itemsSeg(p) {
  const v = Prep.itemsView(p.items, prepMarks());
  return `<div class="card"><div class="card-t"><h2>새 상품</h2><span class="hint">확인할 것 ${v.leftConfirm}개 · 찍을 사진 ${v.leftShots}장</span></div>
    ${prepToolbar('items', '상품명 · 도매코드', [['ALL', `전체 ${v.total}`], ['FIRST', `먼저 올릴 것 ${v.count('FIRST')}`], ['CONFIRM', `확인할 것 있음 ${v.count('CONFIRM')}`], ['READY', `올릴 수 있음 ${v.count('READY')}`], ['LISTED', `올림 ${v.count('LISTED')}`]])}<div id="prepList"></div></div>`;
}

function itemRow(it) {
  const left = [it.leftConfirm ? `확인 ${it.leftConfirm}` : '', it.leftShots ? `사진 ${it.leftShots}` : ''].filter(Boolean).join(' · ');
  return `<button class="ni" type="button" data-newitem="${esc(it.code)}">${candPhoto({ thumbUrl: it.photo })}
    <span><b>${esc(it.label)}</b><span class="m">${secret(it.price, '원')} · 하나 팔면 ${secret(it.profit, '원')}</span>
    <span class="t">${it.listed ? '<i class="pill good">올림</i>' : `${it.first ? '<i class="pill warn">먼저 올릴 것</i>' : ''}<i class="pill ${left ? 'mute' : 'good'}">${left ? `남음 ${left}` : '올릴 수 있음'}</i>`}</span></span></button>`;
}

function renderPrepList() {
  const p = prepData();
  const el = $('#prepList');
  if (!p || !el) return;
  const opts = { q: PREP_Q[PREP_SEG], filter: PREP_FILTER[PREP_SEG] };
  const rows = PREP_SEG === 'items' ? Prep.itemsView(p.items, prepMarks(), opts).rows : Prep.reopenView(p.reopen, prepMarks(), opts).rows;
  if (!rows.length) { el.innerHTML = `<div class="empty">${opts.q ? '찾는 상품이 없습니다.' : opts.filter === 'LEFT' ? '모두 고쳤습니다.' : '여기에 해당하는 상품이 없습니다.'}</div>`; return; }
  const open = rows.some((r) => r.code === PREP_OPEN) ? PREP_OPEN : rows[0].code;
  el.innerHTML = PREP_SEG === 'items' ? `<div class="nis">${rows.map(itemRow).join('')}</div>` : rows.map((r) => reopenRow(r, r.code === open)).join('');
}

function copyCard(c) {
  const ask = /^x:ask/.test(c.id);
  return `<div class="cp"><div class="cp-h"><div><b>${esc(c.title)}</b><span>${esc(c.where)}</span></div>${copyBtn(c.text)}</div>
    <details><summary>글 보기</summary><pre>${esc(c.text)}</pre></details>
    ${ask ? `<div class="ck line${prepOn(c.id) ? ' on' : ''}">${checkBtn(c.id, prepOn(c.id), '보냈습니다')}</div>` : ''}</div>`;
}

function copySeg(p) {
  const groups = [...new Set(p.copy.map((c) => c.group))].filter((g) => g !== '리뷰 글');
  const n = Prep.answerCount(p.items, prepMarks());
  return groups.map((g) => `<div class="card"><div class="card-t"><h2>${esc(g)}</h2></div>
    ${g === '공급처 문의' ? '<p class="note" style="margin:0 0 4px">복사해서 도매의신 문의 창에 붙여 넣고 직접 보냅니다. 답이 오면 새 상품마다 적어 두세요.</p>' : ''}
    ${p.copy.filter((c) => c.group === g).map(copyCard).join('')}
    ${g === '공급처 문의' ? `<div class="cp"><div class="cp-h"><div><b>받은 답 모으기</b><span>${n ? `적어 둔 답 ${n}개를 한 번에 복사합니다` : '아직 적어 둔 답이 없습니다'}</span></div>${n ? '<button class="btn ghost tiny" type="button" data-answers="1">복사</button>' : ''}</div></div>` : ''}</div>`).join('');
}

function reviewSeg(p) {
  const v = Prep.reviewView(p.review, prepMarks());
  const amounts = (r) => `글 ${won(r.text)} · 사진 ${won(r.photo)}`;
  return `<div class="card"><div class="card-t"><h2>먼저 리뷰를 모을 ${v.wave.length}종</h2><span class="hint">지금까지 ${v.total}개</span></div>
    <p class="note" style="margin:0 0 10px">별점과 상관없이 산 사람 모두에게 같은 포인트를 줍니다. ${md(p.review.startAfter)} 판매를 다시 연 뒤 판매자센터에서 켭니다. 한 상품에 ${p.review.adStart}개가 모이면 광고를 시작하고, ${p.review.goal}개가 목표입니다.</p>
    ${v.wave.map((w) => `<div class="rv"><b>${esc(w.name)}</b><span class="m">${amounts(w)}</span>
      <div class="track ${w.stage === 'COLLECT' ? 'warn' : ''}"><i style="width:${w.pct}%"></i></div>
      <div class="rv-n"><button class="btn ghost tiny" type="button" data-count="${esc(w.id)}:-1" aria-label="리뷰 한 개 빼기">−</button><span><b>${w.n}</b> / ${p.review.goal}개</span><button class="btn ghost tiny" type="button" data-count="${esc(w.id)}:1" aria-label="리뷰 한 개 더하기">+</button><em>${{ COLLECT: `광고까지 ${p.review.adStart - w.n}개`, AD: '광고를 시작해도 됩니다', GOAL: '목표를 채웠습니다' }[w.stage]}</em></div></div>`).join('')}</div>
    <div class="card"><div class="card-t"><h2>리뷰 글</h2><span class="hint">그대로 복사해서 씁니다</span></div>${p.copy.filter((c) => c.group === '리뷰 글').map(copyCard).join('')}</div>
    <details class="card grp"><summary><h2>상품별 포인트</h2><span class="hint">다시 여는 ${p.review.rest.length}종</span></summary>${p.review.rest.map((r) => `<div class="cp-h line"><div><b>${esc(r.name)}</b><span>${amounts(r)}</span></div></div>`).join('')}</details>`;
}

/* ─────────── 새 상품 창 ─────────── */
function newItemHtml(it) {
  const row = (k, text, copy) => `<div class="cp-h line"><div><span>${k}</span><b>${text}</b></div>${copy ? copyBtn(copy) : ''}</div>`;
  const cell = (k, val) => `<div><i>${k}</i><b>${val}</b></div>`;
  const age = Prep.marketAge(it, prepToday());
  const old = age > (prepData().marketValidDays || 14);
  const marks = prepMarks();
  return `<h3>${esc(it.label)}</h3><p>${esc(it.code)} · 아직 올리지 않은 상품</p>
    <div class="sheet-acts" style="margin-top:0"><button class="btn primary" type="button" data-preview="${esc(it.code)}">상세페이지 미리보기</button>${it.url ? `<a class="btn ghost" href="${esc(it.url)}" target="_blank" rel="noopener">도매의신에서 보기</a>` : ''}</div>
    <h4>올릴 때 붙여 넣기</h4>
    ${row('상품명', esc(it.name), it.name)}${row('판매가', secret(it.price, '원'), String(it.price))}
    ${row('옵션', it.options.length ? esc(it.options.join(' / ')) : '없음', it.options.length > 1 ? it.options.join(',') : '')}
    ${row('검색 태그 — 입력창에 뜨는 것만', esc(it.tags.join(', ')), it.tags.join(','))}
    ${row('상품 정보', it.spec.map(([k, val]) => `${esc(k)} ${esc(val)}`).join('<br>'), Prep.specText(it))}
    <h4>올리기 전에 확인할 것${it.leftConfirm ? ` ${it.leftConfirm}개` : ''}</h4>
    ${it.confirm.map((c) => { const a = Prep.valueOf(marks, c.id.replace(/^c:/, 'a:')) || ''; return `<div class="ck${prepOn(c.id) ? ' on' : ''}">${checkBtn(c.id, prepOn(c.id), esc(c.text))}<input type="text" class="ans" data-answer="${esc(c.id)}" maxlength="${Prep.ANSWER_MAX}" value="${esc(a)}" placeholder="받은 답을 적어 두세요" aria-label="받은 답"></div>`; }).join('') || '<div class="empty">확인할 것이 없습니다.</div>'}
    <h4>직접 찍을 사진${it.leftShots ? ` ${it.leftShots}장` : ''}</h4>
    ${it.shots.map((s) => `<div class="ck line${prepOn(s.id) ? ' on' : ''}">${checkBtn(s.id, prepOn(s.id), esc(s.text))}</div>`).join('')}
    <h4>가격 근거</h4>
    <div class="kv">${cell('공급가+배송', secret(it.cost, '원'))}${cell('하나 팔면', secret(it.profit, '원'))}${cell('남는 비율', pct(it.marginPct))}${cell('15% 남는 값', secret(it.floor, '원'))}
      ${cell('시세 평균', won(it.market.avg))}${cell('시세 최저', won(it.market.low))}${cell('시세보다', `${it.market.gapPct > 0 ? '+' : ''}${pct(it.market.gapPct)}`)}${cell('리뷰 포인트', `글 ${it.review.text} · 사진 ${it.review.photo}`)}</div>
    <p class="note">${old ? `<b>시세를 본 지 ${age}일이 지났습니다. 올리기 전에 다시 보세요.</b>` : `시세는 ${md(it.market.at)} 에 ${it.market.n}곳을 봤습니다. ${prepData().marketValidDays}일이 지나면 다시 봅니다.`}</p>
    <div class="ck line${it.listed ? ' on' : ''}">${checkBtn(`d:${it.code}`, it.listed, '<b>스토어에 올렸습니다</b>')}</div>`;
}

function newItemSheet(code) {
  const it = prepData() && prepData().items.find((x) => x.code === code);
  if (!it) return;
  PREP_SHEET = code;
  openSheet(newItemHtml(Prep.itemView(it, prepMarks())));
}

async function prepPages() {
  if (PREP_PAGES) return PREP_PAGES;
  const bytes = Uint8Array.from(atob(prepData().pages), (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  PREP_PAGES = JSON.parse(await new Response(stream).text());
  return PREP_PAGES;
}

/** 860px 로 만든 초안을 창 폭에 맞춰 줄여 보여 준다. 안쪽 글은 스크립트를 못 돌린다(sandbox) */
async function previewSheet(code) {
  const it = prepData() && prepData().items.find((x) => x.code === code);
  if (!it) return;
  PREP_SHEET = null;
  openSheet(`<h3>${esc(it.label)}</h3><p>손님에게 보일 상세페이지 초안입니다. 스토어에는 아직 없습니다.</p><div class="sheet-acts" style="margin-top:0"><button class="btn ghost" type="button" data-newitem="${esc(code)}">‹ 등록 정보로</button></div><div class="pv" id="pvBox"><div class="empty">여는 중입니다.</div></div>`);
  const box = $('#pvBox');
  let html;
  try { html = (await prepPages())[code]; } catch (e) { html = null; }
  if (!html) { box.innerHTML = '<div class="empty">이 브라우저에서는 미리보기를 열 수 없습니다. 크롬이나 사파리 최신판에서 열어 주세요.</div>'; return; }
  const frame = document.createElement('iframe');
  frame.title = `${it.label} 상세페이지 초안`;
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.srcdoc = html.replace('</style>', '.note{display:none}.page{margin-top:0}html{overflow:hidden}</style>');
  const fit = () => {
    const doc = frame.contentDocument;
    if (!doc || !doc.body || !frame.isConnected) return;
    const k = box.clientWidth / 860;
    const h = doc.querySelector('.page') ? doc.querySelector('.page').offsetHeight : doc.body.scrollHeight;
    frame.style.height = `${h}px`;
    frame.style.transform = `scale(${k})`;
    box.style.height = `${Math.ceil(h * k)}px`;
  };
  frame.addEventListener('load', fit);
  box.innerHTML = '';
  box.appendChild(frame);
  [150, 500, 1200].forEach((ms) => setTimeout(fit, ms));
}

/* ─────────── 누르기 · 적기 ─────────── */
/** 체크 뒤 다시 그린다. 스크롤과 눌렀던 칸은 그대로 둔다 */
function refreshPrep(focusId) {
  const box = $('#sheetBox');
  const top = box.scrollTop;
  const answering = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.answer; // 답을 적는 중이면 창은 그대로
  if (PREP_SHEET && !answering && !$('#sheet').hidden && $('[data-preview]', box)) {
    newItemSheet(PREP_SHEET);
    box.scrollTop = top;
  }
  renderTodoCard();
  renderPrep();
  const root = $('#sheet').hidden ? document : box;
  const back = focusId ? $$('[data-mark]', root).find((b) => b.dataset.mark === focusId && b.offsetParent !== null) : null;
  if (back) back.focus({ preventScroll: true });
}

function openPrepSeg(seg) {
  PREP_SEG = seg;
  writeLS(PREP_VIEW_KEY, seg);
  renderPrep();
  goTab('prep');
}

/** app_v3.js 의 클릭 처리에서 먼저 부른다. 처리했으면 true */
function prepClick(ev) {
  const hit = (attr) => ev.target.closest(`[data-${attr}]`);
  let el = hit('mark');
  if (el) {
    const id = el.dataset.mark;
    setPrepMark(id, el.getAttribute('aria-checked') === 'true' ? 0 : 1);
    refreshPrep(id);
    return true;
  }
  if ((el = hit('prep'))) { openPrepSeg(el.dataset.prep); return true; }
  if ((el = hit('pfilter'))) { const [key, f] = el.dataset.pfilter.split(':'); PREP_FILTER[key] = f; renderPrep(); return true; }
  if ((el = hit('newitem'))) { newItemSheet(el.dataset.newitem); return true; }
  if ((el = hit('preview'))) { previewSheet(el.dataset.preview); return true; }
  if ((el = hit('count'))) {
    const [k, code, step] = el.dataset.count.split(':');
    const id = `${k}:${code}`;
    setPrepMark(id, (Number(Prep.valueOf(prepMarks(), id)) || 0) + Number(step));
    refreshPrep();
    return true;
  }
  if (hit('answers')) { copyText(Prep.answersText(prepData().items, prepMarks())); return true; }
  return false;
}

document.addEventListener('input', (ev) => {
  const key = ev.target && ev.target.dataset && ev.target.dataset.prepsearch;
  if (key) { PREP_Q[key] = ev.target.value; renderPrepList(); }
});
document.addEventListener('change', (ev) => {
  const id = ev.target && ev.target.dataset && ev.target.dataset.answer;
  if (!id) return;
  const text = ev.target.value.trim();
  setPrepMark(id.replace(/^c:/, 'a:'), text);
  if (text && !prepOn(id)) { // 답을 받았으면 확인한 것이다. 창을 새로 그리면 바로 이어 누른 단추가 사라지므로 그 칸만 바꾼다
    setPrepMark(id, 1);
    const row = ev.target.closest('.ck');
    row.classList.add('on');
    $('[data-mark]', row).setAttribute('aria-checked', 'true');
  }
  renderTodoCard();
  renderPrep();
});
document.addEventListener('toggle', (ev) => {
  const d = ev.target;
  if (d && d.classList && d.classList.contains('rest') && d.isConnected) TODO_REST = d.open;
  if (d && d.dataset && d.dataset.rp && d.open) PREP_OPEN = d.dataset.rp;
}, true);
