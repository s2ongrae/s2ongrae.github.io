// 사전진단툴(prediag/index.html): 보험나이·생년월일 계산과 화면 문구 검사
const fs = require('fs'), path = require('path'), vm = require('vm');
const acorn = require('acorn'), jsx = require('acorn-jsx');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };

const FILE = process.env.PREDIAG_FILE || path.join(__dirname, '..', 'prediag', 'index.html');
const html = fs.readFileSync(FILE, 'utf8');
const core = (html.match(/\/\/ <PREDIAG_CORE>[^\n]*\n([\s\S]*?)\/\/ <\/PREDIAG_CORE>/) || [])[1];
ok(!!core, 'PREDIAG_CORE 구간이 있음');
const ctx = vm.createContext({});
try { vm.runInContext(core || '', ctx); } catch (e) { ok(false, '계산 구간 실행 오류: ' + e.message); }
const run = c => { try { return vm.runInContext(c, ctx); } catch (e) { return 'ERR ' + e.message; } };
const age = (f, b, now) => run(`insAgeFromRrn(${JSON.stringify(f)}, ${JSON.stringify(b)}, new Date(${JSON.stringify(now)}))`);

console.log('A) 생년월일·성별');
ok(run(`JSON.stringify(parseBirth('900315','1234567'))`) === JSON.stringify({ birth: new Date(1990, 2, 15), gender: '남성' }), '1990-03-15 남성 (뒤 1)');
ok(run(`parseBirth('050101','4234567').birth.getFullYear()`) === 2005 && run(`parseBirth('050101','4234567').gender`) === '여성', '2005년생 여성 (뒤 4)');
ok(run(`parseBirth('990101','2000000').birth.getFullYear()`) === 1999, '99로 시작해도 뒤 2면 1999년 (앞자리만 보고 2099년으로 오해하지 않음)');
ok(run(`parseBirth('900230','1234567')`) === null, '2월 30일 같은 없는 날짜는 거절');
ok(run(`parseBirth('9003','1234567')`) === null && run(`parseBirth('900315','')`) === null, '자릿수가 모자라면 계산 안 함');

console.log('B) 보험나이 (만 나이 + 직전 생일에서 6개월 이상이면 +1)');
// 독립 계산: 1990-03-15생
ok(age('900315', '1', '2026-03-14T12:00:00') === 36, '생일 하루 전(26-03-14): 만 35, 상령일(25-09-15) 지남 → 36');
ok(age('900315', '1', '2026-03-15T12:00:00') === 36, '생일 당일: 만 36세, 6개월 안 됨 → 36');
ok(age('900315', '1', '2026-09-14T12:00:00') === 36, '상령일 하루 전(26-09-14): 36');
ok(age('900315', '1', '2026-09-15T12:00:00') === 37, '상령일(26-09-15)부터: 37');
ok(age('900315', '1', '2026-01-10T12:00:00') === 36, '생일 전·상령일(25-09-15) 후: 만 35 + 1 = 36');
ok(age('900315', '1', '2025-09-14T12:00:00') === 35, '25-09-14: 만 35, 상령일 전 → 35');
ok(age('260101', '3', '2025-12-31T12:00:00') === null, '아직 안 태어난 날짜는 null');

console.log('C) 예전 버그 재현: 1단계에서 보험나이가 표시되지 않던 문제');
ok(!/calcInsAge\(/.test(html), '6자리 주민번호를 8자리 생년월일 함수에 넣던 calcInsAge 호출이 없음');
ok((html.match(/insAgeFromRrn\(/g) || []).length >= 3, '1·3·4단계가 같은 계산 함수(insAgeFromRrn)를 씀');

console.log('D) 화면 문구 (사실과 다른 표현 없음)');
ok(!/암호화되어 안전하게|뒷자리는 암호화/.test(html), '"암호화되어 안전하게 처리" 같은 사실과 다른 문구 없음');
ok(/Formspree/.test(html.replace(/<script>[\s\S]*?<\/script>/, '')) && /폼 전송 서비스\(Formspree\)/.test(html), '개인정보 안내에 Formspree 경유를 밝힘');
ok(!/인벤토리/.test(html), '뜻이 맞지 않는 "인벤토리 위험" 문구 없음');
ok(!/Netlify에 업로드|대시보드에서 도메인/.test(html), '고객에게 개발자용 오류 문구를 보여주지 않음');
ok(!/진단서 안전하게 전송/.test(html), '"진단서"(병원 서류)로 오해할 문구 없음');
ok(!/만 \{insAge\}세|`만 \$\{insAge\}세`/.test(html), '보험나이를 "만 ○세"(만 나이)로 표시하지 않음');

console.log('E) 문법');
const babel = (html.match(/<script type="text\/babel">([\s\S]*?)<\/script>/) || [])[1] || '';
try { acorn.Parser.extend(jsx()).parse(babel, { ecmaVersion: 2022, sourceType: 'script' }); ok(true); }
catch (e) { ok(false, 'React(JSX) 코드 문법 오류: ' + e.message); }
const used = [...babel.matchAll(/\b(parseBirth|insAgeOf|insAgeFromRrn|calcCutoff|calcYearCutoff|dateStr)\(/g)].map(m => m[1]);
ok(used.every(n => run(`typeof ${n}`) === 'function'), '화면 코드가 쓰는 계산 함수가 모두 계산 구간에 있음');
ok(!/function (dateStr|calcCutoff|calcYearCutoff|insAgeOf)\(/.test(babel), '계산 함수가 화면 코드에 중복 정의되지 않음');
ok(/maxLength=\{1\}/.test(babel) && /주민번호: !!parsed/.test(babel), '주민번호는 앞 6자리+뒤 첫 1자리(총 7자리)만 받고, 날짜까지 맞아야 다음 단계로');
ok(!/뒤 7자리/.test(html), '뒤 7자리 전체를 받는 안내 문구가 남아 있지 않음');
ok(!/rrnBack\]\} `\$\{form/.test(html) && !/`\$\{form\.rrnFront\}-\$\{form\.rrnBack\}`/.test(html), '뒷자리 전체를 이어 붙여 전송하는 코드가 없음 (첫 1자리만)');
ok(/rrnBack\[0\]/.test(babel), '전송·계산은 뒷자리 첫 1자리(rrnBack[0])만 씀');

console.log('E) 사전진단툴에는 다른 앱 링크를 넣지 않음 (고객용 화면 — 사용자 결정 2026-11-06)');
ok(!/href="https:\/\/s2ongrae\.github\.io\/(?:gaegyebu|insurance-manager)?\/?"/.test(html) && !/s2ongrae\.github\.io\/(?:gaegyebu|insurance-manager)/.test(html),'가계부·보험관리툴·포털로 가는 링크가 없음');

console.log('F) 외부 스크립트 무결성 (CDN 이 바뀌면 실행하지 않음 — 주민번호를 받는 화면이라서)');
{ const ext = [...html.matchAll(/<script\s[^>]*src="https:[^"]+"[^>]*>/g)].map(m => m[0]);
  ok(ext.length === 3, '외부 스크립트 3개 (React·ReactDOM·Babel)');
  ok(ext.every(t => /integrity="sha(384|512)-[A-Za-z0-9+/=]{60,}"/.test(t) && /crossorigin="anonymous"/.test(t)), '모든 외부 스크립트에 integrity + crossorigin'); }
console.log('G) 개인정보 고지·동의 분리·검색 색인 차단');
{
  const head = (html.match(/<head>([\s\S]*?)<\/head>/) || [, ''])[1];
  ok(/<meta\s+name="robots"\s+content="noindex,\s*nofollow"\s*\/?>/.test(head), '<head> 에 robots noindex, nofollow 메타 태그가 있음');
  const ui = (html.match(/<script type="text\/babel">([\s\S]*?)<\/script>/) || [])[1] || '';
  ok(/보유·이용기간/.test(ui) && /파기/.test(ui), '보유·이용기간과 파기 시점을 안내함');
  ok(/이전받는 자/.test(ui) && /Formspree,\s*Inc\./.test(ui) && /이전 국가/.test(ui) && /미국/.test(ui), '국외 이전 고지: 이전받는 자(Formspree, Inc.)와 이전 국가(미국)');
  ok(/이전 시점·방법/.test(ui) && /HTTPS/.test(ui) && /이전 항목·목적/.test(ui), '국외 이전 고지: 이전 시점·방법(제출 시 HTTPS)과 이전 항목·목적');
  ok(/이전받는 자의 보유·이용기간/.test(ui), '국외 이전 고지: 이전받는 자의 보유·이용기간');
  ok(/거부 권리·불이익/.test(ui) && /거부하면/.test(ui), '동의 거부 권리와 거부 시 불이익 안내');
  ok(/type="checkbox"/.test(ui) && /key:"use"/.test(ui) && /key:"health"/.test(ui) && /key:"abroad"/.test(ui), '동의 체크박스 3개로 분리됨(수집·이용 / 민감정보 / 국외 이전·제3자 제공)');
  ok(/consentUse/.test(ui) && /consentHealth/.test(ui) && /consentAbroad/.test(ui), '세 동의가 각각 별도 상태로 관리됨');
  ok(/if\(!allConsent\)return/.test(ui) && /disabled=\{loading\|\|!allConsent\}/.test(ui), '세 동의를 모두 해야만 제출 버튼이 열리고 전송됨');
  ok(/수집이용동의/.test(ui) && /민감정보동의/.test(ui) && /국외이전동의/.test(ui), '전송 데이터에 세 동의 항목이 각각 기록됨');
}
console.log('H) 접근성 P1 — 모바일 핀치 줌 허용 · 키보드 선택(시맨틱 button)');
{
  const head = (html.match(/<head>([\s\S]*?)<\/head>/) || [, ''])[1];
  const vp = (head.match(/<meta\s+name="viewport"[^>]*>/) || [''])[0];
  ok(/width=device-width/.test(vp) && /initial-scale=1/.test(vp), 'viewport: width=device-width, initial-scale=1 유지');
  ok(!/maximum-scale|user-scalable/.test(html), 'maximum-scale·user-scalable 로 핀치 줌을 막지 않음');
  const ui = (html.match(/<script type="text\/babel">([\s\S]*?)<\/script>/) || [])[1] || '';
  ok(!/<div[^>]*onClick=/.test(ui), '클릭 가능한 div(onClick) 선택지 없음 — 모두 시맨틱 button');
  ok((ui.match(/aria-pressed=/g) || []).length >= 8, '선택지 버튼 8종에 aria-pressed 로 선택 상태 노출');
  ok((ui.match(/type="button"/g) || []).length >= 9, '선택지·펼침 버튼은 type="button"');
  ok(/role="group" aria-label="성별 선택"/.test(ui) && /aria-pressed=\{gender===g\}/.test(ui), '성별 선택: role=group + aria-pressed 버튼');
  ok(/role="group" aria-label="통신사 선택"/.test(ui) && /aria-pressed=\{carrier===name2\}/.test(ui), '통신사 선택: role=group + aria-pressed 버튼');
  ok(/type="button" aria-pressed=\{sel\} onClick=\{\(\)=>setD\(q\.k,opt\.v\)\}/.test(ui), '알릴의무 예/아니오/모르겠음 선택지도 aria-pressed 버튼');
  ok(/type="button" aria-pressed=\{sel\} onClick=\{\(\)=>toggleD\(q\.k,d\)\}/.test(ui), '질환·부위 복수 선택 칩도 aria-pressed 버튼');
  ok(/button:focus-visible/.test(html), '키보드 포커스 표시(outline) 스타일 있음');
}
console.log(`\n사전진단툴 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(fail ? 1 : 0);
