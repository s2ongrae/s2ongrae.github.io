// 홈 화면 앱 아이콘(PWA): 홈 화면에 추가했을 때 앱처럼 열리게 하는 매니페스트·아이콘·head 태그
// - 아이콘 PNG 는 실제 크기(192·512)까지 본다. 2026-12-27 부터 뿌리 sw.js 는 '정적 셸만 캐싱'으로 제한해 둔다
//   (데이터 API·가계부 인증·/room/ 금지, 포털 index.html 에서는 등록하지 않음 — 셸 페이지에서만).
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const head = (html.match(/<head>([\s\S]*?)<\/head>/) || [, ''])[1];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };

// PNG IHDR: 8바이트 시그니처 뒤 4바이트 길이·'IHDR'·width(4)·height(4)
function pngSize(file) {
  const buf = fs.readFileSync(file);
  const sig = '89504e470d0a1a0a';
  if (buf.subarray(0, 8).toString('hex') !== sig) return null;
  if (buf.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

console.log('A) manifest.webmanifest — 김성래 포털, 홈 화면에서 단독 앱으로');
let manifest = null;
{
  const p = path.join(ROOT, 'manifest.webmanifest');
  ok(fs.existsSync(p), 'manifest.webmanifest 파일이 있음');
  try { manifest = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { ok(false, 'JSON 으로 읽힘: ' + e.message); }
  if (manifest) {
    ok(manifest.name === '김성래 포털', 'name = 김성래 포털');
    ok(manifest.short_name === '성래포털', 'short_name = 성래포털 (홈 화면 라벨이 잘리지 않게 짧게)');
    ok(manifest.start_url === './', 'start_url = ./ (사이트 뿌리)');
    ok(manifest.scope === './', 'scope = ./');
    // id 는 설치된 앱의 정체성이다. './' 를 풀면 https://s2ongrae.github.io/ 로 같지만,
    // start_url 을 나중에 건드려도 정체성이 따라 움직이지 않게 뿌리('/')로 못박는다(2026-11-28).
    ok(manifest.id === '/', 'id = / — 정체성을 뿌리로 못박음(설치된 포털 앱과 같은 값)');
    ok(manifest.display === 'standalone', 'display = standalone (주소창 없이)');
    ok(/^#[0-9A-Fa-f]{6}$/.test(manifest.background_color), 'background_color 는 #RRGGBB');
    ok(/^#[0-9A-Fa-f]{6}$/.test(manifest.theme_color), 'theme_color 는 #RRGGBB');
    ok(manifest.lang === 'ko', 'lang = ko');
    // 2026-12-27 통합 5탭 셸 — 홈 화면 아이콘을 길게 누르면 5탭 바로가기(가계부만 외부 origin)
    const sc = Array.isArray(manifest.shortcuts) ? manifest.shortcuts : [];
    ok(sc.length === 5, 'shortcuts 5개 — 포털·비서실·콘텐츠·스토어·가계부');
    const byName = {}; for (const s of sc) byName[s && s.name] = s;
    for (const [name, url] of [['포털', './'], ['비서실', './room/'], ['콘텐츠', './content-hub/'], ['스토어', './smartstore/'], ['가계부', 'https://gaegyebu.s2ongrae.workers.dev/']]) {
      ok(byName[name] && byName[name].url === url, `shortcut ${name} → ${url}`);
    }
    for (const s of sc) {
      ok(s && Array.isArray(s.icons) && s.icons.length > 0 && s.icons.every(i => fs.existsSync(path.join(ROOT, i.src))), `shortcut ${s && s.name} 아이콘 파일이 실제로 있음`);
    }
  }
}

console.log('B) 아이콘 파일 — 192·512 실제 크기와 매니페스트 연결');
{
  const icons = (manifest && manifest.icons) || [];
  ok(icons.length === 2, 'icons 항목 2개(192·512)');
  for (const [want, src] of [[192, 'icons/icon-192.png'], [512, 'icons/icon-512.png']]) {
    const entry = icons.find(i => String(i.sizes).split(/\s+/).includes(`${want}x${want}`));
    ok(!!entry, `${want}px 항목이 있음`);
    if (!entry) continue;
    ok(entry.src === src, `${want}px src = ${src}`);
    ok(entry.type === 'image/png', `${want}px type = image/png`);
    ok(/maskable/.test(entry.purpose || ''), `${want}px purpose 에 maskable (안드로이드가 모양을 잘라도 안전) — 배경이 꽉 차 있고 글자는 가운데`);
    const f = path.join(ROOT, entry.src);
    ok(fs.existsSync(f), `${src} 파일이 있음`);
    if (fs.existsSync(f)) {
      const size = pngSize(f);
      ok(!!size, `${src} 가 진짜 PNG`);
      if (size) ok(size.w === want && size.h === want, `${src} 실제 크기 ${size.w}x${size.h} = ${want}x${want}`);
      ok(fs.statSync(f).size < 200 * 1024, `${src} 크기 ${Math.round(fs.statSync(f).size / 1024)}KB (<200KB)`);
    }
  }
  // 매니페스트에 적은 다른 아이콘도 실제로 있는지
  for (const i of icons) ok(fs.existsSync(path.join(ROOT, i.src)), `매니페스트의 모든 아이콘 경로가 실제 파일: ${i.src}`);
}

console.log('C) index.html head — 매니페스트·아이콘·테마 태그');
{
  ok(/<link[^>]+rel="manifest"[^>]+href="manifest\.webmanifest"/.test(head), 'link rel=manifest');
  ok(/<link[^>]+rel="icon"[^>]+href="icons\/icon-192\.png"/.test(head), 'link rel=icon (탭 아이콘)');
  ok(/<link[^>]+rel="apple-touch-icon"[^>]+href="icons\/icon-192\.png"/.test(head), 'link rel=apple-touch-icon (아이폰 홈 화면)');
  ok(/<meta[^>]+name="theme-color"[^>]+content="#[0-9A-Fa-f]{6}"/.test(head), 'meta theme-color');
  ok(/<meta[^>]+name="mobile-web-app-capable"[^>]+content="yes"/.test(head), 'meta mobile-web-app-capable');
  ok(/<meta[^>]+name="viewport"[^>]+width=device-width/.test(head), 'viewport 는 그대로');
}

console.log('D) 뿌리 Service Worker — 정적 셸만 캐싱(2026-12-27 · 데이터 API·가계부 인증·/room/ 금지)');
{
  ok(!/serviceWorker/.test(html), '포털 index.html 에 serviceWorker 등록 없음(등록은 셸 페이지에서만 — 포털 지연 0)');
  const swPath = path.join(ROOT, 'sw.js');
  ok(fs.existsSync(swPath), '뿌리 sw.js (정적 셸 전용 SW)가 있다');
  ok(!fs.existsSync(path.join(ROOT, 'service-worker.js')), 'service-worker.js 중복 파일 없음');
  const sw = fs.existsSync(swPath) ? fs.readFileSync(swPath, 'utf8') : '';
  const swCode = sw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[ \t])\/\/[^\n]*/g, '$1');   // 주석은 빼고 코드만 본다
  ok(/SHELL_VER\s*=\s*'pwa-shell-v\d+'/.test(sw), '버전 붙은 캐시 이름(pwa-shell-vN) — 배포 때 올려 예전 화면 방지');
  ok(!/\/room\//.test(swCode) && !/gaegyebu|script\.google|workers\.dev|accounts\.google/i.test(swCode), 'SW 코드에 /room/·가계부·Apps Script·구글 로그인 주소가 없다(캐싱·가로채기 대상 아님)');
  ok(/if \(req\.method !== 'GET'\) return;/.test(sw), 'GET 이 아닌 요청(POST 등)은 통과');
  ok(/req\.headers\.has\('authorization'\)/.test(sw), 'Authorization 헤더가 붙은 요청은 캐시하지 않음');
  ok(/url\.origin !== self\.location\.origin/.test(sw), '다른 origin(가계부·Apps Script·CDN)은 손대지 않음');
  ok(/if \(!SHELL_SET\.has\(url\.pathname\)\) return;/.test(sw), '허용 목록(정적 셸) 밖 경로는 respondWith 하지 않음 — 브라우저 기본 네트워크 그대로');
  ok(/cache: 'no-store'/.test(sw), '네트워크 우선(no-store) — 캐시가 예전 화면을 붙잡지 않음');
  const allow = (sw.match(/SHELL_ASSETS\s*=\s*\[([\s\S]*?)\]/) || [, ''])[1];
  const listed = [...allow.matchAll(/'([^']+)'/g)].map(m => m[1]);
  ok(listed.length > 0 && listed.every(u => /^\/(shell\/|manifest\.webmanifest$|icons\/)/.test(u)), '허용 목록은 /shell/·manifest·icons 정적 셸만');
  ok(!listed.some(u => /(room|content-hub|smartstore|prediag|board|status|gaegyebu)/.test(u)), '데이터·업무 화면 경로(/room/·content-hub·smartstore 등)는 허용 목록에 없다');
  for (const u of listed) {
    const rel = u.endsWith('/') ? u.slice(1) + 'index.html' : u.slice(1);
    ok(fs.existsSync(path.join(ROOT, rel)), `캐시하는 정적 셸 파일이 실제로 있음: ${u}`);
  }
  const shellPage = fs.readFileSync(path.join(ROOT, 'shell', 'index.html'), 'utf8');
  ok(/navigator\.serviceWorker\.register\('\/sw\.js'\)/.test(shellPage), '셸 페이지(/shell/)에서만 /sw.js 등록');
  for (const rel of ['index.html', 'room/index.html', 'smartstore/index.html', 'board/index.html', 'prediag/index.html']) {
    ok(!/serviceWorker/.test(fs.readFileSync(path.join(ROOT, rel), 'utf8')), `${rel} 은 뿌리 /sw.js 를 등록하지 않는다`);
  }
}

console.log('E) 회의실 앱(/room/)과의 id·scope 충돌 — 두 앱이 같은 앱으로 취급되지 않는지');
{
  // 같은 origin 에 앱이 둘이면 Chrome 은 manifest 의 id 로 정체성을 가른다.
  //  다만 포털 scope('/')가 /room/ 을 **감싸므로**(중첩 scope) 바깥 앱(포털)이 설치된 폰에서는
  //  안쪽 앱(/room/) 설치 안내가 뜨지 않고 "이미 설치됨 · 포털만 열림"이 된다(web.dev 다중 PWA 문서).
  //  그건 서버·화면 코드로 고칠 수 없는 브라우저 동작이라, 여기서는 **코드 쪽 원인**(id·scope·SW 가로채기)이
  //  없는지만 잠근다. 폰 조치(포털 앱 삭제 → /room/ 설치 → 포털 재설치)는 CLAUDE.md 에 적혀 있다.
  let room = null;
  try { room = JSON.parse(fs.readFileSync(path.join(ROOT, 'room', 'manifest.webmanifest'), 'utf8')); } catch (e) { ok(false, 'room/manifest.webmanifest 를 읽음: ' + e.message); }
  ok(!!room, 'room/manifest.webmanifest 가 있음');
  if (manifest && room) {
    ok(room.id === '/room/', '회의실 앱 id = /room/');
    ok(room.id !== manifest.id, '두 앱의 id 가 다름 — 같은 앱으로 합쳐지지 않음');
    ok(room.start_url === '/room/' && room.scope === '/room/', '회의실 앱 start_url·scope = /room/ (자기 방 안)');
    ok(manifest.scope === './' && !String(manifest.scope).startsWith('/room'), '포털 scope 는 뿌리(./) — /room/ 을 감싼다(중첩. 브라우저 쪽 알려진 한계)');
  }
  const roomSw = fs.existsSync(path.join(ROOT, 'room', 'sw.js')) ? fs.readFileSync(path.join(ROOT, 'room', 'sw.js'), 'utf8') : '';
  ok(/\/room\//.test(roomSw) && /scopePath/.test(roomSw), '회의실 SW 는 자기 scope(/room/) 밖 요청을 건드리지 않는다');
  const rootSw = fs.existsSync(path.join(ROOT, 'sw.js')) ? fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[ \t])\/\/[^\n]*/g, '$1') : '';
  ok(!!rootSw && !/\/room\//.test(rootSw) && !/SHELL_SET\.has[^\n]*room/.test(rootSw), '뿌리 SW 는 /room/ 을 건드리지 않는다 — 회의실 SW(scope /room/)가 그대로 맡는다');
  ok(room.id === '/room/' && room.scope === '/room/' && manifest.id === '/' && manifest.scope === './', '두 매니페스트 id·scope 는 그대로(충돌 없음 — 중첩 scope 는 문서화된 브라우저 한계)');
  ok(/navigator\.serviceWorker\.register\('sw\.js', \{scope: '\.\/'\}\)/.test(fs.readFileSync(path.join(ROOT, 'room', 'app.js'), 'utf8')),
    '회의실 SW 등록 scope 는 ./ (= /room/)');
}

console.log('F) 하위 웹앱 — 스마트스토어·사전진단툴 탭 아이콘 (/icons/icon-192.png)');
{
  ok(fs.existsSync(path.join(ROOT, 'icons', 'icon-192.png')), '/icons/icon-192.png 파일이 뿌리에 있음');
  for (const [label, rel] of [['스마트스토어', 'smartstore/index.html'], ['사전진단툴', 'prediag/index.html']]) {
    const p = path.join(ROOT, rel);
    const h = fs.readFileSync(p, 'utf8');
    const hd = (h.match(/<head>([\s\S]*?)<\/head>/) || [, ''])[1];
    ok(/<link[^>]+rel="icon"[^>]+href="\/icons\/icon-192\.png"/.test(hd), `${label} <head> 에 /icons/icon-192.png 탭 아이콘 링크`);
  }
}

console.log(`\nPWA 홈 화면 아이콘 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(fail ? 1 : 0);
