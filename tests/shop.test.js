// @daejeon_daily 상품 링크 허브(/shop/) 시험 — 2026-12-29 (3kpm 전면 리디자인)
//  · 독립 정적 페이지 shop/index.html + shop/shop.css + shop/shop.js + 데이터 shop/shop-links.json(스키마 shop.links/v1)
//  · 데이터 7항목은 그대로 유지, 화면은 실제 유효 링크(live + 쿠팡 주소)가 있는 상품만 보여 준다
//  · 링크 미발급(pending_link)·1월 예정(planned)은 화면에서 숨김 — 지금 live 0개라 '곧 만나볼 수 있어요' 빈 화면 + 채널 링크
//  · 인스타/오늘의집 샵 감성 2열 그리드(폰 360/390) · 1024px+ 4열 · 정사각 썸네일(aspect-ratio 1/1, object-fit cover)
//  · 1줄 제목 말줄임 · 볼드 가격 · '보러가기 →' 단일 버튼(40~44px) · 얇은 #ECECEC 보더 · #111 텍스트 · 포인트 컬러 1개
//  · 대가성 문구는 헤더 바로 아래 #F5F5F5 단일 텍스트 배너(접지 않음) · noindex · innerHTML 금지(textContent) · 가짜 링크 0건
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const headOf = (html) => (html.match(/<head>([\s\S]*?)<\/head>/i) || [, ''])[1];
const DISCLOSURE = '이 페이지의 링크는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';

let html = '', css = '', js = '', data = null, raw = '', api = null;

console.log('A) 파일·메타 — 독립 한 장, noindex, 외부 스크립트 0, 대가성 배너, 빈 화면');
{
  for (const f of ['shop/index.html', 'shop/shop.css', 'shop/shop.js', 'shop/shop-links.json', 'docs/rules/shop.md', 'tests/shop.test.js']) ok(exists(f), `${f} 있음`);
  ok(!exists('data/shop-links.json') && !exists('shop/data/shop-links.json'), '데이터 파일을 data/ 폴더에 두지 않는다(privacy-guard 가 실제 데이터 폴더로 막음)');
  const pg = read('tools/privacy-guard.js');
  ok(pg.includes('BAD_FILES') && pg.includes('(gaegyebu-data|data)') && pg.includes('실제 데이터 폴더'), 'privacy-guard BAD_FILES 의 data/ 규칙이 그대로 있다(우회·수정 금지)');

  html = exists('shop/index.html') ? read('shop/index.html') : '';
  css = exists('shop/shop.css') ? read('shop/shop.css') : '';
  js = exists('shop/shop.js') ? read('shop/shop.js') : '';
  raw = exists('shop/shop-links.json') ? read('shop/shop-links.json') : '';
  const bytes = Buffer.byteLength(html);
  ok(bytes > 0 && bytes <= 6000, `shop/index.html ${bytes}B (6KB 이하 초경량)`);

  const head = headOf(html);
  ok(/<html\s+lang="ko">/.test(html), 'lang="ko"');
  ok(/<meta[^>]+name="robots"[^>]+content="noindex, nofollow"/.test(head), '<head> 에 robots noindex, nofollow');
  ok(/<meta[^>]+name="viewport"[^>]+width=device-width/.test(head) && /viewport-fit=cover/.test(head), 'viewport + viewport-fit=cover');
  ok(/<meta[^>]+name="theme-color"[^>]+content="#FFFFFF"/.test(head), 'theme-color #FFFFFF');
  ok(/<meta[^>]+name="color-scheme"[^>]+content="light"/.test(head), 'color-scheme light(화이트 배경 고정)');
  ok(/<title>단점 먼저 말하는 살림[^<]*<\/title>/.test(head), '제목에 단점 먼저 말하는 살림');
  ok(/<link[^>]+rel="icon"[^>]+href="\/icons\/icon-192\.png"/.test(head), '탭 아이콘 /icons/icon-192.png');
  ok(/<link[^>]+rel="stylesheet"[^>]+href="shop\.css"/.test(head), 'shop/shop.css 연결');
  ok(/<script\s+src="shop\.js"\s+defer><\/script>/.test(html), 'shop/shop.js defer 연결');
  ok(!/<link[^>]+href="https?:\/\//.test(html) && !/<script[^>]+src="https?:/.test(html), '외부 stylesheet·스크립트·폰트 없음');
  ok(!/@import|url\(/i.test(html) && !/@import|url\(/i.test(css), 'CSS 에 @import·url() 없음(외부 폰트·이미지 0)');
  ok(/<noscript>/.test(html), 'noscript 안내 있음');
  ok(!/serviceWorker/.test(html + js), '서비스워커 등록 없음');
  ok(!/<link[^>]+rel="manifest"/.test(html), '매니페스트 없음(독립 페이지)');

  // 대가성 문구 — 헤더 바로 아래 단일 배너, 접지 않고(더보기·댓글 금지), 카드보다 앞에
  const body = (html.match(/<body>([\s\S]*?)<\/body>/) || [, ''])[1];
  const at = body.indexOf(DISCLOSURE);
  ok(at >= 0, '본문에 공정위·쿠팡 파트너스 대가성 문구가 그대로 있다');
  ok(at >= 0 && at < body.indexOf('<main'), '대가성 문구가 <main>(상품 카드)보다 앞 — 첫 화면에 보인다');
  ok(at > body.indexOf('<header') && at < body.indexOf('<header') + body.slice(body.indexOf('<header')).indexOf('</header>') + 400, '대가성 문구는 헤더 바로 뒤 배너 위치');
  ok(!/<details/.test(html) && !/더보기/.test(html), '대가성 문구를 details·더보기 뒤에 숨기지 않는다');
  ok(/<p class="disc" role="note">/.test(html), '대가성 문구는 .disc 단일 텍스트 배너');
  ok(!/<div[^>]*class="[^"]*disc/.test(html) && !/style=/.test(html), '대가성 문구 인라인 스타일·상자 덧씌움 없음');

  // 외부 주소는 인스타그램·유튜브 채널 둘뿐
  const urls = [...new Set(html.match(/https?:\/\/[^'"\s<)]+/g) || [])].sort();
  ok(urls.length === 2 && urls.includes('https://www.youtube.com/@daejeon_daily') && urls.includes('https://www.instagram.com/daejeon_daily/'), 'index.html 외부 주소는 인스타그램·유튜브 채널 둘뿐: ' + urls.join(', '));
  ok(/class="channels"/.test(html) && /class="ch"[^>]*>인스타그램</.test(html) && /class="ch"[^>]*>유튜브</.test(html), '인스타그램·유튜브 채널 링크 .ch');

  // 미니멀 빈 화면(지금 live 0개일 때 보여 줄 화면)
  ok(/<section id="empty"/.test(html) && /곧 만나볼 수 있어요/.test(html), "빈 화면 '곧 만나볼 수 있어요' 마크업");
  ok(/<div id="cards" class="grid" hidden>/.test(html), '#cards 는 처음에 hidden — 그릴 상품이 있을 때만 연다');

  // 옛 화면의 군더더기(링크 준비 중 카드·1월 예정·체크포인트·경고 상자)가 HTML 에서 사라졌다
  ok(!/링크 준비 중/.test(html), 'HTML 에 링크 준비 중 없음');
  ok(!/1월 예정/.test(html), 'HTML 에 1월 예정 없음');
  ok(!/체크포인트/.test(html), 'HTML 에 체크포인트 없음');
}

console.log('B) 데이터 — 11·12탄 + 1월 예정 5선 항목은 그대로 유지(지우지 않는다), 링크 미발급·가짜 제휴 링크 0건');
{
  try { data = JSON.parse(raw); } catch (e) { ok(false, 'shop-links.json 이 JSON 으로 읽힘: ' + e.message); }
  if (!data) { console.log(`\n@daejeon_daily 상품 링크 허브 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(1); }

  ok(data.schema === 'shop.links/v1', 'schema = shop.links/v1');
  ok(data.updatedAt === '2026-12-29', 'updatedAt = 2026-12-29');
  ok(data.disclosure === DISCLOSURE, 'JSON disclosure = 공정위·쿠팡 파트너스 문장 그대로');
  ok(typeof data.priceNotice === 'string' && data.priceNotice.length > 0, 'priceNotice 있음');
  ok(data.channel && data.channel.url === 'https://www.youtube.com/@daejeon_daily', 'channel.url = 유튜브 @daejeon_daily');

  const sections = Array.isArray(data.sections) ? data.sections : [];
  ok(sections.length === 2 && sections[0].id === 'now' && sections[1].id === 'plan', 'sections = now · plan 두 묶음');
  ok(sections.every(s => typeof s.title === 'string' && s.title.length > 0), 'sections 제목 있음');

  const items = Array.isArray(data.items) ? data.items : [];
  ok(items.length === 7, `items 7개 (11·12탄 2 + 1월 예정 5) — 실제 ${items.length}`);
  ok(new Set(items.map(i => i.id)).size === items.length, 'id 중복 없음');

  // 가짜·임의 제휴 URL 절대 금지 — 지금은 모든 url 이 빈 글자
  ok(!/link\.coupang\.com|www\.coupang\.com|m\.coupang\.com/.test(raw), 'JSON 에 제휴 URL 이 하나도 없다(미발급 상태)');
  const oddUrls = [...new Set(raw.match(/https?:\/\/[^'"\s]+/g) || [])].filter(u => u !== 'https://www.youtube.com/@daejeon_daily');
  ok(oddUrls.length === 0, 'JSON 외부 주소는 유튜브 채널뿐: ' + oddUrls.join(', '));

  for (const it of items) {
    ok(typeof it.id === 'string' && it.id.length > 0, 'id 있음');
    ok(typeof it.episode === 'string' && it.episode.length > 0, `${it.id} episode`);
    ok(typeof it.brand === 'string' && it.brand.length > 0 && typeof it.title === 'string' && it.title.length > 0, `${it.id} 브랜드·제목`);
    ok(typeof it.category === 'string' && it.category.length > 0, `${it.id} 분류`);
    ok(it.url === '', `${it.id} url 은 빈 글자(파트너스 링크 미발급)`);
    ok(it.status === (it.section === 'plan' ? 'planned' : 'pending_link'), `${it.id} status = ${it.status} (section ${it.section})`);
    ok(it.section === 'now' || it.section === 'plan', `${it.id} section`);
    ok(typeof it.linkLabel === 'string' && it.linkLabel.length > 0, `${it.id} linkLabel`);
    ok(Array.isArray(it.cons) && it.cons.length >= 2, `${it.id} 단점 먼저 — cons 2줄 이상`);
    ok(Array.isArray(it.points) && it.points.length >= 1, `${it.id} 체크포인트 데이터 유지`);
    ok(typeof it.price === 'number' && it.price > 0, `${it.id} 가격 숫자`);
    ok(it.priceCheckedOn === '2026-12-28', `${it.id} 가격 확인일 2026-12-28`);
    ok(typeof it.priceNote === 'string' && it.priceNote.length > 0, `${it.id} 가격 메모`);
    ok(typeof it.shipping === 'string' && it.shipping.length > 0, `${it.id} 배송`);
  }

  // 경미 지적 3건 회귀 시험 (u7qw) — 푸터 확인일
  const checkedOn = (html.match(/id="checked-on">([^<]+)</) || [])[1];
  ok(checkedOn === '2026-12-28', '푸터 상품 정보 확인일 = 2026-12-28 (12-28~29 표기 아님)');
  ok(items.length > 0 && items.every(it => it.priceCheckedOn === checkedOn), '푸터 확인일이 데이터 7건의 priceCheckedOn 과 모두 같다');

  // 11탄 LKOUY YM06 보풀제거기
  const ep11 = items.find(i => i.episode === '11탄');
  ok(!!ep11, '11탄 있음');
  if (ep11) {
    ok(ep11.brand === 'LKOUY' && ep11.model === 'YM06', '11탄 = LKOUY YM06');
    ok(/보풀제거기/.test(ep11.title), '11탄 제목 = 보풀제거기');
    ok(ep11.price === 14900, '11탄 가격 14,900원(12-28 확인)');
    ok(ep11.rating === 4.5 && ep11.reviews === 7800, '11탄 평점 4.5 · 리뷰 약 7,800');
    ok(ep11.cons.some(c => /충전/.test(c)), '11탄 단점에 충전 중 사용 불가');
    ok(/13,900/.test(ep11.priceNote), '11탄 최근 최저 13,900원 메모');
  }

  // 12탄 COVERONE JGD-C01 시트백 수납함
  const ep12 = items.find(i => i.episode === '12탄');
  ok(!!ep12, '12탄 있음');
  if (ep12) {
    ok(ep12.brand === 'COVERONE' && ep12.model === 'JGD-C01', '12탄 = COVERONE JGD-C01');
    ok(/수납함/.test(ep12.title), '12탄 제목 = 수납함');
    ok(ep12.price === 7500, '12탄 가격 7,500원(12-28 확인)');
    ok(ep12.rating === 4.7 && ep12.reviews === 183, '12탄 평점 4.7 · 리뷰 183');
    ok(ep12.cons.some(c => /16cm/.test(c)), '12탄 단점에 헤드레스트 기둥 간격 16cm');
    ok(/6,800/.test(ep12.priceNote), '12탄 최근 최저 6,800원 메모');
  }

  // 1월 예정 5선
  const plan = items.filter(i => i.section === 'plan');
  ok(plan.length === 5, '1월 예정 5선 = 5개');
  for (const p of plan) {
    const segs = String(p.model || '').split(/\s*·\s*/).filter(Boolean);
    ok(p.model && segs.every(s => !String(p.title || '').includes(s)), `${p.episode} model 이 제목과 겹치지 않는다: ${p.model}`);
  }
  const WANT_PLAN = [
    { brand: '홈플래닛', model: 'NDQ1302B', price: 24990, reviews: 1513 },
    { brand: '드라이브핏', price: 15900, reviews: 770 },
    { brand: '레토', model: 'LLS-C10', price: 11390, reviews: 6384 },
    { brand: '한경희', model: 'HL-SM610', price: 79000, reviews: 69 },
    { brand: '카템', price: 6520, reviews: 459 },
  ];
  WANT_PLAN.forEach((w, i) => {
    const p = plan[i] || {};
    ok(p.brand === w.brand, `1월 예정 ${i + 1} 브랜드 ${w.brand}`);
    if (w.model) ok(String(p.model || '').includes(w.model), `1월 예정 ${i + 1} 모델 ${w.model}`);
    ok(p.price === w.price, `1월 예정 ${i + 1} 가격 ${w.price.toLocaleString('en-US')}원`);
    ok(p.reviews === w.reviews, `1월 예정 ${i + 1} 리뷰 ${w.reviews}`);
    ok(p.rating === null, `1월 예정 ${i + 1} 평점 없음(null — 지어내지 않는다)`);
    ok(typeof p.why === 'string' && p.why.length > 0, `1월 예정 ${i + 1} why`);
  });

  // 금지 문구 — 근거 없는 단정
  ok(!/(최저가|판매\s*1위|100\s*%|할인율|무료배송)/.test(raw), 'JSON 에 최저가·판매 1위·100%·할인율·무료배송 없음');
  ok(!/(오픈\s*베타|베타)/.test(raw), 'JSON 에 베타 문구 없음');
}

console.log('C) shop.js — 노출 필터(유효 링크만) · 빈 화면 · 카드 구성 · 안전 규칙');
{
  ok(exists('shop/shop.js'), 'shop/shop.js 있음');
  const jsBytes = Buffer.byteLength(js);
  ok(jsBytes > 0 && jsBytes <= 14000, `shop/shop.js ${jsBytes}B (14KB 이하)`);
  try { api = require(path.join(ROOT, 'shop', 'shop.js')); } catch (e) { ok(false, 'shop/shop.js 를 불러올 수 있다: ' + e.message); }
  if (!api) { console.log(`\n@daejeon_daily 상품 링크 허브 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(1); }

  ok(api.isCoupangLink('https://link.coupang.com/a/abc') === true, 'isCoupangLink(link.coupang.com) 통과');
  ok(api.isCoupangLink('https://www.coupang.com/vp/products/1') === true, 'isCoupangLink(www.coupang.com) 통과');
  ok(api.isCoupangLink('https://example.com/x') === false, 'isCoupangLink(다른 주소) 거절');
  ok(api.isCoupangLink('javascript:alert(1)') === false, 'isCoupangLink(javascript:) 거절');
  ok(api.isCoupangLink('') === false && api.isCoupangLink(null) === false, 'isCoupangLink(빈 값) 거절');

  ok(api.isSafeImage('https://img.example.com/a.jpg') === true, 'isSafeImage(https) 통과');
  ok(api.isSafeImage('/shop/img/a.jpg') === true, 'isSafeImage(루트 상대 경로) 통과');
  ok(api.isSafeImage('./a.jpg') === true, 'isSafeImage(./ 상대 경로) 통과');
  ok(api.isSafeImage('javascript:alert(1)') === false, 'isSafeImage(javascript:) 거절');
  ok(api.isSafeImage('//evil.example.com/a.jpg') === false, 'isSafeImage(// 프로토콜 상대) 거절');
  ok(api.isSafeImage('http://img.example.com/a.jpg') === false, 'isSafeImage(http) 거절');
  ok(api.isSafeImage('') === false && api.isSafeImage(null) === false, 'isSafeImage(빈 값) 거절');

  ok(api.linkState({ status: 'pending_link', url: '' }) === 'pending', 'pending_link + 빈 url → pending');
  ok(api.linkState({ status: 'live', url: '' }) === 'pending', 'live 라도 url 이 비면 pending');
  ok(api.linkState({ status: 'live', url: 'https://example.com/a' }) === 'pending', 'live 라도 쿠팡 주소가 아니면 pending');
  ok(api.linkState({ status: 'live', url: 'https://link.coupang.com/a/xyz' }) === 'live', 'live + 쿠팡 단축 링크 → live');
  ok(api.linkState({ status: 'planned', url: '' }) === 'planned', 'planned → planned');
  ok(api.linkState({ status: 'planned', url: 'https://link.coupang.com/a/xyz' }) === 'planned', 'planned 는 링크가 있어도 planned(1월 예정은 숨김)');

  ok(api.formatPrice(14900) === '14,900원', 'formatPrice(14900) = 14,900원');
  ok(api.formatPrice(79000) === '79,000원', 'formatPrice(79000) = 79,000원');
  ok(api.formatPrice(0) === '' && api.formatPrice(null) === '' && api.formatPrice(NaN) === '', 'formatPrice(없는 값) = 빈 글자');
  ok(api.formatNumber(7800) === '7,800', 'formatNumber(7800) = 7,800');

  // 현재 데이터 7건 모두 live 아님 → visibleItems 0개
  const items = (data && Array.isArray(data.items)) ? data.items : [];
  ok(items.length === 7 && items.every(i => api.linkState(i) !== 'live'), '지금 데이터 7건 모두 live 아님 → 열리는 링크 0건');
  ok(Array.isArray(api.visibleItems(data)) && api.visibleItems(data).length === 0, 'visibleItems(현재 데이터) = 0개(pending_link·planned 모두 숨김)');

  // 섞인 데이터 — 유효 링크(live + 쿠팡 주소)만 남는다
  const mixed = { items: [
    { id: 'a', status: 'pending_link', url: '' },
    { id: 'b', status: 'planned', url: '' },
    { id: 'c', status: 'live', url: 'https://link.coupang.com/a/ok' },
    { id: 'd', status: 'live', url: 'https://example.com/nope' },
    { id: 'e', status: 'live', url: '' },
    { id: 'f', status: 'pending_link', url: 'https://link.coupang.com/a/sneaky' },
  ] };
  const vis = api.visibleItems(mixed);
  ok(vis.length === 1 && vis[0].id === 'c', 'visibleItems: live+쿠팡 링크 1건만 노출(나머지 숨김): ' + vis.map(v => v.id).join(','));
  ok(api.visibleItems({}).length === 0 && api.visibleItems(null).length === 0, 'visibleItems(빈 데이터) = 0개');

  // 가짜 DOM 도우미
  const makeDoc = () => {
    const byId = {};
    const make = (tag) => ({
      tag, className: '', attrs: {}, childNodes: [], hidden: false, _text: null,
      setAttribute(k, v) { this.attrs[k] = v; },
      appendChild(c) { this.childNodes.push(c); return c; },
      removeChild(c) { const i = this.childNodes.indexOf(c); if (i >= 0) this.childNodes.splice(i, 1); return c; },
      get firstChild() { return this.childNodes[0] || null; },
      get textContent() { return this._text !== null ? this._text : this.childNodes.map(c => c.textContent).join(''); },
      set textContent(v) { this._text = String(v); },
    });
    return {
      createElement: make,
      createElementNS: (ns, tag) => make(tag),
      createTextNode: (t) => ({ textContent: String(t) }),
      getElementById: (id) => byId[id] || null,
      querySelector: (sel) => (sel === '.disc' ? (byId.disc || null) : null),
      _byId: byId,
    };
  };
  const find = (node, cls) => (node.childNodes || []).find(c => c.className === cls) || null;
  const findTag = (node, tag) => (node.childNodes || []).find(c => c.tag === tag) || null;

  // live 카드만 만든다
  ok(api.buildCard({ id: 'x', status: 'pending_link', url: '', title: 't' }, makeDoc()) === null, 'buildCard(pending_link) = null (그리지 않는다)');
  ok(api.buildCard({ id: 'x', status: 'planned', url: '', title: 't' }, makeDoc()) === null, 'buildCard(planned) = null (1월 예정 숨김)');
  ok(api.buildCard({ id: 'x', status: 'live', url: 'https://example.com/a', title: 't' }, makeDoc()) === null, 'buildCard(쿠팡 아닌 주소) = null');

  const liveItem = {
    id: 'c', status: 'live', url: 'https://link.coupang.com/a/ok', title: '충전식 6중날 보풀제거기',
    price: 14900, image: 'https://img.example.com/p.jpg',
  };
  const card = api.buildCard(liveItem, makeDoc());
  ok(!!card && card.tag === 'article' && card.className === 'card', 'buildCard(live) → article.card');
  if (card) {
    const thumb = find(card, 'thumb');
    ok(!!thumb && thumb.tag === 'div', '카드 첫 칸은 .thumb 정사각 썸네일');
    const img = thumb && findTag(thumb, 'img');
    ok(!!img && img.attrs.src === 'https://img.example.com/p.jpg' && img.attrs.alt === liveItem.title && img.attrs.loading === 'lazy', 'image 있으면 <img src alt loading=lazy>');
    const body = find(card, 'card-body');
    ok(!!body, '카드 본문 .card-body');
    const title = body && find(body, 'title');
    ok(!!title && title.tag === 'h3' && title.textContent === liveItem.title && title.attrs.title === liveItem.title, '1줄 제목 h3.title (말줄임은 CSS, 전체 제목은 title 속성)');
    const price = body && find(body, 'price');
    ok(!!price && price.tag === 'p' && price.textContent === '14,900원', '가격 p.price = 14,900원');
    const cta = body && find(body, 'cta');
    ok(!!cta && cta.tag === 'a' && cta.textContent === '보러가기 →', "단일 버튼 '보러가기 →'");
    ok(!!cta && cta.attrs.href === 'https://link.coupang.com/a/ok', '버튼 href = 상품 링크');
    ok(!!cta && cta.attrs.target === '_blank' && cta.attrs.rel === 'sponsored noopener noreferrer', '버튼 target _blank · rel sponsored noopener noreferrer');
    ok(!!cta && /보러가기$/.test(cta.attrs['aria-label'] || '') && (cta.attrs['aria-label'] || '').includes(liveItem.title), '버튼 aria-label 에 상품명 포함(같은 버튼 구분)');
  }

  // 사진 없는 상품 → 톤 다운 플레이스홀더(쇼핑백 라인 아이콘), 가격 없으면 생략
  const noPhoto = { id: 'n', status: 'live', url: 'https://link.coupang.com/a/noimg', title: '사진 없는 상품' };
  const card2 = api.buildCard(noPhoto, makeDoc());
  ok(!!card2, '사진·가격 없는 live 카드도 그린다');
  if (card2) {
    const thumb2 = find(card2, 'thumb');
    ok(thumb2 && !findTag(thumb2, 'img') && !!find(thumb2, 'thumb-ph'), '사진 없으면 img 없이 .thumb-ph 플레이스홀더');
    const body2 = find(card2, 'card-body');
    ok(body2 && !find(body2, 'price'), '가격 없으면 .price 를 그리지 않는다');
  }

  // 안전하지 않은 이미지 주소는 플레이스홀더로 대체
  const badImg = Object.assign({}, noPhoto, { image: 'javascript:alert(1)' });
  const card3 = api.buildCard(badImg, makeDoc());
  const thumb3 = card3 && find(card3, 'thumb');
  ok(thumb3 && !findTag(thumb3, 'img') && !!find(thumb3, 'thumb-ph'), 'javascript: 이미지 주소는 img 로 만들지 않는다');

  // renderAll — 현재 데이터(live 0개): 카드 없이 빈 화면 + 안내 문구 반영
  {
    const doc = makeDoc();
    const root = doc.createElement('div'); root.hidden = true; root.className = 'grid';
    const empty = doc.createElement('section'); empty.hidden = true;
    const notice = doc.createElement('p');
    const disc = doc.createElement('p');
    doc._byId.cards = root; doc._byId.empty = empty; doc._byId['price-notice'] = notice; doc._byId.disc = disc;
    const n = api.renderAll(data, doc, root);
    ok(n === 0 && root.childNodes.length === 0, 'renderAll(현재 데이터) = 카드 0장');
    ok(root.hidden === true, '카드 0장이면 #cards 숨김');
    ok(empty.hidden === false, '카드 0장이면 #empty 빈 화면을 보여 준다');
    ok(notice.textContent === data.priceNotice, 'priceNotice 를 푸터에 반영');
    ok(disc.textContent === DISCLOSURE, 'disclosure 를 .disc 배너에 반영');
  }

  // renderAll — live 3개(가격 없는 1개 포함): 2열 그리드에 3장, 빈 화면 숨김
  {
    const doc = makeDoc();
    const root = doc.createElement('div'); root.hidden = true;
    const empty = doc.createElement('section'); empty.hidden = false;
    doc._byId.cards = root; doc._byId.empty = empty;
    const three = { items: [
      { id: '1', status: 'live', url: 'https://link.coupang.com/a/1', title: '상품 하나', price: 14900 },
      { id: '2', status: 'live', url: 'https://link.coupang.com/a/2', title: '상품 둘' },
      { id: '3', status: 'live', url: 'https://link.coupang.com/a/3', title: '상품 셋', price: 7500 },
      { id: '4', status: 'planned', url: '', title: '숨길 상품', price: 1000 },
      { id: '5', status: 'pending_link', url: '', title: '숨길 상품2', price: 2000 },
    ] };
    const n = api.renderAll(three, doc, root);
    ok(n === 3 && root.childNodes.length === 3, 'renderAll(섞인 데이터): live 3장만 그린다');
    ok(root.hidden === false && empty.hidden === true, '카드가 있으면 #cards 를 열고 #empty 를 숨긴다');
    ok(root.childNodes.every(c => c.className === 'card' && find(c, 'card-body') && find(find(c, 'card-body'), 'cta')), '그린 카드 모두 썸네일·제목·버튼 구조');
    const titles = root.childNodes.map(c => find(find(c, 'card-body'), 'title').textContent);
    ok(titles.length === 3 && titles.includes('상품 하나') && !titles.includes('숨길 상품'), '숨길 상품(planned·pending)은 제목에도 없다');
  }

  // 안전한 그리기 — textContent 만, 외부 요청은 같은 origin JSON 하나
  const code = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[ \t])\/\/[^\n]*/g, '$1');
  ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(code), 'innerHTML·document.write 없음(textContent 로만 그린다)');
  ok(!/[^.\w]eval\s*\(/.test(code), 'eval( 없음');
  ok(!/localStorage|sessionStorage|document\.cookie/.test(code), '저장소·쿠키 없음');
  ok(!/fetch\(\s*['"]https?:/i.test(code) && /fetch\('shop-links\.json'/.test(code), "유일한 fetch 는 같은 origin 'shop-links.json'");
  ok(/rel',\s*'sponsored noopener noreferrer'/.test(code), '열리는 링크 rel = sponsored noopener noreferrer');
  ok(/setAttribute\('target',\s*'_blank'\)/.test(code), '열리는 링크 target = _blank');
  ok(/textContent/.test(code), 'textContent 사용');
  let syntaxOk = true;
  try { new Function(js); } catch (e) { syntaxOk = false; }
  ok(syntaxOk, 'shop.js 문법이 맞다');
}

console.log('D) shop.css — 인스타/오늘의집 샵 2열 그리드, 정사각 썸네일, 말줄임, 화이트·#ECECEC·#111, 40~44px 터치');
{
  ok(/\.grid\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css), '.grid 모바일 2열 (repeat(2,minmax(0,1fr)))');
  ok(/@media \(min-width:1024px\)\{[^@]*\.grid\{[^}]*repeat\(4,minmax\(0,1fr\)\)/.test(css), '1024px+ 그리드 4열');
  const maxW = [...css.matchAll(/max-width:(\d+)px/g)].map(m => Number(m[1]));
  ok(maxW.some(w => w >= 960 && w <= 1040), 'PC 최대 너비 960~1040px 중앙 정렬: ' + maxW.join(', '));
  ok(/\.wrap\{[^}]*margin:0 auto/.test(css), '.wrap 중앙 정렬(margin:0 auto)');
  ok(/\.thumb\{[^}]*aspect-ratio:1\/1/.test(css), '썸네일 정사각 aspect-ratio:1/1');
  ok(/\.thumb\{[^}]*border:1px solid var\(--line\)/.test(css) && /\.thumb\{[^}]*border-radius:10px/.test(css), '썸네일 1px 보더 + 라운드 10px');
  ok(/\.thumb img\{[^}]*object-fit:cover/.test(css) && /\.thumb img\{[^}]*width:100%/.test(css) && /\.thumb img\{[^}]*height:100%/.test(css), 'img object-fit:cover + 100% 채움');
  ok(/\.title\{[^}]*font-size:13\.5px/.test(css), '제목 13~14px (13.5px)');
  ok(/\.title\{[^}]*white-space:nowrap[^}]*overflow:hidden[^}]*text-overflow:ellipsis/.test(css), '제목 1줄 말줄임(nowrap·hidden·ellipsis)');
  ok(/\.price\{[^}]*font-weight:800/.test(css), '가격 볼드(800)');
  ok(/\.cta\{[^}]*min-height:40px/.test(css), '.cta 버튼 min-height 40px (40~44px)');
  ok(/\.cta\{[^}]*border-radius:999px/.test(css), '.cta pill 버튼');
  ok(/\.ch\{[^}]*min-height:44px/.test(css), '.ch 채널 링크 min-height 44px');
  ok(/--bg:#FFFFFF/.test(css) && /--line:#ECECEC/.test(css) && /--text:#111111/.test(css), '화이트 배경 · #ECECEC 보더 · #111 텍스트');
  ok(/\.disc\{[^}]*background:var\(--bg-soft\)/.test(css) && /--bg-soft:#F5F5F5/.test(css), "대가성 배너 연한 중립 배경 #F5F5F5");
  ok(/\.disc\{[^}]*font-size:11\.5px/.test(css), '대가성 배너 11~12px 차분한 글자');
  ok(!/prefers-color-scheme:\s*dark/.test(css), '다크 모드 자동 없음 — 화이트 고정(color-scheme light)');
  ok(!/box-shadow|linear-gradient|radial-gradient/i.test(css), '그림자·그라데이션 없음(과한 장식 금지)');
  ok(/@media \(prefers-color-scheme/.test(css) === false, '테마 덮어쓰기 없음');
  ok(/overflow-wrap:anywhere/.test(css), '긴 글자 넘침 방지 overflow-wrap:anywhere');
  ok((css.match(/min-width:0/g) || []).length >= 4, 'flex·grid 자식 min-width:0 (가로 넘침 0)');
  ok(/:focus-visible/.test(css), ':focus-visible 초점 표시');
  ok(!/url\(|@import/i.test(css), 'CSS 에 url()·@import 없음');
  const accentDefs = (css.match(/--accent:/g) || []).length;
  ok(accentDefs === 1, '포인트 컬러 --accent 정의 1개(단일 포인트 컬러)');
}

console.log('E) 문서·연결 — docs/rules/shop.md, CLAUDE.md 표, seo·run-all 등록, 비노출');
{
  const doc = exists('docs/rules/shop.md') ? read('docs/rules/shop.md') : '';
  for (const k of ['shop/shop-links.json', 'shop.links/v1', 'pending_link', 'planned', 'privacy-guard', 'noindex', '44px', '단점 먼저', '곧 만나볼 수 있어요', 'visibleItems', 'aspect-ratio', 'link.coupang.com', '쿠팡 파트너스', 'AF6983630', '변동 가능'])
    ok(doc.includes(k), `docs/rules/shop.md 에 ${k}`);

  const claudeDoc = read('CLAUDE.md');
  ok(claudeDoc.includes('@daejeon_daily 상품 링크 허브(`shop/`)') && claudeDoc.includes('`docs/rules/shop.md`'), 'CLAUDE.md 문서 표에 shop 행');
  ok(/\[\s*'\/shop\/',\s*'shop\/index\.html'\s*\]/.test(read('tests/seo.test.js')), "seo.test.js NOINDEX_PAGES 에 /shop/");
  ok(/order\.push\('shop'\)/.test(read('tests/run-all.js')), "run-all.js 가 shop 시험을 돌린다");
  ok(!/shop/i.test(read('404.html')), '404.html 에 /shop/ 링크 없음(개인·채널 페이지 노출 금지)');
  ok(!/\/shop\//.test(read('sitemap.xml')), 'sitemap.xml 에 /shop/ 없음(noindex·검색 비노출)');
}

console.log(`\n@daejeon_daily 상품 링크 허브 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
