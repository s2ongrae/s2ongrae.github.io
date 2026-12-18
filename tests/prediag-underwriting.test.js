// 사전진단툴(prediag/index.html): 공시실 기반 최상위 인수 등급 판정 엔진 + 고지의무·보험사별 인수기준 + 버그 수정 검증
const fs = require('fs'), path = require('path'), vm = require('vm');
const acorn = require('acorn'), jsx = require('acorn-jsx');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };

const FILE = process.env.PREDIAG_FILE || path.join(__dirname, '..', 'prediag', 'index.html');
const html = fs.readFileSync(FILE, 'utf8');
const core = (html.match(/\/\/ <PREDIAG_CORE>[^\n]*\n([\s\S]*?)\/\/ <\/PREDIAG_CORE>/) || [])[1];
ok(!!core, 'PREDIAG_CORE 구간이 있음');
const ctx = vm.createContext({});
try { vm.runInContext(core || '', ctx); } catch (e) { ok(false, 'PREDIAG_CORE 실행 오류: ' + e.message); }
const run = (code) => { try { return vm.runInContext(code, ctx); } catch (e) { return 'ERR: ' + e.message; } };

console.log('A) 등급 계층 및 공시실 데이터셋');
ok(run('Array.isArray(UNDERWRITING_TIERS)'), 'UNDERWRITING_TIERS 배열 존재');
const tiers = run('UNDERWRITING_TIERS');
const tierMeta = run('TIER_META');
if (Array.isArray(tiers)) {
  const idx = (t) => tiers.indexOf(t);
  ok(idx('5·10·10') === 0, '5·10·10 건강고지형이 최상위(0번) 등급');
  ok(idx('5·7·5') > idx('5·10·10') && idx('5·5·5') > idx('5·7·5'), '5·7·5, 5·5·5가 5·10·10 다음 순서');
  ok(idx('표준체') > idx('5·5·5'), '표준체는 5·10·10 / 5·7·5 / 5·5·5 보다 하위');
  ok(idx('3·10·5') > idx('표준체') && idx('3·5·5') > idx('3·10·5'), '3·10·5 > 3·5·5 순서');
  ok(idx('3·3·5') > idx('3·5·5') && idx('3·2·5') > idx('3·3·5') && idx('3·1·5') > idx('3·2·5'), '3·3·5 > 3·2·5 > 3·1·5 순서');
  ok(idx('초간편') > idx('3·1·5'), '초간편이 가장 완화된 등급');
  ok(tiers.every(t => tierMeta && tierMeta[t] && Array.isArray(tierMeta[t].disclosureQuestions) && tierMeta[t].disclosureQuestions.length >= 2), '모든 고지 등급에 고지의무 질문 항목(disclosureQuestions) 포함');
} else {
  ok(false, 'UNDERWRITING_TIERS 배열 검증 실패');
}

const insurers = run('INSURERS');
ok(Array.isArray(insurers) && insurers.length >= 13, '주요 손해·생명보험사 13개사 이상 포함');
if (Array.isArray(insurers)) {
  const names = insurers.map(i => i.name);
  ['삼성화재', '현대해상', 'DB손해보험', 'KB손해보험', '메리츠화재', '한화손해보험', '흥국화재', '롯데손해보험', '삼성생명', '한화생명', '교보생명', '미래에셋생명', 'ABL생명'].forEach(n => {
    ok(names.includes(n), `보험사 포함: ${n}`);
  });
  ok(insurers.every(i => /^https:\/\//.test(i.disclosureUrl || '')), '모든 보험사에 https:// 공식 공시실 URL 존재');
  ok(insurers.every(i => Array.isArray(i.products) && i.products.length >= 2), '모든 보험사에 복수 등급 상품 카탈로그 존재');
  ok(insurers.every(i => typeof i.underwritingCriteria === 'string' && i.underwritingCriteria.trim().length > 10), '모든 보험사에 보험사별 인수기준(underwritingCriteria) 포함');
  ok(insurers.every(i => typeof i.disclosureDetails === 'string' && i.disclosureDetails.trim().length > 10), '모든 보험사에 고지의무 상세(disclosureDetails) 포함');
  ok(insurers.every(i => i.products.every(p => typeof p.disclosureSummary === 'string' && p.disclosureSummary.trim().length > 5)), '모든 상품에 고지의무 요약(disclosureSummary) 포함');
}

console.log('B) 최상위 등급 판정 엔진 (5·10·10 우선 평가 & 제외 사유)');
ok(run('typeof evaluateUnderwriting === "function"'), 'evaluateUnderwriting 함수 존재');
ok(run('typeof evaluateInsurer === "function"'), 'evaluateInsurer 함수 존재');

const evalAll = (hist, age = 35) => run(`evaluateUnderwriting(${JSON.stringify(hist)}, ${age})`);

const clean = {
  q3m_any: false, q3m_hosp_surg: false, q1y_reexam: false,
  q1y_hosp_surg: false, q2y_hosp_surg: false, q3y_hosp_surg: false,
  q5y_hosp_surg: false, q5y_treat_med: false, q5y_major: false,
  q7y_hosp_surg: false, q10y_hosp_surg: false, chronic: false
};
const rClean = evalAll(clean, 35);
ok(rClean && rClean.overallTier === '5·10·10', '무사고 고객은 최상위 5·10·10 건강고지형 판정');
ok(rClean && Array.isArray(rClean.results) && rClean.results.some(r => r.insurer.name === 'KB손해보험' && r.selectedTier === '5·10·10'), 'KB손해보험 5·10·10 선택');
ok(rClean && Array.isArray(rClean.results) && rClean.results.some(r => r.insurer.name === '메리츠화재' && r.selectedTier === '5·10·10'), '메리츠화재 5·10·10 선택');
ok(rClean && Array.isArray(rClean.results) && rClean.results.some(r => r.insurer.name === '미래에셋생명' && r.selectedTier === '표준체'), '5·10·10 미보유 미래에셋생명은 차상위 표준체 선택');

const past8y = { ...clean, q10y_hosp_surg: true, q7y_hosp_surg: true };
const rPast8y = evalAll(past8y, 35);
ok(rPast8y && rPast8y.overallTier !== '5·10·10' && ['5·5·5', '표준체'].includes(rPast8y.overallTier), '6~10년 전 입원 이력 시 5·10·10 제외 → 5·5·5 또는 표준체');
const kbPast8y = rPast8y && rPast8y.results.find(r => r.insurer.name === 'KB손해보험');
ok(kbPast8y && kbPast8y.excludedReasons.some(msg => /5·10·10/.test(msg) && /10년/.test(msg)), 'KB손해보험 5·10·10 제외 사유에 10년 이력 명시');

const chronicOnly = { ...clean, q3m_any: true, q5y_treat_med: true, chronic: true };
const rChronic = evalAll(chronicOnly, 40);
ok(rChronic && rChronic.overallTier === '3·10·5', '만성질환 단순 투약만 있는 경우 5·10·10·표준체 제외 → 3·10·5 최상위 간편 판정');
const miraeChronic = rChronic && rChronic.results.find(r => r.insurer.name === '미래에셋생명');
ok(miraeChronic && miraeChronic.selectedTier === '3·10·5', '미래에셋생명 3·10·5 선택');

// 4. 2~3년 전 입원/수술 (2년 이내는 무, 3년 이내는 유) → 표준체·3·5·5·3·3·5 제외 → 3·2·5 선택
const hosp2to3y = { ...clean, q3y_hosp_surg: true, q5y_hosp_surg: true, q7y_hosp_surg: true, q10y_hosp_surg: true };
const rHosp2to3y = evalAll(hosp2to3y, 45);
ok(rHosp2to3y && rHosp2to3y.overallTier === '3·2·5', '2년 초과~3년 내 입원 이력 시 3·2·5 판정');
const samsung2to3y = rHosp2to3y && rHosp2to3y.results.find(r => r.insurer.name === '삼성화재');
ok(samsung2to3y && samsung2to3y.selectedTier === '3·2·5' && samsung2to3y.excludedReasons.some(m => /3·5·5|표준체/.test(m)), '삼성화재 상위 등급 제외 사유 포함');

// 5. 1~2년 전 입원/수술 (1년 이내는 무, 2년 이내는 유) → 3·2·5 제외 → 3·1·5 선택
const hosp1to2y = { ...hosp2to3y, q2y_hosp_surg: true };
const rHosp1to2y = evalAll(hosp1to2y, 45);
ok(rHosp1to2y && rHosp1to2y.overallTier === '3·1·5', '1년 초과~2년 내 입원 이력 시 3·1·5 판정');

// 6. 최근 1년 내 입원/수술 → 3·1·5 제외 → 3·0·5 판정
const hosp1y = { ...hosp1to2y, q1y_hosp_surg: true };
const rHosp1y = evalAll(hosp1y, 45);
ok(rHosp1y && rHosp1y.overallTier === '3·0·5', '1년 내 입원 이력 시 3·1·5 제외 → 3·0·5 판정');

// 7. 최근 5년 내 중대질병 → 3·0·5 제외 → 초간편/유예
const major5y = { ...hosp1y, q5y_major: true };
const rMajor = evalAll(major5y, 50);
ok(rMajor && rMajor.overallTier === '초간편', '5년 내 중대질병 시 일반/간편 제외 → 초간편(유예/심사필요) 판정');

const unknownCase = { ...clean, q10y_hosp_surg: 'unknown' };
const rUnknown = evalAll(unknownCase, 35);
ok(rUnknown && rUnknown.needsReview === true, '"모르겠음" 답변 포함 시 확인 필요 플래그 true');
const kbUnk = rUnknown && rUnknown.results.find(r => r.insurer.name === 'KB손해보험');
ok(kbUnk && kbUnk.reviewTiers && kbUnk.reviewTiers.includes('5·10·10'), '10년 이력 모르겠음 시 5·10·10은 확인 필요(보류)로 분류');

const rAge75 = evalAll(chronicOnly, 75);
const kyobo75 = rAge75 && rAge75.results.find(r => r.insurer.name === '교보생명');
ok(kyobo75 && kyobo75.selectedProduct && kyobo75.selectedProduct.maxAge >= 75, '75세 고객은 연령 조건에 맞는 상품만 선택');

console.log('C) prediag/index.html 버그 수정 및 필수 UI 검증');
const babel = (html.match(/<script type="text\/babel">([\s\S]*?)<\/script>/) || [])[1] || '';
try { acorn.Parser.extend(jsx()).parse(babel, { ecmaVersion: 2022, sourceType: 'script' }); ok(true, 'JSX 문법 정상'); }
catch (e) { ok(false, 'JSX 문법 오류: ' + e.message); }

ok(!/\[k\+"d"\]:v\?p\[k\+"d"\]:\[\]/.test(babel), 'setD에서 "unknown"을 truthy로 취급하던 구버전 코드 제거');
ok(/v===true\?p\[k\+"d"\]:\[\]/.test(babel), 'setD가 v===true 일 때만 질병 배열을 유지함');
ok(!/hasYes=Q_DEFS\.some\(q=>disc\[q\.k\]===true\)/.test(babel) || /disc\[q\.k\]==="unknown"/.test(babel), 'Step4 알릴의무 요약이 모르겠음/유병 상태를 일관되게 반영');
ok(/calcCutoff\(12\)[^\n`]*추가검사/.test(babel) || /추가검사[^\n`]*calcCutoff\(12\)/.test(babel), '1년 추가검사 질문에 기준 날짜(calcCutoff(12)) 표시');
ok(/10년/.test(babel) && /중대질병/.test(babel) && /3년/.test(babel) && /2년/.test(babel), '2년/3년/10년 및 5년 중대질병 고지 항목 UI 포함');
ok(/민감정보/.test(babel) && /type="checkbox"/.test(babel) && /consent/.test(babel), '민감정보(건강정보) 수집·이용 동의 체크박스 존재');
ok(/개인정보 수집·이용 동의/.test(babel) && /민감정보\(건강정보·질병이력\) 처리 동의/.test(babel) && /국외 이전 및 제3자 제공 동의/.test(babel) && /Formspree/.test(babel), '수집·이용 / 민감정보 처리 / 국외 이전·제3자 제공 동의를 별도 체크박스로 분리');
ok(/detailOk/.test(babel) && /disc\[q\.k\]!==true/.test(babel) && /disc\[q\.k\+"d"\]\.length>0/.test(babel), '"예" 선택 시 질환/부위 1개 이상 선택 필수(hasYes/상세 불일치 방지)');
ok(/참고용/.test(babel) && /최종 인수/.test(babel), '참고용 사전진단 및 최종 인수 기준 고지 문구 존재');
ok(/underwritingCriteria/.test(babel) && /disclosureDetails/.test(babel), 'Step3 화면에 보험사별 인수기준 및 고지의무 상세 표시');

console.log(`\n사전진단 인수엔진 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
