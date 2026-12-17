// 📮 비서 발신함(room/post.html) — 브라우저만 있는 비서가 시크릿 키 평문 없이 올리는 창구(2026-11-29)
//  · 공개 저장소에 서버 주소·열쇠가 박히지 않았는지
//  · 주소의 #as·#to·#t 를 읽고, 저장소의 열쇠로 queue_enqueue 한 번만 부르는지
//  · 짝짓기(pair_redeem) → 열쇠를 브라우저 저장소에만 남기는지
//  · 그 밖의 action(메모·일정·승인·삭제)은 아예 부르지 않는지 (권한은 서버가 막지만 화면도 좁게)
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), FILE = path.join(ROOT, 'room', 'post.html');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const html = fs.readFileSync(FILE, 'utf8');
const code = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';

console.log('1) 공개 저장소에 남으면 안 되는 것');
ok(code.length > 1000, '스크립트가 있다');
ok(!/AKfycb[0-9A-Za-z_-]{20,}/.test(html), 'Apps Script 실행 주소가 박혀 있지 않다');
ok(!/AIza[0-9A-Za-z_-]{20,}/.test(html), '구글 API 키가 박혀 있지 않다');
ok(!/[0-9a-f]{64}/.test(html), '64자리 시크릿 키 모양이 없다');
ok(/portal_server_url/.test(code) && /portal_agent_key_/.test(code), '주소·열쇠는 브라우저 저장소에서 읽는다');
ok(/noindex/.test(html), '검색에 노출되지 않는다(noindex)');

console.log('2) 부르는 곳 — 오더 접수·짝짓기 + (2026-12-03) 내 받은편지함·반응');
{
  const actions = [...code.matchAll(/action:\s*'([a-z_]+)'/g)].map(m => m[1]);
  // 2026-12-03 — 브라우저만 되는 비서도 한 주기(받은편지함 → 👀 → 결과)를 다 돌게 queue_inbox·queue_react 를 더 연다.
  ok(actions.length > 0 && actions.every(a => ['queue_enqueue', 'pair_redeem', 'queue_inbox', 'queue_react'].indexOf(a) >= 0),
    'action 은 queue_enqueue · pair_redeem · queue_inbox · queue_react 뿐 (' + Array.from(new Set(actions)).join(',') + ')');
  ok(!/saveMemos|queue_decide|approval_decide|createEvent|deleteEvent|webhook_set|agent_save|queue_done/.test(code),
    '메모·일정·승인·삭제·웹훅·명부·완료 처리는 부르지 않는다');
  ok(/Content-Type'\s*:\s*'text\/plain'/.test(code), 'GAS 웹앱과 같은 방식(text/plain + JSON)으로 보낸다');
}

// ── 가짜 브라우저에서 실제로 돌려 본다 ──
function runPage(hash, store, reply) {
  const els = {}, calls = [];
  const mkEl = id => (els[id] = els[id] || {
    id: id, textContent: '', value: '', className: '', disabled: false, title: '',
    attrs: {}, classList: { toggle() {}, add() {}, remove() {} },
    addEventListener(ev, fn) { this['on' + ev] = fn; }, setAttribute(k, v) { this.attrs[k] = v; }
  });
  const sandbox = {
    console: { log() {}, error() {} },
    localStorage: {
      _m: Object.assign({}, store || {}),
      getItem(k) { return this._m[k] === undefined ? null : this._m[k]; },
      setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; }
    },
    location: { hash: hash || '', search: '' },
    document: {
      title: '', getElementById: mkEl,
      addEventListener() {}, querySelector() { return null; }
    },
    fetch(url, opts) {
      const body = JSON.parse(opts.body);
      calls.push({ url, body });
      return Promise.resolve({ text: () => Promise.resolve(JSON.stringify(reply || { ok: false, error: 'x' })) });
    },
    setTimeout, clearTimeout, Promise
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'post.html' });
  return { els, calls, box: sandbox };
}

const URL0 = 'https://script.google.com/macros/s/AAA/exec';
const TK = 'kr-' + 'a'.repeat(40);

(async () => {
  console.log('3) 보내기 — #as · #to · #t 를 읽어 오더를 접수한다');
  {
    const r = runPage('#as=keyring&to=portal&t=키링 보고%0A둘째 줄', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK },
      { ok: true, item: { id: 'Q-1', source: 'keyring', target: 'portal', status: 'DONE' } });
    await new Promise(res => setTimeout(res, 30));
    ok(r.calls.length === 1 && r.calls[0].body.action === 'queue_enqueue', 'queue_enqueue 한 번');
    const b = r.calls[0].body;
    ok(b.key === TK, '저장된 비서 열쇠를 쓴다(마스터 키가 아니라)');
    ok(b.target === 'portal' && b.kind === 'chat' && b.type === 'claude_prompt', '대화(chat)로 portal 앞에');
    ok(b.payload.prompt === '키링 보고\n둘째 줄', '#t 의 %0A 는 줄바꿈으로 살아난다');
    ok(/^접수 Q-1/.test(r.els.status.textContent), '화면에 "접수 Q-1" 이 남는다(브라우저 작업자가 읽는 자리)');
    ok(/^OK /.test(r.els.status.attrs['data-result'] || ''), 'data-result 에도 결과가 남는다');
  }

  console.log('3-2) 브라우저가 %xx 로 인코딩해 와도 글이 그대로 살아난다');
  {
    const enc = encodeURIComponent('[시험] 키링 보고\n1) 프로젝트: 포털 발신');
    const r = runPage('#as=keyring&to=portal&t=' + enc, { portal_server_url: URL0, ['portal_agent_key_keyring']: TK },
      { ok: true, item: { id: 'Q-3', source: 'keyring', target: 'portal', status: 'DONE' } });
    await new Promise(res => setTimeout(res, 30));
    ok(r.calls[0].body.payload.prompt === '[시험] 키링 보고\n1) 프로젝트: 포털 발신',
      '인코딩된 글은 통째로 풀린다(화면에 %5B… 로 남지 않는다)');
  }

  console.log('4) 짝짓기 — 코드를 열쇠로 바꿔 이 브라우저에만 둔다');
  {
    const r = runPage('#as=keyring&pair=123456', { portal_server_url: URL0 }, { ok: true, as: 'keyring', token: TK });
    await new Promise(res => setTimeout(res, 30));
    ok(r.calls.length === 1 && r.calls[0].body.action === 'pair_redeem', 'pair_redeem 한 번');
    ok(r.calls[0].body.code === '123456' && r.calls[0].body.as === 'keyring', '코드·비서 id 를 보낸다');
    ok(r.box.localStorage.getItem('portal_agent_key_keyring') === TK, '받은 열쇠는 브라우저 저장소에만 남는다');
    ok(JSON.stringify(r.calls[0].body).indexOf('portal_server_key') < 0, '마스터 키를 보내지 않는다');
    ok(/열쇠 준비됨/.test(r.els.status.textContent), '화면에 "열쇠 준비됨"');
  }

  console.log('5) 서버 주소는 처음 한 번만 넘기면 저장된다');
  {
    const r = runPage('#as=keyring&u=' + encodeURIComponent(URL0) + '&t=안녕', { ['portal_agent_key_keyring']: TK },
      { ok: true, item: { id: 'Q-2', source: 'keyring', target: 'portal', status: 'DONE' } });
    await new Promise(res => setTimeout(res, 30));
    ok(r.box.localStorage.getItem('portal_server_url') === URL0, '#u 주소를 저장소에 넣는다');
    ok(r.calls.length === 1 && r.calls[0].url === URL0, '저장한 주소로 보낸다');
  }

  console.log('5-2) 보안: #u 에 https:// 외의 주소(javascript:, http:)가 오면 저장하지 않는다');
  {
    const r1 = runPage('#as=keyring&u=' + encodeURIComponent('javascript:alert(1)') + '&t=안녕', { ['portal_agent_key_keyring']: TK }, { ok: true });
    await new Promise(res => setTimeout(res, 20));
    ok(!r1.box.localStorage.getItem('portal_server_url'), 'javascript: 주소는 저장하지 않는다');
    ok(r1.calls.length === 0, '비정상 주소로는 fetch 하지 않는다');
    const r2 = runPage('#as=keyring&u=' + encodeURIComponent('http://evil.example/exec') + '&t=안녕', { ['portal_agent_key_keyring']: TK }, { ok: true });
    await new Promise(res => setTimeout(res, 20));
    ok(!r2.box.localStorage.getItem('portal_server_url'), 'http:// 비암호화 주소는 저장하지 않는다');
  }

  console.log('6) 열쇠가 없으면 보내지 않는다');
  {
    const r = runPage('#as=keyring&t=안녕', { portal_server_url: URL0 }, { ok: true });
    await new Promise(res => setTimeout(res, 30));
    ok(r.calls.length === 0, '열쇠도 코드도 없으면 서버를 부르지 않는다');
    ok(/열쇠 필요/.test(r.els.status.textContent), '"열쇠 필요" 안내');
  }

  console.log('6-2) 포털 키가 있는 기기라도 짝짓기 코드가 오면 비서 열쇠로 바꾼다');
  {
    const r = runPage('#as=keyring&pair=654321&t=안녕', { portal_server_url: URL0, portal_server_key: 'P'.repeat(20) + 'q'.repeat(44) },
      { ok: true, as: 'keyring', token: TK });
    await new Promise(res => setTimeout(res, 30));
    ok(r.calls.length === 2 && r.calls[0].body.action === 'pair_redeem' && r.calls[1].body.action === 'queue_enqueue',
      '짝짓기 → 바로 보내기 순서로 돈다');
    ok(r.calls[1].body.key === TK, '짝짓기 뒤에는 넓은 포털 키가 아니라 비서 열쇠로 보낸다');
    ok(r.box.localStorage.getItem('portal_agent_key_keyring') === TK, '열쇠가 저장된다');
  }

  console.log('6-3) 예전 열쇠가 폐기·만료되면 지우고, 새 코드로 다시 잡는다');
  {
    const r = runPage('#as=keyring&pair=111222', { portal_server_url: URL0, ['portal_agent_key_keyring']: 'kr-' + 'b'.repeat(40) },
      { ok: true, as: 'keyring', token: TK });
    await new Promise(res => setTimeout(res, 30));
    ok(r.calls.length === 1 && r.calls[0].body.action === 'pair_redeem', '코드가 오면 예전 열쇠가 있어도 다시 짝짓기한다');
    ok(r.box.localStorage.getItem('portal_agent_key_keyring') === TK, '새 열쇠로 바뀐다');
    const r2 = runPage('#as=keyring&t=안녕', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK },
      { ok: false, error: 'unauthorized' });
    await new Promise(res => setTimeout(res, 30));
    ok(/unauthorized/.test(r2.els.status.textContent), '폐기된 열쇠는 unauthorized 로 보인다');
    ok(!r2.box.localStorage.getItem('portal_agent_key_keyring'), '그때 저장된 열쇠는 지워진다');
  }

  console.log('6-4) 포털 키(마스터)만 있는 기기라도 발신자 이름표(source)를 실어 보낸다 — 레이 님 말(portal)로 남지 않게');
  {
    const master = 'P'.repeat(20) + 'q'.repeat(44);
    const r = runPage('#as=keyring2&to=portal&t=[키투] 못산템 조사 보고', { portal_server_url: URL0, portal_server_key: master },
      { ok: true, item: { id: 'Q-9', source: 'keyring2', target: 'portal', status: 'DONE' } });
    await new Promise(res => setTimeout(res, 30));
    const b = r.calls[0].body;
    ok(b.key === master, '저장된 포털 키를 쓴다(비서 열쇠가 없는 기기)');
    ok(b.source === 'keyring2' && b.client_id === 'keyring2' && b.payload.source === 'keyring2',
      'source·client_id·payload.source 를 내 이름으로 싣는다');
    ok(b.ui === 'agent-post', '포털 화면이 아니라 비서 발신함임을 밝힌다');
    ok(/^접수 Q-9/.test(r.els.status.textContent), '접수 결과가 화면에 남는다');
  }

  console.log('7) 서버 주소가 없으면 서버를 부르지 않는다');  {
    const r = runPage('#as=keyring&t=안녕', { ['portal_agent_key_keyring']: TK }, { ok: true });
    await new Promise(res => setTimeout(res, 30));
    ok(r.calls.length === 0, '주소가 없으면 fetch 하지 않는다');
    ok(/서버 주소가 없어요/.test(r.els.status.textContent), '"서버 주소가 없어요" 안내');
  }

  console.log('8) 실패는 숨기지 않는다');
  {
    const r = runPage('#as=keyring&t=안녕', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK },
      { ok: false, code: 'scope', error: '이 키로는 할 수 없어요' });
    await new Promise(res => setTimeout(res, 30));
    ok(/scope/.test(r.els.status.textContent), '실패 코드를 화면에 그대로 보여준다');
    ok(/^ERR /.test(r.els.status.attrs['data-result'] || ''), 'data-result 에 ERR');
  }

  console.log('9) 🔧 답장·완료·중간 보고 — #re · #done · #progress (2026-12-03)');
  {
    const r = runPage('#as=keyring&to=pi1&re=Q-20261203-103800-abcd&done=1&t=결과', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK },
      { ok: true, item: { id: 'Q-5', source: 'keyring', target: 'pi1', status: 'PENDING' }, closed: { id: 'Q-20261203-103800-abcd' } });
    await new Promise(res => setTimeout(res, 30));
    const p = r.calls[0].body.payload;
    ok(p.reply_to === 'Q-20261203-103800-abcd' && p.done === true && !p.progress, '#re → reply_to · #done=1 → done:true');
    ok(/원글 Q-20261203-103800-abcd 닫힘/.test(r.els.detail.textContent), '원글이 닫혔다고 화면에 남는다');
    const r2 = runPage('#as=keyring&to=pi1&re=Q-1&progress=1&t=중간', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK },
      { ok: true, item: { id: 'Q-6' }, progress: { id: 'Q-1' } });
    await new Promise(res => setTimeout(res, 30));
    ok(r2.calls[0].body.payload.progress === true && r2.calls[0].body.payload.done === undefined, '#progress=1 → progress:true');
    ok(/아직 열림/.test(r2.els.detail.textContent), '착수·중간 보고면 "아직 열림"이라고 알려준다');
    const r3 = runPage('#as=keyring&to=pi1&t=그냥', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK }, { ok: true, item: { id: 'Q-7' } });
    await new Promise(res => setTimeout(res, 30));
    ok(r3.calls[0].body.payload.reply_to === undefined && r3.calls[0].body.payload.done === undefined, '안 붙이면 예전 그대로');
  }

  console.log('10) 📥 받은편지함 · 👀 반응 — 열쇠는 화면에 안 나온다 (2026-12-03)');
  {
    const r = runPage('#as=keyring&inbox=1', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK },
      { ok: true, count: 1, items: [{ id: 'Q-20261203-103800-abcd', source: 'pi1', target: 'keyring', status: 'PENDING', summary: '[리스크 조사 → @키링] 3/3' }] });
    await new Promise(res => setTimeout(res, 30));
    ok(r.calls.length === 1 && r.calls[0].body.action === 'queue_inbox' && r.calls[0].body.as === 'keyring' && r.calls[0].body.key === TK, '#inbox=1 → 비서 열쇠로 queue_inbox 한 번');
    ok(/^받은편지함 1건/.test(r.els.status.textContent) && /id=Q-20261203-103800-abcd · from=pi1 · to=keyring/.test(r.els.detail.textContent), '할 일을 id·보낸 이·대상과 함께 글로 펼친다');
    ok((r.els.detail.textContent + r.els.status.textContent).indexOf(TK) < 0, '열쇠 글자는 화면에 안 나온다');
    const rref = runPage('#as=keyring&inbox=1', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK },
      { ok: true, count: 1, items: [{ id: 'Q-ref1', source: 'pi1', target: 'all', status: 'DONE', summary: '@전체 공지', ref: true }] });
    await new Promise(res => setTimeout(res, 30));
    ok(/id=Q-ref1 · from=pi1 · to=all · DONE · 참고용/.test(rref.els.detail.textContent), '참고용(ref) 말은 화면에서 "참고용"으로 갈린다');
    const r0 = runPage('#as=keyring&inbox=1', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK }, { ok: true, count: 0, items: [] });
    await new Promise(res => setTimeout(res, 30));
    ok(/할 일 없음/.test(r0.els.detail.textContent), '0건이면 "할 일 없음 — 이번 주기는 끝"');
    const rm = runPage('#as=keyring&inbox=1', { portal_server_url: URL0, portal_server_key: 'P'.repeat(64) }, { ok: true, count: 0, items: [] });
    await new Promise(res => setTimeout(res, 30));
    ok(rm.calls.length === 0, '받은편지함은 마스터 키로는 읽지 않는다(비서 열쇠만)');
    const rx = runPage('#as=keyring&emoji=' + encodeURIComponent('👀') + '&id=Q-20261203-103800-abcd', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK },
      { ok: true, emoji: '👀', effect: '' });
    await new Promise(res => setTimeout(res, 30));
    const b = rx.calls[0] && rx.calls[0].body;
    ok(b && b.action === 'queue_react' && b.emoji === '👀' && b.id === 'Q-20261203-103800-abcd' && b.key === TK, '#emoji=👀&id=… → queue_react');
    ok(/^반응 👀 Q-20261203-103800-abcd/.test(rx.els.status.textContent), '반응 결과가 화면에 남는다');
    const rxn = runPage('#as=keyring&emoji=seen', { portal_server_url: URL0, ['portal_agent_key_keyring']: TK }, { ok: true });
    await new Promise(res => setTimeout(res, 30));
    ok(rxn.calls.length === 0 && /id 가 없어요/.test(rxn.els.status.textContent), 'id 없이 반응하면 부르지 않는다');
  }

  console.log('11) 🔑 kr- 열쇠를 바로 넣기 — #key= (짝짓기 코드 없이, 2026-12-03)');
  {
    const r = runPage('#as=keyring&key=' + TK, { portal_server_url: URL0 }, { ok: true });
    await new Promise(res => setTimeout(res, 30));
    ok(r.box.localStorage.getItem('portal_agent_key_keyring') === TK, '#key 의 열쇠를 이 브라우저에 저장한다');
    ok(r.calls.length === 0 && /열쇠 저장 완료/.test(r.els.status.textContent), '서버를 부르지 않고 "열쇠 저장 완료"');
    ok((r.els.detail.textContent + r.els.status.textContent).indexOf(TK) < 0, '열쇠 글자는 화면에 안 나온다');
    ok(/history\.replaceState\(null, '', location\.pathname \+ '#as=' \+ AS\)/.test(code), '주소창에서 열쇠를 지운다');
    const rb = runPage('#as=keyring&key=abc', { portal_server_url: URL0 }, { ok: true });
    await new Promise(res => setTimeout(res, 30));
    ok(!rb.box.localStorage.getItem('portal_agent_key_keyring'), 'kr- 모양이 아니면 저장하지 않는다');
    const ri = runPage('#as=keyring&key=' + TK + '&inbox=1', { portal_server_url: URL0 }, { ok: true, count: 0, items: [] });
    await new Promise(res => setTimeout(res, 30));
    ok(ri.calls.length === 1 && ri.calls[0].body.action === 'queue_inbox' && ri.calls[0].body.key === TK, '저장하고 바로 받은편지함까지 돈다');
    const rn = runPage('#as=keyring&key=' + TK, {}, { ok: true });
    await new Promise(res => setTimeout(res, 30));
    ok(rn.box.localStorage.getItem('portal_agent_key_keyring') === TK && /서버 주소가 없어요/.test(rn.els.status.textContent), '서버 주소가 없어도 열쇠는 남기고 주소를 달라고 한다');
  }

  console.log(`\n비서 발신함(post.html) 테스트: ${pass}건 통과, ${fail}건 실패`);
  process.exit(fail ? 1 : 0);
})();
