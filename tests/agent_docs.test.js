// 비서 지시문·운영 문서 ↔ agents.json 정합 (2026-12-16, 버드(bird) 합류 때 추가)
//  비서가 한 명 늘 때마다 docs/agents/*.md 13장 + 운영 문서 6장의 인원·순서·담당 목록을 손으로 고쳐 왔다.
//  한 장이라도 빠지면 그 비서는 옛 명단(인계 순서·누가 뭘 맡나)을 지시문으로 들고 일한다 —
//  실제로 10장이 듀엣을 '플래너북 코드·PR·배포 전담'(12/14 이전 설명)으로 적고 있었다.
//  그래서 정본(agents.json)에서 기대값을 만들고 문서가 따라왔는지만 본다. 문서 문장 자체는 자유.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };

const cfg = JSON.parse(read('agents.json'));
const agents = cfg.agents;
const byBrief = [...agents].sort((a, b) => a.briefOrder - b.briefOrder);
const shortName = a => a.roomName || a.name;                       // 집 노트북 → 노트북
const ROSTER = byBrief.map(shortName).join('·');                    // 피원·피투·…·버드·노트북
const RELAY = byBrief.filter(a => a.relay).map(a => a.id);
const docAgents = agents.filter(a => a.id !== 'notebook');          // 노트북은 지시문 대상이 아니다

console.log(`A) 지시문 파일 — 노트북 빼고 ${docAgents.length}명 모두 docs/agents/<id>.md`);
for (const a of docAgents) ok(fs.existsSync(path.join(ROOT, 'docs', 'agents', a.id + '.md')), `docs/agents/${a.id}.md 가 있다`);
const extra = fs.readdirSync(path.join(ROOT, 'docs', 'agents')).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3))
  .filter(id => !agents.some(a => a.id === id));
ok(extra.length === 0, '명단에 없는 비서의 지시문이 남아 있지 않다' + (extra.length ? ` (${extra.join(', ')})` : ''));

console.log(`B) 지시문 안의 회의실 인원·인계 순서·담당 목록이 정본과 같다 (${agents.length}명)`);
for (const a of docAgents) {
  const f = `docs/agents/${a.id}.md`;
  if (!fs.existsSync(path.join(ROOT, f))) continue;
  const s = read(f);
  const room = s.match(/회의실 (\d+)명: ([^.\n]+)\./);
  if (room) {
    ok(Number(room[1]) === agents.length, `${f} — '회의실 N명' 숫자 ${room[1]} = ${agents.length}`);
    ok(room[2].trim() === ROSTER, `${f} — 회의실 명단이 정본 순서와 같다`);
  }
  const relay = s.match(/순서\(고정\): ([^.\n]+)\./);
  if (relay) {
    const ids = [...relay[1].matchAll(/([a-z][a-z0-9_]*) [가-힣]/g)].map(m => m[1]);
    ok(ids.join(',') === RELAY.join(','), `${f} — 한도 인계 순서가 QQ_RELAY(${RELAY.length}명)와 같다`);
  }
  const who = s.match(/누가 뭘 맡나: ([^\n]+)/);
  if (who) {
    const missing = docAgents.filter(b => who[1].indexOf(shortName(b)) < 0).map(shortName);
    if (who[1].indexOf('노트북') < 0) missing.push('노트북');
    ok(missing.length === 0, `${f} — '누가 뭘 맡나'에 편대 전원이 있다` + (missing.length ? ` (빠짐: ${missing.join('·')})` : ''));
  }
  ok(!/클로드 클로드 듀엣 — 플래너북 코드/.test(s), `${f} — 듀엣을 옛 설명(플래너북 코드 전담)으로 적지 않는다`);
}

console.log('C) 운영 문서 — 인원 수·명단·표에 편대 전원');
{
  const claude = read('CLAUDE.md');
  const m = claude.match(/비서 (\d+)명\(([^)]+)\)과 `@전체`/);
  ok(!!m && Number(m[1]) === agents.length && m[2] === ROSTER, 'CLAUDE.md 회의실 요약의 인원·명단이 정본과 같다');

  const proto = read('docs/AGENT_PROTOCOL.md');
  const p = proto.match(/\*\*(\d+)명\*\*\(([^)]+)\)/);
  ok(!!p && Number(p[1]) === agents.length && p[2] === ROSTER, 'AGENT_PROTOCOL.md 첫 줄의 인원·명단이 정본과 같다');
  const pr = proto.match(/순서는 ([^.\n]+)\. 남은 한도/);
  ok(!!pr && [...pr[1].matchAll(/([a-z][a-z0-9_]*) [가-힣]/g)].map(x => x[1]).join(',') === RELAY.join(','), 'AGENT_PROTOCOL.md 한도 인계 순서가 QQ_RELAY 와 같다');

  const onb = read('docs/AGENT_ONBOARDING.md');
  for (const a of agents) ok(onb.indexOf('| `' + a.id + '` |') >= 0, `AGENT_ONBOARDING.md 표에 ${a.id} 줄이 있다`);

  const play = read('docs/AI_TEAM_PLAYBOOK.md');
  const pm = play.match(/## 5\. 비서 (\d+)명 권한/);
  ok(!!pm && Number(pm[1]) === agents.length, `AI_TEAM_PLAYBOOK.md §5 제목 인원 = ${agents.length}`);
  for (const a of agents) ok(play.indexOf('(`' + a.id + '`)') >= 0, `AI_TEAM_PLAYBOOK.md 에 ${a.id} 가 있다`);
  const getw = play.match(/`GET` 쓰기 폴백은 ([^|]+) 만 허용/);
  const code = read('apps-script/Code.gs');
  const gw = code.match(/const GET_WRITE_AGENTS = \[([^\]]*)\]/);
  const gwIds = gw ? [...gw[1].matchAll(/'([^']+)'/g)].map(x => x[1]) : [];
  ok(!!getw && gwIds.length > 0 && gwIds.every(id => getw[1].indexOf('`' + id + '`') >= 0), 'AI_TEAM_PLAYBOOK.md 의 GET 쓰기 폴백 명단이 Code.gs GET_WRITE_AGENTS 와 같다');
}

console.log('D) 🌉 브리지 — 열쇠 없는 비서의 다리는 정본 bridge 한 명 · 지시문이 같은 절차를 말한다 (2026-12-17)');
{
  const gs = read('apps-script/Code.gs');
  const bridged = agents.filter(a => a.bridge);
  const m = /const QQ_BRIDGE = \{([^}]*)\};/.exec(gs);
  const table = m ? Object.fromEntries([...m[1].matchAll(/(\w+): '(\w+)'/g)].map(x => [x[1], x[2]])) : null;
  ok(!!table && JSON.stringify(table) === JSON.stringify(Object.fromEntries(bridged.map(a => [a.id, a.bridge]))), 'Code.gs QQ_BRIDGE 가 정본 bridge 칸과 같다');
  bridged.forEach(a => {
    const via = agents.find(x => x.id === a.bridge);
    const mine = read('docs/agents/' + a.id + '.md'), theirs = read('docs/agents/' + a.bridge + '.md');
    const tag = '[' + a.name + ' 요청]';
    ok(mine.indexOf(tag) >= 0 && mine.indexOf(a.bridge) >= 0, a.id + '.md — 요청 문서 표식 ' + tag + ' 과 브리지(' + a.bridge + ')를 적는다');
    ok(theirs.indexOf('items[].bridge') >= 0 && theirs.indexOf(tag) >= 0 && theirs.indexOf('reply_to') >= 0, a.bridge + '.md — 브리지 절차(items[].bridge · ' + tag + ' 문서 · reply_to 로 닫기)가 있다');
    ok(!!via && via.keyDropdown === true, a.id + ' 의 브리지(' + a.bridge + ')는 열쇠가 있는 비서다');
  });
  ok(!/\[\^\\n\]\*\/g/.test(read('tools/sync-agents.js')), 'sync-agents.js 의 줄 바꾸기 규칙은 윈도우 줄 끝(\\r)을 지우지 않는다 — 지우면 윈도우에서 --check 가 늘 실패한다');
  const roomDocs = require('fs').readdirSync(require('path').join(__dirname, '..', 'docs', 'rules', 'room')).map(f => 'docs/rules/room/' + f);
  const toc = read('docs/ROOM_DETAILS.md'), linked = [...new Set(toc.match(/docs\/rules\/room\/[\w-]+\.md/g) || [])];
  ok(roomDocs.length > 0 && JSON.stringify(linked.slice().sort()) === JSON.stringify(roomDocs.slice().sort()), 'ROOM_DETAILS.md 목차와 docs/rules/room/ 문서가 서로 빠짐없이 맞는다');
  ok(Buffer.byteLength(toc) < 5000, 'ROOM_DETAILS.md 는 목차만 둔다(상세는 주제별 문서에)');
  const stale = ['docs/AGENT_ONBOARDING.md', 'docs/AGENT_PROTOCOL.md', 'docs/AI_TEAM_PLAYBOOK.md', 'docs/ROOM_DETAILS.md'].concat(roomDocs)
    .concat(agents.filter(a => a.id !== 'notebook').map(a => 'docs/agents/' + a.id + '.md'))
    .filter(f => /gemini2\x60? 또는 \x60?notebook/.test(read(f)));
  ok(stale.length === 0, '브리지를 "gemini2 또는 notebook" 둘로 적은 문서가 없다(서버 길은 정본 한 명) — ' + stale.join(', '));
}

console.log('E) 🎨 색·인원 — 정본 색마다 화면 CSS 가 있고, 정적 화면에 인원 숫자를 박지 않는다');
{
  const html = read('index.html'), rcss = read('room/app.css'), rhtml = read('room/index.html');
  const colors = [...new Set(agents.map(a => a.color || 'new'))];
  colors.forEach(c => {
    ok(new RegExp('\\.mt-' + c + '[{,]').test(html), 'index.html 멘션 칩 .mt-' + c + ' 이 있다');
    ok(new RegExp('\\.who\\.w-' + c + '[{,]').test(html), 'index.html 말머리 .who.w-' + c + ' 이 있다');
    ok(new RegExp('\\.w-' + c + '\\{').test(rcss), 'room/app.css .w-' + c + ' 이 있다');
  });
  ok(!/\d+명/.test(rhtml), 'room/index.html 에 인원 숫자(N명)를 박지 않는다 — 머리말은 app.js 가 ROOM_AGENTS.length 로 채운다');
  const lit = [['index.html', html], ['room/app.js', read('room/app.js')]].filter(x => /(?:편대|비서) \d+명/.test(x[1])).map(x => x[0]);
  ok(lit.length === 0, '화면 코드에 "편대·비서 N명" 숫자를 박지 않는다(비서가 들고 나면 틀린다) — ' + lit.join(', '));
  ok(/ROOM_AGENTS\.length \+ '명이 기다리고/.test(read('room/app.js')), '회의실 빈 화면 인원도 ROOM_AGENTS.length 로 센다');
}

console.log('F) 🏷️ 키 ↔ 표시명 — gemini_agent=안티 · gemini2=제미니 (2026-12-27)');
{
  const byId = id => agents.find(a => a.id === id) || {};
  ok(byId('gemini_agent').name === '안티' && byId('gemini2').name === '제미니', '정본 표시명: gemini_agent=안티 · gemini2=제미니');
  ok(byId('gemini_agent').keyLabel === '안티 (gemini_agent)' && byId('gemini2').keyLabel === '제미니 (gemini2)', '열쇠 드롭다운 이름표: 안티 (gemini_agent) · 제미니 (gemini2)');
  const ag = read('docs/rules/room/agents.md');
  ok(/\| `gemini_agent` \| \*\*안티\*\* \|/.test(ag) && /\| `gemini2` \| \*\*제미니\*\* \|/.test(ag), 'docs/rules/room/agents.md 에 키 ↔ 표시명 매핑표(gemini_agent=안티 · gemini2=제미니)');
  ok(!/`@제미니`·`@안티` 는 비서 `gemini_agent`/.test(read('docs/rules/room/screen.md')), 'screen.md 에 @제미니→gemini_agent 로 거꾸로 적은 안내가 없다');
  const html = read('index.html'), rapp = read('room/app.js');
  ok(/id: 'gemini_agent', name: '안티'/.test(html) && /id: 'gemini2', name: '제미니'/.test(html), '포털 화면 표시명: gemini_agent=안티 · gemini2=제미니');
  ok(/id: 'gemini_agent', name: '안티'/.test(rapp) && /id: 'gemini2', name: '제미니'/.test(rapp), '회의실 화면 표시명: gemini_agent=안티 · gemini2=제미니');
}

console.log('G) 📡 소식 남기기 안내 — 쓸 수 있는 비서 8명 지시문에 같은 문구, 종류·프로젝트 id 는 서버와 같다 (2026-12-27)');
{
  const gs = read('apps-script/Code.gs');
  const HEAD = '【프로젝트 소식 남기기 — 포털 현황판】';
  const block = id => { const m = read('docs/agents/' + id + '.md').replace(/\r\n/g, '\n').match(new RegExp(HEAD + '[\\s\\S]*?(?=\\n```)')); return m ? m[0] : ''; };
  // 키링(post.html)·듀엣·버드는 POST 를 못 쓰고, 뮤투·제미니는 주소 열쇠(?key=)일 수 있어 원본에 넣지 않는다
  const can = ['pi1', 'pi2', 'cue', 'cue2', 'vooy', 'vooy2', 'muse', 'gemini_agent'];
  const base = block(can[0]);
  ok(!!base, 'pi1.md 의 붙여 넣을 지시문 안에 소식 남기기 안내가 있다');
  can.slice(1).forEach(id => ok(block(id) === base, id + '.md 의 소식 남기기 안내가 pi1.md 와 글자까지 같다'));
  const kinds = [...((gs.match(/const BD_NEWS_KINDS = \[([^\]]*)\]/) || [])[1] || '').matchAll(/'(\w+)'/g)].map(x => x[1]);
  ok(kinds.length > 0 && kinds.join() === [...base.matchAll(/^   · (\w+) = /gm)].map(x => x[1]).join(), '안내의 종류가 서버 BD_NEWS_KINDS 와 같다');
  const table = (gs.match(/const BD_PROJECT_RE = \{([\s\S]*?)\n\};/) || [])[1] || '';
  const pids = [...table.matchAll(/(?:^|[\s,])'?([a-z][a-z-]*)'?: \//g)].map(x => x[1]);
  const line = (base.match(/^- 대상 프로젝트: ([^\n]*)/m) || [])[1] || '';
  ok(pids.length > 0 && pids.join() === [...line.matchAll(/([a-z][a-z-]*)\(/g)].map(x => x[1]).join(), '안내의 프로젝트 id 가 서버 BD_PROJECT_RE 와 같다');
}

console.log(`\n비서 지시문 정합 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(fail ? 1 : 0);
