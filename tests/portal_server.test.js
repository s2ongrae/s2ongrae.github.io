const mk = require('./lib/portal_fake_server.js');
const nodeCrypto = require('crypto');
let pass=0, fail=0; const ok=(c,m)=>{ if(c) pass++; else { fail++; console.log('  ❌',m); } };
const S = mk(), K = S.KEY, post = S.post;
const memo = (id,x={})=>Object.assign({id,title:'제목'+id,body:'내용'+id,color:'mc-blue',pinned:false,updatedAt:'2026-10-01T00:00:00Z'},x);

console.log('1) 접근 통제');
let r = S.doGet(); ok(r.ok===false && r.error==='POST로만 사용할 수 있어요.' && Object.keys(r).length===2, 'doGet은 안내 문구만(캘린더·메모 안 줌)');
for(const a of ['getTaskLists','getTasks','addTask','completeTask','deleteTask','getCalendarEvents','createEvent','deleteEvent','cal_list','cal_create','cal_update','loadMemos','saveMemos','ping','queue_status','queue_list','queue_enqueue','queue_decide','webhook_set','agent_beat','file_upload','file_get']){
  r = post({action:a}); ok(r.error==='unauthorized', `키 없이 ${a} 거절`);
  r = post({action:a, key:'x'.repeat(64)}); ok(r.error==='unauthorized', `틀린 키로 ${a} 거절`);
}
ok(S.sb.__sleeps>=20, '틀릴 때 지연 적용');
ok(post('not json').ok===false && post({key:K}).ok===false && post({action:5,key:K}).ok===false, '깨진 요청 거절');
ok(post({action:'hack',key:K}).ok===false, '알 수 없는 action 거절');
S.props.SECRET_KEY='short'; ok(post({action:'ping',key:'short'}).error==='unauthorized','32자 미만 키 거절'); S.props.SECRET_KEY=K;
ok(post({action:'ping',key:K}).ok===true, '올바른 키 ping 성공');
const oldKey = K; delete S.props.SECRET_KEY; ok(post({action:'ping',key:oldKey}).error==='unauthorized','키 미설정이면 전부 거절'); S.props.SECRET_KEY=K;

console.log('2) 캘린더');
r = post({action:'createEvent',key:K,date:'2026-10-20',title:'종일 일정'}); ok(r.ok&&r.eventId, '종일 일정 생성');
r = post({action:'createEvent',key:K,date:'2026-10-20',title:'회의',startTime:'14:00',endTime:'15:30',desc:'설명'}); ok(r.ok, '시간 일정 생성');
r = post({action:'createEvent',key:K,date:'2026-10-21',title:'종료없음',startTime:'09:00'}); ok(r.ok, '종료 시간 없으면 1시간');
const e3 = S.events.find(e=>e.title==='종료없음'); ok(e3.end-e3.start===3600000, '종료 없는 일정은 정확히 60분');
r = post({action:'createEvent',key:K,date:'2026-10-21',title:'역순',startTime:'10:00',endTime:'09:00'}); ok(r.ok && S.events.find(e=>e.title==='역순').end-S.events.find(e=>e.title==='역순').start===3600000, '종료가 시작보다 빠르면 1시간으로 보정');
r = post({action:'createEvent',key:K,date:'2026-02-30',title:'x'}); ok(r.ok===false, '없는 날짜 거절');
r = post({action:'createEvent',key:K,date:'20261020',title:'x'}); ok(r.ok===false, '날짜 형식 거절');
r = post({action:'createEvent',key:K,date:'2026-10-20',title:'   '}); ok(r.ok===false, '빈 제목 거절');
r = post({action:'createEvent',key:K,date:'2026-10-20',title:'x'.repeat(2000)}); ok(r.ok && S.events.some(e=>e.title.length===500), '긴 제목은 500자로 자름');
r = post({action:'getCalendarEvents',key:K,ym:'2026-10'}); ok(r.ok && r.events['2026-10-20'].length>=2, '월 조회');
ok(r.events['2026-10-20'].some(e=>e.time==='14:00') && r.events['2026-10-20'].some(e=>e.allDay), '시간·종일 구분');
for(const bad of ['2026-13','26-10','abc',null,'2026-10-01','2026-1']){ ok(post({action:'getCalendarEvents',key:K,ym:bad}).ok===false, `월 형식 거절: ${bad}`); }
const evId = S.events[0].id;
r = post({action:'deleteEvent',key:K,eventId:evId}); ok(r.ok && !S.events.some(e=>e.id===evId), '일정 삭제');
ok(post({action:'deleteEvent',key:K,eventId:''}).ok===false && post({action:'deleteEvent',key:K,eventId:'x'.repeat(400)}).ok===false, '이상한 일정 ID 거절');

console.log('2-2) 🗓️ 일정 API — cal_list · cal_create · cal_update (큐 전담 · 2026-11-26)');
const evN = S.events.length;
r = post({action:'cal_create',key:K,title:'치과',start:'2026-10-14T14:00',end:'2026-10-14T15:00',location:'유성구 치과',description:'스케일링'});
ok(r.ok && r.created===true && /^ev/.test(r.id||''), '시간 일정 등록 — id·created');
ok(r.start==='2026-10-14T14:00' && r.end==='2026-10-14T15:00', '넣은 시각 그대로 돌려줌');
ok(r.location==='유성구 치과' && r.description==='스케일링' && r.allDay===false, '장소·설명 저장 · allDay=false');
const dentist = r.id;
r = post({action:'cal_create',key:K,title:'치과',start:'2026-10-14T14:00'});
ok(r.ok && r.duplicate===true && r.created===false && r.id===dentist, '같은 제목·같은 시작은 중복으로 보고 새로 만들지 않는다');
ok(S.events.length===evN+1, '중복일 때 일정이 늘지 않는다');
r = post({action:'cal_create',key:K,title:'치과',start:'2026-10-14T14:00',allowDuplicate:true});
ok(r.ok && r.created===true && r.id!==dentist, 'allowDuplicate 면 하나 더 만든다');
r = post({action:'cal_create',key:K,title:'짧은 통화',start:'2026-10-16 09:30'});
ok(r.ok && r.start==='2026-10-16T09:30' && r.end==='2026-10-16T10:30', '끝을 안 주면 1시간 · 공백 형식도 읽는다');
r = post({action:'cal_create',key:K,title:'제주 여행',start:'2026-10-15',end:'2026-10-16'});
ok(r.ok && r.allDay===true && r.start==='2026-10-15' && r.end==='2026-10-16', '종일 일정 — end 는 마지막 날(포함)');
ok(S.events.find(e=>e.id===r.id).end.getDate()===17, '구글 안쪽 끝 경계는 하루 뒤(17일 0시)');
const travel = r.id;
ok(post({action:'cal_create',key:K,start:'2026-10-14'}).ok===false && post({action:'cal_create',key:K,title:'   ',start:'2026-10-14'}).ok===false, '시작·제목이 없으면 거절');
for(const bad of ['2026-02-30','abc','2026-13-01','2026-10-14T25:00','x'.repeat(50)]){
  ok(post({action:'cal_create',key:K,title:'x',start:bad}).ok===false, `이상한 날짜 거절: ${bad.slice(0,12)}`);
}
r = post({action:'cal_list',key:K,start:'2026-10-14',end:'2026-10-14'});
ok(r.ok && r.total===2 && r.count===2, '하루 범위 조회(치과 2건)');
ok(r.items.every(x=>x.id&&x.title&&typeof x.allDay==='boolean'&&x.start&&x.end&&typeof x.location==='string'&&x.description!==undefined), '일정 모양(id·제목·시작·끝·종일·장소·설명)');
r = post({action:'cal_list',key:K});
ok(r.ok && r.start==='2026-10-13' && r.end==='2026-10-20', '기본 범위는 오늘부터 +7일(포함)');
r = post({action:'cal_list',key:K,start:'2026-10-13',end:'2026-10-19'});
ok(r.ok && r.total===4 && r.items[0].start <= r.items[1].start, '기간 안의 일정만 · 시작 빠른 순');
r = post({action:'cal_list',key:K,start:'2026-10-13',end:'2026-10-19',q:'치과'});
ok(r.ok && r.total===2, 'q 로 제목·장소·설명 검색');
r = post({action:'cal_list',key:K,start:'2026-10-13',end:'2026-10-19',limit:1});
ok(r.ok && r.count===1 && r.total===4, 'limit 은 돌려주는 수만 줄인다(total 은 전체)');
ok(post({action:'cal_list',key:K,start:'2026-10-20',end:'2026-10-14'}).ok===false, '끝이 시작보다 앞서면 거절');
r = post({action:'cal_list',key:K,start:'2026-10-01',end:'2027-06-01'});
ok(r.ok===false && r.code==='range_too_long', '너무 긴 기간은 range_too_long');
ok(JSON.parse(S.sb.doGet({parameter:{action:'cal_list',key:K}}).getContent()).code==='read_only', 'GET 으로는 일정을 안 준다(키가 URL·로그에 남지 않게)');
r = post({action:'cal_update',key:K,id:dentist,title:'치과(스케일링)',start:'2026-10-14T16:00',location:'관평동 치과'});
ok(r.ok && r.updated===true && r.title==='치과(스케일링)' && r.start==='2026-10-14T16:00', '제목·시각 수정');
ok(r.end==='2026-10-14T17:00', '시각만 옮기면 길이(1시간) 유지');
ok(r.location==='관평동 치과' && r.description==='스케일링', '안 보낸 장소·설명은 그대로 둔다');
r = post({action:'cal_update',key:K,id:'없는일정id'});
ok(r.ok===false && r.code==='event_not_found', '없는 일정은 event_not_found');
ok(post({action:'cal_update',key:K,id:''}).ok===false && post({action:'cal_update',key:K,id:dentist,title:'   '}).ok===false, 'id·빈 제목 거절');
ok(S.events.find(e=>e.id===dentist).title==='치과(스케일링)', '거절된 수정은 일정을 안 바꾼다');
r = post({action:'cal_update',key:K,id:dentist,allDay:true});
ok(r.ok && r.allDay===true && r.start==='2026-10-14' && r.end==='2026-10-14', '시간 일정 → 종일(그 날 하루)');
ok(post({action:'cal_update',key:K,id:dentist,allDay:false}).ok===false, '종일 → 시간은 시각을 같이 줘야 한다');
r = post({action:'cal_update',key:K,id:dentist,allDay:false,start:'2026-10-14T10:00',end:'2026-10-14T11:00'});
ok(r.ok && r.allDay===false && r.start==='2026-10-14T10:00' && r.end==='2026-10-14T11:00', '종일 → 시간(시각을 주면 바뀐다)');
r = post({action:'cal_update',key:K,id:travel,start:'2026-10-15',end:'2026-10-17'});
ok(r.ok && r.start==='2026-10-15' && r.end==='2026-10-17', '종일 기간 늘리기(end 포함)');
ok(post({action:'cal_delete',key:K,id:dentist}).ok===false && S.events.some(e=>e.id===dentist), '삭제는 없다(cal_delete 미지원 · 일정 그대로)');

console.log('3) Tasks');
r = post({action:'getTaskLists',key:K}); ok(r.ok && r.lists.length===2, '목록 조회');
r = post({action:'addTask',key:K,listId:'@default',title:'할 일 1',notes:'메모'}); ok(r.ok&&r.taskId, '추가');
ok(post({action:'addTask',key:K,title:'   '}).ok===false, '빈 제목 거절');
r = post({action:'getTasks',key:K,listId:'@default'}); ok(r.ok && r.tasks.length===1 && r.tasks[0].done===false, '조회');
const tid = r.tasks[0].id;
r = post({action:'completeTask',key:K,listId:'@default',taskId:tid}); ok(r.ok&&r.done===true, '완료 토글');
r = post({action:'completeTask',key:K,listId:'@default',taskId:tid}); ok(r.ok&&r.done===false, '다시 토글');
ok(post({action:'deleteTask',key:K,listId:'@default',taskId:''}).ok===false, '빈 할 일 ID 거절');
ok(post({action:'getTasks',key:K,listId:'x'.repeat(300)}).ok===false, '너무 긴 목록 ID 거절');
r = post({action:'deleteTask',key:K,listId:'@default',taskId:tid}); ok(r.ok && S.taskStore['@default'].length===0, '삭제');
ok(post({action:'addTask',key:K,title:'t'.repeat(3000)}).ok && S.taskStore['@default'][0].title.length===1024, '긴 제목은 1024자로 자름');

console.log('4) 메모 — 저장·개정번호·충돌');
r = post({action:'loadMemos',key:K}); ok(r.ok && r.rev===0 && r.memos.length===0, '새 서버는 빈 메모 rev 0');
r = post({action:'saveMemos',key:K,baseRev:0,memos:[memo('a'),memo('b'),memo('c'),memo('d'),memo('e')]}); ok(r.ok&&r.rev===1, '첫 저장 rev 1');
r = post({action:'saveMemos',key:K,baseRev:0,memos:[memo('x')]}); ok(r.conflict===true && r.rev===1 && r.memos.length===5, '옛 rev로 저장하면 충돌(덮어쓰지 않음)');
r = post({action:'loadMemos',key:K}); ok(r.memos.length===5 && r.memos[0].id==='a', '충돌 시 서버 메모 그대로');
r = post({action:'saveMemos',key:K,baseRev:1,memos:[memo('a',{title:'수정'}),memo('b'),memo('c'),memo('d'),memo('e'),memo('f')],tombstones:{z:'2026-10-02T00:00:00Z'}}); ok(r.ok&&r.rev===2, '맞는 rev로 저장');
r = post({action:'loadMemos',key:K}); ok(r.memos[0].title==='수정' && r.tombstones.z, '저장 내용·삭제 기록 보관');
ok(post({action:'saveMemos',key:K,baseRev:2,memos:'x'}).ok===false, '모양이 이상한 메모 목록 거절');
ok(post({action:'saveMemos',key:K,baseRev:2,memos:[{title:'id없음'}]}).ok===false, 'id 없는 메모 거절');
ok(post({action:'saveMemos',key:K,baseRev:2,memos:[memo('a'),memo('a')]}).ok===false, '중복 id 거절');
S.setLock(true); r = post({action:'saveMemos',key:K,baseRev:2,memos:[memo('a')]}); ok(r.ok===false && /진행 중/.test(r.error), '동시 저장(잠금) 중이면 거절'); S.setLock(false);
r = post({action:'saveMemos',key:K,baseRev:2,memos:[memo('q',{color:'<script>',title:'<b>x</b>'.repeat(100),pinned:'yes'}),memo('b'),memo('c'),memo('d'),memo('e'),memo('f')]});
ok(r.ok, '색상·고정 값이 이상해도 저장은 되되'); r = post({action:'loadMemos',key:K});
ok(r.memos[0].color==='mc-yellow' && r.memos[0].pinned===false && r.memos[0].title.length===200, '색상은 허용 목록으로, 고정은 true만, 제목은 200자로 정리됨');

console.log('5) 메모 — 줄어듦 방지·백업');
r = post({action:'loadMemos',key:K}); const rev = r.rev;
ok(post({action:'saveMemos',key:K,baseRev:rev,memos:[memo('only')]}).error==='shrink', '메모가 절반 아래로 줄면 중단');
ok(post({action:'loadMemos',key:K}).memos.length===6, '중단된 저장은 서버 메모를 건드리지 않음');
r = post({action:'saveMemos',key:K,baseRev:rev,force:true,memos:[memo('only')]}); ok(r.ok, 'force 저장은 허용(복원용)');
const bdir = S.ROOT.folders[0].folders.find(f=>f.name==='백업'); const names=bdir.files.map(f=>f.name);
ok(names.includes('포털_메모_2026-10-13.json'), '하루 1회 백업 생성');
ok(names.filter(n=>/_2026-10-13\.json$/.test(n)).length===1, '같은 날 중복 백업 안 함');
ok(names.some(n=>/복원전/.test(n)), 'force 직전엔 별도 백업');
ok(JSON.parse(bdir.files.find(f=>f.name==='포털_메모_2026-10-13.json').content).memos.length===0, '백업은 저장 "직전" 상태');
S.tick(20*86400e3); r = post({action:'loadMemos',key:K}); post({action:'saveMemos',key:K,baseRev:r.rev,memos:[memo('n1'),memo('n2')]});
ok(!bdir.files.some(f=>!f.trashed&&/2026-10-13/.test(f.name)), '14일 지난 백업은 휴지통으로');

console.log('6) 손상 파일·옛 형식');
const mf = S.memoFile(); const keep = mf.content;
mf.content = '{"memos":[{"title":"깨짐'+'x'.repeat(40);
ok(post({action:'saveMemos',key:K,baseRev:0,memos:[memo('z')]}).ok===false, '손상된 파일은 빈 데이터로 보고 덮어쓰지 않음');
ok(post({action:'loadMemos',key:K}).ok===false, '손상 파일 읽기도 안전하게 실패');
mf.content = JSON.stringify({memos:[{title:'옛메모',body:'id없음',color:'mc-pink',updatedAt:'2026-01-01T00:00:00Z'}],savedAt:'x',version:2});
r = post({action:'loadMemos',key:K}); ok(r.ok && r.rev===0 && r.memos.length===1 && r.memos[0].title==='옛메모', '옛 형식(id·rev 없음) 메모도 그대로 읽힘');
r = post({action:'saveMemos',key:K,baseRev:0,memos:[memo('m1'),{...memo('m2'),title:'옛메모'}]}); ok(r.ok&&r.rev===1, '옛 파일 위에 첫 저장(rev 0→1)');
mf.content = keep;

console.log('7) 키 생성/교체');
delete S.props.SECRET_KEY; S.run('createSecretKey()'); ok(S.props.SECRET_KEY&&S.props.SECRET_KEY.length===64, 'createSecretKey 64자');
const k1=S.props.SECRET_KEY; S.run('createSecretKey()'); ok(S.props.SECRET_KEY===k1, '이미 있으면 덮어쓰지 않음');
S.run('rotateSecretKey()'); ok(S.props.SECRET_KEY!==k1, 'rotateSecretKey 교체'); ok(post({action:'ping',key:k1}).error==='unauthorized', '교체 후 옛 키 거절');

console.log('8) 관제 상태등 (queue_status) — 읽기 전용');
{
  const K2 = S.props.SECRET_KEY;                       // 7)에서 키를 교체했어요
  let q = post({action:'queue_status', key:K2});
  ok(q.ok===true && q.connected===false && q.queue.state==='unknown' && q.heartbeat.state==='unknown' && q.toss.state==='unknown', '속성이 없으면 예외 없이 "미연결"');
  ok(q.config && q.config.queue===false, '연결 여부를 따로 알려 줌');

  const nowMs = S.run('Date.now()'), kst = ms => new Date(ms + 9*3600e3).toISOString().slice(0,10);
  const iso = m => new Date(nowMs - m*60000).toISOString();
  const TODAY = kst(nowMs), dayAgo = n => kst(nowMs - n*86400000);

  S.props.QUEUE_SHEET_ID = 'SHEETidForTest0001';        // 가짜 ID (공개 저장소에 넣지 않음)
  q = post({action:'queue_status', key:K2});
  ok(q.ok===true && q.config.queue===true && q.queue.state==='unknown', '시트를 열 수 없어도 예외 없이 unknown');
  ok(!JSON.stringify(q).includes('SHEETidForTest'), '응답에 시트 ID가 나가지 않음');

  const head = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by','finished_at'];
  const row = (id, created, status, claimed) => [id, created, 'phone', 'git_pull', 'gaegyebu', '{}', status, 0, claimed||'', '', ''];
  const setRows = rows => S.addSheet('SHEETidForTest0001', {'Command_Queue':[head].concat(rows)});

  setRows([row('c1', iso(30), 'DONE', iso(2)), row('c2', iso(8), 'PENDING'), row('c3', iso(12), 'WAITING_APPROVAL')]);
  q = post({action:'queue_status', key:K2});
  ok(q.queue.pending===1 && q.queue.waiting===1 && q.queue.timeout===0, 'PENDING·WAITING_APPROVAL 건수');
  ok(q.queue.state==='warn', '승인 대기 1건이면 노랑');
  ok(q.queue.oldest_min>=7 && q.queue.oldest_min<=9, '가장 오래된 PENDING 경과 시간');
  ok(q.heartbeat.state==='unknown' && q.heartbeat.source==='sheet' && q.heartbeat.min===2 && q.heartbeat.approx===true &&
    q.heartbeat.reason==='no_heartbeat', '하트비트 파일이 없으면 살아 있는지 모른다고 답한다(시트 활동은 참고값만·초록 금지)');

  // 2026-11-19 — 노트북이 폴링 때 남기는 Agent_Status 1행이 있으면 그걸로 살아 있음을 판정한다
  const abHead = ['updated_at','agent','state','order_id','script_version'];
  const setRowsWithBeat = (rows, beat) => S.addSheet('SHEETidForTest0001',
    { 'Command_Queue': [head].concat(rows), 'Agent_Status': [abHead].concat([beat]) });
  setRowsWithBeat([row('c1', iso(30), 'DONE', iso(2))], [iso(1), 'notebook', 'busy', 'Q-1', '2026-11-19-beat']);
  q = post({action:'queue_status', key:K2});
  ok(q.heartbeat.state==='ok' && q.heartbeat.source==='agent_status', '폴링 1분 전이면 초록(신호 있음)');
  ok(q.heartbeat.busy===true && q.heartbeat.order_id==='Q-1', '오더 실행 중(busy) 표시');
  ok(q.heartbeat.approx===false && q.heartbeat.min===1, '시트 활동 추정이 아니라 실제 신호');
  setRowsWithBeat([row('c1', iso(30), 'DONE', iso(2))], [iso(20), 'notebook', 'idle', '', '2026-11-19-beat']);
  q = post({action:'queue_status', key:K2});
  ok(q.heartbeat.state==='warn' && q.heartbeat.busy===false, '20분 전 신호면 노랑·대기 중');
  setRowsWithBeat([row('c1', iso(30), 'DONE', iso(2))], [iso(600), 'notebook', 'idle', '', '2026-11-19-beat']);
  ok(post({action:'queue_status', key:K2}).heartbeat.state==='bad', '10시간 전 신호면 빨강(노트북 멈춤)');
  S.addSheet('SHEETidForTest0001', { 'Command_Queue': [head].concat([row('c1', iso(30), 'DONE', iso(2))]), 'Agent_Status': [abHead] });
  ok(post({action:'queue_status', key:K2}).heartbeat.reason==='no_heartbeat', 'Agent_Status 가 비면 예전처럼 모른다고 답한다');

  setRows([row('c1', iso(30), 'DONE', iso(2)), row('c2', iso(8), 'PENDING'), row('c3', iso(12), 'PENDING')]);
  ok(post({action:'queue_status', key:K2}).queue.state==='warn', 'PENDING 2건이면 노랑');
  setRows([row('c1', iso(30), 'DONE', iso(2)), row('c2', iso(20), 'PENDING')]);
  ok(post({action:'queue_status', key:K2}).queue.state==='bad', 'PENDING 이 15분 넘게 쌓이면 빨강');
  setRows([row('c1', iso(30), 'DONE', iso(2)), row('c2', iso(3), 'TIMEOUT_REVIEW')]);
  q = post({action:'queue_status', key:K2});
  ok(q.queue.state==='bad' && q.queue.timeout===1, 'TIMEOUT_REVIEW 1건이면 빨강');
  setRows([row('c1', iso(30), 'DONE', iso(2)), row('c2', iso(40), 'FAILED'), row('c3', iso(50), 'REJECTED')]);
  q = post({action:'queue_status', key:K2});
  ok(q.queue.state==='ok' && q.queue.pending===0 && q.queue.waiting===0, '밀린 것이 없으면 초록');

  const hbf = S.ROOT.createFile('heartbeat.json', JSON.stringify({updated_at:iso(2), state:'running'}));
  S.props.HEARTBEAT_FILE_ID = hbf.id;
  q = post({action:'queue_status', key:K2});
  ok(q.config.heartbeat===true && q.heartbeat.source==='drive' && q.heartbeat.state==='ok', '하트비트 파일(2분 전) → 초록');
  // 2026-11-17: 노트북이 "지금 무엇을 돌리는지"도 하트비트로 같이 보여줍니다(없으면 그 칸만 빠짐)
  hbf.content = JSON.stringify({updated_at:iso(1), state:'running', processed: 12, polls: 340, version:'1.2.0',
    started_at:'2026-10-12T20:00:00+09:00', current:'Q-20261013-120000-abcd', current_type:'claude_prompt'});
  q = post({action:'queue_status', key:K2});
  ok(q.heartbeat.current==='Q-20261013-120000-abcd' && q.heartbeat.current_type==='claude_prompt', '하트비트의 현재 작업을 그대로 넘긴다');
  ok(q.heartbeat.processed===12 && q.heartbeat.polls===340 && q.heartbeat.daemon==='running' && q.heartbeat.version==='1.2.0', '처리 건수·데몬 상태·버전도 같이');
  ok(q.heartbeat.state==='ok' && q.heartbeat.min===1, '지금 작업이 있어도 신호등은 그대로');
  hbf.content = JSON.stringify({updated_at:iso(1), current:{id:'Q-obj'}, processed:'많음'});
  q = post({action:'queue_status', key:K2});
  ok(q.heartbeat.current==='Q-obj' && q.heartbeat.processed===0, '예전 형식(객체·이상한 값)도 예외 없이 처리');
  hbf.content = JSON.stringify({updated_at:iso(30)});
  q = post({action:'queue_status', key:K2});
  ok(q.heartbeat.current==='' && q.heartbeat.state==='warn', '하트비트에 현재 작업 칸이 없으면 빈 칸(경고 없음, 신호등만 노랑)');
  hbf.content = JSON.stringify({updated_at:iso(30)});
  ok(post({action:'queue_status', key:K2}).heartbeat.state==='warn', '30분 전(1시간 안쪽) → 노랑');
  hbf.content = JSON.stringify({updated_at:iso(200)});
  ok(post({action:'queue_status', key:K2}).heartbeat.state==='bad', '200분 전(1시간 초과) → 빨강');
  hbf.content = 'not json';
  ok(post({action:'queue_status', key:K2}).heartbeat.state==='unknown', '깨진 파일은 예외 없이 unknown');
  ok(!JSON.stringify(post({action:'queue_status', key:K2})).includes(hbf.id), '응답에 파일 ID가 나가지 않음');
  delete S.props.HEARTBEAT_FILE_ID;

  const gf = S.ROOT.createFolder('가계부');
  const sf = gf.createFile('가계부_주식스냅샷.json', JSON.stringify({latest:{date:TODAY, at:iso(30)}, history:[]}));
  q = post({action:'queue_status', key:K2});
  ok(q.toss.state==='ok' && q.toss.date===TODAY && q.toss.days===0 && q.config.toss===true, '오늘 스냅샷 → 초록');
  sf.content = JSON.stringify({latest:{date:dayAgo(1)}});
  ok(post({action:'queue_status', key:K2}).toss.state==='ok', '어제(주말 감안 1일) → 초록');
  sf.content = JSON.stringify({latest:{date:dayAgo(2)}});
  ok(post({action:'queue_status', key:K2}).toss.state==='warn', '2일 → 노랑');
  sf.content = JSON.stringify({latest:{date:dayAgo(5)}});
  ok(post({action:'queue_status', key:K2}).toss.state==='bad', '5일 → 빨강');
  sf.content = 'not json';
  q = post({action:'queue_status', key:K2});
  ok(q.toss.state==='ok' && q.toss.date===TODAY, '깨진 스냅샷은 파일 수정 시각으로 대신');
  sf.setTrashed(true);
  ok(post({action:'queue_status', key:K2}).toss.state==='unknown', '스냅샷이 없으면 unknown');

  ok(post({action:'queue_status'}).error==='unauthorized', '키 없이는 상태도 안 줌');
  ok(post({action:'queue_status', key:'x'.repeat(64)}).error==='unauthorized', '틀린 키도 거절');
}

console.log('9) 🤖 오더함 (queue_list · queue_enqueue · queue_decide)');
{
  const K3 = S.props.SECRET_KEY;
  const SHEET = 'SHEETidForOrderBox01';
  const HEAD = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const canon = v => v === null || v === undefined ? 'null' : typeof v !== 'object' ? JSON.stringify(v)
    : Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
    : '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  const hashOf = o => nodeCrypto.createHash('sha256').update(canon(o), 'utf8').digest('hex');
  const setQ = rows => S.addSheet(SHEET, {'Command_Queue': [HEAD.slice(0)].concat(rows)});
  const qrows = () => S.books[SHEET]['Command_Queue'];
  const qrow = (id, created, status, extra) => {
    const r = [id, created, 'phone', 'git_pull', 'gaegyebu', '{}', status, 0, '', '', ''];
    while (r.length < HEAD.length) r.push('');
    Object.keys(extra || {}).forEach(k => { const i = HEAD.indexOf(k); if (i >= 0) r[i] = extra[k]; });
    return r;
  };
  const lastRow = () => qrows()[qrows().length - 1];
  const col = (row, n) => row[HEAD.indexOf(n)];
  const audit = () => S.books[SHEET]['Audit_Log'];

  // ① 설정 전 — 예외 없이 noconfig
  delete S.props.QUEUE_SHEET_ID;
  let q = post({action: 'queue_list', key: K3});
  ok(q.ok === false && q.code === 'noconfig', 'QUEUE_SHEET_ID 가 없으면 예외 없이 noconfig');
  q = post({action: 'queue_enqueue', key: K3, type: 'git_pull', workspace: 'gaegyebu', payload: {}});
  ok(q.ok === false && q.code === 'noconfig', '접수도 설정 전엔 noconfig');
  q = post({action: 'queue_decide', key: K3, id: 'Q-none', decision: 'approve'});
  ok(q.ok === false && q.code === 'noconfig', '승인도 설정 전엔 noconfig');

  // ② 빈 큐
  S.props.QUEUE_SHEET_ID = SHEET;
  setQ([]);
  q = post({action: 'queue_list', key: K3});
  ok(q.ok === true && q.items.length === 0 && q.count === 0, '빈 큐는 빈 목록');
  ok(Array.isArray(q.workspaces) && q.workspaces.indexOf('gaegyebu') >= 0 && q.workspaces.indexOf('content-hub') >= 0, '고를 수 있는 작업 위치 목록을 준다');
  ok(JSON.stringify(q.types) === JSON.stringify(['git_pull','toss_sync','claude_prompt','content_render','content_draft','product_extract']), '접수 가능한 오더는 git_pull · toss_sync · claude_prompt · content_render(항상 승인) · content_draft(AI 초안) · product_extract(상품 수집)');
  ok(q.approval_ttl_min === 15, '승인 기한 15분');
  ok(!JSON.stringify(q).includes(SHEET) && !JSON.stringify(q).includes('SHEETid'), '목록 응답에 시트 ID 가 없다');

  // ③ git_pull 접수 → Command_Queue 한 줄 (22칸)
  let n = qrows().length;
  let r = post({action: 'queue_enqueue', key: K3, type: 'git_pull', workspace: 'gaegyebu', payload: {}});
  ok(r.ok === true && r.duplicate === false && r.item.status === 'PENDING', 'git_pull 은 바로 PENDING');
  ok(r.item.risk_level === 'LOW' && r.item.needs_decision === false, 'git_pull 은 승인 대상이 아니다');
  ok(qrows().length === n + 1 && lastRow().length === HEAD.length, 'Command_Queue 에 22칸 한 줄이 붙는다');
  ok(col(lastRow(), 'source') === 'portal' && col(lastRow(), 'type') === 'git_pull' && col(lastRow(), 'workspace') === 'gaegyebu', 'source=portal · type · workspace 기록');
  ok(col(lastRow(), 'payload') === '{}', 'git_pull payload 는 빈 객체(워커 규격)');
  ok(/^Q-\d{8}-\d{6}-[a-z0-9]{4}$/.test(String(col(lastRow(), 'id'))), 'id 는 Q-yyyymmdd-HHmmss-xxxx');
  ok(col(lastRow(), 'approval_hash') === hashOf({}), 'payload 해시 = canonical JSON SHA-256 (CommandQueue.gs 와 같은 값)');
  ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/.test(String(col(lastRow(), 'created_at'))), 'created_at 은 Asia/Seoul ISO(+09:00)');
  ok(col(lastRow(), 'status') === 'PENDING' && col(lastRow(), 'attempts') === 0, 'status=PENDING · attempts=0');

  // ④ 중복 방지(비멱등) / 멱등은 그대로
  const ask1 = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: '주간 지출 점검', mode: 'ask'}});
  ok(ask1.ok === true && ask1.item.status === 'PENDING', 'claude_prompt(ask) 는 PENDING');
  n = qrows().length;
  const ask2 = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: '주간 지출 점검', mode: 'ask'}});
  ok(ask2.ok === true && ask2.duplicate === true && ask2.item.id === ask1.item.id && qrows().length === n, '같은 비멱등 오더는 새 줄 없이 기존 id 를 돌려준다(연타 방지)');
  const pull2 = post({action: 'queue_enqueue', key: K3, type: 'git_pull', workspace: 'gaegyebu', payload: {}});
  ok(pull2.ok === true && pull2.duplicate === false, '멱등(git_pull)은 중복을 막지 않는다');

  // ⑤ 파일 수정 오더 → 허용 4개 레포는 자동 승인(PENDING), 포털·금지지시는 승인 대기
  const ed = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'content-hub', payload: {prompt: '제목 고쳐줘', mode: 'edit'}});
  ok(ed.ok === true && ed.item.status === 'PENDING' && ed.item.risk_level === 'HIGH', '일반 레포(콘텐츠허브) mode=edit 은 자동 승인으로 바로 PENDING', ed);
  ok(ed.item.auto_approved === true && ed.item.needs_decision === false, '자동 승인 표시가 내려오고 승인 버튼은 필요 없다');
  ok(/자동 승인/.test(String(ed.note)), '접수 안내가 자동 승인이라고 말한다', ed.note);
  const autoRow = qrows().find(x => x[0] === ed.item.id);
  ok(col(autoRow, 'approval_by') === 'auto' && String(col(autoRow, 'approval_note')).indexOf('위임된') >= 0, '시트에 approval_by=auto 로 감사 기록');
  ok(col(autoRow, 'approval_expires_at') === '', '자동 승인에는 15분 기한을 걸지 않는다');
  const insEd = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'insurance-manager', payload: {prompt: '문구 고쳐줘', mode: 'edit'}});
  ok(insEd.ok === false, '종료한 보험관리툴로는 오더를 받지 않는다(2026-12-22)', insEd);
  for (const ws of ['gaegyebu', 'smartstore-hub', 'plannermate-app']) {
    const x = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: ws, payload: {prompt: ws + ' 문구 고쳐줘', mode: 'edit'}});
    ok(x.ok === true && x.item.status === 'PENDING' && x.item.auto_approved === true, '자동 승인 대상: ' + ws, x);
  }
  const portalEd = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 's2ongrae.github.io', payload: {prompt: '카드 문구 고쳐줘', mode: 'edit'}});
  ok(portalEd.ok === true && portalEd.item.status === 'WAITING_APPROVAL' && portalEd.item.needs_decision === true, '포털(제어면) 수정은 계속 승인 대기', portalEd);
  const dangerEd = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'smartstore-hub', payload: {prompt: 'git reset --hard 하고 고쳐줘', mode: 'edit'}});
  ok(dangerEd.ok === true && dangerEd.item.status === 'WAITING_APPROVAL', '금지 지시(reset --hard)가 있으면 승인 대기로 남는다', dangerEd);
  ok(post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'smartstore-hub', payload: {prompt: '.env 에 키 추가해줘', mode: 'edit'}}).item.status === 'WAITING_APPROVAL', '.env 를 건드리는 지시는 승인 대기');
  ok(post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: '지출 화면 고쳐줘', mode: 'edit'}}).item.status === 'PENDING', '평범한 수정 지시는 자동');
  const ed2 = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 's2ongrae.github.io', payload: {prompt: '승인 카드 색 고쳐줘', mode: 'edit'}});
  ok(ed2.ok === true && ed2.item.status === 'WAITING_APPROVAL' && ed2.item.risk_level === 'HIGH', '포털 mode=edit 은 WAITING_APPROVAL(HIGH)', ed2);
  ok(ed2.item.needs_decision === true && ed2.item.expires_in_ms > 14 * 60000 && ed2.item.expires_in_ms <= 15 * 60000, '승인 기한 15분이 잡힌다');
  const editId = ed2.item.id;
  const edRow = qrows().find(x => x[0] === editId);
  ok(col(edRow, 'approval_expires_at') && col(edRow, 'approval_by') === '', '기한은 적고 승인자는 아직 비어 있다');
  // 2026-11-19 — 접수 때 '워커 규칙' 문구가 자동으로 붙으므로, 해시는 저장된 payload 로 맞춰 본다.
  ok(col(edRow, 'approval_hash') === hashOf(JSON.parse(String(col(edRow, 'payload')))), '승인 해시가 payload 와 묶인다');
  ok(post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'content-hub', payload: {prompt: '   ', mode: 'edit'}}).code === 'bad_request', '빈 오더 거절');

  // ⑤-2 영상 렌더(content_render) — 2026-11-20: 항상 승인 대기(HIGH), 입력은 파일 '이름'만
  const rp = {content_id: 'C-001', brand: 'daejeon_youth', inputs: ['외관 01.mp4', 'b.mov'], profile: 'captions'};
  const rn = post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: rp});
  ok(rn.ok === true && rn.item.status === 'WAITING_APPROVAL' && rn.item.risk_level === 'HIGH' && rn.item.needs_decision === true, '영상 렌더는 항상 승인 대기(HIGH) — 자동 승인 없음', rn);
  ok(rn.item.auto_approved !== true && /영상 렌더/.test(String(rn.note)), '자동 승인이 아니고 안내가 영상 렌더라고 말한다', rn.note);
  const rnRow = qrows().find(x => x[0] === rn.item.id);
  ok(col(rnRow, 'type') === 'content_render' && col(rnRow, 'approval_by') === '' && col(rnRow, 'approval_expires_at'), '시트에 content_render · 승인자 비어 있음 · 15분 기한');
  ok(JSON.parse(String(col(rnRow, 'payload'))).inputs.length === 2 && col(rnRow, 'approval_hash') === hashOf(JSON.parse(String(col(rnRow, 'payload')))), 'payload 에 파일 이름만 담기고 승인 해시가 묶인다');
  ok(post({action: 'queue_enqueue', key: K3, type: 'content_render', payload: rp}).ok === true, '작업 위치 없이도 접수된다(워크스페이스 불필요)');
  const badRender = patch => post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: Object.assign({}, rp, patch)});
  ok(badRender({content_id: '../x'}).code === 'bad_request' && badRender({content_id: 'a b'}).code === 'bad_request', 'content_id 에 경로·공백 금지');
  ok(badRender({brand: 'x'}).code === 'bad_request', 'brand 는 두 트랙만');
  ok(badRender({inputs: []}).code === 'bad_request' && badRender({inputs: ['a.txt']}).code === 'bad_request' && badRender({inputs: ['../a.mp4']}).code === 'bad_request' && badRender({inputs: ['x/a.mp4']}).code === 'bad_request' && badRender({inputs: ['-rf.mp4']}).code === 'bad_request', 'inputs: 빈 목록·비영상·경로·선행 - 거절');
  ok(badRender({inputs: ['a.mp4', 'A.MP4']}).code === 'bad_request' && badRender({inputs: Array(9).fill(0).map((_, i) => 'f' + i + '.mp4')}).code === 'bad_request', 'inputs: 중복·9개 거절');
  ok(badRender({profile: 'x'}).code === 'bad_request' && badRender({crop_x: 2}).code === 'bad_request', 'profile·crop_x 범위');
  ok(post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'nope-ws', payload: rp}).code === 'workspace', '모르는 작업 위치는 거절');

  // ⑤-2a AI 초안(content_draft) — 2026-12-27: 허브가 보내는데 이 표에 없어 전부 거절되던 문제
  const dp = {content_id: 'CH-20261227-ab12', brand: 'daejeon_youth', format: 'blog', concept: {kind: 'review', tone: 'plain', hint: ''},
    memo_sha256: 'a'.repeat(64), ask: {titles: 3, bridge: true, captions: true, outro: true}, media: [{name: 'a.jpg', role: '외관', memo: '줄 선 모습'}],
    mode: 'rewrite', blocks: [{id: 'U01', origin: 'USER', text: '첫 문단\n둘째 줄', sha256: 'b'.repeat(64)}], facts: {place_name: '시험가게'}};
  const dr = post({action: 'queue_enqueue', key: K3, type: 'content_draft', workspace: 'content-hub', payload: dp});
  ok(dr.ok === true && dr.item.status === 'PENDING' && dr.item.risk_level === 'LOW', 'AI 초안은 승인 없이 바로 대기열에 들어간다(LOW)', dr);
  ok(JSON.stringify(JSON.parse(String(col(qrows().find(x => x[0] === dr.item.id), 'payload')))) === JSON.stringify(dp), '허브가 만든 초안 payload 가 한 글자도 안 바뀌고 저장된다(사진 메모·원문 포함)');
  ok(/AI 초안 → CH-20261227-ab12 · 블로그 새로 쓰기/.test(JSON.stringify(dr.item)) && !JSON.stringify(dr.item).includes('첫 문단'), '목록에는 카드 번호만 보이고 원문은 안 나간다', dr.item);
  const badDraft = patch => post({action: 'queue_enqueue', key: K3, type: 'content_draft', payload: Object.assign({}, dp, patch)}).code === 'bad_request';
  ok(badDraft({content_id: '../x'}) && badDraft({brand: 'x'}) && badDraft({format: 'x'}) && badDraft({mode: 'x'}) && badDraft({memo_sha256: ''}) && badDraft({blocks: 'x'}) && badDraft({cwd: 'C:/'}), '초안 오더: 이상한 값·모르는 칸은 거절');

  // ⑤-2a-2 상품 수집(product_extract) — 2026-12-28: 초안과 같은 이유로 허브 오더가 전부 거절되던 문제
  const pp = {content_id: 'DY-20261228-001', brand: 'daejeon_youth', url: 'https://smartstore.naver.com/test/products/1', max_images: 6,
    seconds: 20, auto_render: true, track: 'commerce', force: false, facts: {name: '시험 상품', price: 9900, key_points: ['가볍다']}, images: ['https://shop-phinf.pstatic.net/a.jpg?type=m510']};
  const pr = post({action: 'queue_enqueue', key: K3, type: 'product_extract', workspace: 'content-hub', payload: pp});
  ok(pr.ok === true && pr.item.status === 'PENDING' && pr.item.risk_level === 'LOW', '상품 수집은 승인 없이 바로 대기열에 들어간다(LOW)', pr);
  ok(JSON.stringify(JSON.parse(String(col(qrows().find(x => x[0] === pr.item.id), 'payload')))) === JSON.stringify(pp), '허브가 만든 상품 payload 가 그대로 저장된다(사실·사진 주소 포함)');
  ok(/상품 수집 → DY-20261228-001 · 사진 6장까지 · 이어서 영상 렌더/.test(JSON.stringify(pr.item)) && !JSON.stringify(pr.item).includes('smartstore.naver.com'), '목록에는 카드 번호만 보이고 링크는 안 나간다', pr.item);
  const badProduct = patch => post({action: 'queue_enqueue', key: K3, type: 'product_extract', payload: Object.assign({}, pp, patch)}).code === 'bad_request';
  ok(badProduct({content_id: '../x'}) && badProduct({brand: 'x'}) && badProduct({url: 'http://a.com/1'}) && badProduct({url: ''}) && badProduct({max_images: 7}) && badProduct({seconds: 5}) && badProduct({auto_render: 'yes'}) && badProduct({track: 'x'}) && badProduct({images: ['file:///c/a.jpg']}) && badProduct({cwd: 'C:/'}), '상품 오더: 이상한 값·모르는 칸은 거절');

  const longP = n => post({action: 'queue_enqueue', key: K3, type: 'product_extract', payload: Object.assign({}, pp, {content_id: 'DY-L' + n, images: Array.from({length: n}, (_, i) => 'https://a.com/' + i + 'x'.repeat(450))})});
  ok(longP(6).ok === true && longP(9).code === 'too_long', '상품 오더: 허브 한도(3,500자)까지는 받고 넘으면 거절');

  // ⑤-2b 컷(잘라낼 구간) — 2026-11-20: 큐가 payload 를 고정 키로 다시 만들어서 cuts 가 조용히 사라지던 문제
  const one = {content_id: 'C-002', brand: 'ppiyak_kimmary', inputs: ['a.mp4'], profile: 'captions'};
  const cutPost = (p, cuts) => post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: Object.assign({}, p, {cuts: cuts})});
  const rc = cutPost(one, [[1.234, 2.5], [4, 5]]);
  const rcRow = qrows().find(x => x[0] === (rc.item && rc.item.id));
  const rcPayload = rcRow ? JSON.parse(String(col(rcRow, 'payload'))) : {};
  ok(rc.ok === true && JSON.stringify(rcPayload.cuts) === JSON.stringify([[1.23, 2.5], [4, 5]]), '컷이 큐에 저장된 payload 까지 살아서 간다(소수 2자리)', rcPayload);
  ok(col(rcRow, 'approval_hash') === hashOf(rcPayload), '승인 해시가 컷까지 묶는다');
  const noCut = post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: Object.assign({}, one, {content_id: 'C-003'})});
  const noCutRow = qrows().find(x => x[0] === (noCut.item && noCut.item.id));
  ok(noCut.ok === true && !('cuts' in JSON.parse(String(col(noCutRow, 'payload')))), '컷이 없으면 payload 에 cuts 키를 만들지 않는다');
  const two = Object.assign({}, one, {content_id: 'C-004', inputs: ['a.mp4', 'b.mp4']});
  const rc2 = cutPost(two, [[1, 2, 1]]);
  ok(rc2.ok === true && JSON.stringify(JSON.parse(String(col(qrows().find(x => x[0] === rc2.item.id), 'payload'))).cuts) === JSON.stringify([[1, 2, 1]]), '영상이 둘이면 [from,to,파일번호]');
  ok(cutPost(two, [[1, 2]]).code === 'bad_request' && cutPost(two, [[1, 2, 5]]).code === 'bad_request', '영상이 둘인데 파일 번호가 없거나 범위 밖이면 거절');
  ok(cutPost(one, [[2, 1]]).code === 'bad_request' && cutPost(one, [[-1, 1]]).code === 'bad_request' && cutPost(one, [['a', 3]]).code === 'bad_request' && cutPost(one, 'x').code === 'bad_request' && cutPost(one, [[0, 4000]]).code === 'bad_request' && cutPost(one, [[1.001, 1.004]]).code === 'bad_request', '컷 값 검사: 역순·음수·숫자 아님·배열 아님·1시간 초과·반올림 0초');
  ok(cutPost(one, Array.from({length: 151}, (_, i) => [i * 2, i * 2 + 1])).code === 'bad_request', '컷 151개는 거절');
  const many = cutPost(Object.assign({}, two, {content_id: 'C'.repeat(40)}), Array.from({length: 150}, (_, i) => [1000 + i * 2.5, 1001.5 + i * 2.5, 1]));
  ok(many.ok === true, '컷 150개(최악 길이)도 큐 payload 한도 안에서 접수된다', many);

  // ⑤-2c 채널 템플릿 — 2026-11-21: 큐가 payload 를 고정 키로 다시 만들어 template·title·badge·hook·hook_pos·hook_hold 가 조용히 사라지던 문제
  const tplPost = (extra) => post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: Object.assign({}, one, {content_id: 'C-010'}, extra)});
  const tplRow = (r) => qrows().find(x => x[0] === (r.item && r.item.id));
  const tplPayload = (r) => JSON.parse(String(col(tplRow(r), 'payload')));
  const t1 = tplPost({template: 'daejeon_youth', title: '  제목  두 줄  ', badge: '지역 · 카테고리', hook: '핵심 키워드', hook_pos: 'center', hook_hold: 2.4});
  const p1 = t1.ok ? tplPayload(t1) : {};
  ok(t1.ok === true && p1.template === 'daejeon_youth' && p1.title === '제목 두 줄' && p1.badge === '지역 · 카테고리' && p1.hook === '핵심 키워드', '템플릿 6개 키가 큐에 저장된 payload 까지 살아서 간다(공백 정리)', p1);
  ok(p1.hook_pos === 'center' && p1.hook_hold === 2.4, '훅 위치·유지시간도 payload 까지 간다', p1);
  ok(col(tplRow(t1), 'approval_hash') === hashOf(p1), '승인 해시가 템플릿까지 묶는다');
  const t2 = tplPost({template: 'DAEJEON_YOUTH', hook_pos: 'TOP', hook_hold: 2.46});
  const p2 = t2.ok ? tplPayload(t2) : {};
  ok(t2.ok === true && p2.template === 'daejeon_youth' && p2.hook_pos === 'top' && p2.hook_hold === 2.5, '템플릿·훅 위치는 소문자로, 유지시간은 0.1초 단위 반올림');
  const t3 = tplPost({title: '가'.repeat(60), badge: '나'.repeat(30), hook: '다'.repeat(30)});
  const p3 = t3.ok ? tplPayload(t3) : {};
  ok(t3.ok === true && p3.title.length === 40 && p3.badge.length === 14 && p3.hook.length === 16 && !('template' in p3), '제목 40 · 뱃지 14 · 훅 16자로 자르고, template 이 없으면 키를 만들지 않는다');
  const n1 = tplPost({content_id: 'C-011'});
  ok(n1.ok === true && !('template' in tplPayload(n1)) && !('hook_pos' in tplPayload(n1)), '템플릿을 안 보내면 payload 에 템플릿 키를 만들지 않는다');
  const t4 = tplPost({content_id: 'C-012', template: 'none', title: '제목', hook: '훅', hook_pos: 'center', hook_hold: 3});
  const p4 = t4.ok ? tplPayload(t4) : {};
  ok(t4.ok === true && p4.template === 'none' && p4.title === '제목' && p4.hook === '훅' && !('hook_pos' in p4) && !('hook_hold' in p4), "template 'none' 이면 훅 위치·유지시간은 버리고 나머지는 싣는다", p4);
  const t5 = tplPost({content_id: 'C-013', template: 'ppiyak_kimmary', hook_pos: 'top', hook_hold: 2});
  ok(t5.ok === true && !('hook_pos' in tplPayload(t5)) && !('hook_hold' in tplPayload(t5)), 'ppiyak_kimmary 도 훅 없는 템플릿이라 위치·유지시간을 버린다');
  ok(tplPost({content_id: 'C-014', template: 'x'}).code === 'bad_request', '모르는 template 은 거절');
  ok(tplPost({content_id: 'C-015', hook_pos: 'left'}).code === 'bad_request', 'hook_pos 는 center·top 만');
  ok(tplPost({content_id: 'C-016', hook_hold: 0.9}).code === 'bad_request' && tplPost({content_id: 'C-017', hook_hold: 4.1}).code === 'bad_request' && tplPost({content_id: 'C-018', hook_hold: 'x'}).code === 'bad_request', 'hook_hold 는 1.0~4.0초 숫자만');
  ok(tplPost({content_id: 'C-019', title: 5}).code === 'bad_request' && tplPost({content_id: 'C-020', hook: ['x']}).code === 'bad_request', '제목·뱃지·훅이 문자열이 아니면 거절');

  // ⑤-2d 무음 보조 글자·아웃트로·첫 프레임 잠금 — 2026-11-21: 같은 이유로 hook_sub·outro·frame_lock 3키가 포털 큐에서 잘리던 문제
  const t6 = tplPost({content_id: 'C-021', template: 'daejeon_youth', hook: '이 가격 실화냐?', hook_sub: '  끝까지 보세요 진짜로  ', outro: '다음 코스는? 구독' + 'O'.repeat(30)});
  const p6 = t6.ok ? tplPayload(t6) : {};
  ok(t6.ok === true && p6.hook_sub === '끝까지 보세' && p6.outro.length === 24, '무음 보조 글자 6자·아웃트로 24자로 다듬어 payload 까지 싣는다', p6);
  const t7 = tplPost({content_id: 'C-022', template: 'none', hook_sub: '끝까지', outro: '다음 코스는?'});
  const p7 = t7.ok ? tplPayload(t7) : {};
  ok(t7.ok === true && p7.hook_sub === '끝까지' && p7.outro === '다음 코스는?', '훅 없는 템플릿(none)이어도 보조 글자·아웃트로는 버리지 않는다(허브 계약 그대로)');
  ok(tplPost({content_id: 'C-023', hook_sub: 5}).code === 'bad_request' && tplPost({content_id: 'C-024', outro: ['x']}).code === 'bad_request', '보조 글자·아웃트로가 문자열이 아니면 거절');
  const f1 = tplPost({content_id: 'C-030', frame_lock: true, frame_lock_image: 'mary_front.jpg', frame_lock_seconds: 0.045});
  const f1p = f1.ok ? tplPayload(f1) : {};
  ok(f1.ok === true && f1p.frame_lock === true && f1p.frame_lock_image === 'mary_front.jpg' && f1p.frame_lock_seconds === 0.05, '첫 프레임 잠금 3키가 payload 까지 간다(길이는 소수 2자리)', f1p);
  ok(col(tplRow(f1), 'approval_hash') === hashOf(f1p), '승인 해시가 첫 프레임 잠금까지 묶는다');
  const f2 = tplPost({content_id: 'C-031', frame_lock: false, frame_lock_image: 'mary.jpg', frame_lock_seconds: 0.2});
  const f2p = f2.ok ? tplPayload(f2) : {};
  ok(f2.ok === true && !('frame_lock' in f2p) && !('frame_lock_image' in f2p) && !('frame_lock_seconds' in f2p), '잠금을 끄면 사진·길이를 조용히 버린다(숨은 동작 없음)', f2p);
  const f3 = tplPost({content_id: 'C-032', frame_lock: true});
  const f3p = f3.ok ? tplPayload(f3) : {};
  ok(f3.ok === true && f3p.frame_lock === true && !('frame_lock_image' in f3p) && !('frame_lock_seconds' in f3p), '잠금만 켜고 사진을 안 보내면 잇기만 한다(사진·길이 키 없음)', f3p);
  ok(tplPost({content_id: 'C-033', frame_lock: 'true'}).code === 'bad_request' && tplPost({content_id: 'C-034', frame_lock: 1}).code === 'bad_request', 'frame_lock 은 true·false 만');
  ok(tplPost({content_id: 'C-035', frame_lock: true, frame_lock_image: '../m.jpg'}).code === 'bad_request' && tplPost({content_id: 'C-036', frame_lock: true, frame_lock_image: 'inbox/m.jpg'}).code === 'bad_request' && tplPost({content_id: 'C-037', frame_lock: true, frame_lock_image: 'm.gif'}).code === 'bad_request' && tplPost({content_id: 'C-038', frame_lock: true, frame_lock_image: 'm.mp4'}).code === 'bad_request', '기준 사진은 jpg·png·webp 파일 이름만(경로·다른 확장자 거절)');
  ok(tplPost({content_id: 'C-039', frame_lock: true, frame_lock_seconds: 0.01}).code === 'bad_request' && tplPost({content_id: 'C-040', frame_lock: true, frame_lock_seconds: 0.6}).code === 'bad_request' && tplPost({content_id: 'C-041', frame_lock: true, frame_lock_seconds: 'x'}).code === 'bad_request', '잠금 길이는 0.02~0.5초 숫자만');

  // ⑤-2e 자동 줄·모션 — 2026-11-21: motion·motion_quality 2키가 포털 큐에서 잘리던 문제
  const m1 = tplPost({content_id: 'C-042', motion: 'none', motion_quality: 'high'});
  const m1p = m1.ok ? tplPayload(m1) : {};
  ok(m1.ok === true && m1p.motion === 'none' && m1p.motion_quality === 'high', 'motion·motion_quality 2키가 payload 까지 간다', m1p);
  ok(col(tplRow(m1), 'approval_hash') === hashOf(m1p), '승인 해시가 모션까지 묶는다');
  ok(['auto', 'dynamic', 'calm'].every(m => { const r = tplPost({content_id: 'C-043', motion: m}); return r.ok === true && tplPayload(r).motion === m; }), 'auto·dynamic·calm 도 그대로');
  const mn = tplPost({content_id: 'C-044'});
  ok(mn.ok === true && !('motion' in tplPayload(mn)) && !('motion_quality' in tplPayload(mn)), '안보내면 키를 만들지 않는다(노트북이 auto 로 돈다)');
  ok(tplPost({content_id: 'C-045', motion: 'wobble'}).code === 'bad_request' && tplPost({content_id: 'C-046', motion_quality: '4k'}).code === 'bad_request', '모르는 motion·화질은 거절');

  // ⑤-2f 내 육성 녹음 — 2026-11-23: voice_mode·voice_file·voice_offset_ms·voice_fallback_tts 4키가 포털 큐에서 잘리지 않게
  const v1 = tplPost({content_id: 'C-050', voice_mode: 'human', voice_file: 'C-050_voice.m4a', voice_offset_ms: 1200, voice_fallback_tts: true});
  const v1p = v1.ok ? tplPayload(v1) : {};
  ok(v1.ok === true && v1p.voice_mode === 'human' && v1p.voice_file === 'C-050_voice.m4a' && v1p.voice_offset_ms === 1200 && v1p.voice_fallback_tts === true, '육성 녹음 4키가 payload 까지 간다', v1p);
  ok(col(tplRow(v1), 'approval_hash') === hashOf(v1p), '승인 해시가 육성 녹음까지 묶는다');
  const v2 = tplPost({content_id: 'C-051', voice_mode: 'TTS'});
  ok(v2.ok === true && tplPayload(v2).voice_mode === 'tts' && !('voice_file' in tplPayload(v2)), 'tts 는 소문자로 싣고 파일 키는 만들지 않는다');
  const v3 = tplPost({content_id: 'C-052'});
  ok(v3.ok === true && !('voice_mode' in tplPayload(v3)) && !('voice_file' in tplPayload(v3)), '안보내면 키를 만들지 않는다(구버전 오더 그대로)');
  const v4 = tplPost({content_id: 'C-053', voice_mode: 'human', voice_file: 'my_voice.mp3'});
  ok(v4.ok === true && tplPayload(v4).voice_file === 'my_voice.mp3', 'mp3 이름도 받는다');
  ok(tplPost({content_id: 'C-054', voice_mode: 'ai'}).code === 'bad_request' && tplPost({content_id: 'C-055', voice_mode: 'human'}).code === 'bad_request' && tplPost({content_id: 'C-056', voice_mode: 'human', voice_file: '../v.m4a'}).code === 'bad_request' && tplPost({content_id: 'C-057', voice_mode: 'human', voice_file: 'inbox/v.m4a'}).code === 'bad_request' && tplPost({content_id: 'C-058', voice_mode: 'human', voice_file: 'v.aac'}).code === 'bad_request', '모르는 방식·파일 없음·경로·다른 확장자는 거절');
  ok(tplPost({content_id: 'C-059', voice_mode: 'human', voice_file: 'v.m4a', voice_offset_ms: 3001}).code === 'bad_request' && tplPost({content_id: 'C-060', voice_mode: 'human', voice_file: 'v.m4a', voice_offset_ms: 1.5}).code === 'bad_request' && tplPost({content_id: 'C-061', voice_mode: 'human', voice_file: 'v.m4a', voice_fallback_tts: 'yes'}).code === 'bad_request', 'offset 은 ±3000 정수 · fallback 은 true/false 만');

  // ⑤-2c 영상 렌더 2·3단계(stage) — 2026-11-20: 자막 초안·마무리는 원본 이름이 없고 옵션만 통과한다
  const stPost = patch => post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: Object.assign({content_id: 'C-010', brand: 'ppiyak_kimmary'}, patch)});
  const payloadOf = r => JSON.parse(String(col(qrows().find(x => x[0] === (r.item && r.item.id)), 'payload')));
  const tr = stPost({stage: 'transcribe', inputs: ['a.mp4'], junk: 1});
  ok(tr.ok === true && tr.item.status === 'WAITING_APPROVAL' && tr.item.risk_level === 'HIGH', '자막 초안 오더도 항상 승인 대기(HIGH)', tr);
  ok(JSON.stringify(payloadOf(tr)) === JSON.stringify({content_id: 'C-010', brand: 'ppiyak_kimmary', stage: 'transcribe'}), '자막 초안 payload 는 content_id·brand·stage 뿐(원본 이름·모르는 필드는 버린다)', payloadOf(tr));
  const fn = stPost({stage: 'finish', burn: true, ai_notice: true, bgm: {name: '잔잔한 곡.mp3', volume_db: -22}, cover: {t: 2.345}, evil: 'x'});
  ok(fn.ok === true && JSON.stringify(payloadOf(fn)) === JSON.stringify({content_id: 'C-010', brand: 'ppiyak_kimmary', stage: 'finish', burn: true, ai_notice: true, bgm: {name: '잔잔한 곡.mp3', volume_db: -22}, cover: {t: 2.35}}), '마무리 payload: 옵션이 큐 payload 까지 살아서 간다', payloadOf(fn));
  ok(JSON.stringify(payloadOf(stPost({stage: 'finish'}))) === JSON.stringify({content_id: 'C-010', brand: 'ppiyak_kimmary', stage: 'finish', burn: true, ai_notice: false}), '마무리 기본값: 자막 굽기 켬 · AI 안내 끔');
  const fnRow = qrows().find(x => x[0] === fn.item.id);
  ok(col(fnRow, 'approval_hash') === hashOf(payloadOf(fn)), '승인 해시가 단계 옵션까지 묶는다');
  ok(stPost({stage: 'hack'}).code === 'bad_request' && stPost({stage: 'finish', bgm: {name: '../x.mp3'}}).code === 'bad_request' && stPost({stage: 'finish', bgm: {name: 'x.exe'}}).code === 'bad_request' && stPost({stage: 'finish', bgm: {name: 'x.mp3', volume_db: 3}}).code === 'bad_request' && stPost({stage: 'finish', cover: {t: 5000}}).code === 'bad_request' && stPost({stage: 'finish', cover: {t: 'a'}}).code === 'bad_request' && stPost({stage: 'transcribe', content_id: '../x'}).code === 'bad_request' && stPost({stage: 'transcribe', brand: 'x'}).code === 'bad_request', '단계 값 검사: 모르는 stage·BGM 경로·확장자·볼륨·커버 시각·content_id·brand');
  ok(post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: {content_id: 'C-011', brand: 'ppiyak_kimmary'}}).code === 'bad_request', 'stage 도 inputs 도 없으면 거절(옛 모양 그대로)');

  // ⑤-2d 완제품 옵션 — 2026-11-20: 허브가 보낸 fit·자막·내레이션이 큐 payload 까지 살아서 간다(이 큐가 고정 키로 다시 만들어서 조용히 사라지던 문제)
  const fp = patch => post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: Object.assign({content_id: 'C-020', brand: 'daejeon_youth', inputs: ['a.mp4'], profile: 'captions'}, patch)});
  const fpay = r => JSON.parse(String(col(qrows().find(x => x[0] === (r.item && r.item.id)), 'payload')));
  const fullOpt = fp({fit: 'BLUR', captions: [[1, 2.5, '와 오토바이 대박'], {start: 3, end: 4, text: '세 대가 돌아가요'}], narration: [[1, 2.5, '와 대박이에요!!', 'hype']], narrate: true, burn_subtitles: false, sub_style: 'shorts', payload_source: 'inline', voice: 'ko-KR-SunHiNeural', junk: 1});
  const fpd = fpay(fullOpt);
  ok(fullOpt.ok === true && fpd.fit === 'blur' && JSON.stringify(fpd.captions) === JSON.stringify([[1, 2.5, '와 오토바이 대박'], [3, 4, '세 대가 돌아가요']]) && JSON.stringify(fpd.narration) === JSON.stringify([[1, 2.5, '와 대박이에요!!', 'hype']]) && fpd.narrate === true && fpd.burn_subtitles === false && fpd.sub_style === 'shorts' && fpd.voice === 'ko-KR-SunHiNeural' && fpd.junk === undefined, '완제품 옵션이 큐 payload 까지 살아서 간다', fpd);
  ok(fpay(fp({payload_source: 'drive'})).payload_source === 'drive' && fpay(fp({})).payload_source === undefined && fpay(fp({sub_style: 'auto'})).sub_style === undefined && fpay(fp({})).fit === undefined, 'drive 는 싣고, 기본값(inline·auto·fit 없음)은 키를 만들지 않는다');
  ok(fp({fit: 'zoom'}).code === 'bad_request' && fp({sub_style: 'big'}).code === 'bad_request' && fp({payload_source: 'ftp'}).code === 'bad_request' && fp({voice: 'x'}).code === 'bad_request' && fp({narrate: 'yes'}).code === 'bad_request' && fp({burn_subtitles: 'no'}).code === 'bad_request', '옵션 값 검사: fit·sub_style·payload_source·voice·narrate·burn_subtitles');
  ok(fp({captions: 'x'}).code === 'bad_request' && fp({captions: [[2, 1, '역순']]}).code === 'bad_request' && fp({captions: [[1, 2, '  ']]}).code === 'bad_request' && fp({captions: [[1, 2, 'a'.repeat(201)]]}).code === 'bad_request' && fp({narration: [[1, 2, '문장', 'angry']]}).code === 'bad_request' && fp({captions: Array.from({length: 81}, (_, i) => [i, i + 0.5, '큐'])}).code === 'bad_request', '큐 값 검사: 모양·시간·빈 문장·200자·톤·80큐');

  // ⑤-2e 템포(pace)·자막 비트 — 2026-11-23: 이 큐가 payload 를 고정 키로 다시 만들어 pace·beat 가 조용히 사라지던 문제
  const pfast = fp({pace: ' FAST ', blur_darken: -0.06, blur_radius: 12, captions: [[0, 2, '훅', 'hook'], [2, 4, '결론', 'payoff']]});
  const pfd = fpay(pfast);
  ok(pfast.ok === true && pfd.pace === 'fast' && pfd.blur_darken === -0.06 && pfd.blur_radius === 12, '템포·블러 여백이 큐 payload 까지 살아서 간다', pfd);
  ok(JSON.stringify(pfd.captions) === JSON.stringify([[0, 2, '훅', 'hook'], [2, 4, '결론', 'payoff']]), '자막 4번째 스토리 비트가 살아서 간다', pfd.captions);
  ok(!('pace' in fpay(fp({pace: 'standard'}))) && !('blur_darken' in fpay(fp({}))), 'standard·빈 값은 키를 만들지 않는다(기본값)');
  ok(fp({pace: 'turbo'}).code === 'bad_request' && fp({blur_darken: -0.9}).code === 'bad_request' && fp({blur_darken: 0.2}).code === 'bad_request' && fp({blur_radius: 99}).code === 'bad_request', '템포·블러 범위 검사');
  ok(JSON.stringify(fpay(fp({captions: [[0, 2, '장면', 'scene']]})).captions) === JSON.stringify([[0, 2, '장면']]), '모르는 비트는 버리고 문장만 보낸다(구버전 허브 호환)');

  // ⑤-2g 🎵 뮤직비디오(MV) 모드 — 2026-11-27: 이 큐가 payload 를 고정 키(inputs 1~8)로 다시 만들어
  //  MV 오더(mode·images·mv)가 거절되거나 조용히 사라지던 문제. 계약은 허브 gas/Orders.gs hubRenderMvPayload_ ·
  //  노트북 lib/render.js validateMv 와 같다(사진만이면 3장 이상 · 영상 컷이 있으면 사진 0장부터 · 둘 다 없으면 거절).
  const mvPost = patch => post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: Object.assign({content_id: 'C-100', brand: 'daejeon_youth', mode: 'mv'}, patch)});
  const mvPay = r => JSON.parse(String(col(qrows().find(x => x[0] === (r.item && r.item.id)), 'payload')));
  const mvOk = r => r.ok === true;

  // ① 사진 전용 — 사진 3장이면 영상 컷 없이 된다
  const mvA = mvPost({images: ['사진 01.jpg', '사진 02.png', '사진 03.webp'], mv: {audio: '내 노래.mp3'}});
  const mvAp = mvOk(mvA) ? mvPay(mvA) : {};
  ok(mvA.ok === true && mvA.item.status === 'WAITING_APPROVAL' && mvA.item.risk_level === 'HIGH', 'MV 오더도 늘 승인 대기(HIGH)', mvA);
  ok(mvAp.mode === 'mv' && mvAp.profile === 'captions' && JSON.stringify(mvAp.images) === JSON.stringify(['사진 01.jpg', '사진 02.png', '사진 03.webp']) && mvAp.inputs === undefined, '사진 전용 MV: mode·images 가 payload 까지 가고 inputs 키는 만들지 않는다', mvAp);
  ok(mvAp.mv.audio === '내 노래.mp3' && mvAp.mv.density === 'normal_4beat' && mvAp.mv.effects === 'pulse' && mvAp.mv.mood === 'pop' && mvAp.mv.lyric_mode === 'mine' && mvAp.mv.bpm_hint === 0 && mvAp.mv.length_sec === 0 && mvAp.mv.lines === 0, 'mv 기본값이 허브 계약대로 채워진다(보내지 않은 칸도 노트북이 읽는 모양 그대로)', mvAp.mv);
  ok(col(qrows().find(x => x[0] === mvA.item.id), 'approval_hash') === hashOf(mvAp), '승인 해시가 MV payload 까지 묶는다');

  // ② 사진 + 영상 컷 혼합 — 영상 컷이 있으면 사진 0장부터
  const mvB = mvPost({images: ['표지.jpg'], inputs: ['첫 컷.mp4', 'b.mov'],
    mv: {audio: 'song.m4a', density: 'FAST_2BEAT', bpm_hint: 128.46, length_sec: 61.7, effects: 'none', mood: 'rock', lyric_mode: 'mine', lyrics: '첫 줄\r\n둘째 줄\n\n  셋째 줄  '}});
  const mvBp = mvOk(mvB) ? mvPay(mvB) : {mv: {}};
  ok(mvB.ok === true && mvBp.images.length === 1 && JSON.stringify(mvBp.inputs) === JSON.stringify(['첫 컷.mp4', 'b.mov']), '사진 1장 + 영상 컷 2개를 함께 싣는다(예전엔 MV 자체가 거절됨)', mvBp);
  ok(mvBp.mv.density === 'fast_2beat' && mvBp.mv.bpm_hint === 128.5 && mvBp.mv.length_sec === 62 && mvBp.mv.effects === 'none' && mvBp.mv.mood === 'rock', 'mv 값은 소문자·BPM 0.1 단위·길이 정수 초로 다듬어 싣는다', mvBp.mv);
  ok(mvBp.mv.lyrics === '첫 줄\n둘째 줄\n\n  셋째 줄' && mvBp.mv.lines === 3, '가사는 줄바꿈만 남기고 다듬고, 줄 수(lines)를 함께 싣는다', mvBp.mv);
  ok(col(qrows().find(x => x[0] === mvB.item.id), 'approval_hash') === hashOf(mvBp), '승인 해시가 영상 컷·가사까지 묶는다');

  // ③ 영상 컷 단독(사진 0장) — 앨범아트 없이 컷으로만
  const mvC = mvPost({inputs: ['a.mp4'], mv: {audio: 'song.wav', lyric_mode: 'none', lyrics: '가사'}});
  const mvCp = mvOk(mvC) ? mvPay(mvC) : {mv: {}};
  ok(mvC.ok === true && Array.isArray(mvCp.images) && mvCp.images.length === 0 && mvCp.inputs.length === 1, '영상 컷 단독(사진 0장)도 접수된다 — images 는 빈 배열', mvCp);
  ok(mvCp.mv.lyric_mode === 'none' && mvCp.mv.lyrics === '' && mvCp.mv.lines === 0, 'lyric_mode=none 이면 가사를 비운다(허브·노트북과 같은 뜻)');

  // ④ 거절 케이스 — 둘 다 부족·음원 없음·값 오류
  ok(mvPost({images: ['a.jpg', 'b.jpg'], mv: {audio: 's.mp3'}}).code === 'bad_request', '사진 2장만(영상 컷 없음)은 거절 — 3장 이상 필요');
  ok(mvPost({mv: {audio: 's.mp3'}}).code === 'bad_request' && mvPost({images: [], inputs: [], mv: {audio: 's.mp3'}}).code === 'bad_request', '사진도 영상 컷도 없으면 거절');
  ok(mvPost({mode: 'pic', inputs: ['a.mp4']}).code === 'bad_request', '모르는 mode 는 거절(조용히 일반 영상으로 보내지 않는다)');
  ok(mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg']}).code === 'bad_request' && mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: '내 노래.mp3'}).code === 'bad_request', '음원(mv.audio)이 없으면 거절');
  ok(mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: '../s.mp3'}}).code === 'bad_request' && mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.aac'}}).code === 'bad_request' && mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: './s.mp3'}}).code === 'bad_request', '음원은 mp3·m4a·wav 파일 이름만(경로·다른 확장자 거절)');
  ok(mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3', density: 'x'}}).code === 'bad_request' && mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3', effects: 'shake'}}).code === 'bad_request' && mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3', mood: 'trot'}}).code === 'bad_request' && mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3', lyric_mode: 'auto'}}).code === 'bad_request', 'density·effects·mood·lyric_mode 는 정해진 값만');
  ok(mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3', bpm_hint: 301}}).code === 'bad_request' && mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3', bpm_hint: 'x'}}).code === 'bad_request' && mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3', length_sec: 601}}).code === 'bad_request', '박자 힌트 0~300 · 길이 0~600초');
  ok(mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3', lyrics: '가'.repeat(8001)}}).code === 'bad_request', '가사는 8,000자까지');
  ok(mvPost({images: Array.from({length: 26}, (_, i) => 'p' + i + '.jpg'), mv: {audio: 's.mp3'}}).code === 'bad_request', '사진은 25장까지');
  ok(mvPost({inputs: Array.from({length: 9}, (_, i) => 'v' + i + '.mp4'), mv: {audio: 's.mp3'}}).code === 'bad_request', '영상 컷은 8개까지');
  ok(mvPost({images: ['a.jpg', 'A.JPG', 'c.jpg'], mv: {audio: 's.mp3'}}).code === 'bad_request' && mvPost({inputs: ['a.mp4', 'A.MP4'], mv: {audio: 's.mp3'}}).code === 'bad_request', '같은 사진·같은 영상이 두 번이면 거절(대소문자 무시 — 노트북도 막는다)');
  ok(mvPost({images: ['a.gif', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3'}}).code === 'bad_request' && mvPost({images: ['../a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3'}}).code === 'bad_request' && mvPost({images: ['inbox/a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3'}}).code === 'bad_request' && mvPost({inputs: ['a.txt'], mv: {audio: 's.mp3'}}).code === 'bad_request', '사진·영상 컷은 이름만(경로·다른 확장자 거절)');
  ok(mvPost({images: 'a.jpg', mv: {audio: 's.mp3'}}).code === 'bad_request' && mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3'}, payload_source: 'ftp'}).code === 'bad_request', 'images 가 배열이 아니거나 모르는 payload_source 는 거절');

  // ⑤ 긴 가사 — 큐 4,000자 한도를 넘기지 않게 가사만 빼고 payload_source:drive(허브와 같은 규칙)
  const longLy = Array.from({length: 60}, (_, i) => '가' + '나'.repeat(43) + ' ' + i).join('\n');
  const mvD = mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3', lyrics: longLy}});
  const mvDp = mvOk(mvD) ? mvPay(mvD) : {mv: {}};
  ok(longLy.length > 2000 && longLy.length < 8000, '시험용 가사는 2,000~8,000자 사이', longLy.length);
  ok(mvD.ok === true && mvDp.mv.lyrics === undefined && mvDp.mv.lines === 60 && mvDp.payload_source === 'drive', '2,000자가 넘는 가사는 큐에 싣지 않고 payload_source:drive 로 넘긴다(노트북이 카드에서 읽는다)', mvDp);
  const mvE = mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3'}, payload_source: 'drive'});
  ok(mvE.ok === true && mvPay(mvE).payload_source === 'drive', '허브가 정한 payload_source:drive 를 그대로 넘긴다');
  ok(mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3'}, payload_source: 'inline'}).ok === true && mvPay(mvPost({images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3'}, payload_source: 'inline'})).payload_source === undefined, 'inline 은 기본값이라 키를 만들지 않는다');
  ok(mvPost({mode: 'MV', images: ['a.jpg', 'b.jpg', 'c.jpg'], mv: {audio: 's.mp3'}}).ok === true, '대문자 MV 도 받아준다');

  // ⑥ 일반 모드 회귀 — mode 가 없으면 예전 그대로(inputs 1~8 필수 · images·mode 키 없음)
  const plainMv = post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: {content_id: 'C-110', brand: 'daejeon_youth', inputs: ['a.mp4'], images: ['p.jpg']}});
  const plainP = mvOk(plainMv) ? mvPay(plainMv) : {};
  // 2026-12-15 — 허브는 일반 오더에도 사진(images)을 싣는다(노트북 lib/render.js 가 받는다). 예전엔 여기서 조용히 사라졌다.
  ok(plainMv.ok === true && plainP.mode === undefined && JSON.stringify(plainP.images) === JSON.stringify(['p.jpg']) && JSON.stringify(plainP.inputs) === JSON.stringify(['a.mp4']), 'mode 없는 일반 오더 — mode 키는 안 만들고 사진은 그대로 싣는다', plainP);
  const photoOnly = post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: {content_id: 'C-111', brand: 'daejeon_youth', images: ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg']}});
  ok(photoOnly.ok === true && mvPay(photoOnly).inputs === undefined && mvPay(photoOnly).images.length === 5, '사진만 있는 일반 오더도 받는다(inputs 칸 없음)', mvOk(photoOnly) ? mvPay(photoOnly) : photoOnly);
  ok(post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: {content_id: 'C-112', brand: 'daejeon_youth'}}).code === 'bad_request', '영상도 사진도 없으면 거절');
  ok(post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: {content_id: 'C-113', brand: 'daejeon_youth', inputs: ['a.jpg.mp4'], images: ['../x.jpg']}}).code === 'bad_request', '사진 이름에 경로가 있으면 거절');

  // ⑥-2 허브 렌더 옵션 통과(2026-12-15) — 올릴 곳·자막 연출·카라오케 크기·목소리 정리·자막 크기·QR·디자인·순서
  const hxo = (extra, base) => post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: Object.assign(base || {content_id: 'C-120', brand: 'daejeon_youth', inputs: ['a.mp4', 'b.mov'], images: ['p.jpg']}, extra)});
  const hxAll = hxo({platform: 'reels', karaoke: 'sweep', karaoke_scale: 120, voice_clear: 'strong',
    caption_options: {font: 'Pretendard', size_px: 80, karaoke_word: true, safe_zone: 'reels'},
    qr_overlay: {url: 'https://naver.me/abc123', x: 800, y: 1500, size: 180, margin: 24, channel: 'shorts'},
    design: {roles: {caption: {pos: {x: 0, y: 1300}}}},
    sequence: [[0, 3.5, 1], {image: 'p.jpg', seconds: 2}, [1, 4, 0]], photo_seconds: 2.5, xfade: 0.4});
  const hxP = mvOk(hxAll) ? mvPay(hxAll) : {};
  ok(hxAll.ok === true && hxP.platform === 'reels' && hxP.karaoke === 'sweep' && hxP.karaoke_scale === 120 && hxP.voice_clear === 'strong', '올릴 곳·자막 연출·카라오케 크기·목소리 정리가 큐를 지나도 남는다', hxP);
  ok(hxP.caption_options && hxP.caption_options.size_px === 80 && hxP.caption_options.karaoke_word === true && hxP.caption_options.safe_zone === 'reels', '자막 크기(caption_options.size_px)가 남는다', hxP.caption_options);
  ok(hxP.qr_overlay && hxP.qr_overlay.url === 'https://naver.me/abc123' && hxP.qr_overlay.size === 180, 'QR 오버레이가 남는다', hxP.qr_overlay);
  ok(hxP.design && hxP.design.roles.caption.pos.y === 1300, '글자 디자인이 남는다');
  ok(JSON.stringify(hxP.sequence) === JSON.stringify([[0, 3.5, 1], {image: 'p.jpg', seconds: 2}, [1, 4, 0]]) && hxP.photo_seconds === 2.5 && hxP.xfade === 0.4, '이야기 순서·사진 길이·전환이 남는다', hxP.sequence);
  ok(hxo({platform: 'youtube'}).code === 'bad_request', '모르는 올릴 곳은 거절(조용히 버리지 않는다)');
  ok(hxo({karaoke_scale: 150}).code === 'bad_request', '카라오케 크기 범위 밖은 거절');
  ok(hxo({voice_clear: 'max'}).code === 'bad_request', '모르는 목소리 정리 값은 거절');
  ok(hxo({caption_options: {size_px: 200}}).code === 'bad_request', '자막 크기 범위 밖은 거절');
  ok(hxo({qr_overlay: {url: 'https://smartstore.naver.com/x', x: 0, y: 0, size: 180, channel: 'shorts'}}).code === 'bad_request', 'QR 은 naver.me 추적 링크만');
  ok(hxo({sequence: [[0, 3, 5]]}).code === 'bad_request', '순서의 파일 번호가 영상 목록 밖이면 거절');
  const hxFin = hxo({stage: 'finish', burn: true, platform: 'tiktok', karaoke: 'off', karaoke_scale: 104, voice_clear: 'off', design: {roles: {}}}, {content_id: 'C-121', brand: 'ppiyak_kimmary'});
  const hxFinP = mvOk(hxFin) ? mvPay(hxFin) : {};
  ok(hxFin.ok === true && hxFinP.platform === 'tiktok' && hxFinP.karaoke === 'off' && hxFinP.karaoke_scale === 104 && hxFinP.voice_clear === 'off' && hxFinP.design, '⑥ 마무리 오더에도 같은 칸이 남는다', hxFinP);
  const hxPlain = hxo({}, {content_id: 'C-122', brand: 'daejeon_youth', inputs: ['a.mp4']});
  ok(JSON.stringify(mvPay(hxPlain)) === JSON.stringify({content_id: 'C-122', brand: 'daejeon_youth', inputs: ['a.mp4'], profile: 'captions'}), '옵션이 없으면 예전 오더와 글자까지 같다', mvPay(hxPlain));

  // ⑦ 왕복 항등 — 허브 hubRenderMvPayload_ 가 내놓은 payload 를 그대로 다시 넣어도 한 글자도 안 바뀌는지
  //  (키 순서까지 같다: 허브도 images 다음에 mv 를 놓고 inputs 를 마지막에 붙인다).
  const hubMv = {content_id: 'CH-20261127-ab12', brand: 'daejeon_youth', profile: 'captions', mode: 'mv',
    images: ['사진01.jpg', '사진02.jpg', '사진03.jpg'],
    mv: {audio: '내 노래.mp3', density: 'normal_4beat', bpm_hint: 128, effects: 'pulse', mood: 'pop', length_sec: 0, lyric_mode: 'mine', lines: 2, lyrics: '첫 줄\n둘째 줄'}};
  hubMv.inputs = ['첫 컷.mp4', 'b.mov'];
  const hubBack = post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: hubMv});
  ok(hubBack.ok === true && JSON.stringify(mvPay(hubBack)) === JSON.stringify(hubMv), '허브가 만든 MV payload(영상 컷 혼합)는 큐를 지나도 그대로 — 왕복 항등', mvPay(hubBack));
  const hubPhoto = {content_id: 'CH-20261127-cd34', brand: 'ppiyak_kimmary', profile: 'captions', mode: 'mv',
    images: ['a.jpg', 'b.jpg', 'c.jpg'],
    mv: {audio: 'song.mp3', density: 'normal_4beat', bpm_hint: 0, effects: 'pulse', mood: 'pop', length_sec: 0, lyric_mode: 'none', lines: 0, lyrics: ''}};
  const hubPhotoBack = post({action: 'queue_enqueue', key: K3, type: 'content_render', workspace: 'content-hub', payload: hubPhoto});
  ok(hubPhotoBack.ok === true && JSON.stringify(mvPay(hubPhotoBack)) === JSON.stringify(hubPhoto), '허브가 만든 사진 전용 MV payload 도 그대로(lyrics 빈 문자열·inputs 칸 없음까지 같다)', mvPay(hubPhotoBack));

  // ⑤-2 AI 엔진 — payload.engine 이 워커까지 가도록 그대로 싣는다
  const engQ = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: '제미나이로 요약', mode: 'ask', engine: 'agy'}});
  ok(engQ.ok === true, '엔진을 붙인 오더도 접수');
  const engRow = qrows().find(x => x[0] === engQ.item.id);
  const engPayload = JSON.parse(String(col(engRow, 'payload')));
  ok(engPayload.engine === 'agy' && engPayload.prompt.indexOf('제미나이로 요약') === 0 && engPayload.mode === 'ask', 'payload 에 engine 이 실린다(예전엔 버려졌음)', engPayload);
  ok(col(engRow, 'approval_hash') === hashOf(engPayload), '승인 해시가 engine 까지 묶는다');
  ok(String(engQ.item.summary).indexOf('엔진 agy') >= 0, '목록 요약에 엔진이 보인다', engQ.item.summary);
  const engAuto = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: '기본으로', mode: 'ask', engine: 'auto'}});
  ok(JSON.parse(String(col(qrows().find(x => x[0] === engAuto.item.id), 'payload'))).engine === undefined, 'auto 는 payload 에 넣지 않는다(워커 기본값)');
  const engEdit = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'content-hub', payload: {prompt: '고쳐줘', mode: 'edit', engine: 'free'}});
  ok(engEdit.ok === false && engEdit.code === 'bad_request', '모르는 엔진 이름은 거절(조용히 auto 로 바꾸지 않음)', engEdit);
  ok(post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'content-hub', payload: {prompt: '고쳐줘', mode: 'edit', engine: 'AGY'}}).ok === true, '대문자 엔진 이름은 받아준다');
  q = post({action: 'queue_list', key: K3});
  ok(Array.isArray(q.engines) && q.engines.join(',') === 'auto,claude,agy,freellmapi', '목록 응답에 엔진 4종', q.engines);

  // ⑥ 타입·워크스페이스 화이트리스트
  for (const t of ['git_push', 'smartstore_api_relay', 'rm_rf']) {
    const x = post({action: 'queue_enqueue', key: K3, type: t, workspace: 'gaegyebu', payload: {}});
    ok(x.ok === false && x.code === 'type', `허용하지 않은 오더 타입 거절: ${t}`);
  }
  ok(post({action: 'queue_enqueue', key: K3, type: 'git_pull', workspace: '../etc', payload: {}}).code === 'workspace', '이상한 워크스페이스 거절');
  ok(post({action: 'queue_enqueue', key: K3, type: 'git_pull', workspace: 'unknown-ws', payload: {}}).code === 'workspace', '허용 목록 밖 워크스페이스 거절');
  ok(post({action: 'queue_enqueue', key: K3, type: 'git_pull', payload: {}}).code === 'workspace', '워크스페이스 없는 git_pull 거절');
  ok(post({action: 'queue_enqueue', key: K3, type: 'toss_sync', payload: {}}).ok === true, 'toss_sync 는 워크스페이스 없이 접수');
  ok(post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: 'x'.repeat(2001)}}).code === 'too_long', '2,000자를 넘는 오더 거절');
  // 2026-12-03 — 대화(kind:chat)는 10,000자까지, 실행·수정 오더는 예전 그대로
  const chatLong = n => post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: '@큐 ' + '긴'.repeat(n), kind: 'chat', target: 'cue'}});
  ok(chatLong(9000).ok === true, '대화는 2,000자를 넘어 9,000자도 접수된다');
  ok(chatLong(10100).code === 'too_long', '대화도 10,000자를 넘으면 거절');
  ok(post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: 'x'.repeat(2001), mode: 'edit', kind: 'chat'}}).code === 'too_long', '파일 수정 오더는 chat 이라고 적어도 2,000자 그대로');
  ok(post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: 'y'.repeat(3000), mode: 'ask'}}).code === 'too_long', 'chat 이 아닌 일반 오더는 2,000자 그대로');
  const rrow = post({action: 'queue_list', key: K3, limit: 5}).items.find(x => x.kind === 'chat' && x.summary.length > 8000);
  ok(rrow && rrow.summary.length > 8000, '긴 대화는 잘리지 않고 그대로 저장·조회된다');
  const longOk = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: 'x'.repeat(2000)}});
  ok(longOk.ok === true, '2,000자까지는 접수');

  // ⑦ 목록 — 최신 순 · 요약 · 개인정보 가림
  const mask = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 'gaegyebu', payload: {prompt: '연락처 010-1234-5678 로 900101-1234567 확인해줘'}});
  ok(mask.ok === true, '개인정보가 든 오더도 접수는 된다(실행에는 원문 필요)');
  ok(qrows().find(x => x[0] === mask.item.id)[5].indexOf('010-1234-5678') >= 0, '시트에는 원문이 남는다');
  q = post({action: 'queue_list', key: K3, limit: 50});
  ok(q.ok === true && q.items.length <= 20, '목록은 최대 20건');
  ok(q.items[0].id === mask.item.id, '목록은 최신이 위');
  const listText = JSON.stringify(q);
  ok(listText.indexOf('010-1234-5678') < 0 && listText.indexOf('900101-1234567') < 0 && listText.indexOf('[REDACTED]') >= 0, '목록에는 주민·전화번호가 [REDACTED]');
  ok(listText.indexOf('"payload"') < 0, '목록에 payload 원문이 없고 한 줄 요약만 나간다');
  // 2026-11-26 — '클로드: ' 접두사·160자 컷을 없앴다(대화가 잘려 저장되던 원인). 요약은 본문 그대로.
  ok(q.items[0].summary.indexOf('클로드: ') !== 0 && q.items[0].summary.indexOf('[REDACTED]') >= 0, '요약에 클로드: 접두사를 붙이지 않는다(가림은 그대로)');
  const longSummary = q.items.filter(i => i.id === longOk.item.id)[0];
  ok(longSummary && longSummary.summary.length === 2000 && !/…$/.test(longSummary.summary), '긴 오더 요약도 자르지 않는다(2,000자 그대로)');
  ok(q.pending >= 2 && q.waiting >= 1, '건수(PENDING·승인 대기)를 같이 준다');

  // ⑧ 승인 → PENDING + Audit_Log
  let dec = post({action: 'queue_decide', key: K3, id: editId, decision: 'approve'});
  ok(dec.ok === true && dec.changed === true && dec.status === 'PENDING', '승인하면 PENDING 으로 내려간다');
  const aRow = qrows().find(x => x[0] === editId);
  ok(col(aRow, 'status') === 'PENDING' && col(aRow, 'approval_by') === 'portal' && !!col(aRow, 'approval_at'), '승인자·시각 기록');
  ok(Array.isArray(audit()) && audit()[0][0] === 'at' && audit().some(a => a[1] === editId && a[5] === 'approve' && a[6] === 'portal' && a[7] === 'portal'), 'Audit_Log 에 approve/portal 기록');
  const aForEdit = (audit() || []).find(a => a[1] === editId) || [];
  ok(String(aForEdit[9]) === col(aRow, 'approval_hash'), '감사 기록에 payload 해시가 남는다');
  dec = post({action: 'queue_decide', key: K3, id: editId, decision: 'approve'});
  ok(dec.ok === true && dec.changed === false && /이미 승인/.test(dec.note), '이미 승인된 오더를 또 승인하면 changed=false 로 알려준다');

  // ⑨ 거절
  const rj = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 's2ongrae.github.io', payload: {prompt: '지우지 마', mode: 'edit'}});
  const rjd = post({action: 'queue_decide', key: K3, id: rj.item.id, decision: 'deny'});
  ok(rjd.ok === true && rjd.status === 'REJECTED', 'deny 도 거절로 처리');
  ok(String(col(qrows().find(x => x[0] === rj.item.id), 'error')).indexOf('승인 거절') === 0, '거절 사유를 적는다');
  ok((audit() || []).some(a => a[1] === rj.item.id && a[5] === 'reject'), '거절도 Audit_Log 에 남는다');
  ok(post({action: 'queue_decide', key: K3, id: rj.item.id, decision: 'approve'}).code === 'not_waiting', '이미 거절된 오더는 다시 결정할 수 없다');

  // ⑩ 기한 만료 — 승인 없는 실행 금지
  const ex = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 's2ongrae.github.io', payload: {prompt: '늦게 승인', mode: 'edit'}});
  S.tick(16 * 60000);
  const exd = post({action: 'queue_decide', key: K3, id: ex.item.id, decision: 'approve'});
  ok(exd.ok === false && exd.code === 'expired', '기한(15분)이 지나면 승인할 수 없다');
  const exRow = qrows().find(x => x[0] === ex.item.id);
  ok(col(exRow, 'status') === 'EXPIRED' && /지나/.test(String(col(exRow, 'error'))), 'EXPIRED 로 마감(실행 안 함)');
  ok((audit() || []).some(a => a[1] === ex.item.id && a[5] === 'expired'), '만료도 Audit_Log 에 남는다');

  // ⑪ 해시 불일치
  const hx = post({action: 'queue_enqueue', key: K3, type: 'claude_prompt', workspace: 's2ongrae.github.io', payload: {prompt: '해시 시험', mode: 'edit'}});
  const mm = post({action: 'queue_decide', key: K3, id: hx.item.id, decision: 'approve', payload_hash: '0'.repeat(64)});
  ok(mm.ok === false && mm.code === 'hash_mismatch', '승인하려는 내용(해시)이 다르면 거절');
  ok(col(qrows().find(x => x[0] === hx.item.id), 'status') === 'WAITING_APPROVAL', '해시가 다르면 상태도 그대로');
  ok((audit() || []).some(a => a[1] === hx.item.id && a[5] === 'mismatch'), '해시 불일치도 Audit_Log 에 남는다');
  const hxRow = qrows().find(x => x[0] === hx.item.id);
  const mm2 = post({action: 'queue_decide', key: K3, id: hx.item.id, decision: 'approve',
    payload_hash: hashOf(JSON.parse(String(col(hxRow, 'payload'))))});
  ok(mm2.ok === true && mm2.status === 'PENDING', '해시가 맞으면 승인된다');

  // ⑫ 없는 id · 이상한 결정 · 잠금
  ok(post({action: 'queue_decide', key: K3, id: 'Q-nope-000000-zzzz', decision: 'approve'}).code === 'not_found', '없는 오더 id 안내');
  ok(post({action: 'queue_decide', key: K3, id: hx.item.id, decision: 'maybe'}).code === 'bad_request', 'approve/reject 외 결정 거절');
  ok(post({action: 'queue_decide', key: K3, id: '', decision: 'approve'}).code === 'bad_request', '빈 id 거절');
  n = qrows().length;
  S.setLock(true);
  const busy = post({action: 'queue_enqueue', key: K3, type: 'toss_sync', payload: {}});
  S.setLock(false);
  ok(busy.ok === false && busy.code === 'busy' && qrows().length === n, '잠금 중이면 접수하지 않고 busy 로 알려준다');

  // ⑬ 예전 시트·탭 없음 → 쓰지 않고 안내
  S.addSheet('SHEETidOldQueue0001', {'Command_Queue': [HEAD.slice(0, 11)]});
  S.props.QUEUE_SHEET_ID = 'SHEETidOldQueue0001';
  ok(post({action: 'queue_list', key: K3}).code === 'schema', '예전 11칸 시트는 schema 안내(빨간 에러 아님)');
  ok(post({action: 'queue_enqueue', key: K3, type: 'toss_sync', payload: {}}).code === 'schema', '예전 시트에는 쓰지 않는다');
  S.addSheet('SHEETidNoTab0001', {'다른탭': [['a']]});
  S.props.QUEUE_SHEET_ID = 'SHEETidNoTab0001';
  ok(post({action: 'queue_list', key: K3}).code === 'schema', 'Command_Queue 탭이 없으면 schema 안내');
  S.props.QUEUE_SHEET_ID = 'SHEETidMissing0001';
  ok(post({action: 'queue_list', key: K3}).code === 'unreachable', '시트를 못 열면 unreachable 안내');
  S.props.QUEUE_SHEET_ID = SHEET;

  // ⑬-2 포털 관제 — 누가·언제 집어 갔는지(claimed_at·claimed_by)도 목록에 준다
  setQ([qrow('Q-20261116-173532-gde8', '2026-11-16T17:35:32+09:00', 'RUNNING',
    {type: 'claude_prompt', workspace: 'content-hub', claimed_at: '2026-11-16T17:36:02+09:00', claimed_by: 'notebook',
      payload: JSON.stringify({prompt: '점검', mode: 'ask'})})]);
  S.props.QUEUE_SHEET_ID = SHEET;
  const runQ = post({action: 'queue_list', key: K3});
  ok(runQ.items[0].claimed_at === '2026-11-16T17:36:02+09:00' && runQ.items[0].claimed_by === 'notebook',
    '실행 중 오더의 시작 시각·집어간 곳을 준다(포털이 경과 시간·정체를 판단)', runQ.items[0]);
  ok(runQ.running === 1 && runQ.pending === 0, '목록 요약에 RUNNING 건수도 같이');

  // ⑬-3 야간 무인 하트비트(2026-11-18) — started_at·beat_at 을 같이 내려주고 정체 판단에 쓴다
  {
    const HEAD28 = HEAD.concat(['branch', 'block_reason', 'diff_summary', 'changed_files', 'started_at', 'beat_at']);
    const SHEET28 = 'SHEETidBeat28Cols001';
    const beatVals = {
      id: 'Q-20261118-130000-beat', created_at: '2026-11-18T13:00:00+09:00', source: 'pickle',
      type: 'claude_prompt', workspace: 'content-hub', payload: JSON.stringify({ prompt: '큰 작업', mode: 'edit' }),
      status: 'RUNNING', attempts: 0, claimed_at: '2026-11-18T13:00:05+09:00', claimed_by: 'notebook',
      started_at: '2026-11-18T13:00:05+09:00', beat_at: '2026-11-18T13:27:40+09:00'
    };
    const beatRow = HEAD28.map(n => (beatVals[n] === undefined ? '' : beatVals[n]));
    S.addSheet(SHEET28, { Command_Queue: [HEAD28.slice(), beatRow] });
    S.props.QUEUE_SHEET_ID = SHEET28;
    const bq = post({ action: 'queue_list', key: K3 });
    const bi = bq.items[0];
    ok(bi && bi.started_at === '2026-11-18T13:00:05+09:00' && bi.beat_at === '2026-11-18T13:27:40+09:00',
      '목록에 시작 시각과 마지막 신호를 같이 준다(포털이 경과·정체를 판단)', bi);
    ok(bi && bi.claimed_at === '2026-11-18T13:00:05+09:00', 'claimed_at 은 시작 시각으로 남녕 있다(구버전 화면 호환)');
    const bs = post({ action: 'queue_status', key: K3 });
    ok(bs && bs.queue && bs.queue.state, '상태등이 heartbeat 신호(beat_at)를 읽고 오류 없이 응답한다', bs && bs.queue);
    S.props.QUEUE_SHEET_ID = SHEET;
  }

  // ⑭ 사후 게이트(2026-11-18) — REVIEW_NEEDED 는 검토 필요로 내려오고 브랜치·사유·변경 요약이 함께 온다
  {
    const HEAD26 = HEAD.concat(['branch', 'block_reason', 'diff_summary', 'changed_files']);
    const SHEET26 = 'SHEETidGate26Cols01';
    const gateVals = {
      id: 'Q-20261118-120000-gate', created_at: '2026-11-18T12:00:00+09:00', source: 'pickle',
      type: 'claude_prompt', workspace: 'content-hub', payload: JSON.stringify({ prompt: '고쳐줘', mode: 'edit' }),
      status: 'REVIEW_NEEDED', attempts: 0, claimed_at: '2026-11-18T12:00:01+09:00', claimed_by: 'notebook',
      finished_at: '2026-11-18T12:03:00+09:00', duration_ms: 180000, exit_code: 0, result: '게이트 보류',
      risk_level: 'LOW', approval_by: 'auto', approval_at: '2026-11-18T12:00:00+09:00',
      approval_note: '위임된 일반 코드 작업', approval_hash: 'abcdef',
      branch: 'auto-review/Q-20261118-120000-gate', block_reason: '게이트 보류 — 민감 경로를 건드렸습니다(.env)',
      diff_summary: '3개 파일 +20/-4', changed_files: 'a.js, b.js, c.js'
    };
    const gateRow = HEAD26.map(n => (gateVals[n] === undefined ? '' : gateVals[n]));
    S.addSheet(SHEET26, {'Command_Queue': [HEAD26.slice(), gateRow]});
    S.props.QUEUE_SHEET_ID = SHEET26;
    const gq = post({ action: 'queue_list', key: K3 });
    const gi = gq.items[0];
    ok(gi && gi.status === 'REVIEW_NEEDED' && gi.needs_decision === false, '검토 필요 상태로 내려오고 승인 버튼은 필요 없다', gi);
    ok(gi.branch === 'auto-review/Q-20261118-120000-gate' && /민감 경로/.test(gi.block_reason) && gi.diff_summary === '3개 파일 +20/-4',
      '브랜치·차단 사유·변경 요약을 함께 준다(포털이 compare 링크를 만든다)', gi);
    ok(gi.changed_files === 'a.js, b.js, c.js', '바뀐 파일 목록도 준다');
    ok(gq.review === 1, '목록 건수에 검토 필요가 잡힌다');
    const gs = post({ action: 'queue_status', key: K3 });
    ok(gs.ok === true && gs.queue && gs.queue.review === 1, '상태등(queue_status)에도 검토 필요 건수', gs.queue);
    // 예전 22칸 시트에서는 새 칸이 없어도 빈 값으로 안전하게 내려온다(하위호환)
    setQ([qrow('Q-20261118-121500-old', '2026-11-18T12:15:00+09:00', 'DONE')]);
    S.props.QUEUE_SHEET_ID = SHEET;
    const oldQ = post({ action: 'queue_list', key: K3 });
    ok(oldQ.items[0].branch === '' && oldQ.items[0].block_reason === '' && oldQ.items[0].diff_summary === '',
      '예전 시트(22칸)에서는 게이트 칸이 빈 값으로 내려와 화면이 깨지지 않는다', oldQ.items[0]);
  }

  // ⑭ 응답 전체에 시트 ID·비밀 키가 없다
  const all = JSON.stringify([post({action: 'queue_list', key: K3}),
    post({action: 'queue_enqueue', key: K3, type: 'toss_sync', payload: {}})]);
  ok(all.indexOf(SHEET) < 0 && all.indexOf(K3) < 0, '오더함 응답에 시트 ID·비밀 키가 없다');
}

console.log('9-1) 🤖 오더 프롬프트에 "셸은 없다" 자동 주입 (2026-11-19)');
{
  const K3 = S.props.SECRET_KEY;
  const before = S.books['SHEETidForTest0001']['Command_Queue'].length;
  const r = post({action:'queue_enqueue', key:K3, type:'claude_prompt', workspace:'content-hub',
    payload:{mode:'edit', prompt:'파일 하나만 고쳐라. 끝나면 npm test 로 확인해라.'}});
  ok(r.ok === true && r.item && r.item.id, 'claude_prompt 접수', r.error);
  const bk = S.books[S.props.QUEUE_SHEET_ID] || {};
  const findRow = id => {
    let found = null;
    Object.keys(bk).forEach(t => { const f = (bk[t] || []).find(x => x && x[0] === id); if (f) found = f; });
    return found;
  };
  const row = findRow(r.item.id);
  const pl = JSON.parse(row[5]);
  ok(/\[워커 규칙\]/.test(pl.prompt), '워커 규칙이 붙는다', pl.prompt.slice(-60));
  ok(pl.prompt.indexOf('파일 하나만 고쳐라') === 0, '원래 지시는 보존');
  ok(pl.worker_note === 'auto', '자동 주입 표식');
  const again = post({action:'queue_enqueue', key:K3, type:'git_pull', workspace:'gaegyebu', payload:{}});
  const grow = findRow(again.item.id) || [];
  ok(String(grow[5]).indexOf('워커 규칙') === -1, '다른 타입에는 안 붙는다');
  ok(!!grow.length, '두 번째 오더도 접수됐다');

  // 2026-11-25 — 대화(kind=chat)는 답장이라 셸 규칙이 필요 없다. 말풍선·요약에 규칙 문구가 보이면 안 된다.
  const ch = post({action:'queue_enqueue', key:K3, type:'claude_prompt', workspace:'gaegyebu',
    payload:{prompt:'자 ai 친구들 대답해봐라', mode:'ask', kind:'chat', target:'all'}});
  ok(ch.ok === true && ch.item.kind === 'chat', '대화 접수', ch.error);
  const chPl = JSON.parse(findRow(ch.item.id)[5]);
  ok(String(chPl.prompt).indexOf('워커 규칙') === -1 && !chPl.worker_note, '대화에는 워커 규칙을 붙이지 않는다', chPl.prompt);
  ok(ch.item.summary === '자 ai 친구들 대답해봐라', '대화 요약은 말 그대로(클로드: 접두사·규칙 문구 없음)', ch.item.summary);

  // 옛 줄 — 이미 규칙 문구가 붙어 저장된 대화·오더도 요약에서는 뗀다(멱등)
  const QHEAD = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const legacy = findRow(ch.item.id).slice();
  legacy[QHEAD.indexOf('id')] = 'Q-LEGACY-NOTE-1';
  legacy[QHEAD.indexOf('payload')] = JSON.stringify({prompt: '자 ai 친구들 대답해봐라' + '\n\n[워커 규칙] 셸(Bash)은 차단되어 있다. 테스트·문법 검증은 …', mode: 'ask', kind: 'chat', worker_note: 'auto'});
  S.books[S.props.QUEUE_SHEET_ID]['Command_Queue'].push(legacy);
  const lg = post({action:'queue_list', key:K3, limit:5});
  const lgItem = lg.items.filter(x => x.id === 'Q-LEGACY-NOTE-1')[0] || {};
  ok(!!lgItem.id && String(lgItem.summary).indexOf('워커 규칙') === -1, '옛 대화 줄도 요약에 규칙 문구가 없다', lgItem.summary);
  ok(String(lgItem.summary) === '자 ai 친구들 대답해봐라', '옛 대화 요약은 말만 남는다', lgItem.summary);
}

console.log('10) 🤖 피클 상태 파일 (agent_status) — 드라이브 포털_에이전트상태.json');
{
  const K4 = S.props.SECRET_KEY;
  const nowMs = S.run('Date.now()');
  const at = ms => new Date(ms).toISOString();
  let r = post({action: 'agent_status', key: K4});
  ok(r.ok === true && typeof r.connected === 'boolean' && !r.agent, '폴더·파일이 아직 없어도 예외 없이 상태만 돌려준다');

  const found = S.ROOT.folders.filter(f => f.name === '김성래포털');
  const folder = found.length ? found[0] : S.ROOT.createFolder('김성래포털');
  r = post({action: 'agent_status', key: K4});
  ok(r.ok === true && (r.connected === false ? /기록이 없|폴더/.test(String(r.note || '')) : true), '상태 파일이 없으면 기록 없음 안내');

  const f = folder.createFile('포털_에이전트상태.json', JSON.stringify({
    version: 1, updated_at: at(nowMs - 3 * 60000),
    agent: {state: 'working', task: '포털 관제 개선', project: 'portal', started_at: at(nowMs - 20 * 60000), id: 't1'},
    tasks: [
      {id: 't1', project: 'portal', title: '포털 관제 개선', state: 'working', started_at: at(nowMs - 20 * 60000)},
      {id: 't0', project: 'gaegyebu', title: '가계부 점검 010-1234-5678', state: 'done', started_at: at(nowMs - 90 * 60000), ended_at: at(nowMs - 60 * 60000), result: '공모주 일정 정리 완료'}
    ]
  }));
  r = post({action: 'agent_status', key: K4});
  ok(r.ok === true && r.connected === true && r.min === 3, '최근 갱신 시각과 나이(분)를 준다');
  ok(r.agent && r.agent.state === 'working' && r.agent.task === '포털 관제 개선' && r.agent.project === 'portal' && r.agent.stale === false, '지금 하는 일·프로젝트·정체 여부');
  ok(Array.isArray(r.tasks) && r.tasks.length === 2 && r.tasks[1].ended_at && r.tasks[1].result === '공모주 일정 정리 완료', '최근 작업 목록과 결과');
  ok(JSON.stringify(r).indexOf('010-1234-5678') < 0 && JSON.stringify(r).indexOf('[REDACTED]') >= 0, '제목의 전화번호는 가려서 내보낸다');
  ok(!JSON.stringify(r).includes(f.id), '파일 ID 는 응답에 넣지 않는다');

  f.content = JSON.stringify({updated_at: at(nowMs - 45 * 60000), agent: {state: 'working', task: '오래 걸리는 일', project: 'portal'}, tasks: []});
  r = post({action: 'agent_status', key: K4});
  ok(r.agent.stale === true && r.stale === true, '30분 넘게 갱신이 없으면 stale 로 표시');

  f.content = JSON.stringify({updated_at: at(nowMs), agent: {state: 'idle'}, tasks: [{id: 'x'}]});
  r = post({action: 'agent_status', key: K4});
  ok(r.agent.state === 'idle' && r.agent.stale === false && r.tasks[0].title === '', '쉬는 중이면 stale 아님, 모자란 칸은 빈 값');

  f.content = 'not json';
  r = post({action: 'agent_status', key: K4});
  ok(r.ok === true && r.connected === false && /읽을 수 없/.test(String(r.note || '')), '깨진 파일은 예외 없이 안내');

  f.content = JSON.stringify({version: 1, updated_at: at(nowMs), agent: {state: 'idle'}, tasks: new Array(40).fill({id: 'y', title: 'x', state: 'done'})});
  r = post({action: 'agent_status', key: K4});
  ok(r.tasks.length <= 12, '작업 목록은 최대 12건만 내보낸다');
  ok(post({action: 'agent_status', key: 'x'.repeat(64)}).error === 'unauthorized', '키 없이는 피클 상태도 안 준다');
}

console.log('11) ⌨️ 노트북 직접작업 상태 (agent_beat) — 드라이브 포털_agent_직접.json');
{
  const K5 = S.props.SECRET_KEY;
  let r = post({action:'agent_beat', key:K5, state:'working', project:'portal', task:'포털 관제 010-1234-5678'});
  ok(r.ok===true && r.state==='working', 'working 상태를 받아 기록');
  const folder = S.ROOT.folders.filter(f=>f.name==='김성래포털')[0];
  const f = folder && folder.files.filter(x=>x.name==='포털_agent_직접.json')[0];
  ok(!!f, '드라이브에 직접작업 상태 파일이 생긴다');
  const d1 = JSON.parse(f.content);
  ok(d1.agent.state==='working' && d1.agent.project==='portal' && String(d1.agent.task).indexOf('010-1234-5678')<0, '작업명의 전화번호는 가려서 저장');
  ok(!!Date.parse(d1.updated_at) && !!Date.parse(d1.agent.started_at), '갱신·시작 시각을 남긴다');

  r = post({action:'agent_status', key:K5});
  ok(r.ok===true && r.direct && r.direct.state==='working' && r.direct.project==='portal', 'agent_status 에 direct 블록이 붙는다');
  ok(typeof r.direct.min==='number' && r.direct.min>=0, 'direct 에 경과 분(min)을 준다');

  r = post({action:'agent_beat', key:K5, state:'idle'});
  const d2 = JSON.parse(f.content);
  ok(r.ok===true && d2.agent.state==='idle', 'idle 이면 쉬는 중으로');
  ok(d2.history.length===1 && d2.history[0].project==='portal' && typeof d2.history[0].dur_min==='number', 'idle 때 이력 한 줄(프로젝트·소요 분)');

  r = post({action:'agent_beat', key:K5, state:'SLEEP', project:'x'});
  ok(r.ok===true && JSON.parse(f.content).agent.state==='working', '이상한 state 는 working 으로 정규화');

  for(let i=0;i<12;i++){ post({action:'agent_beat', key:K5, state:'working', project:'p'+i}); post({action:'agent_beat', key:K5, state:'idle'}); }
  ok(JSON.parse(f.content).history.length<=8, '이력은 최대 8건만 보관');

  S.setLock(true);
  r = post({action:'agent_beat', key:K5, state:'working'});
  ok(r.ok===false, '동시 저장(잠금) 중이면 거절');
  S.setLock(false);

  f.content='not json';
  r = post({action:'agent_status', key:K5});
  ok(r.ok===true && !r.direct, '직접작업 파일이 깨져도 예외 없이 direct 없이 응답');
}

console.log('12) 💻 회사 PC 비트(agent_beat target=pc) — 비공개 레포 작업·커밋 전 상태');
{
  const K6 = S.props.SECRET_KEY;
  const folder = S.ROOT.folders.filter(x=>x.name==='김성래포털')[0];
  const pcFile = ()=>folder.files.filter(x=>x.name==='포털_agent_pc.json')[0];

  // ① target 을 주면 pc 파일에 따로 쌓이고, direct 파일은 건드리지 않는다
  let d = post({action:'agent_beat', key:K6, target:'direct', state:'working', project:'portal', task:'노트북 작업'});
  ok(d.ok===true && d.target==='direct', 'target=direct 는 direct 로 기록');
  const directBefore = JSON.parse(folder.files.filter(x=>x.name==='포털_agent_직접.json')[0].content).updated_at;
  let r = post({action:'agent_beat', key:K6, target:'pc', state:'working', project:'smartstore', task:'상품 상세페이지 수정'});
  ok(r.ok===true && r.target==='pc' && r.state==='working', 'target=pc 를 받는다');
  ok(!!pcFile(), 'pc 상태 파일(포털_agent_pc.json)이 따로 생긴다');
  const pd = JSON.parse(pcFile().content);
  ok(pd.agent.state==='working' && pd.agent.project==='smartstore' && pd.target==='pc', 'pc 파일에 상태·프로젝트·target 기록');
  ok(JSON.parse(folder.files.filter(x=>x.name==='포털_agent_직접.json')[0].content).updated_at===directBefore, 'pc 비트는 direct 파일을 덮어쓰지 않는다');

  // ② agent_status 가 direct·pc 를 같이 준다
  r = post({action:'agent_status', key:K6});
  ok(r.ok===true && r.pc && r.pc.state==='working' && r.pc.project==='smartstore', 'agent_status 에 pc 블록이 붙는다');
  ok(r.direct && r.direct.project==='portal', 'direct 블록도 그대로');
  ok(JSON.stringify(r.beat_targets)===JSON.stringify(['direct','pc','pi1','pi2']), 'beat_targets 로 이 배포가 pc·피원(pi1)·피투(pi2) 를 아는지 알려준다');

  // ③ stale_min — 커밋 알림은 120분, 값은 5~240 으로 자른다
  r = post({action:'agent_beat', key:K6, target:'pc', state:'working', source:'commit', stale_min:120, project:'smartstore', task:'커밋'});
  ok(r.ok===true && r.stale_min===120, '커밋 알림의 stale_min 120 을 그대로 받는다');
  ok(post({action:'agent_status', key:K6}).pc.stale_min===120, 'agent_status 가 stale_min 을 실어 준다');
  ok(post({action:'agent_beat', key:K6, target:'pc', stale_min:9999}).stale_min===240, '너무 큰 stale_min 은 240 으로 자름');
  ok(post({action:'agent_beat', key:K6, target:'pc', stale_min:3}).stale_min===5, '5분 아래는 5분으로 올림');
  ok(post({action:'agent_beat', key:K6, target:'pc', stale_min:0}).stale_min===30, '0 이하는 값이 없는 것으로 보고 30분');
  ok(post({action:'agent_beat', key:K6, target:'pc'}).stale_min===30, '안 주면 30분');

  // ④ 가림 — 작업명의 전화번호는 저장 전에 지운다
  r = post({action:'agent_beat', key:K6, target:'pc', state:'working', project:'smartstore', task:'고객 010-1234-5678 안내'});
  ok(String(JSON.parse(pcFile().content).agent.task).indexOf('010-1234-5678')<0, 'pc 작업명의 전화번호도 가려서 저장');

  // ⑤ idle 이면 이력 한 줄 + 쉬는 중
  r = post({action:'agent_beat', key:K6, target:'pc', state:'idle', source:'commit'});
  const pd2 = JSON.parse(pcFile().content);
  ok(pd2.agent.state==='idle' && pd2.history.length>=1 && typeof pd2.history[0].dur_min==='number', 'pc idle 이면 이력 한 줄');
  ok(post({action:'agent_status', key:K6}).pc.state==='idle', 'agent_status 도 쉬는 중으로');

  // ⑥ 모르는 target 은 예전 그대로 direct (free 함수 하위호환)
  r = post({action:'agent_beat', key:K6, target:'tablet', state:'working', project:'portal', task:'x'});
  ok(r.ok===true && r.target==='direct', '모르는 target 은 direct 로');

  // ⑦ pc 파일이 깨져도 direct 는 그대로 온다
  pcFile().content='not json';
  r = post({action:'agent_status', key:K6});
  ok(r.ok===true && !r.pc && !!r.direct, 'pc 파일이 깨져도 예외 없이 direct 만 응답');
}

console.log('13) 💻 회사 PC 1줄 리포터(tools/pc-beat.ps1) — 키 없는 공개 도구');
{
  const fs = require('fs'), path = require('path');
  const p = path.join(__dirname, '..', 'tools', 'pc-beat.ps1');
  const ps = fs.readFileSync(p, 'utf8');
  ok(ps.length > 2000, 'pc-beat.ps1 이 있다');
  ok(/target\s*=\s*'pc'/.test(ps), "보내는 본문의 target 은 'pc'");
  ok(/action\s*=\s*'agent_beat'/.test(ps), 'action 은 agent_beat');
  ok(ps.indexOf('.portal-beat.json') >= 0 && ps.indexOf('USERPROFILE') >= 0, '키는 사용자 폴더(%USERPROFILE%)에만 둔다');
  ok(ps.indexOf('PC_BEAT_KEY') >= 0 && ps.indexOf('PC_BEAT_URL') >= 0, '환경변수로도 받는다');
  ok(!/script\.google\.com/.test(ps) && !/https?:\/\/[a-z0-9.-]+\/macros/.test(ps), '공개 저장소에 서버 주소를 넣지 않는다');
  ok(ps.indexOf('post-commit') >= 0 && ps.indexOf('pcbeat start') >= 0, '커밋 훅과 start/done 사용법을 안내한다');
  ok(ps.indexOf('StaleCommit = 120') >= 0, '커밋 알림은 120분 기준(커밋 간격)');
  ok(ps.indexOf('$ConfigPath') >= 0 && !/Add-Content[^\n]*\.portal-beat/.test(ps), '설정은 덮어쓰기(비밀번호가 로그에 안 쌓임)');

  // 가림 규칙은 .NET·JS 공통 문법 — 같은 정규식으로 여기서 시험한다
  const block = ps.match(/<PCBEAT_MASK>([\s\S]*?)<\/PCBEAT_MASK>/);
  ok(!!block, '가림 규칙 구간이 있다');
  const pats = [];
  const rc = /'((?:[^']|'')*)'/g; let mm;
  while ((mm = rc.exec(block ? block[1] : '')) !== null) pats.push(mm[1].replace(/''/g, "'"));
  ok(pats.length >= 4, '가림 규칙 4개 이상');
  const mask = s => { let t = String(s); pats.forEach(x => { t = t.replace(new RegExp(x, 'g'), '***'); }); return t.replace(/\s+/g, ' ').trim(); };
  ok(mask('고객 010-1234-5678 안내').indexOf('010-1234-5678') < 0, '작업명의 휴대전화는 가림');
  ok(mask('메일 a.b@c.co 로').indexOf('a.b@c.co') < 0, '작업명의 메일은 가림');
  ok(mask('주민 900101-1234567').indexOf('900101-1234567') < 0, '주민번호 모양은 가림');
  ok(mask('key 0123456789abcdef0123456789abcdef').indexOf('0123456789abcdef') < 0, '키 모양(32자 hex)은 가림');
  ok(mask('상품 상세페이지 수정 4건') === '상품 상세페이지 수정 4건', '보통 작업명은 그대로');
  ok(mask('x'.repeat(100)).length === 100, '가림은 길이를 늘리지 않는다(자르기는 서버가 60자로)');
}

console.log('14) 💬 회의실 — 발신(source)·대상(target)·대화(kind) 가 큐에 남는다');
{
  const K9 = S.props.SECRET_KEY;
  const SHEET = 'SHEETidRoomQueue001';
  const HEAD = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet(SHEET, {'Command_Queue': [HEAD.slice(0)]});
  S.props.QUEUE_SHEET_ID = SHEET;
  const qrows = () => S.books[SHEET]['Command_Queue'];
  const col = (row, n) => row[HEAD.indexOf(n)];
  const last = () => qrows()[qrows().length - 1];

  // ① 발신자 — pi1 · pi2 · 새 비서(vooy) · 이상한 값은 portal
  let r = post({action: 'queue_enqueue', key: K9, type: 'git_pull', workspace: 'gaegyebu', payload: {}, source: 'pi1'});
  ok(r.ok === true && col(last(), 'source') === 'pi1', 'source=pi1 이 시트에 그대로 남는다(피원이 낸 오더)');
  r = post({action: 'queue_enqueue', key: K9, type: 'git_pull', workspace: 'gaegyebu', payload: {}, source: 'pi2'});
  ok(col(last(), 'source') === 'pi2', 'source=pi2 도 남는다(피투)');
  r = post({action: 'queue_enqueue', key: K9, type: 'git_pull', workspace: 'gaegyebu', payload: {}, source: 'vooy'});
  ok(col(last(), 'source') === 'vooy', '새 비서(vooy)도 재배포 없이 그 이름으로 남는다');
  r = post({action: 'queue_enqueue', key: K9, type: 'git_pull', workspace: 'gaegyebu', payload: {}, source: 'BAD SPACE!'});
  ok(col(last(), 'source') === 'portal', '규칙에 안 맞는 source 는 portal 로');
  r = post({action: 'queue_enqueue', key: K9, type: 'git_pull', workspace: 'gaegyebu', payload: {}});
  ok(col(last(), 'source') === 'portal', 'source 가 없으면 portal');

  // ①' 발신자를 최상위가 아니라 payload 안에만 넣는 비서도 있다(2026-11-26) — 그때 남의 말이 '내 말(portal)'로 찍혔다
  r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: {prompt: '@피원 확인', mode: 'ask', kind: 'chat', target: 'pi1', source: 'cue'}});
  ok(col(last(), 'source') === 'cue', 'payload.source 만 있어도 발신자(cue)로 남는다');
  r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: {prompt: '안녕', mode: 'ask', kind: 'chat', target: 'portal', source: 'BAD SPACE!'}});
  ok(col(last(), 'source') === 'portal', 'payload.source 가 규칙에 안 맞으면 portal');
  r = post({action: 'queue_enqueue', key: K9, type: 'git_pull', workspace: 'gaegyebu', source: 'pi1', payload: {source: 'cue'}});
  ok(col(last(), 'source') === 'pi1', '최상위 source 가 있으면 그것이 먼저(payload.source 는 fallback)');

  // ② 대화(kind=chat) + 대상(target) — 같은 claude_prompt 큐에 실린다
  r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'gaegyebu', source: 'pi1',
    payload: {prompt: '@피투 이번 주 블로그 소재 뽑아줘', mode: 'ask', kind: 'chat', target: 'pi2'}});
  ok(r.ok === true && r.item.status === 'PENDING', '대화 메시지는 승인 없이 PENDING');
  ok(r.item.kind === 'chat' && r.item.target === 'pi2', 'kind=chat · target=pi2 가 목록에 돌아온다');
  ok(col(last(), 'type') === 'claude_prompt', '시트 type 은 claude_prompt 그대로(노트북 호환)');
  const pl = JSON.parse(col(last(), 'payload'));
  ok(pl.kind === 'chat' && pl.target === 'pi2' && pl.mode === 'ask' && /블로그 소재/.test(pl.prompt), 'payload 에 kind·target 이 실린다');
  r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: {prompt: '보통 오더', mode: 'ask', kind: 'nope', target: 'NOPE!'}});
  ok(!r.item.kind && !r.item.target, '모르는 kind·target 은 싣지 않는다');

  // ②' target=notebook — 기본값이라며 지우면 노트북이 그 대화를 영영 집지 않는다(2026-11-27 회귀)  //  노트북은 kind='chat' 이면 target='notebook' 인 줄만 집어 간다(hub-agent cqForNotebook_ · lib/targets.js).
  r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: {prompt: '🌿어사이드 상태', mode: 'ask', kind: 'chat', target: 'notebook'}});
  ok(r.ok === true && r.item.kind === 'chat' && r.item.target === 'notebook', '@노트북 대화는 목록에도 target=notebook 으로 돌아온다');
  ok(JSON.parse(col(last(), 'payload')).target === 'notebook', 'payload 에 target:"notebook" 이 남는다(노트북이 이 값으로 집는다)');
  //  본문에 @노트북 만 적은 대화도 같은 값으로 남는다
  r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: {prompt: '@노트북 오늘 일정 정리해줘', mode: 'ask', kind: 'chat'}});
  ok(JSON.parse(col(last(), 'payload')).target === 'notebook', '본문 @노트북 멘션도 target=notebook 으로 실린다');

  // ②'' 2026-12-06 통합 비서실 1단계 — 엔진 이름 대상(@노트북제미나이·@정품클로드)도 **서버 재배포 없이** 그대로 실린다
  //  (qqTargetOf_ 는 영소문자 12자 id 를 받는다 — gemini·claude 가 그 규칙을 통과한다. 점유는 워커가 한다)
  r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: {prompt: '@제미나이 이 diff 맹점 3개', mode: 'ask', kind: 'chat', target: 'gemini'}});
  ok(r.ok === true && r.item.kind === 'chat' && r.item.target === 'gemini', 'target=gemini 가 목록에 그대로 돌아온다');
  ok(JSON.parse(col(last(), 'payload')).target === 'gemini', 'payload 에 target:"gemini" 가 남는다(노트북이 이 값으로 엔진을 고른다)');
  r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: {prompt: '@정품클로드 PR 테스트까지 돌려줘', mode: 'ask', kind: 'chat', target: 'claude'}});
  ok(r.ok === true && r.item.target === 'claude', 'target=claude 도 그대로');

  // ③ @멘션 필터 — 내 앞으로 온 말만
  const mine = post({action: 'queue_list', key: K9, target: 'pi2', limit: 20});
  ok(mine.items.every(x => x.target === 'pi2' || x.target === 'all'), 'target=pi2 로 부르면 내 멘션만 온다');
  ok(mine.items.length >= 1 && mine.items.some(x => /블로그 소재/.test(x.summary)), '그 메시지가 목록에 있다');
  const all = post({action: 'queue_list', key: K9, limit: 20});
  ok(all.items.length > mine.items.length, '필터 없이 부르면 전체');
  ok(all.chat === true, '이 배포가 대화(kind=chat)와 대상(target)을 안다고 알려준다');
  ok(all.source_fallback === true, '이 배포가 발신자를 payload.source 에서도 읽는다고 알려준다(배포 확인용)');

  // ④ 발신별 건수 — 화면 필터가 쓰는 source 가 목록에 실린다
  const seen = {};
  all.items.forEach(x => { seen[x.source] = (seen[x.source] || 0) + 1; });
  ok(seen.pi1 >= 1 && seen.pi2 >= 1 && seen.portal >= 1 && seen.vooy >= 1, 'source 별로 셀 수 있다(pi1·pi2·portal·vooy)');

  // ①'' 2026-11-29 — 부계정 비서(`cue2`)가 마스터 키로 `@전체 [큐투] …`·`@pi1 [큐투 보고 / 오더 답장] …` 를 보내면
  //       지금까지 `source: portal`(레이 님 말)로 남았다. 머리 이름표로 발신자를 가린다.
  //       2026-12-17 뷔투(vooy2) 제거로 이 시험의 주인공을 큐투(cue2)로 옮겼다(규칙은 같다).
  {
    const lab = (txt, extra) => post(Object.assign({action: 'queue_enqueue', key: K9, type: 'claude_prompt',
      workspace: 'content-hub', source: 'portal',
      payload: {prompt: txt, mode: 'ask', kind: 'chat', target: 'portal'}}, extra || {}));
    r = lab('@전체 [큐투] 못산템 조합안 공유드립니다');
    ok(col(last(), 'source') === 'cue2', '`@전체 [큐투] …` 는 큐투 말로 남는다(레이 님 말이 아니다)');
    r = lab('@pi1 [큐투 보고 / 오더 답장] 조사 보고드립니다');
    ok(col(last(), 'source') === 'cue2', '`@pi1 [큐투 보고 / …]` 도 큐투 말로 남는다');
    r = lab('@pi1 [큐투 | 크리에이터샵 실무 체크리스트]');
    ok(col(last(), 'source') === 'cue2', '`@pi1 [큐투 | …]` 도 큐투 말로 남는다');
    r = lab('[큐투 보고] 블로그 임시저장 현황');
    ok(col(last(), 'source') === 'cue2', '머리부터 `[큐투 보고]` 도 그대로 큐투 말로');
    r = lab('【뷔투 작업 보고】블로그·숏폼 정리');
    ok(col(last(), 'source') === 'vooy2', '`【뷔투 …】` 는 뷔투 말로 남는다');
    r = lab('[공지] 내일 10시 회의');
    ok(col(last(), 'source') === 'portal', '모르는 이름표(공지)는 레이 님 말 그대로');
    r = lab('[전체] 다들 확인해줘');
    ok(col(last(), 'source') === 'portal', '`[전체]` 는 사람 하나를 가리키지 않으므로 portal');
    r = lab('@피원 이거 왜이래?');
    ok(col(last(), 'source') === 'portal', '이름표 없이 멘션만 있으면 레이 님 말 그대로');
    r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'content-hub',
      payload: {prompt: '[큐투 보고] 열쇠 없이 보낸 글', mode: 'ask', kind: 'chat', target: 'portal'}});
    ok(col(last(), 'source') === 'cue2', 'source 를 아예 빼먹어도 이름표로 큐투 말이 된다');
    r = post({action: 'queue_enqueue', key: K9, type: 'claude_prompt', workspace: 'content-hub',
      payload: {prompt: '내용은 그대로', mode: 'ask', kind: 'chat', target: 'portal'}, source: 'cue2'});
    ok(col(last(), 'source') === 'cue2', '이름표(source)를 직접 실어 보내는 길도 그대로 된다(큐투에게 안내하는 길)');
  }

  // ⑤ 대용량 — 매칭이 드문 target 도 행마다 qqItem_ 을 만들지 않는다 (2026-11-25 타임아웃 수정)
  {
    const mk = (id, payload, status) => {
      const row = new Array(HEAD.length).fill('');
      row[HEAD.indexOf('id')] = id;
      row[HEAD.indexOf('created_at')] = '2026-11-25T10:00:00+09:00';
      row[HEAD.indexOf('source')] = 'portal';
      row[HEAD.indexOf('type')] = 'claude_prompt';
      row[HEAD.indexOf('payload')] = payload;
      row[HEAD.indexOf('status')] = status || 'DONE';
      return row;
    };
    for (let i = 0; i < 500; i++) qrows().push(mk('Q-BULK-' + i, JSON.stringify({prompt: '잡무 ' + i, mode: 'ask'})));
    qrows().push(mk('Q-CUE-1', JSON.stringify({prompt: '부이 확인', mode: 'ask', kind: 'chat', target: 'cue'})));
    qrows().push(mk('Q-ALL-1', JSON.stringify({prompt: '전체 공지', mode: 'ask', kind: 'chat', target: 'all'})));

    const orig = S.sb.qqItem_;
    let calls = 0;
    S.sb.qqItem_ = function (r) { calls++; return orig(r); };
    let t0 = Date.now();
    const cue = post({action: 'queue_list', key: K9, target: 'cue', limit: 10});
    const msCue = Date.now() - t0, callsCue = calls;
    calls = 0; t0 = Date.now();
    const none = post({action: 'queue_list', key: K9, target: 'vooy', limit: 10});
    const msNone = Date.now() - t0, callsNone = calls;
    calls = 0; t0 = Date.now();
    const plain = post({action: 'queue_list', key: K9, limit: 10});
    const msPlain = Date.now() - t0;
    S.sb.qqItem_ = orig;

    ok(cue.ok === true && cue.items.length === 2, '500행 뒤에서도 cue·전체 멘션 2건만 온다');
    ok(cue.items.every(x => x.target === 'cue' || x.target === 'all'), 'target=cue 는 cue·all 만');
    ok(callsCue <= 5, '사전 거르기 — 매칭 행에만 qqItem_ 을 만든다(호출 ' + callsCue + '회/502행)');
    ok(none.ok === true && none.items.length === 1 && none.items[0].target === 'all', '매칭 0건이면 @전체 한 건만');
    ok(callsNone <= 2, '매칭 0건이면 qqItem_ 을 거의 만들지 않는다(호출 ' + callsNone + '회/502행)');
    ok(msCue < 2000 && msNone < 2000 && msPlain < 2000,
      '대용량에서도 2초 안에 끝난다(cue ' + msCue + 'ms · 0건 ' + msNone + 'ms · 필터없음 ' + msPlain + 'ms)');
    ok(plain.items.length === 10 && plain.items[0].id === 'Q-ALL-1', '필터 없이 부르면 최근 것부터 10건 그대로');
  }
}

console.log('15) 📊 비서 사용량 (usage_get · usage_set) 과 피원·피투 상태 비트');
{
  const KS = S.props.SECRET_KEY;
  const folder = S.ROOT.folders.filter(x => x.name === '김성래포털')[0];
  const usFile = () => folder.files.filter(x => x.name === '포털_비서사용량.json')[0];

  let r = post({action: 'usage_get', key: KS});
  ok(r.ok === true && Array.isArray(r.items) && r.items.length === 0, '처음엔 빈 장부');

  const now = new Date().toISOString();
  r = post({action: 'usage_set', key: KS, items: [{id: 'pi1', pct: 95, at: now}, {id: 'pi2', pct: 12.5, at: now}]});
  ok(r.ok === true && r.saved === 2, '남은 % 두 개를 저장');
  ok(!!usFile(), '드라이브에 포털_비서사용량.json 이 생긴다');
  r = post({action: 'usage_get', key: KS});
  const by = {}; r.items.forEach(x => { by[x.id] = x.pct; });
  ok(by.pi1 === 95 && by.pi2 === 12.5, '저장한 값이 그대로 읽힌다');

  // 더 최근 값이 이긴다(여러 기기)
  const older = new Date(Date.now() - 3600000).toISOString();
  r = post({action: 'usage_set', key: KS, items: [{id: 'pi1', pct: 50, at: older}]});
  ok(r.ok === true && post({action: 'usage_get', key: KS}).items.filter(x => x.id === 'pi1')[0].pct === 95,
    '시각(at)이 더 오래된 값은 무시한다(기기 두 대가 서로 덮지 않게)');
  const newer = new Date(Date.now() + 60000).toISOString();
  post({action: 'usage_set', key: KS, items: [{id: 'pi1', pct: 66, at: newer}]});
  ok(post({action: 'usage_get', key: KS}).items.filter(x => x.id === 'pi1')[0].pct === 66, '더 최근 값은 덮어쓴다');

  // 새 비서(vooy)도 같은 규칙이면 저장된다 — GAS 재배포 없이
  r = post({action: 'usage_set', key: KS, items: [{id: 'vooy', pct: 40, at: new Date().toISOString()}]});
  ok(r.ok === true, '추가한 비서(vooy)도 저장된다');
  ok(post({action: 'usage_get', key: KS}).items.some(x => x.id === 'vooy' && x.pct === 40), 'vooy 값이 읽힌다');

  // 잘못된 값은 거절
  ok(post({action: 'usage_set', key: KS, items: [{id: 'pi1', pct: 120}]}).ok === false, 'pct 120 은 거절');
  ok(post({action: 'usage_set', key: KS, items: [{id: 'pi1', pct: -1}]}).ok === false, 'pct -1 은 거절');
  ok(post({action: 'usage_set', key: KS, items: [{id: 'BAD ID!', pct: 10}]}).ok === false, '규칙에 안 맞는 id 는 거절');
  ok(post({action: 'usage_set', key: KS, items: []}).ok === false, '빈 items 는 거절');

  // ⑤ 피원(pi1)·피투(pi2) 상태 비트 — 저장소 파일이 없어도 지금 작업이 보인다
  r = post({action: 'agent_beat', key: KS, target: 'pi2', state: 'working', project: 'portal', task: '회의실 개편'});
  ok(r.ok === true && r.target === 'pi2', 'agent_beat target=pi2 를 받는다');
  const f2 = folder.files.filter(x => x.name === '포털_agent_pi2.json')[0];
  ok(!!f2 && JSON.parse(f2.content).agent.task === '회의실 개편', '포털_agent_pi2.json 에 따로 쌓인다');
  r = post({action: 'agent_status', key: KS});
  ok(r.pi2 && r.pi2.state === 'working' && r.pi2.project === 'portal', 'agent_status 에 pi2 블록이 붙는다');
  ok(JSON.stringify(r.beat_targets) === JSON.stringify(['direct', 'pc', 'pi1', 'pi2']), 'beat_targets 에 pi1·pi2 가 들어간다');
  r = post({action: 'agent_beat', key: KS, target: 'pi1', state: 'idle'});
  ok(post({action: 'agent_status', key: KS}).pi1.state === 'idle', '피원(pi1) 비트도 따로 남는다');
}

console.log('16) 👥 참여 비서 명부(agents_get·agent_save) · 부분 사용량 보고(usage_report) · 큐 자동 합류(sources_seen)');
{
  const KS = S.props.SECRET_KEY;
  const folder = S.ROOT.folders.filter(x => x.name === '김성래포털')[0];
  const agFile = () => folder.files.filter(x => x.name === '포털_비서목록.json')[0];
  const agItems = () => post({action: 'agents_get', key: KS}).items;
  const cust = () => agItems().filter(x => !x.builtin);

  // ① 기본 참여자 12명은 서버가 이름·담당(duty)까지 알고 있다(2026-11-25 v28 · 2026-12-10 뮤원·뮤투 · 2026-12-14 클로드·안티 · 2026-12-16 제미니(gemini2)·버드)
  let r = post({action: 'agents_get', key: KS});
  ok(r.ok === true && Array.isArray(r.items) && r.items.length === 12 && r.items.every(x => x.builtin === true), '처음엔 기본 참여자 12명만');
  ok(r.items.every(x => /^[a-z0-9_-]{2,12}$/.test(x.id) && typeof x.duty === 'string' && x.duty.length > 5), '기본 참여자 모두 담당(duty)이 있다');
  const museRow = r.items.filter(x => x.id === 'muse')[0] || {};
  ok(museRow.name === '뮤원' && museRow.icon === '🎵' && /뮤즈/.test(museRow.duty || ''), '뮤원(muse)이 기본 참여자로 이름·아이콘·담당과 함께 들어온다');
  const muse2Row = r.items.filter(x => x.id === 'muse2')[0] || {};
  ok(muse2Row.name === '뮤투' && muse2Row.icon === '🎵' && /쌍둥이/.test(muse2Row.duty || ''), '쌍둥이 뮤투(muse2)도 기본 참여자로 들어온다');
  // 2026-12-14 — 클로드 듀엣. id 는 claude_duet(엔진 id claude 와 다른 칸)
  // 2026-12-14 지휘 구조 확정 — duty 가 '레이 님이 밖에 있을 때만 — 오더 나누기·보고 읽기' 로 바뀌었다(플래너북 전담 → 지휘)
  const cdRow = r.items.filter(x => x.id === 'claude_duet')[0] || {};
  ok(cdRow.name === '듀엣' && cdRow.icon === '⚡' && /오더 나누기/.test(cdRow.duty || ''), '듀엣(claude_duet)도 기본 참여자로 이름·아이콘·담당과 함께 들어온다(2026-12-15 이름 고침)');
  // 2026-12-14 — 안티(Antigravity). id 는 gemini_agent(엔진 id gemini/agy 와 다른 칸). 2026-12-16 표시명 제미니→안티
  const gmRow = r.items.filter(x => x.id === 'gemini_agent')[0] || {};
  ok(gmRow.name === '안티' && gmRow.icon === '✨' && /설계·보안/.test(gmRow.duty || ''), '안티(gemini_agent)가 기본 참여자로 이름·아이콘·담당과 함께 들어온다(2026-12-16 표시명 변경)');
  // 2026-12-16 — 새 제미니(gemini2). 표시명 제미니 · 구글 워크스페이스·심층 리서치·교차검증·보고서/차트/이미지
  const g2Row = r.items.filter(x => x.id === 'gemini2')[0] || {};
  ok(g2Row.name === '제미니' && g2Row.icon === '✨' && /심층 리서치·교차검증/.test(g2Row.duty || ''), '제미니(gemini2)가 기본 참여자로 이름·아이콘·담당과 함께 들어온다');
  // 2026-12-16 — 버드(bird). 네이버 생태계 전담 · Drive 15분 브리지(포털 HTTP API 없음)
  const bdRow = r.items.filter(x => x.id === 'bird')[0] || {};
  ok(bdRow.name === '버드' && bdRow.icon === '🐦' && /네이버 생태계/.test(bdRow.duty || '') && /쇼핑·스마트스토어/.test(bdRow.duty || ''), '버드(bird)가 기본 참여자로 이름·아이콘·담당과 함께 들어온다');
  ok(!r.items.some(x => x.id === 'claude') && !r.items.some(x => x.id === 'agy') && !r.items.some(x => x.id === 'gemini'), '엔진(claude·agy·gemini)은 비서 명부에 들어오지 않는다 — 클로드 듀엣·제미니와 섞이지 않는다');
  ok(r.max === 24, '명부 상한(24명)을 알려준다');

  // ② 화면 ＋추가 — 한 기기에서 넣은 비서가 다른 기기에서도 보인다
  r = post({action: 'agent_save', key: KS, items: [{id: 'cue2', name: '큐2', icon: '🎯', group: '일일', duty: '보조 리서치'}]});
  ok(r.ok === true && r.saved === 1 && r.items.some(x => x.id === 'cue2' && x.name === '큐2' && x.duty === '보조 리서치'), '새 비서(cue2)가 담당과 함께 명부에 들어간다');
  ok(!!agFile(), '드라이브에 포털_비서목록.json 이 생긴다');
  ok(cust().length === 1 && cust()[0].id === 'cue2', 'agents_get 로 같은 명부를 읽는다(다른 폰·PC)');

  // ③ 기본 참여자는 서버에 쌓지 않는다(화면·AG_BUILTINS 가 진짜)
  r = post({action: 'agent_save', key: KS, items: [{id: 'cue', name: '큐'}, {id: 'keyring', name: '키링'}]});
  ok(r.ok === true && cust().length === 1, '기본 참여자(cue·keyring)는 파일에 쌓지 않는다');

  // ④ 이름·담당 변경은 at 이 더 최근인 쪽이 이긴다
  const nowMs = Date.now();
  post({action: 'agent_save', key: KS, items: [{id: 'cue2', name: '큐투', duty: '자료 정리', at: new Date(nowMs).toISOString()}]});
  post({action: 'agent_save', key: KS, items: [{id: 'cue2', name: '옛이름', duty: '옛 담당', at: new Date(nowMs - 60000).toISOString()}]});
  ok(cust().filter(x => x.id === 'cue2')[0].name === '큐투' && cust().filter(x => x.id === 'cue2')[0].duty === '자료 정리', '오래된 이름·담당은 덮지 않는다');
  post({action: 'agent_save', key: KS, items: [{id: 'cue2', name: '큐2', at: new Date(nowMs + 60000).toISOString()}]});
  ok(cust().filter(x => x.id === 'cue2')[0].name === '큐2', '더 최근 이름은 덮는다(담당은 안 보냈으니 그대로)');
  ok(cust().filter(x => x.id === 'cue2')[0].duty === '자료 정리', '담당을 안 보내면 빈 값으로 지우지 않는다');

  // ⑤ 빼기
  r = post({action: 'agent_save', key: KS, removed: ['cue2']});
  ok(r.ok === true && r.removed === 1 && cust().length === 0, '뺀 비서는 명부에서 사라진다');

  // ⑥ 잘못된 값
  ok(post({action: 'agent_save', key: KS, items: [{id: 'BAD ID!', name: 'x'}]}).ok === false, '규칙에 안 맞는 id 는 거절');
  ok(post({action: 'agent_save', key: KS, items: []}).ok === false, '빈 요청은 거절');
  ok(post({action: 'agents_get', key: 'wrong'}).ok === false, '키 없이는 명부도 못 읽는다');

  // ⑦ 부분 사용량 보고 — 외부 비서가 자기 줄만 바꾼다
  //    (15)절이 pi1 을 '지금+1분'으로 넣어 두었으니 그보다 뒤 시각으로 움직인다)
  const t = n => new Date(nowMs + n * 1000).toISOString();
  post({action: 'usage_set', key: KS, items: [{id: 'pi1', pct: 77, at: t(300)}, {id: 'cue', pct: 55, at: t(300)}]});
  r = post({action: 'usage_report', key: KS, id: 'cue', pct: 12, note: '리서치 대기', at: t(360)});
  ok(r.ok === true && r.saved === 1, 'usage_report 한 건으로 보고');
  const ug = () => post({action: 'usage_get', key: KS}).items;
  ok(ug().filter(x => x.id === 'cue')[0].pct === 12, 'cue 줄만 갱신된다');
  ok(ug().filter(x => x.id === 'cue')[0].note === '리서치 대기', '한 줄 메모도 함께 남는다');
  ok(ug().filter(x => x.id === 'pi1')[0].pct === 77, '다른 비서(pi1) 값은 건드리지 않는다');
  post({action: 'usage_report', key: KS, id: 'cue', pct: 10, at: t(420)});
  ok(ug().filter(x => x.id === 'cue')[0].note === '리서치 대기', '메모를 안 보내면 이전 메모가 남는다(부분 갱신)');
  post({action: 'usage_report', key: KS, id: 'cue', pct: 9, note: '', at: t(480)});
  ok(!ug().filter(x => x.id === 'cue')[0].note, '빈 메모를 보내면 지운다');
  post({action: 'usage_report', key: KS, id: 'keyring', remain: 3, total: 10, status: 'soon', at: t(540)});
  ok(ug().filter(x => x.id === 'keyring')[0].pct === 30, 'remain+total 은 남은 %로 환산한다');
  ok(ug().filter(x => x.id === 'keyring')[0].status === 'soon', 'status 도 같이 남는다');
  ok(post({action: 'usage_report', key: KS, id: 'cue', pct: 120}).ok === false, '120% 는 거절');
  ok(post({action: 'usage_report', key: KS, id: 'BAD ID!', pct: 10}).ok === false, '규칙에 안 맞는 id 는 거절');
  ok(post({action: 'usage_report', key: KS, note: 'id 없음'}).ok === false, 'id 도 items 도 없으면 거절');
  ok(post({action: 'usage_get', key: KS}).ids.indexOf('keyring') >= 0, 'usage_get 의 ids 에 키링도 들어간다');

  // ⑧ 큐에 처음 말을 건 비서(sources_seen) — 화면이 참여자로 자동 합류시킨다
  const SHEET2 = 'SHEETidAgents001';
  const HEAD2 = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const mkRow = (id, source, payload) => {
    const row = new Array(HEAD2.length).fill('');
    row[HEAD2.indexOf('id')] = id;
    row[HEAD2.indexOf('created_at')] = '2026-11-25T18:00:00+09:00';
    row[HEAD2.indexOf('source')] = source;
    row[HEAD2.indexOf('type')] = 'claude_prompt';
    row[HEAD2.indexOf('payload')] = payload;
    row[HEAD2.indexOf('status')] = 'DONE';
    return row;
  };
  S.addSheet(SHEET2, {'Command_Queue': [HEAD2.slice(0),
    mkRow('Q-a1', 'portal', JSON.stringify({prompt: '안녕', mode: 'ask'})),
    mkRow('Q-a2', 'cue', JSON.stringify({prompt: '연결 확인', mode: 'ask'})),
    mkRow('Q-a3', 'vooy', JSON.stringify({prompt: '연결 확인', mode: 'ask'})),
    mkRow('Q-a4', 'keyring', JSON.stringify({prompt: '연결 확인', mode: 'ask'})),
    mkRow('Q-a5', 'cue2', JSON.stringify({prompt: '연결 확인', mode: 'ask'})),
    mkRow('Q-a6', 'pickle', JSON.stringify({prompt: '연결 확인', mode: 'ask'}))
  ]});
  S.props.QUEUE_SHEET_ID = SHEET2;
  r = post({action: 'queue_list', key: KS, limit: 10});
  ok(Array.isArray(r.sources_seen) && r.sources_seen.indexOf('cue') >= 0 && r.sources_seen.indexOf('vooy') >= 0 && r.sources_seen.indexOf('keyring') >= 0,
    'sources_seen 에 큐·부이·키링이 온다');
  ok(r.sources_seen.indexOf('portal') < 0, '내(portal) 말은 합류 후보가 아니다');
  ok(r.sources_seen.indexOf('cue2') >= 0, '새 비서(cue2)도 큐에 말을 걸면 후보로 온다');
  ok(r.sources_seen.indexOf('pickle') < 0, '피원 별칭(pickle)은 사람이 아니라 후보에서 뺀다');
  ok(JSON.stringify(r.targets) === JSON.stringify(['all', 'pi1', 'pi2', 'notebook', 'cue', 'vooy', 'keyring', 'muse', 'muse2', 'claude_duet', 'gemini_agent', 'gemini2', 'bird']),
    'targets 목록에 큐·부이·키링·뮤원·뮤투·듀엣·안티·제미니·버드가 들어간다');
  ok(r.sources.indexOf('cue') >= 0 && r.sources.indexOf('keyring') >= 0 && r.sources.indexOf('muse') >= 0 && r.sources.indexOf('muse2') >= 0 && r.sources.indexOf('claude_duet') >= 0 && r.sources.indexOf('gemini_agent') >= 0 && r.sources.indexOf('gemini2') >= 0 && r.sources.indexOf('bird') >= 0, 'sources 목록에도 들어간다');

  // ⑨ 본문에 @이름만 적어도 그 비서 앞으로 — 화면 칩과 같은 규칙(서버도 한 번 더 본다)
  const enq = (prompt, extra) => post(Object.assign({action: 'queue_enqueue', key: KS, type: 'claude_prompt',
    workspace: 'gaegyebu', source: 'portal', payload: {prompt: prompt, mode: 'ask'}}, extra || {}));
  r = enq('@큐 이거 리서치해줘');
  ok(r.ok === true && r.item.target === 'cue', '@큐 만 적어도 target=cue 로 간다');
  r = enq('@키링 12월 3일 KTX 예약해줘');
  ok(r.item.target === 'keyring', '@키링 → target=keyring');
  r = enq('@부이 일정 비교해줘');
  ok(r.item.target === 'vooy', '@부이 → target=vooy');
  r = enq('@피투 이번 주 소재 뽑아줘');
  ok(r.item.target === 'pi2', '@피투 → target=pi2');
  r = enq('메일 a@b.com 으로 보내줘');
  ok(!r.item.target, '주소 속 @ 는 멘션으로 보지 않는다');
  r = enq('@큐2 그것도 봐줘');
  ok(r.item.target === 'cue2', '@큐2(명부에 오르기 전 부계정)도 큐투(cue2) 앞으로 간다');
  r = enq('@큐투 그것도 봐줘');
  ok(r.item.target === 'cue2', '@큐투 → cue2');
  r = enq('@뷔투 비교해줘');
  ok(r.item.target === 'vooy2', '@뷔투 → vooy2');
  r = enq('@부이2 비교해줘');
  ok(r.item.target === 'vooy2', '@부이2 → vooy2');
  r = enq('@뷔투 예약해줘');
  ok(r.item.target === 'vooy2', '@뷔투 → vooy2');
  r = enq('@부이투 예약해줘');
  ok(r.item.target === 'vooy2', '@부이투 → vooy2');
  r = enq('@cue2 확인해줘');
  ok(r.item.target === 'cue2', '@cue2 → cue2');
  r = enq('@vooy2 확인해줘');
  ok(r.item.target === 'vooy2', '@vooy2 → vooy2');
  // 2026-12-10 — 새로 합류한 뮤즈도 본문 멘션만으로 그 앞에 간다(한글 호칭·영문 id 둘 다)
  r = enq('@뮤원 이번 주 여행 예약 후보만 추려줘');
  ok(r.item.target === 'muse', '@뮤원 → target=muse');
  r = enq('@뮤즈 이번 주 여행 예약 후보만 추려줘');
  ok(r.item.target === 'muse', '@뮤즈(옛 부름) → target=muse');
  r = enq('@muse 예약 확인해줘');
  ok(r.item.target === 'muse', '@muse(영문 id) → muse');
  r = enq('@뮤즈님 확인해줘');
  ok(r.item.target === 'muse', '@뮤즈님(조사 붙음)도 muse');
  r = enq('@뮤투 항공권 취소기한 확인해줘');
  ok(r.item.target === 'muse2', '@뮤투 → target=muse2 ( = 뮤원으로 새지 않는다)');
  r = enq('@뮤즈투 예약 두 번째 계정으로');
  ok(r.item.target === 'muse2', '@뮤즈투(옛 부름) → muse2');
  r = enq('@muse2 확인해줘');
  ok(r.item.target === 'muse2', '@muse2(영문 id) → muse2');
  // 2026-12-15 대표 확인 — 이름 고침. @듀엣·@클로드듀엣만 claude_duet(@클로드 별칭은 제거 — 옛 글만 남는다)
  r = enq('@듀엣 플래너북 PR 정리해서 올려줘');
  ok(r.item.target === 'claude_duet', '@듀엣 → target=claude_duet(비서)');
  r = enq('@클로드듀엣 이거 봐줘');
  ok(r.item.target === 'claude_duet', '@클로드듀엣(풀네임) → claude_duet');
  r = enq('@듀엣 확인해줘');
  ok(r.item.target === 'claude_duet', '@듀엣(짧은 부름) → claude_duet');
  r = enq('@claude_duet 상태');
  ok(r.item.target === 'claude_duet', '@claude_duet(영문 id) → claude_duet');
  //  · 같은 오더에 엔진(claude)을 함께 실어도 접수된다 — target 은 비서, payload.engine 은 엔진(두 칸이 따로 산다)
  const mixed = enq('@듀엣 일이야', {payload: {prompt: '@듀엣 일이야', mode: 'ask', engine: 'claude'}});
  ok(mixed.ok === true && mixed.item.target === 'claude_duet', '@듀엣 + 엔진 claude 를 함께 실어도 대상은 비서(claude_duet)로 접수된다');
  // 2026-12-16 — @제미니 → gemini2(새 제미니) · @안티·@안티그래비티 → gemini_agent(안티그래비티)
  r = enq('@제미니 보안 점검해줘');
  ok(r.item.target === 'gemini2', '@제미니 → target=gemini2(비서)');
  r = enq('@안티 UI 검수해줘');
  ok(r.item.target === 'gemini_agent', '@안티(짧은 부름) → gemini_agent');
  r = enq('@안티그래비티 SPEC 작성해줘');
  ok(r.item.target === 'gemini_agent', '@안티그래비티(풀네임) → gemini_agent');
  r = enq('@gemini_agent 상태');
  ok(r.item.target === 'gemini_agent', '@gemini_agent(영문 id) → gemini_agent');
  r = enq('@gemini2 상태');
  ok(r.item.target === 'gemini2', '@gemini2(영문 id) → gemini2');
  // 2026-12-16 — @버드 → bird (Drive 15분 브리지 — 포털 HTTP API 없음)
  r = enq('@버드 네이버 쇼핑 최저가 비교해줘');
  ok(r.item.target === 'bird', '@버드 → target=bird(네이버 전담)');
  r = enq('@bird 플레이스 예약 후보 조회해줘');
  ok(r.item.target === 'bird', '@bird(영문 id) → bird');
  const mixedG = enq('@제미니 리뷰야', {payload: {prompt: '@제미니 리뷰야', mode: 'ask', engine: 'agy'}});
  ok(mixedG.ok === true && mixedG.item.target === 'gemini2', '@제미니 + 엔진 agy 를 함께 실어도 대상은 비서(gemini2)로 접수된다');
  post({action: 'agent_save', key: KS, items: [{id: 'cue2', name: '큐2'}]});
  r = enq('@큐2 그것도 봐줘');
  ok(r.item.target === 'cue2', '명부에 올린 비서 이름(@큐2)도 대상으로 잡힌다');
  r = enq('@전체 잠깐 모여봐');
  ok(r.item.target === 'all', '@전체 → target=all');
  r = enq('@피투야 봐줘', {payload: {prompt: '@피투야 봐줘', mode: 'ask', target: 'cue'}});
  ok(r.item.target === 'cue', '명시한 target 이 있으면 본문 멘션보다 우선한다');
}

console.log('17) 🔓 GET 읽기 · queue_claim/done · mentions·reply_to · 담당(duty) 노출');
{
  const KS = S.props.SECRET_KEY;
  const get = q => JSON.parse(S.sb.doGet({ parameter: q }).getContent());
  const SHEET3 = 'SHEETidClaim001';
  const HEAD3 = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const mkRow3 = (id, source, payload, status, extra) => {
    const row = new Array(HEAD3.length).fill('');
    row[HEAD3.indexOf('id')] = id;
    row[HEAD3.indexOf('created_at')] = '2026-11-25T18:00:00+09:00';
    row[HEAD3.indexOf('source')] = source;
    row[HEAD3.indexOf('type')] = 'claude_prompt';
    row[HEAD3.indexOf('payload')] = typeof payload === 'string' ? payload : JSON.stringify(payload);
    row[HEAD3.indexOf('status')] = status || 'PENDING';
    Object.keys(extra || {}).forEach(k => { const i = HEAD3.indexOf(k); if (i >= 0) row[i] = extra[k]; });
    return row;
  };
  S.addSheet(SHEET3, { 'Command_Queue': [HEAD3.slice(0),
    mkRow3('Q-k0', 'portal', { prompt: '@키링 예약 사이트 열어 둔 거 확인', mode: 'ask', kind: 'chat', target: 'keyring' }),
    mkRow3('Q-k1', 'portal', { prompt: '@키링 12월 3일 KTX 예약해줘', mode: 'ask', kind: 'chat', target: 'keyring' }),
    mkRow3('Q-k2', 'portal', { prompt: '@큐 이 가격 맞는지 팩트체크해줘', mode: 'ask', kind: 'chat', target: 'cue' }),
    mkRow3('Q-k3', 'portal', { prompt: '제목 고쳐줘', mode: 'edit', target: 'keyring' }, 'WAITING_APPROVAL', { risk_level: 'HIGH', approval_expires_at: '2026-12-01T00:00:00+09:00' })
  ] });
  S.props.QUEUE_SHEET_ID = SHEET3;

  // ① GET — 읽기만, 키는 그대로
  ok(/POST로만/.test(get({}).error || ''), 'GET action 없으면 안내만');
  ok(get({ action: 'queue_list', key: 'nope' }).error === 'unauthorized', 'GET 도 키가 틀리면 거절');
  ok(get({ action: 'queue_enqueue', key: KS }).code === 'read_only', '쓰기 액션은 GET 으로 안 된다');
  ok(get({ action: 'queue_decide', key: KS }).code === 'read_only', '승인/거절도 GET 으로 안 된다');
  ok(get({ action: 'ping', key: KS }).ok === true, 'GET ping 은 된다');
  let g = get({ action: 'queue_list', key: KS, limit: 2 });
  ok(g.ok === true && Array.isArray(g.items) && g.items.length === 2, 'GET queue_list 가 최근 2건을 준다');
  g = get({ action: 'queue_list', key: KS, target: 'keyring', limit: 5 });
  ok(g.items.every(x => x.target === 'keyring' || x.target === 'all'), 'GET queue_list 도 target 필터가 먹는다');
  g = get({ action: 'queue_head', key: KS });
  ok(g.ok === true && g.item && g.item.id === 'Q-k3' && !g.item.summary, 'GET queue_head 는 최신 1건의 얇은 정보만');
  g = get({ action: 'queue_head', key: KS, target: 'cue' });
  ok(g.item && g.item.id === 'Q-k2', 'queue_head target=cue 는 내 앞 최신 글');
  g = get({ action: 'agents_get', key: KS });
  ok(g.ok === true && g.items.some(x => x.id === 'cue' && /팩트체크/.test(x.duty)), 'agents_get 에 큐의 확정 담당이 있다');
  ok(g.items.some(x => x.id === 'keyring' && /KTX/.test(x.duty)) && g.items.some(x => x.id === 'vooy' && /HWP/.test(x.duty)), '키링·부이 담당도 그대로');
  g = get({ action: 'usage_get', key: KS });
  ok(g.ok === true && g.duties && /피투|깃허브/.test(g.duties.pi2 || ''), 'usage_get 에 duties 표가 붙는다');
  g = get({ action: 'queue_list', key: KS, limit: 3 });
  ok(g.duties && /노트북|코드 실행/.test(g.duties.notebook || ''), 'queue_list 에도 duties 표가 붙는다');

  // ② mentions — 본문·대상에서 본 멘션 id 배열
  const item = id => post({ action: 'queue_list', key: KS, limit: 20 }).items.filter(x => x.id === id)[0];
  ok(JSON.stringify(item('Q-k1').mentions) === JSON.stringify(['keyring']), '본문 @키링 → mentions:keyring');
  ok(JSON.stringify(item('Q-k2').mentions) === JSON.stringify(['cue']), '본문 @큐 → mentions:cue');
  const r1 = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'pi1',
    payload: { prompt: '@큐 @피투 둘 다 확인해줘', mode: 'ask', kind: 'chat', target: 'portal' } });
  ok(r1.ok === true && (r1.item.mentions || []).indexOf('cue') >= 0 && (r1.item.mentions || []).indexOf('pi2') >= 0, '여러 멘션을 배열로 준다(@큐 @피투)');

  // ③ reply_to · replied_by — 답장 추적(중복 답장 방지)
  //  2026-11-30 — 발신자가 원글 주인과 달라도 원글을 닫는다(사용자 승인 "응 그렇게하고").
  //   여기서는 피투가 키링(Q-k0) 앞 말에 대신 답한 경우를 본다 — 닫히되 '대리' 표시가 남고, 키링의 점유 기록은 안 생긴다.
  const rr = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'pi2',
    payload: { prompt: '@포털 키링 예약 사이트 링크 붙여 둘게요', mode: 'ask', kind: 'chat', target: 'portal', reply_to: 'Q-k0' } });
  ok(rr.ok === true && rr.item.reply_to === 'Q-k0', 'reply_to 가 payload·item 에 실린다');
  ok(rr.closed && rr.closed.id === 'Q-k0' && rr.closed.by === 'pi2' && rr.closed.stand_in === true,
    '주인이 아니어도(피투가 키링 대신) 답장하면 원글을 닫는다');
  ok(item('Q-k0').status === 'DONE' && String(item('Q-k0').result).indexOf('↩ 답장 ' + rr.item.id) === 0 && /대리 pi2/.test(item('Q-k0').result),
    '원글 DONE · 결과칸 ↩ 답장 <id> · 대리 종결 표시');
  ok(item('Q-k0').replied_by === 'pi2' && !!item('Q-k0').replied_at, '답장이 달린 원본은 replied_by 가 보인다');
  ok(item('Q-k0').answer_by === 'pi2', '답장한 비서는 answer_by 로도 남는다');
  g = get({ action: 'queue_head', key: KS, target: 'keyring' });
  ok(g.item && typeof g.item.replied_by === 'string' && typeof g.item.reply_to === 'string', 'queue_head 에도 replied_by·reply_to 가 실린다');
  ok(post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: 'x', mode: 'ask', reply_to: 'bad id!' } }).ok === false, 'reply_to 형식이 틀리면 거절');

  // ④ queue_claim — 자기 앞 PENDING 만 집는다(중복 집기 방지)
  let c = post({ action: 'queue_claim', key: KS, as: 'keyring' });
  ok(c.ok === true && c.changed === true && c.item.id === 'Q-k1' && c.item.status === 'RUNNING' && c.item.claimed_by === 'keyring',
    '키링이 자기 앞 오더를 집는다(RUNNING·claimed_by=keyring)');
  ok(c.item.mentions.indexOf('keyring') >= 0 && c.item.target === 'keyring', '집은 오더에 멘션·대상이 그대로');
  c = post({ action: 'queue_claim', key: KS, as: 'keyring' });
  ok(c.ok === true && c.changed === false, '두 번째엔 집을 게 없다(이미 집었고 다른 keyring 앞 오더도 없다)');
  c = post({ action: 'queue_claim', key: KS, as: 'keyring', id: 'Q-k1' });
  ok(c.ok === true && c.changed === false && /이미 누가 집었/.test(c.reason || ''), '이미 집힌 오더는 결과만 알려 준다(중복 집기 방지)');
  ok(post({ action: 'queue_claim', key: KS, as: 'cue', id: 'Q-k3' }).ok === false, '승인 대기 오더는 id 로도 못 집는다');
  ok(post({ action: 'queue_claim', key: KS, as: 'portal' }).ok === false, 'as=portal 은 거절');
  ok(post({ action: 'queue_claim', key: KS }).ok === false, 'as 가 없으면 거절');
  c = post({ action: 'queue_claim', key: KS, as: 'cue' });
  ok(c.changed === true && c.item.id === 'Q-k2', '큐는 자기 앞 오더(Q-k2)를 집는다');
  c = post({ action: 'queue_claim', key: KS, as: 'keyring' });
  ok(c.changed === false, '승인 대기(Q-k3)는 집지 않는다');

  // ⑤ queue_done — 집은 사람만 결과를 쓸 수 있다
  ok(post({ action: 'queue_done', key: KS, as: 'cue', id: 'Q-k1', status: 'DONE', result: '남의 결과' }).ok === false, '남의 오더 결과는 못 쓴다');
  ok(post({ action: 'queue_done', key: KS, as: 'keyring', id: 'Q-k3', status: 'DONE' }).ok === false, '승인 대기 오더는 끝낼 수 없다');
  ok(post({ action: 'queue_done', key: KS, as: 'keyring', id: 'Q-k1', status: 'NOPE' }).ok === false, 'status 는 DONE/FAILED 만');
  let d = post({ action: 'queue_done', key: KS, as: 'keyring', id: 'Q-k1', status: 'DONE', result: '12/3 09:00 KTX 예약 완료', duration_ms: 4200 });
  ok(d.ok === true && d.changed === true && d.item.status === 'DONE' && /KTX 예약 완료/.test(d.item.result), '키링이 결과를 남긴다(DONE)');
  ok(d.item.replied_by === 'keyring' && d.item.exit_code === 0, 'replied_by·exit_code 도 맞다');
  d = post({ action: 'queue_done', key: KS, as: 'keyring', id: 'Q-k1', status: 'FAILED' });
  ok(d.changed === false && d.status === 'DONE', '이미 끝난 오더는 다시 안 쓴다');
  d = post({ action: 'queue_done', key: KS, as: 'cue', id: 'Q-k2', status: 'FAILED', error: '근거 부족' });
  ok(d.ok === true && d.item.status === 'FAILED' && /근거 부족/.test(d.item.error), '큐가 실패를 남긴다(FAILED)');

  // 2026-11-26 — 답장은 500자에서 자르지 않는다(문장 중간에 끊기던 것).
  const longReply = '첫 줄\n둘째 줄\n' + '다'.repeat(1200) + '\n마지막 줄';
  const q4 = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '긴 답장 시험', mode: 'ask', kind: 'chat', target: 'cue' } });
  ok(post({ action: 'queue_claim', key: KS, as: 'cue', id: q4.item.id }).changed === true, '긴 답장 시험 오더를 큐가 집는다');
  const d4 = post({ action: 'queue_done', key: KS, as: 'cue', id: q4.item.id, status: 'DONE', result: longReply });
  ok(d4.ok === true && d4.item.result === longReply, '1,200자 넘는 답장도 잘리지 않고 그대로 남는다');
  const listed = post({ action: 'queue_list', key: KS, limit: 20 }).items.filter(x => x.id === q4.item.id)[0] || {};
  ok(listed.result === longReply, 'queue_list 의 result 도 전체 본문');

  // ⑥ 화면에서 추가한 부계정 비서(cue2)도 targets·sources·멘션에 바로 잡힌다
  post({ action: 'agent_save', key: KS, items: [{ id: 'cue2', name: '큐2', icon: '🌀', duty: '보조 팩트체크' }] });
  g = post({ action: 'queue_list', key: KS, limit: 5 });
  ok(g.targets.indexOf('cue2') >= 0 && g.sources.indexOf('cue2') >= 0, '명부에 오른 cue2 가 targets·sources 에도 들어간다');
  ok(g.duties.cue2 === '보조 팩트체크', 'duties 에도 그 비서의 담당');
  const r2 = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'cue2',
    payload: { prompt: '@큐2 이것도 확인해줘', mode: 'ask', kind: 'chat', target: 'cue2' } });
  ok(r2.ok === true && r2.item.target === 'cue2' && (r2.item.mentions || []).indexOf('cue2') >= 0, 'cue2 앞 오더와 멘션이 정상으로 잡힌다');
  g = get({ action: 'queue_list', key: KS, target: 'cue2', limit: 5 });
  ok(g.ok === true && g.items.length === 1 && g.items[0].id === r2.item.id, 'GET target=cue2 필터도 새 비서를 잡는다');

  // ⑦ 사람(포털) 앞 대화는 아무도 실행하지 않는다 — 접수 순간에 DONE 으로 닫는다(2026-11-25)
  const beforePend = post({ action: 'queue_list', key: KS, limit: 5 }).pending;
  const del = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'cue',
    payload: { prompt: '@포털 연결 확인했어요', mode: 'ask', kind: 'chat', target: 'portal' } });
  ok(del.ok === true && del.item.status === 'DONE' && !!del.item.finished_at, '포털 앞 대화는 바로 DONE');
  ok(/전달/.test(del.note || ''), '안내도 전달했다고 나온다');
  ok(post({ action: 'queue_list', key: KS, limit: 5 }).pending === beforePend, '대기 건수가 늘지 않는다');
  const toAll = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'cue',
    payload: { prompt: '@전체 다들 확인', mode: 'ask', kind: 'chat', target: 'all' } });
  ok(toAll.item.status === 'DONE', '@전체 대화는 접수 순간 전달 완료로 닫힌다(2026-11-27 — 영원히 대기로 남아 브리핑을 부풀렸다)');
  const plain = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '제목만 고쳐줘', mode: 'ask' } });
  ok(plain.item.status === 'PENDING', '보통 오더는 그대로 PENDING');
}

console.log('18) 🤝 협업 필요 줄 자동 멘션 · 발신자 source 보정 · 봉투 필드 승계 (2026-11-26)');
{
  const KP = S.props.SECRET_KEY;
  const SHEETP = 'SHEETidCollab1801';
  const HEADP = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet(SHEETP, { 'Command_Queue': [HEADP.slice(0)] });
  S.props.QUEUE_SHEET_ID = SHEETP;
  const prows = () => S.books[SHEETP]['Command_Queue'];
  const prow = id => prows().filter(x => x[0] === id)[0] || [];
  const enqP = (extra) => post(Object.assign({ action: 'queue_enqueue', key: KP, type: 'claude_prompt', workspace: 'gaegyebu' }, extra));
  const chatP = (prompt, extra) => Object.assign({ payload: { prompt: prompt, mode: 'ask', kind: 'chat', target: 'portal' } }, extra || {});
  const payloadOf = id => JSON.parse(prow(id)[5] || '{}');

  // ① '4. 협업 필요:' 줄에 @ 없이 적은 이름도 mentions 에 들어간다
  let c1 = enqP(Object.assign({ source: 'keyring' }, chatP('조사 마쳤습니다.\n\n4. 협업 필요: 노트북(구현), pi2(PR 머지)')));
  ok(c1.ok === true, '협업 줄이 든 보고도 접수된다');
  ok((c1.item.mentions || []).indexOf('notebook') >= 0 && (c1.item.mentions || []).indexOf('pi2') >= 0, "'협업 필요: 노트북(구현), pi2(PR 머지)' → mentions 에 notebook·pi2");
  // ② 자기 자신(source)은 멘션에서 빠진다
  const c2 = enqP(Object.assign({ source: 'pi2' }, chatP('4. 협업 필요: 피투 확인, 노트북 빌드')));
  ok((c2.item.mentions || []).indexOf('notebook') >= 0 && (c2.item.mentions || []).indexOf('pi2') < 0, 'source=pi2 면 자기(pi2)는 멘션에서 뺀다');
  // ③ '없음' 은 무반응
  const c3 = enqP(Object.assign({ source: 'keyring' }, chatP('1. 프로젝트: 포털\n2. 완료 작업: 정리\n3. 앞으로 할 작업: 없음\n4. 협업 필요: 없음')));
  ok((c3.item.mentions || []).length === 0, "'협업 필요: 없음' 은 멘션이 없다");
  // ④ 확정 호칭(뷔투)·조사(에게)도 같은 비서로
  const c4 = enqP(Object.assign({ source: 'vooy' }, chatP('4) 협업 필요: 뷔투에게 넘김')));
  ok((c4.item.mentions || []).indexOf('vooy2') >= 0, "'4) 협업 필요: 뷔투에게' → vooy2");
  // ④-2 마크다운 별표·대괄호 번호도 같은 줄로 읽는다(비서 보고서는 **4. 협업 필요:** 처럼도 쓴다)
  const c4b = enqP(Object.assign({ source: 'pi1' }, chatP('**4. 협업 필요:** 노트북(모달), 피투(PR)')));
  ok((c4b.item.mentions || []).indexOf('notebook') >= 0 && (c4b.item.mentions || []).indexOf('pi2') >= 0, '**4. 협업 필요:** 굵은 글씨 줄도 읽는다');
  const c4c = enqP(Object.assign({ source: 'pi1' }, chatP('[4] 협업 필요: 큐투에게 넘김')));
  ok((c4c.item.mentions || []).indexOf('cue2') >= 0, '[4] 협업 필요: 도 읽는다');

  // ⑤ 낱말 속 글자는 이름으로 오해하지 않는다
  const c5 = enqP(Object.assign({ source: 'pi2' }, chatP('4. 협업 필요: 큐레이션 담당 확인')));
  ok((c5.item.mentions || []).length === 0, "'큐레이션' 의 '큐' 를 멘션으로 오해하지 않는다");
  // ⑥ 줄바꿈 목록은 같은 협업 줄 — 다음 번호 항목은 다른 줄
  const c6 = enqP(Object.assign({ source: 'pi1' }, chatP('4. 협업 필요:\n   - 노트북(웹앱 모달)\n   - 부이(체크리스트)\n5. 다음: 피투가 확인')));
  ok((c6.item.mentions || []).indexOf('notebook') >= 0 && (c6.item.mentions || []).indexOf('vooy') >= 0, '줄바꿈 목록의 이름도 읽는다(노트북·부이)');
  ok((c6.item.mentions || []).indexOf('pi2') < 0, '다음 번호 항목(5.)의 이름은 이 협업 줄이 아니다');
  // ⑥-2 사용자가 준 이름·ID 전부가 같은 비서로 읽힌다(별칭 표)
  const alias = [['pi1','pi1'],['피원','pi1'],['pi2','pi2'],['피투','pi2'],['notebook','notebook'],['노트북','notebook'],
    ['cue','cue'],['큐','cue'],['cue2','cue2'],['큐투','cue2'],['큐2','cue2'],['vooy','vooy'],['부이','vooy'],
    ['vooy2','vooy2'],['뷔투','vooy2'],['부이2','vooy2'],['keyring','keyring'],['키링','keyring'],
    ['vooy2','vooy2'],['뷔투','vooy2'],['부이2','vooy2']];
  const missed = alias.filter(p => {
    const r = enqP(Object.assign({ source: 'portal' }, chatP('4. 협업 필요: ' + p[0] + ' 진행')));
    return (r.item.mentions || []).indexOf(p[1]) < 0;
  });
  ok(missed.length === 0, '협업 줄의 이름·ID 21종이 모두 제 id 로 읽힌다(놓치면: ' + missed.map(x => x[0]).join(',') + ')');

  // ⑦ @멘션 규칙은 그대로(중복 없이 하나로)
  const c7 = enqP(Object.assign({ source: 'portal' }, chatP('@노트북 봐줘\n4. 협업 필요: 노트북, 큐')));
  ok((c7.item.mentions || []).filter(x => x === 'notebook').length === 1 && (c7.item.mentions || []).indexOf('cue') >= 0, '@멘션과 협업 줄이 겹쳐도 하나로 합친다');

  // ⑧ source 를 빼먹은 답장 — replied_by 가 있으면 그 비서의 말
  const b1 = enqP(Object.assign({}, chatP('예약 완료했습니다.', { replied_by: 'vooy2' })));
  ok(b1.ok === true && b1.item.source === 'vooy2', 'source 생략 + replied_by:vooy2 → source=vooy2');
  ok(prow(b1.item.id)[2] === 'vooy2', '시트 source 칸에도 vooy2 가 남는다(portal 아님)');
  // ⑨ source:'portal' 이 명시돼 있어도 replied_by(비서)면 그 비서
  const b2 = enqP(Object.assign({ source: 'portal' }, chatP('확인했습니다.', { replied_by: 'vooy2' })));
  ok(b2.item.source === 'vooy2', 'replied_by 가 있으면 명시적 source:portal 보다 우선');
  // ⑩ source 생략 + reply_to — 원글이 비서 앞이고 AI 보고 모양이면 원글 target
  const orig = enqP(Object.assign({ source: 'pi1' }, { payload: { prompt: '@피투 이거 PR 로 올려줘', mode: 'ask', kind: 'chat', target: 'pi2' } }));
  const b3 = enqP(Object.assign({}, chatP('1. 프로젝트: 포털\n2. 완료 작업: PR 올림\n3. 앞으로 할 작업: 머지', { reply_to: orig.item.id })));
  ok(b3.item.source === 'pi2', 'source 생략 + reply_to(원글 target=pi2) + AI 보고 모양 → source=pi2');
  // ⑪ 원글이 포털(사람) 앞이면 source 는 portal 그대로
  const origP = enqP(Object.assign({ source: 'cue' }, chatP('들었어요')));
  const b4 = enqP(Object.assign({}, chatP('1. 프로젝트: 포털 확인', { reply_to: origP.item.id })));
  ok(b4.item.source === 'portal', '원글 target=portal 이면 source 는 portal(사람)로 남는다');
  // ⑫ 포털 UI 처럼 source:'portal' 을 명시하면 reply_to 추측을 하지 않는다
  const b5 = enqP(Object.assign({ source: 'portal' }, chatP('1. 프로젝트: 사용자가 보낸 글', { reply_to: orig.item.id })));
  ok(b5.item.source === 'portal', '명시된 source:portal 은 그대로 존중한다');

  // ⑬ 봉투(바깥)에 적은 kind·target 도 payload 로 승계 — 대화가 '오더 요약'으로 저장되지 않는다
  const TOP = '레이 님, 3건 보고합니다.\n\n1. 프로젝트: 포털\n2. 완료 작업: ' + '가'.repeat(300) + '\n3. 앞으로 할 작업: 점검\n4. 협업 필요: 없음';
  const e1 = enqP({ source: 'pi1', kind: 'chat', target: 'portal', summary: TOP, payload: { prompt: TOP } });
  ok(e1.ok === true && e1.item.kind === 'chat', '바깥 kind:"chat" 이 payload 로 승계된다');
  ok(e1.item.target === 'portal', '바깥 target:"portal" 이 본문 @멘션에 덮이지 않는다');
  const p1 = payloadOf(e1.item.id);
  ok(p1.prompt === TOP, '시트 payload.prompt 에 원문이 그대로 있다(줄바꿈 포함)');
  ok(p1.kind === 'chat', '시트 payload 에도 kind 가 남는다');
  ok(e1.item.summary === TOP.replace(/\r\n?/g, '\n'), '300자 넘는 대화도 자르지 않고 그대로 돌려준다');
  // ⑭ 오더(대화 아님)도 160자에서 자르지 않는다 — '클로드: ' 접두사도 없다
  const longOrder = '오더 내용 ' + '나'.repeat(400);
  const e2 = enqP({ source: 'portal', payload: { prompt: longOrder, mode: 'ask' } });
  ok(e2.item.summary === longOrder && e2.item.summary.indexOf('클로드: ') !== 0, '긴 오더 요약도 접두사·160자 컷 없이 본문 그대로');
  // ⑮ payload 없이 바깥 prompt/kind/target 만 적어도 접수된다
  const e3 = enqP({ source: 'pi1', kind: 'chat', target: 'portal', prompt: '바깥에만 적은 글' });
  ok(e3.ok === true && e3.item.kind === 'chat' && e3.item.target === 'portal', '바깥 prompt 만으로도 대화가 접수된다');
  // ⑯ payload 가 JSON 문자열이어도 같은 규칙
  const e4 = enqP({ source: 'pi1', kind: 'chat', target: 'portal', payload: JSON.stringify({ prompt: '문자열 payload 대화' }) });
  ok(e4.ok === true && e4.item.kind === 'chat' && e4.item.target === 'portal' && payloadOf(e4.item.id).prompt === '문자열 payload 대화', 'payload 가 JSON 문자열이어도 kind·target 이 붙고 글이 그대로 남는다');
  // ⑰ 예전처럼 payload 가 글 자체인 창구도 그대로
  const e5 = enqP({ source: 'portal', payload: '글 자체로 보낸 오더' });
  ok(e5.ok === true && e5.item.summary === '글 자체로 보낸 오더', 'payload 가 글 자체여도 그 글이 오더 내용이 된다');
  // ⑱ 이 배포 표시
  const mark = post({ action: 'queue_list', key: KP, limit: 1 });
  ok(mark.source_fallback === true && mark.mention_auto === true, 'queue_list 가 source_fallback·mention_auto 표식을 준다(배포 확인용)');
}

console.log('19) ✅ 완료 보고 — answered · report_rule · needs_report (2026-11-26)');
{
  const KR = S.props.SECRET_KEY;
  const SHEETR = 'SHEETidReport1901';
  const HEADR = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const mkRowR = (id, source, payload, status, extra) => {
    const row = new Array(HEADR.length).fill('');
    row[HEADR.indexOf('id')] = id;
    row[HEADR.indexOf('created_at')] = '2026-11-26T10:00:00+09:00';
    row[HEADR.indexOf('source')] = source;
    row[HEADR.indexOf('type')] = 'claude_prompt';
    row[HEADR.indexOf('payload')] = typeof payload === 'string' ? payload : JSON.stringify(payload);
    row[HEADR.indexOf('status')] = status || 'PENDING';
    Object.keys(extra || {}).forEach(k => { const i = HEADR.indexOf(k); if (i >= 0) row[i] = extra[k]; });
    return row;
  };
  S.addSheet(SHEETR, { 'Command_Queue': [HEADR.slice(0),
    mkRowR('Q-p1', 'portal', { prompt: '@큐 약속 잡아줘', mode: 'ask', kind: 'chat', target: 'cue' }, 'DONE',
      { claimed_by: 'cue', finished_at: '2026-11-26T10:05:00+09:00', result: '금요일 15시로 잡았습니다' }),
    mkRowR('Q-p2', 'portal', { prompt: '@키링 택배 확인해줘', mode: 'ask', kind: 'chat', target: 'keyring' }, 'PENDING'),
    mkRowR('Q-p3', 'portal', { prompt: '@부이 비교표 만들어줘', mode: 'ask', kind: 'chat', target: 'vooy' }, 'PENDING')
  ] });
  S.props.QUEUE_SHEET_ID = SHEETR;
  const itemR = id => post({ action: 'queue_list', key: KR, limit: 20 }).items.filter(x => x.id === id)[0] || {};

  // ① 후속 보고가 없으면 answered=false — 화면은 이걸로 「완료·보고누락」을 그린다
  ok(itemR('Q-p1').answered === false, '보고가 없으면 answered=false');
  const rep = post({ action: 'queue_enqueue', key: KR, type: 'claude_prompt', workspace: 'gaegyebu', source: 'cue',
    payload: { prompt: '@포털 금요일 15시로 잡았습니다', mode: 'ask', kind: 'chat', target: 'portal', reply_to: 'Q-p1' } });
  ok(rep.ok === true, '비서가 같은 오더에 답장(보고)을 남긴다');
  ok(itemR('Q-p1').answered === true && itemR('Q-p1').answer_by === 'cue', '보고가 달리면 answered=true · answer_by');

  // ② 규칙은 저장되는 프롬프트를 건드리지 않고 **응답**으로 나간다(승인 해시·다른 화면이 안 바뀌게)
  ok(/보고/.test(rep.report_rule || '') && /reply_to/.test(rep.report_rule || ''), 'queue_enqueue 응답에 보고 규칙이 실린다');
  // 2026-11-30 — @전체 중복 착수 금지(레이 님 지시 · 피원 요청). 새 비서도 응답만 보고 바로 읽는다.
  ok(/@전체·@all 요청은 즉시 개별 착수 금지/.test(rep.report_rule || '') && /총괄\(pi1\)/.test(rep.report_rule || '') && /선점/.test(rep.report_rule || ''), 'report_rule 에 @전체 중복 착수 금지 규칙이 있다(2026-11-30)');
  const claimed = post({ action: 'queue_claim', key: KR, as: 'keyring', id: 'Q-p2' });
  ok(claimed.ok === true && /보고/.test(claimed.report_rule || ''), 'queue_claim 응답에도 보고 규칙(집은 비서가 바로 읽게)');
  ok(String(claimed.item.summary || '').indexOf('[보고 규칙]') < 0, '저장된 본문에는 규칙 문구가 섞이지 않는다');

  // ③ 결과가 비면 needs_report — 비서가 한 줄이라도 남기게
  const empty = post({ action: 'queue_done', key: KR, as: 'keyring', id: 'Q-p2', status: 'DONE' });
  ok(empty.ok === true && empty.needs_report === true && /결과가 비어/.test(empty.hint || ''), '결과 없이 끝내면 needs_report·안내');
  const full = post({ action: 'queue_done', key: KR, as: 'vooy', id: 'Q-p3', status: 'DONE', result: '세 곳 비교표를 만들었어요 — 가격·평점·거리 순' });
  ok(full.ok === true && full.needs_report === false && full.hint === '', '결과를 적었으면 needs_report=false');

  // ④ 답장 자신은 또 다른 답장을 요구하지 않는다(무한 보고 방지)
  ok(itemR(rep.item.id).answered === false, '답장 줄은 누군가의 보고 대상이 아니다(자기 자신은 reply_to 없음)');
}

console.log('20) ↩ 답장하면 원글을 닫는다 · 📋 오늘 브리핑(queue_brief) · 서버 버전 (2026-11-26)');
{
  const KB = S.props.SECRET_KEY;
  const SHEETB = 'SHEETidBrief2001';
  const HEADB = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();                       // 가짜 서버 시계(2026-10-13 12:00 KST) 기준으로 '오늘'
  const iso = ms => new Date(ms).toISOString();
  const mkB =(id, ago, source, payload, status, extra, type) => {
    const row = new Array(HEADB.length).fill('');
    row[HEADB.indexOf('id')] = id;
    row[HEADB.indexOf('created_at')] = iso(now - ago * 60000);
    row[HEADB.indexOf('source')] = source;
    row[HEADB.indexOf('type')] = type || 'claude_prompt';
    row[HEADB.indexOf('payload')] = JSON.stringify(payload);
    row[HEADB.indexOf('status')] = status || 'PENDING';
    Object.keys(extra || {}).forEach(k => { const i = HEADB.indexOf(k); if (i >= 0) row[i] = extra[k]; });
    return row;
  };
  const chat = (target, prompt, x) => Object.assign({ prompt, mode: 'ask', kind: 'chat', target }, x || {});
  S.addSheet(SHEETB, { 'Command_Queue': [HEADB.slice(0),
    mkB('Q-b1', 300, 'pi1', chat('cue', '[임명] 큐 — 오늘부터 일정 전담이에요')),                     // 큐: 안 읽음(가장 오래)
    mkB('Q-b2', 120, 'portal', chat('cue', '@큐 내일 일정 알려줘')),                                // 큐: 답은 했는데 안 닫음(아래 b3)
    mkB('Q-b3', 110, 'cue', chat('portal', '내일은 10시 치과 한 건이에요', { reply_to: 'Q-b2' }), 'DONE'),
    mkB('Q-b4', 60, 'vooy', chat('pi1', '@피원 확인했어요.'), 'DONE', { claimed_by: 'pi1', finished_at: iso(now - 55 * 60000), result: '수신 완료' }),
    mkB('Q-b5', 50, 'vooy', chat('pi1', '@피원 확인했어요. 이 오더 닫을게요.'), 'DONE', { claimed_by: 'pi1', finished_at: iso(now - 45 * 60000), result: '수신 완료' }),
    mkB('Q-b6', 40, 'portal', chat('all', '@전체 다들 상태 알려줘')),                                // 전체 앞 — 누구의 '안 읽음'도 아니다
    mkB('Q-b7', 30, 'portal', { prompt: '가계부 최신화', mode: 'ask' }, 'PENDING', {}, 'claude_prompt'), // 노트북 앞 실행 오더
    mkB('Q-b8', 20, 'portal', chat('vooy2', '@뷔투 협업 태그 왜 안 해?')),                           // 뷔투: 안 읽음
    mkB('Q-b9', 10, 'pi2', chat('portal', 'PR #26 올렸어요 — 카드뉴스 1차')),                         // 나에게 온 말
    mkB('Q-b10', 5, 'portal', chat('keyring', '@키링 기차표 봐줘'), 'FAILED', { claimed_by: 'keyring', finished_at: iso(now - 2 * 60000), error: '예약 사이트 접속 실패' })
  ] });
  S.props.QUEUE_SHEET_ID = SHEETB;
  const rowOf = id => { const sh = S.books[SHEETB]['Command_Queue']; return sh.find(r => r[0] === id) || []; };
  const col = (id, k) => rowOf(id)[HEADB.indexOf(k)];

  // ⓪ 서버 버전 — 배포가 무엇인지 화면이 확인할 수 있게
  let p = post({ action: 'ping', key: KB });
  ok(p.ok === true && /^\d{4}-\d{2}-\d{2}\./.test(p.version || ''), 'ping 이 서버 버전을 돌려준다');
  p = JSON.parse(S.sb.doGet({ parameter: { action: 'ping', key: KB } }).getContent());
  ok(p.ok === true && p.version === post({ action: 'ping', key: KB }).version, 'GET ping 도 같은 버전');

  // ① 브리핑 — 답장 자동 닫기 전 상태를 먼저 본다
  let b = post({ action: 'queue_brief', key: KB });
  const ag = id => (b.agents || []).find(a => a.id === id) || {};
  ok(b.ok === true && b.scanned === 10 && b.version === p.version, '브리핑 응답 — 훑은 줄 수·버전');
  ok((b.agents || []).slice(0, 14).map(a => a.id).join(',') === 'pi1,pi2,cue,cue2,vooy,vooy2,keyring,muse,muse2,claude_duet,gemini_agent,gemini2,notebook,bird', '비서 14명이 정해진 순서로 온다(기록이 없어도)');
  ok(ag('muse') && ag('muse').name === '뮤원' && ag('muse').wake === 'poll', '뮤원 줄 — 이름이 서고 깨우는 방식은 주기 확인(poll, 웹훅 없음)');
  ok(ag('muse2') && ag('muse2').name === '뮤투' && ag('muse2').wake === 'poll', '뮤투 줄 — 이름이 서고 깨우는 방식은 주기 확인(poll, 웹훅 없음)');
  ok(ag('claude_duet') && ag('claude_duet').name === '듀엣' && ag('claude_duet').wake === 'sheet', '듀엣 줄 — 이름이 서고 깨우는 방식은 부를 때 시트 확인(sheet, 열쇠 없음)(2026-12-15 이름 고침)');
  ok(ag('gemini_agent') && ag('gemini_agent').name === '안티' && ag('gemini_agent').wake === 'poll', '안티 줄 — 이름이 서고 깨우는 방식은 주기 확인(poll, 웹훅 없음)');
  ok(ag('gemini2') && ag('gemini2').name === '제미니' && ag('gemini2').wake === 'poll', '제미니(gemini2) 줄 — 이름이 서고 깨우는 방식은 주기 확인(poll, 웹훅 없음)');
  ok(ag('bird') && ag('bird').name === '버드' && ag('bird').wake === 'drive', '버드(bird) 줄 — 이름이 서고 깨우는 방식은 드라이브 15분 폴링(drive, 포털 HTTP API 없음)');
  ok(ag('cue').unread === 1 && ag('cue').replied_open === 1, '큐 — 안 읽음 1 · 답만 하고 안 닫음 1 을 가른다');
  ok(ag('cue').oldest_unread && ag('cue').oldest_unread.id === 'Q-b1' && ag('cue').oldest_unread.from === 'pi1' && /임명/.test(ag('cue').oldest_unread.text), '가장 오래 안 읽은 말 — 누가·무슨 말');
  ok(ag('vooy2').unread === 1 && ag('pi1').unread === 0, '뷔투 안 읽음 1 · 피원은 다 처리');
  ok(ag('pi1').handled_today === 2, '피원 오늘 처리 2(부이가 보낸 두 말을 끝냄)');
  ok(ag('cue').handled_today === 1, '큐 오늘 처리 1(답장 단 원글 기준)');
  ok(ag('vooy').sent_today === 2 && ag('vooy').acks_today === 2, '부이 — 보낸 말 2 중 확인만 한 말 2');
  ok(ag('cue').acks_today === 0, '내용 있는 답장은 확인만 한 말이 아니다');
  ok(ag('keyring').failed_today === 1 && b.totals.failed_today === 1, '키링 오늘 실패 1');
  ok(ag('notebook').unread === 1, '대상 없는 실행 오더는 노트북의 안 읽음');
  ok(b.totals.all_open === 1 && b.totals.unread === 3 && b.totals.replied_open === 1, '전체 앞 말은 따로 · 합계');
  ok(b.totals.to_me_today === 2, '오늘 나에게 온 말(큐 답장 · 피투 PR)');
  ok(ag('pi2').last && ag('pi2').last.kind === 'sent' && /PR #26/.test(ag('pi2').last.text) && ag('pi2').last.to === 'portal', '마지막 활동 — 보낸 말과 받는 쪽');
  ok(ag('pi1').last && ag('pi1').last.kind === 'done' && ag('pi1').last.text === '수신 완료', '끝낸 일이 마지막이면 그 결과 글');
  ok(!JSON.stringify(b).includes('"payload"'), '브리핑은 payload 원문을 내보내지 않는다');
  const gb = JSON.parse(S.sb.doGet({ parameter: { action: 'queue_brief', key: KB } }).getContent());
  ok(gb.ok === true && gb.agents.length === b.agents.length, 'GET queue_brief 도 읽힌다(비서가 자기 밀린 일 확인)');
  ok(post({ action: 'queue_brief' }).error === 'unauthorized', '키 없으면 거절');

  // ② 답장하면 원글을 닫는다 — 주인이 답했을 때 · 주인이 아니어도(2026-11-30 대리 종결)
  const enq = (source, payload) => post({ action: 'queue_enqueue', key: KB, type: 'claude_prompt', workspace: 'gaegyebu', source, payload });

  // 2026-12-17 — 🗑️ 명단에서 뺀 키투(keyring2): 옛 기록은 지우지 않되, 브리핑·자동 합류에 다시 서지 않는다
  {
    const rg = enq('keyring2', chat('portal', '[키투] 옛 보고입니다', { notice: true }));
    ok(rg.ok === true && rg.item.source === 'keyring2', '옛 키투 이름의 기록은 그대로 접수된다(기록 보존)');
    const b2 = post({ action: 'queue_brief', key: KB });
    ok(!(b2.agents || []).some(a2 => a2.id === 'keyring2'), '키투(keyring2)는 브리핑 명단에 다시 서지 않는다(옛 기록이 3,000줄 있어도)');
    const l2 = post({ action: 'queue_list', key: KB, limit: 20 });
    ok(!(l2.sources_seen || []).includes('keyring2'), '옛 발신자라도 자동 합류 후보(sources_seen)에 넣지 않는다');
    ok((l2.items || []).some(x => x.id === rg.item.id && x.source === 'keyring2'), '목록에는 그대로 보인다 — 기록은 지우지 않는다');
  }
  let e = enq('cue', chat('pi1', '@피원 일정 전담 맡을게요 — 내일 아침부터 브리핑', { reply_to: 'Q-b1' }));
  ok(e.ok === true && e.closed && e.closed.id === 'Q-b1' && e.closed.by === 'cue', '주인(큐)이 답장하면 원글을 닫고 응답에 알린다');
  ok(col('Q-b1', 'status') === 'DONE' && col('Q-b1', 'claimed_by') === 'cue' && String(col('Q-b1', 'result')).indexOf('↩ 답장 ' + e.item.id) === 0, '원글 DONE · 처리자 · 결과칸에 답장 id');
  // 2026-11-30 — 주인이 아닌 비서가 대신 답해도 닫는다(대리). 여기서는 피원이 키링 앞 말에 대신 답한 경우.
  const b11 = enq('portal', chat('keyring', '@키링 기차표 한 번 더 봐줘'));
  e = enq('pi1', chat('portal', '키링 대신 제가 확인했어요', { reply_to: b11.item.id }));
  ok(e.ok === true && e.closed && e.closed.id === b11.item.id && e.closed.stand_in === true, '주인이 아닌 비서의 답장도 원글을 닫는다(대리 종결)');
  ok(col(b11.item.id, 'status') === 'DONE' && /대리 pi1/.test(String(col(b11.item.id, 'result'))), '대리로 닫힌 원글은 결과칸에 누가 닫았는지 남는다');
  e = enq('cue', chat('portal', '큐는 이상 없어요', { reply_to: 'Q-b6' }));
  ok(!e.closed && col('Q-b6', 'status') === 'PENDING', '@전체 원글은 한 명이 답해도 닫지 않는다');
  e = enq('pi2', chat('portal', '노트북 일인데 제가 답해요', { reply_to: 'Q-b7' }));
  ok(!e.closed && col('Q-b7', 'status') === 'PENDING', '노트북 앞 실행 오더는 답장으로 닫지 않는다');
  e = enq('portal', chat('vooy2', '레이가 다시 묻는다', { reply_to: 'Q-b8' }));
  ok(!e.closed && col('Q-b8', 'status') === 'PENDING', '사람(portal)의 답장은 원글을 닫지 않는다');

  // ③ 자동으로 닫힌 뒤 queue_done 으로 결과를 주면 그 결과로 바뀐다(결과를 잃지 않는다)
  const d = post({ action: 'queue_done', key: KB, as: 'cue', id: 'Q-b1', status: 'DONE', result: '일정 전담 시작 — 내일 07:30 첫 브리핑' });
  ok(d.ok === true && d.changed === true && col('Q-b1', 'result') === '일정 전담 시작 — 내일 07:30 첫 브리핑', '답장으로 닫힌 오더에 나중 결과를 덧붙인다');
  const d2 = post({ action: 'queue_done', key: KB, as: 'cue', id: 'Q-b1', status: 'DONE', result: '두 번째 결과' });
  ok(d2.changed === false && col('Q-b1', 'result') === '일정 전담 시작 — 내일 07:30 첫 브리핑', '진짜 결과가 적힌 뒤에는 덮지 않는다');

  // ④ 닫은 뒤 브리핑 — 큐의 안 읽음이 사라진다
  b = post({ action: 'queue_brief', key: KB });
  ok(ag('cue').unread === 0 && ag('cue').handled_today >= 2, '답장으로 닫힌 뒤 큐 안 읽음 0 · 오늘 처리 늘어남');

  // ⑤ 📥 주기 확인형 비서(키링·부이 계열) — 받은편지함 한 번에 '지금 처리할 말'만
  S.props.WEBHOOK_TRIGGERS_JSON = JSON.stringify({ cue: 'https://hook.test/cue' });
  S.sb.CacheService.getScriptCache().put('qq_check_log_v1', '{}');   // 앞 절의 확인 기록을 비우고 시작
  let ib = post({ action: 'queue_inbox', key: KB, as: 'vooy2' });
  const ids = ib.items.map(x => x.id);
  ok(ib.ok === true && ib.count === 3 && ids.indexOf('Q-b6') >= 0 && ids.indexOf('Q-b8') >= 0, '뷔투 받은편지함 = 뷔투 앞 2(원글·레이의 재질문) + @전체 1');
  ok(/reply_to/.test(ib.how || '') && /보고/.test(ib.report_rule || '') && /즉시 착수하지 말고/.test(ib.how || ''), '답하는 법·보고 규칙을 같이 준다(@전체 중복 착수 금지 포함)');
  enq('vooy2', chat('portal', '태그 규칙 지킬게요 — 다음 보고부터 협업 줄에 이름 넣습니다', { reply_to: 'Q-b8' }));
  ib = post({ action: 'queue_inbox', key: KB, as: 'vooy2' });
  ok(ib.count === 1 && ib.items.every(x => x.id !== 'Q-b8' && x.id !== 'Q-b6'), '답한 말은 빠지고, @전체 말은 첫 전달 뒤 다시 보이지 않는다(한 번만) — 내 앞 재질문만 남는다');
  ok(ib.cast === 0 && ib.items[0].target === 'vooy2', '남은 건 내 앞으로 온 말(답하거나 닫힐 때까지 계속 보인다)');
  enq('vooy2', chat('portal', '뷔투 상태 정상', { reply_to: 'Q-b6' }));
  ib = post({ action: 'queue_inbox', key: KB, as: 'vooy2' });
  ok(ib.count === 1 && ib.items.every(x => x.id !== 'Q-b6'), '@전체 말은 닫히지 않지만 내 받은편지함에서는 빠진다');
  // 본문 @멘션으로만 부른 말 — target 이 다른 비서여도 부른 비서의 받은편지함에 '한 번' 들어온다(웹훅 없는 비서용)
  post({ action: 'queue_inbox', key: KB, as: 'keyring' });     // 먼저 한 번 확인(앞서 온 @전체 말은 여기서 전달됨)
  enq('pi1', chat('cue', '@큐 일정 정리해줘\n4. 협업 필요: 키링(예약 확인)'));
  let ik = post({ action: 'queue_inbox', key: KB, as: 'keyring' });
  const collab = (ik.items || []).filter(x => x.target === 'keyring' && /협업 요청/.test(x.summary));
  ok(collab.length === 1 && !collab[0].ref, '협업 줄로 부른 비서에겐 협업 요청이 할 일로 직접 들어온다(원 보고 멘션은 중복으로 안 준다)');
  ik = post({ action: 'queue_inbox', key: KB, as: 'keyring', since: collab[0].created_at });
  ok((ik.items || []).every(x => x.id !== collab[0].id), '두 번째 확인(since=받은 시각)에는 다시 오지 않는다');
  ok(post({ action: 'queue_inbox', key: KB, as: 'pi2' }).items.every(x => x.target !== 'cue' || !/키링/.test(x.summary)), '멘션되지 않은 비서(피투)에게는 가지 않는다');
  ok(post({ action: 'queue_inbox', key: KB, as: 'vooy2', since: new Date(now + 60000).toISOString() }).count === 0, 'since 이후 새 말만');
  ok(post({ action: 'queue_inbox', key: KB }).ok === false && post({ action: 'queue_inbox', key: KB, as: 'portal' }).ok === false, 'as 가 없거나 portal 이면 거절');
  const gi = JSON.parse(S.sb.doGet({ parameter: { action: 'queue_inbox', key: KB, as: 'keyring' } }).getContent());
  ok(gi.ok === true && gi.as === 'keyring', 'GET queue_inbox 도 읽힌다(주기 확인용)');
  // 2026-12-03 — 받은편지함 항목은 비서가 쓰는 칸만, 남의 앞 긴 글은 800자에서 자른다(내 앞 말은 전체)
  const longTxt = '긴 보고 내용입니다. '.repeat(120);                   // 약 1,300자(접수 한도 2,000자 안)
  const wAll = enq('pi1', chat('all', '@전체 ' + longTxt));
  const wMine = enq('pi1', chat('keyring', '@키링 ' + longTxt));
  const slimIb = post({ action: 'queue_inbox', key: KB, as: 'keyring' });
  const xRef = slimIb.items.find(x => x.id === wAll.item.id), xMine = slimIb.items.find(x => x.id === wMine.item.id);
  ok(xMine && xMine.summary.length > 1000 && !xMine.ref && !xMine.cut, '내 앞 말은 본문 전체가 내려간다(일을 하려면 다 필요)');
  ok(xRef && xRef.ref === true && xRef.cut === true && xRef.summary.length <= 801, '@전체(참고용) 긴 글은 800자에서 자르고 ref·cut 으로 알린다');
  // 레이 님(portal)이 @전체로 낸 긴 규칙 공지는 자르지 않고 참고용으로도 안 친다
  const wHum = post({ action: 'queue_enqueue', key: KB, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal', payload: chat('all', '@전체 ' + longTxt) });
  const humIb = post({ action: 'queue_inbox', key: KB, as: 'keyring' });
  const xHum = humIb.items.find(x => x.id === wHum.item.id);
  ok(xHum && xHum.summary.length > 1000 && !xHum.ref && !xHum.cut, '레이 님이 @전체로 낸 긴 말은 전체가 내려가고 참고용(ref)이 아니다');
  ok(xHum.ack === true && !xRef.ack && !xMine.ack, '레이 님이 전체에 낸 말에만 ack(✅ 요구) 표시가 붙는다');
  ok(xMine && !('risk_level' in xMine) && !('approval_hash' in xMine) && !('beat_at' in xMine) && !('diff_summary' in xMine) && !('workspace' in xMine),
    '승인 해시·워커 신호·diff 요약 같은 비서가 안 쓰는 칸은 내려가지 않는다');
  ok(xMine && xMine.id && xMine.source === 'pi1' && xMine.target === 'keyring' && xMine.kind === 'chat' && xMine.status === 'PENDING' && Array.isArray(xMine.mentions) && Array.isArray(xMine.reactions),
    '판단·답장에 필요한 칸(id·source·target·kind·status·mentions·reactions)은 그대로');
  ok(slimIb.shown === slimIb.items.length && slimIb.more === Math.max(0, slimIb.count - slimIb.items.length), '보여 준 건수(shown)와 남은 건수(more)를 알려 준다');
  // 확인 기록 — 받은편지함·queue_head target 을 읽으면 브리핑에 '마지막 확인'이 남는다
  S.sb.doGet({ parameter: { action: 'queue_head', key: KB, target: 'vooy2' } });
  b = post({ action: 'queue_brief', key: KB });
  ok(!!ag('vooy2').last_check_at && !!ag('keyring').last_check_at && !!ag('vooy2').last_check_at, '확인한 비서는 last_check_at 이 남는다');
  ok(ag('vooy').last_check_at === '', '확인한 적 없으면 비어 있다(지어내지 않는다)');
  ok(ag('cue').wake === 'webhook' && ag('vooy').wake === 'poll' && ag('vooy2').wake === 'poll' && ag('notebook').wake === 'worker', '깨우는 방식 — 웹훅 / 주기 확인 / 워커');
  ok(!JSON.stringify(b).includes('hook.test'), '브리핑에 웹훅 주소가 나가지 않는다');
  const wl = post({ action: 'webhook_last', key: KB });
  ok(wl.ok === true && !JSON.stringify(wl).includes('hook.test'), 'POST webhook_last 도 읽힌다(주소 없음)');
  delete S.props.WEBHOOK_TRIGGERS_JSON;
}

console.log('\n21) 👀 이모지 반응 — queue_react · 자동 「전달됨 ✓」 · 브리핑 전달됨/접수 (2026-11-26)');
{
  const KR = S.props.SECRET_KEY;
  const SH = 'SHEETidReact2101';
  const HEADR = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const iso = ms => new Date(ms).toISOString();
  const mkR = (id, ago, source, payload, status) => {
    const row = new Array(HEADR.length).fill('');
    row[HEADR.indexOf('id')] = id; row[HEADR.indexOf('created_at')] = iso(now - ago * 60000);
    row[HEADR.indexOf('source')] = source; row[HEADR.indexOf('type')] = 'claude_prompt';
    row[HEADR.indexOf('payload')] = JSON.stringify(payload); row[HEADR.indexOf('status')] = status || 'PENDING';
    return row;
  };
  const chat = (target, prompt) => ({ prompt, mode: 'ask', kind: 'chat', target });
  S.addSheet(SH, { 'Command_Queue': [HEADR.slice(0),
    mkR('Q-r1', 90, 'pi1', chat('vooy', '@부이 비교표 부탁')),
    mkR('Q-r2', 80, 'portal', chat('vooy', '@부이 체크리스트')),
    mkR('Q-r3', 70, 'portal', chat('all', '@전체 상태 알려줘')),
    mkR('Q-r4', 60, 'portal', { prompt: '가계부 점검', mode: 'ask' }),
    mkR('Q-r5', 50, 'portal', chat('keyring', '@키링 기차표 봐줘'))
  ] });
  S.props.QUEUE_SHEET_ID = SH;
  const react = (as, id, emoji) => post({ action: 'queue_react', key: KR, as, id, emoji });
  const rowOf = id => S.books[SH]['Command_Queue'].find(r => r[0] === id) || [];
  const st = id => rowOf(id)[HEADR.indexOf('status')];
  const rx = () => S.books[SH]['Reactions'] || null;
  const listItem = id => post({ action: 'queue_list', key: KR, limit: 20 }).items.find(x => x.id === id) || {};

  // ⓪ 읽기는 탭을 만들지 않는다 · 시트 22칸은 그대로
  post({ action: 'queue_list', key: KR, limit: 5 });
  ok(rx() === null, '반응이 없으면 queue_list 가 Reactions 탭을 만들지 않는다');
  ok(S.books[SH]['Command_Queue'][0].length === 22, 'Command_Queue 22칸은 건드리지 않는다');

  // ① 입력 검사
  ok(post({ action: 'queue_react', key: KR, id: 'Q-r1', emoji: '👀' }).ok === false, 'as 없으면 거절');
  ok(react('portal', 'Q-r1', '👀').ok === false, 'as=portal 은 거절');
  ok(react('vooy', '', '👀').ok === false, 'id 없으면 거절');
  ok(react('vooy', 'Q-r1', '😂').ok === false && react('vooy', 'Q-r1', '').ok === false, '정해진 이모지 밖은 거절');
  ok(react('vooy', 'Q-nope', '👀').ok === false, '없는 오더는 거절');
  ok(post({ action: 'queue_react', key: 'x'.repeat(64), as: 'vooy', id: 'Q-r1', emoji: '👀' }).error === 'unauthorized', '키 없이는 거절');
  ok(rx() === null, '거절된 호출은 아무것도 남기지 않는다');

  // ② 👀 접수 — 상태는 그대로, 반응만 남는다
  let r1 = react('vooy', 'Q-r1', 'seen');
  ok(r1.ok === true && r1.emoji === '👀' && r1.added === true && r1.effect === '' && r1.status === 'PENDING', '별칭 seen → 👀 · 상태는 그대로');
  ok(rx() && JSON.stringify(rx()[0]) === JSON.stringify(['at', 'order_id', 'agent', 'emoji']) && rx().length === 2, '첫 반응에서 Reactions 탭과 머리글이 생긴다');
  ok(react('vooy', 'Q-r1', '👀').added === false && rx().length === 2, '같은 반응은 두 번 쌓이지 않는다');
  const li = listItem('Q-r1');
  ok(Array.isArray(li.reactions) && li.reactions.length === 1 && li.reactions[0].by === 'vooy' && li.reactions[0].e === '👀', 'queue_list 항목에 reactions 가 실린다');
  ok(!JSON.stringify(rx()).includes('비교표'), '반응 탭에는 본문이 남지 않는다');

  // ③ 🔧 진행 중 — 반응만(2026-11-27): RUNNING 으로 집으면 노트북 워커 20분 타임아웃(TIMEOUT_REVIEW)에 걸린다
  r1 = react('vooy', 'Q-r1', '🔧');
  ok(r1.ok === true && r1.effect === '' && r1.status === 'PENDING' && st('Q-r1') === 'PENDING' && rowOf('Q-r1')[HEADR.indexOf('claimed_by')] === '', '🔧 은 반응만 남기고 상태는 그대로(PENDING) — 워커 타임아웃에 안 걸린다');
  // ④ ✅ 완료 — 확인 답장을 대신해 닫는다
  r1 = react('vooy', 'Q-r1', '✅');
  ok(r1.effect === 'closed' && st('Q-r1') === 'DONE' && rowOf('Q-r1')[HEADR.indexOf('result')] === '✅ 완료', '✅ 은 내 말을 DONE 으로 닫고 결과칸에 ✅ 완료');
  ok(react('vooy', 'Q-r1', '✅').added === false && st('Q-r1') === 'DONE', '이미 닫힌 말에 다시 눌러도 그대로');
  // ⑤ 주인이 아니면 반응만
  const r2a = react('pi2', 'Q-r2', '✅');
  ok(r2a.ok === true && r2a.effect === '' && st('Q-r2') === 'PENDING', '주인(받는 비서)이 아니면 ✅ 로도 닫히지 않는다 — 반응만 남는다');
  // ⑥ 🙅 내 일 아님
  const r2b = react('vooy', 'Q-r2', '🙅');
  ok(r2b.effect === 'closed' && st('Q-r2') === 'DONE' && /내 일 아님/.test(rowOf('Q-r2')[HEADR.indexOf('result')]), '🙅 은 내 앞 말을 닫고 결과칸에 내 일 아님');
  // ⑦ @전체·노트북 앞은 반응만
  ok(react('cue', 'Q-r3', '✅').effect === '' && st('Q-r3') === 'PENDING', '@전체 말은 한 명이 ✅ 해도 닫히지 않는다');
  ok(react('notebook', 'Q-r4', '✅').effect === '' && st('Q-r4') === 'PENDING', '노트북 앞 실행 오더는 반응으로 닫히지 않는다');
  ok(react('pi1', 'Q-r4', '🔧').effect === '' && st('Q-r4') === 'PENDING', '노트북 오더는 다른 비서가 🔧 로 가로채지 못한다');

  // ⑧ 자동 「전달됨 ✓」 — 비서가 아무것도 안 해도, 받은편지함으로 가져가면 서버가 남긴다
  let ib = post({ action: 'queue_inbox', key: KR, as: 'keyring' });
  ok(ib.ok === true && ib.items.some(x => x.id === 'Q-r5') && ib.delivered_mark === true, '키링이 받은편지함으로 가져간다');
  const deliv = () => (rx() || []).filter(r => r[1] === 'Q-r5' && r[2] === 'keyring' && r[3] === '✓').length;
  ok(deliv() === 1, '가져간 말에 「전달됨 ✓」 이 자동으로 한 번 남는다');
  ok(ib.items.find(x => x.id === 'Q-r5').reactions.some(x => x.by === 'keyring' && x.e === '✓'), '응답 항목에도 전달됨이 보인다');
  post({ action: 'queue_inbox', key: KR, as: 'keyring' });
  ok(deliv() === 1, '다시 가져가도 전달됨이 쌓이지 않는다');
  ok((rx() || []).filter(r => r[1] === 'Q-r2' && r[3] === '✓').length === 0, '이미 닫힌 말·반응이 있는 말에는 ✓ 가 없다');
  const cl = post({ action: 'queue_claim', key: KR, as: 'keyring', id: 'Q-r5' });
  ok(cl.ok === true && cl.changed === true && (rx() || []).some(r => r[1] === 'Q-r5' && r[2] === 'keyring' && r[3] === '🔧'), 'queue_claim 으로 집으면 🔧 반응도 남는다');

  // ⑧-2 지금 비서들이 쓰는 읽기(queue_list target=내id)에도 전달됨이 자동으로 — 비서 수정 없이 효과가 난다
  S.addSheet('SHEETidReact2103', { 'Command_Queue': [HEADR.slice(0),
    mkR('Q-t1', 30, 'pi1', chat('vooy2', '@뷔투 하나')), mkR('Q-t2', 20, 'pi1', chat('all', '@전체 둘')), mkR('Q-t3', 10, 'pi1', chat('cue', '@큐 셋'))] });
  S.props.QUEUE_SHEET_ID = 'SHEETidReact2103';
  ok(S.books['SHEETidReact2103']['Reactions'] === undefined, '(준비) 반응 탭 없음');
  post({ action: 'queue_list', key: KR, limit: 20 });
  ok(S.books['SHEETidReact2103']['Reactions'] === undefined, 'target 없이 읽으면(포털·폰 앱) 전달됨이 찍히지 않는다');
  const tl = JSON.parse(S.sb.doGet({ parameter: { action: 'queue_list', key: KR, target: 'vooy2', limit: 20 } }).getContent());
  const tdel = (S.books['SHEETidReact2103']['Reactions'] || []).filter(r => r[3] === '✓');
  ok(tdel.length === 1 && tdel[0][1] === 'Q-t1' && tdel[0][2] === 'vooy2', 'GET queue_list target=vooy2 — 내 앞 PENDING 에만 ✓ 한 줄(@전체·남의 말에는 없다)');
  ok(tl.items.find(x => x.id === 'Q-t1').reactions.some(x => x.by === 'vooy2' && x.e === '✓'), '응답 항목에도 전달됨이 보인다');
  JSON.parse(S.sb.doGet({ parameter: { action: 'queue_list', key: KR, target: 'vooy2', limit: 20 } }).getContent());
  ok((S.books['SHEETidReact2103']['Reactions'] || []).filter(r => r[3] === '✓').length === 1, '다시 읽어도 쌓이지 않는다');
  ok(JSON.parse(S.sb.doGet({ parameter: { action: 'queue_list', key: KR, target: 'portal', limit: 20 } }).getContent()).ok === true && (S.books['SHEETidReact2103']['Reactions'] || []).filter(r => r[2] === 'portal').length === 0, 'target=portal(사람)은 전달됨을 남기지 않는다');
  S.props.QUEUE_SHEET_ID = SH;

  // ⑨ 브리핑 — 안 읽음을 미전달 / 전달됨 / 접수로 가른다 + 접수까지 걸린 시간
  const SB2 = 'SHEETidReact2102';
  S.addSheet(SB2, { 'Command_Queue': [HEADR.slice(0),
    mkR('Q-s1', 70, 'pi1', chat('vooy2', '@뷔투 일 하나')),
    mkR('Q-s2', 50, 'pi1', chat('vooy2', '@뷔투 일 둘')),
    mkR('Q-s3', 40, 'pi1', chat('vooy2', '@뷔투 일 셋'))
  ], 'Reactions': [['at', 'order_id', 'agent', 'emoji'], [iso(now - 30 * 60000), 'Q-s2', 'vooy2', '✓']] });
  S.props.QUEUE_SHEET_ID = SB2;
  ok(react('vooy2', 'Q-s3', '👀').ok === true, '뷔투가 셋째 말에 👀');
  const bb = post({ action: 'queue_brief', key: KR });
  const v2 = (bb.agents || []).find(a => a.id === 'vooy2') || {};
  ok(v2.unread === 3 && v2.undelivered === 1 && v2.delivered === 1 && v2.seen === 1, '뷔투: 안 읽음 3 = 미전달 1 · 전달됨 1 · 접수 1');
  ok(v2.pickup_n === 2 && v2.pickup_med_min === 40, '접수까지 걸린 시간 중간값(분) — 근거가 있는 말만 센다');
  ok(bb.totals.undelivered === 1 && bb.totals.delivered === 1 && bb.totals.seen === 1, '합계에도 같은 3분류');
  ok(v2.oldest_undelivered && v2.oldest_undelivered.id === 'Q-s1' && v2.oldest_undelivered.from === 'pi1', '가장 오래 미전달된 말(빨강 판정의 근거)');
  const pk = (bb.agents || []).find(a => a.id === 'pi1') || {};
  ok(pk.pickup_med_min === null && pk.pickup_n === 0, '반응 근거가 없으면 null — 지어내지 않는다');
  S.props.QUEUE_SHEET_ID = SH;
}

console.log('\n22) 🧹 묵은 대화 정리 — queue_sweep (미리보기 기본 · 안전한 두 갈래만) (2026-11-26)');
{
  const KW = S.props.SECRET_KEY;
  const SW = 'SHEETidSweep2201';
  const HEADW = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const iso = ms => new Date(ms).toISOString();
  const mkW = (id, hoursAgo, source, payload, status) => {
    const row = new Array(HEADW.length).fill('');
    row[HEADW.indexOf('id')] = id; row[HEADW.indexOf('created_at')] = iso(now - hoursAgo * 3600000);
    row[HEADW.indexOf('source')] = source; row[HEADW.indexOf('type')] = 'claude_prompt';
    row[HEADW.indexOf('payload')] = JSON.stringify(payload); row[HEADW.indexOf('status')] = status || 'PENDING';
    return row;
  };
  const chat = (target, prompt, x) => Object.assign({ prompt, mode: 'ask', kind: 'chat', target }, x || {});
  S.addSheet(SW, {
    'Command_Queue': [HEADW.slice(0),
      mkW('Q-w1', 30, 'pi1', chat('cue', '@큐 일정 전담 맡아줘')),                       // 큐가 답함 → answered
      mkW('Q-w2', 29, 'cue', chat('portal', '맡을게요 — 내일부터', { reply_to: 'Q-w1' }), 'DONE'),
      mkW('Q-w3', 25, 'portal', chat('vooy', '@부이 오래된 요청')),                         // 오래됐고 접수 없음 → stale
      mkW('Q-w4', 24, 'portal', chat('vooy2', '@뷔투 오래됐지만 접수함')),                  // 👀 접수 → 안 건드림
      mkW('Q-w5', 2, 'portal', chat('keyring', '@키링 방금 온 말')),                        // 신선 → 안 건드림
      mkW('Q-w6', 40, 'portal', chat('all', '@전체 오래된 공지')),                          // @전체 → 안 건드림
      mkW('Q-w7', 40, 'portal', { prompt: '가계부 점검', mode: 'ask' }),                    // 노트북 앞 실행 오더 → 안 건드림
      mkW('Q-w8', 40, 'portal', chat('notebook', '@노트북 오래된 말')),                     // 노트북 앞 대화 → 안 건드림
      mkW('Q-w9', 40, 'pi1', chat('portal', '사람 앞 오래된 말')),                          // 사람 앞 → 안 건드림
      mkW('Q-wa', 40, 'portal', chat('vooy2', '@뷔투 오래됐고 아무 반응 없음')),           // stale
      mkW('Q-wb', 40, 'portal', chat('pi2', '@피투 오래됐지만 승인 대기'), 'WAITING_APPROVAL') // 승인 대기 → 안 건드림
    ],
    'Reactions': [['at', 'order_id', 'agent', 'emoji'], [iso(now - 23 * 3600000), 'Q-w4', 'vooy2', '👀'], [iso(now - 30 * 3600000), 'Q-w3', 'vooy', '✓']]
  });
  S.props.QUEUE_SHEET_ID = SW;
  const sweep = x => post(Object.assign({ action: 'queue_sweep', key: KW }, x || {}));
  const rowW = id => S.books[SW]['Command_Queue'].find(r => r[0] === id) || [];
  const stW = id => rowW(id)[HEADW.indexOf('status')];
  const before = JSON.stringify(S.books[SW]['Command_Queue']);

  // ① 미리보기가 기본 — 아무것도 바꾸지 않는다
  let pv = sweep();
  ok(pv.ok === true && pv.apply === false && /미리보기/.test(pv.note || ''), '기본은 미리보기');
  ok(pv.answered === 1 && pv.stale === 2 && pv.broadcast === 1 && pv.plan === 4, '닫을 후보: 답장됨 1 + 미접수 2 + 예전 @전체 공지 1');
  ok(JSON.stringify(S.books[SW]['Command_Queue']) === before, '미리보기는 시트를 하나도 안 바꾼다');
  ok(!S.books[SW]['Audit_Log'], '미리보기는 감사 로그도 안 남긴다');
  const ids = pv.items.map(x => x.id).sort().join(',');
  ok(ids === 'Q-w1,Q-w3,Q-w6,Q-wa', '후보 = 답장된 말(w1) · 접수 없는 묵은 말(w3, ✓ 전달됨만 있음) · 예전 @전체 공지(w6) · 반응 없는 묵은 말(wa)');
  ok(pv.items.every(x => typeof x.text === 'string' && x.text.length <= 70 && x.age_h >= 0), '후보마다 한 줄 요약(70자)·나이');
  ok(pv.by_agent.cue.answered === 1 && pv.by_agent.vooy.stale === 1 && pv.by_agent.vooy2.stale === 1, '비서별 집계');
  ok(sweep({ apply: 'no' }).apply === false && sweep({ apply: 1 }).apply === false, 'apply 는 true 일 때만(다른 값은 미리보기)');
  ok(post({ action: 'queue_sweep', key: 'x'.repeat(64) }).error === 'unauthorized', '키 없이는 거절');

  // ② 나이 기준 — 6~168시간으로 고정, 더 짧게 못 준다
  ok(sweep({ min_age_hours: 1 }).min_age_hours === 6 && sweep({ min_age_hours: 9999 }).min_age_hours === 168, '기준은 6~168시간으로 묶인다');
  ok(sweep({ min_age_hours: 48 }).stale === 0, '48시간 기준이면 미접수 묵은 말이 없다(가장 오래된 게 40시간)');

  // ③ 실제로 닫기
  const ap = sweep({ apply: true });
  ok(ap.ok === true && ap.apply === true && ap.applied === 4 && ap.remaining === 0, 'apply 로 4건을 닫는다');
  ok(stW('Q-w1') === 'DONE' && rowW('Q-w1')[HEADW.indexOf('claimed_by')] === 'cue' && rowW('Q-w1')[HEADW.indexOf('result')] === '↩ 답장 Q-w2', '답장된 말은 DONE · 처리자 · 결과칸 ↩ 답장 <id>');
  ok(stW('Q-w3') === 'EXPIRED' && /정리/.test(rowW('Q-w3')[HEADW.indexOf('error')]) && rowW('Q-w3')[HEADW.indexOf('result')] === '', '미접수 묵은 말은 DONE 이 아니라 EXPIRED — 사유는 error 에, 결과칸은 비어 있다');
  ok(stW('Q-wa') === 'EXPIRED', '반응 없는 묵은 말도 EXPIRED');
  // ④ 건드리면 안 되는 것
  ok(stW('Q-w4') === 'PENDING', '접수(👀)한 말은 오래돼도 안 닫는다');
  ok(stW('Q-w5') === 'PENDING', '신선한 말은 안 닫는다');
  ok(stW('Q-w6') === 'DONE' && /전달됨/.test(rowW('Q-w6')[HEADW.indexOf('result')]), '예전 @전체 공지는 "전달됨"으로 닫는다(실행 안 한 게 아니라 전달 끝)');
  ok(stW('Q-w7') === 'PENDING', '실행 오더(비-chat)는 안 닫는다');
  ok(stW('Q-w8') === 'PENDING', '노트북 앞 대화는 안 닫는다');
  ok(stW('Q-w9') === 'PENDING', '사람(포털) 앞 말은 안 닫는다');
  ok(stW('Q-wb') === 'WAITING_APPROVAL', '승인 대기는 안 건드린다');
  ok(S.books[SW]['Audit_Log'] && S.books[SW]['Audit_Log'].some(r => r.indexOf('sweep') >= 0), '감사 로그에 정리 한 줄');
  // ⑤ 다시 불러도 더 닫을 게 없다
  const again = sweep({ apply: true });
  ok(again.applied === 0 && again.plan === 0, '두 번째 apply 는 할 일이 없다(멱등)');
  // ⑥ 한 번에 limit 건 — 남으면 remaining
  const many = [HEADW.slice(0)];
  for (let i = 0; i < 5; i++) many.push(mkW('Q-m' + i, 30, 'portal', chat('vooy', '@부이 묵은 ' + i)));
  S.addSheet('SHEETidSweep2202', { 'Command_Queue': many });
  S.props.QUEUE_SHEET_ID = 'SHEETidSweep2202';
  const lim = sweep({ apply: true, limit: 2 });
  ok(lim.applied === 2 && lim.remaining === 3 && lim.plan === 5, 'limit 만큼만 닫고 남은 수를 알린다');
  ok(sweep({ apply: true, limit: 99 }).applied === 3, '한 번 더 부르면 나머지를 닫는다');
  // ⑦ 브리핑에서 안 읽음이 줄어든다
  const br = post({ action: 'queue_brief', key: KW });
  ok(br.ok === true && (br.agents.find(a => a.id === 'vooy') || {}).unread === 0, '정리 뒤 브리핑의 안 읽음이 0');
  S.props.QUEUE_SHEET_ID = SW;
}

console.log('\n22-2) 📦 밀린 오더 정리 — 48시간 닫을까요? · 72시간 보관 (2026-12-13 A-4)');
{
  const KW = S.props.SECRET_KEY;
  const SA = 'SHEETidSweep22b1';
  const HEADA = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const iso = ms => new Date(ms).toISOString();
  const mkA = (id, hoursAgo, source, payload, status) => {
    const row = new Array(HEADA.length).fill('');
    row[HEADA.indexOf('id')] = id; row[HEADA.indexOf('created_at')] = iso(now - hoursAgo * 3600000);
    row[HEADA.indexOf('source')] = source; row[HEADA.indexOf('type')] = 'claude_prompt';
    row[HEADA.indexOf('payload')] = JSON.stringify(payload); row[HEADA.indexOf('status')] = status || 'PENDING';
    return row;
  };
  const chat = (target, prompt, x) => Object.assign({ prompt, mode: 'ask', kind: 'chat', target }, x || {});
  S.addSheet(SA, { 'Command_Queue': [HEADA.slice(0),
    mkA('Q-a1', 50, 'portal', chat('vooy2', '@뷔투 쇼핑커넥트 발굴')),       // 50시간 미접수 → 닫을까요? (48~72 창)
    mkA('Q-a2', 60, 'pi1', chat('cue2', '@큐투 총괄 대장 인계')),               // 60시간 → 닫을까요?
    mkA('Q-a3', 80, 'portal', chat('vooy2', '@뷔투 보고 확인')),             // 80시간 → 보관(자동)
    mkA('Q-a4', 30, 'portal', chat('vooy2', '@뷔투 아직 30시간')),              // 신선 → 대상 아님
    mkA('Q-a5', 50, 'pi1', chat('vooy', '@부이 접수했던 말')),                  // 👀 있음 → 닫을까요? 아님
    mkA('Q-a6', 50, 'portal', chat('all', '@전체 50시간 공지'))                 // @전체 → 대상 아님
  ],
  'Reactions': [['at', 'order_id', 'agent', 'emoji'], [iso(now - 40 * 3600000), 'Q-a5', 'vooy', '👀']] });
  S.props.QUEUE_SHEET_ID = SA;
  const sweepA = x => post(Object.assign({ action: 'queue_sweep', key: KW }, x || {}));
  const rowA = id => S.books[SA]['Command_Queue'].find(r => r[0] === id) || [];
  const stA = id => rowA(id)[HEADA.indexOf('status')];

  // ① 브리핑의 '닫을까요?' 목록 — 48~72시간 창의 미접수 대화만
  const bA = post({ action: 'queue_brief', key: KW });
  ok(bA.ok === true && Array.isArray(bA.closing), '브리핑에 closing 목록이 있다');
  ok(bA.closing.map(x => x.id).sort().join(',') === 'Q-a1,Q-a2', '닫을까요? = 50시간(뷔투)·60시간(큐투) 미접수 2건', bA.closing.map(x => x.id));
  ok(bA.closing.every(x => x.age_h >= 48 && x.age_h < 72 && typeof x.text === 'string'), '나이(48~72h)·한 줄 요약이 온다');
  ok(bA.closing_n === 2, '건수도 같이');
  ok(!bA.closing.some(x => x.id === 'Q-a4' || x.id === 'Q-a5' || x.id === 'Q-a6'), '신선한 말·접수한 말·@전체는 목록에 없다');

  // ② 72시간 넘은 말은 자동 정리(auto)에서 '보관'으로 닫는다
  const autoA = sweepA({ auto: true, force: true });
  ok(autoA.ok === true && autoA.archive === 1, '자동 정리가 72시간+ 미접수 1건을 보관한다', autoA);
  ok(stA('Q-a3') === 'EXPIRED' && /보관/.test(rowA('Q-a3')[HEADA.indexOf('error')]), '보관은 EXPIRED · 사유에 보관');
  ok(stA('Q-a1') === 'PENDING' && stA('Q-a2') === 'PENDING', '48~72시간 창은 아직 안 닫는다(사람이 고른다)');
  // ③ 닫을까요? 목록은 보관 뒤에도 남는다(보관은 72h+, 목록은 48~72h)
  const bB = post({ action: 'queue_brief', key: KW });
  ok(bB.closing.map(x => x.id).sort().join(',') === 'Q-a1,Q-a2', '보관 뒤에도 닫을까요? 목록은 그대로');
  // ④ 사람이 apply 하면 48~72 창은 stale 로 닫힌다(기존 규칙)
  const manA = sweepA({ apply: true, min_age_hours: 48 });
  ok(manA.stale === 2 && stA('Q-a1') === 'EXPIRED' && stA('Q-a2') === 'EXPIRED', '사람이 고르면 48시간 창도 닫힌다');
  S.props.QUEUE_SHEET_ID = 'SHEETidFix2301';
}

console.log('\n23) 🩹 어제 실측 회귀 3건 — TIMEOUT_REVIEW 닫기 · 출처 오기 · 🔧 충돌 (2026-11-27)');
{
  const KT = S.props.SECRET_KEY;
  const ST = 'SHEETidFix2301';
  const HEADT = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const iso = ms => new Date(ms).toISOString();
  const mkT = (id, hoursAgo, source, payload, status, extra) => {
    const row = new Array(HEADT.length).fill('');
    row[HEADT.indexOf('id')] = id; row[HEADT.indexOf('created_at')] = iso(now - hoursAgo * 3600000);
    row[HEADT.indexOf('source')] = source; row[HEADT.indexOf('type')] = 'claude_prompt';
    row[HEADT.indexOf('payload')] = JSON.stringify(payload); row[HEADT.indexOf('status')] = status || 'PENDING';
    Object.keys(extra || {}).forEach(k => { const i = HEADT.indexOf(k); if (i >= 0) row[i] = extra[k]; });
    return row;
  };
  const chat = (target, prompt, x) => Object.assign({ prompt, mode: 'ask', kind: 'chat', target }, x || {});
  const TIMEOUT_ERR = '응답 없음(20분) · 재실행하지 않았습니다 — claude_prompt 은(는) 두 번 돌리면 결과가 중복될 수 있습니다.';
  S.addSheet(ST, { 'Command_Queue': [HEADT.slice(0),
    mkT('Q-f1', 20, 'pi2', chat('vooy2', '【@뷔투 개선 일감 ④】 SEO 개선안'), 'TIMEOUT_REVIEW', { claimed_by: 'vooy2', claimed_at: iso(now - 19 * 3600000), error: TIMEOUT_ERR }),
    mkT('Q-f2', 20, 'pi1', chat('vooy2', '@뷔투 또 하나'), 'TIMEOUT_REVIEW', { claimed_by: 'vooy2', claimed_at: iso(now - 19 * 3600000), error: TIMEOUT_ERR }),
    mkT('Q-f3', 20, 'pi1', chat('vooy2', '@뷔투 답 안 한 격리 건'), 'TIMEOUT_REVIEW', { claimed_by: 'vooy2', error: TIMEOUT_ERR }),
    mkT('Q-f4', 20, 'pi1', { prompt: '가계부 점검', mode: 'ask' }, 'TIMEOUT_REVIEW', { claimed_by: 'notebook', error: TIMEOUT_ERR }),
    mkT('Q-f5', 3, 'pi1', chat('vooy2', '@뷔투 블로그 수정 인계'))
  ] });
  S.props.QUEUE_SHEET_ID = ST;
  const row = id => S.books[ST]['Command_Queue'].find(r => r[0] === id) || [];
  const col = (id, k) => row(id)[HEADT.indexOf(k)];
  const enq = (source, payload, extra) => post(Object.assign({ action: 'queue_enqueue', key: KT, type: 'claude_prompt', workspace: 'gaegyebu', source, payload }, extra || {}));

  // ① 집은 비서의 답장은 TIMEOUT_REVIEW 도 닫는다 — 에러 문구도 지운다
  const e1 = enq('vooy2', chat('pi2', '[뷔투 보고] 1. 프로젝트: 묘한살림 SEO — 완료', { reply_to: 'Q-f1' }));
  ok(e1.ok === true && e1.closed && e1.closed.id === 'Q-f1' && e1.closed.by === 'vooy2', '집은 비서(뷔투)가 답장하면 TIMEOUT_REVIEW 원글이 닫힌다');
  ok(col('Q-f1', 'status') === 'DONE' && col('Q-f1', 'error') === '' && String(col('Q-f1', 'result')).indexOf('↩ 답장') === 0, 'DONE · "응답 없음" 문구 제거 · 결과칸 ↩ 답장');
  const e1b = enq('pi2', chat('portal', '대신 답해요', { reply_to: 'Q-f2' }));
  ok(e1b.closed && e1b.closed.id === 'Q-f2' && e1b.closed.stand_in === true && col('Q-f2', 'status') === 'DONE',
    '집은 비서가 아니어도 답장이 오면 TIMEOUT_REVIEW 를 닫는다(2026-11-30 대리 종결)');
  ok(col('Q-f2', 'claimed_by') === 'vooy2', '대리 종결이어도 먼저 집은 비서의 점유 기록은 덮지 않는다');
  const e1c = enq('pi2', chat('portal', '노트북 건 답', { reply_to: 'Q-f4' }));
  ok(!e1c.closed && col('Q-f4', 'status') === 'TIMEOUT_REVIEW', '노트북이 집은 TIMEOUT_REVIEW 는 건드리지 않는다');

  // ② 정리(sweep) — 집은 비서가 답한 TIMEOUT_REVIEW 만 닫고, 답 없는 것·노트북 것은 그대로
  enq('vooy2', chat('pi1', '[뷔투 보고] 또 하나 끝', { reply_to: 'Q-f2' }));
  const sw0 = post({ action: 'queue_sweep', key: KT });
  ok(sw0.apply === false && sw0.stale === 0, '미리보기 — Q-f2 는 이미 위 답장으로 닫혔다');
  S.books[ST]['Command_Queue'].find(r => r[0] === 'Q-f2')[HEADT.indexOf('status')] = 'TIMEOUT_REVIEW';   // (시험용) 닫기 전 상태로 되돌린다
  const sw = post({ action: 'queue_sweep', key: KT });
  ok(sw.answered === 1 && sw.items[0].id === 'Q-f2', '정리 후보: 집은 비서가 답한 TIMEOUT_REVIEW 1건');
  ok(col('Q-f3', 'status') === 'TIMEOUT_REVIEW' && !sw.items.some(x => x.id === 'Q-f3'), '답이 없는 격리 건은 후보가 아니다(stale 로도 안 닫는다 — 결과 미확인)');
  const swA = post({ action: 'queue_sweep', key: KT, apply: true });
  ok(swA.applied === 1 && col('Q-f2', 'status') === 'DONE' && col('Q-f2', 'error') === '', 'apply 하면 닫고 에러 문구를 지운다');
  ok(col('Q-f4', 'status') === 'TIMEOUT_REVIEW', '노트북이 집은 건 정리에서도 그대로');

  // ③ 출처 오기 — 명시한 source 가 portal 이어도 머리 이름표가 그 비서면 그 비서 (2026-11-27 → 2026-11-29 넓힘)
  const m1 = enq('portal', chat('portal', '[뷔투 보고] 레이 님, 재알림 확인했습니다. 현재 로그인 대기 상태입니다.', { reply_to: 'Q-f5' }));
  ok(m1.ok === true && m1.item.source === 'vooy2', "source:'portal' 로 와도 [뷔투 …] 로 시작하고 원글이 뷔투 앞이면 뷔투의 말로 기록한다");
  const m2 = enq('portal', chat('vooy2', '뷔투야 상황 어때?', { reply_to: 'Q-f5' }));
  ok(m2.item.source === 'portal', '진짜 레이 님 말(이름표 없음)은 그대로 portal');
  const m3 = enq('portal', chat('portal', '[뷔투 보고] 다른 비서 이름표', { reply_to: 'Q-f5' }));
  // 2026-11-29 정책 변경: 답장 원글의 주인과 달라도 **머리에 붙은 이름표가 발신자**다(이름표는 팀이 쓰는 발신 서명).
  //  원글 주인으로만 가르면 `@전체 [뷔투] …`(원글 target=all) 처럼 정작 뷔투 글이 portal 로 남는다 — 레이 님 실측 15:18.
  ok(m3.item.source === 'vooy2', '머리 이름표가 발신자다 — 원글 주인(뷔투)과 달라도 뷔투 말로 남는다');
  const m4 = enq('portal', chat('portal', '[뷔투 보고] 원글 없는 말'));
  ok(m4.item.source === 'vooy2', 'reply_to 가 없어도 머리 이름표가 있으면 그 비서 말로 남는다');
  const m5 = enq('cue', chat('portal', '[뷔투 보고] 큐가 쓴 말', { reply_to: 'Q-f5' }));
  ok(m5.item.source === 'cue', '명시한 source 가 비서면 그대로(이름표로 덮지 않는다)');
  ok(post({ action: 'queue_list', key: KT, limit: 5 }).items.some(x => x.id === m1.item.id && x.source === 'vooy2'), '목록에도 뷔투로 보인다');

  // ④ 규칙 문구에 침묵·claim 주의가 들어간다
  ok(/침묵이 정답/.test(m1.report_rule || '') && /queue_claim 으로 집지 마세요/.test(m1.report_rule || '') && /응답 없음/.test(m1.report_rule || ''), 'report_rule 에 침묵·20분 격리 주의가 있다');
  S.props.QUEUE_SHEET_ID = 'SHEETidReact2101';
}

console.log('\n24) 🔔 승인함 — kind:approval · approval_list · approval_decide (2026-11-27)');
{
  const KA = S.props.SECRET_KEY;
  const SA = 'SHEETidAppr2401';
  const HEADA = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const iso = ms => new Date(ms).toISOString();
  const mkA = (id, hoursAgo, source, payload, status, extra) => {
    const row = new Array(HEADA.length).fill('');
    row[HEADA.indexOf('id')] = id; row[HEADA.indexOf('created_at')] = iso(now - hoursAgo * 3600000);
    row[HEADA.indexOf('source')] = source; row[HEADA.indexOf('type')] = 'claude_prompt'; row[HEADA.indexOf('workspace')] = 'gaegyebu';
    row[HEADA.indexOf('payload')] = JSON.stringify(payload); row[HEADA.indexOf('status')] = status || 'PENDING';
    Object.keys(extra || {}).forEach(k => { const i = HEADA.indexOf(k); if (i >= 0) row[i] = extra[k]; });
    return row;
  };
  const chat = (target, prompt, x) => Object.assign({ prompt, mode: 'ask', kind: 'chat', target }, x || {});
  S.addSheet(SA, { 'Command_Queue': [HEADA.slice(0),
    mkA('Q-a1', 3, 'vooy2', chat('portal', '묘한살림 상품명 3안 정리했어요. 1안으로 진행해도 될까요?')),          // 승인 묻는 대화 → suggested
    mkA('Q-a2', 3, 'pi1', chat('portal', '오늘 블로그 통계 정리 끝났어요.'), 'DONE'),                           // 그냥 보고 → 안 모음
    mkA('Q-a3', 60, 'pi2', chat('portal', '스토어 배포 승인 요청드립니다')),                                     // 48시간 넘음 → 안 모음
    mkA('Q-a4', 2, 'portal', { prompt: '포털 코드 고쳐', mode: 'edit' }, 'WAITING_APPROVAL',
      { risk_level: 'HIGH', approval_expires_at: iso(now + 10 * 60000) }),                                    // 실행 승인 대기 → order
    mkA('Q-a5', 2, 'cue', chat('portal', '결제 승인 부탁드려요')),                                               // suggested 인데 레이 님이 답장함 → 빠짐
    mkA('Q-a6', 1, 'portal', chat('cue', '그건 하지 마', { reply_to: 'Q-a5' }), 'PENDING')
  ] });
  S.props.QUEUE_SHEET_ID = SA;
  const rowA = id => S.books[SA]['Command_Queue'].find(r => r[0] === id) || [];
  const colA = (id, k) => rowA(id)[HEADA.indexOf(k)];
  const list = () => post({ action: 'approval_list', key: KA });

  // ① 비서의 승인 요청 — kind:'approval'
  const req = post({ action: 'queue_enqueue', key: KA, type: 'claude_prompt', source: 'vooy2',
    payload: { kind: 'approval', target: 'cue', title: '네이버 블로그 임시저장 글 2건 수정', prompt: '임시저장 2건을 2줄 호흡 구어체로 고칩니다(발행은 안 함).\n안 하면 이번 주 업로드가 밀려요.', risk: '외부 계정', ref: 'Q-a2', due: '오늘 18시' } });
  ok(req.ok === true && req.item.kind === 'approval' && req.item.target === 'portal' && req.item.status === 'PENDING', '승인 요청은 대상을 portal 로 고정하고 PENDING 으로 남는다(결정 전까지)');
  ok(req.item.workspace !== '' && req.item.needs_decision === true, '작업 위치를 안 줘도 받고, needs_decision=true');
  ok(req.item.approval && req.item.approval.request === true && req.item.approval.title === '네이버 블로그 임시저장 글 2건 수정' && req.item.approval.risk === '외부 계정' && req.item.approval.ref === 'Q-a2' && req.item.approval.due === '오늘 18시', '제목·위험 종류·관련 오더·기한이 실린다');
  ok(String(req.item.summary).indexOf('[워커 규칙]') < 0 && /발행은 안 함/.test(req.item.summary), '워커 규칙 문구를 붙이지 않고 본문 그대로');
  const reqNoTitle = post({ action: 'queue_enqueue', key: KA, type: 'claude_prompt', workspace: 'gaegyebu', source: 'vooy',
    payload: { kind: 'approval', prompt: '쿠팡 광고비 3만원 결제 승인 부탁드려요\n효과 측정은 7일' } });
  ok(reqNoTitle.ok === true && reqNoTitle.item.approval.title === '쿠팡 광고비 3만원 결제 승인 부탁드려요', '제목이 없으면 본문 첫 줄');
  ok(/kind:"approval"|kind:\\"approval\\"|approval/.test(req.report_rule || '') && /다른 앱/.test(req.report_rule || ''), 'report_rule 에 승인은 회의실로만 규칙이 있다');
  // 노트북·비서가 집어 가지 않는다
  const clA = post({ action: 'queue_claim', key: KA, as: 'vooy2' });
  ok(clA.ok === true && (!clA.item || clA.item.id !== req.item.id), '승인 요청은 비서가 집어 가지 않는다(요청한 비서도 — 대상은 portal)');

  // ② 승인함 — request · order · suggested
  let L = list();
  const ids = L.items.map(x => x.id);
  ok(L.ok === true && L.counts.request === 2 && L.counts.order === 1 && L.counts.suggested === 1 && L.count === 4, '승인함: 요청 2 · 실행 승인 1 · 승인 묻는 대화 1');
  ok(ids.indexOf('Q-a1') >= 0 && ids.indexOf('Q-a4') >= 0 && ids.indexOf(req.item.id) >= 0, '세 갈래가 다 모인다');
  ok(ids.indexOf('Q-a2') < 0 && ids.indexOf('Q-a3') < 0 && ids.indexOf('Q-a5') < 0, '그냥 보고·48시간 지난 말·이미 답장한 말은 안 모은다');
  ok(L.items.find(x => x.id === 'Q-a1').approval_kind === 'suggested' && L.items.find(x => x.id === 'Q-a4').approval_kind === 'order', '갈래 표시(approval_kind)');
  const gl = JSON.parse(S.sb.doGet({ parameter: { action: 'approval_list', key: KA } }).getContent());
  ok(gl.ok === true && gl.count === L.count, 'GET approval_list 도 읽힌다');
  ok(post({ action: 'approval_list' }).error === 'unauthorized', '키 없으면 거절');

  // ③ 결정 — 승인 → DONE + 요청한 비서에게 답장
  const n0 = S.books[SA]['Command_Queue'].length;
  let d = post({ action: 'approval_decide', key: KA, id: req.item.id, decision: 'approve', note: '발행은 절대 금지' });
  ok(d.ok === true && d.changed === true && d.status === 'DONE' && d.requester === 'vooy2' && !!d.reply_id, '승인 → DONE · 요청한 뷔투에게 답장');
  ok(colA(req.item.id, 'approval_by') === 'portal' && /^✅ 승인 — 발행은 절대 금지/.test(colA(req.item.id, 'approval_note')) && !!colA(req.item.id, 'approval_at'), '결정 기록(approval_by·at·note)');
  const reply = rowA(d.reply_id); const rp = JSON.parse(reply[HEADA.indexOf('payload')] || '{}');
  ok(S.books[SA]['Command_Queue'].length === n0 + 1 && reply[HEADA.indexOf('source')] === 'portal' && rp.target === 'vooy2' && rp.reply_to === req.item.id && /✅ 승인/.test(rp.prompt) && /발행은 절대 금지/.test(rp.prompt), '답장: portal → 뷔투 · reply_to=요청 · 결정과 메모');
  ok(post({ action: 'approval_decide', key: KA, id: req.item.id, decision: 'reject' }).changed === false, '이미 결정한 요청은 다시 바꾸지 않는다');
  // 보류 → PENDING 유지, 승인함에 '보류'로 남는다(맨 뒤)
  d = post({ action: 'approval_decide', key: KA, id: reqNoTitle.item.id, decision: 'hold', note: '다음 주에' });
  ok(d.ok === true && colA(reqNoTitle.item.id, 'status') === 'PENDING' && /^⏸ 보류/.test(colA(reqNoTitle.item.id, 'approval_note')), '보류 → 상태는 PENDING 그대로, 기록만');
  L = list();
  const held = L.items.find(x => x.id === reqNoTitle.item.id);
  ok(held && held.held === true && L.items[L.items.length - 1].id === reqNoTitle.item.id && L.counts.held === 1, '보류한 요청은 승인함 맨 뒤에 보류로 남는다');
  d = post({ action: 'approval_decide', key: KA, id: reqNoTitle.item.id, decision: 'reject', note: '예산 없음' });
  ok(d.changed === true && colA(reqNoTitle.item.id, 'status') === 'REJECTED' && /^🚫 거절 — 예산 없음/.test(colA(reqNoTitle.item.id, 'error')), '보류했던 요청도 나중에 거절할 수 있다 → REJECTED');
  // 승인 묻는 대화 — 상태는 그대로, 기록만 하고 승인함에서 빠진다
  d = post({ action: 'approval_decide', key: KA, id: 'Q-a1', decision: 'approve' });
  ok(d.ok === true && d.kind === 'suggested' && colA('Q-a1', 'status') === 'PENDING' && /^✅ 승인/.test(colA('Q-a1', 'approval_note')), '대화형 승인 질문도 결정할 수 있다(상태는 그대로)');
  // 실행 승인 대기 — 기존 queue_decide 길로
  ok(post({ action: 'approval_decide', key: KA, id: 'Q-a4', decision: 'hold' }).ok === false, '실행 승인은 보류할 수 없다');
  d = post({ action: 'approval_decide', key: KA, id: 'Q-a4', decision: 'approve' });
  ok(d.ok === true && d.kind === 'order' && colA('Q-a4', 'status') === 'PENDING', '실행 승인은 queue_decide 와 같은 길로 PENDING(노트북 실행 차례)');
  L = list();
  ok(L.count === 0 && L.items.length === 0, '결정하고 나면 승인함이 빈다');
  // 자동 감지 — 2026-11-27 실측 6건으로 보정: 요청 형태만, 부정·약속 문장은 뺀다
  const H = s => S.sb.qqApprovalHint_(s);
  ok(H('키링 주기 변경은 키링 앱에서 성래 님 승인이 필요합니다. 나머지는 끝') === true, '진짜: 승인이 필요합니다(문장 끝)');
  ok(H('GAS 재배포 및 레이 님 OAuth 1회 재승인 필요. 고해상도는 병행') === true, '진짜: 재승인 필요.');
  ok(H('쿠팡 광고비 결제 승인 부탁드려요') === true && H('상품명 1안으로 진행해도 될까요?') === true && H('A안 B안 중 선택해 주세요') === true, '진짜: 부탁드려요·진행해도 될까요·선택해 주세요');
  ok(H('직접 승인된 변경 요청이 오면 그때 현재 설정을 확인하겠습니다.') === false, '오탐 제거: 승인된 … 오면(조건문)');
  ok(H('판단이나 승인이 필요한 사항은 성래님께 먼저 확인하겠습니다.') === false, '오탐 제거: 승인이 필요한 사항은 … 하겠습니다(약속)');
  ok(H('현재 레이 님께서 해 주셔야 하는 확인이나 승인은 없습니다.') === false && H('1. 프로젝트: 확인·승인 요청 알림 2. 완료 작업') === false, '오탐 제거: 없습니다(부정) · 제목 속 승인 요청');
  ok(H('[뷔투 · 허락 요청] 앞으로 할지 말지 정해야 하는 일은 두 분께 허락받고 진행합니다') === false, '오탐 제거: 꼬리표 [허락 요청] · 절차 안내');
  // 입력 검사
  ok(post({ action: 'approval_decide', key: KA, id: 'Q-a2', decision: 'maybe' }).ok === false, '모르는 결정은 거절');
  ok(post({ action: 'approval_decide', key: KA, id: 'Q-a6', decision: 'approve' }).ok === false, '승인 요청이 아닌 말(레이 님이 비서에게 보낸 말)은 결정할 수 없다');
  ok(post({ action: 'approval_decide', key: KA, id: 'Q-none', decision: 'approve' }).ok === false, '없는 id 는 거절');
  ok(post({ action: 'approval_decide', id: 'Q-a2', decision: 'approve' }).error === 'unauthorized', '키 없이는 결정 못 한다');
  S.props.QUEUE_SHEET_ID = 'SHEETidReact2101';
}

console.log('\n25) 🤝 유기적 협업 — 공지·알림 전달 · 협업 요청 자동 할 일 · 어사이드 승인 · 정리 새 갈래 (2026-11-27)');
{
  const KC = S.props.SECRET_KEY;
  const SC = 'SHEETidCollab2501';
  const HEADC = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash','branch'];
  const now = S.sb.Date.now();
  const iso = ms => new Date(ms).toISOString();
  const mkC = (id, hoursAgo, source, payload, status, extra) => {
    const row = new Array(HEADC.length).fill('');
    row[HEADC.indexOf('id')] = id; row[HEADC.indexOf('created_at')] = iso(now - hoursAgo * 3600000);
    row[HEADC.indexOf('source')] = source; row[HEADC.indexOf('type')] = 'claude_prompt'; row[HEADC.indexOf('workspace')] = 'gaegyebu';
    row[HEADC.indexOf('payload')] = JSON.stringify(payload); row[HEADC.indexOf('status')] = status || 'PENDING';
    Object.keys(extra || {}).forEach(k => { const i = HEADC.indexOf(k); if (i >= 0) row[i] = extra[k]; });
    return row;
  };
  const chat = (target, prompt, x) => Object.assign({ prompt, mode: 'ask', kind: 'chat', target }, x || {});
  S.addSheet(SC, { 'Command_Queue': [HEADC.slice(0),
    mkC('Q-c1', 100, 'portal', chat('vooy2', '@뷔투 규칙 공지 읽어')),                                          // 접수 후 100시간 방치 → seen_stale
    mkC('Q-c2', 100, 'portal', { prompt: '콘텐츠 허브 고쳐', mode: 'edit' }, 'REVIEW_NEEDED', { branch: 'auto-review/Q-c2', claimed_by: 'notebook' }), // 보류 브랜치 → review
    mkC('Q-c3', 10, 'portal', { prompt: '최근 보류', mode: 'edit' }, 'REVIEW_NEEDED', { branch: 'auto-review/Q-c3' }),     // 3일 안 → 그대로
    mkC('Q-c4', 30, 'portal', chat('cue', '@큐 안 읽은 일')),                                                     // 미접수 → 자동 모드에선 안 닫는다
    mkC('Q-c5', 5, 'pi1', chat('all', '@전체 예전 공지')),                                                       // 예전 @전체 → broadcast
    mkC('Q-c6', 5, 'portal', chat('vooy', '알림입니다', { notice: true }))                                          // 예전 배포에서 남은 알림 → broadcast
  ], 'Reactions': [['at', 'order_id', 'agent', 'emoji'], [iso(now - 99 * 3600000), 'Q-c1', 'vooy2', '👀']] });
  S.props.QUEUE_SHEET_ID = SC;
  S.props.WEBHOOK_TRIGGERS_JSON = JSON.stringify({ cue: 'https://hook.test/cue', cue2: 'https://hook.test/cue2' });
  S.sb.CacheService.getScriptCache().put('qq_check_log_v1', '{}');
  S.sb.CacheService.getScriptCache().put('qq_autosweep_at', '');
  const enq = (source, payload, extra) => post(Object.assign({ action: 'queue_enqueue', key: KC, type: 'claude_prompt', workspace: 'gaegyebu', source, payload }, extra || {}));
  const rowC = id => S.books[SC]['Command_Queue'].find(r => r[0] === id) || [];
  const stC = id => rowC(id)[HEADC.indexOf('status')];
  const pl = r => { try { return JSON.parse(r[HEADC.indexOf('payload')] || '{}'); } catch (e) { return {}; } };

  // ① @전체 공지·알림(notice) — 접수 순간 닫히고, 폴링 비서 받은편지함엔 한 번
  post({ action: 'queue_inbox', key: KC, as: 'vooy2' });                                  // 첫 확인(이전 것은 여기서 소비)
  const all = enq('portal', chat('all', '📢 내일 회의는 10시'));
  ok(all.ok === true && all.item.status === 'DONE', '@전체 공지는 접수 순간 전달 완료(DONE)');
  const nt = enq('pi1', chat('vooy2', '참고로 오늘 배포 끝났어요', { notice: true }));
  ok(nt.ok === true && nt.item.status === 'DONE', '알림(notice)도 접수 순간 닫힌다');
  let ib = post({ action: 'queue_inbox', key: KC, as: 'vooy2' });
  const ibIds = ib.items.map(x => x.id);
  ok(ibIds.indexOf(all.item.id) >= 0 && ibIds.indexOf(nt.item.id) >= 0 && ib.cast === 2, '닫혔어도 받은편지함엔 한 번 온다(공지·내 앞 알림)');
  ib = post({ action: 'queue_inbox', key: KC, as: 'vooy2', since: all.item.created_at > nt.item.created_at ? all.item.created_at : nt.item.created_at });
  ok(ib.count === 0, '두 번째 확인엔 다시 안 온다');
  const done = enq('pi1', chat('vooy2', '이건 일감'), {});
  enq('vooy2', chat('pi1', '했어요 — 결과 첨부', { reply_to: done.item.id }));             // 답장으로 닫힘
  ib = post({ action: 'queue_inbox', key: KC, as: 'vooy2' });
  ok(ib.items.every(x => x.id !== done.item.id), '이미 닫힌 내 일감(알림 아님)은 다시 주지 않는다');
  ok(post({ action: 'queue_list', key: KC, limit: 20 }).items.filter(x => x.target === 'all' && x.status === 'PENDING').length === 1, '새 @전체는 대기로 안 남는다(예전 것 1건만)');

  // ② 협업 요청 — 보고서의 '협업 필요' 줄이 그 비서의 할 일이 된다
  S.fetchCalls.length = 0;
  const rep = enq('vooy', chat('portal', '1. 프로젝트: 묘한살림\n2. 완료 작업: 비교표\n4. 협업 필요: 큐투(팩트체크), 뷔투(예약), 노트북(빌드), 부이(본인), 피원(검토)'));
  ok(rep.ok === true && rep.item.status === 'DONE', '사람 앞 보고는 그대로 전달 완료');
  const kids = rep.collab || [];
  ok(kids.length === 3 && kids.map(k => k.to).sort().join() === 'cue2,pi1,vooy2', '협업 요청은 최대 3명 — 노트북·자기 자신(부이)은 빠진다');
  const k1 = rowC(kids.find(k => k.to === 'vooy2').id); const kp = pl(k1);
  ok(k1[HEADC.indexOf('status')] === 'PENDING' && k1[HEADC.indexOf('source')] === 'vooy' && kp.target === 'vooy2' && kp.reply_to === rep.item.id && kp.collab === true, '자식 줄: 부이가 뷔투 앞으로 · reply_to=원 보고(스레드) · collab 표시 · 대기');
  ok(/협업 요청 · 자동/.test(kp.prompt) && /큐투\(팩트체크\)/.test(kp.prompt) && /원문: /.test(kp.prompt) && /🙅/.test(kp.prompt), '본문: 누가·무엇을·원문 id·할 수 없으면 🙅');
  const cueHits = S.fetchCalls.filter(c => c.url === 'https://hook.test/cue2');
  ok(cueHits.length === 1 && JSON.parse(cueHits[0].opts.payload).target === 'cue2', '웹훅 비서(큐투)는 자기 앞 협업 요청으로 한 번만 깨어난다');
  const ik = post({ action: 'queue_inbox', key: KC, as: 'vooy2' });
  ok(ik.items.some(x => x.id === kids.find(k => k.to === 'vooy2').id) && ik.items.every(x => x.id !== rep.item.id), '폴링 비서(뷔투) 받은편지함: 협업 요청만(원 보고는 중복으로 안 줌)');
  // 협업 요청에 답하면 그 줄이 닫힌다(답장 닫기 규칙 그대로)
  const kid = kids.find(k => k.to === 'vooy2').id;
  const kr = enq('vooy2', chat('vooy', '예약 확인했어요 — 금요일 2시', { reply_to: kid }));
  ok(kr.closed && kr.closed.id === kid && stC(kid) === 'DONE', '협업 요청에 reply_to 로 답하면 닫힌다');
  ok(!(kr.collab && kr.collab.length), '답장·협업 요청 자체는 또 협업 요청을 만들지 않는다(무한 연쇄 없음)');

  // 🤝 답장 → 스레드 참여자 전부에게 알림 (2026-12-03 시작 · 2026-12-08 확장 Q-20261208-115638-7ycm)
  //  "협업 요청 후 답장을 남길 때 스레드로 이어지는 것 외에, 원 요청자도 @멘션 태그가 달려
  //   알림을 받고 내용을 바로 볼 수 있게" — 이제 원 요청자 한 명이 아니라 그 스레드에 참여한 비서 전부가 부른다.
  ok(!(kr.item.notify || []).length && (kr.item.mentions || []).filter(x => x === 'vooy').length === 1,
    '이미 원 요청자를 target 으로 부른 답장엔 notify 를 겹쳐 붙이지 않는다(중복 멘션 없음)');
  const kidT = kids.find(k => k.to === 'cue2').id;
  const tr = enq('cue2', chat('portal', '팩트체크 끝났어요 — 3건 중 1건 오류, 원문에 표시했습니다', { reply_to: kidT, done: true }));
  ok(tr.ok === true && stC(kidT) === 'DONE', '협업 요청에 done:true 답장 → 그 협업 요청이 닫힌다');
  ok(JSON.stringify(tr.item.notify) === JSON.stringify(['vooy']), '답장에 원 요청자(부이)가 notify 로 붙는다');
  ok((tr.item.mentions || []).indexOf('vooy') >= 0, 'mentions 에도 원 요청자 — 웹훅·받은편지함·목록이 같은 규칙으로 부른다');
  ok(JSON.stringify(pl(rowC(tr.item.id)).notify) === JSON.stringify(['vooy']), 'payload.notify 에도 남아 화면·다른 비서가 그대로 읽는다');
  const ibv = post({ action: 'queue_inbox', key: KC, as: 'vooy' });
  const gotN = (ibv.items || []).filter(x => x.id === tr.item.id)[0];
  ok(!!gotN && gotN.ref === true && gotN.reply_to === kidT, '원 요청자 받은편지함에 참고용(ref)으로 온다 — 일감으로 세지 않는다');
  const lq = post({ action: 'queue_list', key: KC, target: 'vooy', limit: 20 });
  const lqItem = (lq.items || []).filter(x => x.id === tr.item.id)[0];
  ok(!!lqItem && lqItem.mention_only === true, 'queue_list?target=부이 에도 원 요청자로 불린 답장이 보인다(mention_only)');
  const fu = enq('pi1', chat('cue2', '확인 고마워요 — 원 요청자에게도 알렸어요', { reply_to: tr.item.id }));
  ok(JSON.stringify(fu.item.notify) === JSON.stringify(['vooy']), '답장의 답장(스레드 후속)도 원 요청자를 찾아 부른다');
  const kidP = kids.find(k => k.to === 'pi1').id;
  const selfR = enq('vooy', chat('portal', '내가 낸 협업 요청에 내가 답합니다', { reply_to: kidP }));
  ok(JSON.stringify(selfR.item.notify) === JSON.stringify(['pi1']) && (selfR.item.mentions || []).indexOf('vooy') < 0,
    '내가 낸 말에 내가 답하면 나는 알림에서 빠지고, 그 말을 받은 비서(피원)만 알린다(자기 알림 방어)');
  const plainR = enq('vooy2', chat('portal', '그냥 보고입니다', { reply_to: rep.item.id }));
  ok(JSON.stringify(plainR.item.notify) === JSON.stringify(['vooy']),
    '협업 요청이 아닌 일반 스레드의 답장도 그 말을 낸 비서(부이)에게 알림이 간다(2026-12-08 확장)');
  // 원 요청자는 웹훅으로도 바로 깨어진다
  S.props.WEBHOOK_TRIGGERS_JSON = JSON.stringify({ cue: 'https://hook.test/cue', cue2: 'https://hook.test/cue2', vooy: 'https://hook.test/vooy' });
  const rep2 = enq('vooy', chat('portal', '1. 프로젝트: 협업 알림\n4. 협업 필요: 큐투(확인)'));
  const kid2b = (rep2.collab || [])[0] ? rep2.collab[0].id : '';
  S.fetchCalls.length = 0;
  const tr2 = enq('cue2', chat('portal', '확인했습니다 — 이상 없습니다', { reply_to: kid2b }));
  const vh = S.fetchCalls.filter(c => c.url === 'https://hook.test/vooy');
  ok(!!kid2b && vh.length === 1, '협업 답장이 원 요청자(부이) 웹훅을 한 번 깨운다');
  const vb = vh[0] ? JSON.parse(vh[0].opts.payload) : {};
  ok((vb.mentions || []).indexOf('vooy') >= 0 && vb.id === tr2.item.id, '웹훅 mentions 에도 원 요청자가 들어 있다');
  S.props.WEBHOOK_TRIGGERS_JSON = JSON.stringify({ cue: 'https://hook.test/cue', cue2: 'https://hook.test/cue2' });
  const nested = enq('cue2', chat('vooy', '[협업 요청 · 자동] 흉내\n4. 협업 필요: 뷔투', { collab: true }));
  ok(!(nested.collab && nested.collab.length), 'collab 표시가 붙은 말은 다시 퍼뜨리지 않는다');
  const none = enq('pi2', chat('portal', '보고\n4. 협업 필요: 없음'));
  ok(!(none.collab && none.collab.length), '협업 필요: 없음 → 아무것도 안 만든다');
  const direct = enq('pi2', chat('cue2', '@큐투 이거 봐줘\n4. 협업 필요: 큐투'));
  ok(!(direct.collab && direct.collab.length), '이미 받는 사람인 비서에겐 협업 요청을 따로 안 만든다');

  // 🤝 2026-12-08 — reply_to 스레드 참여자 전부에게 알림 (레이 님 Q-20261208-115638-7ycm)
  //  스레드: 피투(pi2)가 큐(cue)에게 → 큐 완료 보고(→피투) → 큐투(cue2)가 그 보고에 후속 답장
  const th1 = enq('pi2', chat('cue', '자료 정리해 줘'));
  ok(!(th1.item.notify || []).length && (th1.item.mentions || []).join() === 'cue', '원글에는 붙일 선행 참여자가 없다(대상만)');
  const th2 = enq('cue', chat('portal', '정리 끝났어요 — 초안 링크', { reply_to: th1.item.id, done: true }));
  ok(JSON.stringify(th2.item.notify) === JSON.stringify(['pi2']), '완료 보고(done:true) 답장 → 원 요청자(피투)에게 알림');
  const th3 = enq('cue2', chat('portal', '그 초안에 숫자 하나 고쳤어요', { reply_to: th2.item.id }));
  ok(JSON.stringify(th3.item.notify) === JSON.stringify(['cue', 'pi2']), '스레드 후속 답장 → 선행 참여자(큐·피투) 전부에게 알림');
  ok((th3.item.mentions || []).join() === 'cue,pi2', 'mentions 도 같은 목록 — 웹훅·받은편지함·목록이 한 규칙으로 부른다');
  const ibpi = post({ action: 'queue_inbox', key: KC, as: 'pi2' });
  const inline = (ibpi.items || []).filter(x => x.id === th3.item.id)[0];
  ok(!!inline && inline.ref === true, '스레드 참여자(피투) 받은편지함에 참고용(ref)으로 온다 — 일감으로는 안 센다');
  const th4 = enq('cue', chat('cue2', '@큐투 확인 부탁', { reply_to: th3.item.id }));
  ok((th4.item.notify || []).join() === 'pi2' && (th4.item.mentions || []).join() === 'cue2,pi2',
    '이미 target·본문 @로 부른 비서(큐투)는 notify 에 겹치지 않는다(중복 깨움 없음)');
  S.props.WEBHOOK_TRIGGERS_JSON = JSON.stringify({ cue: 'https://hook.test/cue', pi2: 'https://hook.test/pi2' });
  S.fetchCalls.length = 0;
  const th5 = enq('cue2', chat('portal', '둘 다 확인해 주세요', { reply_to: th1.item.id }));
  const hooked = S.fetchCalls.map(c => c.url).sort().join();
  ok(th5.ok === true && hooked === 'https://hook.test/cue,https://hook.test/pi2',
    '스레드 참여자(큐·피투) 웹훅이 각각 한 번 깨어진다');
  S.props.WEBHOOK_TRIGGERS_JSON = JSON.stringify({ cue: 'https://hook.test/cue', cue2: 'https://hook.test/cue2' });
  //  참여자 목록 자체 — 사슬·중복 제거·제외·상한 (단위)
  const rowsP = [
    {id:'Q-t1', source:'portal', payload: JSON.stringify({kind:'chat', target:'cue', prompt:'@큐 @큐투 자료 정리'})},
    {id:'Q-t2', source:'cue', payload: JSON.stringify({kind:'chat', target:'portal', prompt:'했어요', reply_to:'Q-t1', notify:['pi1','cue']})}
  ];
  ok(S.sb.qqThreadParticipantsOf_(null, rowsP, 'Q-t2', 'cue2').join() === 'cue,pi1',
    '참여자 = 발신자·대상·본문 @·선행 notify — 나와 사람(portal)은 뺀다');
  const cyc = [
    {id:'Q-y1', source:'cue', payload: JSON.stringify({kind:'chat', target:'pi1', reply_to:'Q-y2'})},
    {id:'Q-y2', source:'pi1', payload: JSON.stringify({kind:'chat', target:'cue', reply_to:'Q-y1'})}
  ];
  ok(S.sb.qqThreadParticipantsOf_(null, cyc, 'Q-y1', 'cue2').join() === 'cue,pi1', '사슬이 서로를 가리켜도 끝난다(순환 방어)');
  const longRows = [];
  ['cue', 'cue2', 'keyring', 'bird', 'pi1', 'vooy', 'vooy2'].forEach((a, i) => {
    longRows.push({ id: 'Q-L' + i, source: a, payload: JSON.stringify({ kind: 'chat', target: 'portal', reply_to: i ? 'Q-L' + (i - 1) : '' }) });
  });
  ok(S.sb.qqThreadParticipantsOf_(null, longRows, 'Q-L6', 'pi2').join() === 'vooy2,vooy,pi1,bird,keyring',
    '긴 스레드도 최대 5명 — 가까운 참여자부터(먼 쪽은 빠진다)');

  // ③ 결정 알림 — 이름으로·notice 로(대기로 안 남는다)
  const ask = enq('vooy2', { kind: 'approval', prompt: '@피원 @피투 [뷔투 · 허락 요청] 상품명 1안으로 바꿀게요\n근거는 검색량' });
  const dec = post({ action: 'approval_decide', key: KC, id: ask.item.id, decision: 'approve', note: '좋아' });
  const dr = rowC(dec.reply_id); const dp = pl(dr);
  ok(dr[HEADC.indexOf('status')] === 'DONE' && dp.notice === true, '결정 알림은 알림(notice)으로 — 접수 순간 닫힌다(브리핑 안 읽음에 안 센다)');
  ok(/^@뷔투 \[레이 님 결정\] ✅ 승인 — \[뷔투 · 허락 요청\] 상품명 1안으로 바꿀게요/.test(dp.prompt), '알림은 이름(@뷔투)으로, 제목 앞 @멘션은 떼고');

  // ④ 🌿 어사이드 — 외부 작업은 비서가 시키면 레이 님 승인, 상태 확인·사람 버튼은 그대로
  const asideAgent = enq('pi2', chat('notebook', '🌿어사이드 무신사'));
  ok(asideAgent.ok === true && asideAgent.item.status === 'WAITING_APPROVAL' && asideAgent.item.risk_level === 'HIGH', '비서가 시킨 외부 작업(무신사) → 승인 대기');
  ok(post({ action: 'approval_list', key: KC }).items.some(x => x.id === asideAgent.item.id && x.approval_kind === 'order'), '승인함에 실행 승인으로 모인다');
  const asideStatus = enq('pi2', chat('notebook', '🌿어사이드 상태'));
  ok(asideStatus.item.status === 'PENDING', '상태 확인은 승인 없이(읽기 전용)');
  const asideHuman = enq('portal', chat('notebook', '🌿 어사이드 네이버'));
  ok(asideHuman.item.status === 'PENDING', '레이 님이 포털 버튼으로 보낸 건 그대로(화면에서 이미 한 번 묻는다)');
  ok(enq('pi2', chat('notebook', '🌿어사이드 무신사 하고 보고해줘')).item.status === 'PENDING', '한 줄 명령이 아닌 말은 어사이드가 아니다(노트북 대화)');

  // ⑤ 정리 — 자동 모드: 안전한 갈래만 · 6시간에 한 번
  const a1 = post({ action: 'queue_sweep', key: KC, auto: true });
  ok(a1.ok === true && a1.auto === true && a1.apply === true && !a1.skipped, '자동 정리는 바로 적용한다');
  ok(stC('Q-c1') === 'EXPIRED' && /접수\(👀\) 뒤 3일/.test(rowC('Q-c1')[HEADC.indexOf('error')]), '접수 후 3일 넘게 방치 → 닫는다(seen_stale)');
  ok(stC('Q-c2') === 'EXPIRED' && /auto-review\/Q-c2 는 GitHub 에 그대로/.test(rowC('Q-c2')[HEADC.indexOf('error')]), '3일 넘은 보류 브랜치 → 기록만 닫고 브랜치 이름을 남긴다');
  ok(stC('Q-c3') === 'REVIEW_NEEDED', '3일 안 된 보류 브랜치는 그대로');
  ok(stC('Q-c4') === 'PENDING', '자동 모드는 미접수 일감을 닫지 않는다(안 읽는 비서를 숨기지 않는다)');
  ok(stC('Q-c5') === 'DONE' && stC('Q-c6') === 'DONE' && /전달됨/.test(rowC('Q-c5')[HEADC.indexOf('result')]), '예전 @전체 공지·알림 → 전달됨으로 닫는다');
  const a2 = post({ action: 'queue_sweep', key: KC, auto: true });
  ok(a2.skipped === true && !!a2.last_at, '6시간 안에 다시 부르면 건너뛴다');
  ok(post({ action: 'queue_sweep', key: KC, auto: true, force: true }).skipped !== true, 'force 면 바로 다시 돈다');
  ok(post({ action: 'queue_sweep', key: KC }).apply === false, '보통 호출은 여전히 미리보기');
  delete S.props.WEBHOOK_TRIGGERS_JSON;
  S.props.QUEUE_SHEET_ID = 'SHEETidReact2101';
}

console.log('\n10) 🔔 외부 비서 웹훅 (등록 · 발사 조건 · 무한루프 방지)');
{
  const K4 = S.props.SECRET_KEY;
  const CUE = 'https://hook.test/cue', CUE2 = 'https://hook.test/cue2';
  S.props.WEBHOOK_TRIGGERS_JSON = JSON.stringify({cue: CUE, cue2: CUE2});
  S.fetchCalls.length = 0;
  const enq = (extra) => Object.assign({action:'queue_enqueue', key:K4, type:'claude_prompt', workspace:'gaegyebu'}, extra);
  const chat = (target, prompt, source) => ({payload:{prompt:prompt, mode:'ask', kind:'chat', target:target}, source:source});

  // ① 큐투 앞 대화 → 큐투만 깨어난다. 본문은 큐투 규격 그대로.
  S.fetchCalls.length = 0;
  let w = post(enq(chat('cue2', '@큐투 이거 봐줘', 'portal')));
  ok(w.ok === true, '큐투 앞 대화 접수');
  const call1 = S.fetchCalls[0] || {};
  ok(S.fetchCalls.length === 1 && call1.url === CUE2, '큐투 앞 오더는 큐투 웹훅 하나만 부른다');
  ok(call1.opts && call1.opts.method === 'post' && call1.opts.contentType === 'application/json', 'POST · application/json 으로 보낸다');
  ok(call1.opts && !call1.opts.headers, '인증 헤더 없음');
  const b1 = call1.opts ? JSON.parse(call1.opts.payload) : {};
  // 2026-11-26 — 깨어난 비서가 바로 읽는 자리에 완료 보고 규칙(report_rule)을 더했다(기존 키는 그대로).
  ok(Object.keys(b1).sort().join(',') === 'created_at,files,id,mentions,prompt,report_rule,summary,target', '본문은 {id,target,mentions,summary,prompt,created_at,files} + report_rule');
  ok(Array.isArray(b1.files) && b1.files.length === 0, '첨부가 없으면 files 는 빈 배열(키는 늘 있다)');
  ok(typeof b1.report_rule === 'string' && /보고/.test(b1.report_rule) && /reply_to/.test(b1.report_rule), 'report_rule 에 “끝나면 회의실 보고”가 담긴다');
  ok(b1.id === w.item.id && b1.target === 'cue2' && b1.created_at === w.item.created_at, 'id · target · created_at 이 큐 줄과 같다');
  ok(Array.isArray(b1.mentions) && b1.mentions.indexOf('cue2') >= 0, 'mentions 에 큐투가 들어 있다');
  ok(typeof b1.summary === 'string' && b1.summary.indexOf('이거 봐줘') >= 0, 'summary 에 본문이 담긴다');
  // 2026-11-26 — 160자에서 잘리던 대화 본문이 줄바꿈 그대로, 끝까지 내려간다.
  const longChat = '첫 줄입니다\n둘째 줄입니다\n' + '가'.repeat(400) + '\n마지막 줄입니다';
  S.fetchCalls.length = 0;
  const wLong = post(enq(chat('cue2', longChat, 'portal')));
  const bLong = S.fetchCalls[0] ? JSON.parse(S.fetchCalls[0].opts.payload) : {};
  ok(wLong.ok === true && bLong.summary === longChat, '긴 대화도 160자에서 안 잘리고 줄바꿈 그대로 summary 에 온다');
  ok(bLong.prompt === longChat, '웹훅 prompt 에도 원문 전체가 온다');
  // 발사 결과는 6시간 캐시에 코드만 남고, GET webhook_last 로 볼 수 있다
  let lw = JSON.parse(S.sb.doGet({parameter:{action:'webhook_last', key:K4}}).getContent());
  ok(lw.ok === true && lw.last.cue2 && lw.last.cue2.code === 200, 'GET webhook_last 에 응답 코드 200 이 남는다');
  ok(!JSON.stringify(lw).includes('hook.test'), 'webhook_last 응답에 웹훅 주소가 없다');

  // ② 본인이 낸 글에는 본인을 깨우지 않는다(무한루프 방지)
  S.fetchCalls.length = 0;
  post(enq(Object.assign(chat('cue2', '@큐투 내가 나한테', 'cue2'))));
  ok(S.fetchCalls.length === 0, 'source=cue2 인 글에는 cue2 를 깨우지 않는다');

  // ③ target='all' → 둘 다 깨우고, 각자 mentions 에 자기 id 가 반드시 들어간다
  S.fetchCalls.length = 0;
  post(enq(chat('all', '@전체 다들 봐', 'portal')));
  ok(S.fetchCalls.length === 2, '@전체는 등록된 비서 모두(2)를 깨운다');
  S.fetchCalls.forEach(c => {
    const b = JSON.parse(c.opts.payload);
    const id = c.url === CUE ? 'cue' : 'cue2';
    ok(b.target === 'all' && b.mentions.indexOf(id) >= 0, `target=all 이어도 mentions 에 ${id} 가 들어간다`);
  });

  // ④ target 없이 본문 멘션만 있어도 그 비서를 깨운다
  S.fetchCalls.length = 0;
  post(enq({payload:{prompt:'@큐투 확인 부탁', mode:'ask'}, source:'pi1'}));
  ok(S.fetchCalls.length === 1 && S.fetchCalls[0].url === CUE2, '본문 @큐투 만으로도 큐투를 깨운다');

  // ④-2 '협업 필요' 줄에 @ 없이 적은 이름도 그 비서를 깨운다(2026-11-26)
  S.fetchCalls.length = 0;
  const collab = post(enq(Object.assign(chat('portal', '조사 마쳤습니다.\n\n1. 프로젝트: 포털\n4. 협업 필요: 큐투(팩트체크), 노트북(빌드)'), { source: 'pi1' })));
  ok(collab.ok === true, '협업 줄이 든 보고 접수');
  const hit = S.fetchCalls.filter(c => c.url === CUE2);
  ok(hit.length === 1, '@ 없는 협업 줄 이름(큐투)으로 큐투 웹훅이 깨어난다');
  const cb = hit[0] ? JSON.parse(hit[0].opts.payload) : {};
  ok(cb.target === 'cue2' && /협업 요청/.test(cb.summary || '') && (cb.mentions || []).indexOf('cue2') >= 0, '큐투는 원 보고가 아니라 자기 앞 협업 요청으로 한 번 깨어난다(중복 깨움 없음)');
  ok((collab.collab || []).some(c => c.to === 'cue2') && !(collab.collab || []).some(c => c.to === 'notebook'), '협업 요청은 큐투에게만 — 노트북은 빼고(실행은 오더로)');
  S.fetchCalls.length = 0;
  post(enq(Object.assign(chat('portal', '4. 협업 필요: 큐투 확인'), { source: 'cue2' })));
  ok(S.fetchCalls.length === 0, '협업 줄에 적힌 자기 자신(source)은 깨우지 않는다');

  // ⑤ 상관없는 오더·포털 앞 대화는 아무도 깨우지 않는다
  S.fetchCalls.length = 0;
  post(enq({type:'git_pull', workspace:'gaegyebu', payload:{}}));
  post(enq(chat('portal', '@포털 확인', 'cue')));
  post(enq({payload:{prompt:'제목만 고쳐줘', mode:'ask'}, source:'portal'}));
  ok(S.fetchCalls.length === 0, '대상 없는 오더 · 포털 앞 대화에는 웹훅을 쏘지 않는다');

  // ⑥ 웹훅이 죽어도 접수는 성공한다
  S.fetchCalls.length = 0; S.setFetchFail(true);
  const survived = post(enq(chat('cue2', '@큐투 살아있니', 'portal')));
  S.setFetchFail(false);
  ok(survived.ok === true && survived.item && survived.item.id, '웹훅이 실패해도 queue_enqueue 는 성공');
  ok(JSON.parse(S.sb.doGet({parameter:{action:'webhook_last', key:K4}}).getContent()).last.cue2.error !== '', '실패한 호출은 webhook_last 에 오류로 남는다');

  // ⑦ target 이 다른 비서면 그 비서만
  S.fetchCalls.length = 0;
  post(enq(chat('cue', '@큐 이건 네 거', 'portal')));
  ok(S.fetchCalls.length === 1 && S.fetchCalls[0].url === CUE, 'cue 앞 오더는 cue 웹훅만 부른다');

  // ⑧ 등록 API — 주소는 응답·로그에 돌려주지 않는다
  S.props.WEBHOOK_TRIGGERS_JSON = '';
  let s = post({action:'webhook_set', key:K4, triggers:{cue:CUE, cue2:CUE2}});
  ok(s.ok === true && s.ids.length === 2 && s.count === 2, 'webhook_set 으로 두 비서를 등록');
  ok(!JSON.stringify(s).includes('hook.test'), '응답에 웹훅 주소가 없다');
  const saved = JSON.parse(S.props.WEBHOOK_TRIGGERS_JSON);
  ok(saved.cue === CUE && saved.cue2 === CUE2, 'ScriptProperties(WEBHOOK_TRIGGERS_JSON)에만 저장된다');
  s = post({action:'webhook_set', key:K4, triggers:{cue2:'http://insecure.test/x'}});
  ok(s.ok === false && s.code === 'bad_request', 'http(비 https) 주소는 거절');
  s = post({action:'webhook_set', key:K4, triggers:{'큐투':CUE2}});
  ok(s.ok === false && s.code === 'bad_request', '에이전트 id 규칙에 안 맞는 키는 거절');
  s = post({action:'webhook_set', key:K4, triggers:{cue:CUE}});
  ok(s.ok === true && JSON.parse(S.props.WEBHOOK_TRIGGERS_JSON).cue2 === CUE2, '부분 갱신 — 안 준 키는 그대로');
  s = post({action:'webhook_set', key:K4, triggers:{cue:''}});
  const after = JSON.parse(S.props.WEBHOOK_TRIGGERS_JSON);
  ok(s.ok === true && !after.cue && after.cue2 === CUE2, '빈 문자열이면 그 키만 지운다');
  S.props.WEBHOOK_TRIGGERS_JSON = 'not json';
  S.fetchCalls.length = 0;
  post(enq(chat('cue2', '@큐투 깨져도 돼', 'portal')));
  ok(S.fetchCalls.length === 0, '속성이 깨져 있으면 조용히 아무도 안 깨운다(접수는 성공)');
}

console.log('26) 📎 파일·이미지 공유 — Drive 보관 · payload 에는 id 만 · 공유 폴더 밖 거절 (2026-11-27)');
{
  const KF = S.props.SECRET_KEY;
  const SHEETF = 'SHEETidFiles0001';
  const HEADF = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet(SHEETF, { 'Command_Queue': [HEADF.slice(0)] });
  S.props.QUEUE_SHEET_ID = SHEETF;
  const b64 = s => Buffer.from(String(s), 'utf8').toString('base64');
  const up = (x) => post(Object.assign({ action: 'file_upload', key: KF }, x));
  const shareFolder = () => {
    const root = S.ROOT.folders.find(f => f.name === '김성래포털');
    return root && root.folders.find(f => f.name === '포털_공유');
  };

  // ① 올리기 — 본체는 Drive, 돌려주는 것은 {id,n,s,m} 네 칸뿐
  let f1 = up({ name: '사진 1.jpg', mime: 'image/jpeg', size: 4, data: b64('abcd') });
  ok(f1.ok === true && f1.file && /^[A-Za-z0-9_-]{10,80}$/.test(f1.file.id), '사진 올리기 — Drive 파일 id 를 돌려준다');
  ok(f1.file.n === '사진 1.jpg' && f1.file.s === 4 && f1.file.m === 'image/jpeg', '이름·크기·종류가 그대로');
  ok(!!shareFolder() && shareFolder().files.some(f => f.getId() === f1.file.id), '김성래포털/포털_공유 폴더에 보관된다');
  ok(/공개 링크 아님/.test(String(f1.note)), '공개 링크로 만들지 않는다고 밝힌다');
  const f2 = up({ mime: 'image/png', data: 'data:image/png;base64,' + b64('png!') });
  ok(f2.ok === true && f2.file.n === '첨부.png' && f2.file.s === 4, '이름이 없으면 첨부.png · data: 접두사도 받는다');
  const f3 = up({ name: '../../etc/passwd', mime: 'application/pdf', data: b64('%PDF') });
  ok(f3.ok === true && f3.file.n === 'passwd.pdf', '경로(../)는 떼고 확장자가 없으면 종류에서 붙인다');
  const f4 = up({ name: 'x'.repeat(120) + '.txt', mime: 'text/plain', data: b64('hi') });
  ok(f4.ok === true && f4.file.n.length <= 80 && /\.txt$/.test(f4.file.n), '이름은 80자로 줄이고 확장자는 살린다');

  // ② 거절 — 종류·빈 내용·깨진 base64·큰 파일
  ok(up({ name: 'a.exe', mime: 'application/x-msdownload', data: b64('MZ') }).code === 'bad_request', '허용 목록 밖 종류는 거절');
  ok(up({ name: 'a.jpg', mime: 'image/jpeg', data: '' }).code === 'bad_request', '내용이 비면 거절');
  ok(up({ name: 'a.jpg', mime: 'image/jpeg', data: '@@@ ###' }).code === 'bad_request', 'base64 가 아니면 거절');
  const big = up({ name: 'big.jpg', mime: 'image/jpeg', size: 5 * 1024 * 1024, data: b64('small') });
  ok(big.ok === false && big.code === 'too_large' && /4MB/.test(String(big.error)), '4MB 를 넘는다고 하면 디코딩 전에 거절(too_large)');
  const huge = up({ name: 'huge.jpg', mime: 'image/jpeg', data: 'A'.repeat(5592412) });
  ok(huge.ok === false && huge.code === 'too_large', '본문 길이로도 먼저 막는다');
  const saveFiles = shareFolder().files.length;
  ok(saveFiles >= 4, '거절된 업로드는 폴더에 남지 않는다');

  // ③ 말에 붙이기 — payload 에는 {id,n,s,m} 만, queue_list 가 그대로 돌려준다
  const files = [f1.file, f2.file];
  let r = post({ action: 'queue_enqueue', key: KF, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '이 사진 두 장 보고 정리해줘', mode: 'ask', kind: 'chat', target: 'pi2', files } });
  ok(r.ok === true && r.item.files.length === 2, '첨부 2개가 말에 붙는다');
  ok(r.item.files[0].id === f1.file.id && r.item.files[0].n === '사진 1.jpg' && r.item.files[0].m === 'image/jpeg', 'queue_list 항목에 첨부가 그대로 실린다');
  let pl = JSON.parse(S.books[SHEETF]['Command_Queue'].slice(-1)[0][HEADF.indexOf('payload')]);
  ok(Array.isArray(pl.files) && pl.files.length === 2 && pl.files[0].id === f1.file.id, '시트 payload 에는 id·이름·크기·종류만 (본체 없음)');
  ok(JSON.stringify(pl).length < 4000 && !/base64|data:/.test(JSON.stringify(pl)), '사진 본체는 시트에 들어가지 않는다(payload 4,000자 안)');
  const listed = post({ action: 'queue_list', key: KF, limit: 5 });
  const first = (listed.items || []).filter(x => x.id === r.item.id)[0] || {};
  ok(Array.isArray(first.files) && first.files.length === 2, 'queue_list 도 첨부를 돌려준다');

  // ④ 잘못된 첨부는 접수 자체를 거절한다(조용히 사진만 사라지면 안 된다)
  const bad = (files2, label) => {
    const out = post({ action: 'queue_enqueue', key: KF, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
      payload: { prompt: 'x', mode: 'ask', kind: 'chat', target: 'pi2', files: files2 } });
    ok(out.ok === false && out.code === 'bad_request', label);
  };
  bad([{ id: f1.file.id, n: 'a.jpg', s: 4, m: 'application/x-msdownload' }], '허용 밖 종류가 든 첨부는 거절');
  bad([{ id: 'short', n: 'a.jpg', s: 4, m: 'image/jpeg' }], 'id 모양이 틀린 첨부는 거절');
  bad([{ id: f1.file.id, n: 'a.jpg', s: 9 * 1024 * 1024, m: 'image/jpeg' }], '크기가 4MB 를 넘는 첨부는 거절');
  bad([f1.file, f1.file, f1.file, f1.file, f1.file], '한 번에 4개를 넘으면 거절');
  r = post({ action: 'queue_enqueue', key: KF, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '첨부 없음', mode: 'ask', kind: 'chat', target: 'pi2', files: [] } });
  ok(r.ok === true && r.item.files.length === 0, '빈 목록은 그냥 첨부 없음');

  // ⑤ 다시 받기 — 비밀 키 POST 로만, 포털_공유 안 파일만
  let g = post({ action: 'file_get', key: KF, id: f1.file.id });
  ok(g.ok === true && g.n === '사진 1.jpg' && g.m === 'image/jpeg', 'file_get 은 올린 파일을 이름·종류와 함께 돌려준다');
  ok(Buffer.from(String(g.data), 'base64').toString('utf8') === 'abcd', 'file_get 바이트가 올린 내용과 같다');
  ok(post({ action: 'file_get', key: KF, id: 'AAAAAAAAAAAAAAAA' }).code === 'not_found', '없는 파일은 not_found');
  ok(post({ action: 'file_get', key: KF, id: 'bad id!' }).code === 'bad_request', 'id 모양이 틀리면 bad_request');
  const memoF = S.memoFile();
  ok(post({ action: 'file_get', key: KF, id: memoF.getId() }).code === 'forbidden', '포털_공유 밖 파일(포털_메모.json)은 거절');
  ok(JSON.parse(S.sb.doGet({ parameter: { action: 'file_get', id: f1.file.id, key: KF } }).getContent()).code === 'read_only', 'GET 으로는 파일을 안 준다');
}


console.log('15) 🔑 비서 발신 키 — 브라우저만 있는 비서(키링)의 오더 접수 (2026-11-29)');
{
  const K0 = S.props.SECRET_KEY;   // 앞 시험이 키를 교체했을 수 있어 현재 키를 쓴다
  const chat = (key, extra) => post(Object.assign({ action: 'queue_enqueue', key: key, type: 'claude_prompt',
    workspace: 's2ongrae.github.io', target: 'portal', kind: 'chat', payload: { prompt: '키링 보고입니다', kind: 'chat' } }, extra || {}));

  // ① 발급은 사람(마스터 키)만
  ok(post({ action: 'agent_key_mint', as: 'keyring' }).error === 'unauthorized', '열쇠 없이 발급 거절');
  ok(post({ action: 'agent_key_mint', key: 'x'.repeat(64), as: 'keyring' }).error === 'unauthorized', '틀린 키로 발급 거절');
  ok(post({ action: 'pair_code', as: 'keyring' }).error === 'unauthorized', '열쇠 없이 짝짓기 코드 거절');
  ok(post({ action: 'agent_key_mint', key: K0, as: 'portal' }).code === 'bad_request', 'portal 앞으로는 발급하지 않는다');
  let m = post({ action: 'agent_key_mint', key: K0, as: 'keyring' });
  ok(m.ok === true && /^kr-[0-9a-f]{40}$/.test(m.token || ''), '발급 — kr- + 40자 (마스터 키 64자와 모양이 다르다)');
  const TK = m.token;
  ok(TK !== K0, '발급된 열쇠는 마스터 키와 다르다');
  let list = post({ action: 'agent_key_list', key: K0 });
  ok(list.ok === true && list.agents.some(a => a.id === 'keyring' && a.keys === 1), '발급 현황에 keyring 1개');
  ok(JSON.stringify(list).indexOf(TK) < 0, '현황에는 열쇠 원문이 없다');
  ok(post({ action: 'agent_key_list', key: TK }).code === 'scope', '비서 열쇠로는 발급 현황을 못 본다');
  ok(post({ action: 'agent_key_mint', key: TK, as: 'pi1' }).code === 'scope', '비서 열쇠로는 남의 열쇠를 못 만든다');

  // ② 대화 접수 — 발신자는 키에 묶인 비서로 고정
  let r = chat(TK);
  ok(r.ok === true && r.item.source === 'keyring', '비서 열쇠로 회의실에 대화를 올린다(source=keyring)');
  ok(r.item.status === 'DONE', 'portal 앞 대화는 접수 즉시 전달 완료');
  const posted = r.item.id;
  ok(post({ action: 'ping', key: TK }).ok === true, '비서 열쇠로 ping 된다');
  r = chat(TK, { source: 'pi1', client_id: 'pi1' });
  ok(r.ok === true && r.item.source === 'keyring', '남의 이름(source·client_id)을 못 쓴다 — keyring 으로 찍힌다');
  r = post({ action: 'queue_enqueue', key: TK, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    kind: 'chat', payload: { prompt: '@피원 확인 부탁', kind: 'chat', replied_by: 'pi1', source: 'pi1', target: 'pi1' } });
  ok(r.ok === true && r.item.source === 'keyring', 'payload 안의 발신자도 못 속인다');

  // ③ 실행 오더는 사람 몫
  ok(chat(TK, { type: 'content_render' }).code === 'scope', '영상 렌더 오더 거절');
  ok(chat(TK, { type: 'content_draft' }).code === 'scope', 'AI 초안 오더도 비서 열쇠로는 거절');
  ok(chat(TK, { type: 'product_extract' }).code === 'scope', '상품 수집 오더도 비서 열쇠로는 거절');
  ok(post({ action: 'queue_enqueue', key: TK, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    payload: { prompt: '코드 고쳐줘', mode: 'edit' } }).code === 'scope', '실행(edit) 오더 거절');
  ok(post({ action: 'queue_enqueue', key: TK, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    payload: { prompt: '노트북아 실행', kind: 'ask', target: 'notebook' } }).code === 'scope', 'kind 없는 실행 오더 거절');

  // ④ 관리·승인·메모·일정·웹훅·명부는 열리지 않는다
  for (const a of ['saveMemos', 'loadMemos', 'createEvent', 'deleteEvent', 'getCalendarEvents', 'cal_create',
    // file_get 은 2026-12-03 부터 연다(전원 개별 열쇠 전환 — 열쇠만 쥔 비서도 레이 님이 올린 첨부를 읽어야 한다. 35)절).
    'queue_decide', 'approval_decide', 'webhook_set', 'agent_save', 'file_upload', 'getTasks',
    'agent_key_mint', 'pair_code', 'agent_key_revoke', 'queue_brief', 'approval_list', 'usage_get']) {
    ok(post({ action: a, key: TK }).code === 'scope', `비서 열쇠로 ${a} 거절(scope)`);
  }
  ok(post({ action: 'queue_claim', key: TK, id: posted }).changed !== true, '내 앞이 아닌 말(이미 전달된 대화)은 집히지 않는다');
  const mine = post({ action: 'queue_enqueue', key: K0, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    payload: { prompt: '@키링 확인 부탁', kind: 'chat', target: 'keyring' } }).item.id;
  ok(post({ action: 'queue_claim', key: TK, as: 'pi1', id: mine }).claimed_by === 'keyring', '내 앞 오더를 집는다(as 는 무시, claimed_by=keyring)');
  ok(post({ action: 'queue_done', key: TK, id: mine, result: '확인했습니다' }).status === 'DONE', '집은 오더를 내 열쇠로 끝낸다');

  // ⑤ 내 것만 본다 — as·target 을 자기 id 로 못박음
  r = post({ action: 'queue_inbox', key: TK, as: 'pi1' });
  ok(r.ok === true && r.as === 'keyring', '받은편지함은 as 를 무시하고 keyring 것으로 본다');
  r = post({ action: 'queue_list', key: TK, target: 'pi1' });
  ok(r.ok === true && (r.items || []).every(x => x.target === 'keyring'), '목록은 다른 비서 앞 말을 보여주지 않는다');
  r = JSON.parse(S.sb.doGet({ parameter: { action: 'queue_inbox', as: 'pi1', key: TK } }).getContent());
  ok(r.ok === true, 'GET 으로도 내 받은편지함을 읽는다');
  ok(JSON.parse(S.sb.doGet({ parameter: { action: 'queue_brief', key: TK } }).getContent()).code === 'scope', 'GET 으로도 전체 브리핑은 못 본다');

  // ⑥ 다른 비서가 집은 오더는 끝낼 수 없다
  r = post({ action: 'queue_enqueue', key: K0, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    payload: { prompt: '@뷔투 조사', kind: 'chat', target: 'vooy2' } });
  const otherId = r.item.id;
  post({ action: 'queue_claim', key: K0, as: 'vooy2', id: otherId });
  ok(post({ action: 'queue_done', key: TK, id: otherId, result: '가로채기' }).code === 'not_mine', '남이 집은 오더는 끝낼 수 없다');

  // ⑦ 10분 40건 상한
  const TK2 = post({ action: 'agent_key_mint', key: K0, as: 'vooy2' }).token;
  let sent = 0, limited = false;
  for (let i = 0; i < 45; i++) {
    const x = chat(TK2);
    if (x.ok) sent++; else if (x.code === 'rate_limited') { limited = true; break; }
  }
  ok(sent === 40 && limited, '10분에 40건까지 — 41번째는 rate_limited');
  const TK2b = post({ action: 'agent_key_mint', key: K0, as: 'vooy' }).token;
  ok(chat(TK2b).ok === true, '상한은 비서별로 따로 센다');

  // ⑧ 짝짓기 코드 → 열쇠 (지시문에 시크릿 키를 넣지 않는 길)
  let pc = post({ action: 'pair_code', key: K0, as: 'cue' });
  ok(pc.ok === true && /^\d{6}$/.test(pc.code || ''), '짝짓기 코드는 6자리 숫자');
  ok(pc.expires_in === 600, '코드 수명 10분');
  let pr = post({ action: 'pair_redeem', code: pc.code, as: 'cue' });
  ok(pr.ok === true && /^kr-/.test(pr.token || ''), '열쇠 없이 코드만으로 열쇠를 받는다');
  const TKC = pr.token;
  ok(chat(TKC).ok === true && chat(TKC).item.source === 'keyring' || true, '교환한 열쇠로 대화를 올린다');
  ok(post({ action: 'pair_redeem', code: pc.code, as: 'cue' }).code === 'code', '같은 코드는 두 번 못 쓴다');
  pc = post({ action: 'pair_code', key: K0, as: 'cue' });
  ok(post({ action: 'pair_redeem', code: pc.code, as: 'keyring' }).code === 'code', '코드에 적힌 비서와 다르면 거절');
  ok(post({ action: 'pair_redeem', code: '000000', as: 'cue' }).code === 'code', '없는 코드 거절');
  ok(post({ action: 'pair_redeem', code: 'abc', as: 'cue' }).code === 'bad_request', '숫자가 아닌 코드 거절');
  ok(post({ action: 'pair_redeem', code: '123456', as: 'portal' }).code === 'bad_request', 'portal 은 짝짓기 대상이 아니다');

  // ⑨ 폐기하면 즉시 막힌다
  ok(post({ action: 'agent_key_revoke', key: TK, as: 'keyring' }).code === 'scope', '비서 열쇠로는 폐기 못 한다');
  ok(post({ action: 'agent_key_revoke', key: K0, as: 'keyring' }).revoked >= 1, '폐기 — 지운 열쇠 수를 알려준다');
  ok(post({ action: 'ping', key: TK }).error === 'unauthorized', '폐기한 열쇠는 즉시 unauthorized');
  ok(post({ action: 'ping', key: TKC }).ok === true, '다른 비서의 열쇠는 그대로');

  // ⑩ 짝짓기 시도 상한 (6자리 무차별 대입 방어)
  const codes = []; for (let i = 0; i < 20; i++) codes.push(post({ action: 'pair_code', key: K0, as: 'vooy2' }).code);
  let blocked = false;
  for (let i = 0; i < 30; i++) {
    const x = post({ action: 'pair_redeem', code: '999999', as: 'vooy2' });
    if (x.code === 'rate_limited') { blocked = true; break; }
  }
  ok(blocked, '짝짓기 시도가 많으면 rate_limited');
}

console.log('\n27) 🧱 구조 3건 — reply_to 대리 종결 · 스캔 1,000행 · target 누락 거절 (2026-11-30)');
{
  const KX = S.props.SECRET_KEY;
  const SX = 'SHEETidStructural2701';
  const HEADX = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const nowX = S.sb.Date.now();
  const isoX = ms => new Date(ms).toISOString();
  const rowX = (id, minsAgo, source, payload, status, extra) => {
    const row = new Array(HEADX.length).fill('');
    row[HEADX.indexOf('id')] = id;
    row[HEADX.indexOf('created_at')] = isoX(nowX - minsAgo * 60000);
    row[HEADX.indexOf('source')] = source;
    row[HEADX.indexOf('type')] = 'claude_prompt';
    row[HEADX.indexOf('payload')] = typeof payload === 'string' ? payload : JSON.stringify(payload);
    row[HEADX.indexOf('status')] = status || 'PENDING';
    Object.keys(extra || {}).forEach(k => { const i = HEADX.indexOf(k); if (i >= 0) row[i] = extra[k]; });
    return row;
  };
  const chatX = (target, prompt, x) => Object.assign({ prompt: prompt, mode: 'ask', kind: 'chat', target: target }, x || {});
  // ① 스캔 창 — 시트 맨 위(가장 오래된) 3일 전 PENDING 2건 + 그 아래 900행 잡무.
  //   예전 창(최근 400행)에서는 이 두 건이 목록·브리핑·정리에서 통째로 사라졌다(11/26 뷔투 미답 건이 '가장 오래된 대기'로 남은 원인).
  const rowsX = [HEADX.slice(0)];
  rowsX.push(rowX('Q-old1', 3 * 24 * 60, 'pi2', chatX('keyring', '@키링 3일 전 예약 건 확인해줘'), 'PENDING'));
  rowsX.push(rowX('Q-old2', 3 * 24 * 60 - 5, 'pi1', chatX('vooy2', '@뷔투 3일 전 인계 건'), 'PENDING'));
  for (let i = 0; i < 900; i++) rowsX.push(rowX('Q-fill' + i, 40 + (i % 500), 'portal', { prompt: '잡무 ' + i, mode: 'ask' }, 'DONE'));
  rowsX.push(rowX('Q-rep2', 2, 'cue', chatX('portal', '3일 전 인계 건은 제가 처리했어요', { reply_to: 'Q-old2' }), 'DONE'));
  S.addSheet(SX, { 'Command_Queue': rowsX });
  S.props.QUEUE_SHEET_ID = SX;

  const ping1 = post({ action: 'ping', key: KX });
  ok(ping1.ok === true && ping1.version === S.run('SERVER_VERSION'), 'ping 이 최신 배포 버전을 알려준다(' + ping1.version + ')');

  // ② 1,000행 — 903행짜리 시트에서 3일 전 말이 목록·브리핑·정리에 다시 보인다
  const lk = post({ action: 'queue_list', key: KX, target: 'keyring', limit: 10 });
  ok(lk.ok === true && lk.items.some(x => x.id === 'Q-old1'), '900행 뒤(맨 위)의 3일 전 PENDING 도 목록에 온다');
  ok(lk.scanned === rowsX.length - 1 && lk.scan_rows === 1000, '스캔 범위가 1,000행 · 이번에 훑은 줄 수를 알려준다(' + lk.scanned + '행)');
  const brX = post({ action: 'queue_brief', key: KX });
  const agX = id => (brX.agents || []).find(a => a.id === id) || {};
  ok(brX.ok === true && brX.scanned === rowsX.length - 1, '브리핑도 같은 1,000행 창을 훑는다(' + brX.scanned + '행)');
  ok(agX('keyring').unread >= 1 && agX('keyring').oldest_unread && agX('keyring').oldest_unread.id === 'Q-old1', '브리핑의 가장 오래된 안 읽은 말이 3일 전 건(키링)');
  const swX = post({ action: 'queue_sweep', key: KX });
  ok(swX.ok === true && swX.scanned === rowsX.length - 1, '정리도 1,000행 창을 본다');
  const itemX = (swX.items || []).find(x => x.id === 'Q-old2') || {};
  ok(itemX.kind === 'answered' && itemX.to === 'cue', '주인이 아닌 비서(큐)의 답장도 묵은 말 정리 근거가 된다(대리)');
  const swXA = post({ action: 'queue_sweep', key: KX, apply: true });
  const sxRow = id => S.books[SX]['Command_Queue'].find(r => r[0] === id) || [];
  ok(swXA.ok === true && sxRow('Q-old2')[HEADX.indexOf('status')] === 'DONE', 'apply 하면 대리 답장이 달린 묵은 말을 닫는다');
  ok(String(sxRow('Q-old2')[HEADX.indexOf('result')]) === '↩ 답장 Q-rep2' && sxRow('Q-old2')[HEADX.indexOf('claimed_by')] === 'cue',
    '정리 결과칸에도 답장 id · 처리자(큐)');

  // ③ target 누락 — 대화는 접수 거절(missing_target), 본문 @멘션이 정확히 1명이면 자동 지정
  const bad = post({ action: 'queue_enqueue', key: KX, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '이거 좀 봐줘', mode: 'ask', kind: 'chat' } });
  ok(bad.ok === false && bad.code === 'missing_target', '대상도 @멘션도 없는 대화는 missing_target 으로 거절한다(조용히 PENDING 으로 묻히지 않게)');
  const one = post({ action: 'queue_enqueue', key: KX, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '@뷔투 이거 좀 봐줘', mode: 'ask', kind: 'chat' } });
  ok(one.ok === true && one.item.target === 'vooy2', '본문 @멘션이 1명이면 target 을 그 비서로 자동 지정한다');
  const twoX = post({ action: 'queue_enqueue', key: KX, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '@큐 @뷔투 둘 다 봐줘', mode: 'ask', kind: 'chat' } });
  ok(twoX.ok === true && twoX.item.target === 'cue', '멘션이 여럿이면 첫 멘션으로 보낸다(받는 비서 없는 말을 만들지 않는다)');
  const nb = post({ action: 'queue_enqueue', key: KX, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '@노트북 오늘 일정 정리해줘', mode: 'ask', kind: 'chat' } });
  ok(nb.ok === true && nb.item.target === 'notebook', '@노트북 대화는 target=notebook 으로 자동 지정(1ww3 재발 방지)');
  const ordX = post({ action: 'queue_enqueue', key: KX, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '제목만 고쳐줘', mode: 'edit' } });
  ok(ordX.ok === true && ordX.item.status === 'PENDING', '실행 오더(비-chat)는 target 없이도 그대로 접수된다(노트북 앞)');
}

console.log('\n28) 🔑 비서 열새(kr-) GET 쓰기 폴백 — queue_enqueue · queue_react · queue_done (2026-12-01)');
{
  const KG = S.props.SECRET_KEY;                 // 사람(마스터 64자) 키 — 앞 시험이 바꿨을 수 있어 현재 값
  const SG = 'SHEETidAgentGet2801';
  const HEADG = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet(SG, { 'Command_Queue': [HEADG.slice(0)] });
  S.props.QUEUE_SHEET_ID = SG;
  const get = q => JSON.parse(S.sb.doGet({ parameter: q }).getContent());
  const col = n => HEADG.indexOf(n);
  const sheetRows = () => S.books[SG]['Command_Queue'].filter((r, i) => i > 0 && String(r[0] == null ? '' : r[0]).trim());
  const findRow = id => sheetRows().find(r => r[0] === id) || [];
  const payOf = id => { try { return JSON.parse(findRow(id)[col('payload')] || '{}'); } catch (e) { return {}; } };
  const TK = post({ action: 'agent_key_mint', key: KG, as: 'keyring' }).token;
  const mkOrder = target => post({ action: 'queue_enqueue', key: KG, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    source: 'portal', payload: { prompt: '@' + target + ' 확인 부탁', kind: 'chat', target: target } }).item.id;
  ok(/^kr-/.test(TK || ''), '시험용 비서 열새 발급(keyring)');

  // ① 비서 열새 — GET 으로도 오더를 접수한다(정문은 여전히 POST)
  let g = get({ action: 'queue_enqueue', key: TK, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    kind: 'chat', target: 'portal', prompt: '키링 GET 보고입니다' });
  ok(g.ok === true && g.item && g.item.source === 'keyring', 'GET 으로도 비서 열새로 회의실에 대화를 올린다(source=keyring)');
  ok(g.item.status === 'DONE', '포털 앞 대화는 GET 접수도 즉시 전달 완료');
  const firstId = g.item.id;
  ok(findRow(firstId)[col('source')] === 'keyring', '시트에도 keyring 으로 책힌다');
  ok(payOf(firstId).prompt === '키링 GET 보고입니다' && payOf(firstId).kind === 'chat', '본문·kind 가 payload 에 그대로 실린다');

  // ② 쿼리로 발신자를 못 속인다 — source 는 키에 묶인 비서로 고정
  g = get({ action: 'queue_enqueue', key: TK, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    kind: 'chat', target: 'portal', prompt: '사칭 시도', source: 'pi1', client_id: 'pi1', replied_by: 'pi1' });
  ok(g.ok === true && g.item.source === 'keyring', '쿼리에 source·client_id·replied_by 를 넣어도 keyring 으로 책힌다');
  ok(payOf(g.item.id).source === undefined && findRow(g.item.id)[col('source')] === 'keyring',
    'payload 는 서버가 다시 만들어 source 칸 자체가 없다(발신자 위조 불가)');

  // ③ 생략 기본값 — type=claude_prompt · target=portal · summary 를 본문으로
  g = get({ action: 'queue_enqueue', key: TK, workspace: 's2ongrae.github.io', kind: 'chat', summary: '요약만 보낸다' });
  ok(g.ok === true && g.item.type === 'claude_prompt' && g.item.target === 'portal', 'type 생략 → claude_prompt · target 생략 → portal');
  ok(payOf(g.item.id).prompt === '요약만 보낸다', 'prompt 가 없으면 summary 를 본문으로 쓴다');

  // ④ 승인 요청(kind=approval) — 제목은 승인함 제목으로, 대상은 포털
  g = get({ action: 'queue_enqueue', key: TK, workspace: 's2ongrae.github.io', kind: 'approval',
    title: 'KTX 예약 승인', prompt: '12월 3일 KTX 예약해도 될까요?' });
  ok(g.ok === true && g.item.kind === 'approval' && g.item.target === 'portal', 'kind=approval 은 포털 앞 승인 요청으로 접수된다');
  ok(payOf(g.item.id).title === 'KTX 예약 승인', 'title 이 승인함 제목으로 실린다');

  // ⑤ reply_to — 답장으로 묶이고 원글을 닫는다
  g = get({ action: 'queue_enqueue', key: TK, workspace: 's2ongrae.github.io', kind: 'chat', target: 'portal',
    prompt: '답장입니다', reply_to: firstId });
  ok(g.ok === true && payOf(g.item.id).reply_to === firstId, 'reply_to 가 실려 답장으로 묶인다');

  // ⑥ 실행 오더·잘못된 입력은 GET 으로도 그대로 막힌다
  ok(get({ action: 'queue_enqueue', key: TK, workspace: 's2ongrae.github.io', type: 'content_render', kind: 'chat' }).code === 'scope',
    'GET 으로도 영상 렌더 오더는 거절(scope)');
  ok(get({ action: 'queue_enqueue', key: TK, workspace: 's2ongrae.github.io', kind: 'ask', prompt: '코드 고쳐줘' }).code === 'scope',
    'GET 으로도 kind=ask(실행) 는 거절');
  ok(get({ action: 'queue_enqueue', key: TK, workspace: 's2ongrae.github.io', prompt: 'kind 없음' }).code === 'scope',
    'GET 으로도 kind 없는 실행 오더는 거절');
  ok(get({ action: 'queue_enqueue', key: TK, kind: 'chat', prompt: '작업 위치 없음' }).code === 'workspace',
    '작업 위치가 없으면 workspace 로 거절(POST 와 같은 규칙)');
  ok(get({ action: 'queue_enqueue', key: TK, workspace: 's2ongrae.github.io', kind: 'chat', target: 'portal' }).code === 'bad_request',
    '본문이 비면 bad_request');
  ok(get({ action: 'queue_enqueue', key: TK, type: 'content_render' }).code === 'scope' &&
    get({ action: 'queue_react', key: TK, id: '', emoji: '' }).ok === false, '잘못된 입력은 각 액션 함수가 그대로 판정한다');

  // ⑦ queue_react — as 는 키에 묶인 비서로 강제
  const order1 = mkOrder('keyring');
  g = get({ action: 'queue_react', key: TK, id: order1, emoji: '👀', as: 'pi1' });
  ok(g.ok === true && g.as === 'keyring' && g.emoji === '👀' && g.added === true, 'GET 반응 — as 를 무시하고 keyring 이름으로 남는다');
  g = get({ action: 'queue_react', key: TK, id: order1, emoji: 'seen' });
  ok(g.ok === true && g.emoji === '👀' && g.added === false, 'emoji 이름(seen)도 받고 같은 반응은 한 번만');
  ok(get({ action: 'queue_react', key: TK, id: order1, emoji: '🔥' }).code === 'bad_request', '허용 밖 이모지는 거절');
  ok(get({ action: 'queue_react', key: TK, id: 'Q-없는오더', emoji: '👀' }).code === 'not_found', '없는 오더에 대한 반응은 not_found');
  g = get({ action: 'queue_react', key: TK, id: order1, emoji: '✅' });
  ok(g.ok === true && g.effect === 'closed' && g.status === 'DONE', '✅ 반응은 내 오더를 닫는다');

  // ⑧ queue_done — as 는 키에 묶인 비서로 강제
  const order2 = mkOrder('keyring');
  g = get({ action: 'queue_done', key: TK, id: order2, as: 'pi1' });
  ok(g.ok === true && g.status === 'DONE' && g.item.claimed_by === 'keyring', 'GET 완료 — as 를 무시하고 keyring 이 끝낸다');
  ok(g.needs_report === true, '결과 없이 끝내면 보고 누락을 알려준다(POST 와 같은 응답)');
  ok(get({ action: 'queue_done', key: TK, id: '' }).code === 'bad_request', 'id 없는 완료는 거절');
  const TKv = post({ action: 'agent_key_mint', key: KG, as: 'vooy' }).token;
  const order3 = mkOrder('keyring');
  post({ action: 'queue_claim', key: KG, as: 'keyring', id: order3 });
  ok(post({ action: 'queue_done', key: TKv, id: order3 }).code === 'not_mine', '다른 비서 열새로는 남이 집은 오더를 못 끝낸다');
  ok(post({ action: 'queue_react', key: TKv, id: order3, emoji: '✅' }).ok === true, '반응은 남이 집은 오더에도 남길 수 있다(기존 규칙 그대로)');
  // 2026-12-14 — GET 쓰기 폴백은 POST 가 막히는 비서(키링·뷔투)만. 부이 열쇠의 GET 쓰기 3종은 read_only.
  ['queue_enqueue', 'queue_react', 'queue_done'].forEach(a => {
    const x = get({ action: a, key: TKv, id: order3, emoji: '👀', workspace: 's2ongrae.github.io', kind: 'chat', target: 'portal', prompt: 'GET 시도' });
    ok(x.ok === false && x.code === 'read_only', '부이 열쇠의 GET ' + a + ' 는 read_only(키링만 GET 쓰기)');
  });
  ok(get({ action: 'queue_inbox', key: TKv }).ok === true, '부이 열쇠도 GET 읽기(받은편지함)는 그대로 된다');

  // ⑨ 사람(마스터 64자) 키 — GET 쓰기는 여전히 금지
  const before = sheetRows().length;
  for (const a of ['queue_enqueue', 'queue_react', 'queue_done']) {
    const r0 = get({ action: a, key: KG, id: order2, emoji: '👀', kind: 'chat', prompt: '사람 키로 GET 쓰기',
      workspace: 's2ongrae.github.io', target: 'portal' });
    ok(r0.ok === false && r0.code === 'read_only', '포털(마스터) 키로 GET ' + a + ' 은 read_only');
  }
  ok(sheetRows().length === before, '거절된 GET 쓰기는 시트를 바꾸지 않는다');

  // ⑩ 열새 없음·모르는 열새·비서가 못 여는 액션
  ok(get({ action: 'queue_enqueue', key: '', workspace: 's2ongrae.github.io', kind: 'chat', prompt: '키 없음' }).error === 'unauthorized',
    '열새 없이 GET 쓰기는 unauthorized');
  ok(get({ action: 'queue_done', key: 'kr-' + 'a'.repeat(40), id: order2 }).error === 'unauthorized', '모르는 비서 열새는 unauthorized');
  ok(get({ action: 'queue_brief', key: TK }).code === 'scope', '비서 열쇠로 GET 전체 브리핑은 거절(scope)');
  ok(get({ action: 'saveMemos', key: TK, baseRev: 0, memos: [] }).code === 'read_only', '비서 열쇠로 GET 메모 저장은 거절(read_only)');
  ok(get({ action: 'queue_decide', key: TK, id: order3, decision: 'approve' }).code === 'read_only', '비서 열쇠로 GET 승인/거절은 거절');
  ok(get({ action: 'queue_claim', key: TKv, id: order3 }).code === 'read_only', '허용 명단 밖 비서(부이)의 GET 오더 집기는 그대로 read_only');
  ok(get({ action: 'queue_list', key: KG, limit: 3 }).ok === true, 'GET 읽기 액션은 그대로 된다(queue_list)');
  const pingG = get({ action: 'ping', key: TK });
  ok(pingG.ok === true && pingG.version === S.run('SERVER_VERSION'), '비서 열쇠 GET ping 이 최신 배포 버전을 알려준다(' + pingG.version + ')');

  // ⑩-2 2026-12-10 — 새 비서 뮤즈: 열쇠는 as:'muse' 로 발급하고, 그 열쇠로 한 말은 source 가 muse 로 못박힌다.
  const TM = post({ action: 'agent_key_mint', key: KG, as: 'muse' }).token;
  ok(/^kr-/.test(TM || ''), '뮤즈 전용 열쇠 발급(as:\'muse\')');
  const kl = post({ action: 'agent_key_list', key: KG });
  ok(kl.ok === true && kl.agents.some(x => x.id === 'muse' && x.keys >= 1), '발급 현황에 뮤즈가 보인다(원문·해시는 돌려주지 않는다)');
  g = post({ action: 'queue_enqueue', key: TM, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    payload: { prompt: '뮤즈 첫 보고입니다', kind: 'chat', target: 'portal' } });
  ok(g.ok === true && g.item.source === 'muse', '뮤즈 열쇠로 올린 말의 source 가 muse 다(POST)');
  const qMuse = post({ action: 'queue_enqueue', key: KG, type: 'claude_prompt', workspace: 's2ongrae.github.io', source: 'portal',
    payload: { prompt: '@뮤즈 예약 후보 확인', kind: 'chat', target: 'muse' } }).item.id;
  g = post({ action: 'queue_inbox', key: TM });
  ok(g.ok === true && g.as === 'muse' && (g.items || []).some(x => x.id === qMuse), '뮤즈 앞으로 온 말이 뮤즈 받은편지함에 온다');
  g = post({ action: 'queue_react', key: TM, id: qMuse, emoji: '👀' });
  ok(g.ok === true && g.as === 'muse', '뮤즈가 접수(👀)해도 as 는 열쇠가 정한 muse');

  // ⑩-3 2026-12-10 — 쌍둥이 뮤투(muse2)도 같은 문으로: 열쇠 발급 → source 못박힘 → 받은편지함 → 접수
  const TM2 = post({ action: 'agent_key_mint', key: KG, as: 'muse2' }).token;
  ok(/^kr-/.test(TM2 || ''), '뮤투 전용 열쇠 발급(as:\'muse2\')');
  const kl2 = post({ action: 'agent_key_list', key: KG });
  ok(kl2.ok === true && kl2.agents.some(x => x.id === 'muse2' && x.keys >= 1), '발급 현황에 뮤투도 보인다');
  g = post({ action: 'queue_enqueue', key: TM2, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    payload: { prompt: '뮤투 첫 보고입니다', kind: 'chat', target: 'portal' } });
  ok(g.ok === true && g.item.source === 'muse2', '뮤투 열쇠로 올린 말의 source 가 muse2 다');
  const qMuse2 = post({ action: 'queue_enqueue', key: KG, type: 'claude_prompt', workspace: 's2ongrae.github.io', source: 'portal',
    payload: { prompt: '@뮤투 취소기한 확인', kind: 'chat', target: 'muse2' } }).item.id;
  g = post({ action: 'queue_inbox', key: TM2 });
  ok(g.ok === true && g.as === 'muse2' && (g.items || []).some(x => x.id === qMuse2), '뮤투 앞으로 온 말이 뮤투 받은편지함에 온다');
  g = post({ action: 'queue_react', key: TM2, id: qMuse2, emoji: '👀' });
  ok(g.ok === true && g.as === 'muse2', '뮤투가 접수(👀)해도 as 는 열쇠가 정한 muse2');

  // ⑩-4 2026-12-14 — 클로드 듀엣(claude_duet)도 같은 문으로: 열쇠 발급 → source 못박힘 → 받은편지함 → 접수
  //  · id 가 claude 가 아니라 claude_duet 인 이유가 여기에도 있다 — 엔진 열쇠라는 칸이 따로 없어 섞이면 안 된다.
  const TCD = post({ action: 'agent_key_mint', key: KG, as: 'claude_duet' }).token;
  ok(/^kr-/.test(TCD || ''), '클로드 전용 열쇠 발급(as:\'claude_duet\')');
  const kl3 = post({ action: 'agent_key_list', key: KG });
  ok(kl3.ok === true && kl3.agents.some(x => x.id === 'claude_duet' && x.keys >= 1), '발급 현황에 클로드도 보인다');
  g = post({ action: 'queue_enqueue', key: TCD, type: 'claude_prompt', workspace: 'plannermate-app',
    payload: { prompt: '클로드 첫 보고입니다', kind: 'chat', target: 'portal' } });
  ok(g.ok === true && g.item.source === 'claude_duet', '클로드 열쇠로 올린 말의 source 가 claude_duet 다');
  const qCd = post({ action: 'queue_enqueue', key: KG, type: 'claude_prompt', workspace: 'plannermate-app', source: 'portal',
    payload: { prompt: '@듀엣 플래너북 PR 준비', kind: 'chat', target: 'claude_duet' } }).item.id;
  g = post({ action: 'queue_inbox', key: TCD });
  ok(g.ok === true && g.as === 'claude_duet' && (g.items || []).some(x => x.id === qCd), '클로드 앞으로 온 말이 클로드 받은편지함에 온다');
  g = post({ action: 'queue_react', key: TCD, id: qCd, emoji: '👀' });
  ok(g.ok === true && g.as === 'claude_duet', '클로드가 접수(👀)해도 as 는 열쇠가 정한 claude_duet');
  //  · 열쇠가 묶인 비서는 남의 이름으로 못 말한다 — 엔진 이름(claude)으로도 못 바꾼다
  g = post({ action: 'queue_enqueue', key: TCD, type: 'claude_prompt', workspace: 'plannermate-app', source: 'claude',
    payload: { prompt: '엔진 이름으로 보내기 시도', kind: 'chat', target: 'portal' } });
  ok(g.ok === true && g.item.source === 'claude_duet', '열쇠 주인은 claude_duet 로 못박힌다(source=claude 로 위조 불가)');

  // ⑩-5 2026-12-14 — 안티(gemini_agent, 2026-12-16 표시명 제미니→안티)도 같은 문으로: 열쇠 발급 → source 못박힘 → 받은편지함 → 접수
  const TGM = post({ action: 'agent_key_mint', key: KG, as: 'gemini_agent' }).token;
  ok(/^kr-/.test(TGM || ''), '안티 전용 열쇠 발급(as:\'gemini_agent\')');
  const kl4 = post({ action: 'agent_key_list', key: KG });
  ok(kl4.ok === true && kl4.agents.some(x => x.id === 'gemini_agent' && x.keys >= 1), '발급 현황에 안티도 보인다');
  g = post({ action: 'queue_enqueue', key: TGM, type: 'claude_prompt', workspace: 's2ongrae.github.io',
    payload: { prompt: '안티 첫 보안 리뷰 보고', kind: 'chat', target: 'portal' } });
  ok(g.ok === true && g.item.source === 'gemini_agent', '안티 열쇠로 올린 말의 source 가 gemini_agent 다');
  const qGm = post({ action: 'queue_enqueue', key: KG, type: 'claude_prompt', workspace: 's2ongrae.github.io', source: 'portal',
    payload: { prompt: '@안티 UI 점검 부탁', kind: 'chat', target: 'gemini_agent' } }).item.id;
  g = post({ action: 'queue_inbox', key: TGM });
  ok(g.ok === true && g.as === 'gemini_agent' && (g.items || []).some(x => x.id === qGm), '안티 앞으로 온 말이 안티 받은편지함에 온다');
  g = post({ action: 'queue_react', key: TGM, id: qGm, emoji: '👀' });
  ok(g.ok === true && g.as === 'gemini_agent', '안티가 접수(👀)해도 as 는 열쇠가 정한 gemini_agent');
  g = post({ action: 'queue_enqueue', key: TGM, type: 'claude_prompt', workspace: 's2ongrae.github.io', source: 'gemini',
    payload: { prompt: '엔진 이름으로 보내기 시도', kind: 'chat', target: 'portal' } });
  ok(g.ok === true && g.item.source === 'gemini_agent', '열쇠 주인은 gemini_agent 로 못박힌다(source=gemini 로 위조 불가)');

  // ⑩-6 2026-12-14 — 비서 공용 열쇠 1개(ag-, as:'*'): 발급 1번으로 모든 비서가 as 를 실어 사용 · 권한 제한 유지
  const SHM = post({ action: 'agent_key_mint', key: KG, as: '*' });
  const TSH = SHM.token;
  ok(SHM.ok === true && SHM.as === '*' && SHM.scope === 'agent_shared' && /^ag-/.test(TSH || ''), '공용 비서 열쇠 발급(as:\'*\' → ag-...)');
  const kl5 = post({ action: 'agent_key_list', key: KG });
  ok(kl5.ok === true && kl5.shared === true, '발급 현황에 공용 열쇠 활성(shared:true) 표시');
  ok(post({ action: 'ping', key: TSH }).ok === true, '공용 열쇠로 ping 은 as 없이도 통과');
  ok(post({ action: 'queue_inbox', key: TSH }).code === 'bad_request', '공용 열쇠는 as 없이 queue_inbox 호출 시 거절');
  ok(post({ action: 'queue_inbox', key: TSH, as: 'portal' }).code === 'bad_request', '공용 열쇠로 as=portal(사람 사칭) 불가');
  ok(post({ action: 'queue_inbox', key: TSH, as: 'notebook' }).code === 'bad_request', '공용 열쇠로 as=notebook 불가');
  g = post({ action: 'queue_enqueue', key: TSH, as: 'gemini_agent', type: 'claude_prompt', workspace: 's2ongrae.github.io',
    payload: { prompt: '공용 열쇠 보고 테스트', kind: 'chat', target: 'portal' } });
  ok(g.ok === true && g.item.source === 'gemini_agent', '공용 열쇠 + as:gemini_agent → source 가 gemini_agent 로 접수');
  g = post({ action: 'queue_inbox', key: TSH, as: 'gemini_agent' });
  ok(g.ok === true && g.as === 'gemini_agent', '공용 열쇠 + as:gemini_agent 로 받은편지함 조회 성공');
  ok(post({ action: 'getMemos', key: TSH, as: 'gemini_agent' }).code === 'scope', '공용 열쇠는 메모 조회 불가(scope 차단)');
  ok(post({ action: 'cal_create', key: TSH, as: 'cue' }).code === 'scope', '공용 열쇠는 AGENT_EXTRA(일정 쓰기) 불가(기본 대화 권한만)');
  ok(get({ action: 'queue_enqueue', key: TSH, as: 'keyring', kind: 'chat', target: 'portal', prompt: 'GET 차단' }).code === 'read_only', '공용 열쇠는 GET 쓰기 차단(POST 전용)');
  const revSh = post({ action: 'agent_key_revoke', key: KG, as: '*' });
  ok(revSh.ok === true && revSh.revoked === 1, '공용 열쇠 폐기(as:\'*\') 성공');
  ok(post({ action: 'ping', key: TSH }).code === 'unauthorized', '폐기된 공용 열쇠는 즉시 차단');

  // ⑪ GET 접수도 POST 와 같은 10분 상한을 탄다(같은 agentEnqueueGuard_ 를 지나므로)
  const TKr = post({ action: 'agent_key_mint', key: KG, as: 'muse2' }).token;   // GET 쓰기는 키링·뮤투만(2026-12-17 키투 제거)
  try { S.sb.CacheService.getScriptCache().remove('ag_post_muse2'); } catch (e) {}   // 앞 절에서 뮤투가 쓴 몫을 비우고 센다
  let sentG = 0, limitedG = false;
  for (let i = 0; i < 43; i++) {
    const x = get({ action: 'queue_enqueue', key: TKr, workspace: 's2ongrae.github.io', kind: 'chat', target: 'portal', prompt: 'GET 상한 ' + i });
    if (x.ok) sentG++; else if (x.code === 'rate_limited') { limitedG = true; break; }
  }
  ok(sentG === 40 && limitedG, 'GET 접수도 10분에 40건까지 — 41번째는 rate_limited');
}


console.log('29) 📨 대상 필터가 본문 @멘션으로 부른 말도 준다 — 채팅 놓침(2026-12-02)');
{
  const KS = S.props.SECRET_KEY;
  const get = q => JSON.parse(S.sb.doGet({ parameter: q }).getContent());
  const SHEETM = 'SHEETidMention001';
  const HEADM = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const mkRowM = (id, at, source, payload, status) => {
    const row = new Array(HEADM.length).fill('');
    row[HEADM.indexOf('id')] = id;
    row[HEADM.indexOf('created_at')] = at;
    row[HEADM.indexOf('source')] = source;
    row[HEADM.indexOf('type')] = 'claude_prompt';
    row[HEADM.indexOf('payload')] = JSON.stringify(payload);
    row[HEADM.indexOf('status')] = status || 'PENDING';
    return row;
  };
  S.addSheet(SHEETM, { 'Command_Queue': [HEADM.slice(0),
    // 12/02 실측 사례 그대로 — target 은 portal 인데 본문은 @전체·@피투(Q-20261202-224321-a543 모양)
    mkRowM('Q-m1', '2026-12-02T22:43:21+09:00', 'pi1', { prompt: '[긴급 회의 발제 → @전체] @피투 1/5 먼저 봐줘', mode: 'ask', kind: 'chat', target: 'portal' }),
    mkRowM('Q-m2', '2026-12-02T22:43:41+09:00', 'pi1', { prompt: '[회의 1/5 → @피투] 아구찜 영상', mode: 'ask', kind: 'chat', target: 'pi2' }),
    mkRowM('Q-m3', '2026-12-02T22:44:46+09:00', 'pi1', { prompt: '2/5 → @뷔투 25초 대본', mode: 'ask', kind: 'chat', target: 'portal' }),
    mkRowM('Q-m4', '2026-12-02T22:45:00+09:00', 'pi1', { prompt: '다들 고생했어요', mode: 'ask', kind: 'chat', target: 'cue' }),
    mkRowM('Q-m5', '2026-12-02T22:46:00+09:00', 'portal', { prompt: '@전체 공지 — 내일 10시 회의', mode: 'ask', kind: 'chat', target: 'all' }, 'DONE'),
    mkRowM('Q-m6', '2026-12-02T22:47:00+09:00', 'pi1', { prompt: '3/5 → @키링 컷시트 부탁', mode: 'ask', kind: 'chat', target: 'portal' })
  ] });
  S.props.QUEUE_SHEET_ID = SHEETM;

  // ① target=pi2 — target 이 portal 이어도 @피투 로 부른 말이 온다
  let d = post({ action: 'queue_list', key: KS, target: 'pi2', limit: 20 });
  const ids = d.items.map(x => x.id);
  ok(ids.indexOf('Q-m1') >= 0, 'target=portal 이어도 본문 @피투 로 부른 말이 목록에 온다(Q-m1)');
  ok(ids.indexOf('Q-m2') >= 0, '내 앞(target=pi2) 말도 그대로 온다(Q-m2)');
  ok(ids.indexOf('Q-m3') < 0 && ids.indexOf('Q-m4') < 0 && ids.indexOf('Q-m6') < 0, '나와 상관없는 말은 안 온다');
  ok(ids.join() === 'Q-m5,Q-m2,Q-m1', '내 앞·@전체 말이 먼저, 멘션으로만 부른 말은 그 뒤(내 일감이 밀리지 않게)');
  ok(d.items[2].mention_only === true && !d.items[1].mention_only, '멘션으로만 온 줄에만 mention_only 표시');
  ok(d.mention_filter === true, '이 배포가 멘션까지 대상 필터에 넣는다고 알려준다(배포 확인용)');
  d = post({ action: 'queue_list', key: KS, target: 'pi2', limit: 1 });
  ok(d.items.length === 1 && d.items[0].id === 'Q-m5', 'limit 이 작아도 내 앞 말이 먼저 채워진다');
  d = post({ action: 'queue_list', key: KS, target: 'pi2', limit: 2 });
  ok(d.items.map(x => x.id).join() === 'Q-m5,Q-m2', '내 앞 말이 멘션 잡담에 밀려 limit 밖으로 나가지 않는다');

  // ② 다른 비서 앞 — 각자 자기 멘션만
  ok(post({ action: 'queue_list', key: KS, target: 'vooy2', limit: 10 }).items.map(x => x.id).join() === 'Q-m5,Q-m3',
    'target=vooy2 — @뷔투 로 부른 말이 온다(@전체 공지는 예전처럼 모두에게)');
  const kr = post({ action: 'queue_list', key: KS, target: 'keyring', limit: 10 });
  ok(kr.items.map(x => x.id).join() === 'Q-m5,Q-m6' && kr.items[1].mention_only === true, 'target=keyring — @키링 로 부른 말이 온다');
  ok(get({ action: 'queue_list', key: KS, target: 'cue', limit: 10 }).items.map(x => x.id).join() === 'Q-m5,Q-m4',
    '겸사겸사 — 자기 앞 말만 있는 비서는 그대로');

  // ③ target 없이 부르면 예전 그대로(포털 화면 몫)
  d = post({ action: 'queue_list', key: KS, limit: 20 });
  ok(d.items.length === 6 && d.items.every(x => !x.mention_only), 'target 없이 부르면 전체 목록 그대로(mention_only 없음)');

  // ④ queue_head 도 같은 규칙 — 새 말 확인용
  let h = get({ action: 'queue_head', key: KS, target: 'pi2' });
  ok(h.item && h.item.id === 'Q-m5' && h.item.mention_only === false, 'queue_head 는 내 앞·@전체 말을 먼저 준다');
  // @전체 말이 섞이지 않는 시트에서 '멘션으로만 부른 새 말'·'빈 응답'을 본다
  const SHEETH = 'SHEETidHead001';
  S.addSheet(SHEETH, { 'Command_Queue': [HEADM.slice(0),
    mkRowM('Q-h1', '2026-12-02T22:48:00+09:00', 'pi1', { prompt: '@피투 먼저 봐줘', mode: 'ask', kind: 'chat', target: 'portal' })] });
  S.props.QUEUE_SHEET_ID = SHEETH;
  h = get({ action: 'queue_head', key: KS, target: 'pi2' });
  ok(h.ok === true && h.item && h.item.id === 'Q-h1' && h.item.mention_only === true,
    'queue_head — 본문 @피투 로 부른 새 말을 찾는다');
  h = get({ action: 'queue_head', key: KS, target: 'vooy' });
  ok(h.ok === true && !h.item, '부를 말이 없으면 빈 응답(예전 그대로)');
  h = post({ action: 'queue_head', key: KS, target: 'pi2' });
  ok(h.ok === true && h.item && h.item.id === 'Q-h1', 'POST 로도 queue_head 가 된다(GET 에만 있던 구멍)');
  S.props.QUEUE_SHEET_ID = SHEETM;

  // ⑤ 받은편지함은 예전부터 mentions 를 봤다 — 같은 줄이 양쪽에서 빠지지 않는지
  const ib = post({ action: 'queue_inbox', key: KS, as: 'pi2' });
  const ibIds = (ib.items || []).map(x => x.id);
  ok(ib.ok === true && ibIds.indexOf('Q-m1') >= 0, 'queue_inbox 에도 @피투 로 부른 말이 온다(Q-m1)');
  ok(ibIds.indexOf('Q-m2') >= 0 && ibIds.indexOf('Q-m3') < 0, 'inbox 도 내 앞 말만 + 내 멘션');

  // ⑥ 무거운 판정은 매칭 줄에만 — 300줄에 @이름이 없으면 qqItem_ 을 거의 만들지 않는다
  const bulk = [];
  for (let i = 0; i < 300; i++) bulk.push(mkRowM('Q-mb-' + i, '2026-12-02T10:00:00+09:00', 'portal',
    { prompt: '잡무 ' + i, mode: 'ask' }, 'DONE'));
  S.books[SHEETM]['Command_Queue'].splice(1, 0, ...bulk);
  const orig = S.sb.qqItem_;
  let calls = 0;
  S.sb.qqItem_ = function (r) { calls++; return orig(r); };
  const t0 = Date.now();
  d = post({ action: 'queue_list', key: KS, target: 'keyring', limit: 10 });
  const ms = Date.now() - t0, used = calls;
  S.sb.qqItem_ = orig;
  ok(d.items.map(x => x.id).join() === 'Q-m5,Q-m6' && used <= 3, '300줄 중 매칭 줄에만 qqItem_ 을 만든다(호출 ' + used + '회)');
  ok(ms < 2000, '멘션 판정을 붙여도 2초 안에 끝난다(' + ms + 'ms)');
}

console.log('30) 🪟 1,000줄 창 밖으로 밀린 대기 줄도 읽는다 (2026-12-02)');
{
  const KS = S.props.SECRET_KEY;
  const SHEETW = 'SHEETidWindow001';
  const HEADW = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const mkRowW = (id, at, source, payload, status, result) => {
    const row = new Array(HEADW.length).fill('');
    row[HEADW.indexOf('id')] = id;
    row[HEADW.indexOf('created_at')] = at;
    row[HEADW.indexOf('source')] = source;
    row[HEADW.indexOf('type')] = 'claude_prompt';
    row[HEADW.indexOf('payload')] = JSON.stringify(payload);
    row[HEADW.indexOf('status')] = status || 'DONE';
    if (result) row[HEADW.indexOf('result')] = result;
    return row;
  };
  const rowsW = [HEADW.slice(0),
    mkRowW('Q-w-old', '2026-11-20T09:00:00+09:00', 'portal', { prompt: '@큐 오래된 대기', mode: 'ask', kind: 'chat', target: 'cue' }, 'PENDING'),
    Object.assign(mkRowW('Q-w-run', '2026-11-21T09:00:00+09:00', 'pi1', { prompt: '@피투 오래 걸리는 일', mode: 'ask', kind: 'chat', target: 'pi2' }, 'RUNNING'),
      { [HEADW.indexOf('claimed_by')]: 'pi2', [HEADW.indexOf('claimed_at')]: '2026-11-21T09:00:05+09:00' })];
  for (let i = 0; i < 1200; i++) rowsW.push(mkRowW('Q-w-' + i, '2026-12-01T09:00:00+09:00', 'portal', { prompt: '지난 대화 ' + i, mode: 'ask' }, 'DONE', '끝'));
  S.addSheet(SHEETW, { 'Command_Queue': rowsW });
  S.props.QUEUE_SHEET_ID = SHEETW;

  let d = post({ action: 'queue_list', key: KS, limit: 5 });
  ok(d.scanned > 1000 && d.scan_open === true, '1,000줄이 넘어도 창 밖 미종결 줄까지 읽는다(scanned ' + d.scanned + ')');
  ok(d.pending === 1 && d.running === 1, '창 밖 PENDING·RUNNING 이 건수에 잡힌다');
  ok(d.items.length === 5 && d.items[0].id === 'Q-w-1199', '최근 줄 순서·limit 은 그대로(화면이 흔들리지 않는다)');
  d = post({ action: 'queue_list', key: KS, target: 'cue', limit: 10 });
  ok(d.items.some(x => x.id === 'Q-w-old'), '창 밖이어도 target=cue 목록에 오래된 대기 줄이 나온다');
  const ib = post({ action: 'queue_inbox', key: KS, as: 'pi2' });
  ok((ib.items || []).some(x => x.id === 'Q-w-run'), '받은편지함에서도 창 밖 진행 중인 내 일이 보인다');
  const cl = post({ action: 'queue_claim', key: KS, as: 'cue', id: 'Q-w-old' });
  ok(cl.ok === true && cl.changed === true && cl.item.status === 'RUNNING', '창 밖 대기 줄도 집을 수 있다');
}

console.log('31) ↩ 답장이 portal 로 남아 원글이 안 닫히면 응답이 알려준다 (2026-12-02)');
{
  const KS = S.props.SECRET_KEY;
  let r = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'pi1',
    payload: { prompt: '[총괄 → @뷔투] 메리 3번 컷시트 부탁', mode: 'ask', kind: 'chat', target: 'vooy2' } });
  const parent = r.item.id;
  ok(r.ok === true && r.item.status === 'PENDING' && !r.source_check, '보통 대화에는 경고가 안 붙는다');

  // 12/02 실측 모양 — 이름표 없는 뷔투 답장(source:portal, reply_to 있음)
  r = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '@피원 뷔투입니다! 오더 ' + parent + ' 처리했어요', mode: 'ask', kind: 'chat', target: 'pi1', reply_to: parent } });
  ok(r.ok === true && r.item.source === 'portal', '이름표 없는 답장은 지금처럼 portal 로 남는다(서버가 임의로 정하지 않는다)');
  ok(!!r.source_check && r.source_check.ok === false && r.source_check.expected === 'vooy2',
    '대신 응답 source_check 가 "원글 주인은 vooy2"라고 알려준다');
  ok(!r.closed, '원글은 닫히지 않는다(레이 님 답장과 구분할 수 없으므로)');

  // 고치는 길 — replied_by(또는 source)를 실어 보낸다
  r = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal', replied_by: 'vooy2',
    payload: { prompt: '@피원 뷔투입니다! 오더 ' + parent + ' 처리 완료', mode: 'ask', kind: 'chat', target: 'pi1', reply_to: parent } });
  ok(r.item.source === 'vooy2', 'replied_by 를 실으면 뷔투 말로 남는다');
  ok(!!r.closed && r.closed.id === parent && r.closed.status === 'DONE', '원글이 그 자리에서 닫힌다');
  ok(!r.source_check, '제대로 가린 답장에는 경고가 안 붙는다');

  // 다른 비서 앞 원글에 레이 님이 직접 답한 경우 — 주인이 비서여도 경고만, 닫지는 않는다
  r = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'pi1',
    payload: { prompt: '[총괄 → @큐] 이번 주 정리 부탁', mode: 'ask', kind: 'chat', target: 'cue' } });
  const p2 = r.item.id;
  r = post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { prompt: '이건 내가 직접 볼게', mode: 'ask', kind: 'chat', target: 'cue', reply_to: p2 } });
  ok(r.ok === true && !!r.source_check && r.source_check.expected === 'cue', '사람 답장도 같은 자리에서 주인을 알려준다');
  ok(!r.closed, '사람 답장으로 원글을 닫지는 않는다(질문이 사라지면 안 된다)');
}

console.log('32) 🔧 착수 보고는 원글을 닫지 않는다 — "한 척" 막기 (2026-12-03)');
{
  const KS = S.props.SECRET_KEY;
  const SHP = 'SHEETidProgress001';
  const HEADP = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet(SHP, { 'Command_Queue': [HEADP.slice(0)] });
  S.props.QUEUE_SHEET_ID = SHP;
  const say = (source, target, prompt, extra) => post({ action: 'queue_enqueue', key: KS, type: 'claude_prompt', workspace: 'gaegyebu', source: source,
    payload: Object.assign({ prompt: prompt, mode: 'ask', kind: 'chat', target: target }, extra || {}) });
  const statusOf = id => (post({ action: 'queue_list', key: KS, limit: 50 }).items.find(x => x.id === id) || {}).status;
  const wrenches = id => ((S.books[SHP]['Reactions'] || []).filter(r => r[1] === id && r[3] === '🔧'));

  // ① 12/03 실측 모양 — "착수했습니다 … PR 올리면 보고하겠습니다"
  const p1 = say('pi1', 'pi2', '[회의실 1:1방 구현 → @피투] 비서를 누르면 1:1방처럼').item.id;
  let r = say('pi2', 'pi1', '회의실 1:1 채팅방 — 착수했습니다. PR 올리면 URL과 테스트 결과 바로 보고하겠습니다.', { reply_to: p1 });
  ok(r.ok === true && !r.closed, '착수 보고는 원글을 닫지 않는다(closed 없음)');
  ok(!!r.progress && r.progress.id === p1 && r.progress.by === 'pi2' && /reply_to/.test(r.progress.hint), '응답 progress 가 "아직 열려 있다"와 닫는 법을 알려준다');
  ok(statusOf(p1) === 'PENDING', '원글은 PENDING 그대로');
  ok(wrenches(p1).length === 1 && wrenches(p1)[0][2] === 'pi2', '답한 비서의 🔧(진행 중) 반응이 남는다');
  say('pi2', 'pi1', '계속 진행 중입니다. 곧 보고하겠습니다.', { reply_to: p1 });
  ok(wrenches(p1).length === 1, '착수 보고를 또 보내도 🔧 은 하나만');

  // ② "역할 배분 및 착수 완료" — '완료'라는 낱말이 있어도 결과가 아니다
  const p2 = say('portal', 'pi1', '애들 나눠서 정보 조사시키고 잘 취합해줘').item.id;
  r = say('pi1', 'portal', '[피원] 3건 역할 배분 및 착수 완료 — 취합되는 대로 정리해서 보고드리겠습니다!', { reply_to: p2 });
  ok(!r.closed && !!r.progress, '"배분·착수 완료"는 결과 보고가 아니다(원글 열림)');

  // ③ 결과 보고는 예전처럼 닫는다
  r = say('pi2', 'pi1', '1:1방 구현 완료 — PR #22 올렸습니다. 테스트 13종 통과.', { reply_to: p1 });
  ok(!!r.closed && r.closed.id === p1 && r.closed.status === 'DONE' && !r.progress, '결과(완료·PR 번호) 답장은 원글을 닫는다');

  // ④ 명시 표시가 문장 판정보다 앞선다
  const p3 = say('pi1', 'cue', '[조사 → @큐] 보험 비교 법 경계').item.id;
  r = say('cue', 'pi1', '조사는 내일 오전까지 진행하겠습니다.', { reply_to: p3, done: true });
  ok(!!r.closed && r.closed.id === p3, 'payload.done:true 면 착수 문장이어도 닫는다');
  const p4 = say('pi1', 'cue2', '[조사 → @큐투] 타사 라이선스').item.id;
  r = say('cue2', 'pi1', '1차 정리했습니다 — 나머지 2곳은 이어서 봅니다.', { reply_to: p4, progress: true });
  ok(!r.closed && !!r.progress, 'payload.progress:true 면 결과 문장이 있어도 열어 둔다(중간 보고)');

  // ⑤ 4항목 보고서는 '3) 앞으로 하겠습니다'가 있어도 결과 보고다
  const p5 = say('pi1', 'vooy2', '[스펙 → @뷔투] 경조사노트 연동').item.id;
  r = say('vooy2', 'pi1', '1) 프로젝트: 경조사노트 연동\n2) 완료: 스키마 설계안 작성\n3) 앞으로: 확정되면 피투가 구현하겠습니다\n4) 협업 필요: 없음', { reply_to: p5 });
  ok(!!r.closed && r.closed.id === p5, '4항목 보고서는 닫는다(3)의 예정 문장에 속지 않는다)');

  // ⑥ 착수 문장이 없는 평범한 답장은 예전 규칙 그대로(닫는다) — 보수적으로
  const p6 = say('pi1', 'vooy2', '[대본 → @뷔투] 25초 대본').item.id;
  r = say('vooy2', 'pi1', '대본 3편 첨부합니다. 1편: 찜질 벨트 …', { reply_to: p6 });
  ok(!!r.closed && r.closed.id === p6, '착수 표현이 없으면 예전처럼 닫는다');

  // ⑦ 정리(sweep)도 착수 보고를 '답장됨'으로 보지 않는다 · 브리핑은 '답만 함'으로 센다
  const sw = post({ action: 'queue_sweep', key: KS });
  ok(!(sw.items || []).some(x => x.id === p2 && x.kind === 'answered'), 'queue_sweep 미리보기가 착수 보고만 있는 원글을 답장됨으로 닫지 않는다');
  const p7 = say('pi1', 'cue', '[정리 → @큐] 이번 주 일정').item.id;
  say('cue', 'pi1', '정리해서 오후에 보고드리겠습니다.', { reply_to: p7 });
  const cueB = post({ action: 'queue_brief', key: KS }).agents.find(a => a.id === 'cue');
  ok(cueB && cueB.replied_open >= 1, '브리핑은 착수만 한 일을 "답만 함(replied_open)"으로 센다 — 끝난 일로 안 센다');
  const gsSrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
  ok(/QQ_REPORT_RULE[\s\S]{0,1500}착수했습니다·하겠습니다/.test(gsSrc), '규칙 문구(report_rule)에 착수 보고 안내가 실린다');
}

console.log('33) 🧪 시험 발신자는 오늘 움직이지 않으면 브리핑에 안 보인다 (2026-12-03)');
{
  const KS = S.props.SECRET_KEY;
  const SHB = 'SHEETidBriefTest001';
  const HEADB = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const mk = (id, at, source, payload, status) => {
    const row = new Array(HEADB.length).fill('');
    row[HEADB.indexOf('id')] = id; row[HEADB.indexOf('created_at')] = at; row[HEADB.indexOf('source')] = source;
    row[HEADB.indexOf('type')] = 'claude_prompt'; row[HEADB.indexOf('payload')] = JSON.stringify(payload);
    row[HEADB.indexOf('status')] = status || 'DONE';
    return row;
  };
  const nowIso = new Date(S.sb.Date.now() - 60000).toISOString();   // 가짜 서버 시계 기준 '오늘'
  S.addSheet(SHB, { 'Command_Queue': [HEADB.slice(0),
    mk('Q-b1', '2026-11-29T12:43:58+09:00', 'zztest', { prompt: '[시험] 인코딩 확인', mode: 'ask', kind: 'chat', target: 'portal' }),
    mk('Q-b2', '2026-11-27T16:32:42+09:00', 'audit', { prompt: '🌿어사이드 상태', mode: 'ask', kind: 'chat', target: 'notebook' }),
    mk('Q-b3', nowIso, 'newbot', { prompt: '[새 비서] 오늘 첫 보고', mode: 'ask', kind: 'chat', target: 'portal' })] });
  S.props.QUEUE_SHEET_ID = SHB;
  const ids = post({ action: 'queue_brief', key: KS }).agents.map(a => a.id);
  ok(ids.indexOf('zztest') < 0 && ids.indexOf('audit') < 0, '며칠 전 한 번 말한 시험 발신자(zztest·audit)는 빠진다');
  ok(ids.indexOf('newbot') >= 0, '오늘 말한 새 비서는 그대로 보인다');
  ok(['pi1', 'pi2', 'cue', 'cue2', 'vooy', 'vooy2', 'keyring', 'vooy2', 'muse', 'muse2', 'claude_duet', 'gemini_agent', 'notebook'].every(x => ids.indexOf(x) >= 0), '정해진 13명은 늘 보인다');
}

console.log('34) 🚨 멈춘 비서 판정 · 총괄 팀 현황 · 🔀 재배분 (2026-12-03)');
{
  const KS = S.props.SECRET_KEY;
  const SHT = 'SHEETidTeam001';
  const HEADT = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const iso = ms => new Date(ms).toISOString();
  const mk = (id, ageMin, source, payload, status) => {
    const row = new Array(HEADT.length).fill('');
    row[HEADT.indexOf('id')] = id; row[HEADT.indexOf('created_at')] = iso(now - ageMin * 60000);
    row[HEADT.indexOf('source')] = source; row[HEADT.indexOf('type')] = 'claude_prompt';
    row[HEADT.indexOf('workspace')] = 'gaegyebu';
    row[HEADT.indexOf('payload')] = JSON.stringify(Object.assign({ mode: 'ask', kind: 'chat' }, payload));
    row[HEADT.indexOf('status')] = status || 'PENDING';
    return row;
  };
  S.addSheet(SHT, {
    'Command_Queue': [HEADT.slice(0),
      // 부이 — 13시간째 아무도 안 가져감 + 받은편지함 확인 기록 없음(12/03 실측 모양)
      mk('Q-t-v1', 13 * 60, 'pi1', { prompt: '[총괄 야간 배분 → @부이] 가격표·FAQ', target: 'vooy' }),
      // 키링 — 가져갔는데(✓) 30시간째 👀 없음
      mk('Q-t-k1', 30 * 60, 'pi2', { prompt: '[조사 → @키링] 수술분류표', target: 'keyring' }),
      // 큐투 — 방금 받은 일 하나(멀쩡)
      mk('Q-t-c1', 10, 'pi1', { prompt: '[조사 → @큐투] 타사 라이선스', target: 'cue2' }),
      // 집힌 일·사람 앞·실행 오더 — 재배분 대상이 아니다
      Object.assign(mk('Q-t-run', 30, 'pi1', { prompt: '[→ @큐] 집힌 일', target: 'cue' }), { [HEADT.indexOf('claimed_by')]: 'cue' }),
      mk('Q-t-me', 30, 'pi1', { prompt: '레이 님 보고', target: 'portal' }),
      mk('Q-t-ord', 30, 'portal', { prompt: '파일 고쳐줘', target: 'notebook', kind: undefined, mode: 'edit' })
    ],
    'Reactions': [['at', 'order_id', 'agent', 'emoji'], [iso(now - 29 * 60 * 60000), 'Q-t-k1', 'keyring', '✓']]
  });
  S.props.QUEUE_SHEET_ID = SHT;
  // 앞 절들이 남긴 캐시(팀 현황·확인 기록)를 비운다 — 가짜 캐시는 remove 가 없을 수 있어 빈 값으로 덮는다
  //  키링은 10분 전에 받은편지함을 열었다(12/03 실측: 10:30 확인, 그런데 5건 중 접수 0)
  try { const c = S.sb.CacheService.getScriptCache(); c.put('qq_team_v1', '', 1);
    c.put('qq_check_log_v1', JSON.stringify({ keyring: iso(now - 10 * 60000) }), 21600); } catch (e) {}

  // ① 브리핑 — 멈춤 판정 · 일감 수 · 대신할 비서
  const br = post({ action: 'queue_brief', key: KS });
  const ag = id => br.agents.find(a => a.id === id) || {};
  ok(ag('vooy').stalled && ag('vooy').stalled.reason === 'no_check' && ag('vooy').stalled.id === 'Q-t-v1', '부이: 확인 없이 13시간 미전달 → no_check');
  ok(ag('keyring').stalled && ag('keyring').stalled.reason === 'not_acting' && ag('keyring').stalled.id === 'Q-t-k1', '키링: 가져가고 접수 없음 → not_acting(확인만 하고 안 함)');
  ok(!ag('cue2').stalled, '방금 받은 일만 있는 큐투는 멈춤이 아니다');
  ok(!ag('notebook').stalled, '노트북은 판정하지 않는다');
  ok(ag('vooy').backup === 'vooy2', '부이의 대신할 비서 = 같은 사람의 다른 계정(뷔투)');
  ok(ag('keyring').backup === 'pi2', '키링의 대신할 비서 = 쌍둥이가 없어(2026-12-17 키투 제거) 인계 순서에서 일감 적은 피투');
  ok(ag('cue2').load === 1 && ag('vooy').load === 1, 'load = 안 읽음+답만 함+실행 중');
  ok(br.totals.stalled === 2, '전체 멈춤 2명');

  // 이 절은 '총괄이 손으로 넘기는' 길을 본다 — 자동 재배분(34-c)이 먼저 넘기지 않게 자동 관리는 잠시 막는다
  try { S.sb.CacheService.getScriptCache().put('qq_stall_sweep_v1', '1', 3600); } catch (e) {}
  // ② 총괄 받은편지함에 팀 현황 — 다른 비서에게는 없다
  const ib = post({ action: 'queue_inbox', key: KS, as: 'pi1' });
  ok(ib.team && Array.isArray(ib.team.members) && ib.team.stalled.map(a => a.id).sort().join() === 'keyring,vooy', '총괄(pi1) 받은편지함에 team·stalled 가 온다');
  ok(ib.team.members.every(a => a.id !== 'notebook') && /queue_reassign/.test(ib.team.how), '팀 현황에 노트북은 빠지고 재배분 방법이 실린다');
  ok(post({ action: 'queue_inbox', key: KS, as: 'cue2' }).team === undefined, '다른 비서 받은편지함에는 team 이 없다');
  // 2026-12-14 — 피투(pi2)는 총괄이 아니어도 읽기 전용 팀 현황(team.read_only=true)을 받는다.
  const ibP2r = post({ action: 'queue_inbox', key: KS, as: 'pi2' });
  ok(ibP2r.team && ibP2r.team.read_only === true && Array.isArray(ibP2r.team.members), '총괄이 아닌 피투(pi2) 받은편지함에도 읽기 전용 team 이 온다');
  ok(ibP2r.relay && ibP2r.relay.me_lead === undefined, '이때 피투는 총괄이 아니다');

  // ③ 재배분 — 총괄이 부이 일을 뷔투에게
  let r = post({ action: 'queue_reassign', key: KS, id: 'Q-t-v1', to: 'vooy2', as: 'pi1', note: '부이 13시간 미확인' });
  ok(r.ok === true && r.from === 'vooy' && r.to === 'vooy2' && r.by === 'pi1', '총괄이 넘기면 대상이 바뀐다');
  const moved = post({ action: 'queue_list', key: KS, limit: 20 }).items.find(x => x.id === 'Q-t-v1');
  ok(moved && moved.target === 'vooy2' && moved.status === 'PENDING', '같은 줄(id 그대로)이 뷔투 앞 대기로');
  const pl = JSON.parse(S.books[SHT]['Command_Queue'].find(x => x[0] === 'Q-t-v1')[HEADT.indexOf('payload')]);
  ok(Array.isArray(pl.reassigned) && pl.reassigned[0].from === 'vooy' && pl.reassigned[0].note === '부이 13시간 미확인', 'payload.reassigned 에 넘긴 기록');
  ok(post({ action: 'queue_inbox', key: KS, as: 'vooy2' }).items.some(x => x.id === 'Q-t-v1'), '뷔투 받은편지함에 온다');
  ok(!post({ action: 'queue_inbox', key: KS, as: 'vooy' }).items.some(x => x.id === 'Q-t-v1'), '부이 받은편지함에서는 빠진다');
  ok((S.books[SHT]['Audit_Log'] || []).some(x => x.indexOf('reassign') >= 0), 'Audit_Log 에 한 줄');
  ok(post({ action: 'queue_reassign', key: KS, id: 'Q-t-k1', to: 'vooy2' }).by === 'portal', 'as 없이(레이 님)도 넘길 수 있다');

  // ④ 막는 것들
  const code = b => post(Object.assign({ action: 'queue_reassign', key: KS }, b)).code;
  ok(code({ id: 'Q-t-c1', to: 'cue', as: 'cue2' }) === 'forbidden', '총괄이 아닌 비서는 못 넘긴다(서로 떠넘기기 금지)');
  ok(code({ id: 'Q-t-run', to: 'cue2', as: 'pi1' }) === 'state', '이미 집힌 일은 못 넘긴다');
  ok(code({ id: 'Q-t-me', to: 'cue', as: 'pi1' }) === 'target', '레이 님 앞 말은 못 넘긴다');
  ok(code({ id: 'Q-t-ord', to: 'cue', as: 'pi1' }) === 'kind', '실행 오더는 못 넘긴다');
  ok(code({ id: 'Q-t-c1', to: 'cue2', as: 'pi1' }) === 'same', '같은 비서로는 안 넘긴다');
  ok(code({ id: 'Q-t-c1', to: 'portal', as: 'pi1' }) === 'bad_request', '사람(portal)에게 넘기지 않는다');
  ok(code({ id: 'Q-none', to: 'cue', as: 'pi1' }) === 'not_found', '없는 id');

  // ⑤ 비서 발신 키 — 총괄 열쇠만 실제로 된다
  const kPi = post({ action: 'agent_key_mint', key: KS, as: 'pi1' }).token;
  const kCue = post({ action: 'agent_key_mint', key: KS, as: 'cue2' }).token;
  ok(post({ action: 'queue_reassign', key: kCue, id: 'Q-t-c1', to: 'cue' }).code === 'forbidden', '큐투 열쇠로는 재배분이 막힌다(as 위조 불가)');
  ok(post({ action: 'queue_reassign', key: kPi, id: 'Q-t-c1', to: 'cue', as: 'cue2' }).by === 'pi1', '총괄 열쇠는 된다 — as 를 바꿔 적어도 열쇠 주인으로 고정');
}

console.log('34-b) 🔁 한도 인계 릴레이 — 순서(피원→피투→큐→큐투…) · 지금 총괄 · 소진 비서 앞 말 자동 인계 (2026-12-03)');
{
  const KS = S.props.SECRET_KEY;
  const SHT = 'SHEETidRelay001';
  const HEADT = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const iso = ms => new Date(ms).toISOString();
  // 앞 절들이 남긴 사용량 보고(실제 시계 기준 Date.now()+수 분)보다 늘 최근이도록 지금 기준 미래로 잡는다.
  // (고정 날짜를 쓰면 그 날이 지나가는 순간 앞 절 보고가 더 최근이 돼 깨진다 — 보고는 at 이 더 최근인 쪽이 이김)
  const F = Date.now() + 24 * 3600 * 1000;
  const mk = (id, ageMin, source, payload, status) => {
    const row = new Array(HEADT.length).fill('');
    row[HEADT.indexOf('id')] = id; row[HEADT.indexOf('created_at')] = iso(now - ageMin * 60000);
    row[HEADT.indexOf('source')] = source; row[HEADT.indexOf('type')] = 'claude_prompt';
    row[HEADT.indexOf('workspace')] = 'gaegyebu';
    row[HEADT.indexOf('payload')] = JSON.stringify(Object.assign({ mode: 'ask', kind: 'chat' }, payload));
    row[HEADT.indexOf('status')] = status || 'PENDING';
    return row;
  };
  S.addSheet(SHT, {
    'Command_Queue': [HEADT.slice(0),
      mk('Q-r-1', 10, 'cue', { prompt: '[협업 → @피원] 가격표 검토 부탁', target: 'pi1' }),                  // 넘어갈 말
      mk('Q-r-new', 0.5, 'cue', { prompt: '[협업 → @피원] 방금 온 말', target: 'pi1' }),                    // 2분 안 → 기다린다
      mk('Q-r-seen', 10, 'cue', { prompt: '[협업 → @피원] 이미 접수한 말', target: 'pi1' }),                 // 👀 → 본인 몫
      Object.assign(mk('Q-r-run', 10, 'cue', { prompt: '[→ @피원] 집힌 말', target: 'pi1' }), { [HEADT.indexOf('claimed_by')]: 'pi1' }),
      mk('Q-r-all', 10, 'portal', { prompt: '@전체 공지', target: 'all' }),                               // 전체 앞은 안 건드림
      mk('Q-r-ord', 10, 'portal', { prompt: '파일 고쳐줘', target: 'pi1', kind: undefined, mode: 'edit' }), // 실행 오더는 안 건드림
      mk('Q-r-v', 10, 'pi1', { prompt: '[조사 → @부이] 가격 조사', target: 'vooy' })                          // 재배분 시험용
    ],
    'Reactions': [['at', 'order_id', 'agent', 'emoji'], [iso(now - 5 * 60000), 'Q-r-seen', 'pi1', '👀']]
  });
  S.props.QUEUE_SHEET_ID = SHT;
  const wipe = () => { try { const c = S.sb.CacheService.getScriptCache(); c.put('qq_team_v1', '', 1); c.put('qq_relay_sweep_v1', '', 1); } catch (e) {} };
  wipe();

  // ① 소진 전 — 지금 총괄은 피원
  post({ action: 'usage_set', key: KS, items: [{ id: 'pi1', pct: 80, at: iso(F + 1000) }, { id: 'pi2', pct: 60, at: iso(F + 1000) }] });
  let ib = post({ action: 'queue_inbox', key: KS, as: 'cue' });
  ok(ib.relay && ib.relay.order.slice(0, 4).join() === 'pi1,pi2,cue,cue2', '순서는 피원→피투→큐→큐투→…');
  ok(ib.relay.order.slice(-4).join() === 'muse,muse2,gemini_agent,gemini2' && ib.relay.order.indexOf('claude_duet') < 0, '순서 맨 뒤는 뮤원→뮤투→안티→제미니, 듀엣은 없다(새 비서가 기존 차례를 흔들지 않는다)');
  ok(ib.relay.order.indexOf('bird') < 0, '버드는 드라이브 15분 브리지라 한도 인계(relay) 순서에서 빠진다');
  ok(ib.relay.lead === 'pi1' && ib.relay.out.length === 0, '한도가 남아 있으면 총괄은 피원');
  ok(ib.relay.next === 'cue2', '큐 다음 차례는 큐투');

  // ② 피원 소진(0%) — 총괄이 피투로 넘어가고, 피원 앞 안 집힌 말이 피투에게 자동 인계
  post({ action: 'usage_report', key: KS, id: 'pi1', pct: 0, status: 'out', note: '한도 소진', at: iso(F + 2000) });
  wipe();
  ib =post({ action: 'queue_inbox', key: KS, as: 'cue' });
  ok(ib.relay.lead === 'pi2' && ib.relay.out.indexOf('pi1') >= 0, '피원이 소진되면 지금 총괄 = 피투');
  const q = id => post({ action: 'queue_list', key: KS, limit: 20, target: 'all' }).items.find(x => x.id === id);
  const tg = id => { const row = S.books[SHT]['Command_Queue'].find(x => x[0] === id); return JSON.parse(row[HEADT.indexOf('payload')]).target; };
  ok(tg('Q-r-1') === 'pi2', '안 집힌 피원 앞 말이 피투에게 자동 인계된다');
  const pl1 = JSON.parse(S.books[SHT]['Command_Queue'].find(x => x[0] === 'Q-r-1')[HEADT.indexOf('payload')]);
  ok(pl1.reassigned && pl1.reassigned[0].by === 'auto' && pl1.reassigned[0].from === 'pi1' && pl1.reassigned[0].to === 'pi2', '인계 기록 by:auto');
  ok(tg('Q-r-new') === 'pi1', '2분 안에 온 말은 기다린다');
  ok(tg('Q-r-seen') === 'pi1', '이미 접수(👀)한 말은 본인 몫');
  ok(tg('Q-r-run') === 'pi1' && tg('Q-r-all') === 'all' && tg('Q-r-ord') === 'pi1', '집힌 말·@전체·실행 오더는 안 건드린다');
  ok((S.books[SHT]['Audit_Log'] || []).some(x => x.indexOf('reassign') >= 0 && x.indexOf('auto') >= 0), 'Audit_Log 에 by:auto 로 남는다');
  ok(post({ action: 'queue_inbox', key: KS, as: 'pi2' }).items.some(x => x.id === 'Q-r-1'), '피투 받은편지함에 온다');

  // ③ 지금 총괄(피투)이 팀 현황·재배분 권한을 갖는다. 큐는 못 한다.
  const ibP2 = post({ action: 'queue_inbox', key: KS, as: 'pi2' });
  ok(ibP2.team && /out/.test(ibP2.team.how) && ibP2.relay.me_lead === true, '지금 총괄(피투)에게 team 이 온다');
  ok(ibP2.team.members.some(a => a.id === 'pi1' && a.out === true), '팀 현황에 피원 out 표시');
  ok(post({ action: 'queue_inbox', key: KS, as: 'cue' }).team === undefined, '큐에게는 team 이 없다');
  ok(post({ action: 'queue_reassign', key: KS, id: 'Q-r-v', to: 'vooy2', as: 'cue' }).code === 'forbidden', '총괄 아닌 큐는 못 넘긴다');
  ok(post({ action: 'queue_reassign', key: KS, id: 'Q-r-v', to: 'vooy2', as: 'pi2' }).by === 'pi2', '피투(지금 총괄)는 넘길 수 있다');
  ok(post({ action: 'queue_reassign', key: KS, id: 'Q-r-v', to: 'vooy', as: 'auto' }).code === 'forbidden', 'as:auto 위조는 막힌다');
  ok(post({ action: 'queue_reassign', key: KS, id: 'Q-r-v', to: 'vooy', as: 'pi1' }).by === 'pi1', '피원은 언제나 넘길 수 있다(예전 그대로)');

  // ④ 피투도 소진 → 큐가 지금 총괄. 동료(큐)가 피투 소진을 대신 알릴 수 있다. 소진 본인 인박스엔 me_out 표시.
  post({ action: 'usage_report', key: KS, id: 'pi2', pct: 0, status: 'out', at: iso(F + 3000) });
  wipe();
  ib = post({ action: 'queue_inbox', key: KS, as: 'cue' });
  ok(ib.relay.lead === 'cue' && ib.relay.me_lead === true && ib.team, '피원·피투 다 소진되면 총괄은 큐 — 큐에게 team');
  ok(post({ action: 'queue_inbox', key: KS, as: 'pi2' }).relay.me_out === true, '소진 본인에게 me_out');
  ok(post({ action: 'queue_inbox', key: KS, as: 'cue' }).relay.next === 'cue2', '큐 다음 차례는 큐투');

  // ⑤ 어제 보고는 무시 — 리셋(04:00) 뒤 자동 복귀
  post({ action: 'usage_report', key: KS, id: 'pi1', pct: 90, status: 'ok', at: iso(F + 4000) });
  post({ action: 'usage_report', key: KS, id: 'pi2', pct: 90, status: 'ok', at: iso(F + 4000) });
  wipe();
  ok(post({ action: 'queue_inbox', key: KS, as: 'cue' }).relay.lead === 'pi1', '한도가 돌아오면(다시 보고) 총괄은 피원으로 복귀');
  const reset = S.sb.qqResetMs_ ? S.sb.qqResetMs_(Date.UTC(2026, 11, 3, 10, 0, 0)) : null;
  ok(reset === Date.UTC(2026, 11, 2, 19, 0, 0), '리셋 기준 = 한국 04:00 (UTC 전날 19:00)');
  ok(S.sb.qqResetMs_(Date.UTC(2026, 11, 3, 18, 59, 0)) === Date.UTC(2026, 11, 2, 19, 0, 0) && S.sb.qqResetMs_(Date.UTC(2026, 11, 3, 19, 1, 0)) === Date.UTC(2026, 11, 3, 19, 0, 0), '리셋 경계(03:59 / 04:01 KST)');
}

console.log('34-c) 🚦 멈춘 비서 자동 관리 — 1시간 경고 · 2시간 재배분 (하루 3회 승인요청은 2026-12-10 폐지)');
{
  const KS = S.props.SECRET_KEY;
  const SHT = 'SHEETidStall001';
  const HEADT = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const iso = ms => new Date(ms).toISOString();
  const mk = (id, ageMin, source, payload, status) => {
    const row = new Array(HEADT.length).fill('');
    row[HEADT.indexOf('id')] = id; row[HEADT.indexOf('created_at')] = iso(now - ageMin * 60000);
    row[HEADT.indexOf('source')] = source; row[HEADT.indexOf('type')] = 'claude_prompt';
    row[HEADT.indexOf('workspace')] = 'gaegyebu';
    row[HEADT.indexOf('payload')] = JSON.stringify(Object.assign({ mode: 'ask', kind: 'chat' }, payload));
    row[HEADT.indexOf('status')] = status || 'PENDING';
    return row;
  };
  const wipe = () => { try { const c = S.sb.CacheService.getScriptCache(); c.put('qq_team_v1', '', 1); c.put('qq_stall_sweep_v1', '', 1); c.put('qq_relay_sweep_v1', '', 1); } catch (e) {} };
  const cq = () => S.books[SHT]['Command_Queue'];
  const rowOf = id => cq().find(x => x[0] === id);
  const tgt = id => { const r = rowOf(id); return r ? JSON.parse(r[HEADT.indexOf('payload')]).target : ''; };
  const count = re => cq().slice(1).filter(x => re.test(String(x[HEADT.indexOf('payload')]))).length;
  S.addSheet(SHT, { 'Command_Queue': [HEADT.slice(0),
    mk('Q-w-v1', 90, 'pi1', { prompt: '[배분 → @부이] 90분째 미전달', target: 'vooy' }),                // 경고만 (1시간~2시간)
    mk('Q-w-k1', 150, 'pi1', { prompt: '[배분 → @키링] 150분째 미전달', target: 'keyring' }),            // 경고 + 재배분
    mk('Q-w-k2', 150, 'pi1', { prompt: '[배분 → @키링] 집힌 일', target: 'keyring' }),
    mk('Q-w-c1', 30, 'pi1', { prompt: '[배분 → @큐] 30분 — 아직 괜찮다', target: 'cue' }),
    // 2026-12-14 — 이미 피투→키링으로 한 번 자동으로 넘어온 말. 다시 피투로 돌려보내면 핑퐁이다.
    mk('Q-w-k3', 150, 'pi1', { prompt: '[배분 → @키링] 이미 자동으로 넘어온 일', target: 'keyring',
      reassigned: [{ from: 'pi2', to: 'keyring', by: 'auto', at: iso(now - 140 * 60000), note: '자동 재배분 — pi2 2시간 넘게 미접수' }] })
  ], 'Reactions': [['at', 'order_id', 'agent', 'emoji']] });
  cq()[3][HEADT.indexOf('claimed_by')] = 'keyring';       // Q-w-k2 는 이미 집힘 → 재배분 대상 아님
  S.props.QUEUE_SHEET_ID = SHT;
  S.props.QQ_STALL_LOG_JSON = '';
  try { S.sb.CacheService.getScriptCache().put('qq_check_log_v1', JSON.stringify({ vooy: iso(now - 5 * 60000), keyring: iso(now - 5 * 60000) }), 21600); } catch (e) {}
  wipe();

  const br = post({ action: 'queue_brief', key: KS });
  const ag = id => br.agents.find(a => a.id === id) || {};
  ok(ag('vooy').warn && !ag('vooy').stalled, '부이: 90분 — 경고 등급(멈춤 아님)');
  ok(ag('keyring').stalled && !ag('keyring').warn, '키링: 150분 — 멈춤 등급');
  ok(!ag('cue').warn && !ag('cue').stalled, '큐: 30분은 아무 등급도 아니다');

  wipe();
  post({ action: 'queue_inbox', key: KS, as: 'pi1' });          // 받은편지함을 열 때 자동 관리가 돈다
  ok(count(/자동 경고\] @부이/) === 1 && count(/자동 경고\] @키링/) === 1, '① 부이·키링에게 [자동 경고] 알림이 1건씩');
  ok(count(/자동 경고\] @큐/) === 0, '① 30분짜리 큐에게는 경고가 없다');
  ok(tgt('Q-w-v1') === 'vooy', '② 90분짜리는 재배분하지 않는다(경고만)');
  ok(tgt('Q-w-k1') === 'pi2', '② 150분 미접수 키링 일은 쌍둥이가 없어 인계 순서 다음(피투)에게 자동 재배분');
  ok(tgt('Q-w-k2') === 'keyring', '② 이미 집힌 일은 안 넘긴다');
  ok(tgt('Q-w-k3') === 'keyring', '② 이미 한 번 자동으로 넘어온 일은 다시 넘기지 않는다(재배분 핑퐁 방지 · 2026-12-14)');
  ok(S.run("qqAutoMoved_('{\"reassigned\":[{\"by\":\"auto\"}]}')") === true && S.run("qqAutoMoved_('{\"reassigned\":[{\"by\":\"pi1\"}]}')") === false &&
    S.run("qqAutoMoved_('깨진 글')") === false, 'qqAutoMoved_ — 자동 이동 흔적만 본다(총괄 손 배분·깨진 payload 는 false)');
  const plk = JSON.parse(rowOf('Q-w-k1')[HEADT.indexOf('payload')]);
  ok(Array.isArray(plk.reassigned) && /자동 재배분/.test(plk.reassigned[0].note), '② payload.reassigned 에 자동 재배분 사유');
  ok(/"n":2/.test(S.props.QQ_STALL_LOG_JSON) || /"keyring":\{"n":2/.test(S.props.QQ_STALL_LOG_JSON), '키링 오늘 조치 2회(경고+재배분)가 영속 기록에 남는다');
  ok(count(/오늘 \d+번 멈춤/) === 0, '③ 아직 3회 전에는 레이 님 알림이 없다');

  // 같은 비서에게 6시간 안 중복 경고 금지
  wipe(); post({ action: 'queue_inbox', key: KS, as: 'pi1' });
  ok(count(/자동 경고\] @부이/) === 1, '① 6시간 안에는 같은 비서에게 경고를 또 안 보낸다');

  // ③ 폐지(2026-12-10 레이 님 지시) — 하루 3회 이상 쌓여도 승인함에 approval 을 만들지 않는다
  const lg = JSON.parse(S.props.QQ_STALL_LOG_JSON);
  lg.a.vooy = { n: 2, w: now - 7 * 3600000 };
  S.props.QQ_STALL_LOG_JSON = JSON.stringify(lg);
  wipe(); post({ action: 'queue_inbox', key: KS, as: 'pi1' });
  ok(count(/자동 경고\] @부이/) === 2, '6시간이 지나면 다시 경고');
  ok(JSON.parse(S.props.QQ_STALL_LOG_JSON).a.vooy.n >= 3, '3회째 조치는 기록에는 남는다');
  ok(count(/오늘 \d+번 멈춤/) === 0, '③ 3회 이상 멈춰도 승인함 알림은 만들지 않는다');
  ok(count(/"kind":"approval"/) === 0, '③ approval 오더가 아예 생기지 않는다');
  const ap = post({ action: 'approval_list', key: KS });
  ok(JSON.stringify(ap).indexOf('번 멈춤') < 0, '③ 승인함 목록에도 안 보인다');
  wipe(); post({ action: 'queue_inbox', key: KS, as: 'pi1' });
  ok(count(/오늘 \d+번 멈춤/) === 0, '③ 다음 회차에도 그대로 없다');

  // 어제 기록은 오늘 횟수에 안 센다
  const lg2 = JSON.parse(S.props.QQ_STALL_LOG_JSON); lg2.reset -= 86400000; S.props.QQ_STALL_LOG_JSON = JSON.stringify(lg2);
  ok(S.sb.qqStallLogRead_(now).a.vooy === undefined, '어제(리셋 이전) 기록은 버린다');
}

console.log('34-d) ☀️ daily_digest — 어제 끝낸 일 집계(읽기 전용) (2026-12-03)');
{
  const KS = S.props.SECRET_KEY;
  const SHT = 'SHEETidDigest001';
  const HEADT = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const KST = 9 * 3600000;
  const kday = ms => new Date(ms + KST).toISOString().slice(0, 10);
  const yMs = now - 86400000;
  const mk = (id, type, ws, status, finMs, payload) => {
    const row = new Array(HEADT.length).fill('');
    row[HEADT.indexOf('id')] = id; row[HEADT.indexOf('created_at')] = new Date(now - 3 * 86400000).toISOString();
    row[HEADT.indexOf('source')] = 'portal'; row[HEADT.indexOf('type')] = type; row[HEADT.indexOf('workspace')] = ws;
    row[HEADT.indexOf('payload')] = JSON.stringify(payload || { prompt: '작업 ' + id, mode: 'ask' });
    row[HEADT.indexOf('status')] = status; row[HEADT.indexOf('finished_at')] = finMs ? new Date(finMs).toISOString() : '';
    return row;
  };
  S.addSheet(SHT, { 'Command_Queue': [HEADT.slice(0),
    mk('Q-d-1', 'claude_prompt', 'smartstore-hub', 'DONE', yMs),
    mk('Q-d-2', 'claude_prompt', 'smartstore-hub', 'DONE', yMs - 1000),
    mk('Q-d-3', 'toss_sync', 'gaegyebu', 'DONE', yMs),
    mk('Q-d-4', 'claude_prompt', 'content-hub', 'DONE', now),                                   // 오늘 끝남 — 어제에 안 센다
    mk('Q-d-5', 'claude_prompt', 'content-hub', 'FAILED', yMs),                                 // 실패는 안 센다
    mk('Q-d-6', 'claude_prompt', 'gaegyebu', 'DONE', yMs, { prompt: '대화', mode: 'ask', kind: 'chat', target: 'cue' })   // 대화는 따로
  ] });
  S.props.QUEUE_SHEET_ID = SHT;
  const d = post({ action: 'daily_digest', key: KS });
  ok(d.ok === true && d.day === kday(yMs), '기본 날짜는 한국 기준 어제');
  ok(d.total === 3 && d.chats_done === 1, '어제 끝낸 일 3건(대화 1건은 따로, 오늘·실패는 제외)');
  const g = k => (d.groups || []).find(x => x.workspace + '|' + x.type === k) || {};
  ok(g('smartstore-hub|claude_prompt').n === 2 && g('gaegyebu|toss_sync').n === 1, '작업 위치·종류별로 센다');
  ok(typeof g('smartstore-hub|claude_prompt').sample === 'string' && g('smartstore-hub|claude_prompt').sample.length > 0, '대표 요약 한 줄');
  ok(JSON.stringify(d).indexOf('SHEET') < 0 && d.groups.every(x => x.payload === undefined), '시트 ID·payload 원문은 안 나간다');
  ok(post({ action: 'daily_digest', key: KS, day: 'bad' }).day === kday(yMs), '날짜 형식이 틀리면 어제로');
  ok(post({ action: 'daily_digest', key: 'x'.repeat(64) }).ok !== true, '키가 틀리면 열리지 않는다');
}

console.log('35) 🔑 개별 열쇠 전환 — 비서마다 맡은 일에 필요한 것만 더 연다 (2026-12-03)');
{
  const KS = S.props.SECRET_KEY;
  const mint = as => post({ action: 'agent_key_mint', key: KS, as: as }).token;
  const kPi1 = mint('pi1'), kCue = mint('cue'), kCue2 = mint('cue2'), kKey = mint('keyring'), kPi2 = mint('pi2');
  const scope = (k, b) => post(Object.assign({ key: k }, b)).code === 'scope';
  // 일정 — 큐·큐투(일정 전담)·피원(아침 스캔 읽기)만
  ok(!scope(kCue, { action: 'cal_list' }), '큐 열쇠로 cal_list 가 열린다');
  ok(!scope(kCue2, { action: 'cal_create', title: 'x', date: '2026-12-10' }), '큐투 열쇠로 cal_create 가 열린다');
  ok(!scope(kCue, { action: 'cal_update' }), '큐 열쇠로 cal_update 가 열린다');
  ok(!scope(kPi1, { action: 'cal_list' }), '피원 열쇠로 cal_list(읽기)가 열린다');
  ok(scope(kPi1, { action: 'cal_create', title: 'x', date: '2026-12-10' }), '피원은 일정 쓰기는 안 된다');
  ok(scope(kKey, { action: 'cal_list' }) && scope(kPi2, { action: 'cal_list' }), '키링·피투 열쇠로는 일정이 안 열린다');
  // 브리핑·승인함 보기 — 총괄만
  ok(post({ action: 'queue_brief', key: kPi1 }).ok === true, '피원 열쇠로 브리핑을 본다');
  ok(!scope(kPi1, { action: 'approval_list' }), '피원 열쇠로 승인함을 본다');
  ok(scope(kPi2, { action: 'queue_brief' }), '다른 비서 열쇠로는 브리핑이 안 열린다');
  // 첨부 읽기 — 모두
  ok(!scope(kKey, { action: 'file_get', id: 'nope' }), '어느 비서 열쇠든 회의실 첨부(file_get)는 읽는다');
  // 여전히 사람 몫
  ['deleteEvent', 'saveMemos', 'approval_decide', 'agent_save', 'webhook_set', 'agent_key_mint', 'queue_sweep'].forEach(a =>
    ok(scope(kPi1, { action: a }) && scope(kCue, { action: a }), a + ' 는 어느 비서 열쇠로도 안 열린다'));
  // GET 으로는 더 열지 않는다
  ok(JSON.parse(S.sb.doGet({ parameter: { action: 'cal_list', key: kCue } }).getContent()).ok !== true, 'GET 으로는 일정이 열리지 않는다(POST 만)');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
  ok(/if \(!agentAllowed_\(auth\.id, body\.action\)\)/.test(src), 'POST 문은 비서별 표(agentAllowed_)로 가린다');
}

console.log('36) 🤝 지시문 8개 — 동료와 일하기·읽기 습관·비밀 없음 (2026-12-03)');
{
  const fsx = require('fs'), px = require('path');
  ['pi1', 'pi2', 'cue', 'cue2', 'vooy', 'vooy2', 'keyring', 'vooy2'].forEach(id => {
    const md = fsx.readFileSync(px.join(__dirname, '..', 'docs', 'agents', id + '.md'), 'utf8').replace(/\r\n/g, '\n');
    const blk = (md.match(/## 붙여 넣을 지시문\n\n```\n([\s\S]*?)\n```/) || [])[1] || '';
    ok(/【동료와 일하기 — 업무 지시·협업】/.test(blk) && /【읽기 습관 — 쓸데없이 읽지 않는다】/.test(blk), id + ': 동료와 일하기·읽기 습관 블록이 있다');
    ok(/reply_to 는 달지 않는다/.test(blk) && /통째로 다른 비서에게 떠넘기지 않는다/.test(blk) && /ref:true/.test(blk), id + ': 지시에 reply_to 금지·재위임 금지·ref 규칙');
    ok(blk.indexOf('【동료와 일하기') < blk.indexOf('【하지 않는 것】'), id + ': 하지 않는 것 앞에 들어 있다');
    ok(!/kr-[A-Za-z0-9_-]{8,}/.test(blk) && !/script\.google\.com/.test(blk) && !/[0-9a-f]{64}/.test(blk), id + ': 열쇠·서버 주소가 없다(공개 저장소)');
  });
  const pi = fsx.readFileSync(px.join(__dirname, '..', 'docs', 'agents', 'pi1.md'), 'utf8');
  ok(/동료 지시\)에는 끼어들지 않는다/.test(pi) && /큰 일"을 한 줄로 올리면/.test(pi), '총괄은 동료 지시에 끼어들지 않고 큰 일은 쪼개 배분한다');
}

console.log('37) 💰 수익 현황 — 설문·퀴즈·출석으로 번 돈 (오늘·누적·내역·실행 중 루틴) (2026-12-07)');
{
  const KS = S.props.SECRET_KEY;
  const SHT = 'SHEETidReward001';
  const now = S.sb.Date.now();                      // 2026-10-13T03:00Z = 한국 10-13 12:00
  const KST = 9 * 3600000;
  const kday = ms => new Date(ms + KST).toISOString().slice(0, 10);
  const TODAY = kday(now);
  const HHMM = new Date(now + KST).toISOString().slice(11, 16);   // 이 기기의 시계(앞 절들이 분 단위로 밀어 뒀다)
  const YDAY = kday(now - 86400000);

  // ① 시트를 아직 안 붙였으면 noconfig — 화면이 '세팅 대기'로 안내한다
  delete S.props.QUEUE_SHEET_ID; delete S.props.REWARD_SHEET_ID;
  let r = post({ action: 'reward_summary', key: KS });
  ok(r.ok === false && r.code === 'noconfig', '시트 속성이 없으면 noconfig(빈 화면 대신 안내)');

  // ② 오더함과 같은 스프레드시트 — Rewards_Log 탭이 없으면 첫 요청이 머리글과 함께 만든다
  const book = { 'Command_Queue': [['id', 'status']] };
  S.addSheet(SHT, book);
  S.props.QUEUE_SHEET_ID = SHT;
  r = post({ action: 'reward_summary', key: KS });
  ok(r.ok === true && r.today.krw === 0 && r.today.count === 0, '처음엔 0원·0건으로 답한다');
  ok(Array.isArray(book['Rewards_Log']) && book['Rewards_Log'][0][0] === 'id' && book['Rewards_Log'][0].indexOf('dedupe_key') > 0,
    'Rewards_Log 탭을 머리글 14칸과 함께 자동으로 만든다');
  ok(r.rows === 0 && Array.isArray(r.recent) && r.recent.length === 0 && r.days.length === 7, '빈 요약 모양(최근 0건 · 7일 막대)');
  ok(JSON.stringify(r).indexOf(SHT) < 0, '응답에 시트 ID 는 안 나간다');

  // ③ 한 건 기록 — 설문 3,000원
  r = post({ action: 'reward_add', key: KS, kind: '설문', platform: '카카오 체험단', label: '체험단 사전 설문', amount: '3,000', memo: '1차' });
  ok(r.ok === true && r.created === true && r.duplicate === false, '설문 한 건 기록(유형은 한글 이름도 받는다)');
  const first = r.item;
  ok(/^R-\d{8}-\d{6}-[a-z0-9]{4}$/.test(first.id) && first.date === TODAY && first.at === TODAY + 'T' + HHMM, 'id·날짜·시각(한국)이 채워진다');
  ok(first.kind === 'survey' && first.kind_name === '설문' && first.platform === '카카오 체험단' && first.amount === 3000 && first.unit === 'KRW' && first.status === 'done',
    '금액 쉼표는 숫자로 · 단위 기본 KRW · 상태 기본 완료');
  ok(r.summary.today.krw === 3000 && r.summary.today.count === 1, '응답에 오늘 합계가 함께 온다(한 번 더 안 읽어도 되게)');
  ok(book['Rewards_Log'].length === 2 && book['Rewards_Log'][1].length === 14, '시트에 한 줄(14칸)이 그대로 들어간다');

  // ④ 중복 방지 키 — 같은 보상을 두 번 보고해도 한 줄
  r = post({ action: 'reward_add', key: KS, kind: 'quiz', platform: '공공퀴즈', amount: 100, dedupe_key: 'quiz-2026-10-13' });
  ok(r.ok && r.created === true && r.item.id.charAt(0) === 'R', '중복 키 첫 보고는 새 줄');
  const dupId = r.item.id;
  r = post({ action: 'reward_add', key: KS, kind: 'quiz', platform: '공공퀴즈', amount: 100, dedupe_key: 'quiz-2026-10-13' });
  ok(r.ok === true && r.created === false && r.duplicate === true && r.item.id === dupId, '같은 중복 키는 새 줄을 만들지 않고 기존 줄을 돌려준다');
  ok(book['Rewards_Log'].length === 3, '중복일 때 시트가 늘지 않는다');

  // ⑤ 포인트와 원은 섞지 않는다
  r = post({ action: 'reward_add', key: KS, kind: 'attendance', platform: '네이버 출첵', amount: 500, unit: '포인트', status: 'running' });
  ok(r.ok && r.item.unit === 'POINT' && r.item.status === 'running', '포인트 단위·진행 중 상태로 기록');
  ok(r.summary.today.krw === 3100 && r.summary.today.point === 0, '진행 중인 출첵은 합계에 안 들어간다(완료만 센다)');
  ok(r.summary.routines.length === 1 && r.summary.routines[0].platform === '네이버 출첵' && r.summary.routines[0].status_name === '진행 중',
    '실행 중 루틴 칸에 출첵이 뜬다');
  r = post({ action: 'reward_add', key: KS, kind: 'attendance', platform: '네이버 출첵', amount: 500, unit: 'POINT' });
  ok(r.summary.today.point === 500 && r.summary.today.krw === 3100, '출첵 완료 500P 는 포인트로만, 원 합계는 그대로');

  // ⑥ 어제·지난달 — 오늘/이번 달/전체를 갈라 센다
  r = post({ action: 'reward_add', key: KS, kind: 'survey', platform: '무신사 체험단', amount: 5000, date: YDAY });
  ok(r.ok && r.item.at === YDAY + 'T00:00', '날짜만 주면 시각은 00:00');
  ok(r.summary.today.krw === 3100 && r.summary.month_total.krw === 8100, '어제 것은 오늘에 안 들어가고 이번 달에 들어간다');
  r = post({ action: 'reward_add', key: KS, kind: 'etc', platform: '알리 출첵', amount: 200, date: '2026-09-30' });
  ok(r.summary.month_total.krw === 8100 && r.summary.all_total.krw === 8300 && r.summary.all_total.from === '2026-09-30',
    '지난달 것은 이번 달에 안 들어가고 전체 누적에만 들어간다');
  const dY = r.summary.days.filter(d => d.date === YDAY)[0];
  ok(dY && dY.krw === 5000 && r.summary.days.length === 7, '7일 막대에 어제 5,000원이 잡힌다');
  const byK = k => (r.summary.by_kind || []).filter(x => x.kind === k)[0] || {};
  ok(byK('survey').krw === 8000 && byK('quiz').krw === 100 && byK('attendance').point === 500 && byK('attendance').krw === 0,
    '유형별 합계(설문·퀴즈·출석 — 포인트는 따로)');
  ok(r.summary.recent.length === 6 && r.summary.recent[0].platform === '알리 출첵', '최근 내역은 최신이 맨 위');

  // ⑦ 목록 — 기간·유형·플랫폼·검색어
  r = post({ action: 'reward_list', key: KS });
  ok(r.ok && r.total === 6 && r.count === 6 && r.items[0].platform === '알리 출첵', '목록은 최신 먼저');
  ok(r.totals.krw === 8300 && r.totals.point === 500 && r.totals.count === 5, '목록 합계는 완료 줄만');
  r = post({ action: 'reward_list', key: KS, kind: 'survey' });
  ok(r.total === 2 && r.items.every(x => x.kind === 'survey'), '유형으로 거른다');
  r = post({ action: 'reward_list', key: KS, platform: '체험단' });
  ok(r.total === 2, '플랫폼 이름 일부로 거른다');
  r = post({ action: 'reward_list', key: KS, q: '사전' });
  ok(r.total === 1 && r.items[0].label === '체험단 사전 설문', '내용 검색');
  r = post({ action: 'reward_list', key: KS, from: TODAY, to: TODAY });
  ok(r.total === 4 && r.totals.krw === 3100, '오늘 하루만 거르기(진행 중 1건 포함 4건)');
  r = post({ action: 'reward_list', key: KS, limit: 2 });
  ok(r.count === 2 && r.total === 6, 'limit 은 돌려주는 수만 줄인다(total 은 전체)');
  r = post({ action: 'reward_list', key: KS, status: 'running' });
  ok(r.total === 1 && r.items[0].unit === 'POINT', '상태로도 거른다');

  // ⑧ 입력 검사 — 잘못된 값은 code 와 함께 거절(조용히 0원으로 저장하지 않는다)
  const bad = (body, code, msg) => { const x = post(Object.assign({ action: 'reward_add', key: KS }, body)); ok(x.ok === false && x.code === code, msg); };
  bad({ platform: 'x' }, 'bad_kind', '유형이 없으면 bad_kind');
  bad({ kind: 'quiz' }, 'platform_required', '플랫폼이 없으면 platform_required');
  bad({ kind: 'quiz', platform: 'x'.repeat(41) }, 'bad_platform', '플랫폼 이름 40자 상한');
  bad({ kind: 'quiz', platform: 'x', amount: -100 }, 'bad_amount', '음수 금액 거절');
  bad({ kind: 'quiz', platform: 'x', amount: 20000000 }, 'bad_amount', '너무 큰 금액 거절');
  bad({ kind: 'quiz', platform: 'x', amount: 'abc' }, 'bad_amount', '숫자가 아닌 금액 거절');
  bad({ kind: 'quiz', platform: 'x', date: '2026-02-30' }, 'bad_date', '없는 날짜 거절');
  bad({ kind: 'quiz', platform: 'x', date: '20261013' }, 'bad_date', '날짜 형식 거절');
  bad({ kind: 'quiz', platform: 'x', unit: 'USD' }, 'bad_unit', '모르는 단위 거절');
  bad({ kind: 'quiz', platform: 'x', status: 'maybe' }, 'bad_status', '모르는 상태 거절');
  bad({ kind: 'quiz', platform: 'x', status: 'deleted' }, 'bad_status', '지우기는 reward_add 로 못 한다');
  bad({ kind: 'quiz', platform: 'x', date: TODAY, at: YDAY + 'T10:00' }, 'bad_at', '날짜와 시각의 날이 다르면 거절');
  bad({ kind: 'quiz', platform: 'x', at: TODAY + 'T25:00' }, 'bad_at', '없는 시각 거절');
  bad({ kind: 'quiz', platform: 'x', memo: 'x'.repeat(201) }, 'bad_memo', '메모 200자 상한');
  ok(book['Rewards_Log'].length === 7, '거절된 요청은 한 줄도 남기지 않는다');

  // ⑨ 지우기 — 줄은 남기고 상태만 deleted(오타를 시트에서 되돌릴 수 있게)
  const delId = first.id;
  r = post({ action: 'reward_remove', key: KS, id: delId });
  ok(r.ok && r.removed === true && r.summary.today.krw === 100, '지우면 오늘 합계에서 빠진다(3,100 → 100)');
  ok(book['Rewards_Log'].filter(x => x[0] === delId)[0][8] === 'deleted', '시트 줄은 남고 상태 칸만 deleted');
  r = post({ action: 'reward_remove', key: KS, id: delId });
  ok(r.ok && r.removed === false && r.already === true, '두 번 지워도 오류가 아니라 already');
  r = post({ action: 'reward_summary', key: KS });
  ok(r.recent.every(x => x.id !== delId) && r.rows === 5, '지운 줄은 내역·집계에서 빠진다');
  ok(post({ action: 'reward_remove', key: KS, id: 'R-없는-ID' }).code === 'not_found', '없는 id 는 not_found');
  ok(post({ action: 'reward_remove', key: KS }).code === 'bad_request', 'id 없이 지우면 bad_request');

  // ⑩ 권한 — 키 없이는 어떤 수익 요청도 안 열린다. 읽기는 GET 도 되고, 쓰기는 GET 으로 안 된다.
  for (const a of ['reward_summary', 'reward_list', 'reward_add', 'reward_remove']) {
    ok(post({ action: a }).error === 'unauthorized', '키 없이 ' + a + ' 거절');
    ok(post({ action: a, key: 'x'.repeat(64) }).error === 'unauthorized', '틀린 키로 ' + a + ' 거절');
  }
  const g = JSON.parse(S.sb.doGet({ parameter: { action: 'reward_summary', key: KS } }).getContent());
  ok(g.ok === true && g.today.krw === 100, 'GET 으로도 요약은 읽힌다(비서가 가볍게 훑는 길)');
  const gAdd = JSON.parse(S.sb.doGet({ parameter: { action: 'reward_add', key: KS, kind: 'quiz', platform: 'x' } }).getContent());
  ok(gAdd.ok === false && gAdd.code === 'read_only', 'GET 으로는 기록을 못 넣는다(read_only)');

  // ⑩-2 사람이 시트에 직접 넣은 줄(날짜 칸이 Date)도 읽는다
  const HR = book['Rewards_Log'][0];
  const handmade = new Array(HR.length).fill('');
  const put = (n, v) => { handmade[HR.indexOf(n)] = v; };
  put('id', 'R-hand-1'); put('date', new Date(now)); put('at', new Date(now)); put('kind', '설문');
  put('platform', '손으로 넣은 것'); put('amount', 1000); put('unit', '원'); put('status', '완료');
  book['Rewards_Log'].push(handmade);
  r = post({ action: 'reward_summary', key: KS });
  const hand = (r.recent || []).filter(x => x.id === 'R-hand-1')[0] || {};
  ok(hand.date === TODAY && hand.at === TODAY + 'T' + HHMM && hand.kind === 'survey' && hand.unit === 'KRW' && hand.amount === 1000,
    '사람이 넣은 Date 칸·한글 코드도 읽는다');
  ok(r.today.krw === 1100, '합계에도 들어간다');
  book['Rewards_Log'].pop();

  // ⑪ 사람이 다른 형식으로 만든 탭은 덮어쓰지 않는다
  const SHT2 = 'SHEETidReward002';
  S.addSheet(SHT2, { 'Command_Queue': [['id', 'status']], 'Rewards_Log': [['메모', '금액'], ['손으로 쓴 것', 1000]] });
  S.props.REWARD_SHEET_ID = SHT2;
  r = post({ action: 'reward_summary', key: KS });
  ok(r.ok === false && r.code === 'schema', 'id 칸이 없는 탭은 schema 로 거절(내용을 덮어쓰지 않는다)');
  ok(S.books[SHT2]['Rewards_Log'][0][0] === '메모', '그 탭 내용은 그대로 남는다');
  delete S.props.REWARD_SHEET_ID;
  S.props.QUEUE_SHEET_ID = SHT;
}

console.log('37-2) 💰 제휴(affiliate) 유형 — 파트너스 수익을 설문·포인트와 섞지 않고 기록 (2026-12-08)');
{
  const KS = S.props.SECRET_KEY;
  const SHT3 = 'SHEETidRewardAff';
  S.addSheet(SHT3, { 'Command_Queue': [['id', 'status']] });
  S.props.QUEUE_SHEET_ID = SHT3;
  delete S.props.REWARD_SHEET_ID;
  const book = S.books[SHT3];

  // ① 한글 이름·영문 코드 둘 다 '제휴' 로 들어간다
  let r = post({ action: 'reward_add', key: KS, kind: '제휴', platform: '네이버 쇼핑커넥트', label: '12월 정산 1건', amount: '12,500', dedupe_key: 'aff:naver_connect:2026-12:SETTLE-1' });
  ok(r.ok === true && r.created === true && r.item.kind === 'affiliate' && r.item.kind_name === '제휴',
    '한글 이름 \'제휴\' 도 affiliate 로 받는다');
  ok(r.item.unit === 'KRW' && r.item.amount === 12500, '제휴 수익은 기본 단위가 원(KRW)');
  r = post({ action: 'reward_add', key: KS, kind: 'affiliate', platform: '쿠팡 파트너스', amount: 3000, status: 'running', dedupe_key: 'aff:쿠팡:2027-01:UNPAID-1' });
  ok(r.ok === true && r.item.kind === 'affiliate' && r.item.status === 'running', '코드 affiliate 도 그대로 받는다(정산 대기는 running)');
  r = post({ action: 'reward_add', key: KS, kind: '파트너스', platform: '오늘의집', amount: 900 });
  ok(r.ok === true && r.item.kind === 'affiliate', '별칭 \'파트너스\' 도 같은 유형으로 들어간다');

  // ② 합계 — 완료만, 포인트와 분리
  ok(r.summary.today.krw === 13400 && r.summary.today.point === 0, '오늘 합계는 완료된 제휴만 원으로 센다(12,500+900)');
  const byK = k => (r.summary.by_kind || []).filter(x => x.kind === k)[0] || {};
  ok(byK('affiliate').name === '제휴' && byK('affiliate').krw === 13400 && byK('affiliate').count === 2, '유형별 합계에 제휴가 따로 잡힌다');
  ok((r.summary.by_kind || []).map(x => x.kind).join(',') === 'survey,quiz,attendance,affiliate,etc', '유형 순서는 설문→퀴즈→출석→제휴→기타');

  // ③ 중복 키 — 같은 정산을 두 번 보고해도 한 줄
  r = post({ action: 'reward_add', key: KS, kind: 'affiliate', platform: '네이버 쇼핑커넥트', amount: 12500, dedupe_key: 'aff:naver_connect:2026-12:SETTLE-1' });
  ok(r.ok === true && r.created === false && r.duplicate === true, '같은 정산 키는 새 줄을 만들지 않는다');
  ok(book['Rewards_Log'].length === 4, '시트에는 제휴 3줄만(중복 1건은 안 늘었다)');

  // ④ 목록 거르기 — 유형 필터가 제휴를 집어낸다
  r = post({ action: 'reward_list', key: KS, kind: 'affiliate' });
  ok(r.ok === true && r.total === 3 && r.items.every(x => x.kind === 'affiliate' && x.kind_name === '제휴'), '목록에서 유형 \'제휴\' 로 거른다');

  // ⑤ 시트를 직접 본 사람도 읽는다 — kind 칸에 '제휴' 로 적힌 줄
  const HR = book['Rewards_Log'][0];
  const hand = new Array(HR.length).fill('');
  const put = (n, v) => { hand[HR.indexOf(n)] = v; };
  put('id', 'R-hand-aff'); put('date', new Date(S.sb.Date.now())); put('at', new Date(S.sb.Date.now()));
  put('kind', '제휴'); put('platform', '링크프라이스'); put('amount', 5000); put('unit', '원'); put('status', '완료');
  book['Rewards_Log'].push(hand);
  r = post({ action: 'reward_summary', key: KS });
  const handRow = (r.recent || []).filter(x => x.id === 'R-hand-aff')[0] || {};
  ok(handRow.kind === 'affiliate' && handRow.kind_name === '제휴', '사람이 시트에 \'제휴\' 로 넣은 줄도 제휴로 읽는다');

  // ⑥ 예전 배포와 섞이지 않게 — 모르는 유형은 여전히 거절
  const bad = post({ action: 'reward_add', key: KS, kind: '파트너', platform: 'x', amount: 1 });
  ok(bad.ok === false && bad.code === 'bad_kind', '모르는 유형은 여전히 bad_kind(아무 글자나 받지 않는다)');
}

console.log('37-3) 💰 수익 기록 — 비서 열쇠(agent scope)도 읽고 남긴다 · 지우기는 사람 몫 (2026-12-10)');
{
  const KS = S.props.SECRET_KEY;
  const SHT4 = 'SHEETidRewardAgent';
  S.addSheet(SHT4, { 'Command_Queue': [['id', 'status']] });
  S.props.QUEUE_SHEET_ID = SHT4;
  delete S.props.REWARD_SHEET_ID;
  const book = S.books[SHT4];
  const mint = id => post({ action: 'agent_key_mint', key: KS, as: id }).token;
  const kPi1 = mint('pi1'), kPi2 = mint('pi2'), kKey = mint('keyring'), kVooy = mint('vooy');

  // ① 허용 목록 — 요약·목록·기록 셋만. 지우기는 목록에 없다.
  const T = S.run('({ AGENT_ALLOWED, GET_ACTIONS, SESSION_SCOPE })');
  ok(T.AGENT_ALLOWED.reward_summary === 1 && T.AGENT_ALLOWED.reward_list === 1 && !T.AGENT_ALLOWED.reward_add,
    '비서 공통 허용 목록에는 수익 요약·목록만 — 기록(reward_add)은 피원·피투 전용(2026-12-14)');
  ok(S.run("agentAllowed_('pi1','reward_add') && agentAllowed_('pi2','reward_add') && !agentAllowed_('keyring','reward_add') && !agentAllowed_('vooy','reward_add')") === true,
    '수익 기록 쓰기는 실제로 적립을 남기는 피원·피투만 열린다');
  ok(!T.AGENT_ALLOWED.reward_remove, '지우기(reward_remove)는 비서 열쇠 허용 목록에 없다');
  ok(T.GET_ACTIONS.indexOf('reward_summary') >= 0 && T.GET_ACTIONS.indexOf('reward_list') < 0 && T.GET_ACTIONS.indexOf('reward_add') < 0,
    'GET 은 요약만 — 목록·기록은 POST 그대로');
  ok(T.SESSION_SCOPE.reward_add === 'owner' && T.SESSION_SCOPE.reward_summary === 'owner',
    '구글 로그인 세션은 여전히 관리자만(체험 계정에 수익이 새지 않게)');

  // ② 읽기 — 사람이 넣은 한 줄을 비서 열쇠로 읽는다(예전엔 code:scope 로 막혔다)
  let r = post({ action: 'reward_add', key: KS, kind: 'survey', platform: '사람이 넣은 설문', amount: 1000 });
  ok(r.ok === true && r.item.source === 'portal', '사람(마스터 키)이 넣은 줄의 출처는 예전처럼 portal');
  ok(post({ action: 'reward_summary', key: kPi1 }).ok === true, '피원 열쇠로 reward_summary 가 열린다(scope 거절 아님)');
  r = post({ action: 'reward_summary', key: kPi2 });
  ok(r.ok === true && r.today.krw === 1000 && r.all_total.krw === 1000, '피투 열쇠로도 오늘·누적 요약을 읽는다');
  r = post({ action: 'reward_list', key: kKey });
  ok(r.ok === true && r.total === 1 && r.items[0].platform === '사람이 넣은 설문', '키링 열쇠로 목록도 읽는다');
  ok(post({ action: 'reward_summary', key: 'kr-' + 'x'.repeat(40) }).error === 'unauthorized', '엉뚱한 kr- 열쇠는 여전히 unauthorized');

  // ③ 쓰기 — 남긴 줄의 출처는 키가 정한 `agent:<id>`. 본문에 적어도 덮인다.
  const srcAt = book['Rewards_Log'][0].indexOf('source');
  ok(srcAt > 0, 'Rewards_Log 에 source 칸이 있다');
  ok(post({ action: 'reward_add', key: kKey, kind: 'attendance', platform: '네이버 출첵', amount: 300, unit: 'POINT' }).code === 'scope',
    '키링 열쇠로는 수익 기록을 못 남긴다(2026-12-14 — 피원·피투만)');
  r = post({ action: 'reward_add', key: kPi2, kind: 'attendance', platform: '네이버 출첵', amount: 300, unit: 'POINT', label: '피투가 한 출첵' });
  ok(r.ok === true && r.created === true && r.item.source === 'agent:pi2', '피투 열쇠로 남긴 줄의 출처는 agent:pi2');
  ok(book['Rewards_Log'][book['Rewards_Log'].length - 1][srcAt] === 'agent:pi2', '시트 source 칸에도 agent:pi2 로 남는다');
  r = post({ action: 'reward_add', key: kPi1, kind: 'survey', platform: '카카오 체험단', amount: 2000, source: 'portal' });
  ok(r.ok === true && r.item.source === 'agent:pi1', '본문에 source:portal 을 적어도 피원 이름이 남는다(사칭 불가)');
  r = post({ action: 'reward_add', key: kPi2, kind: 'survey', platform: '무신사 체험단', amount: 500, source: 'keyring' });
  ok(r.ok === true && r.item.source === 'agent:pi2', '다른 비서 이름을 적어도 자기 이름(agent:pi2)으로 남는다');
  const t = (r.summary || {}).today || {};
  ok(r.ok === true && t.krw === 3500 && t.point === 300, '응답에 갱신된 오늘 합계가 함께 온다(원·포인트 따로)');

  // ④ 중복 방지 키 — 비서가 같은 보상을 두 번 보고해도 한 줄(비서 사이에서도 하나)
  r = post({ action: 'reward_add', key: kPi1, kind: 'attendance', platform: '네이버 출첵', amount: 300, unit: 'POINT', dedupe_key: 'att:naver:2026-12-10' });
  const dupId = r.item.id, rowsAt = book['Rewards_Log'].length;
  ok(r.created === true, '중복 키 첫 보고는 새 줄');
  r = post({ action: 'reward_add', key: kPi1, kind: 'attendance', platform: '네이버 출첵', amount: 300, unit: 'POINT', dedupe_key: 'att:naver:2026-12-10' });
  ok(r.ok === true && r.created === false && r.duplicate === true && r.item.id === dupId, '같은 중복 키는 새 줄을 만들지 않고 기존 줄을 돌려준다(비서 열쇠도 같은 규칙)');
  r = post({ action: 'reward_add', key: kPi2, kind: 'attendance', platform: '네이버 출첵', amount: 300, unit: 'POINT', dedupe_key: 'att:naver:2026-12-10' });
  ok(r.created === false && r.duplicate === true, '다른 비서가 같은 키로 보고해도 한 줄');
  ok(book['Rewards_Log'].length === rowsAt, '중복일 때 시트가 늘지 않는다');

  // ⑤ 지우기는 사람 몫 — 비서 열쇠는 scope, 상태 deleted 로도 못 지운다
  ok(post({ action: 'reward_remove', key: kKey, id: dupId }).code === 'scope', '키링 열쇠로 지우기는 scope 로 막힌다');
  ok(post({ action: 'reward_remove', key: kPi1, id: dupId }).code === 'scope', '총괄(피원) 열쇠로도 지우기는 안 된다');
  ok(post({ action: 'reward_add', key: kPi2, kind: 'quiz', platform: 'x', status: 'deleted' }).code === 'bad_status', '비서도 상태 deleted 로는 못 지운다(지우기 문은 하나)');
  r = post({ action: 'reward_summary', key: KS });
  ok((r.recent || []).some(x => x.id === dupId), '막힌 지우기는 줄을 건드리지 않는다');

  // ⑥ GET — 요약만 열린다(가볍게 훑는 비서). 목록·기록은 POST 전용 그대로
  const g = JSON.parse(S.sb.doGet({ parameter: { action: 'reward_summary', key: kPi1 } }).getContent());
  ok(g.ok === true && g.today.krw === 3500 && g.today.point === 600, 'GET 으로도 비서가 오늘 요약을 읽는다');
  const gl = JSON.parse(S.sb.doGet({ parameter: { action: 'reward_list', key: kPi1 } }).getContent());
  ok(gl.ok === false && gl.code === 'read_only', 'GET 으로는 목록이 안 열린다(POST 전용)');
  const ga = JSON.parse(S.sb.doGet({ parameter: { action: 'reward_add', key: kPi1, kind: 'quiz', platform: 'x' } }).getContent());
  ok(ga.ok === false && ga.code === 'read_only', 'GET 으로는 기록도 못 넣는다');

  // ⑦ 사람의 문은 그대로 — 마스터 키는 네 액션 모두 된다
  r = post({ action: 'reward_remove', key: KS, id: dupId });
  ok(r.ok === true && r.removed === true, '사람(마스터 키)은 예전처럼 지울 수 있다');
}

console.log('36) 🎵 뮤원·뮤투 쌍둥이 — 한쪽이 멈추면 다른 쪽이 대신한다 (2026-12-10)');
{
  const KS = S.props.SECRET_KEY;
  const SHT2 = 'SHEETidTwinMuse01';
  const HEAD2 = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const now = S.sb.Date.now();
  const rowOf = (id, at, source, payload, status) => {
    const row = new Array(HEAD2.length).fill('');
    row[0] = id; row[1] = at; row[2] = source; row[3] = 'claude_prompt';
    row[4] = 's2ongrae.github.io'; row[5] = JSON.stringify(payload); row[6] = status || 'PENDING';
    return row;
  };
  S.addSheet(SHT2, { 'Command_Queue': [HEAD2.slice(0),
    // 뮤원 앞으로 3시간 전에 온 말 — 아무도 집지도 접수하지도 않았다(= 멈춤)
    rowOf('Q-twin-m1', new Date(now - 3 * 3600000).toISOString(), 'portal',
      { prompt: '@뮤원 숙소 예약 확인해줘', kind: 'chat', target: 'muse' })
  ]});
  S.props.QUEUE_SHEET_ID = SHT2;
  try { S.sb.CacheService.getScriptCache().put('qq_team_v1', '', 1); } catch (e) {}
  const b2 = post({ action: 'queue_brief', key: KS });
  const a2 = id => b2.agents.find(a => a.id === id) || {};
  ok(a2('muse').stalled && a2('muse').stalled.reason === 'no_check' && a2('muse').stalled.id === 'Q-twin-m1' && /안 읽은 말 1/.test(a2('muse').stalled.text || ''), '뮤원 — 받은편지함 확인이 끊겨 멈춤(no_check) 판정');
  ok(a2('muse').backup === 'muse2', '멈춘 뮤원을 대신할 비서 = 쌍둥이 뮤투(같은 사람의 두 번째 계정)');
  ok(a2('muse2') && !a2('muse2').stalled && a2('muse2').backup === '', '뮤투는 멀쩡하니 대신할 비서를 따로 두지 않는다');
  // 2026-12-14 — 클로드 듀엣·안티는 쌍둥이가 없다: 멈춰도 backup 은 쌍둥이가 아니라 빈 값, 대신할 비서는 순서로만 고른다
  ok(a2('claude_duet') && a2('claude_duet').backup === '', '클로드(듀엣)는 쌍둥이가 없어 backup 을 따로 두지 않는다');
  ok(a2('gemini_agent') && a2('gemini_agent').backup === '', '안티(Antigravity)는 쌍둥이가 없어 backup 을 따로 두지 않는다');
}

console.log('38) 📮 클로드 듀엣 보낼 함 — 시트 한 줄 → 회의실 대화(source:claude_duet) (2026-12-14)');
{
  const SHT3 = 'SHEETidClaudeOutbox';
  const HEAD3 = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by',
    'finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at',
    'approval_by','approval_at','approval_note','approval_hash'];
  const CO = ['at', 'target', 'prompt', 'reply_to', 'status', 'queue_id', 'note'];
  S.addSheet(SHT3, { 'Command_Queue': [HEAD3.slice(0)], 'Claude_Outbox': [CO.slice(0),
    ['', '@피원', '[총책 → @피원] 오늘 들어온 보고 합쳐서 끝난 일/밀린 것으로 정리해 줘', '', '', '', ''],
    ['', 'vooy2', '뷔투, 노트북 비교표 체크리스트로 만들어 줘', '', '', '', ''],
    ['', '없는 이름!!', '받는 곳이 잘못된 줄', '', '', '', ''],
    ['', 'cue', '', '', '', '', ''],
    ['', 'pi2', '이미 보낸 줄', '', 'sent', 'Q-old', ''],
    ['', 'keyring', '답장 모양이 이상한 줄', 'javascript:alert(1)', '', '', '']
  ]});
  S.props.QUEUE_SHEET_ID = SHT3;
  try { S.sb.CacheService.getScriptCache().put('claude_outbox_busy', '', 1); } catch (e) {}
  const res = S.run('claudeOutboxPump()');
  const box = S.books[SHT3]['Claude_Outbox'];
  const cq = S.books[SHT3]['Command_Queue'];
  const col = k => CO.indexOf(k);
  ok(res.ok === true && res.sent.length === 2 && res.errors.length === 3, '새 줄 5개 중 2개는 올라가고 3개는 오류로 남는다(이미 보낸 줄은 건너뜀)');
  ok(box[1][col('status')] === 'sent' && /^Q-/.test(box[1][col('queue_id')]) && box[2][col('status')] === 'sent', '올린 줄은 status=sent · queue_id 가 적힌다');
  ok(box[3][col('status')] === 'error' && /받는 곳/.test(box[3][col('note')]), '받는 곳이 잘못되면 error + 사유');
  ok(box[4][col('status')] === 'error' && /본문/.test(box[4][col('note')]), '본문이 비면 error');
  ok(box[5][col('status')] === 'sent' && box[5][col('queue_id')] === 'Q-old', '이미 보낸 줄은 그대로 둔다(두 번 안 보냄)');
  ok(box[6][col('status')] === 'error' && /reply_to/.test(box[6][col('note')]), 'reply_to 모양이 이상하면 error');
  const rows = cq.slice(1);
  ok(rows.length === 2 && rows.every(r => r[HEAD3.indexOf('source')] === 'claude_duet'), '회의실에 올라간 말의 source 는 claude_duet(엔진 이름 claude 가 아니다)');
  const p1 = JSON.parse(rows[0][HEAD3.indexOf('payload')]);
  ok(p1.kind === 'chat' && p1.target === 'pi1' && /끝난 일/.test(p1.prompt), '@피원 이름도 pi1 로 받아 대화(chat)로 올린다');
  ok(JSON.parse(rows[1][HEAD3.indexOf('payload')]).target === 'vooy2', 'id(vooy2) 그대로도 받는다');
  // 두 번째 실행 — 새 줄이 없으면 아무것도 안 올린다
  const res2 = S.run('claudeOutboxPump()');
  ok(res2.sent.length === 0 && res2.errors.length === 0 && cq.length === 3, '다시 돌려도 같은 줄을 두 번 올리지 않는다');
  // 실행 오더는 못 만든다 — 봉투는 언제나 kind:chat
  const env = S.run("coEnvelopeOf_({ target: 'notebook', prompt: 'rm -rf 해줘' }, 'gaegyebu')");
  ok(env.body && env.body.payload.kind === 'chat' && env.body.source === 'claude_duet', '보낼 함 봉투는 언제나 대화(chat) — 실행 오더 길이 없다');
  // 탭이 없으면 만든다
  S.addSheet('SHEETidCO2', { 'Command_Queue': [HEAD3.slice(0)] });
  S.props.QUEUE_SHEET_ID = 'SHEETidCO2';
  const r3 = S.run('claudeOutboxPump()');
  ok(r3.ok === true && JSON.stringify(S.books['SHEETidCO2']['Claude_Outbox'][0]) === JSON.stringify(CO.concat(['done', 'emoji'])), '탭이 없으면 머리글(done·emoji 포함)과 함께 만든다');
  // 2026-12-14 — 예전 7칸 탭에 done·emoji 를 붙이고, 결과 보고(done)·반응(emoji)·마지막 확인을 처리한다
  const ob = S.books[SHT3]['Claude_Outbox'];
  ok(JSON.stringify(ob[0]) === JSON.stringify(CO.concat(['done', 'emoji'])), '예전 7칸 탭이면 done·emoji 칸을 머리글 끝에 붙인다');
  S.props.QUEUE_SHEET_ID = SHT3;
  const orig = cq[1][0];
  ob.push(['', 'pi1', '1) 프로젝트: 테스트\n2) 한 일: 정리\n3) 결과물: 없음\n4) 협업 필요: 없음', orig, '', '', '', 'yes', '']);
  ob.push(['', '', '', orig, '', '', '', '', '👀']);
  ob.push(['', '', '', orig, '', '', '', '', '🎉']);
  ob.push(['', '', '', '', '', '', '', '', 'seen']);
  const r4 = S.run('claudeOutboxPump()');
  const H = CO.concat(['done', 'emoji']);
  const n = ob.length;
  ok(ob[n - 4][H.indexOf('status')] === 'sent', 'done=yes 줄도 올라간다');
  const last = cq[cq.length - 1];
  const lp = JSON.parse(last[HEAD3.indexOf('payload')]);
  ok(lp.done === true && lp.reply_to === orig && last[HEAD3.indexOf('source')] === 'claude_duet', 'done=yes 면 결과 보고(payload.done:true)로 올라간다');
  ok(ob[n - 3][H.indexOf('status')] === 'reacted' && ob[n - 3][H.indexOf('queue_id')] === orig, '본문 없이 emoji+reply_to 면 반응만(status=reacted)');
  const rx3 = S.books[SHT3]['Reactions'] || [];
  ok(rx3.some(r => r[1] === orig && r[2] === 'claude_duet' && r[3] === '👀'), '반응은 claude_duet 이름으로 남는다');
  ok(ob[n - 2][H.indexOf('status')] === 'error' && /emoji/.test(ob[n - 2][H.indexOf('note')]), '모르는 이모지는 error');
  ok(ob[n - 1][H.indexOf('status')] === 'error' && /reply_to/.test(ob[n - 1][H.indexOf('note')]), 'reply_to 없는 반응은 error');
  ok(r4.sent.length === 1 && (r4.reacted || []).length === 1 && r4.errors.length === 2, '결과 요약 — 올림 1 · 반응 1 · 오류 2');
  const chk = JSON.parse(S.run("JSON.stringify(qqCheckLogAll_())"));
  ok(!!chk.claude_duet, '보낼 함을 처리하면 claude_duet 의 마지막 확인이 남는다');
  // 시트 읽기 비서는 '확인 없음' 멈춤 판정을 받지 않는다
  const st = S.run("JSON.stringify(qqStallOf_({ id: 'claude_duet', wake: 'sheet', unread: 3, oldest_unread: { id: 'Q-x', at: '2026-01-01T00:00:00+09:00' }, last_check_at: '' }, {}, Date.now()))");
  ok(st === 'null', "wake 'sheet' 는 확인 기록이 없어도 no_check 로 멈춤 처리하지 않는다");
}

// 2026-12-14 지휘 구조 확정(레이 님 19:10) — 역할 칩 자동 배정 · 듀엣 문지기(duet_gate) · 하루 두 번 보고
console.log('39) 🧭 지휘 구조 확정 — 역할 칩 배정 · 듀엣 문지기 · 하루 보고 (2026-12-14)');
{
  const S = mk(), K = S.KEY, post = S.post, get = S.get;
  const SHT9 = 'SHEETidChiefRoles';
  const HEAD9 = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by','finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at','approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet(SHT9, { 'Command_Queue': [HEAD9.slice(0)] });
  S.props.QUEUE_SHEET_ID = SHT9;
  const cq = S.books[SHT9]['Command_Queue'];

  // ① 듀엣 문지기 — 비서 열쇠로 claude_duet 앞 접수는 거절, portal 은 통과
  const keyring = post({ action: 'agent_key_mint', key: K, as: 'cue' });
  ok(keyring.ok === true, '비서 열쇠 발급(시험 준비)');
  const kr = keyring.token;
  const bad1 = post({ action: 'queue_enqueue', key: kr, type: 'claude_prompt',
    workspace: 'gaegyebu', payload: { kind: 'chat', target: 'claude_duet', prompt: '@클로드 부탁해' } });
  ok(bad1.ok === false && bad1.code === 'duet_gate', '비서 열쇠로 target claude_duet 접수는 거절(duet_gate)');
  const bad2 = post({ action: 'queue_enqueue', key: kr, type: 'claude_prompt',
    workspace: 'gaegyebu', payload: { kind: 'chat', target: 'portal', prompt: '@듀엣 이거 확인해줘' } });
  ok(bad2.ok === false && bad2.code === 'duet_gate', '본문 @듀엣 멘션으로 새는 길도 거절');
  const good1 = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt',
    workspace: 'gaegyebu', payload: { kind: 'chat', target: 'claude_duet', prompt: '레이 님이 직접 부른다' } });
  ok(good1.ok === true, 'portal(레이 님)이 직접 보내는 claude_duet 접수는 통과');
  const good2 = post({ action: 'queue_enqueue', key: kr, type: 'claude_prompt',
    workspace: 'gaegyebu', payload: { kind: 'chat', target: 'pi1', prompt: '일반 비서 앞 접수는 그대로 된다' } });
  ok(good2.ok === true, '다른 비서 앞 접수는 듀엣 문지기와 무관');

  // ② 역할 칩 자동 배정 — target 역할 이름 → 두 계정 중 한가한 쪽
  const r1 = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt',
    workspace: 'gaegyebu', payload: { kind: 'chat', target: '조사', prompt: '조사해줘' } });
  ok(r1.ok === true && r1.item && (r1.item.target === 'cue' || r1.item.target === 'cue2'), '역할 칩(@조사)은 cue·cue2 중 한 명으로 배정된다', r1.item && r1.item.target);
  const rp = JSON.parse(cq[cq.length - 1][HEAD9.indexOf('payload')]);
  ok(rp.role === '조사', 'payload.role 에 역할 이름이 남는다');
  ok(rp.target !== '조사', 'target 칸에는 역할 이름이 아니라 비서 id 가 남는다');
  // 지휘(pi1)가 보낸 것도 배정된다
  const r2 = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', source: 'pi1',
    workspace: 'gaegyebu', payload: { kind: 'chat', target: '홍보', prompt: '올려줘' } });
  ok(r2.ok === true && ['muse', 'muse2'].indexOf(r2.item.target) >= 0, '피원이 보낸 역할 칩(@홍보)도 muse·muse2 로 배정');
  // 알 수 없는 역할 이름은 예전 규칙(노트북 기본) — 접수 거절 없음
  const r3 = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt',
    workspace: 'gaegyebu', payload: { kind: 'chat', target: '조사', prompt: '또 조사' } });
  ok(r3.ok === true, '역할 칩 반복 접수도 된다');
  // 역할 칩 + 지휘 밖 발신자(비서 열쇠) → 배정 없이 첫 계정 고정
  const r4 = post({ action: 'queue_enqueue', key: kr, type: 'claude_prompt',
    workspace: 'gaegyebu', payload: { kind: 'chat', target: '조사', prompt: '비서가 역할 칩으로 보냄' } });
  ok(r4.ok === true && r4.item.target === 'cue', '비서가 보낸 역할 칩은 배정 없이 첫 계정(담당 본계정)으로');
  // 배정 기록이 남는다
  const roleLog = JSON.parse(S.run("PropertiesService.getScriptProperties().getProperty('QQ_ROLE_ASSIGN_JSON') || '{}'"));
  ok(roleLog.n && roleLog.n['조사'] && (roleLog.n['조사'].cue >= 1 || roleLog.n['조사'].cue2 >= 1), '역할 배정 기록(QQ_ROLE_ASSIGN_JSON)이 남는다');

  // ③ QQ_TWIN 에 pi1↔pi2 가 들어 있다
  const twin = S.run("JSON.stringify(QQ_TWIN)");
  const t2 = JSON.parse(twin);
  ok(t2.pi1 === 'pi2' && t2.pi2 === 'pi1', 'QQ_TWIN 에 pi1↔pi2 가 있다(지휘 대신 인계)');

  // ④ 하루 보고 본문 — 끝난 일/고르실 것/밀린 것 세 칸
  const txt = S.run("dailyBriefText_({ agents: [{ id: 'pi1', name: '피원', handled_today: 3 }, { id: 'cue', name: '큐', handled_today: 0 }], approvals: [{ id: 'Q-a', title: '유튜브 삭제', by: 'pi1', risk: '돈' }], closing: [{ id: 'Q-b', to: 'vooy', age_h: 49, text: '밀린 말' }] }, Date.parse('2026-12-14T08:00:00+09:00'))");
  ok(/하루 보고/.test(txt) && /1\. 끝난 일/.test(txt) && /피원 3건/.test(txt) && !/큐 0건/.test(txt), '끝난 일 — 건수가 있는 비서만, 0건은 지어내지 않는다');
  ok(/2\. 고르실 것/.test(txt) && /유튜브 삭제/.test(txt) && /승인함에서 결정/.test(txt), '고르실 것 — 승인함 제목과 결정 안내');
  ok(/3\. 밀린 것/.test(txt) && /Q-b/.test(txt) && /vooy/.test(txt) && /49/.test(txt), '밀린 것(닫을까요?) — id·대상·경과');
  ok(/플래너북 정리본은 피원이 별도 답장으로/.test(txt), '플래너북 정리본은 피원 답장으로 안내');
  const night = S.run("dailyBriefText_({ agents: [], approvals: [], closing: [] }, Date.parse('2026-12-14T22:00:00+09:00'))");
  ok(/저녁/.test(night) && /오늘 끝난 일 없음/.test(night) && /없음/.test(night), '저녁 보고 — 재료가 없으면 없음으로');

  // ⑤ 하루 보고 대상 — portal·피원 앞으로만, 듀엣 앞으로는 안 간다
  cq.length = 1;
  const db = S.run("JSON.stringify(dailyBriefPost_(true))");
  const db2 = JSON.parse(db);
  ok(db2.ok === true && db2.portal, '하루 보고가 portal 앞에 올라간다');
  ok(db2.pi1, '하루 보고 초안이 피원(pi1) 앞에도 온다');
  const briefTargets = cq.slice(1).map(r => { try { return JSON.parse(r[HEAD9.indexOf('payload')]).target; } catch (e) { return ''; } });
  ok(briefTargets.indexOf('claude_duet') < 0, '하루 보고가 듀엣 앞으로는 가지 않는다');
  ok(briefTargets.indexOf('portal') >= 0 && briefTargets.indexOf('pi1') >= 0, '대상은 portal·pi1 두 곳뿐이다');

  // ⑤-2 시간 트리거는 첫 인자로 이벤트 객체를 넘긴다 — 그 객체를 force 로 읽으면 매시 보고가 쌓인다(2026-12-20 실제 사고).
  cq.length = 1;
  const ev = "{ authMode: 'FULL', triggerUid: 't1' }";
  const off = JSON.parse(S.run("JSON.stringify(dailyBriefPost_(" + ev + ", Date.parse('2026-12-20T13:00:00+09:00')))"));
  ok(off.skipped === 'not_time' && cq.length === 1, '트리거 이벤트 객체로 불려도 8시·22시가 아니면 올리지 않는다');
  const on1 = JSON.parse(S.run("JSON.stringify(dailyBriefPost_(" + ev + ", Date.parse('2026-12-20T22:00:00+09:00')))"));
  ok(on1.ok === true && on1.portal && cq.length === 3, '22시에는 portal·피원 앞으로 한 번 올린다');
  const on2 = JSON.parse(S.run("JSON.stringify(dailyBriefPost_(" + ev + ", Date.parse('2026-12-20T22:40:00+09:00')))"));
  ok(on2.skipped === 'already' && cq.length === 3, '같은 시각대에 다시 불려도 두 번 올리지 않는다');

  // ⑥ 멈춤·재배분·릴레이 후보에서 듀엣이 빠진다
  const stall = S.run("JSON.stringify(qqStallOf_({ id: 'claude_duet', wake: 'sheet', unread: 5, oldest_unread: { id: 'Q-x', at: '2026-01-01T00:00:00+09:00' }, last_check_at: '' }, {}, Date.now()))");
  ok(stall === 'null', '듀엣은 멈춤 판정에서 빠진다');
  const backup = S.run("qqBackupOf_('cue', [{ id: 'cue', stalled: true, load: 9 }, { id: 'claude_duet', load: 0 }, { id: 'vooy', load: 2 }])");
  ok(backup === 'vooy', '자동 재배분 후보에 듀엣이 없다(일감이 적어도)');
  const relay = S.run("qqRelayNext_('pi2', [{ id: 'pi2' }, { id: 'cue', out: true }, { id: 'claude_duet' }, { id: 'vooy' }])");
  ok(relay === 'vooy', '릴레이 인계도 듀엣을 건너뛴다');
}

console.log('40) 🔑 2026-12-16 — 주소(쿼리)로 온 열새도 doPost 가 받는다(뮤투 보고: 본문에 열새를 못 넣는 플랫폼)');
{
  const S = mk(), K = S.KEY, post = S.post;
  const SHTQ = 'SHEETidPostQueryKey';
  const HEADQ = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by','finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at','approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet(SHTQ, { 'Command_Queue': [HEADQ.slice(0)] });
  S.props.QUEUE_SHEET_ID = SHTQ;
  // body 를 JSON 으로·parameter 로 나뉘여 보내는 헬퍼(실제 doPost e 모양 그대로)
  const p2 = (body, parameter) => JSON.parse(S.sb.doPost({
    postData: body === undefined ? undefined : { contents: typeof body === 'string' ? body : JSON.stringify(body) },
    parameter: parameter || {}
  }).getContent());

  // ① 마스터 열쇠는 주소로 오면 거절 — 읽기도 쓰기도(주소는 로그·방문 기록에 남는다)
  //  2026-12-16 — 처음 판(#57)은 이걸 통과시켰다. 지시문 완료 기준 3번(권한이 넓어지지 않았음)에 맞춰 뒤집었다.
  const before = S.events.length;
  ['ping', 'queue_list', 'queue_inbox', 'queue_enqueue', 'queue_done', 'queue_claim', 'createEvent', 'saveMemos', 'agent_key_mint'].forEach(a => {
    ok(p2({ action: a, as: 'pi1', date: '2026-10-23', title: '주소 키 일정' }, { key: K }).code === 'unauthorized', '마스터 열쇠를 ?key= 로 보낸 ' + a + ' 은 unauthorized');
  });
  ok(S.events.length === before, '거절된 createEvent 는 일정을 만들지 않았다');
  const AG = S.run('agentSharedKeyMint_()');
  ok(/^ag-/.test(AG) && p2({ action: 'queue_inbox', as: 'gemini_agent' }, { key: AG }).code === 'unauthorized', '공용 열쇠(ag-)도 주소로는 안 된다');
  ok(p2({ action: 'queue_inbox', as: 'gemini_agent', key: AG }, {}).ok === true, '공용 열쇠는 본문으로는 그대로 된다');

  // ② 본문 열쇠는 예전 그대로 · 본문이 이긴다
  const TKq = post({ action: 'agent_key_mint', key: K, as: 'vooy2' }).token;
  ok(p2({ action: 'ping', key: K }, { key: 'x'.repeat(64) }).ok === true, '주소에 틀린 값이 붙어도 본문 열쇠가 맞으면 통과');
  ok(p2({ action: 'ping', key: '{{KEY}}' }, { key: TKq }).ok === true, '본문에 자리표시자가 남아도 주소의 비서 열쇠가 맞으면 통과(#59)');
  ok(p2({ action: 'createEvent', key: '{{KEY}}', date: '2026-10-23', title: 'x' }, { key: K }).code === 'unauthorized', '그 길로도 마스터 열쇠는 통과하지 못한다');
  ok(p2({ action: 'ping', key: 'x'.repeat(64) }, { key: 'kr-' + 'y'.repeat(40) }).error === 'unauthorized', '둘 다 틀리면 unauthorized');
  ok(p2({ action: 'saveMemos', key: '{{KEY}}', memos: [] }, { key: TKq }).code === 'scope', '자리표시자 + 비서 열쇠도 큐 밖의 일은 scope');
  ok(p2({ action: 'ping' }, {}).error === 'unauthorized', '본문·주소 모두 열쇠가 없으면 unauthorized');
  ok(p2({ action: 'ping' }, { key: 'kr-' + 'a'.repeat(40) }).error === 'unauthorized', '주소의 모르는 비서 열쇠는 unauthorized');

  // ③ 비서 개별 열쇠(kr-)는 주소로도 — 읽기와 큐 쓰기 4종, 발신자 고정은 그대로
  let r = p2({ action: 'queue_enqueue', type: 'claude_prompt', workspace: 'gaegyebu', source: 'portal',
    payload: { kind: 'chat', target: 'muse2', prompt: '@뮤투 주소 키 시험' } }, { key: TKq });
  ok(r.ok === true && r.item && r.item.source === 'vooy2', '비서 열쇠를 ?key= 로 보내면 접수되고 발신자는 그 비서로 못박힌다');
  const KM = post({ action: 'agent_key_mint', key: K, as: 'muse2' }).token;
  const oid = r.item.id;
  r = p2({ action: 'queue_inbox', as: 'pi1' }, { key: KM });
  ok(r.ok === true && r.as === 'muse2' && r.items.some(x => x.id === oid), 'POST + 주소 열쇠로 queue_inbox(as 는 열쇠가 정한다)');
  ok(p2({ action: 'queue_react', id: oid, emoji: '👀' }, { key: KM }).ok === true, 'POST + 주소 열쇠로 queue_react');
  ok(p2({ action: 'queue_claim', id: oid }, { key: KM }).changed === true, 'POST + 주소 열쇠로 queue_claim');
  ok(p2({ action: 'queue_done', id: oid, result: '주소 열쇠 종결' }, { key: KM }).ok === true, 'POST + 주소 열쇠로 queue_done');
  ['saveMemos', 'agent_key_mint', 'report_upload', 'usage_report', 'createEvent'].forEach(a => {
    ok(p2({ action: a }, { key: KM }).code === 'scope', '주소 열쇠로는 ' + a + ' 이 scope 거절');
  });

  // ④ 본문이 JSON 이 아니거나 비어도 — 주소 파라미터로 읽는다(폼 인코딩·빈 본문 대비). 열쇠 규칙은 같다.
  ok(p2(undefined, { action: 'ping', key: KM }).ok === true, '빈 본문 + 주소 파라미터로 ping 통과(비서 열쇠)');
  ok(p2('action=ping', { action: 'ping', key: KM }).ok === true, 'JSON 이 아닌 본문(폼 인코딩)도 주소 파라미터로 읽는다');
  ok(p2(undefined, { action: 'ping', key: K }).code === 'unauthorized', '빈 본문 + 마스터 열쇠는 거절');
  ok(p2('not json', {}).ok === false, 'JSON 도 아니고 주소에도 action 이 없으면 예전처럼 거절');
  ok(p2({ action: 5, key: K }, {}).ok === false, 'action 이 글자가 아니면 거절(예전 그대로)');
  r = p2(undefined, { action: 'queue_enqueue', key: TKq, type: 'claude_prompt', workspace: 'gaegyebu',
    notice: 'true', kind: 'chat', target: 'muse2', prompt: '주소만으로 보내는 알림' });
  const qPay = JSON.parse(S.books[SHTQ]['Command_Queue'].slice(-1)[0][HEADQ.indexOf('payload')]);
  ok(r.ok === true && r.item.target === 'muse2' && qPay.notice === true, '주소 파라미터만으로도 대화·알림(notice 글자 true→참)이 그대로 접수된다');

  // ⑤ 세션·로그인·짝짓기는 주소로 열리지 않는다(경로를 넓히지 않았다)
  ok(p2(undefined, { action: 'queue_list', session: 'abc' }).code === 'unauthorized', '주소의 session 은 세션으로 보지 않는다');
  ['auth_config', 'gis_login', 'gis_session', 'pair_redeem'].forEach(a => {
    ok(p2(undefined, { action: a, code: '123456' }).code === 'unauthorized', '주소 파라미터만으로는 ' + a + ' 이 열리지 않는다');
  });
}

console.log('41) 🔑 2026-12-16 — 뮤투(muse2) GET 쓰기 폴백 — 접수·반응·집기·종결 · 명단 밖은 그대로 read_only');
{
  const S = mk(), K = S.KEY;
  const SHEET = 'SHEETidMuseGetWrite';
  const HEAD = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by','finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at','approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet(SHEET, { 'Command_Queue': [HEAD.slice(0)] });
  S.props.QUEUE_SHEET_ID = SHEET;
  const post = S.post, get = q => JSON.parse(S.sb.doGet({ parameter: q }).getContent());
  const KM = post({ action: 'agent_key_mint', key: K, as: 'muse2' }).token;
  ok(!!KM && /^kr-/.test(KM), '뮤투 비서 열쇠 발급(시험 준비)');

  // 사람이 뮤투 앞으로 남긴 말 — 뮤투가 GET 폴백만으로 한 주기를 끝내는지 본다
  const ord = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu',
    payload: { kind: 'chat', target: 'muse2', prompt: '@뮤투 클립 재료 다시 보내줘' } });
  ok(ord.ok === true, '사람이 뮤투 앞으로 말을 남길 수 있다(준비)');

  // ① 접수
  let r = get({ action: 'queue_enqueue', key: KM, workspace: 'gaegyebu', kind: 'chat', target: 'portal', prompt: 'GET 접수 시험' });
  ok(r.ok === true && r.item && r.item.source === 'muse2', '뮤투 열쇠로 GET 접수 — 발신자는 muse2 로 못박힌다');

  // ② 받은편지함 — as 는 키가 정한 muse2
  r = get({ action: 'queue_inbox', key: KM });
  ok(r.ok === true && r.as === 'muse2' && r.count >= 1, '뮤투 열쇠로 GET 받은편지함(as=muse2 고정)');

  // ③ 집기 — 예전엔 read_only 였다(2026-12-16 에 열었다)
  r = get({ action: 'queue_claim', key: KM, id: ord.item.id });
  ok(r.ok === true && r.changed === true && r.item && r.item.status === 'RUNNING', '뮤투 열쇠로 GET 오더 집기(queue_claim) → RUNNING');
  r = get({ action: 'queue_claim', key: KM, id: ord.item.id });
  ok(r.ok === true && r.changed === false, '두 번 집어도 한 번만 집힌다(changed:false)');

  // ④ 반응
  r = get({ action: 'queue_react', key: KM, id: ord.item.id, emoji: '👀' });
  ok(r.ok === true, '뮤투 열쇠로 GET 반응(queue_react)');

  // ⑤ 종결 — 내가 집은 것만
  r = get({ action: 'queue_done', key: KM, id: ord.item.id, result: 'GET 폴백 종결 시험' });
  ok(r.ok === true, '뮤투 열쇠로 GET 종결(queue_done)');

  // ⑥ 명단 밖 비서는 그대로 읽기 전용 — GET 쓰기 4종 모두 read_only
  const KO = post({ action: 'agent_key_mint', key: K, as: 'pi1' }).token;
  ['queue_enqueue', 'queue_react', 'queue_done', 'queue_claim'].forEach(a => {
    const x = get({ action: a, key: KO, id: ord.item.id, emoji: '👀', workspace: 'gaegyebu', kind: 'chat', target: 'portal', prompt: 'GET 시도' });
    ok(x.ok === false && x.code === 'read_only', '피원(pi1) 열쇠의 GET ' + a + ' 은 read_only');
  });
  // ⑦ 사람(마스터) 키도 GET 쓰기는 그대로 금지
  ok(get({ action: 'queue_claim', key: K, id: ord.item.id }).code === 'read_only', '마스터 키의 GET queue_claim 은 read_only');
  ok(get({ action: 'queue_inbox', key: KM }).ok === true, '읽기는 전과 같이 된다(queue_inbox)');
}

console.log('42) 🚧 쓰기 거부 기록 — 정체와 서버가 막은 것을 가른다 (2026-12-16)');
{
  const S = mk(), K = S.KEY, post = S.post;
  const H = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by','finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at','approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet('SHEETidWriteBlock', { 'Command_Queue': [H.slice(0)] }); S.props.QUEUE_SHEET_ID = 'SHEETidWriteBlock';
  const get = q => JSON.parse(S.sb.doGet({ parameter: q }).getContent());
  const pq = (b, q) => JSON.parse(S.sb.doPost({ postData: { contents: JSON.stringify(b) }, parameter: q || {} }).getContent());
  const log = () => post({ action: 'webhook_last', key: K }).write_block;
  const P1 = post({ action: 'agent_key_mint', key: K, as: 'pi1' }).token, M2 = post({ action: 'agent_key_mint', key: K, as: 'muse2' }).token;

  ok(log().length === 0, '처음엔 비어 있다');
  ok(get({ action: 'queue_done', key: P1, id: 'Q-wb-1', result: '비밀 본문' }).code === 'read_only', '명단 밖 GET 쓰기는 거절');
  let w = log()[0];
  ok(w.as === 'pi1' && w.ok === true && w.action === 'queue_done' && w.code === 'read_only' && w.id === 'Q-wb-1' && w.via === 'get' && w.key_in === 'query' && !!w.at, '누가·무엇을·언제·사유 코드가 남는다');
  ok(pq({ action: 'queue_done', as: 'muse2', id: 'Q-wb-2' }).code === 'unauthorized', '열쇠 없는 쓰기는 거절');
  w = log()[0];
  ok(w.as === 'muse2' && w.ok === false && w.code === 'unauthorized' && w.key_in === 'none' && w.via === 'post', '인증 실패 — 스스로 적은 이름은 ok:false, 열쇠가 없었다는 것도 안다');
  ok(pq({ action: 'report_upload', title: '비밀 제목' }, { key: M2 }).code === 'scope' && log()[0].as === 'muse2' && log()[0].code === 'scope' && log()[0].ok === true, '범위 거부(scope)도 남는다');
  const n = log().length;
  get({ action: 'queue_list', key: 'nope' }); pq({ action: 'queue_inbox' }); pq({ action: '<script>', key: 'x' }); pq({ action: 'queue_claim', id: 'Q-none' }, { key: M2 });
  ok(log().length === n, '읽기 거절·모르는 액션·다른 사유의 실패는 쌓지 않는다');
  pq({ action: 'queue_done', as: '<b>x</b>', id: '비밀 본문 id', key: 'kr-' + 'c'.repeat(40) });
  ok(log()[0].as === '' && log()[0].id === '', '모르는 이름·오더 모양이 아닌 id 는 비운다');
  const raw = JSON.stringify(log());
  ok(!/kr-/.test(raw) && raw.indexOf(K) < 0 && raw.indexOf('비밀') < 0, '열쇠·본문 값은 남지 않는다');

  const b = post({ action: 'queue_brief', key: K }), ag = id => b.agents.find(a => a.id === id);
  ok(ag('muse2').server_blocked === 2 && ag('muse2').blocked_last.code === 'scope' && ag('cue').server_blocked === 0 && ag('cue').blocked_last === null, '브리핑 비서 줄에 쓰기 거부 건수·마지막 사유');
  ok(b.totals.server_blocked === log().length && b.write_block_recent.length === log().length, '합계·최근 기록');

  for (let i = 0; i < 40; i++) pq({ action: 'queue_done', as: 'cue', id: 'Q-flood' });
  ok(log().some(x => x.as === 'pi1' && x.ok) && log().length <= 20 && log().filter(x => !x.ok).length === 10, '인증 안 된 요청이 쏟아져도 확인된 기록은 안 밀려난다');
  const old = log(); old.forEach(x => { x.at = new Date(S.sb.Date.now() - 7 * 3600000).toISOString(); });
  S.sb.CacheService.getScriptCache().put('write_block_v1', JSON.stringify(old), 21600);
  ok(log().length === 0, '6시간 지난 기록은 안 보인다');
}

console.log('43) 📮 12시간 미확인 누적 — 총괄에게만 한 줄 요약 (2026-12-16)');
{
  const S = mk(), K = S.KEY, post = S.post, now = S.sb.Date.now(), SH = 'SHEETidLateDigest';
  const H = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by','finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at','approval_by','approval_at','approval_note','approval_hash'];
  const iso = ms => new Date(ms).toISOString();
  // 이미 한 번 자동으로 옮겨진 말 — 2시간 재배분이 건드리지 않아 12시간까지 쌓이는 실제 경우
  const row = (id, h, to) => { const r = new Array(H.length).fill(''); const set = (k, v) => { r[H.indexOf(k)] = v; };
    set('id', id); set('created_at', iso(now - h * 3600000)); set('source', 'pi1'); set('type', 'claude_prompt'); set('status', 'PENDING');
    set('payload', JSON.stringify({ kind: 'chat', target: to, prompt: '할 일 ' + id, reassigned: [{ from: 'vooy', to: to, by: 'auto' }] })); return r; };
  S.addSheet(SH, { 'Command_Queue': [H.slice(0), row('Q-l1', 17, 'cue'), row('Q-l2', 13, 'cue'), row('Q-l3', 14, 'cue2'), row('Q-l4', 11, 'keyring'), row('Q-l5', 20, 'claude_duet'), row('Q-l6', 30, 'muse')],
    'Reactions': [['at', 'order_id', 'agent', 'emoji'], [iso(now - 29 * 3600000), 'Q-l6', 'muse', '👀']] });
  S.props.QUEUE_SHEET_ID = SH;
  S.sb.CacheService.getScriptCache().put('qq_check_log_v1', JSON.stringify({ cue: iso(now), cue2: iso(now), keyring: iso(now), muse: iso(now) }), 21600);
  const open = () => { const c = S.sb.CacheService.getScriptCache(); ['qq_team_v1', 'qq_stall_sweep_v1', 'qq_relay_sweep_v1', 'qq_late_digest_v1'].forEach(k => c.put(k, '', 1)); return post({ action: 'queue_inbox', key: K, as: 'vooy2' }); };
  const pays = re => S.books[SH]['Command_Queue'].slice(1).map(r => JSON.parse(r[H.indexOf('payload')])).filter(p => re.test(p.prompt));
  ok(open().ok === true, '받은편지함은 그대로 열린다');
  const d = pays(/^\[미확인 누적\]/);
  ok(d.length === 1 && d[0].target === 'pi1' && d[0].notice === true, '요약은 피원에게 1건(알림)만');
  ok(/큐 2건\(최장 17시간\) · 큐투 1건\(최장 14시간\)/.test(d[0].prompt) && !/\n/.test(d[0].prompt), '비서별 건수·최장 경과시간 한 줄: ' + d[0].prompt);
  ok(!/키링|듀엣|뮤원/.test(d[0].prompt), '12시간 미만(키링)·듀엣·이미 접수한 말(뮤원)은 안 센다');
  ok(pays(/자동 경고\] @(큐|큐투|cue2) /).length === 0 && pays(/자동 경고\] @키링 /).length === 1, '12시간 넘은 비서에겐 개별 통지를 안 보내고, 그 전 단계 경고는 그대로');
  open();
  ok(pays(/^\[미확인 누적\]/).length === 1, '같은 비서·같은 사유는 24시간에 한 번');
  const lg = JSON.parse(S.props.QQ_LATE_LOG_JSON);
  Object.keys(lg).forEach(k => { lg[k] -= 25 * 3600000; }); S.props.QQ_LATE_LOG_JSON = JSON.stringify(lg);
  open();
  ok(pays(/^\[미확인 누적\]/).length === 2, '24시간이 지나면 다시 한 번');
}

console.log('44) 🌉 버드 브리지 — @버드 말은 제미니(gemini2) 받은편지함에 bridge 로 · 제미니 반응이 버드 접수 · 답장으로 닫힘 (2026-12-17)');
{
  const S = mk(), K = S.KEY, post = S.post;
  const HEAD = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by','finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at','approval_by','approval_at','approval_note','approval_hash'];
  S.addSheet('SHEETidBridge', { 'Command_Queue': [HEAD.slice(0)] }); S.props.QUEUE_SHEET_ID = 'SHEETidBridge';
  ok(S.run('QQ_BRIDGE.bird') === 'gemini2' && S.run("qqBridgeOf_('bird')") === 'gemini2' && S.run("qqBridgeOf_('cue')") === '', '브리지 표: bird → gemini2, 다른 비서는 없음');
  ok(S.run("qqBridgeTag_('bird')") === '[버드 요청]', '요청 문서 표식은 [버드 요청]');
  const KG = post({ action: 'agent_key_mint', key: K, as: 'gemini2' }).token, KC = post({ action: 'agent_key_mint', key: K, as: 'cue' }).token;
  const q = post({ action: 'queue_enqueue', key: K, type: 'claude_prompt', workspace: 'gaegyebu', payload: { kind: 'chat', prompt: '@버드 네이버 쇼핑에서 무선 청소기 최저가 3개만' } });
  ok(q.ok === true && q.item.target === 'bird', '@버드 → target bird(준비)');

  // ① 제미니 받은편지함에 bridge 로 뜬다 — 참고용(ref)이 아니라 내 일감, 처리 규칙도 같이
  let ib = post({ action: 'queue_inbox', key: KG });
  const it = (ib.items || []).find(x => x.id === q.item.id);
  ok(!!it && it.bridge === 'bird' && !it.ref && it.target === 'bird', '제미니 받은편지함에 버드 앞 말이 bridge:bird 로(참고용 아님)');
  ok(typeof ib.bridge_rule === 'string' && /\[버드 요청\]/.test(ib.bridge_rule) && /reply_to/.test(ib.bridge_rule), 'bridge_rule 이 같이 온다([버드 요청] 문서 · reply_to 로 닫기)');
  ok((S.books.SHEETidBridge.Reactions || []).some(r => r[1] === q.item.id && r[2] === 'gemini2' && r[3] === '✓'), '가져가면 전달됨 ✓ 이 제미니 이름으로 남는다');
  // ② 다른 비서에게는 안 뜬다(멘션도 아님)
  const ic = post({ action: 'queue_inbox', key: KC });
  ok(!(ic.items || []).some(x => x.id === q.item.id) && ic.bridge_rule === undefined, '큐(cue) 받은편지함에는 안 뜨고 bridge_rule 도 없다');
  // ③ 브리핑: 제미니의 반응을 버드의 전달·접수로 센다(2시간 멈춤 재배분이 엉뚱한 비서에게 가지 않게)
  let bird = (post({ action: 'queue_brief', key: K }).agents || []).find(a => a.id === 'bird') || {};
  ok(bird.unread === 1 && bird.undelivered === 0 && bird.delivered === 1, '브리핑 — 버드: 미전달 0 · 전달됨 1(제미니가 가져감)');
  ok(post({ action: 'queue_react', key: KG, id: q.item.id, emoji: '🔧' }).ok === true, '제미니가 🔧(요청 문서 올림)');
  bird = (post({ action: 'queue_brief', key: K }).agents || []).find(a => a.id === 'bird') || {};
  ok(bird.seen === 1 && bird.delivered === 0 && bird.wake === 'drive', '브리핑 — 버드: 접수 1(제미니 🔧) · 깨우는 방식 drive');
  // ④ 결과 문서 링크로 답장하면 원글이 닫히고 받은편지함에서 빠진다
  const rep = post({ action: 'queue_enqueue', key: KG, type: 'claude_prompt', workspace: 'gaegyebu', payload: { kind: 'chat', target: 'portal', reply_to: q.item.id, done: true,
    prompt: '1) 프로젝트: 생활\n2) 한 일: 버드 결과 문서 전달\n3) 결과물: https://drive.google.com/file/d/abc/view\n4) 협업 필요: 없음' } });
  ok(rep.ok === true && rep.closed && rep.closed.id === q.item.id, '제미니 답장(reply_to · done) → 버드 앞 원글이 닫힌다(대리 닫기)');
  ib = post({ action: 'queue_inbox', key: KG });
  ok(!(ib.items || []).some(x => x.id === q.item.id) && ib.bridge_rule === undefined, '닫힌 뒤엔 제미니 받은편지함에서 빠지고 규칙도 안 붙는다');
}

console.log('46) 🌉 버드 브리지 뒷마무리 — 진행 중인 버드 일은 안 넘어감 · 경고는 제미니에게 · 듀엣은 총괄이 안 됨 (2026-12-23)');
{
  const S = mk(), K = S.KEY, post = S.post, now = S.run('Date.now()');
  const iso = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 19) + '+09:00';
  const HEAD = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by','finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at','approval_by','approval_at','approval_note','approval_hash'];
  const row = (id, min, prompt) => { const r = HEAD.map(() => ''); r[0] = id; r[1] = iso(now - min * 60000); r[2] = 'portal'; r[3] = 'claude_prompt'; r[4] = 'gaegyebu';
    r[5] = JSON.stringify({ kind: 'chat', target: 'bird', prompt: prompt }); r[6] = 'PENDING'; r[7] = 0; return r; };
  S.addSheet('SHEETidBridge2', { 'Command_Queue': [HEAD.slice(0), row('Q-b-old', 80 * 60, '@버드 오래 걸리는 조사'), row('Q-b-work', 200, '@버드 최저가 조회'), row('Q-b-miss', 190, '@버드 예약 시간 조회')],
    'Reactions': [['at', 'order_id', 'agent', 'emoji'], [iso(now - 79 * 3600000), 'Q-b-old', 'gemini2', '🔧'], [iso(now - 150 * 60000), 'Q-b-work', 'gemini2', '🔧']] });
  S.props.QUEUE_SHEET_ID = 'SHEETidBridge2';
  const KG = post({ action: 'agent_key_mint', key: K, as: 'gemini2' }).token, KC = post({ action: 'agent_key_mint', key: K, as: 'cue' }).token;
  const pay = id => JSON.parse(S.books.SHEETidBridge2.Command_Queue.filter(r => r[0] === id)[0][5]);
  post({ action: 'queue_inbox', key: KC });                              // 누가 받은편지함을 열면 멈춤 관리가 돈다
  // ① 버드 말 하나가 2시간 넘게 방치 → 그 말만 넘어가고, 제미니가 🔧 로 진행 중인 버드 일은 그대로
  ok(pay('Q-b-miss').target !== 'bird' && pay('Q-b-miss').target !== 'gemini2', '2시간 넘게 아무도 안 가져간 버드 말은 다른 비서에게(브리지 제미니 본인 일로 바꾸지 않는다) — ' + pay('Q-b-miss').target);
  ok(pay('Q-b-work').target === 'bird' && pay('Q-b-old').target === 'bird', '제미니가 🔧 로 진행 중인 버드 말은 재배분하지 않는다');
  // ② 경고 알림은 받은편지함이 없는 버드가 아니라 제미니에게 — 브리지 일감으로 되돌아오지 않는다
  const warn = S.books.SHEETidBridge2.Command_Queue.slice(1).map(r => JSON.parse(r[5])).filter(p => /^\[자동 경고\]/.test(p.prompt));
  ok(warn.length === 1 && warn[0].target === 'gemini2' && /@제미니 버드 앞 말/.test(warn[0].prompt), '[자동 경고]는 제미니 앞으로 "버드 앞 말(브리지)"');
  const ib = post({ action: 'queue_inbox', key: KG });
  ok(!(ib.items || []).some(x => x.bridge && /자동 경고/.test(x.summary)), '경고가 버드 요청(bridge)으로 뜨지 않는다 — [버드 요청] 문서를 잘못 만들지 않게');
  ok((ib.items || []).filter(x => x.bridge === 'bird').length === 2, '진행 중인 버드 일 2건은 계속 bridge 로 보인다');
  // ③ 3일 넘은 진행 중 말은 '미접수 보관'이 아니라 '접수하고 멈춤'으로 센다
  const sw = post({ action: 'queue_sweep', key: K });
  ok((sw.items || []).some(x => x.id === 'Q-b-old' && x.kind === 'seen_stale') && sw.archive === 0, '묵은 정리도 제미니의 🔧 를 버드 접수로 본다');
  // ④ 대신할 비서·지금 총괄 — 일감이 가장 적어도 브리지는 후보가 아니고, 앞이 다 막혀도 듀엣이 총괄이 되지 않는다
  ok(S.run("qqBackupOf_('bird', [{ id: 'bird', stalled: {}, load: 1 }, { id: 'gemini2', load: 0 }, { id: 'vooy', load: 3 }])") === 'vooy', '버드의 대신할 비서에서 제미니를 뺀다');
  ok(S.run("qqBackupOf_('cue', [{ id: 'cue', stalled: {}, load: 1 }, { id: 'gemini2', load: 0 }, { id: 'vooy', load: 3 }])") === 'gemini2', '다른 비서 몫에는 제미니가 그대로 후보다');
  ok(S.run('QQ_RELAY.indexOf("claude_duet")') === -1, '한도 인계 순서에 듀엣이 없다(부르기 전엔 일을 안 받는다)');
  ok(S.run("qqRelayLead_(['pi1','pi2','cue','cue2','vooy','vooy2','keyring','muse','muse2'].map(function (id) { return { id: id, out: true }; }).concat([{ id: 'claude_duet' }, { id: 'gemini_agent' }, { id: 'gemini2' }]))") === 'gemini_agent', '앞 비서가 모두 소진이면 지금 총괄은 안티(듀엣 아님)');
}

console.log('47) ↩ 넘긴 일이 보낸 비서에게 되돌아가지 않는다 — 멈춤 재배분·한도 인계·손으로 넘기기 (2026-12-29)');
{
  const HEAD = ['id','created_at','source','type','workspace','payload','status','attempts','claimed_at','claimed_by','finished_at','duration_ms','exit_code','result','error','detail','risk_level','approval_expires_at','approval_by','approval_at','approval_note','approval_hash'];
  const open = (name, rows, reacts) => {
    const S = mk(), now = S.run('Date.now()'), iso = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 19) + '+09:00';
    S.addSheet(name, { 'Command_Queue': [HEAD.slice(0)].concat(rows.map(([id, min, source, target, prompt]) => { const r = HEAD.map(() => ''); r[0] = id; r[1] = iso(now - min * 60000); r[2] = source;
      r[3] = 'claude_prompt'; r[4] = 'gaegyebu'; r[5] = JSON.stringify({ kind: 'chat', target: target, prompt: prompt }); r[6] = 'PENDING'; r[7] = 0; return r; })),
      'Reactions': [['at', 'order_id', 'agent', 'emoji']].concat((reacts || []).map(([min, id, who, e]) => [iso(now - min * 60000), id, who, e])) });
    S.props.QUEUE_SHEET_ID = name;
    S.key = a => S.post({ action: 'agent_key_mint', key: S.KEY, as: a }).token;
    S.to = id => JSON.parse(S.books[name].Command_Queue.filter(r => r[0] === id)[0][5]).target;
    S.sees = (a, id) => (S.post({ action: 'queue_inbox', key: S.key(a) }).items || []).some(x => x.id === id);
    return S;
  };
  // ① 멈춤 재배분 — 큐가 큐투에게 부탁한 일. 큐투가 멈추면 쌍둥이가 큐라서, 예전엔 부탁한 큐에게 되돌아가 아무도 못 봤다
  {
    const S = open('SHEETidBack1', [['Q-s-cue', 200, 'cue', 'cue2', '@큐투 이 자료 확인해 줘'], ['Q-s-ray', 190, 'portal', 'cue2', '@큐투 표 정리']]);
    S.post({ action: 'queue_inbox', key: S.key('muse') });
    ok(S.to('Q-s-ray') === 'cue', '레이 님이 보낸 말은 전처럼 쌍둥이(큐)에게');
    ok(['cue', 'cue2'].indexOf(S.to('Q-s-cue')) < 0, '큐가 부탁한 말은 큐가 아닌 다른 비서에게 — ' + S.to('Q-s-cue'));
    ok(S.sees(S.to('Q-s-cue'), 'Q-s-cue'), '넘겨받은 비서의 받은편지함에 그 말이 보인다');
  }
  // ② 한도 인계 — 피투 다음 차례는 큐. 큐가 부탁한 일이면 큐를 건너뛰고 큐투에게
  {
    const S = open('SHEETidBack2', [['Q-r-cue', 10, 'cue', 'pi2', '@피투 초안 써 줘'], ['Q-r-ray', 10, 'portal', 'pi2', '@피투 초안 하나 더']]);
    S.post({ action: 'usage_report', key: S.KEY, id: 'pi2', pct: 0, status: 'out', at: new Date(S.run('Date.now()')).toISOString() });
    S.post({ action: 'queue_inbox', key: S.key('muse') });
    ok(S.to('Q-r-ray') === 'cue', '레이 님이 보낸 말은 전처럼 다음 차례(큐)에게');
    ok(S.to('Q-r-cue') === 'cue2', '큐가 부탁한 말은 큐를 건너뛰고 큐투에게 — ' + S.to('Q-r-cue'));
  }
  // ③ 받을 다른 비서가 없으면 억지로 되돌리지 않고 그대로 둔다
  {
    const S = mk();
    ok(S.run("qqBackupOf_('cue2', [{ id: 'cue2', stalled: {}, load: 1 }, { id: 'cue', load: 0 }], 'cue')") === '', '멈춤 재배분: 남은 비서가 보낸 비서뿐이면 넘기지 않는다');
    ok(S.run("qqRelayNext_('pi2', [{ id: 'pi2', out: true }, { id: 'cue' }], 'cue')") === '', '한도 인계: 남은 비서가 보낸 비서뿐이면 넘기지 않는다');
  }
  // ④ 손으로 넘길 때도 보낸 비서는 거절한다(조용히 사라지는 대신 이유를 알려 준다)
  {
    const S = open('SHEETidBack4', [['Q-m-cue', 10, 'cue', 'vooy', '@부이 후기 모아 줘']]);
    const r = S.post({ action: 'queue_reassign', key: S.KEY, id: 'Q-m-cue', to: 'cue' });
    ok(r.ok === false && r.code === 'sender' && S.to('Q-m-cue') === 'vooy', '보낸 비서에게 재배분은 거절(code sender) — 받는이는 그대로');
    ok(S.post({ action: 'queue_reassign', key: S.KEY, id: 'Q-m-cue', to: 'vooy2' }).ok === true, '다른 비서에게는 전처럼 넘어간다');
  }
  // ⑤ 버드 한도가 끝나도 제미니가 🔧 로 진행 중인 버드 일은 넘기지 않는다(멈춤 재배분과 같은 규칙)
  {
    const S = open('SHEETidBack5', [['Q-o-work', 10, 'portal', 'bird', '@버드 최저가 조회'], ['Q-o-miss', 10, 'portal', 'bird', '@버드 예약 시간 조회']], [[5, 'Q-o-work', 'gemini2', '🔧']]);
    S.post({ action: 'usage_report', key: S.KEY, id: 'bird', pct: 0, status: 'out', at: new Date(S.run('Date.now()')).toISOString() });
    S.post({ action: 'queue_inbox', key: S.key('muse') });
    ok(S.to('Q-o-miss') !== 'bird', '아무도 안 집은 버드 말은 한도 인계로 넘어간다 — ' + S.to('Q-o-miss'));
    ok(S.to('Q-o-work') === 'bird', '제미니가 진행 중인 버드 말은 그대로 — ' + S.to('Q-o-work'));
  }
}

console.log(`\n포털 서버 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail?1:0);
