// 화면 이미지 크게 보기
const d=document.createElement('dialog');
const box=document.createElement('div'),pic=document.createElement('img'),x=document.createElement('button');
box.tabIndex=0;pic.alt='';x.type='button';x.textContent='닫기';box.append(pic);d.append(box,x);document.body.append(d);
d.querySelector('button').onclick=()=>d.close();
d.onclick=e=>{if(e.target===d)d.close()};
document.querySelectorAll('button.shot').forEach(b=>b.onclick=()=>{const s=b.querySelector('img'),t=d.querySelector('img');t.src=s.src;t.alt=s.alt;d.showModal();const v=d.querySelector('div');v.scrollTo(v.clientWidth<900?t.clientWidth*.176:0,0)});
// 움직임: 화면에 들어오면 한 번 그린다. 숫자는 HTML 에 완성된 값으로 들어 있다
const still=matchMedia('(prefers-reduced-motion:reduce)').matches||!('IntersectionObserver' in window);
const num=e=>{const n=e.lastChild,full=n.data,m=full.match(/[\d,.]+/);if(!m)return;const to=+m[0].replace(/,/g,''),from=+(e.dataset.f||0),dec=(m[0].split('.')[1]||'').length,w=+(e.dataset.w||1500),t0=performance.now()+(+(e.dataset.d||0));
const id=e.run=(e.run||0)+1,put=v=>n.data=full.replace(m[0],v.toLocaleString('ko-KR',{minimumFractionDigits:dec,maximumFractionDigits:dec}));put(from);
const step=t=>{if(e.run!==id)return;const p=Math.min(1,Math.max(0,(t-t0)/w));if(p===1){n.data=full;return}put(from+(to-from)*(1-(1-p)**3));requestAnimationFrame(step)};requestAnimationFrame(step);e.fin=()=>{e.run++;n.data=full}};
// 매출 그래프: 빨간 점이 선을 그리며 배수를 센다. 지나간 해가 하나씩 켜진다
const ride=f=>{const pt=[...f.querySelectorAll('.pt')],yr=f.querySelectorAll('.yrs li'),h=f.querySelector('.hd8 b'),A=pt.map(e=>({x:parseFloat(e.style.getPropertyValue('--x')),y:parseFloat(e.style.getPropertyValue('--y')),v:parseFloat(e.querySelector('b').textContent)})),a=A[0],z=A[A.length-1],t0=performance.now();f.classList.add('run');
const step=t=>{const u=Math.min(1,Math.max(0,(t-t0)/3200)),e=u<.5?2*u*u:1-2*(1-u)**2,x=a.x+(z.x-a.x)*e;let i=A.findIndex((q,k)=>k&&x<=q.x);if(i<1)i=A.length-1;const l=A[i-1],r=A[i],w=(x-l.x)/(r.x-l.x);f.style.setProperty('--p',x);f.style.setProperty('--q',l.y+(r.y-l.y)*w);h.textContent=(l.v+(r.v-l.v)*w).toFixed(1)+'배';
A.forEach((q,k)=>{if(u===1||x>q.x+9)pt[k].classList.add('on');if(x>=q.x-.01)yr[k].classList.add('on')});if(u<1)requestAnimationFrame(step);else{f.style.setProperty('--p',110);f.classList.remove('run')}};requestAnimationFrame(step)};
const play=b=>{b.classList.add('go');if(b.matches('.rise'))ride(b);(b.matches('[data-n]')?[b]:b.querySelectorAll('[data-n]')).forEach(num)};
const M=document.querySelectorAll('[data-m]');
if(!still){document.documentElement.classList.add('mo');const o=new IntersectionObserver(l=>l.forEach(v=>{if(v.isIntersecting){o.unobserve(v.target);play(v.target)}}),{threshold:.25});M.forEach(b=>o.observe(b));
// 제목과 목록: 처음 보일 때 한 번만 떠오른다. 이미 화면에 있는 것은 그대로 둔다
const R=[...document.querySelectorAll('.band h2,.strong li,.led>li,.road>li,.make li,.why>div,.why li,.flow li,.slides figure,.feat>div,.shot,.stk')].filter(e=>!e.closest('details')&&!e.matches('[data-m]')&&!e.querySelector('[data-m]')&&!(e.parentElement.closest('.rv'))&&e.getBoundingClientRect().top>innerHeight*.9);
const ro=new IntersectionObserver(l=>l.filter(v=>v.isIntersecting).forEach((v,i)=>{const e=v.target;ro.unobserve(e);e.style.setProperty('--k',Math.min(i,5));e.classList.add('in');setTimeout(()=>e.classList.remove('rv','in'),1800)}),{rootMargin:'0px 0px -5% 0px'});R.forEach(e=>{e.classList.add('rv');ro.observe(e)});
addEventListener('beforeprint',()=>{document.documentElement.classList.remove('mo');document.querySelectorAll('[data-n]').forEach(e=>e.fin&&e.fin())})}
// 누적 그래프: 가리키거나 방향키로 분기별 값을 본다
document.querySelectorAll('.cum').forEach(c=>{const p=JSON.parse(c.dataset.p),t=c.querySelector('.tip'),s=t.querySelector('span');let k=p.length-1;
const show=i=>{k=Math.max(0,Math.min(p.length-1,i));const [q,n,v]=p[k],x=(k+1)/p.length*100;t.style.left=x+'%';t.style.setProperty('--y',v/24*100+'%');t.classList.toggle('l',x>55);s.textContent=q+'\n누적 약 '+n.toLocaleString('ko-KR')+'건, '+v+'억 원';t.classList.add('on')},hide=()=>t.classList.remove('on');
c.onpointermove=c.onpointerdown=e=>{const r=c.getBoundingClientRect();show(Math.round((e.clientX-r.left)/r.width*p.length)-1)};c.onpointerleave=hide;c.onblur=hide;c.onfocus=()=>show(k);
c.onkeydown=e=>{const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(d){e.preventDefault();show(k+d)}}});
// 공고 화면: 등급별로 보기, 다시 재생
document.querySelectorAll('.app').forEach(a=>{const g=a.querySelectorAll('.gr button'),l=a.querySelectorAll('.lst>ul>li'),r=a.querySelector('.re');
const pick=k=>{g.forEach(x=>x.setAttribute('aria-pressed',x.dataset.g===k));l.forEach(x=>x.hidden=k!=='all'&&!x.classList.contains(k))};g.forEach(b=>b.onclick=()=>pick(b.dataset.g));
if(still)r.hidden=true;r.onclick=()=>{pick('all');a.classList.remove('go');void a.offsetWidth;play(a)}});
// 프로젝트 분류와 바로 열기
const f=document.querySelectorAll('.filter button'),items=document.querySelectorAll('.list details');
const sift=b=>{f.forEach(x=>x.setAttribute('aria-pressed',x===b));items.forEach(i=>i.hidden=b.dataset.k!=='all'&&!i.dataset.k.split(' ').includes(b.dataset.k))};
f.forEach(b=>b.onclick=()=>{if(still||!document.startViewTransition)return sift(b);items.forEach(i=>i.style.viewTransitionName='p-'+i.id);document.startViewTransition(()=>sift(b)).finished.finally(()=>items.forEach(i=>i.style.viewTransitionName=''))});
const q=document.querySelectorAll('.pick button');
q.forEach(b=>b.onclick=()=>{q.forEach(x=>x.setAttribute('aria-pressed',x===b));document.querySelectorAll('.road li[data-k]').forEach(i=>i.classList.toggle('on',i.dataset.k.split(' ').includes(b.dataset.k)))});
const open=()=>{const t=location.hash&&document.getElementById(decodeURIComponent(location.hash.slice(1)));if(t&&t.tagName==='DETAILS'){f[0]&&sift(f[0]);t.open=true;t.scrollIntoView()}};
addEventListener('hashchange',open);open();
// 읽은 만큼 메뉴 아래 선이 찬다
const bar=document.querySelector('.top'),prog=()=>bar.style.setProperty('--s',Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)));
addEventListener('scroll',prog,{passive:true});addEventListener('resize',prog);prog();
// 페이지 안의 메뉴: 지금 보고 있는 기능을 표시하고, 메뉴가 넘치면 그 항목이 보이게 옮긴다
const J=[...document.querySelectorAll('.jump a')].map(a=>[a,document.getElementById(a.hash.slice(1))]);let cur;
const here=()=>{const end=scrollY+innerHeight>=document.documentElement.scrollHeight-2,n=J.filter(([,t])=>end||t.getBoundingClientRect().top<=innerHeight*.35).pop()||J[0];if(!n||n[0]===cur)return;if(cur)cur.removeAttribute('aria-current');cur=n[0];cur.setAttribute('aria-current','true');
for(const b of [cur.parentElement,cur.closest('.jump')]){const o=b.getBoundingClientRect(),i=cur.getBoundingClientRect();b.scrollLeft+=i.left-o.left-(o.width-i.width)/2;b.scrollTop+=i.top-o.top-(o.height-i.height)/2}};
if(J.length){addEventListener('scroll',here,{passive:true});addEventListener('resize',here);here()}
// 첫 화면: 점 하나가 고객사 한 곳. 버튼을 누르면 상장사, 고객 유형으로 다시 모인다
document.querySelectorAll('.dotf').forEach(f=>{const c=f.querySelector('canvas'),g=c.getContext('2d'),B=f.querySelectorAll('.seg button'),cap=f.querySelector('p'),F='Pretendard,"Malgun Gothic",sans-serif',N=1010;
let sd=7;const ord=Array.from({length:N},(_,i)=>i);for(let i=N-1;i>0;i--){sd=sd*16807%2147483647;const j=sd%(i+1);[ord[i],ord[j]]=[ord[j],ord[i]]}
const P=Array.from({length:N},(_,i)=>({x:0,y:0,vx:0,vy:0,r:0,a:0,w:0,s:ord[i],red:i%25===12}));let W=0,H=0,S=1,mode='all',T=[],L=[],raf=0,mx=-999,my=-999,see=true,last=0;
const block=(n,x,y,cols,d,r,k)=>Array.from({length:n},(_,i)=>({x:x+(i%cols+.5)*d,y:y+(Math.floor(i/cols)+.5)*d,r,k}));
const digits=()=>{const o=document.createElement('canvas');o.width=Math.ceil(W);o.height=Math.ceil(H);const q=o.getContext('2d',{willReadFrequently:true});q.font='800 100px '+F;const z=Math.min(W*.985/q.measureText('1,000').width*100,H*1.15);q.font='800 '+z+'px '+F;q.textAlign='center';q.fillText('1,000',W/2,H/2+z*.34);
const D=q.getImageData(0,0,o.width,o.height).data,pts=d=>{const l=[];for(let y=d/2;y<H;y+=d)for(let x=d/2;x<W;x+=d)if(D[((y|0)*o.width+(x|0))*4+3]>127)l.push({x,y});return l};let a=1.5,b=24;for(let i=0;i<24;i++){const m=(a+b)/2;pts(m).length>=N?a=m:b=m}
const l=pts(a),e=l.length-N;return l.filter((_,i)=>!(e>0&&Math.floor((i+1)*e/l.length)>Math.floor(i*e/l.length))).slice(0,N).map(p=>({...p,r:a*.39}))};
const plan=()=>{const d=W/50,r=d*.36;L=[];if(mode==='all')T=digits();
else if(mode==='listed'){L=[['상장사','40곳',0,16],['그 밖의 고객사','',0,d*4+58]];T=[...block(40,0,26,20,d*2,d*.72),...block(N-40,0,d*4+68,50,d,r,1)]}
else{const y=d*19+58,h=W/2,z=y+d*2+50;L=[['중소기업, 스타트업','약 930곳',0,16],['대학, 대학병원','45곳',0,y],['연구, 공공기관','20여 곳',h,y],['중견, 대기업','10여 곳',0,z],['과학고, 영재고','5곳',h,z]];T=[...block(930,0,26,50,d,r),...block(45,0,y+10,24,d,r),...block(20,h,y+10,24,d,r),...block(10,0,z+10,24,d,r),...block(5,h,z+10,24,d,r)]}
let u=0,v=40;P.forEach(p=>{p.t=mode==='listed'?T[p.red?u++:v++]:T[p.s]})};
const draw=()=>{g.setTransform(S,0,0,S,0,0);g.clearRect(0,0,W,H);for(const p of P){g.globalAlpha=p.a*(p.t.k?.42:1);g.fillStyle=p.red&&mode!=='type'?'#ff5a36':'#fff';g.beginPath();g.arc(p.x,p.y,p.r,0,7);g.fill()}
g.globalAlpha=1;g.textBaseline='alphabetic';const z=W<420?14:16;for(const [a,b,x,y] of L){g.font='500 '+z+'px '+F;g.fillStyle='#c5cfdd';g.fillText(a,x,y);const w=g.measureText(a+' ').width+4;g.font='800 '+z+'px '+F;g.fillStyle='#fff';g.fillText(b,x+w,y)}};
const settle=()=>{P.forEach(p=>{p.x=p.t.x;p.y=p.t.y;p.r=p.t.r;p.a=1;p.vx=p.vy=p.w=0})};
const tick=t=>{raf=0;const n=Math.min(4,Math.max(1,Math.round((t-last)/16.7)));last=t;let busy=mx>-900;for(let i=0;i<n;i++)for(const p of P){if(p.w>0){p.w--;busy=true;continue}const X=p.x-mx,Y=p.y-my,q=X*X+Y*Y;if(q<2600){const k=(1-q/2600)*1.5/Math.sqrt(q+1);p.vx+=X*k;p.vy+=Y*k}
p.vx=(p.vx+(p.t.x-p.x)*.03)*.82;p.vy=(p.vy+(p.t.y-p.y)*.03)*.82;p.x+=p.vx;p.y+=p.vy;p.r+=(p.t.r-p.r)*.12;p.a+=(1-p.a)*.08;if(Math.abs(p.vx)+Math.abs(p.vy)>.02||p.a<.99)busy=true}
draw();if(busy&&see)wake()};const wake=()=>{if(!raf){raf=requestAnimationFrame(tick)}};
const size=()=>{const w=c.parentElement.clientWidth;if(w===W)return;W=w;H=Math.round(W*.46+136);S=Math.min(3,devicePixelRatio||1);c.width=W*S;c.height=H*S;c.style.height=H+'px';plan();settle();draw()};
const say={all:'점 하나가 고객사 한 곳입니다. 빨간 점은 상장사입니다.',listed:'직접 계약한 고객사 가운데 상장사는 40곳입니다.',type:'중소기업과 스타트업이 가장 많고, 대학과 연구기관도 함께했습니다.'};
B.forEach(b=>b.onclick=()=>{mode=b.dataset.v;B.forEach(x=>x.setAttribute('aria-pressed',x===b));cap.textContent=say[mode];plan();if(still){settle();draw()}else{P.forEach(p=>p.w=Math.random()*16|0);last=performance.now();wake()}});
const init=()=>{size();new ResizeObserver(size).observe(c.parentElement);if(still)return;P.forEach(p=>{p.x=Math.random()*W;p.y=Math.random()*H;p.r=p.t.r*.6;p.a=0;p.w=p.t.x/W*34+Math.random()*16|0});draw();last=performance.now();wake();
c.onpointermove=e=>{if(e.pointerType==='touch')return;const b=c.getBoundingClientRect();mx=e.clientX-b.left;my=e.clientY-b.top;wake()};c.onpointerleave=()=>{mx=my=-999;wake()};new IntersectionObserver(l=>{see=l[0].isIntersecting;if(see){last=performance.now();wake()}}).observe(c)};
Promise.race([document.fonts?document.fonts.load('800 100px Pretendard','1,000'):0,new Promise(r=>setTimeout(r,1500))]).then(init,init)});
