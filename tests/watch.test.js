// 갤럭시 워치 전용 대시보드(/watch/) 시험 — 2026-12-27
//  · 초경량(8KB 이하)·외부 요청 0·noindex·원형 안전 여백·큰 터치(52px+)
//  · 5탭 상태 핑(같은 origin 4곳 HEAD, 가계부는 외부 링크만 — fetch 금지)
//  · watch/status.json 비민감 스키마(updated_at·headline·items ≤3)
//  · watch/manifest.webmanifest(피원 워치 · /watch/ · standalone · #000000)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const headOf = (html) => (html.match(/<head>([\s\S]*?)<\/head>/i) || [, ''])[1];

console.log('A) 파일·예산 — 초경량 한 장, 외부 CDN·폰트 0');
let html = '', css = '', js = '';
{
  for (const f of ['watch/index.html', 'watch/status.json', 'watch/manifest.webmanifest', 'docs/rules/watch.md']) ok(exists(f), `${f} 있음`);
  html = exists('watch/index.html') ? read('watch/index.html') : '';
  const bytes = Buffer.byteLength(html);
  ok(bytes > 0 && bytes <= 8192, `watch/index.html ${bytes}B (8KB 이하)`);
  const head = headOf(html);
  ok(/<html\s+lang="ko">/.test(html), 'lang="ko"');
  ok(/<meta[^>]+name="robots"[^>]+content="noindex, nofollow"/.test(head), 'robots noindex, nofollow');
  ok(/<meta[^>]+name="viewport"[^>]+width=device-width/.test(head) && /viewport-fit=cover/.test(head), 'viewport + viewport-fit=cover');
  ok(/<meta[^>]+name="theme-color"[^>]+content="#000000"/.test(head), 'theme-color #000000');
  ok(/<link[^>]+rel="manifest"[^>]+href="manifest\.webmanifest"/.test(head), 'watch/manifest.webmanifest 연결');
  ok(!/https?:\/\/[^"']+\.(css|woff2?|ttf|js)/i.test(html), '외부 CDN·폰트·라이브러리 없음');
  ok(!/<link[^>]+href="https?:\/\//.test(html) && !/<script[^>]+src=/.test(html), '외부 stylesheet·스크립트 없음(인라인 한 장)');
  ok(!/fetch\(['"]https?:/i.test(html), 'fetch 하는 외부 주소 없음');
  const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [, ''])[1];
  js = (html.match(/<script>([\s\S]*?)<\/script>/) || [, ''])[1];
  css = style;
  ok(!/@import|url\(/i.test(css), 'CSS 에 @import·url() 없음');
  ok(!/innerHTML/.test(js), '스크립트에 innerHTML 없음(textContent 만)');
  ok(!/localStorage|sessionStorage|document\.cookie/.test(js), '저장소·쿠키 없음');
  ok(!/serviceWorker/.test(html), '서비스워커 등록 없음(루트 /sw.js 는 /shell/ 전용)');
  ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9-]+/.test(html), '이메일 없음');
  let syntaxOk = true;
  try { new Function(js); } catch (e) { syntaxOk = false; }
  ok(syntaxOk, '인라인 스크립트 문법이 맞다');
}

console.log('B) Wear OS 원형 화면 — AMOLED 검정·안전 여백·큰 글씨·큰 터치');
{
  ok(/background:#000/.test(css) && /color:#fff/.test(css), 'AMOLED 배경 #000 · 흰 글씨');
  ok(/padding:28px 22px/.test(css), '원형 베젤 안전 여백 padding:28px 22px');
  const sizes = [...css.matchAll(/font-size:\s*(\d+)px/g)].map(m => Number(m[1]));
  ok(sizes.length > 0 && sizes.filter(s => s >= 15).length >= 6, '큰 글씨(15~22px+) 여러 곳');
  ok(/min-height:56px/.test(css) && /border-radius:28px/.test(css), '큰 필 버튼(높이 56px ≥ 52px)');
  ok(/\.tabs a\{[^}]*min-height:44px/.test(css), '5탭 줄 터치 높이 44px');
  ok(/id="time"/.test(html) && /id="net"/.test(html) && /id="date"/.test(html), '시계·온라인 배지·날짜 자리');
  ok(/32400000/.test(js), 'KST = UTC+9 고정 계산');
  ok(/setInterval\(tick,1000\)/.test(js), '시계 1초 갱신');
  ok(/navigator\.onLine/.test(js) && /'online'/.test(js) && /'offline'/.test(js), '온라인/오프라인 점');
}

console.log('C) 5탭 상태 핑 — 같은 origin 4곳 HEAD, 가계부는 외부 링크만');
{
  ok(/var PING=\[\['portal','\/'\],\['room','\/room\/'\],\['store','\/smartstore\/'\],\['content','\/content-hub\/'\]\]/.test(js), 'PING 목록 = 포털·비서실·스토어·콘텐츠');
  ok(/method:'HEAD'/.test(js) && /cache:'no-store'/.test(js), 'HEAD + no-store 핑');
  ok(/AbortController/.test(js) && /abort\(\)/.test(js), '핑 타임아웃(AbortController)');
  for (const [href, label] of [['/', '포털'], ['/room/', '비서실'], ['/smartstore/', '스토어'], ['/content-hub/', '콘텐츠']]) {
    ok(new RegExp(`<a href="${href.replace(/\//g, '\\/')}"><i data-k="`).test(html), `${label} 탭 링크 ${href} + 상태 점`);
  }
  ok(!/workers\.dev/.test(js), '가계부(외부 origin)는 스크립트에서 fetch 하지 않는다(CORS 오류 방지)');
  const ext = html.match(/<a href="https:\/\/gaegyebu\.s2ongrae\.workers\.dev\/"[^>]*>/);
  ok(!!ext && /target="_blank"/.test(ext[0]) && /rel="noopener noreferrer"/.test(ext[0]), '가계부 링크: 새 탭 + noopener noreferrer');
  ok(/외부 ↗/.test(html), '가계부는 외부 표시');
}

console.log('D) 오늘 요약 — watch/status.json, 새로고침, 확인 안 됨 처리');
{
  ok(/fetch\('status\.json\?_='/.test(js) && /cache:'no-store'/.test(js), 'status.json 을 no-store 로 읽는다');
  ok(/class="btn" id="reload"/.test(html) && /새로고침/.test(html), '새로고침 큰 버튼');
  ok(/확인 안 됨/.test(js) && /불러오기 실패/.test(js), '실패 시 지어내지 않고 "확인 안 됨"');
  ok(/slice\(0,3\)/.test(js), 'items 최대 3개만 표시');
  ok(/textContent=l/.test(js) && /textContent=v/.test(js), '요약 값은 textContent 로만 넣는다');
  ok(/id="headline"/.test(html) && /id="items"/.test(html) && /id="stamp"/.test(html), 'headline·items·stamp 자리');
  ok(/addEventListener\('click',refresh\)/.test(js), '새로고침 버튼 → refresh()');
  for (const [href, label] of [['/', '포털 열기'], ['/room/', '비서실 열기'], ['/board/', '레이 보드']]) {
    ok(new RegExp(`<a href="${href.replace(/\//g, '\\/')}">${label}</a>`).test(html), `빠른 버튼 ${label} → ${href}`);
  }
}

console.log('E) watch/status.json — 비민감 스키마');
{
  let doc = null;
  try { doc = JSON.parse(read('watch/status.json')); } catch (e) { ok(false, 'JSON 으로 읽힘: ' + e.message); }
  if (doc) {
    ok(/watch\.status/.test(String(doc.schema || '')), 'schema 이름');
    ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/.test(doc.updated_at), 'updated_at (KST ISO)');
    ok(typeof doc.headline === 'string' && doc.headline.trim().length > 0 && doc.headline.length <= 40, 'headline 짧은 문자열');
    ok(Array.isArray(doc.items) && doc.items.length >= 1 && doc.items.length <= 3, 'items 1~3개');
    for (const it of doc.items || []) {
      ok(it && typeof it.label === 'string' && it.label.trim() && it.label.length <= 14, 'item label 짧은 문자열');
      ok(it && typeof it.value === 'string' && it.value.trim() && it.value.length <= 26, 'item value 짧은 문자열');
    }
    const BAD_KEY = /amount|balance|account|email|phone|token|secret|passw|card|rrn|resident|address|cookie|auth|key|name|memo|customer/i;
    const badKeys = [], badVals = [];
    (function walk(v, k) {
      if (v && typeof v === 'object') { for (const [kk, vv] of Object.entries(v)) { if (BAD_KEY.test(kk)) badKeys.push(kk); walk(vv, kk); } return; }
      const s = String(v);
      if (/@/.test(s) || /01[016789]-?\d{3,4}-?\d{4}/.test(s) || /\d{3,6}-\d{2,6}-\d{3,7}/.test(s) || /[0-9a-f]{32,64}/i.test(s)) badVals.push(`${k}=${s}`);
    })(doc, '');
    ok(badKeys.length === 0, '민감 키 없음: ' + (badKeys.join(',') || '없음'));
    ok(badVals.length === 0, '값에 이메일·전화·계좌·비밀값 패턴 없음: ' + (badVals.join(' / ') || '없음'));
    ok(!/원|₩|만원|잔액|계좌/.test(JSON.stringify(doc)), '금액·잔액·계좌 없음');
  }
}

console.log('F) watch/manifest.webmanifest — 피원 워치 단독 앱');
{
  let mf = null;
  try { mf = JSON.parse(read('watch/manifest.webmanifest')); } catch (e) { ok(false, 'JSON 으로 읽힘: ' + e.message); }
  if (mf) {
    ok(mf.name === '피원 워치', 'name = 피원 워치');
    ok(mf.short_name === '피원', 'short_name = 피원');
    ok(mf.start_url === '/watch/', 'start_url = /watch/');
    ok(mf.scope === '/watch/', 'scope = /watch/');
    ok(mf.id === '/watch/', 'id = /watch/');
    ok(mf.display === 'standalone', 'display = standalone');
    ok(mf.background_color === '#000000' && mf.theme_color === '#000000', '배경·테마 #000000');
    ok(Array.isArray(mf.icons) && mf.icons.length > 0 && mf.icons.every(i => fs.existsSync(path.join(ROOT, i.src.replace(/^\//, '')))), '아이콘 파일이 실제로 있음');
    // 루트·회의실 매니페스트는 그대로(무수정 계약)
    const rootMf = JSON.parse(read('manifest.webmanifest'));
    const roomMf = JSON.parse(read('room/manifest.webmanifest'));
    ok(rootMf.id === '/' && rootMf.name === '김성래 포털', '루트 매니페스트 무수정(id / · 김성래 포털)');
    ok(roomMf.id === '/room/' && roomMf.start_url === '/room/', '회의실 매니페스트 무수정');
    ok(rootMf.id !== mf.id && roomMf.id !== mf.id && mf.id !== roomMf.id, '세 앱 id 가 모두 다름');
  }
}

console.log('G) 문서 — 규칙·결정 기록');
{
  const doc = exists('docs/rules/watch.md') ? read('docs/rules/watch.md') : '';
  ok(doc.length > 0, 'docs/rules/watch.md 있음');
  ok(/5탭|상태/.test(doc) && /가계부/.test(doc) && /CORS/.test(doc), '5탭 상태·가계부 CORS 처리 설명');
  ok(/status\.json/.test(doc) && /민감정보/.test(doc), 'status.json 스키마·민감정보 경계');
  ok(/삼성 인터넷/.test(doc), '갤럭시 워치에서 쓰는 법');
  ok(/watch\//.test(read('CLAUDE.md')), 'CLAUDE.md 문서 표에 watch/ 연결');
}

console.log(`\n갤럭시 워치 대시보드 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
