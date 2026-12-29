// @daejeon_daily 상품 링크 허브(/shop/) 시험 — 2026-12-29
//  · 독립 정적 페이지 shop/index.html + shop/shop.css + shop/shop.js + 데이터 shop/shop-links.json(스키마 shop.links/v1)
//  · 맨 위 공정위·쿠팡 파트너스 대가성 문구 고정, 링크 미발급 상품은 '링크 준비 중'(가짜 제휴 URL 0건)
//  · 11탄(LKOUY YM06 보풀제거기), 12탄(COVERONE JGD-C01 시트백 수납함), 1월 예정 5선 — c53a 보고서(2026-12-29) 실측 값
//  · 단점 먼저(cons) 먼저 ↑, 확인일 붙은 가격, 최저가·판매 1위·100% 같은 단정 0건
//  · 44px 터치 타깃 · 360/390 가로 넘침 0 · 외부 스크립트·트래커 0 · noindex · innerHTML 금지(textContent)
//  · 데이터 파일은 privacy-guard 의 '실제 데이터 폴더(data/)' 규칙을 피해 shop/shop-links.json 에 둔다
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const headOf = (html) => (html.match(/<head>([\s\S]*?)<\/head>/i) || [, ''])[1];
const DISCLOSURE = '이 페이지의 링크는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';

let html = '', css = '', js = '', data = null, raw = '', api = null;

console.log('A) 파일·메타 — 독립 한 장, noindex, 외부 스크립트 0');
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
  ok(/<title>단점 먼저 말하는 살림[^<]*<\/title>/.test(head), '제목에 단점 먼저 말하는 살림');
  ok(/<link[^>]+rel="icon"[^>]+href="\/icons\/icon-192\.png"/.test(head), '탭 아이콘 /icons/icon-192.png');
  ok(/<link[^>]+rel="stylesheet"[^>]+href="shop\.css"/.test(head), 'shop/shop.css 연결');
  ok(/<script\s+src="shop\.js"\s+defer><\/script>/.test(html), 'shop/shop.js defer 연결');
  ok(!/<link[^>]+href="https?:\/\//.test(html) && !/<script[^>]+src="https?:/.test(html), '외부 stylesheet·스크립트·폰트 없음');
  ok(!/@import|url\(/i.test(html) && !/@import|url\(/i.test(css), 'CSS 에 @import·url() 없음(외부 폰트·이미지 0)');
  ok(/<noscript>/.test(html), 'noscript 안내 있음');
  ok(!/serviceWorker/.test(html + js), '서비스워커 등록 없음');
  ok(!/<link[^>]+rel="manifest"/.test(html), '매니페스트 없음(독립 페이지)');

  // 대가성 문구 — 본문 맨 위, 접지 않고(더보기·댓글 금지), 카드보다 앞에
  const body = (html.match(/<body>([\s\S]*?)<\/body>/) || [, ''])[1];
  const at = body.indexOf(DISCLOSURE);
  ok(at >= 0, '본문에 공정위·쿠팡 파트너스 대가성 문구가 그대로 있다');
  ok(at >= 0 && at < body.indexOf('<main'), '대가성 문구가 <main>(상품 카드)보다 앞 — 맨 위에 보인다');
  ok(!/<details/.test(html) && !/더보기/.test(html), '대가성 문구를 details·더보기 뒤에 숨기지 않는다');
  ok(/class="disc"/.test(html), '대가성 문구 상자 .disc');

  // 외부 주소는 유튜브 채널 하나뿐 (상품 링크는 데이터가 비어 있어 html 에 없다)
  const urls = [...new Set(html.match(/https?:\/\/[^'"\s<)]+/g) || [])];
  ok(urls.length === 1 && urls[0] === 'https://www.youtube.com/@daejeon_daily', 'index.html 외부 주소는 유튜브 채널 하나뿐: ' + urls.join(', '));
}

console.log('B) 데이터 — 11·12탄 + 1월 예정 5선, 링크 미발급(pending_link·planned), 가짜 제휴 링크 0건');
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
    ok(Array.isArray(it.points) && it.points.length >= 1, `${it.id} 체크포인트`);
    ok(typeof it.price === 'number' && it.price > 0, `${it.id} 가격 숫자`);
    ok(it.priceCheckedOn === '2026-12-28', `${it.id} 가격 확인일 2026-12-28`);
    ok(typeof it.priceNote === 'string' && it.priceNote.length > 0, `${it.id} 가격 메모`);
    ok(typeof it.shipping === 'string' && it.shipping.length > 0, `${it.id} 배송`);
  }

  // 경미 지적 3건 회귀 시험 (u7qw)
  const checkedOn = (html.match(/id="checked-on">([^<]+)</) || [])[1];
  ok(checkedOn === '2026-12-28', '푸터 상품 정보 확인일 = 2026-12-28 (12-28~29 표기 아님)');
  ok(items.length > 0 && items.every(it => it.priceCheckedOn === checkedOn), '푸터 확인일이 카드 7장의 priceCheckedOn 과 모두 같다');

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

console.log('C) shop.js — 링크 상태·표시 글자·숫자(링크 없으면 절대 열지 않는다)');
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

  ok(api.linkState({ status: 'pending_link', url: '' }) === 'pending', 'pending_link + 빈 url → pending');
  ok(api.linkState({ status: 'live', url: '' }) === 'pending', 'live 라도 url 이 비면 pending');
  ok(api.linkState({ status: 'live', url: 'https://example.com/a' }) === 'pending', 'live 라도 쿠팡 주소가 아니면 pending');
  ok(api.linkState({ status: 'live', url: 'https://link.coupang.com/a/xyz' }) === 'live', 'live + 쿠팡 단축 링크 → live');
  ok(api.linkState({ status: 'planned', url: '' }) === 'planned', 'planned → planned');

  ok(api.linkText({ status: 'pending_link', url: '' }) === '링크 준비 중', 'pending 글자 = 링크 준비 중');
  ok(api.linkText({ status: 'planned', url: '' }) === '1월 예정 · 링크 준비 중', 'planned 글자 = 1월 예정 · 링크 준비 중');
  ok(api.linkText({ status: 'live', url: '', linkLabel: '쿠팡에서 보기' }) === '링크 준비 중', 'live 라도 url 이 비면 쿠팡에서 보기가 아니다');
  ok(api.linkText({ status: 'live', url: 'https://link.coupang.com/a/xyz', linkLabel: '쿠팡에서 보기' }) === '쿠팡에서 보기', 'live 글자 = linkLabel');
  ok(api.linkText({ status: 'live', url: 'https://link.coupang.com/a/xyz' }) === '쿠팡에서 보기', 'linkLabel 없으면 쿠팡에서 보기');

  ok(api.formatPrice(14900) === '14,900원', 'formatPrice(14900) = 14,900원');
  ok(api.formatPrice(79000) === '79,000원', 'formatPrice(79000) = 79,000원');
  ok(api.formatPrice(0) === '' && api.formatPrice(null) === '' && api.formatPrice(NaN) === '', 'formatPrice(없는 값) = 빈 글자');
  ok(api.formatCount(7800) === '7,800' && api.formatCount(0) === '', 'formatCount');
  ok(api.reviewsText({ rating: 4.5, reviews: 7800 }) === '4.5점 · 리뷰 7,800', 'reviewsText(4.5 · 7800)');
  ok(api.reviewsText({ rating: null, reviews: 1513 }) === '리뷰 1,513', 'reviewsText(평점 없음) = 리뷰만');

  // 실제 데이터 7건 모두 지금은 '링크 준비 중' (열리는 링크 0건)
  const items = (data && Array.isArray(data.items)) ? data.items : [];
  ok(items.length > 0 && items.every(i => api.linkState(i) !== 'live'), '지금 데이터 7건 모두 live 아님 → 열리는 링크 0건');
  ok(items.every(i => /링크 준비 중/.test(api.linkText(i))), '지금 데이터 7건 모두 버튼 글자에 링크 준비 중');

  // h3 안 brand 와 제목 사이 textContent 공백 — 화면은 .brand display:block 줄바꿈 그대로, 읽기만 분리
  const fakeDoc = () => {
    const make = (tag) => ({
      tag, className: '', attrs: {}, childNodes: [], _text: null,
      setAttribute(k, v) { this.attrs[k] = v; },
      appendChild(c) { this.childNodes.push(c); return c; },
      get textContent() { return this._text !== null ? this._text : this.childNodes.map(c => c.textContent).join(''); },
      set textContent(v) { this._text = String(v); },
    });
    return { createElement: make, createTextNode: (t) => ({ textContent: String(t) }) };
  };
  if (api.buildCard && items[0]) {
    try {
      const card = api.buildCard(items[0], fakeDoc());
      const h3 = card.childNodes.find(n => n.tag === 'h3');
      const brandNode = h3 && h3.childNodes.find(n => n.tag === 'span');
      ok(!!h3 && !!brandNode && brandNode.className === 'brand', 'buildCard 가 h3 > .brand 를 만든다');
      ok(h3 && h3.textContent === `${items[0].brand} ${items[0].model} ${items[0].title}`, 'h3.textContent 에 brand·제목 사이 공백: ' + (h3 && h3.textContent));
      ok(h3 && !/YM06충전/.test(h3.textContent), 'brand·제목이 붙여 읽히지 않는다(YM06충전 아님)');
    } catch (e) { ok(false, 'buildCard 확인 중 오류: ' + e.message); }
  } else { ok(false, 'shop.js 가 buildCard 를 내보낸다'); }

  // 안전한 그리기 — textContent 만, 외부 요청은 같은 origin JSON 하나
  const code = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[ \t])\/\/[^\n]*/g, '$1');
  ok(/createTextNode\(' '\)/.test(code), "shop.js .brand 뒤 공백 텍스트 노드");
  ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(code), 'innerHTML·document.write 없음(textContent 로만 그린다)');
  ok(!/[^.\w]eval\s*\(/.test(code), 'eval( 없음');
  ok(!/localStorage|sessionStorage|document\.cookie/.test(code), '저장소·쿠키 없음');
  ok(!/fetch\(\s*['"]https?:/i.test(code) && /fetch\('shop-links\.json'/.test(code), "유일한 fetch 는 같은 origin 'shop-links.json'");
  ok(/rel',\s*'sponsored noopener noreferrer'/.test(code), '열리는 링크 rel = sponsored noopener noreferrer');
  ok(/setAttribute\('target',\s*'_blank'\)/.test(code), '열리는 링크 target = _blank');
  ok(/aria-disabled'/.test(code), '준비 중 버튼은 aria-disabled');
  ok(/textContent/.test(code), 'textContent 사용');
  let syntaxOk = true;
  try { new Function(js); } catch (e) { syntaxOk = false; }
  ok(syntaxOk, 'shop.js 문법이 맞다');
}

console.log('D) shop.css — 360/390 모바일, 44px 터치 타깃, 다크 모드 자동');
{
  ok(/\.cta\{[^}]*min-height:48px/.test(css), '.cta 버튼 min-height 48px (44px 이상)');
  ok(/\.ch\{[^}]*min-height:44px/.test(css), '.ch 유튜브 링크 min-height 44px');
  ok(/@media \(prefers-color-scheme:dark\)/.test(css), '다크 모드 자동(prefers-color-scheme)');
  ok(/overflow-wrap:anywhere/.test(css), '긴 글자 넘침 방지 overflow-wrap:anywhere');
  ok((css.match(/min-width:0/g) || []).length >= 4, 'flex·grid 자식 min-width:0 (가로 넘침 0)');
  ok(/:focus-visible/.test(css), ':focus-visible 초점 표시');
  ok(!/url\(|@import/i.test(css), 'CSS 에 url()·@import 없음');
  ok(/max-width:600px/.test(css), '본문 최대 폭 600px(폰 우선)');
  ok(/\.card\{[^}]*padding:16px/.test(css), '.card 여백 16px');
}

console.log('E) 문서·연결 — docs/rules/shop.md, CLAUDE.md 표, seo·run-all 등록, 비노출');
{
  const doc = exists('docs/rules/shop.md') ? read('docs/rules/shop.md') : '';
  for (const k of ['shop/shop-links.json', 'shop.links/v1', 'pending_link', 'planned', 'privacy-guard', 'noindex', '44px', '단점 먼저', '링크 준비 중', 'link.coupang.com', '쿠팡 파트너스', 'AF6983630', '변동 가능'])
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
