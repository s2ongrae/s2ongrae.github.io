// @daejeon_daily 상품 링크 허브(/shop/) 시험 — 2026-12-29 (3kpm 전면 리디자인 · wmvm 동시 노출)
//  · 독립 정적 페이지 shop/index.html + shop/shop.css + shop/shop.js
//    + 계약 원장 shop/product-contracts.json(myohan.product_link_contracts/v1) + 옛 데이터 shop/shop-links.json(shop.links/v1)
//  · wmvm: /shop/ 이 쿠팡 파트너스 제휴(affiliate_coupang) + 묘한살림 직판(myohan_domestic)을 두 묶음으로 동시에 보여 준다
//  · 제휴 카드: [광고/제휴] 배지 + sponsored rel · 실제 유효한 제휴 링크(live + 쿠팡 호스트)일 때만 그린다(2027-01-02 단축 링크 7개 발급 → 제휴 7장)
//  · 묘한살림 카드: 개업·통신판매업 신고 전에는 <a> 없이 '곧 오픈 (1월 중순)' 라벨의 비활성 카드로만 · 가격 숫자 미노출
//  · /shop/#<slug> 해시 딥링크 — 해당 카드로 스크롤 + .is-target 강조
//  · 계약 원장에 원가·마진·개인정보 0건 · 가짜 URL 0건 · noindex · innerHTML 금지(textContent) · 외부 스크립트 0
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const headOf = (html) => (html.match(/<head>([\s\S]*?)<\/head>/i) || [, ''])[1];
const DISCLOSURE = '이 페이지의 링크는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
const AD_BADGE = '[광고/제휴]';
const SOON = '곧 오픈 (1월 중순)';
// 2027-01-02 쿠팡 파트너스 간편 링크로 발급된 단축 링크 7개 (원본: 0-2027-01-02_coupang_partners_7_links.json)
const COUPANG_SHORT = {
  'ep11-lkouy-ym06': 'https://link.coupang.com/a/jYvdAMs8Ie',
  'ep12-coverone-jgd-c01': 'https://link.coupang.com/a/jYvsfb9JGS',
  'plan-homplanet-ndq1302b': 'https://link.coupang.com/a/jYviPzaIgu',
  'plan-drivefit-neckcushion': 'https://link.coupang.com/a/jYvkLi3CbQ',
  'plan-reto-lls-c10': 'https://link.coupang.com/a/jYvmHUe256',
  'plan-hanKyunghee-hl-sm610': 'https://link.coupang.com/a/jYvoA9uCBw',
  'plan-katem-trashcan': 'https://link.coupang.com/a/jYvqrJtAWa',
};
const CHECKED_RANGE = '2027-01-01~02';
const PRICE_OBSERVED = {
  'ep11-lkouy-ym06': '2027-01-02',
  'ep12-coverone-jgd-c01': '2027-01-02',
  'plan-homplanet-ndq1302b': '2027-01-02',
  'plan-drivefit-neckcushion': '2027-01-01',
  'plan-reto-lls-c10': '2027-01-02',
  'plan-hanKyunghee-hl-sm610': '2027-01-01',
  'plan-katem-trashcan': '2027-01-01',
};

let html = '', css = '', js = '', data = null, raw = '', cRaw = '', cdoc = null, api = null;

console.log('A) 파일·메타 — 독립 한 장, noindex, 외부 스크립트 0, 대가성 배너, 두 묶음(제휴·묘한살림), 빈 화면');
{
  for (const f of ['shop/index.html', 'shop/shop.css', 'shop/shop.js', 'shop/shop-links.json', 'shop/product-contracts.json', 'docs/rules/shop.md', 'tests/shop.test.js']) ok(exists(f), `${f} 있음`);
  ok(!exists('data/shop-links.json') && !exists('shop/data/shop-links.json'), '데이터 파일을 data/ 폴더에 두지 않는다(privacy-guard 가 실제 데이터 폴더로 막음)');
  const pg = read('tools/privacy-guard.js');
  ok(pg.includes('BAD_FILES') && pg.includes('(gaegyebu-data|data)') && pg.includes('실제 데이터 폴더'), 'privacy-guard BAD_FILES 의 data/ 규칙이 그대로 있다(우회·수정 금지)');

  html = exists('shop/index.html') ? read('shop/index.html') : '';
  css = exists('shop/shop.css') ? read('shop/shop.css') : '';
  js = exists('shop/shop.js') ? read('shop/shop.js') : '';
  raw = exists('shop/shop-links.json') ? read('shop/shop-links.json') : '';
  cRaw = exists('shop/product-contracts.json') ? read('shop/product-contracts.json') : '';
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
  ok(/<p class="disc" role="note" id="disc" hidden>/.test(html), '대가성 문구는 .disc 단일 텍스트 배너(#disc, 제휴 카드 0장이면 hidden 으로 시작)');
  ok(!/<div[^>]*class="[^"]*disc/.test(html) && !/style=/.test(html), '대가성 문구 인라인 스타일·상자 덧씌움 없음');
  ok(body.includes('[광고/제휴] 표시가 붙은 카드에만 해당하며'), '대가성 문구가 제휴 카드에만 해당한다고 범위를 밝힌다(묘한살림 직판과 혼동 방지)');
  ok(body.includes('묘한살림 상품은 묘한살림이 직접 파는 상품입니다'), '상단 배너에 묘한살림은 직판 상품이라고 명시');

  // 두 묶음 — 쿠팡 제휴 · 묘한살림 직판
  ok(/<section id="sec-affiliate"[^>]*hidden>/.test(html) && /<section id="sec-myohan"[^>]*hidden>/.test(html), '두 묶음 섹션(#sec-affiliate·#sec-myohan)은 처음에 hidden');
  ok(/<div id="cards-affiliate" class="grid">/.test(html) && /<div id="cards-myohan" class="grid">/.test(html), '묶음별 그리드(#cards-affiliate·#cards-myohan)');
  ok(/<div id="catalog" hidden>/.test(html), '#catalog 는 처음에 hidden — 그릴 카드가 있을 때만 연다');
  ok(html.includes(AD_BADGE), 'HTML 에 [광고/제휴] 배지 문구가 있다');

  // 외부 주소는 인스타그램·유튜브 채널 둘뿐
  const urls = [...new Set(html.match(/https?:\/\/[^'"\s<)]+/g) || [])].sort();
  ok(urls.length === 2 && urls.includes('https://www.youtube.com/@daejeon_daily') && urls.includes('https://www.instagram.com/daejeon_daily/'), 'index.html 외부 주소는 인스타그램·유튜브 채널 둘뿐: ' + urls.join(', '));
  ok(/class="channels"/.test(html) && /class="ch"[^>]*>인스타그램</.test(html) && /class="ch"[^>]*>유튜브</.test(html), '인스타그램·유튜브 채널 링크 .ch');

  // 미니멀 빈 화면(보여 줄 카드가 0장일 때)
  ok(/<section id="empty"/.test(html) && /곧 만나볼 수 있어요/.test(html), "빈 화면 '곧 만나볼 수 있어요' 마크업");

  // 옛 화면의 군더더기(링크 준비 중 카드·1월 예정·체크포인트·경고 상자)가 HTML 에서 사라졌다
  ok(!/링크 준비 중/.test(html), 'HTML 에 링크 준비 중 없음');
  ok(!/1월 예정/.test(html), 'HTML 에 1월 예정 없음');
  ok(!/체크포인트/.test(html), 'HTML 에 체크포인트 없음');
}

console.log('B-1) 옛 데이터 shop-links.json — 11·12탄 + 1월 예정 5선 항목은 그대로 유지(지우지 않는다), 링크 미발급·가짜 제휴 링크 0건');
{
  try { data = JSON.parse(raw); } catch (e) { ok(false, 'shop-links.json 이 JSON 으로 읽힘: ' + e.message); }
  if (!data) { console.log(`\n@daejeon_daily 상품 링크 허브 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(1); }

  ok(data.schema === 'shop.links/v1', 'schema = shop.links/v1');
  ok(data.updatedAt === '2027-01-02', 'updatedAt = 2027-01-02');
  ok(data.disclosure === DISCLOSURE, 'JSON disclosure = 공정위·쿠팡 파트너스 문장 그대로');
  ok(typeof data.priceNotice === 'string' && data.priceNotice.length > 0, 'priceNotice 있음');
  ok(data.channel && data.channel.url === 'https://www.youtube.com/@daejeon_daily', 'channel.url = 유튜브 @daejeon_daily');

  const sections = Array.isArray(data.sections) ? data.sections : [];
  ok(sections.length === 2 && sections[0].id === 'now' && sections[1].id === 'plan', 'sections = now · plan 두 묶음');
  ok(sections.every(s => typeof s.title === 'string' && s.title.length > 0), 'sections 제목 있음');

  const items = Array.isArray(data.items) ? data.items : [];
  ok(items.length === 7, `items 7개 (11·12탄 2 + 1월 예정 5) — 실제 ${items.length}`);
  ok(new Set(items.map(i => i.id)).size === items.length, 'id 중복 없음');

  // 제휴 URL 은 2027-01-02 발급된 쿠팡 단축 링크 7개뿐 (임의·가짜 URL 금지)
  const rawUrls = [...new Set(raw.match(/https?:\/\/[^'"\s]+/g) || [])];
  const allowedUrls = ['https://www.youtube.com/@daejeon_daily', ...Object.values(COUPANG_SHORT)];
  const oddUrls = rawUrls.filter(u => !allowedUrls.includes(u));
  ok(oddUrls.length === 0, 'JSON 외부 주소는 유튜브 채널 + 쿠팡 단축 링크 7개뿐: ' + oddUrls.join(', '));
  ok(Object.values(COUPANG_SHORT).every(u => rawUrls.includes(u)), '발급된 쿠팡 단축 링크 7개가 모두 JSON 에 있다');
  ok(Object.values(COUPANG_SHORT).every(u => /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+$/.test(u)), '쿠팡 단축 링크 형식(link.coupang.com/a/…)');

  for (const it of items) {
    ok(typeof it.id === 'string' && it.id.length > 0, 'id 있음');
    ok(typeof it.episode === 'string' && it.episode.length > 0, `${it.id} episode`);
    ok(typeof it.brand === 'string' && it.brand.length > 0 && typeof it.title === 'string' && it.title.length > 0, `${it.id} 브랜드·제목`);
    ok(typeof it.category === 'string' && it.category.length > 0, `${it.id} 분류`);
    ok(it.url === COUPANG_SHORT[it.id], `${it.id} url = 발급된 쿠팡 단축 링크`);
    ok(it.status === 'live', `${it.id} status = live`);
    ok(it.section === 'now' || it.section === 'plan', `${it.id} section`);
    ok(typeof it.linkLabel === 'string' && it.linkLabel.length > 0, `${it.id} linkLabel`);
    ok(Array.isArray(it.cons) && it.cons.length >= 2, `${it.id} 단점 먼저 — cons 2줄 이상`);
    ok(Array.isArray(it.points) && it.points.length >= 1, `${it.id} 체크포인트 데이터 유지`);
    ok(typeof it.price === 'number' && it.price > 0, `${it.id} 가격 숫자`);
    ok(it.priceCheckedOn === PRICE_OBSERVED[it.id], `${it.id} 가격 확인일 ${PRICE_OBSERVED[it.id]}`);
    ok(typeof it.priceNote === 'string' && it.priceNote.length > 0, `${it.id} 가격 메모`);
    ok(typeof it.shipping === 'string' && it.shipping.length > 0, `${it.id} 배송`);
  }

  // 푸터 확인일 — 쿠팡 제휴 항목의 priceCheckedOn 과 같은 날짜
  const checkedOn = (html.match(/id="checked-on">([^<]+)</) || [])[1];
  ok(checkedOn === CHECKED_RANGE, '푸터 쿠팡 제휴 상품 가격 확인일 = 2027-01-01~02');
  ok(items.length > 0 && items.every(it => ['2027-01-01', '2027-01-02'].includes(it.priceCheckedOn)), '푸터 확인일 범위(2027-01-01~02)가 데이터 7건의 priceCheckedOn 을 모두 포함한다');

  // 11탄 LKOUY YM06 보풀제거기
  const ep11 = items.find(i => i.episode === '11탄');
  ok(!!ep11, '11탄 있음');
  if (ep11) {
    ok(ep11.id === 'ep11-lkouy-ym06', '11탄 id = ep11-lkouy-ym06(딥링크 slug)');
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
    ok(ep12.id === 'ep12-coverone-jgd-c01', '12탄 id = ep12-coverone-jgd-c01');
    ok(ep12.brand === 'COVERONE' && ep12.model === 'JGD-C01', '12탄 = COVERONE JGD-C01');
    ok(/수납함/.test(ep12.title), '12탄 제목 = 수납함');
    ok(ep12.price === 7800, '12탄 가격 7,800원(2027-01-02 확인 · 12-28 7,500원 대비 +300원)');
    ok(ep12.rating === 4.7 && ep12.reviews === 183, '12탄 평점 4.7 · 리뷰 183');
    ok(ep12.cons.some(c => /16cm/.test(c)), '12탄 단점에 헤드레스트 기둥 간격 16cm');
    ok(/6,800/.test(ep12.priceNote), '12탄 최근 최저 6,800원 메모');
  }

  // 1월 예정 5선
  const plan = items.filter(i => i.section === 'plan');
  ok(plan.length === 5, '1월 예정 5선 = 5개');
  const WANT_PLAN = [
    { brand: '홈플래닛', model: 'NDQ1302B', price: 24990, reviews: 1513 },
    { brand: '드라이브핏', price: 15900, reviews: 770 },
    { brand: '레토', model: 'LLS-C10', price: 10320, reviews: 6384 },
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

console.log('B-2) 계약 원장 shop/product-contracts.json — myohan.product_link_contract/v1 불변식 · 쿠팡 제휴 7 + 묘한살림 5 · 원가/개인정보 0건');
{
  try { cdoc = JSON.parse(cRaw); } catch (e) { ok(false, 'product-contracts.json 이 JSON 으로 읽힘: ' + e.message); }
  if (cdoc) {
    ok(cdoc.schema === 'myohan.product_link_contracts/v1', '봉투 schema = myohan.product_link_contracts/v1');
    ok(cdoc.updatedAt === '2027-01-02', '봉투 updatedAt = 2027-01-02');
    const products = Array.isArray(cdoc.products) ? cdoc.products : [];
    ok(products.length === 12, `products 12개(쿠팡 제휴 7 + 묘한살림 5) — 실제 ${products.length}`);
    ok(new Set(products.map(p => p.productId)).size === products.length, 'productId 중복 없음');

    const SOURCE_TYPES = ['myohan_domestic', 'myohan_overseas', 'affiliate_coupang', 'affiliate_naver_shopping_connect'];
    const CHANNEL_KEYS = ['smartstore', 'ably_life', 'zigzag_life', 'coupang_wing', 'ohouse', 'gmarket', '11st', 'shop_hub'];
    const STATUS = ['draft', 'live', 'paused'];
    const allSlugs = [];

    for (const p of products) {
      ok(p.schema === 'myohan.product_link_contract/v1', `${p.productId} schema = myohan.product_link_contract/v1`);
      ok(SOURCE_TYPES.includes(p.sourceType), `${p.productId} sourceType 이 enum 안: ${p.sourceType}`);
      ok(typeof p.productId === 'string' && p.productId.length > 0, `${p.productId} productId`);
      ok(typeof p.title === 'string' && p.title.length > 0, `${p.productId} title`);
      ok(p.updatedAt === (p.sourceType === 'affiliate_coupang' ? '2027-01-02' : '2026-12-29'), `${p.productId} updatedAt`);
      ok(Array.isArray(p.contentRefs), `${p.productId} contentRefs 배열`);
      ok(p.tracking && typeof p.tracking.slug === 'string' && p.tracking.slug.length > 0, `${p.productId} tracking.slug`);
      allSlugs.push(p.tracking.slug);

      const chKeys = p.channels && typeof p.channels === 'object' ? Object.keys(p.channels) : [];
      ok(chKeys.length >= 1, `${p.productId} channels 최소 1개`);
      ok(chKeys.every(k => CHANNEL_KEYS.includes(k)), `${p.productId} channels 키가 허용 8종 안: ${chKeys.join(',')}`);
      for (const k of chKeys) {
        const ch = p.channels[k];
        ok(typeof ch.url === 'string', `${p.productId}.${k} url 은 문자열`);
        ok(STATUS.includes(ch.status), `${p.productId}.${k} status enum: ${ch.status}`);
        ok(typeof ch.disclosureRequired === 'boolean', `${p.productId}.${k} disclosureRequired boolean`);
        ok(ch.priceKrw === null || (typeof ch.priceKrw === 'number' && ch.priceKrw > 0), `${p.productId}.${k} priceKrw 숫자 또는 null`);
        ok(ch.status !== 'live' || ch.url.trim().length > 0, `${p.productId}.${k} live 채널은 url 이 비면 안 된다(가짜 링크 금지)`);
        ok(typeof ch.checkedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ch.checkedAt), `${p.productId}.${k} checkedAt 날짜`);
      }
    }
    ok(new Set(allSlugs).size === allSlugs.length, 'tracking.slug 중복 없음(딥링크 키)');

    // 쿠팡 제휴 7항목 — shop-links.json 7항목과 1:1 정합
    const aff = products.filter(p => p.sourceType === 'affiliate_coupang');
    ok(aff.length === 7, `affiliate_coupang 7개 — 실제 ${aff.length}`);
    const linksItems = (data && data.items) || [];
    for (const it of linksItems) {
      const c = aff.find(p => p.tracking && p.tracking.slug === it.id);
      ok(!!c, `${it.id} 계약에 있음(shop-links 와 1:1)`);
      if (!c) continue;
      const ch = c.channels.shop_hub || {};
      ok(c.productId.startsWith('aff-coupang-'), `${it.id} productId = aff-coupang-… (${c.productId})`);
      ok(c.title === it.title, `${it.id} title 정합`);
      ok(ch.priceKrw === it.price, `${it.id} priceKrw 정합(${it.price})`);
      ok(ch.checkedAt === it.priceCheckedOn, `${it.id} checkedAt 정합(${it.priceCheckedOn})`);
      ok(ch.status === 'live', `${it.id} status live(단축 링크 발급)`);
      ok(ch.disclosureRequired === true, `${it.id} 제휴라 disclosureRequired true`);
      ok(ch.partnerUrl === it.url && ch.partnerUrl === COUPANG_SHORT[it.id], `${it.id} partnerUrl = shop-links url(발급 단축 링크)`);
      ok(/^https:\/\/(?:link\.coupang\.com|www\.coupang\.com|m\.coupang\.com)\//.test(ch.partnerUrl), `${it.id} 제휴 목적지는 쿠팡 호스트만(계약 불변식)`);
      ok(ch.partnerStatus === it.status, `${it.id} partnerStatus 정합(${it.status})`);
      ok(ch.url === 'https://s2ongrae.github.io/shop/#' + it.id, `${it.id} shop_hub.url = 딥링크 앵커`);
      ok(c.tracking.shopAnchor === ch.url, `${it.id} tracking.shopAnchor = 딥링크 앵커`);
      ok(c.tracking.utmCampaign === null && c.tracking.coupangSubId === null && c.tracking.naverCampaignTag === null, `${it.id} 추적 키는 미검증 null 유지`);
      ok(c.compliance && c.compliance.disclosure === DISCLOSURE, `${it.id} compliance.disclosure = 쿠팡 파트너스 문장`);
    }

    // 묘한살림 직판 5항목
    const my = products.filter(p => p.sourceType === 'myohan_domestic');
    ok(my.length === 5, `myohan_domestic 5개(1차 선발) — 실제 ${my.length}`);
    for (const p of my) {
      ok(/^myohan-\d+$/.test(p.productId), `${p.productId} productId = myohan-<도매꾹 번호>`);
      ok(p.displayLabel === SOON, `${p.productId} displayLabel = ${SOON}`);
      ok(p.copy && p.copy.tone === '단점 먼저 말하는 살림.' && p.copy.sub === '조금 비싸도, 두 번 안 사게.', `${p.productId} copy 톤`);
      ok(p.tracking.slug === p.productId, `${p.productId} tracking.slug = productId`);
      ok(p.tracking.shopAnchor === null, `${p.productId} myohan 은 shopAnchor null`);
      ok(p.tracking.utmCampaign === 'myohan_' + p.productId.replace(/^myohan-/, ''), `${p.productId} utmCampaign`);
      ok(p.tracking.coupangSubId === null && p.tracking.naverCampaignTag === null, `${p.productId} 제휴 추적 키 null`);
      const chs = Object.keys(p.channels || {});
      ok(chs.length >= 1 && chs.every(k => k !== 'shop_hub'), `${p.productId} 채널에 shop_hub 없음(직판)`);
      for (const k of chs) {
        const ch = p.channels[k];
        ok(ch.url === '', `${p.productId}.${k} 구매 URL 빈 글자(판매중지)`);
        ok(ch.status === 'draft', `${p.productId}.${k} status draft`);
        ok(ch.disclosureRequired === false, `${p.productId}.${k} 직판이라 disclosureRequired false`);
        ok(ch.productNo === null, `${p.productId}.${k} productNo null(미발급)`);
      }
      ok(!p.compliance, `${p.productId} 직판은 compliance(제휴 고지) 없음`);
    }
    const cover = my.find(p => p.productId === 'myohan-32293617');
    ok(!!cover && /성에방지커버/.test(cover.title) && /4개입/.test(cover.title), 'myohan-32293617 = 자동차 성에방지커버 4개입');
    ok(!!cover && cover.channels.smartstore.priceKrw === 14900, '성에방지커버 목표가 14,900원');

    // 가짜 링크 0건 — 계약 안의 외부 주소는 우리 딥링크 앵커와 발급된 쿠팡 단축 링크 7개뿐
    const cUrls = [...new Set(cRaw.match(/https?:\/\/[^"'\s]+/g) || [])];
    const cAllowed = (u) => u.startsWith('https://s2ongrae.github.io/shop/#') || Object.values(COUPANG_SHORT).includes(u);
    ok(cUrls.every(cAllowed), '계약 JSON 외부 주소는 /shop/#<slug> 딥링크 + 발급 단축 링크 7개뿐: ' + cUrls.filter(u => !cAllowed(u)).join(', '));
    ok(Object.values(COUPANG_SHORT).every(u => cUrls.includes(u)), '계약 JSON 에 발급 단축 링크 7개가 모두 있다');
    ok(!/http:\/\//.test(cRaw), '계약 JSON 에 http:// 없음');

    // 원가·마진·개인정보 0건
    ok(!/"(cost|supply_price|margin|profit|fee|phone|address|email|account)"/i.test(cRaw), '계약 JSON 에 원가·마진·개인정보 키 없음');
    ok(!/원가|마진|공급가|계좌|집 주소|전화번호/.test(cRaw), '계약 JSON 본문에 원가·마진·개인정보 말 없음');
    ok(!/(?:^|[^\d])(9000|10000|11900|14100|8080|6000)(?:[^\d]|$)/.test(cRaw), '원가현금·배송비 숫자(9000·10000·11900·14100·8080·6000) 없음');
    ok(!/01[016789]-\d{3,4}-\d{4}/.test(cRaw) && !/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(cRaw), '계약 JSON 에 전화번호·이메일 없음');

    // 금지 문구
    ok(!/(최저가|판매\s*1위|100\s*%|할인율|무료배송)/.test(cRaw), '계약 JSON 에 최저가·판매 1위·100%·할인율·무료배송 없음');
    ok(!/베타/.test(cRaw), '계약 JSON 에 베타 없음');
  }
}

console.log('C) shop.js — 계약 읽기 · 두 묶음 렌더 · [광고/제휴] 배지 · 곧 오픈 라벨 · 딥링크 · 안전 규칙');
{
  ok(exists('shop/shop.js'), 'shop/shop.js 있음');
  const jsBytes = Buffer.byteLength(js);
  ok(jsBytes > 0 && jsBytes <= 20000, `shop/shop.js ${jsBytes}B (20KB 이하)`);
  try { api = require(path.join(ROOT, 'shop', 'shop.js')); } catch (e) { ok(false, 'shop/shop.js 를 불러올 수 있다: ' + e.message); }
  if (!api) { console.log(`\n@daejeon_daily 상품 링크 허브 테스트: ${pass}건 통과, ${fail}건 실패`); process.exit(1); }

  ok(api.AD_BADGE === AD_BADGE && api.SOON_LABEL === SOON, "AD_BADGE '[광고/제휴]' · SOON_LABEL '곧 오픈 (1월 중순)'");

  ok(api.isCoupangLink('https://link.coupang.com/a/abc') === true, 'isCoupangLink(link.coupang.com) 통과');
  ok(api.isCoupangLink('https://www.coupang.com/vp/products/1') === true, 'isCoupangLink(www.coupang.com) 통과');
  ok(api.isCoupangLink('https://example.com/x') === false, 'isCoupangLink(다른 주소) 거절');
  ok(api.isCoupangLink('javascript:alert(1)') === false, 'isCoupangLink(javascript:) 거절');
  ok(api.isCoupangLink('') === false && api.isCoupangLink(null) === false, 'isCoupangLink(빈 값) 거절');
  ok(api.isNaverMeLink('https://naver.me/abc123') === true, 'isNaverMeLink(naver.me) 통과');
  ok(api.isNaverMeLink('https://naver.me/abc?x=1') === false, 'isNaverMeLink(파라미터 붙은 주소) 거절');
  ok(api.isNaverMeLink('https://example.com/naver.me') === false, 'isNaverMeLink(다른 주소) 거절');
  ok(api.isSafeOutbound('https://smartstore.naver.com/myohan/products/1') === true, 'isSafeOutbound(https) 통과');
  ok(api.isSafeOutbound('javascript:alert(1)') === false && api.isSafeOutbound('') === false, 'isSafeOutbound(위험·빈 값) 거절');
  ok(api.affiliateLinkOk('affiliate_coupang', 'https://link.coupang.com/a/1') === true && api.affiliateLinkOk('affiliate_coupang', 'https://example.com/1') === false, 'affiliateLinkOk(쿠팡 호스트만)');
  ok(api.affiliateLinkOk('affiliate_naver_shopping_connect', 'https://naver.me/abc') === true && api.affiliateLinkOk('affiliate_coupang', 'https://naver.me/abc') === false, 'affiliateLinkOk(프로그램별 호스트 구분)');
  ok(api.affiliateLinkOk('myohan_domestic', 'https://link.coupang.com/a/1') === false, 'affiliateLinkOk(직판은 제휴 호스트 불가)');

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

  // 옛 shop-links 데이터: live 0건 → visibleItems 0개 / fallback 카탈로그도 0장
  const items = (data && Array.isArray(data.items)) ? data.items : [];
  ok(items.length === 7 && items.every(i => api.linkState(i) === 'live'), '지금 데이터 7건 모두 live → 열리는 링크 7건');
  ok(Array.isArray(api.visibleItems(data)) && api.visibleItems(data).length === 7, 'visibleItems(현재 데이터) = 7개(단축 링크 발급)');
  ok(api.visibleItems({}).length === 0 && api.visibleItems(null).length === 0, 'visibleItems(빈 데이터) = 0개');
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
  const fb = api.catalogFromLinks(mixed);
  ok(fb.source === 'links' && fb.affiliate.length === 1 && fb.affiliate[0].slug === 'c' && fb.myohan.length === 0, 'fallback catalogFromLinks: live 쿠팡 1건만 제휴 카드로');
  const fb0 = api.catalogFromLinks(data);
  ok(fb0.affiliate.length === 7 && fb0.myohan.length === 0 && fb0.fallbackDisclosure === DISCLOSURE, 'fallback catalogFromLinks(현재 shop-links): 제휴 7장 · 대가성 문구 유지');

  // 계약 원장 → 카탈로그 (지금 상태: 제휴 live 0장 · 묘한살림 5장)
  const cat = api.catalogFromContracts(cdoc);
  ok(cat.source === 'contracts' && cat.updatedAt === '2027-01-02', 'catalogFromContracts: source contracts · updatedAt');
  ok(cat.affiliate.length === 7 && cat.affiliate.every(i => i.live === true), '지금 계약의 제휴 7항목은 모두 live(단축 링크 발급)');
  ok(cat.affiliate.every(i => i.disclosureRequired === true && i.disclosure === DISCLOSURE), '제휴 항목 disclosureRequired true · 공정위 고지문');
  ok(cat.affiliate.every(i => i.productId.startsWith('aff-coupang-') && i.url === COUPANG_SHORT[i.slug]), '제휴 항목 productId·발급 단축 partnerUrl');
  ok(cat.affiliate.find(i => i.slug === 'ep12-coverone-jgd-c01').price === 7800 && cat.affiliate.find(i => i.slug === 'plan-reto-lls-c10').price === 10320, '제휴 카탈로그 가격 변동 2건(7,800 · 10,320)');
  ok(cat.myohan.length === 5, '묘한살림 5항목이 카탈로그에 있다');
  ok(cat.myohan.every(i => i.kind === 'myohan' && i.live === false), '묘한살림은 지금 모두 draft(비활성)');
  ok(cat.myohan.every(i => i.displayLabel === SOON), `묘한살림 라벨 = ${SOON}`);
  ok(cat.myohan.every(i => i.url === '' && i.price === null), '묘한살림 draft 는 구매 URL·가격 숫자를 내보내지 않는다');
  const catMy = cat.myohan.find(i => i.slug === 'myohan-32293617');
  ok(!!catMy && /성에방지커버/.test(catMy.title), '묘한살림 카탈로그에 myohan-32293617 성에방지커버');

  // 가짜 DOM 도우미
  const makeDoc = () => {
    const byId = {}, all = [];
    const make = (tag) => {
      const cls = new Set();
      const node = {
        tag, attrs: {}, childNodes: [], hidden: false, _text: null, scrolled: 0,
        set className(v) { cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach(c => cls.add(c)); },
        get className() { return Array.from(cls).join(' '); },
        classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
        setAttribute(k, v) { this.attrs[k] = v; if (k === 'id') byId[v] = this; },
        getAttribute(k) { return this.attrs[k]; },
        appendChild(c) { this.childNodes.push(c); return c; },
        removeChild(c) { const i = this.childNodes.indexOf(c); if (i >= 0) this.childNodes.splice(i, 1); return c; },
        get firstChild() { return this.childNodes[0] || null; },
        get textContent() { return this._text !== null ? this._text : this.childNodes.map(c => c.textContent).join(''); },
        set textContent(v) { this._text = String(v); },
        scrollIntoView() { this.scrolled++; },
      };
      all.push(node);
      return node;
    };
    return {
      createElement: make,
      createElementNS: (ns, tag) => make(tag),
      createTextNode: (t) => ({ textContent: String(t) }),
      getElementById: (id) => byId[id] || null,
      querySelector: (sel) => (sel === '.disc' ? (byId.disc || null) : null),
      querySelectorAll: (sel) => (sel === '.is-target' ? all.filter(n => n.classList.contains('is-target')) : []),
      _byId: byId, _all: all,
    };
  };
  const walk = (node, fn) => { (node.childNodes || []).forEach(c => { fn(c); walk(c, fn); }); };
  const findAll = (node, cls) => { const out = []; walk(node, c => { if (c.classList && c.classList.contains(cls)) out.push(c); }); return out; };
  const find = (node, cls) => findAll(node, cls)[0] || null;
  const findTag = (node, tag) => { let r = null; walk(node, c => { if (!r && c.tag === tag) r = c; }); return r; };
  const countTags = (node, tag) => { let n = 0; walk(node, c => { if (c.tag === tag) n++; }); return n; };

  // 제휴 카드 — link 가 없는(draft) 항목은 그리지 않는다
  ok(api.buildAffiliateCard({ kind: 'affiliate', slug: 'draft-x', sourceType: 'affiliate_coupang', live: false, url: '', title: 't' }, makeDoc()) === null, 'buildAffiliateCard(미발급 draft) = null (그리지 않는다)');
  ok(api.buildAffiliateCard(cat.affiliate[0], makeDoc()) !== null, 'buildAffiliateCard(지금 계약 제휴 1번) = live 카드');
  ok(api.buildAffiliateCard({ live: true, sourceType: 'affiliate_coupang', url: 'https://example.com/a', title: 't' }, makeDoc()) === null, 'buildAffiliateCard(쿠팡 아닌 주소) = null');

  // 제휴 카드 — live + 쿠팡 주소: [광고/제휴] 배지 · sponsored rel · 딥링크 id
  const liveAff = {
    kind: 'affiliate', slug: 'ep11-lkouy-ym06', sourceType: 'affiliate_coupang', live: true,
    title: '충전식 6중날 보풀제거기', price: 14900, url: 'https://link.coupang.com/a/ok',
    disclosureRequired: true, image: 'https://img.example.com/p.jpg',
  };
  const affCard = api.buildAffiliateCard(liveAff, makeDoc());
  ok(!!affCard && affCard.tag === 'article' && affCard.classList.contains('card') && affCard.classList.contains('card-affiliate'), 'buildAffiliateCard(live) → article.card.card-affiliate');
  if (affCard) {
    ok(affCard.attrs.id === 'card-ep11-lkouy-ym06' && affCard.attrs['data-slug'] === 'ep11-lkouy-ym06', '카드 id·data-slug = card-<slug> (딥링크)');
    const thumb = find(affCard, 'thumb');
    ok(!!thumb && thumb.tag === 'div', '카드 첫 칸은 .thumb 정사각 썸네일');
    const img = thumb && findTag(thumb, 'img');
    ok(!!img && img.attrs.src === 'https://img.example.com/p.jpg' && img.attrs.alt === liveAff.title && img.attrs.loading === 'lazy', 'image 있으면 <img src alt loading=lazy>');
    const badge = thumb && find(thumb, 'badge');
    ok(!!badge && badge.tag === 'span' && badge.textContent === AD_BADGE, '제휴 카드 썸네일 위에 [광고/제휴] 배지(.badge)');
    ok(!!badge && badge.attrs['aria-label'] === '광고 제휴 링크', '배지 aria-label = 광고 제휴 링크');
    const body = find(affCard, 'card-body');
    ok(!!body, '카드 본문 .card-body');
    ok(!find(body, 'soon'), '제휴 카드에는 곧 오픈 라벨이 없다');
    const title = body && find(body, 'title');
    ok(!!title && title.tag === 'h3' && title.textContent === liveAff.title && title.attrs.title === liveAff.title, '제목 h3.title (2줄 말줄임은 CSS, 전체 제목은 title 속성)');
    const price = body && find(body, 'price');
    ok(!!price && price.tag === 'p' && price.textContent === '14,900원', '가격 p.price = 14,900원');
    const cta = body && find(body, 'cta');
    ok(!!cta && cta.tag === 'a' && cta.textContent === '보러가기 →', "단일 버튼 '보러가기 →'");
    ok(!!cta && cta.attrs.href === 'https://link.coupang.com/a/ok', '버튼 href = 상품 링크');
    ok(!!cta && cta.attrs.target === '_blank' && cta.attrs.rel === 'sponsored noopener noreferrer', '버튼 target _blank · rel sponsored noopener noreferrer');
    ok(!!cta && /보러가기$/.test(cta.attrs['aria-label'] || '') && (cta.attrs['aria-label'] || '').includes(liveAff.title), '버튼 aria-label 에 상품명 포함(같은 버튼 구분)');
  }
  // disclosureRequired false 인 제휴 항목은 배지 없음(계약에 그런 항목은 없음)
  const noBadge = api.buildAffiliateCard(Object.assign({}, liveAff, { disclosureRequired: false }), makeDoc());
  ok(!!noBadge && !find(noBadge, 'badge'), 'disclosureRequired:false 면 배지를 붙이지 않는다(지금 계약엔 없음)');
  // 네이버 쇼핑커넥트 호스트도 같은 카드(프로그램별 호스트 허용)
  const naverCard = api.buildAffiliateCard({ live: true, sourceType: 'affiliate_naver_shopping_connect', url: 'https://naver.me/abc123', title: '네이버 상품', disclosureRequired: true }, makeDoc());
  ok(!!naverCard && find(naverCard, 'badge') && find(naverCard, 'cta').attrs.href === 'https://naver.me/abc123', '네이버 쇼핑커넥트 naver.me 링크도 제휴 카드로(배지·sponsored)');

  // 사진 없는 제휴 상품 → 플레이스홀더, 가격 없으면 생략
  const noPhoto = { live: true, sourceType: 'affiliate_coupang', url: 'https://link.coupang.com/a/noimg', title: '사진 없는 상품' };
  const card2 = api.buildAffiliateCard(noPhoto, makeDoc());
  ok(!!card2, '사진·가격 없는 live 카드도 그린다');
  if (card2) {
    const thumb2 = find(card2, 'thumb');
    ok(thumb2 && !findTag(thumb2, 'img') && !!find(thumb2, 'thumb-ph'), '사진 없으면 img 없이 .thumb-ph 플레이스홀더');
    const body2 = find(card2, 'card-body');
    ok(body2 && !find(body2, 'price'), '가격 없으면 .price 를 그리지 않는다');
  }
  const badImg = Object.assign({}, noPhoto, { image: 'javascript:alert(1)' });
  const card3 = api.buildAffiliateCard(badImg, makeDoc());
  const thumb3 = card3 && find(card3, 'thumb');
  ok(thumb3 && !findTag(thumb3, 'img') && !!find(thumb3, 'thumb-ph'), 'javascript: 이미지 주소는 img 로 만들지 않는다');

  // 묘한살림 카드 — draft: <a> 없음, '곧 오픈 (1월 중순)' 라벨만
  const myCard = api.buildMyohanCard(catMy, makeDoc());
  ok(!!myCard && myCard.tag === 'article' && myCard.classList.contains('card') && myCard.classList.contains('card-soon'), 'buildMyohanCard(draft) → article.card.card-soon');
  if (myCard) {
    ok(myCard.attrs.id === 'card-myohan-32293617' && myCard.attrs['data-slug'] === 'myohan-32293617', '묘한살림 카드도 id·data-slug = card-<slug>');
    ok(countTags(myCard, 'a') === 0, '묘한살림 draft 카드에는 <a> 링크가 하나도 없다(가짜 구매 링크 금지)');
    let href = null; walk(myCard, c => { if (c.attrs && c.attrs.href) href = c.attrs.href; });
    ok(href === null, '묘한살림 draft 카드에는 href 속성이 없다');
    ok(!find(myCard, 'badge'), '묘한살림 카드에는 [광고/제휴] 배지가 없다');
    ok(!find(myCard, 'price'), '묘한살림 draft 카드에는 가격 숫자를 보이지 않는다');
    const body = find(myCard, 'card-body');
    ok(!!body && find(body, 'title') && /성에방지커버/.test(find(body, 'title').textContent), '묘한살림 카드 제목');
    const soon = body && find(body, 'soon');
    ok(!!soon && soon.tag === 'span' && soon.textContent === SOON && soon.attrs.role === 'status', `묘한살림 카드 라벨 .soon = ${SOON}`);
    ok(!!find(myCard, 'thumb'), '묘한살림 카드 썸네일(사진 없으면 플레이스홀더)');
  }
  // 묘한살림이 나중에 live + https 판매 주소가 되면 그때만 링크 카드
  const myLive = Object.assign({}, catMy, { live: true, url: 'https://smartstore.naver.com/myohan/products/1', price: 14900 });
  const myLiveCard = api.buildMyohanCard(myLive, makeDoc());
  ok(!!myLiveCard && countTags(myLiveCard, 'a') === 1, '묘한살림 live 카드에는 링크가 1개 생긴다');
  if (myLiveCard) {
    const cta = find(myLiveCard, 'cta');
    ok(!!cta && cta.attrs.href === myLive.url && cta.attrs.rel === 'noopener noreferrer' && cta.attrs.target === '_blank', '묘한살림 live 링크는 rel noopener noreferrer(sponsored 아님)');
    ok(!find(myLiveCard, 'badge'), '묘한살림 live 카드에도 [광고/제휴] 배지는 없다');
    ok(!!find(myLiveCard, 'price') && find(myLiveCard, 'price').textContent === '14,900원', 'live 가 되면 가격을 보여 준다');
    ok(!find(myLiveCard, 'soon'), 'live 가 되면 곧 오픈 라벨은 사라진다');
  }
  const myUnsafe = api.buildMyohanCard(Object.assign({}, catMy, { live: true, url: 'javascript:alert(1)', price: 14900 }), makeDoc());
  ok(!!myUnsafe && countTags(myUnsafe, 'a') === 0 && !!find(myUnsafe, 'soon'), '묘한살림 live 라도 https 주소가 아니면 링크 없이 곧 오픈 카드');

  // renderCatalog — 두 묶음 동시 노출 (계약을 살짝 고쳐 제휴 1건을 live 로 만든 합성 데이터)
  const liveContracts = JSON.parse(JSON.stringify(cdoc));
  // 합성: 제휴 7개 중 1번만 live 로 두고 나머지 6개는 링크 미발급(draft)으로 되돌려 섞인 상태를 만든다
  liveContracts.products.slice(1, 7).forEach(p => { p.channels.shop_hub.status = 'draft'; p.channels.shop_hub.partnerStatus = 'pending_link'; p.channels.shop_hub.partnerUrl = ''; });
  liveContracts.products[0].channels.shop_hub.status = 'live';
  liveContracts.products[0].channels.shop_hub.partnerStatus = 'live';
  liveContracts.products[0].channels.shop_hub.partnerUrl = 'https://link.coupang.com/a/oktest';
  const liveCat = api.catalogFromContracts(liveContracts);
  ok(liveCat.affiliate[0].live === true, '합성 계약: 제휴 1건 live');
  {
    const doc = makeDoc();
    const mk = (id) => { const n = doc.createElement('div'); n.setAttribute('id', id); return n; };
    const roots = { affiliate: mk('cards-affiliate'), myohan: mk('cards-myohan') };
    const box = mk('catalog'), secA = mk('sec-affiliate'), secM = mk('sec-myohan'), empty = mk('empty'), disc = mk('disc');
    disc.hidden = true;
    const res = api.renderCatalog(liveCat, doc, roots);
    ok(res.affiliate === 1 && res.myohan === 5 && res.total === 6, 'renderCatalog(합성 live): 제휴 1장 + 묘한살림 5장 동시 노출');
    ok(disc.hidden === false, '제휴 카드가 1장 그려지면 .disc(#disc) 대가성 배너를 연다');
    ok(roots.affiliate.childNodes.length === 1 && roots.myohan.childNodes.length === 5, '두 그리드에 각각 카드가 들어간다');
    ok(secA.hidden === false && secM.hidden === false && box.hidden === false && empty.hidden === true, '두 섹션 모두 열리고 빈 화면은 숨는다');
    ok(!!find(roots.affiliate.childNodes[0], 'badge') && find(roots.affiliate.childNodes[0], 'badge').textContent === AD_BADGE, '제휴 카드에 [광고/제휴] 배지');
    ok(roots.myohan.childNodes.every(c => !find(c, 'badge') && countTags(c, 'a') === 0 && !!find(c, 'soon')), '묘한살림 카드는 배지·링크 없이 곧 오픈 라벨만');
    ok(roots.affiliate.childNodes[0].attrs.id === 'card-ep11-lkouy-ym06', '제휴 카드 id = card-ep11-lkouy-ym06');

    // 딥링크 — 카드로 스크롤 + .is-target 강조
    ok(api.slugFromHash('#ep11-lkouy-ym06') === 'ep11-lkouy-ym06', 'slugFromHash(#ep11-lkouy-ym06)');
    ok(api.slugFromHash('#myohan-32293617') === 'myohan-32293617', 'slugFromHash(#myohan-32293617)');
    ok(api.slugFromHash('') === '' && api.slugFromHash(null) === '', 'slugFromHash(빈 값) = 빈 글자');
    const hit = api.applyDeepLink(doc, '#myohan-32293617');
    ok(!!hit && hit.attrs.id === 'card-myohan-32293617', 'applyDeepLink(#myohan-32293617) → 그 카드');
    ok(!!hit && hit.scrolled >= 1 && hit.classList.contains('is-target'), '딥링크 카드로 스크롤하고 is-target 강조');
    const hit2 = api.applyDeepLink(doc, '#ep11-lkouy-ym06');
    ok(!!hit2 && hit2.classList.contains('is-target') && !hit.classList.contains('is-target'), '다른 해시로 가면 이전 강조는 풀린다');
    ok(api.applyDeepLink(doc, '#없는-상품') === null, '없는 slug 해시는 null(아무 일도 하지 않는다)');
  }

  // renderCatalog — 지금 계약(제휴 7 live): 두 묶음 모두 열린다
  {
    const doc = makeDoc();
    const mk = (id) => { const n = doc.createElement('div'); n.setAttribute('id', id); return n; };
    const roots = { affiliate: mk('cards-affiliate'), myohan: mk('cards-myohan') };
    const box = mk('catalog'), secA = mk('sec-affiliate'), secM = mk('sec-myohan'), empty = mk('empty'), disc = mk('disc');
    disc.hidden = true;
    const res = api.renderCatalog(cat, doc, roots);
    ok(res.affiliate === 7 && res.myohan === 5, 'renderCatalog(지금 계약): 제휴 7장 · 묘한살림 5장');
    ok(disc.hidden === false, '제휴 카드가 1장 이상이면 .disc(#disc) 대가성 배너를 연다');
    ok(secA.hidden === false && secM.hidden === false && box.hidden === false && empty.hidden === true, '지금은 제휴·묘한살림 두 묶음 모두 열린다');
    ok(roots.affiliate.childNodes.length === 7, '제휴 그리드에 7장이 그려진다');
    ok(roots.affiliate.childNodes.every(c => !!find(c, 'badge') && countTags(c, 'a') === 1 && /^https:\/\/link\.coupang\.com\/a\//.test(find(c, 'cta').attrs.href) && find(c, 'cta').attrs.rel === 'sponsored noopener noreferrer'), '제휴 카드 7장 모두 [광고/제휴] 배지 + sponsored 쿠팡 단축 링크 버튼');
    ok(roots.affiliate.childNodes.every(c => c.attrs.id.startsWith('card-')), '제휴 카드 7장 모두 딥링크 id');
  }
  // renderCatalog — 빈 카탈로그: 빈 화면
  {
    const doc = makeDoc();
    const mk = (id) => { const n = doc.createElement('div'); n.setAttribute('id', id); return n; };
    const roots = { affiliate: mk('cards-affiliate'), myohan: mk('cards-myohan') };
    const box = mk('catalog'), secA = mk('sec-affiliate'), secM = mk('sec-myohan'), empty = mk('empty'), disc = mk('disc');
    empty.hidden = true;
    disc.hidden = false;
    const res = api.renderCatalog({ affiliate: [], myohan: [] }, doc, roots);
    ok(res.total === 0 && box.hidden === true && empty.hidden === false && secA.hidden && secM.hidden, '카드 0장이면 #catalog 숨기고 #empty 빈 화면');
    ok(disc.hidden === true, '카드 0장이면 .disc 배너도 숨긴다');
  }

  // 안전한 그리기 — textContent 만, 외부 요청은 같은 origin JSON 두 개
  const code = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[ \t])\/\/[^\n]*/g, '$1');
  ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(code), 'innerHTML·document.write 없음(textContent 로만 그린다)');
  ok(!/[^.\w]eval\s*\(/.test(code), 'eval( 없음');
  ok(!/localStorage|sessionStorage|document\.cookie/.test(code), '저장소·쿠키 없음');
  ok(!/fetch\(\s*['"]https?:/i.test(code) && /fetchJson\('product-contracts\.json'\)/.test(code) && /fetchJson\('shop-links\.json'\)/.test(code), "fetch 는 같은 origin 'product-contracts.json' → fallback 'shop-links.json' 두 개뿐");
  ok(/rel',\s*'sponsored noopener noreferrer'/.test(code), '제휴 링크 rel = sponsored noopener noreferrer');
  ok(/rel',\s*'noopener noreferrer'/.test(code), '직판 링크 rel = noopener noreferrer(sponsored 아님)');
  ok(/setAttribute\('target',\s*'_blank'\)/.test(code), '열리는 링크 target = _blank');
  ok(/textContent/.test(code), 'textContent 사용');
  ok(!/http:\/\/(?!www\.w3\.org\/2000\/svg)/.test(code), 'shop.js 에 외부 http:// 주소 없음');
  let syntaxOk = true;
  try { new Function(js); } catch (e) { syntaxOk = false; }
  ok(syntaxOk, 'shop.js 문법이 맞다');
}

console.log('D) shop.css — 인스타/오늘의집 샵 2열 그리드, 광고/제휴 배지·곧 오픈 라벨·딥링크 강조, 44px 터치');
{
  ok(/\.grid\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css), '.grid 모바일 2열 (repeat(2,minmax(0,1fr)))');
  ok(/@media \(min-width:1024px\)\{[^@]*\.grid\{[^}]*repeat\(4,minmax\(0,1fr\)\)/.test(css), '1024px+ 그리드 4열');
  const maxW = [...css.matchAll(/max-width:(\d+)px/g)].map(m => Number(m[1]));
  ok(maxW.some(w => w >= 960 && w <= 1040), 'PC 최대 너비 960~1040px 중앙 정렬: ' + maxW.join(', '));
  ok(/\.wrap\{[^}]*margin:0 auto/.test(css), '.wrap 중앙 정렬(margin:0 auto)');
  ok(/\.thumb\{[^}]*aspect-ratio:1\/1/.test(css), '썸네일 정사각 aspect-ratio:1/1');
  ok(/\.thumb\{[^}]*border:1px solid var\(--line\)/.test(css) && /\.thumb\{[^}]*border-radius:12px/.test(css), '썸네일 1px 보더 + 라운드 12px(카드 기준)');
  ok(/\.thumb img\{[^}]*object-fit:cover/.test(css) && /\.thumb img\{[^}]*width:100%/.test(css) && /\.thumb img\{[^}]*height:100%/.test(css), 'img object-fit:cover + 100% 채움');
  ok(/\.title\{[^}]*font-size:14px/.test(css), '제목 14px (2px 스케일)');
  ok(/\.title\{[^}]*display:-webkit-box[^}]*-webkit-box-orient:vertical[^}]*-webkit-line-clamp:2[^}]*overflow:hidden[^}]*white-space:normal/.test(css), '제목 2줄 말줄임(display:-webkit-box · -webkit-line-clamp:2 · overflow:hidden · white-space:normal)');
  ok(!/\.title\{[^}]*white-space:nowrap/.test(css), '제목에 1줄 nowrap 말줄임이 남아 있지 않다');
  ok(/\.price\{[^}]*font-weight:800/.test(css), '가격 볼드(800)');
  ok(/\.cta\{[^}]*min-height:44px/.test(css), '.cta 버튼 min-height 44px');
  {
    const ctaHeights = [...css.matchAll(/\.cta\{[^}]*min-height:(\d+)px/g)].map(m => Number(m[1]));
    ok(ctaHeights.length > 0 && ctaHeights.every(h => h >= 44), '.cta min-height 전부 44px 이상: ' + ctaHeights.join(', '));
  }
  ok(/\.cta\{[^}]*border-radius:8px/.test(css), '.cta 버튼 라운드 8px');
  ok(/\.soon\{[^}]*min-height:44px/.test(css) && /\.soon\{[^}]*border-radius:8px/.test(css), '.soon 곧 오픈 라벨 44px · 라운드 8px');
  {
    const soonHeights = [...css.matchAll(/\.soon\{[^}]*min-height:(\d+)px/g)].map(m => Number(m[1]));
    ok(soonHeights.length > 0 && soonHeights.every(h => h >= 44), '.soon min-height 전부 44px 이상: ' + soonHeights.join(', '));
  }
  ok(/\.soon\{[^}]*background:var\(--bg-soft\)/.test(css) && /\.soon\{[^}]*color:var\(--sub\)/.test(css), '.soon 은 차분한 회색(비활성 안내 — 버튼처럼 보이지 않게)');
  ok(/\.badge\{[^}]*position:absolute/.test(css) && /\.badge\{[^}]*border:1px solid var\(--accent\)/.test(css) && /\.badge\{[^}]*color:var\(--accent\)/.test(css), '[광고/제휴] 배지 .badge — 썸네일 위 절대 위치 + 포인트 컬러 테두리');
  ok(/\.thumb\{[^}]*position:relative/.test(css), '.thumb position:relative (배지 기준)');
  ok(/\.card\.is-target\{[^}]*outline:2px solid var\(--accent\)/.test(css), '딥링크 강조 .card.is-target outline');
  ok(/\.card\{[^}]*scroll-margin-top/.test(css), '딥링크 스크롤 여백 scroll-margin-top');
  ok(/\.sect-head h2\{/.test(css) && /#sec-affiliate:not\(\[hidden\]\)~#sec-myohan\{/.test(css), '묶음 제목·구분선(제휴 묶음이 보일 때만 묘한살림 위 구분선)');
  ok(/\.ch\{[^}]*min-height:44px/.test(css), '.ch 채널 링크 min-height 44px');
  ok(/--bg:#FFFFFF/.test(css) && /--line:#ECECEC/.test(css) && /--text:#111111/.test(css), '화이트 배경 · #ECECEC 보더 · #111 텍스트');
  ok(/\.disc\{[^}]*background:var\(--bg-soft\)/.test(css) && /--bg-soft:#F5F5F5/.test(css), "대가성 배너 연한 중립 배경 #F5F5F5");
  ok(/\.disc\{[^}]*font-size:12px/.test(css), '대가성 배너 12px 차분한 글자');
  ok(!/prefers-color-scheme:\s*dark/.test(css), '다크 모드 자동 없음 — 화이트 고정(color-scheme light)');
  ok(!/box-shadow|linear-gradient|radial-gradient/i.test(css), '그림자·그라데이션 없음(과한 장식 금지)');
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
  for (const k of ['shop/shop-links.json', 'shop.links/v1', 'pending_link', 'planned', 'privacy-guard', 'noindex', '44px', '단점 먼저', '곧 만나볼 수 있어요', 'visibleItems', 'aspect-ratio', 'link.coupang.com', '쿠팡 파트너스', 'AF6983630', '변동 가능', 'product-contracts.json', 'myohan.product_link_contract/v1', 'myohan.product_link_contracts/v1', 'affiliate_coupang', 'myohan_domestic', 'shop_hub', 'displayLabel', '곧 오픈 (1월 중순)', '[광고/제휴]', 'catalogFromContracts', 'catalogFromLinks', 'applyDeepLink', 'is-target', 'disclosureRequired'])
    ok(doc.includes(k), `docs/rules/shop.md 에 ${k}`);

  const claudeDoc = read('CLAUDE.md');
  ok(claudeDoc.includes('묘한살림 직판 동시 노출(`shop/`)') && claudeDoc.includes('`docs/rules/shop.md`'), 'CLAUDE.md 문서 표에 shop 행');
  ok(/\[\s*'\/shop\/',\s*'shop\/index\.html'\s*\]/.test(read('tests/seo.test.js')), "seo.test.js NOINDEX_PAGES 에 /shop/");
  ok(/order\.push\('shop'\)/.test(read('tests/run-all.js')), "run-all.js 가 shop 시험을 돌린다");
  ok(!/shop/i.test(read('404.html')), '404.html 에 /shop/ 링크 없음(개인·채널 페이지 노출 금지)');
  ok(!/\/shop\//.test(read('sitemap.xml')), 'sitemap.xml 에 /shop/ 없음(noindex·검색 비노출)');
}

console.log(`\n@daejeon_daily 상품 링크 허브 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
