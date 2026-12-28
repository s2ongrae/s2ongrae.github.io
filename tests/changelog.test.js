// CHANGELOG 자동 기록(tools/changelog.js) 시험 — 2026-12-19
//  확인: 한 줄 형식 · 요약 뽑기 · 같은 번호 한 번만 · 머지 안 된 PR 은 기록 안 함 · 실제 CHANGELOG.md 표시
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const { kstDate, oneLine, firstSummaryLine, prLine, hasEntry, insertLine } = require(path.join(ROOT, 'tools', 'changelog.js'));
let pass = 0, fail = 0;
function eq(actual, expected, name) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) { pass++; return; }
  fail++; console.log(`❌ ${name}\n   실제: ${JSON.stringify(actual)}\n   기대: ${JSON.stringify(expected)}`);
}
function ok(value, name) { if (value) { pass++; } else { fail++; console.log(`❌ ${name}`); } }

// 1) 날짜는 KST 기준
eq(kstDate('2026-12-19T02:38:22Z'), '2026-12-19', 'UTC 02:38 → KST 12-19');
eq(kstDate('2026-12-19T16:30:00Z'), '2026-12-20', 'UTC 16:30 → KST 다음 날');

// 2) 한 줄 요약은 개행·체크리스트를 눕힌다
eq(oneLine('  여러 줄\n  제목  '), '여러 줄 제목', '개행 → 한 줄');
ok(oneLine('가'.repeat(200)).endsWith('…'), '긴 줄은 … 로 자름');
eq(firstSummaryLine('- [ ] 체크박스\n# 제목\n실제 첫 문장입니다.'), '실제 첫 문장입니다.', '체크리스트·헤딩 건너뛰기');
eq(firstSummaryLine(''), '', '본문 없으면 빈 문자열');

// 2-1) HTML 주석·'한 줄 요약:' 라벨 처리
eq(firstSummaryLine('<!-- 메모만 있습니다 -->'), '', 'HTML 주석만 비운 본문은 빈 문자열');
eq(firstSummaryLine('<!-- 여러 줄\n메모\n-->\n\n실제 요약입니다.'), '실제 요약입니다.', '여러 줄 HTML 주석 뒤 첫 줄을 요약으로');
eq(firstSummaryLine('<!-- 메모 --> 실제 요약입니다.'), '실제 요약입니다.', '같은 줄의 HTML 주석은 떼고 요약');
eq(firstSummaryLine('한 줄 요약: 실제 요약'), '실제 요약', "'한 줄 요약:' 라벨을 떼고 요약");
eq(firstSummaryLine('**한 줄 요약:** 실제 요약'), '실제 요약', '굵은 라벨도 떼고 요약');
eq(firstSummaryLine('한 줄 요약:\n- [ ] 체크\n실제 첫 줄'), '실제 첫 줄', "'한 줄 요약:'만 있고 비면 다음 유효 줄");
eq(firstSummaryLine('<!-- 표시 -->\n_Requested by **이름** · [project thread](https://example.com/a)_\n\n한 줄 요약: 실제 요약'), '실제 요약', '요청자 표시 줄은 요약으로 쓰지 않는다');
eq(firstSummaryLine('한 줄 요약:   '), '', "'한 줄 요약:'만 있고 비면 빈 문자열");
eq(firstSummaryLine('<!-- 닫히지 않은 주석\n숨겨진 줄'), '', '닫히지 않은 주석은 끝까지 무시');
eq(firstSummaryLine('앞 요약\n<!-- 닫히지 않은 주석\n숨겨진 줄'), '앞 요약', '닫히지 않은 주석은 앞 줄 요약을 막지 않음');

// 3) 한 줄 형식
const line = prLine({ number: 78, title: 'fix(portal): 404 인 가계부(/gaegyebu/) 헤더 링크 제거', body: '헤더 링크가 404 였습니다.', mergedAt: '2026-12-19T02:38:22Z' });
eq(line, '- 2026-12-19 · [#78](https://github.com/s2ongrae/s2ongrae.github.io/pull/78) fix(portal): 404 인 가계부(/gaegyebu/) 헤더 링크 제거 — 헤더 링크가 404 였습니다.', '한 줄 형식');
const lineNoBody = prLine({ number: 7, title: 'chore: 정리', mergedAt: '2026-12-01T00:00:00Z' });
eq(lineNoBody, '- 2026-12-01 · [#7](https://github.com/s2ongrae/s2ongrae.github.io/pull/7) chore: 정리', '본문 없으면 제목만');

// 4) 같은 번호는 두 번 들어가지 않는다
const md = '# CHANGELOG\n\n<!-- changelog:begin -->\n- 2026-12-19 · [#78](https://github.com/x/y/pull/78) 예전 줄\n<!-- changelog:end -->\n';
ok(hasEntry(md, 78), '기존 번호 찾기');
eq(insertLine(md, '- 새 줄 #79', 78), md, '같은 번호는 그대로');
const added = insertLine(md, '- 2026-12-20 · [#79](https://github.com/x/y/pull/79) 새 줄', 79);
ok(added.indexOf('#79') < added.indexOf('#78'), '새 줄이 기존 줄 위에 들어감');
eq(added.split('\n').filter(l => l.includes('#79')).length, 1, '새 줄은 한 번만');

// 5) 실제 CHANGELOG.md 에 표시와 머지분이 있다
const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
ok(changelog.includes('<!-- changelog:begin -->'), 'CHANGELOG.md 표시 있음');
ok(changelog.includes('옛 #78 ') && !hasEntry(changelog, 78), '예전 머지 PR(#78)은 남아 있고, 새 저장소의 같은 번호 기록을 막지 않음');
ok(!/\[#\d+\]\([^)]*\)[^\n]*\[#\1\]/.test(changelog), '중복 번호 없음');

// 6) PR JSON(--stdin)으로 미리보기 — 파일은 바뀌지 않는다
const before = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'changelog.js'), '--stdin'], {
  input: JSON.stringify({ number: 999, title: 'test: 미리보기', mergedAt: '2026-12-19T00:00:00Z' }),
  encoding: 'utf8', timeout: 30000, cwd: ROOT,
});
eq(r.status, 0, '미리보기 실행 성공');
ok((r.stdout || '').includes('#999'), '미리보기에 #999 출력');
eq(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'), before, '미리보기는 파일을 바꾸지 않음');

// 7) 머지 안 된 PR 은 기록하지 않는다
const r2 = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'changelog.js'), '--stdin'], {
  input: JSON.stringify({ number: 1000, title: 'test: 닫힘', merged: false, mergedAt: '2026-12-19T00:00:00Z' }),
  encoding: 'utf8', timeout: 30000, cwd: ROOT,
});
eq(r2.status, 0, '머지 안 된 PR 종료 코드 0');
ok(!(r2.stdout || '').includes('추가될 줄'), '머지 안 된 PR 은 줄을 만들지 않음');

// 8) 워크플로 초안이 살아 있다 — 기본 브랜치에 올라가면 경로가 바뀌므로 둘 다 받아 준다
const wfPath = [path.join(ROOT, '.github', 'workflows', 'changelog.yml'), path.join(ROOT, 'tools', 'changelog-workflow.yml')].find(f => fs.existsSync(f));
ok(!!wfPath, 'changelog 워크플로 파일 있음');
if (wfPath) {
  const yaml = require('js-yaml').load(fs.readFileSync(wfPath, 'utf8'));
  ok(!!(yaml.on && yaml.on.pull_request), 'pull_request 이벤트에 걸려 있음');
  eq(yaml.on.pull_request.types, ['closed'], 'PR 이 닫힐 때 돈다');
  ok(String(yaml.jobs.record.if).includes('merged == true'), '머지된 PR만 기록');
  ok(yaml.permissions.contents === 'write', 'CHANGELOG 커밋에 contents: write 필요');
}

console.log(fail ? `❌ changelog: ${pass}건 통과, ${fail}건 실패` : `✅ changelog: ${pass}건 통과, 0건 실패`);
process.exit(fail ? 1 : 0);
