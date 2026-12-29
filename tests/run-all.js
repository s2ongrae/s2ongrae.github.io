// 모든 테스트 실행: 앱·서버 코드에서 테스트용 조각을 뽑고(.build) 각 테스트를 한국 시간대로 돌려요.
// 사용: npm test   /   node tests/run-all.js merge
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), BUILD = path.join(__dirname, '.build');
fs.mkdirSync(BUILD, { recursive: true });
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const m = html.match(/\/\/ <MEMO_CORE>([\s\S]*?)\/\/ <\/MEMO_CORE>/);
if (!m) { console.error('index.html 에서 // <MEMO_CORE> 표시를 찾지 못했어요 (메모 병합 핵심 코드 경계 표시는 지우면 안 돼요)'); process.exit(1); }
fs.writeFileSync(path.join(BUILD, 'memo_core.js'), m[1]);
fs.copyFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), path.join(BUILD, 'portal_gs.js'));
fs.copyFileSync(path.join(ROOT, 'apps-script', 'GisAuth.gs'), path.join(BUILD, 'gis_auth_gs.js'));   // 🔐 구글 로그인 판정 모듈
const order = ['gis_auth', 'gis_server', 'gis_session', 'gis_ui', 'portal_server', 'drive_reports', 'portal_speed', 'portal_merge', 'portal_integration', 'prediag', 'prediag-underwriting', 'memo-safety', 'pwa', 'room', 'agent_docs', 'board', 'post', 'dates', 'partner_reconcile', 'portfolio', 'changelog'];
const only = process.argv[2]; let failed = 0;
if (!order.includes('seo')) order.push('seo');   // 검색 색인·안내 페이지 테스트 — 다른 PR 이 배열 줄을 고쳐도 안 겹치게 따로 더한다
if (!order.includes('ai_office_tools')) order.push('ai_office_tools');   // 비서실 도구(stalled_guard.py·weekly_loop.py) 시험 — 같은 이유로 배열 줄 밖에서 더한다
if (!order.includes('shell_ui')) order.push('shell_ui');   // 통합 5탭 셸 프로토타입 시험 — 같은 이유로 배열 줄 밖에서 더한다
if (!order.includes('watch')) order.push('watch');   // 갤럭시 워치 대시보드(/watch/) 시험 — 같은 이유로 배열 줄 밖에서 더한다
if (!order.includes('smartstore_vat')) order.push('smartstore_vat');   // 스마트스토어 화면 순익 계산(부가세)
if (!order.includes('skills')) order.push('skills');   // AI 학습·스킬 공유함(/skills/) 시험 — 같은 이유로 배열 줄 밖에서 더한다
if (!order.includes('shop')) order.push('shop');   // @daejeon_daily 상품 링크 허브(/shop/) 시험 — 같은 이유로 배열 줄 밖에서 더한다
for (const name of order) {
  if (only && !name.endsWith(only)) continue;
  const r = spawnSync(process.execPath, [path.join(__dirname, name + '.test.js')], { env: { ...process.env, TZ: 'Asia/Seoul' }, encoding: 'utf8', timeout: 240000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const summary = (out.match(/[^\n]*\d+건 통과, \d+건 실패[^\n]*/g) || []).pop() || '(요약 없음 — 테스트가 중간에 멈춤)';
  const ok = r.status === 0; if (!ok) failed++;
  console.log(`${ok ? '✅' : '❌'} ${name.padEnd(21)} ${summary.trim()}`);
  if (!ok) console.log(out.split('\n').filter(l => /❌|Error|^\s+at /.test(l)).slice(0, 15).map(l => '    ' + l).join('\n'));
}
process.exit(failed ? 1 : 0);
