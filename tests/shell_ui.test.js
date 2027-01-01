// 통합 5탭 셸 프로토타입 시험 (2026-12-27 · 포털 오더 1gcy + tx6x + svdh)
//  · 초경량 공통 네비게이션(5탭: 포털·비서실·콘텐츠·스토어·가계부 · CSS+JS 바이트 예산)
//  · 보안 분리(가계부=Cloudflare Workers, 판매자 어드민=admin.plannerbook.kr — 공개 Pages 에 데이터·인증 코드 0)
//  · /room/ PWA(manifest id /room/ · sw.js scope /room/)와 scope·캐시 충돌 없음
//  · 위젯용 민감정보 0건 요약 스냅샷 스키마 예시(shell/status-summary.example.json)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const headOf = (html) => (html.match(/<head>([\s\S]*?)<\/head>/i) || [, ''])[1];
const codeOf = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[ \t])\/\/[^\n]*/g, '$1');   // 주석은 빼고 코드만 본다

console.log('A) 파일·초경량 예산 — 독립 파일이라 기존 페이지 지연 0');
{
  for (const f of ['shell/shell.css', 'shell/shell.js', 'shell/index.html', 'sw.js', 'shell/status-summary.example.json', 'docs/rules/shell.md']) ok(exists(f), `${f} 있음`);
  const css = exists('shell/shell.css') ? read('shell/shell.css') : '';
  const js = exists('shell/shell.js') ? read('shell/shell.js') : '';
  const cssB = Buffer.byteLength(css), jsB = Buffer.byteLength(js), total = cssB + jsB;
  ok(cssB > 0 && cssB <= 2000, `shell.css ${cssB}B (≤ 2,000B)`);
  ok(jsB > 0 && jsB <= 2600, `shell.js ${jsB}B (≤ 2,600B)`);
  ok(total <= 4500, `CSS+JS 합계 ${total}B (예산 4,500B 이하)`);
  ok(!/https?:\/\//.test(css), 'CSS 에 외부 요청(폰트·이미지 URL) 없음');
  ok(!/fetch\(|XMLHttpRequest/.test(js), 'shell.js 는 네트워크 호출을 하지 않는다');
  ok(!/innerHTML/.test(js), 'shell.js 는 innerHTML 을 쓰지 않는다(고정 라벨만 textContent)');
  ok(!/serviceWorker/.test(js), 'shell.js 는 SW 를 등록하지 않는다(셸 페이지에서만)');
  ok(/\.pnav\{[^}]*background:var\(--pnav-bg,#fff\)/.test(css) && /@media\(prefers-color-scheme:dark\)\{\.pnav\{background:var\(--pnav-bg,#0b1220\);border-color:var\(--pnav-line,#253349\)\}\.pnav a\{color:#a3b3c9\}\.pnav a\[aria-current=page\]\{color:#60a5fa\}/.test(css), '다크 셸 밴드는 content-hub 팔레트(#0b1220·#253349·#a3b3c9)에 블루 단일 강조색(#60a5fa)');
  ok(/\/shell\/shell\.css\?v=20261228a/.test(read('index.html')), '포털이 새 셸 CSS 버전(?v=20261228a)을 불러온다');
}

console.log('B) 5탭 — 포털 · 비서실 · 콘텐츠 · 스토어 · 가계부');
{
  const js = read('shell/shell.js');
  const jsCode = codeOf(js);
  const tabs = [...js.matchAll(/\{\s*id:\s*'([a-z]+)',\s*label:\s*'([^']+)',\s*icon:\s*'[^']+',\s*href:\s*'([^']+)'(,\s*ext:\s*true)?\s*\}/g)]
    .map(m => ({ id: m[1], label: m[2], href: m[3], ext: !!m[4] }));
  ok(tabs.length === 5, '탭은 정확히 5개');
  const want = [
    ['portal', '포털', '/'], ['room', '비서실', '/room/'], ['content', '콘텐츠', '/content-hub/'],
    ['store', '스토어', '/smartstore/'], ['gaegyebu', '가계부', 'https://gaegyebu.s2ongrae.workers.dev/']
  ];
  want.forEach(([id, label, href], i) => {
    ok(tabs[i] && tabs[i].id === id && tabs[i].label === label && tabs[i].href === href, `${i + 1}번 탭 ${label} → ${href}`);
  });
  ok(tabs.filter(t => t.ext).length === 1 && tabs[4] && tabs[4].ext === true, '가계부만 외부 탭(ext)');
  ok(/target\s*=\s*'_blank'/.test(js) && /rel\s*=\s*'noopener noreferrer'/.test(js), '외부 탭은 새 탭 + noopener noreferrer');
  const urls = (jsCode.match(/https?:\/\/[^'"]+/g) || []).filter(u => u !== 'http://www.w3.org/2000/svg');
  ok(urls.length === 1 && urls[0] === 'https://gaegyebu.s2ongrae.workers.dev/', 'shell.js 의 외부 주소는 가계부 하나뿐(SVG 네임스페이스 제외)');
  ok(!/plannerbook|admin/.test(jsCode), '판매자 어드민은 5탭에 넣지 않는다(셸 페이지의 분리 링크)');
  ok(/aria-current/.test(js) && /aria-label/.test(js), '현재 탭 표시(aria-current) + 접근성 이름(aria-label)');
  // 매니페스트 shortcuts 와 같은 5탭인지
  const mf = JSON.parse(read('manifest.webmanifest'));
  const scUrls = (mf.shortcuts || []).map(s => s.url);
  for (const u of ['./', './room/', './content-hub/', './smartstore/']) ok(scUrls.includes(u), `manifest shortcuts 에 ${u} 있음`);
  ok(scUrls.includes('https://gaegyebu.s2ongrae.workers.dev/'), 'manifest shortcuts 에 가계부(외부 URL) 있음');
}

console.log('C) 셸 페이지(/shell/) — noindex · 매니페스트 · 보안 분리 링크');
{
  const html = read('shell/index.html'), head = headOf(html);
  ok(/<html\s+lang="ko">/.test(html), 'lang="ko"');
  ok(/<meta[^>]+name="robots"[^>]+content="noindex, nofollow"/.test(head), 'robots noindex, nofollow');
  ok(/<meta[^>]+name="viewport"[^>]+width=device-width/.test(head), 'viewport');
  ok(/<meta[^>]+name="theme-color"[^>]+content="#[0-9A-Fa-f]{6}"/.test(head), 'theme-color');
  ok(/<link[^>]+rel="manifest"[^>]+href="\/manifest\.webmanifest"/.test(head), '루트 통합 manifest 연결');
  ok(/<link[^>]+rel="icon"[^>]+href="\/icons\/icon-192\.png"/.test(head), '탭 아이콘 /icons/icon-192.png');
  ok(/<link[^>]+rel="stylesheet"[^>]+href="\/shell\/shell\.css"/.test(head), 'shell.css 연결');
  ok(/<script\s+src="\/shell\/shell\.js"\s+defer><\/script>/.test(html), 'shell.js defer 연결');
  ok(/navigator\.serviceWorker\.register\('\/sw\.js'\)/.test(html), '이 셸 페이지에서만 /sw.js 등록');
  // 보안 분리 링크 2종: 가계부(Cloudflare Workers) · 판매자 어드민(admin.plannerbook.kr)
  const ext = [...html.matchAll(/<a\b[^>]*href="(https:\/\/[^"]+)"[^>]*>/g)].map(m => ({ url: m[1], tag: m[0] }));
  const gae = ext.find(a => a.url === 'https://gaegyebu.s2ongrae.workers.dev/');
  const adm = ext.find(a => a.url === 'https://admin.plannerbook.kr/');
  ok(!!gae && /target="_blank"/.test(gae.tag) && /rel="noopener noreferrer"/.test(gae.tag), '가계부 링크: 외부 · 새 탭 · noopener noreferrer');
  ok(!!adm && /target="_blank"/.test(adm.tag) && /rel="noopener noreferrer"/.test(adm.tag), '판매자 어드민 링크: 외부 · 새 탭 · noopener noreferrer');
  for (const a of ext) ok(['https://gaegyebu.s2ongrae.workers.dev/', 'https://admin.plannerbook.kr/'].includes(a.url), `외부 링크는 이 둘뿐: ${a.url}`);
  // 공개 Pages 에 데이터·인증 코드 금지
  ok(!/fetch\(|XMLHttpRequest|localStorage|sessionStorage|document\.cookie/.test(html), '셸 페이지에 데이터 호출·저장소·쿠키 코드 없음');
  ok(!/script\.google|AKfycb|workers\.dev\/api|token|password/i.test(html.replace(/gaegyebu\.s2ongrae\.workers\.dev/g, '')), '서버 주소·키·토큰·비밀번호 없음');
  // Pretendard CDN 주소의 @버전 표기는 이메일이 아니다(포털과 같은 글꼴 링크)
  const htmlNoFont = html.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/pretendard@[^"\s]+/g, '');
  ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(htmlNoFont), '이메일 없음');
  ok(!/01[016789]-\d{3,4}-\d{4}/.test(html), '휴대전화 번호 없음');
  // 고객용 prediag 에는 다른 앱 링크를 넣지 않는다
  ok(!/shell\.js|shell\.css/.test(read('prediag/index.html')), 'prediag 에는 셸을 넣지 않는다(고객 화면)');
}

console.log('D) /room/ PWA 와 충돌 점검 — id·scope·SW 캐시 접두사');
{
  const rootMf = JSON.parse(read('manifest.webmanifest'));
  const roomMf = JSON.parse(read('room/manifest.webmanifest'));
  ok(rootMf.id === '/' && rootMf.scope === './' && rootMf.start_url === './', '루트 매니페스트 id / · scope ./ 그대로(기존 설치 앱 정체성 유지)');
  ok(roomMf.id === '/room/' && roomMf.scope === '/room/' && roomMf.start_url === '/room/', '회의실 매니페스트 id·scope·start_url = /room/ 그대로');
  ok(rootMf.id !== roomMf.id, '두 앱 id 가 달라 같은 앱으로 합쳐지지 않는다');
  const sw = read('sw.js'), roomSw = read('room/sw.js');
  const swCode = codeOf(sw), roomSwCode = codeOf(roomSw);
  const allow = (sw.match(/SHELL_ASSETS\s*=\s*\[([\s\S]*?)\]/) || [, ''])[1];
  ok(!/room/.test(allow), '루트 SW 허용 목록에 /room/ 없다');
  ok(/SHELL_VER\s*=\s*'pwa-shell-v\d+'/.test(sw) && /ROOM_VER\s*=\s*'room-v\d+'/.test(roomSw), '캐시 이름 접두사가 서로 다름(pwa-shell-* / room-*)');
  ok(!/room-/.test(swCode) && !/pwa-shell/.test(roomSwCode), '서로의 캐시를 지우지 않는다');
  ok(/scopePath\s*=\s*'\/room\/'/.test(roomSw) && /url\.pathname\.indexOf\(scopePath\) !== 0/.test(roomSw), '회의실 SW 는 /room/ 밖 요청을 건드리지 않는다(그대로)');
  ok(/navigator\.serviceWorker\.register\('sw\.js',\s*\{scope: '\.\/'\}\)/.test(read('room/app.js')), '회의실 SW 등록 scope 는 ./ (= /room/) 그대로');
  ok(/if \(!SHELL_SET\.has\(url\.pathname\)\) return;/.test(swCode), '루트 SW 는 허용 목록 밖(=/room/ 포함) respondWith 안 함');
  ok(/url\.origin !== self\.location\.origin/.test(swCode), '루트 SW 는 외부 origin(가계부·Apps Script)에 개입 안 함');
  ok(/req\.headers\.has\('authorization'\)/.test(swCode), '인증 요청은 캐시 금지');
  ok(!/gaegyebu|script\.google/.test(swCode), 'SW 코드에 가계부·Apps Script 주소 없음');
}

console.log('E) 위젯용 요약 스냅샷 스키마 — 민감정보 0건');
{
  const p = 'shell/status-summary.example.json';
  let doc = null;
  try { doc = JSON.parse(read(p)); } catch (e) { ok(false, 'JSON 으로 읽힘: ' + e.message); }
  if (doc) {
    ok(typeof doc.schema === 'string' && /status-summary/.test(doc.schema), 'schema 이름');
    ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/.test(doc.generated_at), 'generated_at (KST ISO)');
    ok(Array.isArray(doc.tabs) && doc.tabs.length === 5, 'tabs 5개');
    const ids = (doc.tabs || []).map(t => t.id).join(',');
    ok(ids === 'portal,room,content,store,gaegyebu', 'tabs id = 5탭과 같은 순서');
    for (const t of doc.tabs || []) {
      ok(['ok', 'busy', 'warn', 'prep', 'external', 'unknown'].includes(t.state), `tab ${t.id} state 는 정해진 값`);
      ok(t.badge === null || Number.isInteger(t.badge), `tab ${t.id} badge 는 정수 또는 null`);
    }
    ok(doc.counts && Object.values(doc.counts).every(v => Number.isInteger(v) && v >= 0), 'counts 는 음수 아닌 정수만');
    ok(doc.tabs.find(t => t.id === 'gaegyebu').state === 'external', '가계부는 external(데이터·인증 분리, 숫자 없음)');
    // 민감정보 스캔: 키 이름·값 패턴
    const BAD_KEY = /amount|balance|account|email|phone|token|secret|passw|card|rrn|resident|address|cookie|auth|key|name|memo|title/i;
    const badKeys = [], badVals = [];
    (function walk(v, k) {
      if (v && typeof v === 'object') { for (const [kk, vv] of Object.entries(v)) { if (BAD_KEY.test(kk)) badKeys.push(kk); walk(vv, kk); } return; }
      const s = String(v);
      if (/@/.test(s) || /01[016789]-?\d{3,4}-?\d{4}/.test(s) || /\d{3,6}-\d{2,6}-\d{3,7}/.test(s) || /[0-9a-f]{32,64}/i.test(s.replace(/^[0-9a-f-]{36}$/i, ''))) badVals.push(`${k}=${s}`);
    })(doc, '');
    ok(badKeys.length === 0, '민감 키 없음(금액·계좌·이메일·전화·토큰·이름 등): ' + (badKeys.join(',') || '없음'));
    ok(badVals.length === 0, '값에 이메일·전화·계좌·비밀값 패턴 없음: ' + (badVals.join(' / ') || '없음'));
    ok(!/원|₩|원\)/.test(JSON.stringify(doc)), '금액·잔액 없음(숫자는 건수뿐)');
  }
}

console.log('F) 문서 — 규칙·결정 기록');
{
  ok(exists('docs/rules/shell.md'), 'docs/rules/shell.md 있음');
  const doc = read('docs/rules/shell.md');
  ok(/5탭/.test(doc) && /가계부/.test(doc) && /admin\.plannerbook\.kr/.test(doc), '셸 문서에 5탭·가계부·admin 분리 링크');
  ok(/Service Worker/.test(doc) && /정적 셸/.test(doc), 'SW 정적 셸 캐싱 정책');
  ok(/status-summary\.example\.json/.test(doc), '위젯 스냅샷 스키마 설명');
  ok(/\/room\//.test(doc), '/room/ PWA 충돌 점검 결과');
  const pwa = read('docs/rules/pwa.md');
  ok(/2026-12-27/.test(pwa) && /정적 셸/.test(pwa) && /shortcuts/.test(pwa), 'pwa.md 에 2026-12-27 결정 기록');
}

console.log(`\n통합 5탭 셸 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
