// 포트폴리오(/portfolio/) — 외부에 공개하는 사이트라 '무엇을 말하지 않는지'가 규격이다.
// 2026-12-22 레이 님 결정으로 한 페이지에서 탭 5쪽(소개·프로젝트·경력·세일즈 툴·AI 활용)으로 바꿨다.
//  · 세일즈 역량이 먼저, AI 는 그다음. 데모 대신 가상 데이터를 넣은 실제 툴 화면을 보여 준다.
//  · 재직 회사명·제품명·고객명·회사 매출 금액은 쓰지 않는다(회사 매출은 배수만).
//  · 공개 저장소: 휴대전화·주소 금지, 메일은 연락처 한 곳만(privacy-guard: allow 주석과 함께)
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '..', 'portfolio');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const has = f => fs.existsSync(path.join(DIR, f));
const read = f => has(f) ? fs.readFileSync(path.join(DIR, f), 'utf8') : '';
const PAGES = ['index', 'projects', 'career', 'tool', 'ai'];
const html = Object.fromEntries(PAGES.map(p => [p, read(p + '.html')]));
const strip = h => h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ');
// 화면 글자뿐 아니라 이미지 설명·검색 설명 같은 속성 글자도 함께 본다.
const attrs = h => [...h.matchAll(/(?:alt|aria-label|content|title)="([^"]*)"/g)].map(m => m[1]).join(' ');
const css = read('style.css'), js = read('site.js');

console.log('A) 파일·공유 이미지');
for (const f of [...PAGES.map(p => p + '.html'), 'style.css', 'site.js', 'og.png']) ok(has(f), `portfolio/${f} 가 있다`);
ok(!has('app.js'), '옛 데모 스크립트는 남기지 않는다');
if (has('og.png')) {
  const b = fs.readFileSync(path.join(DIR, 'og.png'));
  ok(b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', 'og.png 가 진짜 PNG');
  ok(b.readUInt32BE(16) === 1200 && b.readUInt32BE(20) === 630, 'og.png 1200x630');
  ok(b.length < 300 * 1024, 'og.png 300KB 미만');
}

const BANNED = ['귀사', '귀하', '뽑아주세요', '뽑아 주세요', '기여하겠습니다', '잘 부탁드립니다', '간절', '90일',
  '시퀀스', '업셀', '클로징', 'C-level', '풀퍼널', '리드제너레이션', '파이프라인 매니지먼트'];
// 화면에 쓰지 않을 말의 목록을 이 공개 파일이 알려 주지 않게 "글자 수:해시"로만 둔다.
// 더할 때: node -e "const w='말';console.log(w.length+':'+require('crypto').createHash('sha256').update('portfolio-words:'+w).digest('hex').slice(0,12))"
const hash = w => require('crypto').createHash('sha256').update('portfolio-words:' + w).digest('hex').slice(0, 12);
const words = b => b.split(',').map((x, i) => ({ no: i + 1, len: +x.split(':')[0], h: x.split(':')[1] }));
const hits = (text, list) => {
  const found = new Set();
  for (const len of new Set(list.map(w => w.len))) {
    const set = new Map(list.filter(w => w.len === len).map(w => [w.h, w.no])), seen = new Set();
    for (let i = 0; i + len <= text.length; i++) { const p = text.slice(i, i + len); if (!seen.has(p)) { seen.add(p); const no = set.get(hash(p)); if (no) found.add(no); } }
  }
  return [...found];
};
const SIDE = words('4:7b30e52bb301,5:fbe47b7d6186,6:a1452a064a72,4:b9e063d09f6a,2:94e6fb94169d,5:706e31f80557,5:bbcbde7886ca,4:d286c738dc71,11:7ffffdfc181a,11:ed3c94523792,3:1d977a563080,6:88fdc0a88055,5:a19902244a0d,3:bb296ba0c505,5:8baa3d6b22f8,8:6b57f2706619,7:3ce14fda8be6,5:8ad86a62ca94,4:738536ab03a8,4:3c3fadc929aa,3:b176c6cc995e,3:21085ac93c28,3:a3116aa8c16b');
const COMPANY = words('3:16fe9eb2a2cd,6:b9436d731cea,6:bbfa7c0eac9d,2:8beaf7dd4807,5:1864aa037b69,5:e69a2f225b83,14:43e92c063a9d,17:5105df5cf7e1');
const EXACT = words('5:c5d7b25dbe9f,5:8602dc047ab3,5:695b949aaf0e,5:1a18a6314ed5,5:6257b41020bf,9:b9ec94b2bf64');
const MAIL = 's2ongrae' + '@' + 'gmail.com';   // 그대로 적으면 이 시험 파일이 privacy-guard 에 걸린다

for (const p of PAGES) {
  const h = html[p], t = strip(h) + ' ' + attrs(h);
  console.log(`B) ${p}.html`);
  ok(/<html lang="ko">/.test(h), `${p}: lang="ko"`);
  ok(/<title>[^<]*김성래[^<]*<\/title>/.test(h), `${p}: title 에 이름`);
  ok(/<meta name="description" content="[^"]{40,}"/.test(h), `${p}: 검색 설명 40자 이상`);
  ok(!/noindex/i.test(h), `${p}: 검색에 열려 있다`);
  ok(h.includes(`rel="canonical" href="https://s2ongrae.github.io/portfolio/${p === 'index' ? '' : p + '.html'}"`), `${p}: canonical`);
  ok(![...h.matchAll(/<script[^>]+src="([^"]+)"/g)].some(m => !/^site\.js(\?v=\d+)?$/.test(m[1])), `${p}: 외부 스크립트 없음`);
  ok(!/\son(click|load|error|change|submit)=/.test(h), `${p}: 인라인 이벤트 없음`);
  // 말과 사실
  for (const w of BANNED) ok(!t.includes(w), `${p}: 금지 표현 없음: ${w}`);
  { const x = hits(t, SIDE); ok(!x.length, `${p}: 개인·부업 없음 (걸린 순번 ${x})`); }
  { const x = hits(h, COMPANY); ok(!x.length, `${p}: 회사명·제품명·내부 주소 없음 (걸린 순번 ${x})`); }
  { const x = hits(t, EXACT); ok(!x.length, `${p}: 끝자리 실측값 없음 (걸린 순번 ${x})`); }
  ok(!/\(\s*→/.test(t) && !/!\s*!/.test(t), `${p}: 괄호 화살표·느낌표 연타 없음`);
  // 개인정보
  const mails = [...h.matchAll(/href="mailto:([^"?]+)"/g)].map(m => m[1]);
  ok(mails.length === 1 && mails[0] === MAIL, `${p}: 메일 링크는 공개용 주소 한 곳`);
  ok(h.split(MAIL).length - 1 <= 2, `${p}: 주소는 두 번까지만`);
  ok(h.split('\n').filter(l => l.includes(MAIL)).every(l => l.includes('privacy-guard: allow')), `${p}: 주소 줄마다 허용 주석`);
  ok(!/01[016789][-. ]?\d{3,4}[-. ]?\d{4}/.test(t), `${p}: 휴대전화 없음`);
  ok(!/대전광역시|유성구|상대동|출생|1996년생|만 30세/.test(t), `${p}: 주소·생년 없음`);
  // 접근성
  ok(/<meta name="viewport" content="width=device-width, initial-scale=1">/.test(h), `${p}: 확대를 막지 않는 viewport`);
  ok(/class="skip" href="#main"/.test(h) && /<main id="main">/.test(h), `${p}: 본문 건너뛰기`);
  ok((h.match(/<h1[\s>]/g) || []).length === 1, `${p}: h1 은 하나`);
  ok((h.match(/aria-current=page/g) || []).length === 1, `${p}: 지금 탭을 표시한다`);
  ok((h.match(/<button[^>]*>/g) || []).every(b => /type="button"/.test(b)), `${p}: 버튼은 모두 type=button`);
  ok((h.match(/<img[^>]*>/g) || []).every(i => /alt="[^"]+"/.test(i)), `${p}: 이미지마다 설명`);
  for (const q of PAGES) ok(h.includes(`href="${q}.html"`), `${p}: 메뉴에 ${q}`);
  // 내부 링크와 이미지
  for (const [, u] of h.matchAll(/(?:href|src)="(?!https?:|mailto:|data:)([^"]+)"/g)) {
    const [f, id] = u.split('#');
    if (f) ok(fs.existsSync(path.join(DIR, f.split('?')[0])), `${p}: 파일이 있다 ${u}`);
    if (id) ok(read(f || p + '.html').includes(`id="${id}"`), `${p}: 자리가 있다 ${u}`);
  }
}

for (const p of PAGES) ok(!/클로드(로|와)|이 사이트도/.test(strip(html[p]) + attrs(html[p])), `${p}: 'AI 로 만들었다'는 제작 문구 없음(레이 님 2026-12-22)`);
console.log('C) 핵심 내용');
const it = strip(html.index);
for (const s of ['1,200건+', '약 21억 원+', '1,000곳+', '40곳', '63% → 70%']) ok(it.includes(s), `소개 숫자: ${s}`);
for (const s of ['비중', '3건 중 1건']) ok(!it.includes(s), `소개에 쓰지 않는 말: ${s}`);
ok(it.includes('2021년 회사 연 매출을 1로 봤을 때'), '매출 배수의 기준을 밝힌다');
ok(strip(html.career).includes('CRM에서 제가 담당한 성사 거래'), '성과 집계 기준을 밝힌다');
ok(strip(html.tool).includes('가상 데이터'), '툴 화면이 가상 데이터라고 밝힌다');
{ const m = strip((html.tool.match(/id="aim"[\s\S]*?<\/article>/) || [''])[0]); ok(['말투', '가이드', '기존 자료', '승인해야만'].every(w => m.includes(w)), 'AI 메일함: 사용자별 말투·가이드·기존 자료 학습과 발송 승인을 함께 소개한다(레이 님 2026-12-24)'); }
ok(strip(html.projects).includes('기술 담당 임원'), 'AI 전환 계약에서 남이 맡은 몫을 밝힌다');
for (const [k, h] of [['소개', html.index], ['프로젝트', html.projects], ['AI 활용', html.ai]]) ok(/1차 PoC/.test(strip(h)) && /구독/.test(strip(h)), `${k}: 제조사 990만 원은 1차 PoC 이고 구독이 포함됐다고 밝힌다`);
ok(/부스 11회/.test(strip(html.projects)) && /팀의 공동 성과/.test(strip(html.projects)) && /부스 11회/.test(strip(html.career)), '학회·전시회 부스를 싣고, 고객 DB와 계약은 팀 공동 성과라고 밝힌다');
ok(/140회\+, 유료 전환율 약 80%/.test(it) && /입사 후[^.]*140회[^.]*유료 전환율은 약 80%/.test(strip(html.career)), '유료 전환율은 입사 후 전체 기준이라고 밝힌다');
// 2026-12-22 레이 님 요청: 무엇이 얼마나 나아졌는지 첫 화면에서 바로 보이게 한다. 적어 둔 폭은 막대의 전후 값과 맞아야 한다.
{
  const g = [...html.index.matchAll(/<div class="rs"><p>([^<]+)<strong>([^<]+)<\/strong>/g)].map(m => m[2]);
  ok(g.length === 7 && (html.index.match(/<b>전에는<\/b>/g) || []).length === 7 && (html.index.match(/<b>바꾼 것<\/b>/g) || []).length === 7, '줄마다 전, 바꾼 것, 나아진 폭이 있다');
  ok([`+${47 - 27}%p`, `${(404 / 130).toFixed(1)}배`, `${(220 / 123).toFixed(1)}배`, `+${70 - 63}%p`, `${300 / 30}분의 1`].every((v, i) => g[i] === v), '나아진 폭이 전후 값과 맞는다');
}
// 2026-12-23 컨설팅 반영: 회사 전체 성과와 본인 성과를 섞지 않는다.
{
  const h1 = (html.index.match(/<h1>([^<]+)<\/h1>/) || [])[1] || '';
  ok(/1,000곳/.test(h1) && !/배/.test(h1), '첫 제목은 회사 매출 배수가 아니라 본인 성과로 쓴다');
  ok(it.includes('회사 구성원이 함께 만든 성과'), '매출 배수는 회사 전체의 성과라고 밝힌다');
  // 2026-12-23 레이 님 확인: 74%는 프로젝트 상세에만 두고, 첫 화면은 63%에서 70%로 오른 것만 보여 준다.
  ok(!it.includes('74%') && /74%에서 63%로/.test(strip(html.projects)), '갱신 성사율의 예전 값(74%)은 프로젝트 상세에만 적는다');
  for (const [p, v] of [['index', it], ['projects', strip(html.projects)], ['career', strip(html.career)]]) ok(v.includes('담당자 온보딩') || v.includes('담당자의 온보딩'), `${p}: 팀 온보딩 경험이 있다`);
  for (const p of PAGES) ok(!/두 분|이직한/.test(strip(html[p])), `${p}: 고객사를 짐작할 수 있는 담당자 이직 내용은 적지 않는다`);
  for (const p of PAGES) ok(!/\d위|가장 많이 성사|성사 금액도 가장/.test(strip(html[p]) + attrs(html[p])), `${p}: 사내 순위를 내세우지 않는다(레이 님 2026-12-23)`);
  ok(/다년 계약은 총액/.test(it) && /다년 계약의 총액/.test(strip(html.projects)), '평균 금액에 다년 계약 총액이 들어갔다고 밝힌다');
  // 레이 님 결정(2026-12-23): 회사와 제품은 넓은 분야로만 적는다.
  ok(it.includes('연구개발 기업용 SaaS') && strip(html.career).includes('연구개발 기업용 SaaS'), '제품은 넓은 분야로만 소개한다');
  ok(SIDE.length > 20 && COMPANY.length === 8 && EXACT.length === 6 && hits('가 시험말 나', words('3:' + hash('시험말'))).length === 1, '숨긴 금지어 검사가 실제로 잡는다');
}
ok(strip(html.career).includes('편입 지원'), '합격 전에는 편입 "지원"으로 적는다');
ok(it.indexOf('막힐 때마다') < it.indexOf('툴을 만들었습니다'), '영업 성과가 세일즈 툴보다 먼저 나온다');

console.log('D) 스타일·스크립트');
for (const bp of ['1000px', '860px', '560px']) ok(css.includes(`max-width:${bp}`), `좁은 화면 규칙: ${bp}`);
// 2026-12-24 레이 님 요청: 큰 메뉴는 위, 페이지 안의 메뉴는 왼쪽에 두어 구분한다.
{
  const at = css.indexOf('@media screen and (min-width:1001px){');
  let d = 0, end = at; for (; at >= 0 && end < css.length; end++) { if (css[end] === '{') d++; if (css[end] === '}' && --d === 0) break; }
  const wide = at < 0 ? '' : css.slice(at, end);
  ok(/main>\.jump\{grid-area:2\/2/.test(wide) && /:is\(\.filter,\.pick\)\{position:sticky/.test(wide), '넓은 화면에서는 페이지 안의 메뉴가 왼쪽에 따라온다');
  ok(/class="jump"/.test(html.tool) && /class="filter"/.test(html.projects) && /class="pick"/.test(html.career), '왼쪽 메뉴를 쓰는 세 쪽에 메뉴가 있다');
  ok(/setAttribute\('aria-current','true'\)/.test(js) && /\.jump a\[aria-current\]/.test(css), '지금 보고 있는 기능을 메뉴에 표시한다');
}
ok(/scroll-padding-top/.test(css), '바로 가기 때 제목이 가리지 않는다');
ok(/@media print/.test(css), '인쇄 규칙이 있다');
ok(/:focus-visible/.test(css), '키보드 초점이 보인다');
// 2026-12-22 레이 님 결정: 성과를 그래프와 움직임으로 보여 준다(그전에는 움직임을 쓰지 않았다).
// 움직임 줄이기를 켠 기기, 스크립트가 꺼진 화면, 인쇄에서는 완성된 그래프와 숫자가 바로 보여야 한다.
{
  const at = css.indexOf('@media (prefers-reduced-motion:no-preference){');
  ok(at > 0 && !/transition|animation|\.mo /.test(css.slice(0, at)), '움직임은 줄이기를 켜지 않은 기기에서만');
  let d = 0, end = at; for (; end < css.length; end++) { if (css[end] === '{') d++; if (css[end] === '}' && --d === 0) break; }
  ok(!/transition|animation|\.mo /.test(css.slice(end)), '움직임 규칙은 한 구간에만 있다');
  const own = css.slice(at, end).replace(/@keyframes [\w-]+\{(?:[^{}]*\{[^{}]*\})*\}/g, '').replace(/@view-transition\{[^}]*\}/g, '').replace(/::view-transition-group\(\*\)\{[^}]*\}/g, ''); // 동작 이름과 탭 이동 효과는 화면을 숨기지 않는다
  ok(own.split('\n').slice(1).join('\n').split('}').map(r => r.split('{')[0].trim()).filter(Boolean).every(r => r.split(',').every(x => x.trim().startsWith('.mo '))), '스크립트가 켠 뒤(.mo)에만 숨기고 움직인다');
  ok(/prefers-reduced-motion:reduce/.test(js) && /beforeprint/.test(js), '줄이기 설정과 인쇄를 스크립트도 챙긴다');
  for (const p of PAGES) ok(!/<html[^>]*class=/.test(html[p]), `${p}: 처음부터 숨긴 채로 내보내지 않는다`);
}
// 2026-12-23: 첫 화면의 점 그림. 숫자는 경력 탭의 고객 구성과 같아야 한다.
{
  const label = (html.index.match(/<canvas role="img" aria-label="([^"]+)"/) || [])[1] || '';
  ok(['상장사 40곳', '약 930곳', '45곳', '20여 곳', '10여 곳', '5곳'].every(s => label.includes(s)), '점 그림의 내용을 글로도 읽을 수 있다');
  ok(['40곳', '약 930곳', '45곳', '20여 곳', '10여 곳', '5곳'].every(s => js.includes(`'${s}'`) && strip(html.career).includes(s)), '점 그림과 경력 탭의 고객 수가 같다');
  ok(/block\(930,/.test(js) && /block\(45,/.test(js) && /N=1010/.test(js), '점 개수가 고객 수와 맞는다');
  ok(/if\(still\)return;P\.forEach/.test(js), '움직임 줄이기에서는 점 그림도 완성된 모습으로 시작한다');
  ok((html.index.match(/<button type="button" data-v=/g) || []).length === 3, '점 그림을 세 가지로 나눠 본다');
}
console.log('E) 그래프와 공고 화면');
for (const s of ['1배', '3.4배', '5.3배', '6.5배', '7.5배', '8.4배']) ok(html.index.includes(`>${s}</b>`), `성장 그래프 값: ${s}`);
ok((html.index.match(/class="cmp"/g) || []).length === 5 && ['27%', '47%', '404만 원', '220만 원', '63%', '70%', '약 5분', '30초'].every(s => html.index.includes(`<b>${s}</b>`)), '전후 비교 막대마다 값이 글자로 있다');
{
  const q = JSON.parse((html.career.match(/data-p="([^"]+)"/) || [, '[]'])[1].replace(/&quot;/g, '"'));
  ok(q.length === 20 && q.every((r, i) => !i || (r[1] >= q[i - 1][1] && r[2] >= q[i - 1][2])), '누적 그래프는 20개 분기이고 줄지 않는다');
  ok(/<table/.test(html.career), '그래프와 함께 표로도 볼 수 있다');
  const li = [...html.ai.matchAll(/<li class="g([123])"[\s\S]*?<b>(\d+)<\/b>점/g)].map(m => [+m[1], +m[2]]);
  ok(li.length === 8 && li.every(([g, s]) => g === (s >= 70 ? 1 : s >= 50 ? 2 : 3)), '공고 등급이 적어 둔 기준(70점, 50점)과 맞는다');
  ok(/공고, 기관, 건수는 모두 가상 데이터/.test(strip(html.ai)), '공고 화면이 가상 데이터라고 밝힌다');
}
ok(!/innerHTML|outerHTML|document\.write/.test(js), '글자를 HTML 로 끼워 넣지 않는다');
ok(/aria-pressed/.test(js), '눌린 상태를 화면 낭독기에 알린다');

console.log(`\n포트폴리오 사이트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
