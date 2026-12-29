// 비서실 도구(tools/ai-office/stalled_guard.py · weekly_loop.py) 시험 — 2026-12-26
//  실물 스크립트(pi1, 2026-12-26 비서실 구조 개선 ②③)의 실제 CLI 계약을 고정한다.
//   · stalled_guard.py — queue_brief 스냅샷(최상위 agents[])을 읽어 stalled 60분+ 레인 차단·활성 백업 풀 우회 판정(읽기 전용)
//     종료 코드 report: 0 없음 / 2 차단→우회 / 3 HOLD / 1 오류 · decide: 0 ALLOW / 2 REROUTE / 3 HOLD / 1 오류·UNKNOWN
//   · weekly_loop.py — 게이트(--check·--state) 없음. --week(기본 지난주 월~일)로 주간 리포트 md 초안만 만든다. 0 성공 / 1 오류
//  두 스크립트 모두 Python 3 표준 라이브러리만 쓴다(외부 패키지·네트워크 없음).
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const GUARD = path.join(ROOT, 'tools', 'ai-office', 'stalled_guard.py');
const WEEKLY = path.join(ROOT, 'tools', 'ai-office', 'weekly_loop.py');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log('  ❌ ' + name); } }
function eq(actual, expected, name) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass++; } else { fail++; console.log(`  ❌ ${name}\n     실제: ${a}\n     기대: ${e}`); }
}

const PY = ['python3', 'python'].find(cmd => { try { return spawnSync(cmd, ['--version'], { encoding: 'utf8' }).status === 0; } catch (_) { return false; } });
if (!PY) { console.log('❌ ai_office_tools: python3/python 인터프리터가 없어 시험할 수 없어요'); process.exit(1); }
function run(script, args) {
  const r = spawnSync(PY, [script, ...args], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8', TZ: 'Asia/Seoul' }, timeout: 60000 });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-office-'));
const writeTmp = (name, content) => { const p = path.join(tmp, name); fs.writeFileSync(p, content); return p; };
const readTmp = (name) => fs.readFileSync(path.join(tmp, name), 'utf8');

// ─────────────────────────────────────────────────────────────
// 1) 문법 · 정적 계약 (읽기 전용: 네트워크·포털 쓰기 없음)
// ─────────────────────────────────────────────────────────────
ok(fs.existsSync(GUARD) && fs.existsSync(WEEKLY), '두 스크립트가 tools/ai-office 에 있다');
eq(run(GUARD, ['--help']).code, 0, 'stalled_guard.py --help 동작');
eq(run(WEEKLY, ['--help']).code, 0, 'weekly_loop.py --help 동작');
{
  const pycache = path.join(tmp, 'pycache');
  const comp = spawnSync(PY, ['-m', 'py_compile', GUARD, WEEKLY], { encoding: 'utf8', env: { ...process.env, PYTHONPYCACHEPREFIX: pycache } });
  ok(comp.status === 0, 'py_compile 문법 통과 ' + (comp.stderr || '').slice(0, 120));
  ok(!fs.existsSync(path.join(ROOT, 'tools', 'ai-office', '__pycache__')), 'py_compile 이 저장소에 __pycache__ 를 남기지 않는다');
}
{
  const g = fs.readFileSync(GUARD, 'utf8'), w = fs.readFileSync(WEEKLY, 'utf8');
  ok(!/^\s*(import|from)\s+(urllib|requests|http|socket|subprocess)\b/m.test(g), 'stalled_guard.py 는 네트워크·외부 프로세스 모듈을 쓰지 않는다');
  ok(!/^\s*(import|from)\s+(urllib|requests|http|socket|subprocess)\b/m.test(w), 'weekly_loop.py 는 네트워크·외부 프로세스 모듈을 쓰지 않는다');
  ok(!/^\s*import\s+openpyxl|^\s*from\s+pandas|^\s*import\s+requests/m.test(g + w), '외부 패키지 의존 없음(표준 라이브러리만)');
}

// ─────────────────────────────────────────────────────────────
// 2) stalled_guard.py — queue_brief 스냅샷(report)
// ─────────────────────────────────────────────────────────────
const SAMPLE = {
  ok: true, at: '2026-12-26T17:07:00+09:00', agents: [
    { id: 'pi1', name: '피원', load: 0, wake: false, last_check_at: '2026-12-26T17:05:00+09:00', stalled: null, warn: null, backup: '', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'pi2', name: '피투', load: 2, wake: false, last_check_at: '2026-12-26T17:10:00+09:00', stalled: null, warn: null, backup: '', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'cue', name: '큐', load: 1, wake: false, last_check_at: '2026-12-26T17:00:00+09:00', stalled: null, warn: null, backup: '', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'cue2', name: '큐투', load: 3, wake: false, last_check_at: '2026-12-26T17:00:00+09:00', stalled: null, warn: null, backup: '', out: false, late: 0, late_min: 90, server_blocked: 0 },
    { id: 'vooy', name: '부이', load: 0, wake: false, last_check_at: '2026-12-26T00:00:00+09:00', stalled: { reason: 'no_check', min: 700, id: 'Q-1-y5ly', text: '12시간째 확인 없음' }, warn: null, backup: 'cue2', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'vooy2', name: '뷔투', load: 2, wake: false, last_check_at: '2026-12-25T20:00:00+09:00', stalled: { reason: 'no_check', min: 1281, id: 'Q-20261225-181225-vxpl', text: '21시간째 받은편지함 확인 없음 · 안 읽은 말 2건' }, warn: null, backup: 'cue2', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'keyring', name: '키링', load: 0, wake: false, last_check_at: '2026-12-26T17:05:00+09:00', stalled: null, warn: null, backup: '', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'muse', name: '뮤원', load: 1, wake: false, last_check_at: '2026-12-26T17:09:00+09:00', stalled: { reason: 'undelivered', min: 1367, id: 'Q-20261225-182503-lcbw', text: '23시간째 아무도 안 가져간 말 · 미전달 1건' }, warn: null, backup: 'muse2', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'muse2', name: '뮤투', load: 6, wake: false, last_check_at: '2026-12-26T17:11:00+09:00', stalled: null, warn: null, backup: '', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'gemini_agent', name: '안티', load: 2, wake: false, last_check_at: '2026-12-21T00:00:00+09:00', stalled: { reason: 'no_check', min: 8679, id: 'Q-20261226-004946-x0rx', text: '145시간째 받은편지함 확인 없음 · 안 읽은 말 2건' }, warn: null, backup: 'keyring', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'gemini2', name: '제미니', load: 2, wake: false, last_check_at: '2026-12-26T17:08:00+09:00', stalled: null, warn: null, backup: '', out: false, late: 0, late_min: 0, server_blocked: 0 },
    { id: 'claude_duet', name: '듀엣', load: 5, wake: false, last_check_at: '2026-12-24T17:00:00+09:00', stalled: null, warn: null, backup: '', out: false, late: 0, late_min: 0, server_blocked: 0 }
  ]
};
const SCAN = writeTmp('scan_sample_brief.json', JSON.stringify(SAMPLE));
const NOW = '2026-12-26T17:20:00+09:00';
{
  const r = run(GUARD, ['--scan', SCAN, '--now', NOW, '--json']);
  eq(r.code, 2, 'report: 차단 레인이 모두 우회되면 종료 코드 2');
  let rep = {};
  try { rep = JSON.parse(r.out); } catch (_) { /* 아래 ok가 잡는다 */ }
  ok(rep.ok === true, 'report JSON ok:true');
  eq(rep.summary, { agents: 12, blocked: 4, rerouted: 4, holds: 0, advisory_late: 1 }, 'summary(차단 4 · 우회 4 · 보류 0 · advisory 1)');
  eq(rep.threshold_min, 60, '기본 기준 60분');
  eq(rep.pool, ['pi2', 'muse', 'keyring', 'gemini2'], '기본 활성 백업 풀');
  eq(rep.scan_age_min, 13.0, '스캔 경과 13분');
  eq(rep.scan_stale, false, '스캔 13분 → stale 아님');
  eq(rep.routing.map(x => x.from), ['gemini_agent', 'muse', 'vooy2', 'vooy'], 'routing 정렬: stalled_min 내림차순');
  eq(rep.routing.map(x => x.to), ['keyring', 'keyring', 'pi2', 'keyring'], 'R3: load+넘긴 수 최소 → 풀 순서(키링 3 · 피투 1)');
  eq(rep.routing.map(x => x.action), ['REROUTE', 'REROUTE', 'REROUTE', 'REROUTE'], '모두 REROUTE');
  ok(/활성 풀 밖/.test(rep.routing[1].note), 'R4: muse 지정 백업 muse2(풀 밖)는 기본 미사용');
  ok(/활성 풀 밖/.test(rep.routing[2].note), 'R4: vooy2 지정 백업 cue2(풀 밖)는 기본 미사용');
  eq(rep.pool_health.find(p => p.id === 'muse').usable, false, 'pool_health: muse(차단)는 사용 불가');
  eq(rep.pool_health.find(p => p.id === 'keyring').usable, true, 'pool_health: keyring 사용 가능');
  eq(rep.pool_health.map(p => [p.id, p.effective_load_after_routing]), [['pi2', 3.0], ['muse', 1.0], ['keyring', 3.0], ['gemini2', 2.0]], '우회 반영 effective load');
  eq(rep.advisory.map(a => [a.id, a.late_min]), [['cue2', 90]], 'R6: stalled 아닌 late 90분은 advisory만');
  eq(rep.exit_code, 2, 'JSON exit_code == 종료 코드');
  ok(!('version' in rep), '실물 출력에 version 키 없음');
  ok(!('decisions' in rep), '오더별 decisions 배열은 없다(레인별 routing 표)');
}
{
  const r = run(GUARD, ['--scan', SCAN, '--now', NOW]);
  ok(r.code === 2 && r.out.includes('차단 4 · 우회 4 · 보류 0 · 참고(late) 1'), '텍스트 report 요약 줄');
  ok(r.out.includes('차단 → 우회') && r.out.includes('→ keyring'), '텍스트 report 라우팅 표시');
}
{
  const r = run(GUARD, ['--scan', SCAN, '--now', NOW, '--json', '--allow-own-backup']);
  const rep = JSON.parse(r.out);
  eq(rep.routing.find(x => x.from === 'muse').to, 'muse2', '--allow-own-backup: muse→muse2 허용');
  eq(rep.routing.find(x => x.from === 'vooy2').to, 'cue2', '--allow-own-backup: vooy2→cue2 허용');
}
{
  const r = run(GUARD, ['--scan', SCAN, '--now', NOW, '--json', '--min-minutes', '99999']);
  eq(r.code, 0, '차단 레인 없으면 종료 코드 0');
  const rep = JSON.parse(r.out);
  eq(rep.summary.blocked, 0, 'min-minutes 99999 → 차단 0');
  eq(rep.routing, [], 'routing 비어 있음');
}
{
  const r = run(GUARD, ['--scan', SCAN, '--now', '2026-12-26T21:00:00+09:00', '--json']);
  const rep = JSON.parse(r.out);
  eq(rep.scan_age_min, 233.0, '21:00 기준 스캔 경과 233분');
  eq(rep.scan_stale, true, 'R7: 180분 초과면 scan_stale 경고');
}
// HOLD: 활성 풀에 가용 백업이 없을 때 → 종료 코드 3
const HOLD_SCAN = writeTmp('scan_hold_brief.json', JSON.stringify({
  ok: true, at: '2026-12-26T17:07:00+09:00', agents: [
    { id: 'vooy', name: '부이', load: 0, last_check_at: '2026-12-26T00:00:00+09:00', stalled: { reason: 'no_check', min: 700, id: 'Q-1', text: 't' }, backup: 'cue2', out: false, late_min: 0, server_blocked: 0 },
    { id: 'pi2', name: '피투', load: 0, stalled: null, out: true, late_min: 0, server_blocked: 0 },
    { id: 'muse', name: '뮤원', load: 0, stalled: { reason: 'undelivered', min: 100, id: 'Q-2', text: 't' }, out: false, late_min: 0, server_blocked: 0 },
    { id: 'keyring', name: '키링', load: 0, stalled: null, out: false, late_min: 0, server_blocked: 2 },
    { id: 'gemini2', name: '제미니', load: 0, stalled: { reason: 'no_check', min: 65, id: 'Q-3', text: 't' }, out: false, late_min: 0, server_blocked: 0 }
  ]
}));
{
  const r = run(GUARD, ['--scan', HOLD_SCAN, '--now', NOW, '--json']);
  eq(r.code, 3, 'R5: HOLD 있으면 종료 코드 3');
  const rep = JSON.parse(r.out);
  eq(rep.routing.map(x => [x.from, x.action, x.to]), [['vooy', 'HOLD', null], ['muse', 'HOLD', null], ['gemini2', 'HOLD', null]], '가용 백업 없으면 모두 HOLD·to 없음');
  eq(rep.summary.holds, 3, 'summary.holds 3');
}
// 입력 오류
{
  const bad = writeTmp('scan_bad.json', JSON.stringify({ team: [] }));
  const r = run(GUARD, ['--scan', bad, '--json']);
  ok(r.code === 1 && /ERROR/.test(r.err), 'agents 키가 없으면 종료 코드 1 + stderr ERROR');
  const r2 = run(GUARD, ['--scan', path.join(tmp, 'nope.json'), '--json']);
  ok(r2.code === 1, '없는 파일 → 종료 코드 1');
  const r3 = run(GUARD, ['report', '--scan', SCAN]);
  ok(r3.code === 2 && /invalid choice/.test(r3.err), 'report 서브커맨드는 없다(기본 실행이 report — 문서 머리말과 다른 실물 계약)');
}

// ─────────────────────────────────────────────────────────────
// 3) stalled_guard.py decide <agent>
// ─────────────────────────────────────────────────────────────
{
  const r = run(GUARD, ['decide', 'pi2', '--scan', SCAN, '--now', NOW, '--json']);
  eq(r.code, 0, 'decide pi2(정상) → 종료 코드 0');
  const d = JSON.parse(r.out);
  eq([d.action, d.allow], ['ALLOW', true], 'decide pi2 → ALLOW');
}
{
  const r = run(GUARD, ['decide', 'muse', '--scan', SCAN, '--now', NOW, '--json']);
  eq(r.code, 2, 'decide muse(차단) → 종료 코드 2');
  const d = JSON.parse(r.out);
  eq([d.action, d.allow, d.reroute_to], ['REROUTE', false, 'keyring'], 'decide muse → REROUTE keyring');
  // 하위 명령 뒤 옵션 대신 앞에 둔 옵션도 같은 결과
  const r2 = run(GUARD, ['--scan', SCAN, '--now', NOW, '--json', 'decide', 'muse']);
  eq(r2.code, 2, '옵션을 decide 앞에 둬도 동작');
  eq(JSON.parse(r2.out).reroute_to, 'keyring', '옵션 위치 무관 같은 결과');
}
{
  const r = run(GUARD, ['decide', 'vooy', '--scan', HOLD_SCAN, '--now', NOW, '--json']);
  eq(r.code, 3, 'decide vooy(HOLD) → 종료 코드 3');
  eq(JSON.parse(r.out).action, 'HOLD', 'decide → HOLD');
  const r2 = run(GUARD, ['decide', 'pi2', '--scan', HOLD_SCAN, '--now', NOW, '--json']);
  eq(r2.code, 0, 'out 인 비서도 stalled 아님 → ALLOW');
  ok(/out/.test(JSON.parse(r2.out).reason), 'out 비서는 reason에 확인 필요 메모');
  const r3 = run(GUARD, ['decide', 'nobody', '--scan', SCAN, '--now', NOW, '--json']);
  ok(r3.code === 1 && JSON.parse(r3.out).action === 'UNKNOWN', '명부에 없는 id → 종료 코드 1 · UNKNOWN');
}

// 브리지 비서(버드) — 버드 앞 말은 다리(제미니)가 대신 받는다. 버드가 멈췄다는 건 제미니가 못 받고 있다는 뜻이라
//  제미니에게 새 오더를 넘기면 같은 자리에 다시 쌓인다(서버 qqBackupOf_ 와 같은 규칙)
{
  const lane = (id, load, stalled) => ({ id, name: id, load, stalled: stalled || null, backup: '', out: false, late_min: 0, server_blocked: 0 });
  const stop = { reason: 'undelivered', min: 130, id: 'Q-1', text: 't' };
  const scan = (name, agents) => writeTmp(name, JSON.stringify({ ok: true, at: '2026-12-26T17:07:00+09:00', agents }));
  const BIRD = scan('scan_bird.json', [lane('bird', 2, stop), lane('cue', 0, stop), lane('pi2', 5), lane('gemini2', 0)]);
  const route = (id, file) => { const r = run(GUARD, ['decide', id, '--scan', file, '--now', NOW, '--json']); return [r.code, JSON.parse(r.out).reroute_to || null]; };
  eq(route('bird', BIRD), [2, 'pi2'], '버드가 멈추면 다리인 제미니가 한가해도 다른 비서에게 넘긴다');
  eq(route('cue', BIRD), [2, 'gemini2'], '다른 비서가 멈추면 제미니도 그대로 후보');
  const ONLY = scan('scan_bird_only.json', [lane('bird', 2, stop), lane('gemini2', 0)]);
  eq(route('bird', ONLY), [3, null], '남은 후보가 다리뿐이면 보류(HOLD)');
  const own = lane('bird', 2, stop); own.backup = 'gemini2';
  eq(route('bird', scan('scan_bird_own.json', [own, lane('pi2', 5), lane('gemini2', 0)])), [2, 'pi2'], '지정 백업이 다리로 적혀 있어도 쓰지 않는다');
  // 도구 안의 브리지 표가 명단 정본과 어긋나지 않게
  const want = {}; JSON.parse(fs.readFileSync(path.join(ROOT, 'agents.json'), 'utf8')).agents.forEach(a => { if (a.bridge) want[a.id] = a.bridge; });
  const m = fs.readFileSync(GUARD, 'utf8').match(/^BRIDGES = (\{.*\})/m);
  eq(m ? JSON.parse(m[1]) : null, want, 'BRIDGES 가 agents.json 의 bridge 와 같다');
}

// ─────────────────────────────────────────────────────────────
// 4) weekly_loop.py — 게이트 없음 · 주간 리포트 초안
// ─────────────────────────────────────────────────────────────
{
  const r = run(WEEKLY, ['--check']);
  ok(r.code !== 0, 'weekly_loop.py 에 --check 게이트 모드가 없다(실물은 리포트 생성기)');
  const r2 = run(WEEKLY, ['--run']);
  ok(r2.code !== 0, 'weekly_loop.py 에 --run 모드가 없다');
}
{
  const out = path.join(tmp, 'demo_week.md');
  const r = run(WEEKLY, ['--demo', '--out', out]);
  eq(r.code, 0, '--demo → 종료 코드 0');
  ok(fs.existsSync(out), '--demo --out 파일 생성');
  const md = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  ok(md.includes('# 주간 성과 → 다음 주 기획 루프 · 2026-12-21 ~ 2026-12-27'), '리포트 제목·기간');
  ok(md.includes('샘플 데이터로 만든 형식 검증용'), '샘플 데이터 표기');
  ok(md.includes('**복제 후보(상위 20%)**: 플래너북 고퀄 릴스(샘플)'), '상위 20% 판정');
  ok(md.includes('**컷 검토(하위 20%)**: 쿠팡 쇼핑 숏폼(샘플)'), '하위 20% 판정');
  ok(/\[OK\] report written:/.test(r.out), '--out 쓰면 [OK] 안내');
}

// 실제 입력 파일 모양(분석 rows · 유입 · 쿠팡 CSV · 포맷 매핑)
const ANALYTICS = writeTmp('analytics.json', JSON.stringify({
  rows: [
    { source: 'instagram', channel: 'reels', content_id: 'c1', external_id: 'S1', collected_date: '2026-12-22', views: 1000, likes: 40, comments: 2, shares: 4, saves: 10, score: 80, revenue_krw: 0, revenue_source: '' },
    { source: 'instagram', channel: 'reels', content_id: 'c2', external_id: 'S2', collected_date: '2026-12-24', views: 5, likes: 0, comments: 0, shares: 0, saves: 0, score: 1, revenue_krw: 0, revenue_source: '' },
    { source: 'instagram', channel: 'reels', content_id: 'c2', external_id: 'S2', collected_date: '2026-12-26', views: 3000, likes: 100, comments: 5, shares: 10, saves: 30, score: 90, revenue_krw: 0, revenue_source: '' },
    { source: 'youtube', channel: 'shorts', content_id: 'c4', external_id: 'Y1', collected_date: '2026-12-23', views: 500, likes: 10, comments: 1, shares: 1, saves: 0, score: 40, revenue_krw: 1000, revenue_source: 'estimated' },
    { source: 'youtube', channel: 'shorts', content_id: 'c5', external_id: 'Y2', collected_date: '2026-12-24', views: 700, likes: 12, comments: 1, shares: 2, saves: 0, score: 30, revenue_krw: 0, revenue_source: 'ypp' },
    { source: 'youtube', channel: 'shorts', content_id: 'c3', external_id: 'Y0', collected_date: '2026-12-15', views: 99999, likes: 9999, comments: 99, shares: 99, saves: 99, score: 99, revenue_krw: 0, revenue_source: '' }
  ]
}));
const FUNNEL = writeTmp('funnel.json', JSON.stringify({
  go_clicks: { total: 37, by_source: { reels: 20, shorts: 12, blog: 5 } }, signups: 2, signup_rate_pct: '확인 안 됨',
  milestones: { ms_sample_start: 2, ms_first_customer: 1, ms_first_contract: 0 },
  inquiries: { support_mail: 1, instagram_dm: 0, threads: 0, other: 0 }
}));
const COUPANG = writeTmp('coupang.csv', 'date,item,channel,clicks,orders,commission_krw\n2026-12-22,A,instagram,12,1,320\n2026-12-24,B,youtube,9,0,0\n');
const FORMATS = writeTmp('formats.json', JSON.stringify({ c1: '릴스', c2: '릴스', c4: '쇼츠', c5: '쇼츠', c3: '쇼츠' }));
{
  const out = path.join(tmp, 'week_2026-12-27.md');
  const r = run(WEEKLY, ['--week', '2026-12-21:2026-12-27', '--analytics', ANALYTICS, '--funnel', FUNNEL, '--coupang', COUPANG, '--formats', FORMATS, '--out', out]);
  eq(r.code, 0, '실제 입력 4종 → 종료 코드 0');
  const md = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  ok(md.includes('| 릴스 | 2 | 4,000 | 2,000 |'), '릴스: 같은 external_id 는 기간 안 마지막 수집 행만(5 → 3000) → 합 4,000 · 중위 2,000');
  ok(md.includes('| 쇼츠 | 2 | 1,200 | 600 |'), '쇼츠: 기간 밖(12-15) 99,999 행은 제외 → 합 1,200');
  ok(!md.includes('99,999'), '기간 밖 행이 리포트에 안 들어간다');
  ok(md.includes('| 릴스 | 2 | 4,000 | 2,000 | 5.22% | 40 | 14 | 85.0 | 0 | 복제 후보 |'), '릴스 판정=복제 후보 · 수익 0(revenue_source 없음)');
  ok(md.includes('| 쇼츠 | 2 | 1,200 | 600 | 2.27% | 0 | 3 | 35.0 | 0 | 컷 검토 |'), '쇼츠 판정=컷 검토 · ypp 수익 0 · estimated 1000은 수익 제외');
  ok(md.includes('| `/go/` 클릭 합 | 37 |'), '플래너북 유입: /go/ 클릭 합 37');
  ok(md.includes('| 출처별 클릭 | reels 20, shorts 12, blog 5 |'), '출처별 클릭');
  ok(md.includes('| **합계** | **21** | **1** | **320** |'), '쿠팡 파트너스 합계 21/1/320');
  ok(!md.includes('연결 안 됨'), '입력이 다 있으면 연결 안 됨 없음');
}
{
  const r = run(WEEKLY, ['--week', '2026-12-21:2026-12-27', '--analytics', ANALYTICS, '--formats', FORMATS, '--min-posts', '3']);
  eq(r.code, 0, '--out 없이 표준출력 → 종료 코드 0');
  ok(r.out.includes('| 릴스 | 2 | 4,000 | 2,000 |') && r.out.includes('표본 부족(<3)'), '표준출력 출력 · min-posts 3 → 표본 부족');
  ok(r.out.includes('없음(판정 가능 포맷 부족)'), '판정 가능 포맷 없으면 복제 후보 없음');
  ok(r.out.includes('플래너북 유입 입력 없음: 연결 안 됨') && r.out.includes('쿠팡 파트너스 입력 없음: 연결 안 됨'), '안 준 입력은 연결 안 됨으로 표시');
}
{
  const r = run(WEEKLY, ['--week', '2026-12-21:2026-12-27']);
  eq(r.code, 0, '입력 없이도 종료 코드 0');
  ok(r.out.startsWith('# 주간 성과 → 다음 주 기획 루프 · 2026-12-21 ~ 2026-12-27'), '입력 없이 제목');
  ok(r.out.includes('자동 수집 성과 데이터: 연결 안 됨'), '분석 입력 없음 → 연결 안 됨');
}
{
  const r = run(WEEKLY, ['--week', '2026-12-21:2026-12-27', '--analytics', path.join(tmp, 'missing.json')]);
  ok(r.code === 1 && /ERROR/.test(r.err), '없는 입력 파일 → 종료 코드 1 + stderr ERROR');
  const r2 = run(WEEKLY, ['--week', 'badweek']);
  ok(r2.code === 1, '잘못된 --week → 종료 코드 1');
}

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 정리 실패는 무시 */ }
console.log(fail ? `❌ ai_office_tools: ${pass}건 통과, ${fail}건 실패` : `✅ ai_office_tools: ${pass}건 통과, 0건 실패`);
process.exit(fail ? 1 : 0);
