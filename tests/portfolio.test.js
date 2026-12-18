// 포트폴리오 페이지(/portfolio/) — 이직용 자기소개 페이지라 '무엇을 말하지 않는지'가 규격이다.
//  · 톤: 을의 톤(귀사·뽑아주세요) 금지, 어려운 외래어 금지 — 레이 님 기준(memory/topics/career-sales-bd)
//  · 팩트: 부업·실행하지 않은 일 금지, 수치는 어림수(끝자리 실측값 노출 금지)
//  · 공개 저장소: 휴대전화·주소 금지, 이메일은 연락처 한 곳만(privacy-guard: allow 주석과 함께)
//  · 화면: 반응형·테마·접근성 기본값, 외부 의존은 글꼴 하나
//  · 데모: 프로젝트 절의 예시 화면은 모두 더미데이터·가명, 조작은 버튼 하나로, 자바스크립트가 없어도 글이 읽힌다
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'portfolio');
const read = (p) => fs.readFileSync(path.join(DIR, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };

const html = fs.existsSync(path.join(DIR, 'index.html')) ? read('index.html') : '';
const css = fs.existsSync(path.join(DIR, 'style.css')) ? read('style.css') : '';
const js = fs.existsSync(path.join(DIR, 'app.js')) ? read('app.js') : '';
const text = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ');

console.log('A) 파일 — 페이지·스타일·스크립트·공유 이미지');
for (const f of ['index.html', 'style.css', 'app.js', 'og.png']) ok(fs.existsSync(path.join(DIR, f)), `portfolio/${f} 가 있다`);
{
  const p = path.join(DIR, 'og.png');
  if (fs.existsSync(p)) {
    const buf = fs.readFileSync(p);
    const png = buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    ok(png, 'og.png 가 진짜 PNG');
    if (png) ok(buf.readUInt32BE(16) === 1200 && buf.readUInt32BE(20) === 630, `og.png 크기 ${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)} = 1200x630`);
    ok(buf.length < 300 * 1024, `og.png ${Math.round(buf.length / 1024)}KB (<300KB)`);
  }
}
ok(!fs.existsSync(path.join(DIR, 'index.html')) || /<html lang="ko">/.test(html), 'lang="ko"');
ok(/<title>[^<]*김성래[^<]*<\/title>/.test(html), 'title 에 이름이 있다');
ok(/<meta name="description" content="[^"]{40,}"/.test(html), '검색 설명(description)이 있다');
ok(!/name="robots" content="noindex"/.test(html), '검색에 열려 있다 (이직용이라 noindex 아님)');
ok(/rel="canonical" href="https:\/\/s2ongrae\.github\.io\/portfolio\/"/.test(html), 'canonical 이 /portfolio/');
ok(!/<script[^>]+src="(?!app\.js|https:\/\/cdn\.jsdelivr\.net)/.test(html), '외부 스크립트는 없다 (스타일시트만 CDN)');

console.log('B) 톤 — 을의 톤·어려운 외래어 금지');
const BANNED = ['귀사', '귀하', '뽑아주세요', '뽑아 주세요', '기여하겠습니다', '잘 부탁드립니다', '간절',
  '시퀀스', '업셀', '클로징', 'C-level', '풀퍼널', '리드제너레이션', '파이프라인 매니지먼트'];
for (const w of BANNED) ok(!text.includes(w), `금지 표현 없음: ${w}`);
ok(!/\(\s*→/.test(text), '본문에 괄호 화살표 없음');
ok(!/!\s*!/.test(text), '느낌표 연타 없음');

console.log('C) 팩트 — 하지 않은 일·부업은 넣지 않는다');
for (const w of ['보험설계', '보험 설계', '스마트스토어', '묘한살림', '부업', '노션 AX', 'AX 3단계', '체크리스트']) {
  ok(!text.includes(w), `넣지 않은 것: ${w}`);
}
for (const w of ['레드윗', '파이프드라이브', '구노', '바우처']) {
  ok(text.includes(w), `사실로 확인된 것: ${w}`);
}

console.log('C-2) 레드윗 전용 — 개인 사이드·부업은 0건 (레이 님 지시 2026-12-17)');
// 포트폴리오는 '레드윗에서 일한 것만' 보여 주는 페이지다. 개인 사이드 프로젝트 이름과
// 그 화면에 쓰던 가명이 페이지·스타일·스크립트 어디에도 남으면 안 된다.
const SIDE = ['플래너북', 'PlannerBook', 'plannerbook', '가계부', '콘텐츠 허브', '콘텐츠허브',
  'AI 비서실', '비서실', '관제 포털', '부업', '사이드 프로젝트', '개인 프로젝트', '개인 채널',
  '김민준', '박서연', '이도현', '오더 큐', '에이전트'];
for (const src of [['페이지', text], ['스타일', css], ['스크립트', js]]) {
  for (const w of SIDE) ok(!src[1].includes(w), `${src[0]}에 개인·부업 단어 0건: ${w}`);
}
// 레드윗에서 직접 만든 영업 자동화 7종의 이름이 그대로 남아 있어야 한다.
for (const w of ['영업 대시보드', '문서 자동화', '리드·콜드메일', '바우처 공고 수집', '영업 메일', '갱신 안내', '신규 유입 DB 분석']) {
  ok(text.includes(w) && js.includes(w), `자동화 7종 이름: ${w}`);
}
for (const w of ['사내 AI 실무 교육', '영업대행사', '백문백답']) ok(text.includes(w), `레드윗에서 한 일: ${w}`);

console.log('D) 수치 — 어림수로만, 끝자리 실측값은 노출하지 않는다');
for (const s of ['1,200여 건', '21억 원대', '1,000여 곳', '34%', '3억 원대', '18억 원대']) {
  ok(text.includes(s), `어림수 표기: ${s}`);
}
for (const s of ['1,239', '2,960', '1,012', '171.9', '34.1%', '21억 2,960']) {
  ok(!text.includes(s), `끝자리 실측값 없음: ${s}`);
}
ok(/2026년 11월 파이프드라이브/.test(text), '수치 기준(파이프드라이브·2026년 11월)을 밝힌다');

console.log('E) 공개 저장소 — 개인정보');
const MAIL = 's2ongrae' + '@' + 'gmail.com';   // 주소를 그대로 적으면 이 시험 파일이 privacy-guard 에 걸린다
const mailtos = [...html.matchAll(/href="mailto:([^"?]+)"/g)].map(m => m[1]);
ok(mailtos.length === 1, `메일 링크는 연락처 한 곳만 (${mailtos.length}곳)`);
ok(mailtos[0] === MAIL, '연락처는 공개용 주소 하나');
ok((html.split(MAIL).length - 1) <= 2, `주소는 적은 곳에만 (${html.split(MAIL).length - 1}번)`);
ok(!/01[016789][-. ]?\d{3,4}[-. ]?\d{4}/.test(text), '휴대전화 번호 없음');
ok(!/대전광역시|유성구|상대동/.test(text), '주소 없음');
ok(!/출생|1996년생|만 30세/.test(text), '생년 정보 없음');
{
  // 이메일이 privacy-guard 를 통과하도록 같은 줄에 허용 주석이 있어야 한다.
  const lines = html.split('\n').filter(l => l.includes(MAIL));
  ok(lines.length > 0 && lines.every(l => l.includes('privacy-guard: allow')), '주소가 나오는 줄마다 privacy-guard 허용 주석이 있다');
}

console.log('F) 화면 — 반응형·테마·접근성');
ok(css.length > 2000, '스타일이 외부 파일로 분리돼 있다');
ok(/:root\s*\{[\s\S]*?--paper/.test(css) && /html\[data-theme="dark"\]/.test(css), '밝은/어두운 두 벌 색이 있다');
for (const bp of ['max-width: 880px', 'max-width: 720px', 'max-width: 520px']) ok(css.includes(bp), `좁은 화면 규칙: ${bp}`);
ok(/scroll-margin-top/.test(css), '쪽 이동 때 제목이 위 막대에 가리지 않는다');
ok(/@media print/.test(css), '인쇄(PDF 저장) 규칙이 있다');
ok(/prefers-reduced-motion/.test(css), '동작 줄이기 설정을 존중한다');
ok(!/transition:\s*all/.test(css), 'transition: all 을 쓰지 않는다');
ok(/<meta name="viewport" content="width=device-width, initial-scale=1">/.test(html), '확대를 막지 않는 viewport');
ok(!/user-scalable=no|maximum-scale=1/.test(html), '확대 금지 없음');
ok(/class="skip" href="#main"/.test(html), '본문 건너뛰기 링크');
ok(/<main id="main">/.test(html), 'main 땅이 있다');
ok((html.match(/<h1[\s>]/g) || []).length === 1, 'h1 은 하나');
ok(/id="theme" type="button" aria-label="[^"]+"/.test(html), '테마 버튼에 이름(aria-label)이 있다');
ok(/aria-current/.test(js), '읽는 자리를 메뉴에 표시한다');
ok(/localStorage\.getItem\('portfolio-theme'\)/.test(html) && /localStorage\.setItem\('portfolio-theme'/.test(js), '테마 선택을 기억한다(깜빡임 방지 스크립트 포함)');
ok(!/\son(click|load|error)=/.test(html), '인라인 이벤트 속성 없음');

console.log('G) 구조 — 섹션과 링크');
for (const id of ['record', 'work', 'cases', 'ai', 'how', 'about', 'contact']) ok(html.includes(`id="${id}"`), `섹션 #${id}`);
{
  const nav = html.match(/<nav class="nav"[^>]*>([\s\S]*?)<\/nav>/);
  ok(!!nav, '위쪽 메뉴가 있다');
  const hrefs = nav ? [...nav[1].matchAll(/href="#([\w-]+)"/g)].map(m => m[1]) : [];
  ok(hrefs.length >= 5, `메뉴 항목 ${hrefs.length}개`);
  ok(hrefs.every(h => html.includes(`id="${h}"`)), '메뉴가 가리키는 자리가 모두 있다');
}

console.log('H) 프로젝트·데모 — 눌러 볼 수 있는 예시 화면');
ok(html.includes('id="projects"'), '프로젝트 마디가 있다');
ok(/href="#projects"/.test(html), '위쪽 메뉴에서 프로젝트로 갈 수 있다');
for (const k of ['pipeline', 'flow', 'result']) {
  ok(html.includes(`data-demo-tab="${k}"`), `탭 ${k} 이 있다`);
  ok(new RegExp(`id="panel-${k}"[^>]*role="tabpanel"`).test(html), `패널 ${k} 가 tabpanel`);
  ok(new RegExp(`aria-controls="panel-${k}"`).test(html), `탭 ${k} 가 자기 패널을 가리킨다`);
  ok(new RegExp(`id="tab-${k}"`).test(html) && new RegExp(`aria-labelledby="tab-${k}"`).test(html), `패널 ${k} 에 이름표가 붙어 있다`);
}
{
  const tabs = [...html.matchAll(/data-demo-tab="([a-z]+)"/g)].map(m => m[1]);
  const panels = [...html.matchAll(/data-demo-panel="([a-z]+)"/g)].map(m => m[1]);
  ok(tabs.length === 3 && tabs.join() === panels.join(), `탭과 패널이 1:1로 짝을 이룬다 (${tabs.join('·')})`);
}
ok(/<noscript>/.test(html), '자바스크립트가 꺼진 경우를 알린다');
ok(text.includes('예시 데이터'), '이 이름·수치가 예시 데이터라고 밝힌다');
ok(/aria-live="polite"/.test(html), '작업 기록이 화면 낭독기에 읽힌다');
{
  const btns = html.match(/<button[\s\S]*?>/g) || [];
  ok(btns.length >= 8 && btns.every(b => /type="button"/.test(b)), `버튼 ${btns.length}개 모두 type=button`);
}
ok(!/onclick|onchange|onsubmit/.test(js), '데모 스크립트에 인라인 이벤트가 없다');
ok(!/innerHTML|outerHTML|document\.write/.test(js), '데모 화면은 textContent 로만 만든다(주입 위험 없음)');
ok(/prefers-reduced-motion/.test(js), '동작 줄이기 설정을 스크립트도 존중한다');
ok(/aria-pressed/.test(js) && /aria-selected/.test(js), '눌린 상태를 스크린리더에 알린다');
ok(/has-js/.test(js) && /\.has-js/.test(css), '자바스크립트가 없으면 탭·버튼을 감춘다');
ok(/ArrowRight|ArrowLeft/.test(js), '탭을 방향키로도 옮길 수 있다');

console.log('I) 데모 더미데이터 — 가명·안전한 수치');
const jsText = js.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
for (const w of ['예시융합연구원', '예시대학교 산학협력단', '예시스타트업', '예시정밀', '예시파트너스']) ok(jsText.includes(w), `가명 예시: ${w}`);
// 실존 기관·회사와 겹치지 않도록 옛 예시 이름은 페이지·스타일·스크립트 어디에도 남기지 않는다(2026-12-18).
// 이름을 그대로 적으면 이 시험 파일 자체가 grep 에 걸리므로 조각을 이어 붙인다.
const OLD_NAMES = ['한빛' + '융합연구원', '서해' + '대학교', '노바' + '랩스', '대성' + '정밀', '케이비즈' + '파트너스'];
for (const src of [['페이지', html], ['스타일', css], ['스크립트', js]]) {
  for (const w of OLD_NAMES) ok(!src[1].includes(w), `${src[0]}에 옛 기관명 0건: ${w}`);
}
ok(text.includes('기관 이름은 모두 지어낸 이름이며 실제와 무관합니다'), '데모 옆에 가명 안내 한 줄이 있다');
for (const w of BANNED) ok(!jsText.includes(w), `데모에도 금지 표현 없음: ${w}`);
for (const w of ['보험설계', '보험 설계', '스마트스토어', '묘한살림', '부업', '체크리스트', '노션 AX']) {
  ok(!jsText.includes(w), `데모에도 넣지 않은 것: ${w}`);
}
for (const w of ['플래너북', '가계부', '콘텐츠 허브', 'AI 비서실', '김민준', '박서연', '이도현']) {
  ok(!jsText.includes(w), `데모 데이터에 개인·부업 없음: ${w}`);
}
for (const s of ['1,239', '2,960', '1,012', '171.9', '34.1%', '21억 2,960']) ok(!jsText.includes(s), `데모에도 끝자리 실측값 없음: ${s}`);
ok(!/01[016789][-. ]?\d{3,4}[-. ]?\d{4}/.test(jsText), '데모 데이터에 휴대전화 번호 없음');
ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(jsText), '데모 데이터에 메일 주소 없음');

console.log('J) 툴 화면 목업 — 창 프레임·사이드바·KPI·목록·상세·슬랙·문서');
ok(/class="app"/.test(html) && /class="app-bar"/.test(html), '앱 창 프레임(타이틀바)이 있다');
ok(/class="app-side"/.test(html), '왼쪽 메뉴(사이드바)가 있다');
for (const f of ['all', 'week', 'renew', 'research', 'univ', 'startup', 'voucher', 'agency']) {
  ok(html.includes(`data-filter="${f}"`), `사이드바 묶음: ${f}`);
}
ok((html.match(/class="kpi-c"/g) || []).length === 4, 'KPI 카드 4칸');
ok((html.match(/data-cell="name"/g) || []).length === 5, '리드 목록 5줄');
ok((html.match(/class="badge tone-/g) || []).length >= 6, '단계 뱃지');
ok(/data-pipe="points"/.test(html) && /data-pipe="todo"/.test(html) && /data-pipe="draft"/.test(html), '상세 패널(포인트·확인 목록·메일 창)');
ok(/data-pipe="search"/.test(html), '검색 입력이 있다');
ok(/class="arch"/.test(html) && (html.match(/class="arch-node"/g) || []).length === 4, '구조 그림 노드 4개(트리거·판정·기록·알림)');
ok((html.match(/class="chip7"/g) || []).length === 7, '일곱 단계 칩');
ok(/class="win slack"/.test(html) && text.includes('# sales-alert'), '슬랙 채널 창');
ok(/class="win doc"/.test(html) && /data-flow="docItems"/.test(html), '문서 미리보기 창');
ok((html.match(/data-msg="/g) || []).length === 8, '실행마다 다른 슬랙 메시지 카드 4장씩');
ok((html.match(/class="tool"/g) || []).length === 7, '도구 7장(왜·어떻게·달라진 것)');
ok(/class="spec"/.test(html) && text.includes('어떻게 짰나'), '도구별 설계 표');
ok(/class="chart-cols"/.test(html) && (html.match(/class="chart-col[ "]/g) || []).length === 2, '전후 차트 두 벌');
ok(text.includes('27%') && text.includes('40%'), '전후 전환율이 차트에 있다');
ok(/@container \(min-width: 660px\)/.test(css) && /container-type: inline-size/.test(css), '창 폭에 따라 상세를 옆에 붙이는 규칙');
ok(/\.win \{/.test(css) || /\.win\b/.test(css), '창 공통 모양 규칙');

console.log(`\n포트폴리오 페이지: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
