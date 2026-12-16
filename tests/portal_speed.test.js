// ① 속도·안정성 (2026-12-03) — 시트 한 번 훑기 · 확인시각/커서 영속 · 중복 결과 보고 거절 · 인증 실패 가시화
//  실행: npm test  (tests/run-all.js 의 portal_speed)
//  눈으로 보는 것: ⑴ 오더함이 시트를 몇 칸 읽는가(예전 1,000줄 창 대비) ⑵ 6시간 캐시가 비어도 커서가 남는가
//                 ⑶ 같은 원글에 같은 비서가 두 번 보고하면 서버가 막는가 ⑷ 실패가 기록·표시되는가
const mk = require('./lib/portal_fake_server.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const S = mk(), K = S.KEY, post = S.post;
const get = q => JSON.parse(S.sb.doGet({ parameter: q }).getContent());
const HEAD = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
  'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
  'approval_by','approval_at','approval_note','approval_hash'];
const ISO = ms => new Date(ms).toISOString();
const chat = (target, prompt, x) => Object.assign({ prompt: prompt, mode: 'ask', kind: 'chat', target: target }, x || {});
const mkRow = (id, agoMin, source, payload, status) => {
  const row = new Array(HEAD.length).fill('');
  row[HEAD.indexOf('id')] = id;
  row[HEAD.indexOf('created_at')] = ISO(S.sb.Date.now() - agoMin * 60000);
  row[HEAD.indexOf('source')] = source;
  row[HEAD.indexOf('type')] = 'claude_prompt';
  row[HEAD.indexOf('payload')] = typeof payload === 'string' ? payload : JSON.stringify(payload);
  row[HEAD.indexOf('status')] = status || 'DONE';
  return row;
};
const useSheet = (id, rows) => { S.addSheet(id, { 'Command_Queue': rows }); S.props.QUEUE_SHEET_ID = id; return id; };
const rowsOf = id => (S.books[id] && S.books[id]['Command_Queue'] || []).filter((r, i) => i > 0 && String((r || [])[0] || '').trim());

console.log('1) 🚀 시트 한 번 훑기 — 상태 칸 1회 + 열린 줄 + 최근 N줄 (2026-12-03)');
{
  const KB = S.props.SECRET_KEY;
  const rows = [HEAD.slice()];
  // 40일 전에 온, 아직 안 끝난 말 하나를 맨 위에 — 예전 1,000줄 창 밖.
  rows.push(mkRow('Q-speed-old', 40 * 24 * 60, 'pi1', chat('cue', '@큐 40일 전 예약 건 확인해줘'), 'PENDING'));
  for (let i = 0; i < 2600; i++) rows.push(mkRow('Q-speed-fill' + i, 60 + (i % 5000), 'portal', { prompt: '지난 잡무 ' + i, mode: 'ask' }, 'DONE'));
  for (let i = 0; i < 10; i++) rows.push(mkRow('Q-speed-open' + i, 100 - i, 'pi1', chat('cue', '@큐 최근 일 ' + i), 'PENDING'));
  for (let i = 0; i < 90; i++) rows.push(mkRow('Q-speed-tail' + i, 30 - i, 'portal', chat('portal', '최근 대화 ' + i), 'DONE'));
  const SH = useSheet('SHEETidSpeed0101', rows);
  const total = rows.length - 1;

  S.resetCells();
  const list = post({ action: 'queue_list', key: KB, limit: 5 });
  const listCells = S.cells();
  ok(list.ok === true && list.scanned === total, 'queue_list 가 전 시트를 훑었다고 알려준다(scanned ' + list.scanned + ' / ' + total + ')');
  ok(list.scan_rows === 1000 && list.scan_open === true && list.recent_rows === 300, '응답 호환 필드 유지 + 최근 창 300줄');
  ok(list.scanned_recent === 300 && list.scanned_open === 1, '본문은 최근 300줄 + 창 밖 열린 1줄만 읽는다(개수 보고)');
  ok(list.pending === 11 && list.done === 2690, '건수는 창 밖 역사까지 전 시트 기준(대기 11 · 완료 2690)');
  ok(list.items.length === 5 && list.items[0].id === 'Q-speed-tail89', '최근 순서·limit 은 그대로(화면이 흔들리지 않는다)');
  // 예전 경로 비용 = 창 위 1,701줄 × 1칸 + 최근 1,000줄 × 30칸
  const oldCells = (total - 1000) + 1000 * 30;
  ok(listCells < oldCells / 2, '읽는 칸 수가 예전 1,000줄 창의 절반 아래(' + listCells + '칸 < ' + Math.round(oldCells / 2) + '칸 · 예전 ≈' + oldCells + '칸)');

  const cue = post({ action: 'queue_list', key: KB, target: 'cue', limit: 20 });
  ok(cue.items.some(x => x.id === 'Q-speed-old'), '창 밖 40일 전 대기 줄도 내 앞 목록에 나온다');
  ok(cue.items.filter(x => x.status === 'PENDING').length === 11, '내 앞 대기 11건이 전부 목록에 온다(창 사각지대 없음)');

  S.resetCells();
  const head = post({ action: 'queue_head', key: KB });
  const headCells = S.cells();
  ok(head.ok === true && head.item && head.item.id === 'Q-speed-tail89', 'queue_head 는 최신 1건을 그대로 준다');
  ok(head.scanned === total && head.open === 11 && head.pending === 11, 'queue_head 는 최근 1건 + 열린 줄 개수를 싸게 알려준다(open 11)');
  ok(headCells < 5000, 'queue_head 는 열린 줄 본문을 읽지 않는다(' + headCells + '칸 — 예전 1,000줄×30칸 + 상태 칸)');
  ok(headCells < listCells, 'queue_head 가 queue_list 보다 싸다(' + headCells + ' < ' + listCells + ')');

  const br = post({ action: 'queue_brief', key: KB });
  const ag = id => (br.agents || []).find(a => a.id === id) || {};
  ok(br.ok === true && br.scanned === total && br.scanned_open === 1, '브리핑도 목록과 같은 창구를 쓴다(예전엔 브리핑만 옛 창이었다)');
  ok(ag('cue').unread === 11 && ag('cue').oldest_unread && ag('cue').oldest_unread.id === 'Q-speed-old',
    '브리핑의 가장 오래된 안 읽은 말이 40일 전 건(창 밖) — 브리핑 사각지대 해소');
  // 반응·완료·집기가 쓰는 '한 줄 찾기'도 id 칸만 훑는다(예전: 최근 1,000줄 × 30칸)
  S.resetCells();
  const rx = post({ action: 'queue_react', key: KB, as: 'cue', id: 'Q-speed-open0', emoji: '👀' });
  const rxCells = S.cells();
  ok(rx.ok === true && rx.id === 'Q-speed-open0', '반응은 그 줄을 찾아 남는다(2,700줄 시트)');
  ok(rxCells < 3000, '한 줄 찾기도 id 칸 1회 + 그 줄만(' + rxCells + '칸 — 예전 ≈30,000칸)');
  const gone = post({ action: 'queue_react', key: KB, as: 'cue', id: 'Q-speed-없음', emoji: '👀' });
  ok(gone.ok === false && gone.code === 'not_found', '없는 id 는 예전처럼 not_found');
  ok(rowsOf(SH).length === total, '읽기만 하고 시트는 그대로');
}

console.log('2) 💾 확인시각·받은편지함 커서 영속화 — 6시간 캐시가 비어도 (2026-12-03)');
{
  const KB = S.props.SECRET_KEY;
  useSheet('SHEETidSpeed0201', [HEAD.slice()]);
  const cache = S.cache();
  const prop = () => { try { return JSON.parse(S.props.QQ_CHECK_LOG_JSON || '{}'); } catch (e) { return {}; } };

  let ib = post({ action: 'queue_inbox', key: KB, as: 'vooy2' });
  ok(ib.ok === true && ib.count === 0, '빈 오더함 — 받은편지함 호출');
  ok(!!prop().vooy2, '마지막 확인 시각이 ScriptProperties 에 영속된다(캐시 6시간과 별개)');
  cache.remove('qq_check_log_v1');                       // 6시간 지나 캐시가 빈 것과 같은 상태
  let br = post({ action: 'queue_brief', key: KB });
  const ag = id => (br.agents || []).find(a => a.id === id) || {};
  ok(!!ag('vooy2').last_check_at, '캐시가 비어도 브리핑에 마지막 확인이 남는다(정지 오판 방지)');
  ok(!!cache.get('qq_check_log_v1'), '영속 저장소에서 읽으면 캐시를 다시 채운다(미스 시 폴백)');

  // 커서: 확인(T0) → 1분 뒤 @전체 공지 → 7시간 자고 캐시 만료 → 받은편지함
  post({ action: 'queue_enqueue', key: KB, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: chat('all', '@전체 7시간 자는 동안 온 공지') });
  S.tick(7 * 3600000);
  cache.remove('qq_check_log_v1');
  cache.remove('qq_check_pv_vooy2');
  ib = post({ action: 'queue_inbox', key: KB, as: 'vooy2' });
  ok((ib.items || []).some(x => /7시간 자는 동안/.test(x.summary)),
    '6시간 넘게 자도 그 사이 온 @전체 말이 유실되지 않는다(커서가 영속)');
  const again = post({ action: 'queue_inbox', key: KB, as: 'vooy2' });
  ok(!(again.items || []).some(x => /7시간 자는 동안/.test(x.summary)), '같은 @전체 말은 한 번만 전달된다(되풀이 없음)');

  const fresh = post({ action: 'queue_inbox', key: KB, as: 'keyring2' });
  ok(fresh.ok === true && !(fresh.items || []).some(x => /7시간 자는 동안/.test(x.summary)),
    '확인 기록이 없는 비서는 예전처럼 최근 6시간만 본다(규칙 유지)');
  ok(Object.keys(prop()).length <= 40, '영속 저장소는 작은 표 하나(비서 40명까지)');
}

console.log('3) 🔁 같은 원글에 같은 비서의 두 번째 결과 보고는 서버가 거절 (2026-12-03)');
{
  const KB = S.props.SECRET_KEY;
  const SH = useSheet('SHEETidSpeed0301', [HEAD.slice()]);
  const say = (source, payload) => post({ action: 'queue_enqueue', key: KB, type: 'claude_prompt',
    workspace: 'gaegyebu', source: source, payload: payload });
  const parent = say('pi1', chat('cue', '[총괄 → @큐] 가계부 점검 부탁')).item;
  const a1 = say('cue', chat('portal', '[큐] 점검 끝냈습니다. 이상 없음.', { reply_to: parent.id, done: true }));
  ok(a1.ok === true && a1.closed && a1.closed.id === parent.id, '첫 결과 보고는 접수되고 원글이 닫힌다');
  const n1 = rowsOf(SH).length;
  const a2 = say('cue', chat('portal', '[큐] 점검 끝냈습니다. 이상 없음.', { reply_to: parent.id, done: true }));
  ok(a2.ok === false && a2.code === 'duplicate_done' && a2.duplicate === true, '두 번째 결과 보고는 duplicate_done 으로 거절');
  ok(a2.answer_id === a1.item.id && a2.item && a2.item.id === a1.item.id, '거절 응답이 이미 낸 보고 id 를 알려 준다');
  ok(rowsOf(SH).length === n1, '거절된 보고는 시트에 줄을 만들지 않는다');
  ok(/이미 .* 결과를 보고/.test(String(a2.note)), '왜 거절됐는지 한 줄로 알려 준다');

  const a3 = say('cue2', chat('portal', '[큐투] 확인했습니다.', { reply_to: parent.id, done: true }));
  ok(a3.ok === true, '다른 비서(큐투)의 보고는 따로 접수된다');

  const parent2 = say('pi1', chat('vooy', '[총괄 → @부이] 비교표 조사')).item;
  const p1 = say('vooy', chat('portal', '착수했습니다 — 오후까지 조사하겠습니다.', { reply_to: parent2.id, progress: true }));
  const p2 = say('vooy', chat('portal', '[부이] 조사 완료 · 표는 회의실 첨부에', { reply_to: parent2.id, done: true }));
  ok(p1.ok === true && p1.progress && p1.progress.progress === true, '착수 보고는 원글을 닫지 않는다(기존 규칙)');
  ok(p2.ok === true && p2.closed && p2.closed.id === parent2.id, '착수 보고 다음의 결과 보고는 막지 않고 원글을 닫는다');

  const human = post({ action: 'queue_enqueue', key: KB, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: chat('pi1', '레이 님 확인 부탁', { reply_to: parent2.id, done: true }) });
  ok(human.ok === true && human.item.source === 'portal', '사람(portal)이 쓰는 말은 이 규칙에 걸리지 않는다');
}

console.log('4) 🚦 인증 실패 code · queue_react 실패 기록 (2026-12-03)');
{
  const KB = S.props.SECRET_KEY;
  useSheet('SHEETidSpeed0401', [HEAD.slice(), mkRow('Q-speed-react1', 5, 'pi1', chat('cue', '@큐 확인'), 'PENDING')]);

  const bad = get({ action: 'queue_list', key: 'nope' });
  ok(bad.ok === false && bad.code === 'unauthorized' && bad.error === 'unauthorized', 'GET 인증 실패도 code:unauthorized 를 준다');
  const badp = post({ action: 'queue_list', key: 'x'.repeat(64) });
  ok(badp.ok === false && badp.code === 'unauthorized', 'POST 인증 실패도 같다(비서 클라이언트가 분기할 수 있게)');
  ok(post({ action: 'queue_list', key: KB }).ok === true, '맞는 키는 그대로 통과');

  const TK = post({ action: 'agent_key_mint', key: KB, as: 'keyring' }).token;
  ok(/^kr-/.test(TK || ''), '시험용 비서 열쇠 발급(keyring)');
  let r = get({ action: 'queue_react', key: TK, id: 'Q-nope-speed', emoji: '👀' });
  ok(r.ok === false && r.code === 'not_found', '없는 오더에 대한 반응은 not_found');
  r = get({ action: 'queue_react', key: TK, id: 'Q-speed-react1', emoji: 'x' });
  ok(r.ok === false && r.code === 'bad_request', '정해진 이모지 밖은 bad_request');
  r = post({ action: 'queue_react', key: KB, as: 'vooy', id: 'Q-nope-speed', emoji: '👀' });
  ok(r.ok === false && r.code === 'not_found', 'POST 경로도 같은 규칙으로 거절');

  const wl = post({ action: 'webhook_last', key: KB });
  ok(Array.isArray(wl.react_fail) && wl.react_fail.length >= 3, '실패 기록이 링버퍼에 남는다(' + (wl.react_fail || []).length + '건)');
  ok(wl.react_fail.some(x => x.as === 'keyring' && x.code === 'not_found' && x.id === 'Q-nope-speed'),
    '누가·무엇으로 실패했는지 남는다(as·id·code)');
  ok(wl.react_fail.some(x => x.code === 'bad_request'), '잘못된 입력도 남는다');
  ok(!JSON.stringify(wl.react_fail).includes('kr-') && !JSON.stringify(wl.react_fail).includes('확인 부탁'),
    '링버퍼에 열쇠·본문은 남지 않는다');
  ok(wl.react_fail.length <= 20, '링버퍼는 최근 20건까지만(시트 쓰기 없음)');

  const br = post({ action: 'queue_brief', key: KB });
  ok(br.totals.react_fail >= 3 && Array.isArray(br.react_fail_recent) && br.react_fail_recent.length,
    '브리핑에 반응 실패 건수·최근 기록이 실린다(③ 관제판 재료)');
  ok(br.react_fail_recent[0].at && br.react_fail_recent[0].code, '기록 모양 — 시각·코드');

  const okReact = post({ action: 'queue_react', key: KB, as: 'cue', id: 'Q-speed-react1', emoji: '👀' });
  ok(okReact.ok === true && okReact.emoji === '👀', '성공한 반응은 실패 기록을 늘리지 않는다');
  const wl2 = post({ action: 'webhook_last', key: KB });
  ok(wl2.react_fail.length === wl.react_fail.length, '성공은 기록되지 않는다');
}

console.log('5) 🧷 기존 main 기능 보존 — 한도 인계 릴레이 · 10,000자 · 1:1 방 표식 · 버전 (2026-12-03.collab)');
{
  const KB = S.props.SECRET_KEY;
  useSheet('SHEETidSpeed0501', [HEAD.slice()]);
  const p = post({ action: 'ping', key: KB });
  // 2026-12-07 — 순번은 마지막에 바꾼 것이 이긴다. 같은 날 여러 번 올렸으므로 가장 뒤(제휴 유형)를 기대한다.
  // 2026-12-14 — agents.json 단일 정본 + 비서 공용 열쇠 1개(ag-).
  // 2026-12-16 — 허브 렌더 옵션(hub-render)과 현황판(board-users)을 한 판으로 합치며 판 이름이 또 바뀌었다.
  //  배포마다 시험이 깨지지 않게 판 이름은 형식(날짜.판이름)만 본다(c9363ec 와 같은 방침).
  ok(/^20\d{2}-\d{2}-\d{2}\.[a-z][a-z0-9-]*$/.test(p.version || ''), 'SERVER_VERSION = 날짜.판이름 형식(지금 ' + p.version + ')');
  const long = '길게 보고하는 비서의 글 '.repeat(600);
  const r = post({ action: 'queue_enqueue', key: KB, type: 'claude_prompt', workspace: 'gaegyebu', source: 'cue',
    payload: chat('portal', long.slice(0, 9000)) });
  ok(r.ok === true && r.item.kind === 'chat', '대화 9,000자도 그대로 접수(10,000자 한도 유지)');
  const over = post({ action: 'queue_enqueue', key: KB, type: 'claude_prompt', workspace: 'gaegyebu', source: 'cue',
    payload: chat('portal', 'x'.repeat(10050)) });
  ok(over.ok === false && over.code === 'too_long', '10,000자 넘는 대화는 예전처럼 too_long 으로 막는다');
  const ib = post({ action: 'queue_inbox', key: KB, as: 'pi1' });
  ok(ib.ok === true && ib.relay && Array.isArray(ib.relay.order) && ib.relay.order[0] === 'pi1',
    '한도 인계 릴레이(relay.order·lead)가 그대로 내려온다');
  ok(!!ib.report_rule, '보고 규칙 문구도 그대로');
}

console.log(`\n속도·안정성 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
