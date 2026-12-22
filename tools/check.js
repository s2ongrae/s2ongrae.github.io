// 정적 검사: 문법 · 중복 함수 · 정의 안 된 이름(ESLint no-undef) · 죽은 함수 · Code.gs 문법 · 서버 주소/키 하드코딩
// 사용: npm run check   (npm test 는 이 검사를 먼저 돌리고 테스트를 이어서 돌려요)
const fs = require('fs'), path = require('path'), { execFileSync, spawnSync } = require('child_process');
const { ESLint } = require('eslint'); const globals = require('globals');
(async () => {
  const ROOT = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const gsText = fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8');
  const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n;\n');
  const BUILD = path.join(ROOT, 'tests', '.build'); fs.mkdirSync(BUILD, { recursive: true });
  const f = path.join(BUILD, 'app_scripts.js'); fs.writeFileSync(f, js);
  let bad = 0;
  const syn = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  console.log('문법:', syn.status === 0 ? '✅' : '❌ ' + syn.stderr.split('\n').slice(0, 4).join(' ')); if (syn.status !== 0) bad++;
  const names = [...js.matchAll(/^\s*(?:async\s+)?function\s+(\w+)\s*\(/gm)].map(m => m[1]);
  const dup = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
  console.log('중복 함수:', dup.length ? '❌ ' + dup.join(', ') : '✅ 없음'); if (dup.length) bad++;
  const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: {
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser, PDFLib: 'readonly' } },
    rules: { 'no-undef': 'error', 'no-redeclare': 'error', 'no-dupe-keys': 'error' } } });
  const [res] = await eslint.lintText(js, { filePath: f });
  const errs = res.messages.filter(m => m.severity === 2);
  console.log('정의 안 된 이름·중복 선언:', errs.length ? '❌\n  ' + errs.slice(0, 10).map(m => `줄 ${m.line}: ${m.message}`).join('\n  ') : '✅ 없음'); if (errs.length) bad++;
  // 🔐 공용 로그인 도우미(auth-client.js)도 같은 규칙으로 검사한다 — 포털·회의실이 같이 쓰는 파일이라 빠지면 안 된다.
  const sharedPath = path.join(ROOT, 'auth-client.js');
  if (fs.existsSync(sharedPath)) {
    const [sres] = await eslint.lintText(fs.readFileSync(sharedPath, 'utf8'), { filePath: sharedPath });
    const serrs = sres.messages.filter(m => m.severity === 2);
    console.log('정의 안 된 이름(auth-client.js):', serrs.length ? '❌\n  ' + serrs.slice(0, 8).map(m => `줄 ${m.line}: ${m.message}`).join('\n  ') : '✅ 없음');
    if (serrs.length) bad++;
  }
  // 📡 현황판 화면 코드(2026-12-15)
  const boardPath = path.join(ROOT, 'board', 'app.js');
  const [bres] = await eslint.lintText(fs.readFileSync(boardPath, 'utf8'), { filePath: boardPath });
  const berrs = bres.messages.filter(m => m.severity === 2);
  console.log('정의 안 된 이름(board/app.js):', berrs.length ? '❌\n  ' + berrs.slice(0, 8).map(m => `줄 ${m.line}: ${m.message}`).join('\n  ') : '✅ 없음');
  if (berrs.length) bad++;
  const dead = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, 'deadcode.js'), path.join(ROOT, 'index.html')], { encoding: 'utf8' }));
  console.log('죽은 함수:', dead.length ? '⚠️ ' + dead.join(', ') + ' (끊긴 기능인지 먼저 확인)' : '✅ 없음');
  // 서버 코드(apps-script/*.gs) 문법 — 2026-12-01 추가: GisAuth.gs 처럼 파일이 늘어도 같이 본다.
  const gsDir = path.join(ROOT, 'apps-script');
  const gsFiles = fs.readdirSync(gsDir).filter(n => n.endsWith('.gs')).sort();
  let gsBad = [];
  for (const name of gsFiles) {
    const tmp = path.join(BUILD, 'check_' + name.replace(/\.gs$/, '') + '.js');
    fs.writeFileSync(tmp, fs.readFileSync(path.join(gsDir, name), 'utf8'));
    const g = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
    if (g.status !== 0) { gsBad.push(name + ' ' + g.stderr.split('\n').slice(0, 2).join(' ')); bad++; }
  }
  console.log('서버 코드 문법(' + gsFiles.join('·') + '):', gsBad.length ? '❌ ' + gsBad.join(' / ') : '✅');
  const gsAll = gsFiles.map(n => fs.readFileSync(path.join(gsDir, n), 'utf8')).join('\n');
  const leak = /AKfycb[0-9A-Za-z_-]{20,}|AIza[0-9A-Za-z_-]{20,}/.test(html + gsAll);
  console.log('서버 주소·API 키 하드코딩(공개 저장소):', leak ? '❌ 있음' : '✅ 없음'); if (leak) bad++;
  process.exit(bad ? 1 : 0);
})();
