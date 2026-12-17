// 📁 AI비서실 보고자료 — 구글 드라이브 폴더 연동 (2026-12-07 · 오더 Q-20261207-134916-kxw6)
//  · 서버(report_upload · report_list)를 가짜 DriveApp 으로 돌린다 — 폴더 ID·파일 이름·메타·링크를 실제로 본다.
//  · queue_enqueue 가 인라인 보고서({name, content})를 자동으로 올리고 payload.report_links 로 잇는지.
//  · 회의실(room/) 이 그 링크를 클릭 가능한 칩으로 그리고, 목록(보고자료함)을 부르는지.
const fs = require('fs'), path = require('path');
const mk = require('./lib/portal_fake_server.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const ROOT = path.join(__dirname, '..');
const S = mk(), K = S.KEY, post = S.post;

const FID = '1CRu2IRzsEytk8FgeeLarO-y_ggzZOZTs';          // 계획서에 적힌 「AI비서실_보고자료」
const folder = S.addFolder(FID, 'AI비서실_보고자료');
const files = () => folder.files.filter(f => !f.trashed);
const find = n => files().filter(f => f.name === n)[0] || null;
const get = p => JSON.parse(S.sb.doGet({ parameter: p }).getContent());

console.log('A) 정책 상수 — 안전 확장자·크기·이름·링크');
{
  const C = S.run('({ REPORT_FOLDER_DEFAULT, REPORT_EXTS, REPORT_BYTES, REPORT_NAME_MAX, REPORT_MAX_FILES,' +
    ' REPORT_LINKS_MAX, reportFolderId_, reportUrlOf_, reportAuthorOf_, reportQueueIdOf_ })');
  //  (const 는 GAS 전역처럼 보이지만 vm 의 렉시컬 바인딩이라 sb 에서는 안 보인다 — 같은 문맥에서 평가해 꺼낸다)
  ok(C.REPORT_FOLDER_DEFAULT === FID, '기본 폴더 = AI비서실_보고자료 ID');
  ok(JSON.stringify(Object.keys(C.REPORT_EXTS).sort()) === JSON.stringify(['csv', 'json', 'md', 'txt']),
    '허용 확장자 = md · txt · json · csv (html·svg·exe 는 없다)');
  ok(C.REPORT_BYTES === 256 * 1024 && C.REPORT_NAME_MAX === 120, '한 파일 256KB · 이름 120자');
  ok(C.REPORT_MAX_FILES === 4 && C.REPORT_LINKS_MAX === 4, '한 오더에 보고서 4개 · 칩 4개');
  ok(C.reportFolderId_() === FID, '속성이 비면 기본 폴더 ID');
  S.props.REPORT_FOLDER_ID = '1AnotherFolderId0123456789';
  ok(C.reportFolderId_() === '1AnotherFolderId0123456789', '스크립트 속성 REPORT_FOLDER_ID 가 우선');
  delete S.props.REPORT_FOLDER_ID;
  ok(C.reportUrlOf_('https://drive.google.com/file/d/abc/view') !== '', 'https 링크 허용');
  ok(C.reportUrlOf_('http://drive.google.com/x') === '' && C.reportUrlOf_('javascript:alert(1)') === ''
    && C.reportUrlOf_('drive.google.com/x') === '', 'http·javascript·주소 없는 값은 링크로 안 쓴다');
  ok(C.reportAuthorOf_(' Pi1 <script> ') === 'pi1script' || C.reportAuthorOf_(' Pi1 <script> ') === 'pi1script',
    '작성자 표기는 글자만 남긴다');
  ok(C.reportAuthorOf_('') === 'portal', '작성자가 비면 portal');
  ok(C.reportQueueIdOf_('Q-20261207-134916-kxw6') === 'Q-20261207-134916-kxw6'
    && C.reportQueueIdOf_('../../etc') === '', '오더 id 모양만 받는다');
}

console.log('B) report_upload — 파일 생성·이름 규칙·메타');
{
  let r = post({ action: 'report_upload', key: K, name: '주간 점검 보고.md',
    content: '# 주간 점검\n\n- 포털 테스트 3,197건 통과\n', author: 'pi1', queue_id: 'Q-20261207-134916-kxw6', summary: '테스트·PR 상태' });
  ok(r.ok === true, '보고자료 업로드 성공', r);
  ok(/^1AbCfake/.test(r.id || '') && /^https:\/\/drive\.google\.com\/file\/d\/.+\/view/.test(r.url || ''),
    'id·드라이브 링크를 돌려준다');
  ok(r.webViewLink === r.url, 'webViewLink = url');
  ok(/^\d{4}-\d{2}-\d{2}_pi1_주간 점검 보고\.md$/.test(r.name), '이름 = 날짜_작성자_제목.md(시각 없음 — 2026-12-13 A-6)', r.name);
  ok(r.author === 'pi1' && r.queueId === 'Q-20261207-134916-kxw6', '작성자·오더 id 가 응답에 있다');
  ok(!!r.createdAt && typeof r.size === 'number' && r.size > 0, 'createdAt·size');
  ok(files().length === 1 && files()[0].name === r.name, '드라이브 폴더에 실제로 한 개 생겼다');
  ok(files()[0].content.indexOf('3,197건 통과') >= 0, '내용이 그대로 들어갔다');
  const meta = JSON.parse(files()[0].getDescription() || '{}');
  ok(meta.v === 1 && meta.author === 'pi1' && meta.queueId === 'Q-20261207-134916-kxw6' && meta.summary === '테스트·PR 상태',
    '메타(작성자·오더·요약)를 파일 설명에 남긴다');
  ok(/AI비서실_보고자료/.test(String(r.note || '')), '안내 문구에 폴더 이름');

  // 같은 이름(같은 분·같은 작성자·같은 제목)은 사본을 쌓지 않고 내용만 바꾼다
  const before = files().length;
  const r2 = post({ action: 'report_upload', key: K, name: '주간 점검 보고.md', content: '# 고친 보고\n', author: 'pi1' });
  ok(r2.ok === true && r2.id === r.id && r2.updated === true, '같은 이름은 새 파일 없이 내용을 바꾼다', r2);
  ok(files().length === before && files()[0].content.indexOf('고친 보고') >= 0, '파일 수 그대로 · 내용은 새 것');
  ok(r2.queueId === '' && JSON.parse(files()[0].getDescription()).queueId === '', '오더 id 가 없으면 빈 값');
  files()[0].setTrashed(true);                       // 다음 시험에 영향이 없게

  // 사용자가 만든 같은 이름의 파일은 건드리지 않는다(설명이 없으면 새 파일)
  folder.createFile(r.name, '사람이 만든 파일', 't');
  const r3 = post({ action: 'report_upload', key: K, name: '주간 점검 보고.md', content: 'AI 보고', author: 'pi1' });
  ok(r3.updated === false && files().filter(f => f.name === r.name).length === 2, '설명 없는 같은 이름 파일은 건드리지 않고 새로 만든다');
}

console.log('B-2) 📂 프로젝트 하위 폴더 — 플래너북·묘한살림·위촉·생활 (2026-12-13 A-6)');
{
  const sub = n => folder.folders.filter(f => f.name === n)[0] || null;
  // ① 제목에서 프로젝트를 알아본다
  let r = post({ action: 'report_upload', key: K, name: '플래너북 이번 주 편성.md', content: '주간 계획 내용입니다 열두 글자', author: 'pi1' });
  ok(r.ok === true && r.folder === '플래너북', '플래너북 제목 → 플래너북 서랍', r);
  ok(!!sub('플래너북') && sub('플래너북').files.length === 1, '하위 폴더가 저절로 만들어지고 파일이 그 안에');
  // ② 묘한살림·위촉·생활
  ok(post({ action: 'report_upload', key: K, name: '스마트스토어 상세페이지 점검.md', content: '상세페이지 점검 내용입니다 열두 글자', author: 'keyring2' }).folder === '묘한살림', '스마트스토어 → 묘한살림');
  ok(post({ action: 'report_upload', key: K, name: '12월 파트너스 정산 대사.md', content: '정산 대사 결과 열두 글자 이상', author: 'pi2' }).folder === '위촉', '파트너스 → 위촉');
  ok(post({ action: 'report_upload', key: K, name: '보험 비교 요약.md', content: '보험 비교 결과 열두 글자 이상', author: 'vooy' }).folder === '생활', '보험 → 생활');
  // 🌉 2026-12-17 — 브리지 요청 문서([버드 요청])는 예약·스마트스토어 낱말이 있어도 뿌리에 둔다(버드·report_list 는 뿌리만 본다)
  const rb = post({ action: 'report_upload', key: K, name: '[버드 요청] 스마트스토어 예약 가능 시간 조회.md', content: '원 요청 Q-20261217-090000-abcd 할 일 열두 글자', author: 'gemini2' });
  ok(rb.ok === true && rb.folder === 'AI비서실_보고자료' && /^\d{4}-\d{2}-\d{2}_gemini2_\[버드 요청\]/.test(rb.name), "[버드 요청] 문서는 서랍이 아니라 뿌리 폴더 — 이름은 날짜_작성자_[버드 요청]…", rb);
  ok(post({ action: 'report_upload', key: K, name: '버드 예약 메모.md', content: '표식 없는 문서는 예전처럼 서랍 열두 글자', author: 'pi1' }).folder === '생활', '표식이 없으면 예전처럼 서랍으로');
  // ③ 같은 이름은 같은 서랍에서 덮어쓴다(다른 서랍에 같은 이름이 있어도 서로를 침범하지 않는다)
  const r2 = post({ action: 'report_upload', key: K, name: '플래너북 이번 주 편성.md', content: '고친 주간 계획입니다 열두 글자', author: 'pi1' });
  ok(r2.updated === true && sub('플래너북').files.length === 1, '같은 이름은 그 서랍에서 내용만 바꾼다');
  // ④ 모르는 제목은 뿌리 폴더에(지어내지 않는다)
  const r4 = post({ action: 'report_upload', key: K, name: '막간 점검 보고.md', content: '무슨 프로젝트인지 모르는 보고 열두 글자', author: 'cue' });
  ok(r4.ok === true && (r4.folder === 'AI비서실_보고자료'), '모르는 제목은 뿌리 폴더에 둔다', r4);
  ok(files().some(f => f.name === r4.name), '뿌리 폴더에 실제로 들어갔다');
}

console.log('C) report_upload — 거절(확장자·크기·빈 내용)');
{
  let r = post({ action: 'report_upload', key: K, name: 'setup.exe', content: 'MZ' });
  ok(r.ok === false && r.code === 'bad_request' && /\.md·\.txt·\.json·\.csv/.test(r.error || ''), '.exe 는 거절하고 무엇이 되는지 말한다', r);
  ok(post({ action: 'report_upload', key: K, name: 'x.html', content: '<script>' }).ok === false, '.html 거절');
  ok(post({ action: 'report_upload', key: K, name: 'x.js', content: 'alert(1)' }).ok === false, '.js 거절');
  r = post({ action: 'report_upload', key: K, name: '빈 보고.md', content: '   \n ' });
  ok(r.ok === false && r.code === 'bad_request', '빈 내용 거절');
  r = post({ action: 'report_upload', key: K, name: '큰 보고.md', content: 'x'.repeat(256 * 1024 + 1) });
  ok(r.ok === false && r.code === 'too_large' && /256KB/.test(r.error || ''), '256KB 넘으면 too_large', r);
  ok(files().filter(f => /setup\.exe|x\.html|x\.js|큰 보고/.test(f.name)).length === 0, '거절된 것은 폴더에 안 생긴다');
  // 이름 다듬기 — 경로·위험 글자·길이
  r = post({ action: 'report_upload', key: K, name: '../../etc/passwd <script>.md', content: 'x' });
  ok(r.ok === true && !/[<>/]/.test(r.name) && r.name.indexOf('..') < 0, '경로·꺾쇠·상위 경로를 지운다', r.name);
  r = post({ action: 'report_upload', key: K, name: '가'.repeat(300) + '.md', content: 'x' });
  ok(r.ok === true && r.name.length <= 120 && /\.md$/.test(r.name), '긴 이름은 120자로 줄이고 확장자는 살린다', r.name && r.name.length);
  r = post({ action: 'report_upload', key: K, title: 'json 보고', content: '{"a":1}' });
  ok(r.ok === true && /\.md$/.test(r.name), '확장자가 없으면 .md 로 만든다(보고서 기본값)', r.name);
  r = post({ action: 'report_upload', key: K, name: '자료.json', content: '{"a":1}' });
  ok(r.ok === true && /\.json$/.test(r.name), '허용 확장자는 그대로 살린다', r.name);
}

console.log('D) report_list — 최근 순·limit·작성자·링크');
{
  S.tick(60000);
  post({ action: 'report_upload', key: K, name: '두번째 보고.md', content: '2', author: 'cue' });
  S.tick(60000);
  post({ action: 'report_upload', key: K, name: '세번째 보고.md', content: '3', author: 'keyring' });
  S.tick(60000);
  const r = post({ action: 'report_list', key: K });
  ok(r.ok === true && Array.isArray(r.items) && r.items.length >= 3, '목록을 돌려준다');
  ok(r.folder && r.folder.id === FID && r.folder.name === 'AI비서실_보고자료', '폴더 id·이름');
  ok(/세번째/.test(r.items[0].name) && /두번째/.test(r.items[1].name), '최근에 올린 것이 먼저(수정일 내림차순)', r.items.map(x => x.name));
  ok(r.items[0].author === 'keyring' && r.items[1].author === 'cue', '작성자는 파일 설명에서 읽는다');
  ok(/^https:\/\//.test(r.items[0].url || '') && r.items[0].webViewLink === r.items[0].url, '각 항목에 드라이브 링크');
  ok(r.items.every(x => /\.(md|txt|json|csv)$/.test(x.name)), '보고서 확장자만 목록에 들어온다');
  const lim = post({ action: 'report_list', key: K, limit: 2 });
  ok(lim.ok === true && lim.items.length === 2 && lim.truncated === true, 'limit 대로 자르고 truncated 로 알린다');
  const q = post({ action: 'report_list', key: K, q: '세번째' });
  ok(q.ok === true && q.items.length === 1 && /세번째/.test(q.items[0].name), '이름으로 찾기');
  // 사진·PDF 는 목록에서 뺀다
  folder.createFile('스크린샷.png', 'png', 'image/png');
  const r2 = post({ action: 'report_list', key: K });
  ok(!r2.items.some(x => /\.png$/.test(x.name)), '보고서가 아닌 파일(사진)은 목록에서 뺀다');
  ok(post({ action: 'report_list', key: K, limit: 9999 }).items.length <= 50, 'limit 상한 50');
  ok(post({ action: 'report_list' }).error === 'unauthorized', '키 없이는 목록도 안 준다');
  const g = get({ action: 'report_list', key: K, limit: 3 });
  ok(g.ok === true && g.items.length === 3, 'GET 으로도 읽을 수 있다(가벼운 확인용)');
  ok(get({ action: 'report_upload', key: K }).code === 'read_only', 'GET 으로는 올릴 수 없다');
}

console.log('E) 폴더를 못 열 때 — 안내 코드');
{
  S.props.REPORT_FOLDER_ID = '1NoSuchFolderId000000000';
  const r = post({ action: 'report_list', key: K });
  ok(r.ok === false && r.code === 'report_folder_missing' && /AI비서실_보고자료/.test(r.error || ''),
    '없는 폴더면 report_folder_missing 과 폴더 이름을 알린다', r);
  const w = post({ action: 'report_upload', key: K, name: 'x.md', content: 'x' });
  ok(w.ok === false && w.code === 'report_folder_missing', '업로드도 같은 이유로 멈춘다');
  S.props.REPORT_FOLDER_ID = 'bad id!';
  ok(post({ action: 'report_list', key: K }).code === 'report_folder', '모양이 틀린 폴더 ID 는 report_folder');
  delete S.props.REPORT_FOLDER_ID;
}

console.log('F) 권한 — 비서 발신 키(kr-)·세션 범위');
{
  const TK = post({ action: 'agent_key_mint', key: K, as: 'keyring' }).token;
  ok(/^kr-/.test(TK || ''), '시험용 비서 열쇠 발급');
  const up = post({ action: 'report_upload', key: TK, name: '키링 보고.md', content: '보고 내용', author: 'portal' });
  ok(up.ok === true, '비서 열쇠로도 보고자료를 올린다', up);
  ok(up.author === 'keyring', '작성자는 발신자로 못박힌다(보낸 author 값을 덮는다)', up.author);
  const ls = post({ action: 'report_list', key: TK });
  ok(ls.ok === true && ls.items.length > 0, '비서 열쇠로 목록을 본다');
  const g = get({ action: 'report_list', key: TK, limit: 1 });
  ok(g.ok === true && g.items.length === 1, '비서 열쇠 GET 폴백으로도 목록(읽기)');
  ok(post({ action: 'queue_decide', key: TK, id: 'Q-x', decision: 'approve' }).code === 'scope', '보고자료 밖 액션은 여전히 막힌다');
  const T = S.run('({ SESSION_SCOPE, AGENT_ALLOWED, GET_ACTIONS })');
  ok(T.SESSION_SCOPE.report_upload === 'owner' && T.SESSION_SCOPE.report_list === 'owner', 'SESSION_SCOPE = owner(관리자만)');
  ok(T.AGENT_ALLOWED.report_upload === 1 && T.AGENT_ALLOWED.report_list === 1, '비서 발신 키 허용 목록에 두 창구');
  ok(T.GET_ACTIONS.indexOf('report_list') >= 0 && T.GET_ACTIONS.indexOf('report_upload') < 0, 'GET 은 목록만(올리기는 POST)');
}

console.log('G) queue_enqueue — 인라인 보고서 → 드라이브 링크');
{
  const SHEET = 'SHEETidDriveReports01';
  const HEAD = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet(SHEET, { 'Command_Queue': [HEAD.slice(0)] });
  S.props.QUEUE_SHEET_ID = SHEET;
  const rows = () => S.books[SHEET]['Command_Queue'];
  const last = () => rows()[rows().length - 1];
  const col = (row, n) => row[HEAD.indexOf(n)];
  const before = files().length;

  let r = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: 'PR 준비 완료 보고', report_files: [
      { name: 'PR 준비 보고.md', content: '# PR\n\n- 테스트 3,197건\n', summary: 'PR 준비' }] } });
  ok(r.ok === true, '인라인 보고서가 붙은 대화 접수', r);
  ok(files().length === before + 1, '드라이브 폴더에 파일이 생겼다');
  const saved = JSON.parse(String(last()[HEAD.indexOf('payload')]));
  ok(Array.isArray(saved.report_links) && saved.report_links.length === 1, 'payload.report_links 에 링크가 실린다', saved);
  ok(/^https:\/\/drive\.google\.com\/file\/d\//.test(saved.report_links[0].url), '링크는 드라이브 웹 주소');
  ok(/PR 준비 보고/.test(saved.report_links[0].n), '칩에 쓸 이름');
  ok(saved.prompt === 'PR 준비 완료 보고' && String(saved.report_links[0].url).indexOf('# PR') < 0,
    '보고서 본문은 payload 로 내려가지 않는다(링크만)');
  const item = r.item || {};
  ok(Array.isArray(item.report_links) && item.report_links.length === 1 && item.report_links[0].url === saved.report_links[0].url,
    '응답 item 에도 report_links(회의실 카드가 바로 그린다)');
  const f = files().filter(x => /PR 준비 보고/.test(x.name))[0];
  ok(f && JSON.parse(f.getDescription() || '{}').queueId === String(item.id), '만든 파일 설명에 그 오더 id 가 붙는다');
  ok(JSON.parse(f.getDescription() || '{}').author === 'portal', '작성자 = 발신자(portal)');

  // files 안에 {name, content} 로 보내는 창구도 같은 길로
  r = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: '둘째 보고', files: [{ name: '둘째.md', content: '내용2' }] } });
  ok(r.ok === true && (r.item.report_links || []).length === 1, 'files 안의 {name, content} 도 보고자료로 올린다', r.item);

  // 옛 창구 호환 — files 가 문자열 URL 배열
  r = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: '옛 창구 링크', files: ['https://drive.google.com/file/d/OLDID0123456789/view'] } });
  ok(r.ok === true, 'files 문자열 URL 배열도 접수된다(옛 창구 호환)');
  const saved3 = JSON.parse(String(last()[HEAD.indexOf('payload')]));
  ok((saved3.report_links || []).length === 1 && saved3.report_links[0].url.indexOf('OLDID') >= 0, '옛 링크는 그대로 칩이 된다', saved3.report_links);
  ok(!saved3.files, '링크는 files 가 아니라 report_links 로 간다');
  ok(post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: '이상한 첨부', files: ['not a url'] } }).code === 'bad_request',
    '주소가 아닌 문자열은 거절');

  // 이미 Drive 에 있는 첨부({id,n,s,m})는 예전 그대로 files 로
  r = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: '사진 첨부', files: [{ id: '1AbCdEfGhIjKlMnOpQrStUvWxYz0123', n: '사진.jpg', s: 2048, m: 'image/jpeg' }] } });
  ok(r.ok === true && (r.item.files || []).length === 1 && !r.item.report_links.length, '기존 첨부({id,n,s,m})는 files 로 그대로', r.item.files);

  // 거절 — 잘못된 보고서가 붙으면 오더 자체가 안 들어간다(고아 파일 없음)
  const n0 = rows().length, f0 = files().length;
  r = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: '나쁜 보고', report_files: [{ name: 'virus.exe', content: 'MZ' }] } });
  ok(r.ok === false && r.code === 'bad_request', '허용 밖 확장자는 오더 접수도 거절');
  ok(rows().length === n0 && files().length === f0, '줄도 파일도 안 생긴다');
  r = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: '큰 보고', report_files: [{ name: 'a.md', content: 'x'.repeat(300 * 1024) }] } });
  ok(r.ok === false && r.code === 'too_large', '큰 보고서는 too_large');
  ok(files().length === f0, '큰 보고서도 파일을 남기지 않는다');

  // 여러 개는 4개까지만(나머지는 조용히 버리지 않고 4개만 — 링크 칩 상한과 같은 규칙)
  r = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: '많은 보고', report_files: [1, 2, 3, 4, 5].map(i => ({ name: 'r' + i + '.md', content: 'c' + i })) } });
  ok(r.ok === true && r.item.report_links.length === 4, '보고서 5개를 보내면 4개까지 싣는다', (r.item.report_links || []).length);

  // 비서 발신 키로 대화 접수 + 인라인 보고서 — 작성자는 그 비서
  const TK = post({ action: 'agent_key_mint', key: K, as: 'cue' }).token;
  r = post({ action: 'queue_enqueue', key: TK, type: 'claude_prompt', workspace: 'gaegyebu', kind: 'chat', target: 'portal', prompt: '큐 보고',
    payload: { prompt: '큐 보고', report_files: [{ name: '큐 보고.md', content: '큐 내용' }] } });
  ok(r.ok === true && (r.item.report_links || []).length === 1, '비서 열쇠로도 보고서를 붙여 접수', r);
  const qf = files().filter(x => /큐 보고/.test(x.name))[0];
  ok(qf && JSON.parse(qf.getDescription() || '{}').author === 'cue', '보고서 작성자 = 그 비서(cue)');
  // 회의실이 실제로 읽는 길(queue_list)에서도 링크가 살아 있어야 한다 — 시트 셀의 payload 문자열에서 다시 만든다
  const one = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: '목록 확인', report_files: [{ name: '목록 보고.md', content: 'x' }] } });
  const lst = post({ action: 'queue_list', key: K, limit: 20 });
  const back = (lst.items || []).filter(x => x.id === one.item.id)[0] || {};
  ok(Array.isArray(back.report_links) && back.report_links.length === 1 && /^https:\/\//.test(back.report_links[0].url),
    'queue_list 로 다시 읽어도 report_links 가 남아 있다(회의실 카드가 이 값을 그린다)', back.report_links);

  // 일반(ask) 오더에도 보고서를 붙일 수 있다 — 본문 한도(2,000자)와 링크 자리는 별개
  r = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { prompt: '수정 오더에도 보고서', mode: 'ask', report_files: [{ name: '오더 보고.md', content: 'x' }] } });
  ok(r.ok === true && (r.item.report_links || []).length === 1, '일반(ask) 오더에도 보고서를 붙일 수 있다', r);
  // 본문 최대치 + 보고서 4개도 같이 들어간다(보고서 본문은 payload 에 없고 링크만 실리므로)
  r = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'portal', prompt: 'x'.repeat(9990),
      report_files: [1, 2, 3, 4].map(i => ({ name: 'r' + i + '.md', content: 'x' })) } });
  ok(r.ok === true && r.item.report_links.length === 4, '본문 9,990자 + 보고서 4개도 한 payload 에 들어간다', r.code);

  delete S.props.QUEUE_SHEET_ID;
}

console.log('H) 회의실(room/) — 카드 링크 칩 · 보고자료함');
{
  const js = fs.readFileSync(path.join(ROOT, 'room', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'room', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'room', 'app.css'), 'utf8');
  const m = js.match(/\/\/ <ROOM_CORE>([\s\S]*?)\/\/ <\/ROOM_CORE>/);
  ok(!!m, '<ROOM_CORE> 구간 표시가 있음');
  const mod = { exports: {} };
  try {
    new Function('module', 'exports', m[1] + '\nmodule.exports = { ROOM_REPORT_MAX, roomReportUrl, roomReportLinksHtml, esc };')(mod, mod.exports);
  } catch (e) { ok(false, '순수 구간을 불러오지 못함: ' + e.message); }
  const C = mod.exports || {};
  ok(C.ROOM_REPORT_MAX === 4, '카드에 다는 보고자료 칩은 4개까지');
  ok(C.roomReportUrl('https://drive.google.com/file/d/abc/view') !== '', 'https 드라이브 링크는 통과');
  ok(C.roomReportUrl('javascript:alert(1)') === '' && C.roomReportUrl('http://x/y') === '' && C.roomReportUrl('') === '',
    'javascript·http·빈 값은 링크로 안 쓴다');
  const it = { id: 'Q-r1', report_links: [
    { id: '1AbC', n: '주간 <b>보고</b>.md', url: 'https://drive.google.com/file/d/1AbC/view', author: 'pi1' },
    { id: '', n: '위험', url: 'javascript:alert(1)' },
    { id: '', n: '링크', url: 'https://drive.google.com/file/d/zzz/view' }] };
  const h = C.roomReportLinksHtml(it) || '';
  ok(/class="crs"/.test(h) && /class="crl"/.test(h), '보고자료 칩 묶음(crs)·칩(crl)을 그린다', h);
  ok(/href="https:\/\/drive\.google\.com\/file\/d\/1AbC\/view"/.test(h) && /target="_blank"/.test(h) && /rel="noopener noreferrer"/.test(h),
    '드라이브 링크를 새 탭으로 연다(noopener)');
  ok(/주간 &lt;b&gt;보고&lt;\/b&gt;\.md/.test(h) && !/<b>보고<\/b>/.test(h), '이름은 이스케이프한다');
  ok(h.indexOf('javascript:') < 0 && !/href="[^"]*javascript/.test(h), '위험한 링크는 아예 그리지 않는다');
  ok((C.roomReportLinksHtml({ report_links: [] }) || '') === '' && (C.roomReportLinksHtml({}) || '') === '', '없으면 아무것도 안 그린다');
  ok(C.roomReportLinksHtml({ report_links: [1, 2, 3, 4, 5].map(i => ({ n: 'r' + i, url: 'https://drive.google.com/file/d/x' + i + '/view' })) })
    .split('class="crl"').length - 1 === 4, '칩은 4개까지만');
  // 배선
  ok(/roomReportLinksHtml\(it\)/.test(js), '말풍선이 보고자료 링크를 그린다');
  ok(/api\('report_list'/.test(js), '보고자료함이 report_list 를 부른다');
  ok(/id="rptb"/.test(html), '머리/필터 줄에 보고자료함 버튼');
  ok(/id="rpt"/.test(html) && /id="rpt-list"/.test(html) && /id="rpt-x"/.test(html) && /id="rpt-note"/.test(html), '보고자료함 시트');
  ok(/function openReports\(/.test(js) && /function renderReports\(/.test(js), '열기·그리기 함수');
  ok(/\$?\('rptb'\)\.onclick = openReports/.test(js), '버튼이 보고자료함을 연다');
  ok(/\$?\('rpt-x'\)\.onclick = closeReports/.test(js) && /\$?\('rpt-bg'\)\.onclick = closeReports/.test(js), '닫기(버튼·배경)');
  // id 는 하나뿐이어야 한다 — 답장 배너(#rep·#rep-x)와 겹치면 openReports 가 엉뚱한 칸을 연다(2026-12-07 실제로 났던 실수)
  const ids = (html.match(/\sid="[^"]+"/g) || []).map(x => x.slice(5, -1));
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  ok(dup.length === 0, 'room/index.html 에 같은 id 가 두 번 나오지 않는다: ' + dup.join(','));
  ok(ids.indexOf('rpt') >= 0 && ids.indexOf('rep') >= 0 && ids.indexOf('rep-x') >= 0 && ids.indexOf('rpt-x') >= 0
    && 'rep' !== 'rpt', '답장 배너(rep)와 보고자료함(rpt)은 다른 id');
  ok(js.indexOf("$('rep-x').onclick = clearReply") >= 0 && js.indexOf("$('rpt-x').onclick = closeReports") >= 0,
    'rep-x 는 답장 취소, rpt-x 는 보고자료함 닫기');
  ok(/\.crl\{/.test(css) && /\.crs\{/.test(css) && /\.rpl\{/.test(css) && /\.rpt-note\{/.test(css), '보고자료 칩·목록 스타일');
  ok(!/http:\/\//.test(String(C.roomReportLinksHtml({ report_links: [{ n: 'x', url: 'http://a/b' }] }))), 'http 링크는 칩으로 안 만든다');
}

console.log(`\n📁 보고자료 연동 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
