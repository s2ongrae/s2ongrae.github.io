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
const play=b=>{b.classList.add('go');(b.matches('[data-n]')?[b]:b.querySelectorAll('[data-n]')).forEach(num)};
const M=document.querySelectorAll('[data-m]');
if(!still){document.documentElement.classList.add('mo');const o=new IntersectionObserver(l=>l.forEach(v=>{if(v.isIntersecting){o.unobserve(v.target);play(v.target)}}),{threshold:.25});M.forEach(b=>o.observe(b));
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
f.forEach(b=>b.onclick=()=>{f.forEach(x=>x.setAttribute('aria-pressed',x===b));items.forEach(i=>i.hidden=b.dataset.k!=='all'&&!i.dataset.k.split(' ').includes(b.dataset.k))});
const q=document.querySelectorAll('.pick button');
q.forEach(b=>b.onclick=()=>{q.forEach(x=>x.setAttribute('aria-pressed',x===b));document.querySelectorAll('.road li[data-k]').forEach(i=>i.classList.toggle('on',i.dataset.k.split(' ').includes(b.dataset.k)))});
const open=()=>{const t=location.hash&&document.getElementById(decodeURIComponent(location.hash.slice(1)));if(t&&t.tagName==='DETAILS'){f[0]?.click();t.open=true;t.scrollIntoView()}};
addEventListener('hashchange',open);open();
