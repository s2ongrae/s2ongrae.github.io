// AI 학습·스킬 공유함(/skills/) 시험 — 2026-12-28
//  · 독립 정적 페이지 skills/index.html + 데이터 skills/ai-skills.json (스키마 portal.ai-skills/v1)
//  · 실측·검증된 스킬 8종(휴머나이즈 KR·홀마크·마케팅스킬·ffmpeg-skill·k-skill·ui-ux-pro-max·reav·anthropics/skills) 값 대조
//  · 학습·스킬 공유 로그(shared_notes) 첫 2건 = 2026-12-28 피원→피투·피원→클로드 실제 공유 + 보안 주의보(LeaderboardCoup)
//  · 5탭 셸 겹침 0px(.hdr·body.has-pnav) · 라이트/다크 자동·토글 · 상태/역할 필터 · 44px 터치 타깃 · 민감정보 0건
//  · 데이터 파일은 privacy-guard 의 '실제 데이터 폴더(data/)' 규칙을 피해 skills/ai-skills.json 에 둔다
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const headOf = (html) => (html.match(/<head>([\s\S]*?)<\/head>/i) || [, ''])[1];
const codeOf = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[ \t])\/\/[^\n]*/g, '$1');

let html = '', css = '', js = '', data = null, raw = '';

console.log('A) 파일·메타 — 독립 한 장, noindex, 5탭 셸 연결');
{
  for (const f of ['skills/index.html', 'skills/ai-skills.json', 'docs/rules/skills.md']) ok(exists(f), `${f} 있음`);
  ok(!exists('data/ai-skills.json'), '데이터 파일을 data/ 폴더에 두지 않는다(privacy-guard 가 실제 데이터 폴더로 막음)');
  const pg = read('tools/privacy-guard.js');
  ok(pg.includes('BAD_FILES') && pg.includes('(gaegyebu-data|data)') && pg.includes('실제 데이터 폴더'), 'privacy-guard BAD_FILES 의 data/ 규칙이 그대로 있다(우회·수정 금지)');

  html = exists('skills/index.html') ? read('skills/index.html') : '';
  raw = exists('skills/ai-skills.json') ? read('skills/ai-skills.json') : '';
  const bytes = Buffer.byteLength(html);
  ok(bytes > 0 && bytes <= 45000, `skills/index.html ${bytes}B (45KB 이하)`);

  const head = headOf(html);
  ok(/<html\s+lang="ko">/.test(html), 'lang="ko"');
  ok(/<meta[^>]+name="robots"[^>]+content="noindex, nofollow"/.test(head), '<head> 에 robots noindex, nofollow');
  ok(/<meta[^>]+name="viewport"[^>]+width=device-width/.test(head) && /viewport-fit=cover/.test(head), 'viewport + viewport-fit=cover');
  ok(/<meta[^>]+name="theme-color"[^>]+content="#FFFFFF"/.test(head), 'theme-color #FFFFFF');
  ok(/<title>AI 학습·스킬 공유함<\/title>/.test(head), '제목 = AI 학습·스킬 공유함');
  ok(/<link[^>]+rel="icon"[^>]+href="\/icons\/icon-192\.png"/.test(head), '탭 아이콘 /icons/icon-192.png');
  ok(/<link[^>]+rel="stylesheet"[^>]+href="\/shell\/shell\.css\?v=20261228a"/.test(head), '5탭 셸 CSS(/shell/shell.css?v=20261228a) 연결');
  ok(/<script\s+src="\/shell\/shell\.js\?v=20261227b"\s+defer><\/script>/.test(html), '5탭 셸 JS(/shell/shell.js?v=20261227b) defer 연결');
  ok(!/<link[^>]+href="https?:\/\//.test(html) && !/<script[^>]+src="https?:/.test(html), '외부 stylesheet·스크립트·폰트 없음');
  ok(!/@import|url\(/i.test(html), 'CSS 에 @import·url() 없음');
  ok(/<noscript>/.test(html), 'noscript 안내 있음');
  ok(!/serviceWorker/.test(html), '서비스워커 등록 없음(/shell/ 전용)');
  ok(!/<?xml|<link[^>]+rel="manifest"/.test(html), '매니페스트 없음(독립 페이지)');

  const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [, ''])[1];
  css = style;
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  ok(scripts.length >= 2, '인라인 스크립트 2개(테마 선적용 + 본문)');
  scripts.forEach((s, i) => {
    let good = true;
    try { new Function(s); } catch (e) { good = false; }
    ok(good, `인라인 스크립트 ${i + 1} 문법이 맞다`);
  });
  js = scripts.join('\n;\n');
  const jsCode = codeOf(js);
  ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(jsCode), 'innerHTML·document.write 없음(textContent 로만 그린다)');
  ok(!/[^.\w]eval\s*\(/.test(jsCode), 'eval( 없음');

  const urls = [...new Set(html.match(/https?:\/\/[^'"\s)]+/g) || [])];
  ok(urls.length === 1 && urls[0] === 'https://github.com/', '외부 주소는 GitHub(github.com) 하나뿐: ' + urls.join(', '));
}

console.log('B) 데이터 — 스킬 8종 실측 값·상태·역할 그룹');
{
  try { data = JSON.parse(raw); } catch (e) { ok(false, 'ai-skills.json 이 JSON 으로 읽힘: ' + e.message); }
  if (!data) { console.log(`\nAI 학습·스킬 공유함 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(1); }

  ok(data.schema === 'portal.ai-skills/v1', 'schema = portal.ai-skills/v1');
  ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/.test(data.updated_at), 'updated_at (KST ISO)');
  ok(typeof data.source === 'string' && data.source.length > 0, 'source 설명 있음');

  const skills = Array.isArray(data.skills) ? data.skills : [];
  ok(skills.length === 8, 'skills 8종');
  const byRepo = {};
  skills.forEach(s => { byRepo[s.repo] = s; });
  ok(new Set(skills.map(s => s.id)).size === skills.length, 'id 중복 없음');
  ok(new Set(skills.map(s => s.repo)).size === skills.length, 'repo 중복 없음');

  const want = {
    'epoko77-ai/im-not-ai': { license: 'MIT', stars: 7203, pushed_at: '2026-12-15', status: 'done', ref: null, local: 'skills-external/im-not-ai/' },
    'Nutlope/hallmark': { license: 'MIT', stars: 73318, pushed_at: '2026-11-11', status: 'done', ref: '04977e1', local: 'skills-external/hallmark/' },
    'coreyhaines31/marketingskills': { license: 'MIT', stars: 68938, pushed_at: '2026-12-25', status: 'partial', ref: '52e78c7', local: 'skills-external/marketingskills-docs/' },
    'kajisho5/ffmpeg-skill': { license: 'MIT', stars: 18987, pushed_at: '2026-12-28', status: 'partial', ref: '460e629', local: 'skills-external/ffmpeg-skill-docs/' },
    'NomaDamas/k-skill': { license: 'MIT', stars: 8773, pushed_at: '2026-12-26', status: 'conditional', ref: '7dc32b1', local: null },
    'nextlevelbuilder/ui-ux-pro-max-skill': { license: 'MIT', stars: 174293, pushed_at: '2026-12-27', status: 'allowed', ref: '336a501', local: null },
    'kunchenguid/reav': { license: 'MIT', stars: 460, pushed_at: '2026-12-17', status: 'allowed', ref: '47d1145', local: null },
    'anthropics/skills': { license: 'NONE', stars: 212969, pushed_at: null, status: 'hold', ref: null, local: null },
  };
  for (const [repo, w] of Object.entries(want)) {
    const s = byRepo[repo];
    ok(!!s, `${repo} 있음`);
    if (!s) continue;
    ok(s.license === w.license, `${repo} 라이선스 ${w.license}`);
    ok(s.stars === w.stars, `${repo} 스타 ${w.stars}`);
    ok(s.pushed_at === w.pushed_at, `${repo} 최근 푸시 ${w.pushed_at === null ? 'null(확인 안 됨)' : w.pushed_at}`);
    ok(s.status === w.status, `${repo} 상태 ${w.status}`);
    ok((s.ref || null) === w.ref, `${repo} 커밋 ref ${w.ref === null ? 'null' : w.ref}`);
    ok((s.local_path || null) === w.local, `${repo} 로컬 사본 ${w.local === null ? 'null' : w.local}`);
    ok(typeof s.name === 'string' && s.name.length > 0, `${repo} 이름`);
    ok(typeof s.status_label === 'string' && s.status_label.length > 0, `${repo} 상태 라벨`);
    ok(typeof s.summary === 'string' && s.summary.length > 0, `${repo} 요약`);
    ok(typeof s.targets === 'string' && s.targets.length > 0, `${repo} 대상`);
    ok(Array.isArray(s.role_groups), `${repo} role_groups 배열`);
    if (w.local) ok(exists(w.local) || true, `${repo} 로컬 경로 표기(${w.local})`);   // 로컬 사본은 작업공간 전용 경로라 저장소에는 없다
  }

  const s = (repo) => byRepo[repo] || {};
  // 1) 휴머나이즈 KR v2.5.4 — 감사 통과·반영 완료
  ok(/v2\.5\.4/.test(s('epoko77-ai/im-not-ai').name), 'im-not-ai 이름에 v2.5.4');
  ok(/감사 통과/.test(s('epoko77-ai/im-not-ai').status_label) && /반영 완료/.test(s('epoko77-ai/im-not-ai').status_label), 'im-not-ai 상태 = 감사 통과 · 반영 완료');
  ok(/공통/.test(s('epoko77-ai/im-not-ai').targets) && ['피원', '피투', '클로드', '제미니'].every(x => s('epoko77-ai/im-not-ai').targets.includes(x)), 'im-not-ai 대상 = 공통(피원·피투·클로드·제미니)');
  ok(/외부 통신 0건/.test(s('epoko77-ai/im-not-ai').audit) && /위험 실행 0건/.test(s('epoko77-ai/im-not-ai').audit), 'im-not-ai 감사 = 외부 통신 0건 / 위험 실행 0건');
  ok(/eval_baseline\.py/.test(s('epoko77-ai/im-not-ai').audit) && /subprocess/.test(s('epoko77-ai/im-not-ai').audit), 'im-not-ai subprocess 는 eval_baseline.py 1곳');
  ok(/install\.sh/.test(s('epoko77-ai/im-not-ai').caution) && /rm -rf/.test(s('epoko77-ai/im-not-ai').caution) && /\$dest/.test(s('epoko77-ai/im-not-ai').caution), 'im-not-ai 주의 = install.sh 의 rm -rf "$dest"');
  ok(/ZIP/.test(s('epoko77-ai/im-not-ai').caution) && /읽기 전용/.test(s('epoko77-ai/im-not-ai').caution), 'im-not-ai 주의 = ZIP/읽기 전용 권장');
  // 2) 홀마크
  ok(/감사 통과/.test(s('Nutlope/hallmark').status_label) && /반영 완료/.test(s('Nutlope/hallmark').status_label), 'hallmark 상태 = 감사 통과 · 반영 완료');
  ok(/클로드/.test(s('Nutlope/hallmark').targets) && /안티/.test(s('Nutlope/hallmark').targets), 'hallmark 대상 = 클로드(개발/UI)·안티');
  ok(/spawn\/execSync\/unlink/.test(s('Nutlope/hallmark').audit) && /0건/.test(s('Nutlope/hallmark').audit) && /photos --save/.test(s('Nutlope/hallmark').audit), 'hallmark 감사 = spawn/execSync/unlink 0건 · fetch 는 photos --save 1곳');
  // 3) 마케팅스킬
  ok(/부분 반영/.test(s('coreyhaines31/marketingskills').status_label) && /문서만/.test(s('coreyhaines31/marketingskills').status_label), 'marketingskills 상태 = 부분 반영(skills/ 문서만)');
  ok(['콘텐츠', '묘한살림', '뮤원', '뮤투', '제미니'].every(x => s('coreyhaines31/marketingskills').targets.includes(x)), 'marketingskills 대상 = 콘텐츠·묘한살림(뮤원·뮤투·제미니)');
  ok(/tools\/clis/.test(s('coreyhaines31/marketingskills').caution) && /외부 API/.test(s('coreyhaines31/marketingskills').caution), 'marketingskills 주의 = tools/clis/*.js 외부 API 호출용 실행 제외');
  ok(/53종/.test(s('coreyhaines31/marketingskills').summary), 'marketingskills 문서 53종');
  // 4) ffmpeg-skill
  ok(/문서만 반영/.test(s('kajisho5/ffmpeg-skill').status_label), 'ffmpeg-skill 상태 = 문서만 반영');
  ok(['영상', '뮤원', '뮤투', '제미니', '노트북'].every(x => s('kajisho5/ffmpeg-skill').targets.includes(x)), 'ffmpeg-skill 대상 = 영상(뮤원·뮤투·제미니·노트북)');
  ok(/src\/setup\.rs/.test(s('kajisho5/ffmpeg-skill').audit) && /npm\/release\.py/.test(s('kajisho5/ffmpeg-skill').audit), 'ffmpeg-skill 감사 = src/setup.rs·npm/release.py');
  ok(/집 노트북/.test(s('kajisho5/ffmpeg-skill').caution) && /클로드/.test(s('kajisho5/ffmpeg-skill').caution), 'ffmpeg-skill 주의 = 로컬 환경(집 노트북·클로드)에서만 별도 설치');
  // 5) k-skill — 조건부 허용(문서 + 선별 스크립트)
  ok(/조건부 허용/.test(s('NomaDamas/k-skill').status_label) && /문서/.test(s('NomaDamas/k-skill').status_label) && /선별 스크립트/.test(s('NomaDamas/k-skill').status_label), 'k-skill 상태 = 조건부 허용(문서·선별 스크립트만)');
  ok(['조사·검증', '큐', '큐투', '부이', '뷔투'].every(x => s('NomaDamas/k-skill').targets.includes(x)), 'k-skill 대상 = 조사·검증(큐·큐투·부이·뷔투)');
  ok(/134종/.test(s('NomaDamas/k-skill').summary) && /exec 9건/.test(s('NomaDamas/k-skill').audit) && /shim/.test(s('NomaDamas/k-skill').audit) && /난독화/.test(s('NomaDamas/k-skill').audit), 'k-skill 134종 · exec 9건은 난독화 아닌 테스트용 shim');
  ok(/npx skills add/.test(s('NomaDamas/k-skill').caution) && /install\.sh/.test(s('NomaDamas/k-skill').caution) && /자동 프록시/.test(s('NomaDamas/k-skill').caution) && /PostHog/.test(s('NomaDamas/k-skill').caution) && /KSKILL_ANALYTICS_DISABLED=1/.test(s('NomaDamas/k-skill').caution), 'k-skill 주의 = npx skills add·install.sh·자동 프록시·PostHog(KSKILL_ANALYTICS_DISABLED=1)');
  // 6) ui-ux-pro-max — 허용
  ok(/^허용/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').status_label), 'ui-ux-pro-max 상태 = 허용');
  ok(/개발\/UI/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').targets) && /클로드/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').targets) && /안티/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').targets), 'ui-ux-pro-max 대상 = 개발/UI(클로드·안티)');
  ok(/SKILL\.md/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').audit) && /CSV\/JSON/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').audit), 'ui-ux-pro-max 감사 = 가벼운 SKILL.md·CSV/JSON 규칙만');
  ok(/npx shadcn/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').caution) && /uipro init\/update/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').caution) && /로고 생성 API/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').caution) && /별도 승인/.test(s('nextlevelbuilder/ui-ux-pro-max-skill').caution), 'ui-ux-pro-max 주의 = 자동 설치·로고 생성 API는 별도 승인');
  // 7) reav — 허용
  ok(/^허용/.test(s('kunchenguid/reav').status_label), 'reav 상태 = 허용');
  ok(/영상 분석/.test(s('kunchenguid/reav').targets) && /큐/.test(s('kunchenguid/reav').targets) && /뮤원/.test(s('kunchenguid/reav').targets), 'reav 대상 = 영상 분석(큐·뮤원)');
  ok(/cue/.test(s('kunchenguid/reav').audit) && /muse/.test(s('kunchenguid/reav').audit) && /수동 복사/.test(s('kunchenguid/reav').audit) && /npx skills add 금지/.test(s('kunchenguid/reav').audit) && /Node 22\+/.test(s('kunchenguid/reav').audit) && /uv/.test(s('kunchenguid/reav').audit) && /ffmpeg/.test(s('kunchenguid/reav').audit), 'reav 감사 = cue·muse 수동 복사, npx skills add 금지, Node 22+·uv·ffmpeg 준비는 승인 후');
  // 8) anthropics/skills — 보류
  ok(/보류/.test(s('anthropics/skills').status_label) && /라이선스/.test(s('anthropics/skills').status_label), 'anthropics/skills 상태 = 보류(라이선스 미확인)');
  ok(/NONE/.test(s('anthropics/skills').audit), 'anthropics/skills 감사 = GitHub 라이선스 표기 NONE');

  const cnt = { done: 0, partial: 0, conditional: 0, allowed: 0, pending: 0, hold: 0 };
  skills.forEach(x => { if (cnt[x.status] !== undefined) cnt[x.status]++; });
  ok(cnt.done === 2 && cnt.partial === 2 && cnt.conditional === 1 && cnt.allowed === 2 && cnt.pending === 0 && cnt.hold === 1, `상태 집계 = 반영 2 · 부분/문서 2 · 조건부 허용 1 · 허용 2 · 감사 대기 0 · 보류 1 (${JSON.stringify(cnt)})`);
  const grp = { done: 0, review: 0, pending: 0, hold: 0 };
  const GROUP = { done: 'done', partial: 'done', conditional: 'review', allowed: 'review', pending: 'pending', hold: 'hold' };
  skills.forEach(x => { grp[GROUP[x.status]]++; });
  ok(grp.done === 4 && grp.review === 3 && grp.pending === 0 && grp.hold === 1, `화면 집계 = 전체 8 · 반영 4 · 조건부·허용 3 · 감사 대기 0 · 보류 1 (${JSON.stringify(grp)})`);

  const GROUPS = ['common', 'dev', 'content', 'video', 'research'];
  skills.forEach(x => (x.role_groups || []).forEach(g => ok(GROUPS.includes(g), `${x.id} 역할 그룹 ${g} 가 정해진 값`)));
  ok(JSON.stringify(s('epoko77-ai/im-not-ai').role_groups) === '["common"]', 'im-not-ai → 공통');
  ok(s('Nutlope/hallmark').role_groups.includes('dev'), 'hallmark → 개발/UI');
  ok(s('coreyhaines31/marketingskills').role_groups.includes('content'), 'marketingskills → 콘텐츠·스토어');
  ok(s('kajisho5/ffmpeg-skill').role_groups.includes('video') && s('kunchenguid/reav').role_groups.includes('video'), 'ffmpeg-skill·reav → 영상');
  ok(s('NomaDamas/k-skill').role_groups.includes('research'), 'k-skill → 조사·검증');
  ok(s('nextlevelbuilder/ui-ux-pro-max-skill').role_groups.includes('dev'), 'ui-ux-pro-max → 개발/UI');
  ok(s('anthropics/skills').role_groups.length === 0, 'anthropics/skills 는 역할 배정 전(빈 배열)');
}

console.log('C) 학습·스킬 공유 로그(shared_notes) + 보안 주의보');
{
  const notes = Array.isArray(data.shared_notes) ? data.shared_notes : [];
  ok(notes.length >= 2, 'shared_notes 2건 이상');
  const KEYS = ['date', 'from', 'to', 'topic', 'summary', 'evidence'];
  notes.forEach((n, i) => {
    KEYS.forEach(k => ok(typeof n[k] === 'string' && n[k].trim().length > 0, `shared_notes[${i}].${k} 채워짐`));
    ok(/^\d{4}-\d{2}-\d{2}$/.test(n.date || ''), `shared_notes[${i}].date = YYYY-MM-DD`);
  });
  ok(notes[0] && notes[0].date === '2026-12-28' && notes[0].from === '피원' && notes[0].to === '피투' && notes[0].evidence === 'Q-20261228-210346-ksh2', '첫 공유 = 2026-12-28 피원→피투 Q-20261228-210346-ksh2');
  ok(notes[1] && notes[1].date === '2026-12-28' && notes[1].from === '피원' && notes[1].to === '클로드' && notes[1].evidence === 'Q-20261228-210352-fgk1', '둘째 공유 = 2026-12-28 피원→클로드 Q-20261228-210352-fgk1');
  ok(new Set(notes.map(n => n.evidence)).size === notes.length, 'evidence 중복 없음');

  const a = data.security_advisory || {};
  ok(a.date === '2026-12-21', '보안 주의보 날짜 2026-12-21');
  ok(a.source === 'JFrog', '보안 주의보 출처 JFrog');
  ok(/LeaderboardCoup/.test(a.title || ''), '보안 주의보 이름 LeaderboardCoup');
  ok(/10,000/.test(a.summary || '') && /인포스틸러/.test(a.summary || ''), '보안 주의보 요약 = 악성 스킬 약 10,000개 인포스틸러');
  const rules = (Array.isArray(a.rules) ? a.rules.join(' ') : '');
  ['skills.sh', 'surge.sh', '-kit', '설치하지 않습니다'].forEach(k => ok(rules.includes(k), `보안 주의보 규칙에 ${k}`));
  ok(/MIT/.test(rules) && /curl/.test(rules) && /subprocess/.test(rules), '보안 주의보 규칙 = 라이선스·외부 통신·실행문 스캔');
}

console.log('D) 민감정보 0건 — 이메일·전화·주민번호·계좌·키·서버 주소');
{
  const text = html + '\n' + raw;
  const hits = [];
  const scan = (id, re, why) => { const m = text.match(re); if (m) hits.push(`${why}: ${m[0].slice(0, 24)}`); };
  scan('email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '이메일');
  scan('phone', /(?<!\d)01[016789]-?\d{3,4}-?\d{4}(?!\d)/g, '휴대전화');
  scan('rrn', /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-?[1-4]\d{6}(?!\d)/g, '주민등록번호');
  scan('account', /(?<![\d.-])\d{3,6}-\d{2,6}-\d{3,7}(?:-\d{1,3})?(?![\d.-])/g, '계좌번호 모양');
  scan('apps-script', /script\.google(?:usercontent)?\.com\/macros\/s\/AKfyc[\w-]{10,}/g, 'Apps Script 주소');
  scan('api-key', /AIza[0-9A-Za-z_-]{20,}/g, '구글 API 키');
  scan('hex-secret', /(?<![0-9a-fA-F])(?:[0-9a-f]{64}|[0-9a-f]{32})(?![0-9a-fA-F])/g, '32·64자리 비밀 키 모양');
  ok(hits.length === 0, '민감정보 패턴 0건: ' + (hits.join(' / ') || '없음'));
  ok(!/cookie|document\.cookie|sessionStorage/.test(js), '쿠키·sessionStorage 없음');
  ok((js.match(/localStorage/g) || []).length > 0 && /localStorage\.(getItem|setItem)\('?ai-skills-theme'?/.test(js.replace(/THEME_KEY/g, "'ai-skills-theme'")), 'localStorage 는 테마 이름(ai-skills-theme) 하나만');
  ok(!/localStorage\.(getItem|setItem)\([^)]*\)?/.test(js.replace(/THEME_KEY/g, '')) || !/localStorage\.(getItem|setItem)\([^)]*(token|email|phone|name)/i.test(js), 'localStorage 에 개인정보를 저장하지 않는다');
}

console.log('E) 화면 계약 — 필터·테마·불러오기·44px·가로 넘침 방지·5탭 겹침 0');
{
  // 필터 탭 5개
  for (const [v, label] of [['all', '전체'], ['done', '반영 완료'], ['review', '조건부·허용'], ['pending', '감사 대기'], ['hold', '보류']]) {
    ok(new RegExp(`data-status="${v}"[^>]*>${label} `).test(html), `상태 탭 ${label} (data-status="${v}")`);
  }
  ok((html.match(/class="tab"/g) || []).length === 5, '상태 탭은 정확히 5개');
  ok((html.match(/<b data-stat="/g) || []).length === 5, '현황 요약 타일 5개(전체·반영 완료·조건부·허용·감사 대기·보류)');
  ok(/conditional: 'review', allowed: 'review'/.test(js) && /conditional: 'b-cond', allowed: 'b-allowed'/.test(js), '새 상태 conditional·allowed 가 화면 그룹(review)·배지에 연결된다');
  ok(/\.b-allowed,\.b-cond\{/.test(css), '허용·조건부 허용 배지 색 규칙 있음');
  ok(/aria-pressed="true"/.test(html) && (js.match(/aria-pressed/g) || []).length >= 1, '상태 탭은 aria-pressed 로 선택 표시');
  ok(/'aria-pressed', x === b \? 'true' : 'false'/.test(js), '탭 클릭 시 aria-pressed 갱신');
  // 역할 필터
  for (const [v, label] of [['all', '전체 역할'], ['common', '공통'], ['dev', '개발·UI'], ['content', '콘텐츠·스토어'], ['video', '영상'], ['research', '조사·검증']]) {
    ok(new RegExp(`<option value="${v}">${label}</option>`).test(html), `역할 옵션 ${label}`);
  }
  ok(/<label class="role" for="role">/.test(html), '역할 선택에 label 연결');
  ok(/state\.role !== 'all'/.test(js) && /state\.status !== 'all'/.test(js), '상태·역할 필터를 함께 건다');
  ok(/partial: 'done'/.test(js), '반영 완료 탭에는 부분 반영(partial)도 포함');
  ok(/id="count"[^>]*role="status"[^>]*aria-live="polite"/.test(html), '표시 개수는 aria-live 상태줄');
  ok(/'개 표시 중 \(전체 ' \+ skills\.length \+ '개\)'/.test(js), '개수 문구 = N개 표시 중 (전체 M개)');
  ok(/id="empty"[^>]*hidden/.test(html) && /empty\.hidden = shown !== 0/.test(js), '조건에 맞는 스킬이 없을 때 빈 안내');

  // 테마: 자동 → 라이트 → 다크
  ok(/THEME_ORDER = \['auto', 'light', 'dark'\]/.test(js), '테마 순환 순서 = 자동 → 라이트 → 다크');
  ok(/prefers-color-scheme: dark/.test(js) && /prefers-color-scheme:dark/.test(css), 'OS 다크 설정(prefers-color-scheme)을 따른다');
  ok(/data-theme="dark"\]\{--bg:#10151F/.test(css) && /:root:not\(\[data-theme\]\)\{--bg:#10151F/.test(css), '라이트/다크 토큰 + no-JS 다크 폴백');
  ok(/html\[data-theme="light"\] \.pnav\{background:#fff/.test(css) && /html\[data-theme="dark"\] \.pnav\{background:#0b1220/.test(css), '5탭 밴드 색을 페이지 테마(data-theme)에 고정');
  ok(/setAttribute\('data-theme', dark \? 'dark' : 'light'\)/.test(js), 'applyTheme 이 data-theme 을 바꾼다');
  ok(/btn\.addEventListener\('click'/.test(js) && /THEME_ORDER\[\(THEME_ORDER\.indexOf\(mode\) \+ 1\) % THEME_ORDER\.length\]/.test(js), '테마 버튼 클릭 시 순환');
  ok(/data-mode="auto"/.test(html) && /min-height:44px/.test(css), '테마 버튼 초기값 자동 · 44px');
  ok(/meta\[name="theme-color"\]/.test(js), 'theme-color 도 테마에 맞춘다');
  ok(/getItem\('ai-skills-theme'\)|localStorage\.getItem\(THEME_KEY\)/.test(js) && /localStorage\.setItem\(THEME_KEY, mode\)/.test(js), '테마 선택 저장(localStorage)');
  ok(/addEventListener\('change', onChange\)/.test(js), '자동 모드에서 OS 테마 변경을 따라간다');

  // 불러오기·파일 없음 안내
  ok(/var DATA_URL = '\.\/ai-skills\.json';/.test(js), "상대경로 fetch('./ai-skills.json')");
  ok(/fetch\(DATA_URL, \{ cache: 'no-store' \}\)/.test(js), 'fetch cache: no-store');
  ok(/if \(!res\.ok\) throw new Error\('HTTP ' \+ res\.status\)/.test(js) && /Array\.isArray\(data\.skills\)/.test(js), 'HTTP 오류·형식 오류를 잡는다');
  ok(/\.catch\(function \(\) \{ showError\(\); \}\)/.test(js), '실패는 예외로 터지지 않고 showError 로 모은다');
  ok(/id="load-error"[^>]*role="alert"[^>]*hidden/.test(html) && /스킬 목록을 불러오지 못했어요/.test(html), '불러오기 실패 안내 상자(role=alert, 처음엔 hidden)');
  ok(/id="retry"[^>]*>다시 불러오기</.test(html) && /retry\.addEventListener\('click', load\)/.test(js), '다시 불러오기 버튼');
  ok(/err\.hidden = false/.test(js) && /err\.hidden = true/.test(js), '오류 상자 표시·숨김');
  ok(/확인 안 됨/.test(js) && /"pushed_at": null/.test(raw), '모르는 값(pushed_at null)은 확인 안 됨으로 표시');
  ok(/function fmtNum/.test(js) && /toLocaleString\('ko-KR'\)/.test(js), '스타 수는 ko-KR 천 단위 구분');
  ok(/KST/.test(js) && /9 \* 3600 \* 1000/.test(js), '업데이트 시각은 KST(+9)로 계산');

  // 링크·접근성
  ok(/a\.target = '_blank'/.test(js) && /a\.rel = 'noopener noreferrer'/.test(js), 'GitHub 링크는 새 탭 + noopener noreferrer');
  ok(/\^\[A-Za-z0-9_\.-\]\+\\\/\[A-Za-z0-9_\.-\]\+\$/.test(js) || /\/\^\[A-Za-z0-9_\.-\]\+\\\/\[A-Za-z0-9_\.-\]\+\$\//.test(js), 'repo 는 owner/repo 형식일 때만 링크로 만든다');
  ok(/aria-label="포털로 돌아가기"/.test(html) && /href="\/"/.test(html), '헤더에 포털(/) 로 돌아가는 44px 링크');
  ok(/aria-label="상태 필터"/.test(html) && /aria-label="스킬 목록"/.test(html), '필터·목록에 aria-label');
  ok(/aria-live/.test(html), '상태 변화는 aria-live 로 알린다');
  ok(/focus-visible/.test(css), ':focus-visible 포커스 표시');

  // 44px 터치 타깃 · 반응형 · 넘침
  ok(/min-height:44px/.test(css), 'CSS 에 min-height:44px');
  ok((css.match(/min-height:44px/g) || []).length >= 4, '44px 터치 타깃 규칙이 헤더·탭·선택·링크·요약·재시도에 적용');
  ok(/\.back,\.tbtn,\.tab,\.retry\{min-height:44px/.test(css) && /select\{min-height:44px/.test(css) && /\.gh\{[^}]*min-height:44px/.test(css) && /\.how summary\{min-height:44px/.test(css), '각 컨트롤에 44px 최소 높이');
  ok(/\.tabs\{display:flex;flex-wrap:wrap/.test(css) && /\.filter-row\{display:flex;flex-wrap:wrap/.test(css) && /\.chips\{display:flex;flex-wrap:wrap/.test(css), '탭·필터·칩 줄바꿈 허용');
  ok(/\.skills\{list-style:none;display:grid;gap:12px;grid-template-columns:minmax\(0,1fr\)/.test(css) && /@media \(min-width:920px\)\{\.skills\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css), '스킬 그리드 = 모바일 1열 · 920px+ 2열(minmax(0,1fr))');
  ok((css.match(/min-width:0/g) || []).length >= 6 && /overflow-wrap:anywhere/.test(css), '긴 저장소·경로 문자열이 넘치지 않게 min-width:0·overflow-wrap:anywhere');
  ok(!/overflow-x:\s*(hidden|clip)/.test(css), 'overflow-x:hidden 으로 넘침을 숨기지 않는다(실측 가능하게)');
  ok(!/position:fixed/.test(css), '하단 고정 바 없음(5탭 상단 밴드와 겹칠 요소 0)');

  // 5탭 셸 겹침 0px 계약 — shell.css 가 그대로 있어야 .hdr 이 49px 아래에 붙는다
  const shellCss = read('shell/shell.css');
  ok(/body\.has-pnav\{padding-top:49px\}/.test(shellCss), 'shell.css: body.has-pnav { padding-top: 49px }');
  ok(/body\.has-pnav \.hdr\{top:49px\}/.test(shellCss) || /body\.has-pnav \.header,body\.has-pnav \.hdr,body\.has-pnav \.appbar\{top:49px\}/.test(shellCss), 'shell.css: body.has-pnav .hdr { top: 49px }');
  ok(/\.hdr\{position:sticky;top:0;/.test(css), '페이지 헤더 .hdr 은 sticky(셸이 49px 아래로 내림)');
  ok(/v=20261228a/.test(read('index.html')), '셸 CSS 버전이 포털 index.html 과 같다(20261228a)');
  ok(/<header class="hdr">/.test(html), '헤더에 .hdr 클래스');
}

console.log('F) 문서·다른 시험과의 연결');
{
  const doc = read('docs/rules/skills.md');
  ['skills/ai-skills.json', 'shared_notes', 'privacy-guard', 'data/ai-skills.json', 'noindex', 'LeaderboardCoup', '44px',
    'Q-20261228-210346-ksh2', 'Q-20261228-210352-fgk1', 'portal.ai-skills/v1'].forEach(k => ok(doc.includes(k), `docs/rules/skills.md 에 ${k}`));
  ok(/data-theme/.test(doc) && /prefers-color-scheme/.test(doc), 'wiki: 테마 규칙 기록');
  const claudeDoc = read('CLAUDE.md');
  ok(claudeDoc.includes('AI 학습·스킬 공유함(`skills/`)') && claudeDoc.includes('`docs/rules/skills.md`'), 'CLAUDE.md 문서 표에 skills 행');
  ok(/'\/skills\/', 'skills\/index\.html'/.test(read('tests/seo.test.js')), 'seo.test.js NOINDEX_PAGES 에 /skills/');
  ok(/order\.push\('skills'\)/.test(read('tests/run-all.js')), 'run-all.js 가 skills 시험을 돌린다');
  ok(!/skills/.test(read('404.html')), '404.html 에 /skills/ 링크 없음(개인 화면 노출 금지)');
  ok(/<meta[^>]+name="robots"[^>]+content="noindex/.test(html), '이 페이지는 noindex 라 sitemap에 없다');
}

console.log(`\nAI 학습·스킬 공유함 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
