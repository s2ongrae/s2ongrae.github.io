// 파트너스 정산 대사 — 프로그램 정산서 vs Rewards_Log ±0원 · 불일치 3분류(취소·반품/원천세 3.3%/이월)
//  스펙: docs/PARTNER_SETTLEMENT_RECONCILIATION_SPEC.md  ·  도구: tools/partner_reconcile.js
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const R = require('../tools/partner_reconcile.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const row = (o) => Object.assign({ id: 'R-x', date: '2026-12-15', kind: 'affiliate', platform: '네이버 쇼핑커넥트', amount: 0, unit: 'KRW', status: 'done' }, o);
const dk = (p, m, id) => `aff:${p}:${m}:${id}`;

console.log('A) 프로그램 표 — 이름·별칭·정산일');
{
  ok(R.normalizeProgram('네이버 쇼핑커넥트') === 'naver_sc' && R.normalizeProgram('naver.me') === 'naver_sc', '쇼핑커넥트는 이름·추적 도메인 둘 다 알아본다');
  ok(R.normalizeProgram('쿠팡 파트너스') === 'coupang' && R.normalizeProgram('쿠팡') === 'coupang', '쿠팡 파트너스');
  ok(R.normalizeProgram('세시간전') === 'seigan', '세시간전');
  ok(R.normalizeProgram('오늘의집') === '' , '표에 없는 프로그램은 빈 값(지어내지 않는다)');
  ok(R.PROGRAMS.naver_sc.payout_day === 15 && R.PROGRAMS.coupang.payout_day === 25 && R.PROGRAMS.seigan.payout_day === 25,
    '정산 대사일: 15일 네이버 쇼핑커넥트 · 25일 쿠팡/세시간전');
  ok(R.PROGRAMS.naver_sc.close_day === 22 && R.PROGRAMS.coupang.close_day === null,
    '확인된 마감일(쇼핑커넥트 22일)만 적고, 모르는 쿠팡은 비워 둔다');
}

console.log('B) 15일·25일 달력 — 그날 대사할 프로그램');
{
  const d15 = R.duePrograms('2026-12-15');
  ok(d15.length === 1 && d15[0].program === 'naver_sc' && d15[0].settlement_month === '2026-11',
    '12/15 → 네이버 쇼핑커넥트, 대상 월은 직전 달(2026-11)');
  const d25 = R.duePrograms('2026-12-25');
  ok(d25.length === 2 && d25.map(x => x.program).join(',') === 'coupang,seigan', '12/25 → 쿠팡·세시간전');
  ok(d25.every(x => x.settlement_month === null && /확인 필요/.test(x.month_rule)),
    '쿠팡·세시간전의 정산 대상 월은 단정하지 않는다(프로그램 공지 확인)');
  ok(R.duePrograms('2026-12-16').length === 0 && R.duePrograms('2026-13-01').length === 0, '대사일이 아니면 빈 목록, 잘못된 날짜도 빈 목록');
  ok(R.prevMonth('2026-01') === '2025-12', '1월의 직전 달은 작년 12월');
}

console.log('C) 원천세 3.3% — 소득세 3% + 지방소득세 10% 원단위 절사');
{
  ok(R.withholding33(100000) === 3300, '100,000 → 3,300');
  ok(R.withholding33(50000) === 1650, '50,000 → 1,650');
  ok(R.withholding33(12500) === 412, '12,500 → 412(375+37, 절사)');
  ok(R.withholding33(30) === 0 && R.withholding33(0) === 0 && R.withholding33(-5000) === 0, '작은 금액·0·음수는 0');
  ok(R.won('12,500원') === 12500 && R.won('₩1,000') === 1000 && R.won('-4,000') === -4000 && R.won('') === 0, '금액 문자열 읽기');
  ok(R.isoDate('2026. 12. 15.') === '2026-12-15' && R.normMonth('2026-11-01') === '2026-11', '날짜·월 표기 흡수');
}

console.log('D) ±0원 — 정산서 지급액과 기록이 같으면 그대로 끝');
{
  const rep = R.reconcile({
    settlement_month: '2026-11',
    payout_date: '2026-12-15',
    programs: [{ program: 'naver_sc', statement: { gross_krw: 100000, tax_krw: 3300, net_krw: 96700 },
      items: [{ id: 'NC-1', gross_krw: 60000, net_krw: 58020 }, { id: 'NC-2', gross_krw: 40000, net_krw: 38680 }] }],
    rewards: [
      row({ id: 'R-1', amount: 58020, dedupe_key: dk('naver_sc', '2026-11', 'NC-1') }),
      row({ id: 'R-2', amount: 38680, dedupe_key: dk('naver_sc', '2026-11', 'NC-2') }),
    ],
  });
  ok(rep.ok === true && rep.programs[0].status === 'match' && rep.programs[0].diff_krw === 0, '차이 0원 · 판정 일치 · ok');
  ok(rep.totals.statement_net_krw === 96700 && rep.totals.log_done_krw === 96700 && rep.totals.unexplained_krw === 0, '합계도 0원');
  ok(rep.programs[0].actions.length === 0, '고칠 일이 없다');
  const md = R.renderMarkdown(rep);
  ok(/✅ 일치/.test(md) && /±₩0/.test(md), '리포트에 일치·±0원이 보인다');
}

console.log('E) 세전으로 기록된 경우 → 원천세 3.3% 로 설명');
{
  const rep = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'naver_sc', statement: { gross_krw: 100000, net_krw: 96700 } }],
    rewards: [row({ id: 'R-1', amount: 100000, dedupe_key: dk('naver_sc', '2026-11', 'SETTLE-1') })],
  });
  const p = rep.programs[0];
  ok(rep.ok === true && p.status === 'explained' && p.diff_krw === 3300, '기록이 세전이면 차이 = 세전 − 지급액(3,300)');
  ok(p.classes.length === 1 && p.classes[0].code === 'tax' && p.classes[0].krw === 3300, '갈래: 원천세 3.3%');
  ok(p.statement.tax_krw === 3300, '정산서가 세전·지급액만 줘도 세액을 역산한다(1,000원 미만 절사 없음)');
  ok(/원천세 3\.3%/.test(R.renderMarkdown(rep)), '리포트에 원천세가 적힌다');
}

console.log('F) 취소·반품 — 기록에 남은 취소 건');
{
  const rep = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'coupang', statement: { gross_krw: 100000, tax_krw: 0, cancel_krw: 4000, net_krw: 96000 } }],
    rewards: [row({ id: 'R-1', platform: '쿠팡 파트너스', amount: 100000, dedupe_key: dk('coupang', '2026-11', 'CP-1') })],
  });
  const p = rep.programs[0];
  ok(p.status === 'explained' && p.classes.length === 1 && p.classes[0].code === 'cancel' && p.classes[0].krw === 4000,
    '차이 4,000 = 취소·반품');
  ok(rep.ok === true, '설명되면 ok(사람이 기록만 정정)');
}

console.log('G) 이월 — 다음 달로 넘어간 금액 / 지난달 이월분이 이번에 입금');
{
  const carryOut = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'seigan', statement: { gross_krw: 50000, tax_krw: 0, carry_krw: 20000, net_krw: 30000 } }],
    rewards: [row({ id: 'R-1', platform: '세시간전', amount: 50000, dedupe_key: dk('seigan', '2026-11', 'SG-1') })],
  }).programs[0];
  ok(carryOut.status === 'explained' && carryOut.classes[0].code === 'carry' && carryOut.classes[0].krw === 20000, '이월(다음 달) 20,000');
  const carryIn = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'coupang', statement: { gross_krw: 50000, tax_krw: 0, carry_in_krw: 10000, net_krw: 60000 } }],
    rewards: [row({ id: 'R-1', platform: '쿠팡 파트너스', amount: 50000, dedupe_key: dk('coupang', '2026-11', 'CP-1') })],
  }).programs[0];
  ok(carryIn.status === 'explained' && carryIn.classes[0].code === 'carry_in' && carryIn.classes[0].krw === -10000,
    '지난달 이월분 10,000 이 이번에 입금(기록이 적은 쪽)');
  ok(/이월/.test(R.CLASS_LABEL.carry) && /이월/.test(R.CLASS_LABEL.carry_in), '이월 두 방향을 구분해 부른다');
}

console.log('H) 조합 — 세전 + 취소가 한꺼번에');
{
  const rep = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'coupang', statement: { gross_krw: 50000, tax_krw: 1650, cancel_krw: 10000, net_krw: 38350 } }],
    rewards: [row({ id: 'R-1', platform: '쿠팡 파트너스', amount: 50000, dedupe_key: dk('coupang', '2026-11', 'CP-1') })],
  });
  const p = rep.programs[0];
  ok(p.status === 'explained' && p.diff_krw === 11650, '차이 11,650');
  ok(p.classes.map(c => c.code).sort().join(',') === 'cancel,tax', '두 갈래(원천세+취소)로 설명');
  ok(p.classes.reduce((s, c) => s + c.krw, 0) === 11650, '갈래 금액의 합이 차이와 정확히 같다');
}

console.log('I) 모르는 차액 — 사람이 봐야 한다(지어내지 않는다)');
{
  const rep = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'naver_sc', statement: { gross_krw: 100000, tax_krw: 3300, net_krw: 96700 } }],
    rewards: [row({ id: 'R-1', amount: 97934, dedupe_key: dk('naver_sc', '2026-11', 'SETTLE-1') })],
  });
  const p = rep.programs[0];
  ok(rep.ok === false && p.status === 'unexplained' && p.residual_krw === 1234, '설명 안 되는 1,234원은 미분류로 남는다');
  ok(p.actions.some(a => a.type === 'confirm_record'), '고칠 일에 사람 확인을 남긴다');
  const md = R.renderMarkdown(rep);
  ok(/⚠️ 확인 필요/.test(md) && /1,234/.test(md), '리포트가 확인 필요·차액을 보여 준다');
  ok(rep.totals.unexplained_krw === 1234, '미분류 합계에 잡힌다');
}

console.log('J) 건별 대사 — 정산서에만 있음 / 기록에만 있음 / 취소된 건');
{
  const rep = R.reconcile({
    settlement_month: '2026-11',
    programs: [{
      program: 'naver_sc',
      statement: { gross_krw: 70000, tax_krw: 0, net_krw: 70000 },
      items: [{ id: 'NC-1', gross_krw: 50000, net_krw: 50000, memo: '릴스 1편' }, { id: 'NC-2', gross_krw: 20000, net_krw: 20000 }],
    }],
    rewards: [
      row({ id: 'R-1', amount: 50000, dedupe_key: dk('naver_sc', '2026-11', 'NC-1') }),
      row({ id: 'R-9', amount: 25000, label: '정산서에 없는 건', dedupe_key: dk('naver_sc', '2026-11', 'NC-OLD') }),
    ],
  });
  const p = rep.programs[0];
  const add = p.issues.filter(i => i.code === 'missing_in_log')[0];
  ok(add && add.settlement_id === 'NC-2' && add.action.type === 'reward_add', '정산서에만 있는 건은 reward_add 로 알려 준다');
  ok(add.action.payload.amount === 20000 && add.action.payload.dedupe_key === 'aff:naver_sc:2026-11:NC-2', '넣을 금액·정산 키를 그대로 만든다');
  ok(add.action.payload.status === 'done' && add.action.payload.unit === 'KRW', '확정 수익이라 status=done · 원');
  const stray = p.issues.filter(i => i.code === 'missing_in_statement')[0];
  ok(stray && stray.rows.length === 1 && stray.rows[0].id === 'R-9', '기록에만 있는 줄은 정산서와 대조해 따로 알린다');
  ok(/기록 추가/.test(R.renderMarkdown(rep)), '리포트에 기록 추가가 보인다');

  const cancelled = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'coupang', statement: { gross_krw: 20000, tax_krw: 0, cancel_krw: 20000, net_krw: 0 },
      items: [{ id: 'CP-9', gross_krw: 20000, status: 'cancelled' }] }],
    rewards: [row({ id: 'R-9', platform: '쿠팡 파트너스', amount: 20000, dedupe_key: dk('coupang', '2026-11', 'CP-9') })],
  });
  const cp = cancelled.programs[0];
  ok(cp.status === 'explained' && cp.classes[0].code === 'cancel', '취소된 건이 done 으로 남아 있으면 취소·반품으로 설명');
  const act = cp.actions[0];
  ok(act.type === 'fix_record' && act.steps.length === 1 && act.steps[0].action === 'reward_remove', '취소 건은 지우기(또는 failed) 한 단계로 안내');
}

console.log('K) 정산월·유형 — 다른 달·포인트·설문은 섞이지 않는다');
{
  const rep = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'naver_sc', statement: { gross_krw: 10000, tax_krw: 0, net_krw: 10000 } }],
    rewards: [
      row({ id: 'R-1', amount: 10000, dedupe_key: dk('naver_sc', '2026-11', 'SETTLE-1') }),
      row({ id: 'R-2', amount: 99999, dedupe_key: dk('naver_sc', '2026-10', 'SETTLE-0') }),           // 지난달
      row({ id: 'R-3', amount: 5000, unit: 'POINT', dedupe_key: dk('naver_sc', '2026-11', 'P-1') }),  // 포인트
      row({ id: 'R-4', amount: 7000, kind: 'survey', dedupe_key: '' }),                                // 설문
    ],
  });
  const p = rep.programs[0];
  ok(p.log.done_krw === 10000 && p.status === 'match', '11월 제휴·원화 완료만 센다');
  ok(rep.warnings.length === 0, '정상 입력에는 경고가 없다');
}

console.log('L) dedupe_key 정산월이 틀려도 정산ID 로 찾으면 인정하고 경고');
{
  const rep = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'naver_sc', statement: { gross_krw: 10000, tax_krw: 0, net_krw: 10000 }, items: [{ id: 'NC-1', gross_krw: 10000, net_krw: 10000 }] }],
    rewards: [row({ id: 'R-1', amount: 10000, dedupe_key: dk('naver_sc', '2026-12', 'NC-1') })],
  });
  ok(rep.programs[0].status === 'match' && rep.programs[0].log.done_krw === 10000, '월이 달라도 정산ID 가 같으면 기록으로 인정(0원)');
  ok(rep.warnings.some(w => w.code === 'month_mismatch'), '키의 정산월이 다르다고 경고한다');
  ok(/dedupe_key 정산월/.test(R.renderMarkdown(rep)), '리포트 참고에 남긴다');
}

console.log('M) 같은 정산이 두 줄 — 경고하되 합계는 그대로');
{
  const rep = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'naver_sc', statement: { gross_krw: 10000, tax_krw: 0, net_krw: 10000 } }],
    rewards: [
      row({ id: 'R-1', amount: 10000, dedupe_key: dk('naver_sc', '2026-11', 'SETTLE-1') }),
      row({ id: 'R-1b', amount: 10000, dedupe_key: dk('naver_sc', '2026-11', 'SETTLE-1') }),
    ],
  });
  ok(rep.warnings.some(w => w.code === 'duplicate_dedupe_key'), '같은 정산 키 두 줄을 경고한다');
  ok(rep.programs[0].diff_krw === 10000, '합계는 두 줄을 다 센다(2만 − 1만 = 1만)');
}

console.log('N) 시트에서 복사한 Rewards_Log 표(CSV/TSV) 읽기');
{
  const head = ['id', 'date', 'at', 'kind', 'platform', 'label', 'amount', 'unit', 'status', 'memo', 'dedupe_key', 'source', 'created_at', 'updated_at'];
  const lines = [
    head.join('\t'),
    ['R-1', '2026-12-15', '2026-12-15T09:00', '제휴', '네이버 쇼핑커넥트', '11월 정산 1건', '58,020', '원', '완료', '', dk('naver_sc', '2026-11', 'NC-1'), 'pi2', '', ''].join('\t'),
    ['R-2', '2026-12-15', '2026-12-15T09:00', '제휴', '네이버 쇼핑커넥트', '11월 정산 2건', '38,680', '원', '완료', '', dk('naver_sc', '2026-11', 'NC-2'), 'pi2', '', ''].join('\t'),
    ['R-3', '2026-12-15', '2026-12-15T09:00', '설문', '카카오 체험단', '설문', '1,000', '원', '완료', '', '', 'pi2', '', ''].join('\t'),
  ].join('\n');
  const rewards = R.parseRewardsCsv(lines);
  ok(rewards.length === 3 && rewards[0].kind === 'affiliate' && rewards[0].amount === 58020 && rewards[0].unit === 'KRW', '탭 표·한글 유형·쉼표 금액을 읽는다');
  ok(rewards[2].kind === 'survey', '다른 유형도 유형 그대로 읽는다(대사에서는 걸러진다)');
  const rep = R.reconcile({
    settlement_month: '2026-11',
    programs: [{ program: 'naver_sc', statement: { gross_krw: 100000, tax_krw: 3300, net_krw: 96700 } }],
    rewards,
  });
  ok(rep.ok === true && rep.programs[0].status === 'match', 'CSV 만으로도 ±0원 대사가 된다');
  let threw = false;
  try { R.parseRewardsCsv('이건 표가 아니에요\n1,2,3'); } catch (e) { threw = /머리글/.test(e.message); }
  ok(threw, '머리글이 없으면 무엇을 복사해야 하는지 알려 준다');
  const quoted = R.parseCsv('id,label\nR-1,"릴스, 블로그 3건"');
  ok(quoted[0].label === '릴스, 블로그 3건', '따옴표 안 쉼표는 쪼개지 않는다');
}

console.log('O) 입력이 모자라면 이유를 밝힌다');
{
  const noMonth = R.reconcile({ programs: [{ program: 'naver_sc', statement: { net_krw: 1 } }] });
  ok(noMonth.ok === false && noMonth.errors[0].code === 'settlement_month_required', '정산월이 없으면 막는다');
  const noPrograms = R.reconcile({ settlement_month: '2026-11', programs: [] });
  ok(noPrograms.ok === false && noPrograms.errors.some(e => e.code === 'programs_required'), '프로그램이 없으면 막는다');
  const unknown = R.reconcile({ settlement_month: '2026-11', programs: [{ program: '오늘의집', statement: { net_krw: 1 } }] });
  ok(unknown.ok === false && unknown.errors.some(e => e.code === 'unknown_program'), '표에 없는 프로그램은 unknown_program');
  const noAmount = R.reconcile({ settlement_month: '2026-11', programs: [{ program: 'coupang', statement: {} }] });
  ok(noAmount.ok === false && noAmount.errors.some(e => e.code === 'no_statement_amount'), '정산서 금액이 없으면 no_statement_amount');
}

console.log('P) 예시 파일과 CLI — 문서속 예시가 실제로 돌아간다');
{
  const ROOT = path.join(__dirname, '..');
  const sample = path.join(ROOT, 'docs', 'examples', 'partner-settlement-2026-11.sample.json');
  ok(fs.existsSync(sample), '예시 정산서 파일이 있다');
  const rep = R.reconcile(JSON.parse(fs.readFileSync(sample, 'utf8')));
  ok(rep.ok === true && rep.programs.length === 2, '예시: 쇼핑커넥트 일치 + 쿠팡 설명됨, 두 프로그램');
  ok(rep.programs[1].status === 'explained' && rep.programs[1].classes.length === 2, '예시의 쿠팡은 원천세+취소로 설명된다');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recon-'));
  const tool = path.join(ROOT, 'tools', 'partner_reconcile.js');
  const run = (args) => spawnSync(process.execPath, [tool].concat(args), { encoding: 'utf8', env: Object.assign({}, process.env, { TZ: 'Asia/Seoul' }) });

  const r1 = run(['--input', sample]);
  ok(r1.status === 0 && /파트너스 정산 대사/.test(r1.stdout) && /🧾/.test(r1.stdout), 'CLI: 예시 → 종료 0, 리포트 출력');

  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify({
    settlement_month: '2026-11',
    programs: [{ program: 'naver_sc', statement: { gross_krw: 10000, tax_krw: 330, net_krw: 9670 } }],
    rewards: [row({ id: 'R-1', amount: 9999, dedupe_key: dk('naver_sc', '2026-11', 'X') })],
  }), 'utf8');
  const r2 = run(['--input', bad, '--json']);
  const j2 = JSON.parse(r2.stdout);
  ok(r2.status === 2 && j2.ok === false && j2.totals.unexplained_krw > 0, 'CLI: 설명 안 되는 차액이 있으면 종료 2(자동화가 알아챌 수 있게)');

  const out = path.join(dir, 'report.md');
  const r3 = run(['--input', sample, '--out', out]);
  ok(r3.status === 0 && fs.existsSync(out) && /✅ 일치/.test(fs.readFileSync(out, 'utf8')), 'CLI: --out 으로 리포트 파일 저장');

  const r4 = run(['--calendar', '--today', '2026-12-15']);
  ok(r4.status === 0 && /네이버 쇼핑커넥트/.test(r4.stdout) && !/쿠팡/.test(r4.stdout), 'CLI: 12/15 달력은 쇼핑커넥트만');
  const r5 = run(['--calendar', '--today', '2026-12-16', '--json']);
  ok(r5.status === 0 && JSON.parse(r5.stdout).due.length === 0, 'CLI: 대사일이 아니면 빈 목록');

  const nofile = run(['--input', path.join(dir, '없는파일.json')]);
  ok(nofile.status === 1, 'CLI: 입력 파일이 없으면 종료 1(사용법 오류)');
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`\n파트너스 정산 대사 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
