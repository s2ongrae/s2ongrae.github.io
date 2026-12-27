// 갤럭시 워치 전용 대시보드(/watch/) 시험 — 2026-12-27 · 2026-12-28 v2 타일 리디자인
//  · 초경량(15KB 이하)·외부 요청 0·noindex·원형 안전 여백(padding:20px 24px)·큰 터치(72px 타일)
//  · scroll-snap 2페이지(메인 타일 그리드 / 오늘 요약·빠른 실행)·AMOLED #000·카드 #181C22·에메랄드 #22C55E
//  · 같은 origin 4탭 상태 핑(HEAD, 가계부는 외부 링크만 — fetch 금지)
//  · watch/status.json 비민감 스키마(updated_at·headline·items ≤3) + KPI 파싱(대기/오늘/콘텐츠)
//  · watch/manifest.webmanifest(피원 워치 · /watch/ · standalone · #000000)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const headOf = (html) => (html.match(/<head>([\s\S]*?)<\/head>/i) || [, ''])[1];

console.log('A) 파일·예산 — 초경량 한 장, 외부 CDN·폰트 0 (15KB 이하)');
let html = '', css = '', js = '';
{
  for (const f of ['watch/index.html', 'watch/status.json', 'watch/manifest.webmanifest', 'docs/rules/watch.md']) ok(exists(f), `${f} 있음`);
  html = exists('watch/index.html') ? read('watch/index.html') : '';
  const bytes = Buffer.byteLength(html);
  ok(bytes > 0 && bytes <= 15360, `watch/index.html ${bytes}B (15KB 이하)`);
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

console.log('B) Wear OS 원형 v2 — scroll-snap 2페이지·AMOLED·안전 여백·큰 타일·시계·인디케이터');
{
  ok(/background:#000/.test(css) && /color:#fff/.test(css), 'AMOLED 배경 #000 · 흰 글씨');
  ok(/padding:20px 24px/.test(css), '원형 베젤 안전 여백 padding:20px 24px');
  ok(/scroll-snap-type:y mandatory/.test(css), '세로 scroll-snap-type:y mandatory');
  ok(/scroll-snap-align:start/.test(css) && /scroll-snap-stop:always/.test(css), '페이지 스냅 정지');
  ok(/height:100dvh/.test(css), '페이지 높이 100dvh(원형 화면 한 장)');
  ok((html.match(/<section class="page /g) || []).length === 2, '2페이지(메인 대시보드 + 오늘 요약)');
  ok(/background:#181C22/.test(css), '카드 서피스 #181C22');
  ok(/#222832/.test(css), 'hover/active 서피스 #222832');
  ok(/:active\{[^}]*transform:scale\(\.95\)/.test(css), ':active transform:scale(.95)');
  ok(/grid-template-columns:repeat\(2,1fr\)/.test(css), '2×2 타일 그리드');
  ok(/\.tile\{[^}]*min-height:72px/.test(css) && /\.tile\{[^}]*border-radius:22px/.test(css), '타일 터치 높이 72px · border-radius 22px');
  ok(/\.tile svg\{width:20px;height:20px/.test(css), '타일 아이콘 20px');
  ok(/#22C55E/.test(css) && /#6B7280/.test(css), '상태 도트 에메랄드 #22C55E / 회색 #6B7280');
  ok(/#time\{[^}]*font-size:46px/.test(css) && /font-variant-numeric:tabular-nums/.test(css), '시계 46px bold · tabular-nums');
  const sizes = [...css.matchAll(/font-size:\s*([\d.]+)px/g)].map(m => Number(m[1]));
  ok(sizes.length > 0 && sizes.filter(s => s >= 15).length >= 4, '큰 글씨(15px+) 여러 곳');
  ok(/class="pi"/.test(html) && /aria-label="피원"/.test(html) && /<circle[^>]+fill="#22C55E"/.test(html), '초록 ㄹ 미니 배지 inline SVG');
  ok(/<path d="M7\.2 7h9\.6v4\.4H7\.2v5h9\.6"/.test(html), 'ㄹ 글자 path');
  ok(/id="time"/.test(html) && /id="net"/.test(html) && /id="date"/.test(html) && /id="net-t"/.test(html), '시계·온라인 배지·날짜 자리');
  ok(/32400000/.test(js), 'KST = UTC+9 고정 계산');
  ok(/setInterval\(tick,1000\)/.test(js), '시계 1초 갱신');
  ok(/navigator\.onLine/.test(js) && /'online'/.test(js) && /'offline'/.test(js), '온라인/오프라인 점');
  const p1 = (html.match(/<section class="page p1"[\s\S]*?<\/section>/) || [''])[0];
  const p2 = (html.match(/<section class="page p2"[\s\S]*?<\/section>/) || [''])[0];
  ok(/<div class="dots"[^>]*><i class="on"><\/i><i><\/i><\/div>/.test(p1), '1페이지 인디케이터 ● ○');
  ok(/<div class="dots"[^>]*><i><\/i><i class="on"><\/i><\/div>/.test(p2), '2페이지 인디케이터 ○ ●');
  ok(/@media\(min-height:400px\)/.test(css) && /@media\(min-height:440px\)/.test(css), '416/450px 대응 세로 여백 보정');
}

console.log('C) 4탭 타일 — 같은 origin 4곳 HEAD 핑, 가계부는 외부 링크만');
{
  ok(/var PING=\[\['portal','\/'\],\['room','\/room\/'\],\['store','\/smartstore\/'\],\['content','\/content-hub\/'\]\]/.test(js), 'PING 목록 = 포털·비서실·스토어·콘텐츠');
  ok(/method:'HEAD'/.test(js) && /cache:'no-store'/.test(js), 'HEAD + no-store 핑');
  ok(/AbortController/.test(js) && /abort\(\)/.test(js), '핑 타임아웃(AbortController)');
  for (const [cls, href, label, k] of [
    ['t1', '/', '포털', 'portal'],
    ['t2', '/room/', '비서실', 'room'],
    ['t3', '/smartstore/', '스토어', 'store'],
    ['t4', '/content-hub/', '콘텐츠', 'content'],
  ]) {
    const a = html.match(new RegExp(`<a class="tile ${cls}" href="${href.replace(/\//g, '\\/')}">[\\s\\S]*?<\\/a>`));
    ok(!!a && a[0].includes(`<span>${label}</span>`), `${label} 타일 링크 ${href}`);
    ok(!!a && new RegExp(`<i class="dot" data-k="${k}"></i>`).test(a[0]) && new RegExp(`data-s="${k}"`).test(a[0]), `${label} 타일 상태 도트 + 읽기용 텍스트`);
    ok(!!a && /<svg viewBox="0 0 24 24"/.test(a[0]), `${label} 타일 inline SVG 아이콘`);
  }
  ok(!/workers\.dev/.test(js), '가계부(외부 origin)는 스크립트에서 fetch 하지 않는다(CORS 오류 방지)');
  const ext = html.match(/<a[^>]*href="https:\/\/gaegyebu\.s2ongrae\.workers\.dev\/?"[^>]*>/);
  ok(!!ext && /target="_blank"/.test(ext[0]) && /rel="noopener noreferrer"/.test(ext[0]), '가계부 링크: 새 탭 + noopener noreferrer');
  ok(/가계부/.test(html), '가계부 라벨');
}

console.log('D) 오늘 요약 — KPI 3칸·요약 칩·원형 새로고침·확인 안 됨 처리');
{
  ok(/fetch\('status\.json\?_='/.test(js) && /cache:'no-store'/.test(js), 'status.json 을 no-store 로 읽는다');
  ok(/var KPI=\[\['k-wait','대기'\],\['k-today','오늘'\],\['k-content','콘텐츠'\]\]/.test(js), 'KPI 3칸 = 대기·오늘·콘텐츠');
  for (const id of ['k-wait', 'k-today', 'k-content']) ok(new RegExp(`id="${id}">–<`).test(html), `KPI ${id} 초기값 –`);
  ok(/new RegExp\(key\+'\[\^0-9\]\{0,6\}\(\\\\d\+\)'\)/.test(js), 'headline 숫자 파싱(대기/오늘/콘텐츠)');
  ok(/Array\.isArray\(j\.items\)/.test(js), 'items 보조 파싱(최대 3개 스키마)');
  ok(/id="reload"/.test(html) && /aria-label="새로고침"/.test(html) && /class="refresh"/.test(html), '원형 새로고침 버튼(id=reload · aria-label)');
  ok(/\.refresh\{[^}]*width:60px;height:60px/.test(css) && /border-radius:50%/.test(css), '새로고침 버튼 60px 원형');
  ok(/\.refresh\.spin svg\{animation:spin/.test(css) && /@keyframes spin/.test(css), '회전 SVG 애니메이션');
  ok(/확인 안 됨/.test(js) && /불러오기 실패/.test(js), '실패 시 지어내지 않고 "확인 안 됨"');
  ok(/v===null\?'–':v/.test(js) && /\$\(p\[0\]\)\.textContent='–'/.test(js), 'KPI 실패 시 –');
  ok(/textContent=l/.test(js) === false && /\$\(p\[0\]\)\.textContent=/.test(js), '요약 값은 textContent 로만 넣는다');
  ok(/id="headline"/.test(html) && /id="stamp"/.test(html), 'headline 요약 칩·stamp 자리');
  ok(/addEventListener\('click',refresh\)/.test(js), '새로고침 버튼 → refresh()');
  const board = html.match(/<a class="pill" href="\/board\/"><span>레이 보드<\/span><\/a>/);
  ok(!!board, '빠른 버튼 레이 보드 → /board/');
  ok(/\.pill\{[^}]*height:46px[^}]*border-radius:23px/.test(css), '가로 pill 46px 터치 높이');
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
  ok(/scroll-snap/.test(doc) && /2×2/.test(doc) && /KPI/.test(doc), 'v2 타일 리디자인 기록');
  ok(/watch\//.test(read('CLAUDE.md')), 'CLAUDE.md 문서 표에 watch/ 연결');
}

console.log(`\n갤럭시 워치 대시보드 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
