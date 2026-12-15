const fs = require('fs'), vm = require('vm'), nodeCrypto = require('crypto');
module.exports = function makePortalServer(){
  let CLOCK = new Date('2026-10-13T03:00:00Z').getTime();
  let fileSeq = 0;
  // 2026-11-27 — 파일·이미지 공유 시험용: Blob(바이트·종류·이름) · 부모 폴더 · base64
  class FakeBlob{ constructor(data,type,name){
      if(Buffer.isBuffer(data)) this.bytes=data;
      else if(data instanceof Uint8Array) this.bytes=Buffer.from(data);
      else if(Array.isArray(data)) this.bytes=Buffer.from(data);
      else this.bytes=Buffer.from(String(data==null?'':data),'utf8');
      this.type=String(type||'text/plain'); this.name=String(name||''); }
    getBytes(){return Array.from(this.bytes);} getDataAsString(){return this.bytes.toString('utf8');}
    getContentType(){return this.type;} getName(){return this.name;} setName(n){this.name=String(n);} }
  class FakeFile{ constructor(n,c,p,mime){this.name=n;this.content=c;this.parent=p;this.mime=mime||'text/plain';this.trashed=false;this.created=CLOCK;this.id='1AbCfake'+(++fileSeq)+'XyZ0123456789';this.updated=CLOCK;this.desc='';}
    getId(){return this.id;} getName(){return this.name;} setName(n){this.name=String(n);return this;} getLastUpdated(){return new Date(this.updated);}
    // 📁 보고자료(2026-12-07) — 파일 설명(메타 JSON)·크기·웹 링크. 가짜 DriveApp 도 실제와 같은 창구를 준다.
    getDescription(){return this.desc||'';} setDescription(d){this.desc=String(d==null?'':d);return this;}
    getSize(){return this.bytesLen==null?Buffer.byteLength(String(this.content==null?'':this.content),'utf8'):this.bytesLen;}
    getUrl(){return 'https://drive.google.com/file/d/'+this.id+'/view?usp=drivesdk';}
    getBlob(){const f=this; if(Buffer.isBuffer(f.content)) return new FakeBlob(f.content, f.mime, f.name);
      return{getDataAsString:()=>f.content, getBytes:()=>Array.from(Buffer.from(String(f.content),'utf8')), getContentType:()=>f.mime, getName:()=>f.name};}
    setContent(c){this.content=c;this.updated=CLOCK;return this;}
    getDateCreated(){return new Date(this.created);} setTrashed(t){this.trashed=t;return this;}
    getParents(){const p=this.parent; let i=0; return {hasNext:()=>!!p&&i<1, next:()=>{i++;return p;}};}
    makeCopy(n,f){const x=new FakeFile(n,this.content,f,this.mime);f.files.push(x);return x;} }
  class FakeFolder{ constructor(n,p,id){this.name=n;this.parent=p;this.files=[];this.folders=[];if(id) this.id=id;}
    getId(){return this.id||('1FakeFolder'+(++folderSeq)+'XyZ0123456789');}
    getName(){return this.name;}
    _it(a){let i=0;return{hasNext:()=>i<a.length,next:()=>a[i++]};}
    getFilesByName(n){return this._it(this.files.filter(f=>!f.trashed&&f.name===n));} getFiles(){return this._it(this.files.filter(f=>!f.trashed));}
    getFoldersByName(n){return this._it(this.folders.filter(f=>f.name===n));}
    createFolder(n){const f=new FakeFolder(n,this);this.folders.push(f);return f;}
    createFile(n,c,mime){ let name=n, content=c, type=mime;
      if(n instanceof FakeBlob){ name=n.getName(); content=Buffer.from(n.getBytes()); type=n.getContentType(); }
      const f=new FakeFile(name,content,this,type); this.files.push(f); return f; } }
  const ROOT=new FakeFolder('',null), props={}; let lockBusy=false; let folderSeq=0;
  const fetchCalls=[]; let fetchFail=false;   // 웹훅 호출 기록 / 실패 주입 스위치
  const cacheStore=new Map();                   // CacheService(웹훅 발사 결과 기록)
  // 2026-12-01 — 구글 로그인 시험용: id_token → tokeninfo 응답, 응답 코드. 실제 네트워크는 부르지 않는다.
  const sites={};                               // 📡 현황판 — 주소별 가짜 응답 {code,text,down}
  const tokeninfo={}; let fetchCode=200;
  // 스프레드시트 (queue_status 읽기 · 오더함 쓰기 시험용. rows 배열을 그대로 들여다보고 고친다)
  const books={};   // id -> { 탭이름: rows[][] }
  class FakeSheet{
    constructor(name, rows){ this.name=name; this.rows=rows; }
    getName(){ return this.name; }
    getDataRange(){ return { getValues:()=>{ sb.__cells += this.rows.length * (this.rows[0]||[]).length; return this.rows.map(r=>r.slice(0)); } }; }
    getLastRow(){ return this.rows.length; }
    getLastColumn(){ let n=0; this.rows.forEach(r=>{ if(r.length>n) n=r.length; }); return n; }
    getRange(row, col, nr, nc){
      const rows=this.rows;
      nr=Math.max(1,nr||1); nc=Math.max(1,nc||1);
      return {
        getValues:()=>{ sb.__cells += nr*nc; const out=[]; for(let i=0;i<nr;i++){ const src=rows[row-1+i]||[]; const a=[];
          for(let j=0;j<nc;j++) a.push(src[col-1+j]===undefined?'':src[col-1+j]); out.push(a); } return out; },
        setValues:(vals)=>{ for(let i=0;i<nr;i++){ const at=row-1+i; while(rows.length<=at) rows.push([]);
            const src=(vals&&vals[i])||[]; const r=rows[at];
            for(let j=0;j<nc;j++){ const v=src[j]===undefined?'':src[j]; const c=col-1+j; if(c>=r.length) r.length=c+1; r[c]=v; } }
          return this; }
      };
    }
    appendRow(vals){ this.rows.push(vals.slice(0)); return this; }
    setFrozenRows(){ return this; }
  }
  const bookOf=tabs=>({ getSheetByName:n=>tabs[n]?new FakeSheet(n,tabs[n]):null,
    insertSheet:n=>{ if(!tabs[n]) tabs[n]=[]; return new FakeSheet(n,tabs[n]); },
    getSheets:()=>Object.keys(tabs).map(n=>new FakeSheet(n,tabs[n])) });
  const SpreadsheetApp={ openById:id=>{ const b=books[id]; if(!b) throw new Error('스프레드시트를 찾을 수 없어요'); return bookOf(b); } };
  const allFiles=()=>{ const out=[]; (function walk(f){ out.push(...f.files); f.folders.forEach(walk); })(ROOT); return out; };
  const allFolders=()=>{ const out=[]; (function walk(f){ f.folders.forEach(x=>{ out.push(x); walk(x); }); })(ROOT); return out; };
  // 캘린더
  let evSeq=0; const events=[];
  const mkEv=(title,start,end,allDay)=>{ const e={id:'ev'+(++evSeq),title,start,end,allDay,desc:'',loc:''};
    return Object.assign(e,{ getId:()=>e.id,getTitle:()=>e.title,isAllDayEvent:()=>e.allDay,getStartTime:()=>e.start,getEndTime:()=>e.end,getColor:()=>'',getDescription:()=>e.desc,
      setDescription:d=>{e.desc=d;},getLocation:()=>e.loc,setLocation:l=>{e.loc=l;},setTitle:t=>{e.title=t;},
      setTime:(s,x)=>{e.start=s;e.end=x;e.allDay=false;},setAllDayDates:(s,x)=>{e.start=s;e.end=x;e.allDay=true;},
      deleteEvent:()=>{const i=events.indexOf(e);if(i>=0)events.splice(i,1);} }); };
  const calendar={ getEvents:(s,e)=>events.filter(ev=>ev.start<e&&ev.end>s),
    createAllDayEvent:(t,d,end)=>{const e=mkEv(t,d,end||new Date(d.getTime()+86400000),true);events.push(e);return e;},
    createEvent:(t,s,e)=>{const x=mkEv(t,s,e,false);events.push(x);return x;},
    getEventById:id=>events.find(e=>e.id===id)||null };
  // Tasks
  let tSeq=0; const taskStore={ '@default':[], 'list2':[] };
  const Tasks={ Tasklists:{list:()=>({items:[{id:'@default',title:'내 Tasks'},{id:'list2',title:'두번째'}]})},
    Tasks:{ list:(id)=>({items:(taskStore[id]||[]).map(t=>Object.assign({},t))}),
      insert:(t,id)=>{const x=Object.assign({id:'t'+(++tSeq),status:'needsAction'},t);(taskStore[id]=taskStore[id]||[]).push(x);return x;},
      get:(id,tid)=>Object.assign({},(taskStore[id]||[]).find(t=>t.id===tid)),
      update:(t,id,tid)=>{const a=taskStore[id]||[];const i=a.findIndex(x=>x.id===tid);if(i>=0)a[i]=t;},
      remove:(id,tid)=>{taskStore[id]=(taskStore[id]||[]).filter(t=>t.id!==tid);} } };
  const sb={ console, Logger:{log(){}}, Session:{getScriptTimeZone:()=>'Asia/Seoul'}, CalendarApp:{getDefaultCalendar:()=>calendar}, Tasks, SpreadsheetApp,
    // 외부 비서 웹훅(2026-11-25) — 실제 네트워크 대신 호출을 기록한다. 요청 url·opts 를 그대로 남긴다.
    UrlFetchApp:{ fetch:(url,opts)=>{ if(fetchFail) throw new Error('webhook down'); fetchCalls.push({url:url,opts:opts||{}});
        //  토큰확인(tokeninfo)은 등록해 둔 응답을 돌려준다. 등록이 없으면 구글이 거절한 모양(200 + error).
        let text='';
        const m=/[?&]id_token=([^&]*)/.exec(String(url));
        if(m){ const tok=decodeURIComponent(m[1]);
          text=JSON.stringify(tokeninfo[tok] || { error:'invalid_token' }); }
        if(/plannerbook\.kr/.test(String(url))){ const s=sites[String(url)]||{code:200,text:''};   // 📡 현황판 접속 확인
          if(s.down) throw new Error('timeout'); return {getResponseCode:()=>s.code, getContentText:()=>s.text||''}; }
        return {getResponseCode:()=>fetchCode, getContentText:()=>text}; } },
    DriveApp:{getFoldersByName:n=>ROOT._it(ROOT.folders.filter(f=>f.name===n)),createFolder:n=>ROOT.createFolder(n),
      getFileById:id=>allFiles().find(f=>f.id===id)||null,
      // 📁 보고자료 시험용(2026-12-07) — 폴더를 id 로 연다. 없는 id 는 GAS 처럼 예외.
      getFolderById:id=>{ const f=allFolders().find(x=>x.getId()===String(id)); if(!f) throw new Error('folder not found: '+id); return f; }},
    MimeType:{PLAIN_TEXT:'t'}, PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]===undefined?null:props[k],setProperty:(k,v)=>{props[k]=v;}})},
    LockService:{getScriptLock:()=>({tryLock:()=>!lockBusy,releaseLock(){}})},
    CacheService:{getScriptCache:()=>({get:k=>cacheStore.has(k)?cacheStore.get(k):null,put:(k,v,sec)=>{cacheStore.set(k,String(v));},
      remove:k=>{cacheStore.delete(k); return true;}})},
    Utilities:{ sleep(){ sb.__sleeps++; }, getUuid:()=>nodeCrypto.randomUUID(),
      DigestAlgorithm:{SHA_256:'SHA_256'}, Charset:{UTF_8:'UTF_8'},
      computeDigest:(alg,s)=>Array.from(nodeCrypto.createHash('sha256').update(String(s==null?'':s),'utf8').digest()),
      computeHmacSha256Signature:(v,k)=>Array.from(nodeCrypto.createHmac('sha256',String(k==null?'':k)).update(String(v==null?'':v),'utf8').digest()),
      base64EncodeWebSafe:d=>{ const b=Array.isArray(d)?Buffer.from(d):(Buffer.isBuffer(d)?d:Buffer.from(String(d==null?'':d),'utf8')); return b.toString('base64').replace(/\+/g,'-').replace(/\//g,'_'); },
      base64Encode:d=>{ const b=Array.isArray(d)?Buffer.from(d):(Buffer.isBuffer(d)?d:Buffer.from(String(d==null?'':d),'utf8')); return b.toString('base64'); },
      base64Decode:s=>{ const b=Buffer.from(String(s==null?'':s),'base64'); if(!b.length) throw new Error('bad base64'); return Array.from(b); },
      newBlob:(data,type,name)=>new FakeBlob(data,type,name),
      formatDate:(d,tz,f)=>{const x=new Date(d.getTime()+9*3600e3),p=n=>String(n).padStart(2,'0');
        f=String(f).replace(/'([^']*)'/g,'$1');            // GAS 의 작은따옴표 글자 그대로
        return f.replace('yyyy',x.getUTCFullYear()).replace('MM',p(x.getUTCMonth()+1)).replace('dd',p(x.getUTCDate()))
          .replace('HHmmss',p(x.getUTCHours())+p(x.getUTCMinutes())+p(x.getUTCSeconds())).replace('HH',p(x.getUTCHours())).replace('mm',p(x.getUTCMinutes()));} },
    ContentService:{MimeType:{JSON:'j'},createTextOutput:t=>({_t:t,setMimeType(){return this;},getContent(){return this._t;}})},
    __sleeps:0, __cells:0, Date:class extends Date{constructor(...a){if(a.length)super(...a);else super(CLOCK);} static now(){return CLOCK;}} };
  vm.createContext(sb);
  require('./load_gis.js').loadInto(sb);                        // 🔐 순수 인증 모듈(GAS 와 같은 전역 범위)
  vm.runInContext(fs.readFileSync(require('path').join(__dirname,'..','.build','portal_gs.js'),'utf8'), sb);
  const KEY='P'.repeat(20)+'q'.repeat(44); props.SECRET_KEY=KEY;
  const post = body => JSON.parse(sb.doPost({postData:{contents: typeof body==='string'?body:JSON.stringify(body)}}).getContent());
  const memoFile = ()=>{ const r=ROOT.folders.find(f=>f.name==='김성래포털'); return r&&r.files.find(f=>f.name==='포털_메모.json'); };
  return { post, KEY, ROOT, props, sb, events, taskStore, memoFile, books, fetchCalls, setFetchFail:b=>{fetchFail=!!b;}, setSite:(u,v)=>{sites[u]=v;}, addSheet:(id,tabs)=>{books[id]=tabs;},
    addTokeninfo:(tok,info)=>{tokeninfo[tok]=info;}, setFetchCode:c=>{fetchCode=Number(c)||0;},
    // 📁 보고자료 시험용(2026-12-07) — 정해진 id 의 폴더를 만들고, 그 안의 파일을 들여다본다.
    addFolder:(id,name)=>{ const f=new FakeFolder(String(name||'폴더'),ROOT,String(id)); ROOT.folders.push(f); return f; },
    allFolders:allFolders,
    tick:ms=>{CLOCK+=ms;}, setLock:b=>{lockBusy=b;}, doGet:()=>JSON.parse(sb.doGet({}).getContent()), run:c=>vm.runInContext(c,sb),
    cells:()=>sb.__cells, resetCells:()=>{ sb.__cells=0; }, cache:()=>sb.CacheService.getScriptCache() };
};
