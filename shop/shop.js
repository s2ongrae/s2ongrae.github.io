'use strict';

// 단점 먼저 말하는 살림 — /shop/ 상품 링크 허브 (+ 묘한살림 직판 예고)
// 데이터: shop/product-contracts.json (myohan.product_link_contracts/v1) 이 정본.
//        읽지 못하면 옛 shop/shop-links.json (shop.links/v1) 으로 fallback 한다.
// 규칙
//  - 쿠팡 제휴(affiliate_*) 카드: 실제로 열 수 있는 제휴 링크(status live + 쿠팡 주소)가 있을 때만 그린다.
//    카드에 [광고/제휴] 배지를 붙이고, 대가성 고지(disclosureRequired)를 함께 보여 준다.
//  - 묘한살림 직판(myohan_*) 카드: 개업·통신판매업 신고 전(status !== live)에는 구매 링크 없이
//    '곧 오픈 (1월 중순)' 라벨의 비활성 카드로만 보여 준다(가짜 구매 링크 금지, 가격 숫자도 내보이지 않는다).
//  - 보여 줄 카드가 0장이면 '곧 만나볼 수 있어요' 빈 화면만 보여 준다.
//  - /shop/#<slug> 해시로 해당 카드로 스크롤하고 강조한다.

var COUPANG_LINK = /^https:\/\/(?:link\.coupang\.com|www\.coupang\.com|m\.coupang\.com)\//;
var NAVER_ME_LINK = /^https:\/\/naver\.me\/[A-Za-z0-9]+$/;
var HTTPS_LINK = /^https:\/\/[^\s"'<>]+$/;
var IMAGE_SRC = /^(?:https:\/\/|\/(?!\/)|\.\/)/;
var AD_BADGE = '[광고/제휴]';
var SOON_LABEL = '곧 오픈 (1월 중순)';

/** 파트너스 링크로 열어도 되는 주소인지 — 쿠팡 주소만 */
function isCoupangLink(url) {
  return typeof url === 'string' && COUPANG_LINK.test(url.trim());
}

/** 네이버 쇼핑커넥트 추적 링크인지 — naver.me 공식 링크만(파라미터 미부착) */
function isNaverMeLink(url) {
  return typeof url === 'string' && NAVER_ME_LINK.test(url.trim());
}

/** 우리가 소유한 판매 채널 링크로 열어도 되는 주소인지 — https 만 */
function isSafeOutbound(url) {
  return typeof url === 'string' && HTTPS_LINK.test(url.trim());
}

/** 제휴 프로그램별 허용 호스트 — 쿠팡 · 네이버 쇼핑커넥트만 */
function affiliateLinkOk(sourceType, url) {
  if (sourceType === 'affiliate_naver_shopping_connect') return isNaverMeLink(url);
  if (sourceType === 'affiliate_coupang' || !sourceType) return isCoupangLink(url);
  return false;
}

/** 썸네일로 써도 되는 주소인지 — https 또는 같은 사이트 상대 경로만 */
function isSafeImage(src) {
  return typeof src === 'string' && IMAGE_SRC.test(src.trim());
}

/** 옛 shop-links.json 항목 상태 — live = 링크 열림 · planned = 1월 예정 · pending = 링크 준비 중 */
function linkState(item) {
  if (!item) return 'pending';
  if (item.status === 'planned') return 'planned';
  if (item.status === 'live' && isCoupangLink(item.url)) return 'live';
  return 'pending';
}

/** 옛 shop-links.json 에서 화면에 보여 줄 상품 — 실제 유효한 쿠팡 링크가 있는 상품만 */
function visibleItems(data) {
  var items = data && Array.isArray(data.items) ? data.items : [];
  return items.filter(function (it) { return linkState(it) === 'live'; });
}

function formatNumber(n) {
  if (typeof n !== 'number' || !isFinite(n)) return '';
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 14900 -> '14,900원' · 값이 없으면 빈 글자(숫자를 지어내지 않는다) */
function formatPrice(price) {
  if (typeof price !== 'number' || !isFinite(price) || price <= 0) return '';
  return formatNumber(price) + '원';
}

function el(doc, tag, className, text) {
  var node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null && text !== '') node.textContent = String(text);
  return node;
}

/** 실사진이 없을 때의 톤 다운 미니멀 플레이스홀더(쇼핑백 라인 아이콘) */
function buildPlaceholder(doc) {
  var ph = el(doc, 'div', 'thumb-ph');
  ph.setAttribute('aria-hidden', 'true');
  if (typeof doc.createElementNS !== 'function') return ph;
  var ns = 'http://www.w3.org/2000/svg';
  var svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('width', '34');
  svg.setAttribute('height', '34');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.1');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  var bag = doc.createElementNS(ns, 'path');
  bag.setAttribute('d', 'M5.5 8h13l-1 11.5h-11L5.5 8Z');
  svg.appendChild(bag);
  var handle = doc.createElementNS(ns, 'path');
  handle.setAttribute('d', 'M9 8a3 3 0 0 1 6 0');
  svg.appendChild(handle);
  ph.appendChild(svg);
  return ph;
}

function buildThumb(item, doc) {
  var thumb = el(doc, 'div', 'thumb');
  if (item && isSafeImage(item.image)) {
    var img = el(doc, 'img');
    img.setAttribute('src', item.image.trim());
    img.setAttribute('alt', String(item.title || ''));
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    thumb.appendChild(img);
  } else {
    thumb.appendChild(buildPlaceholder(doc));
  }
  return thumb;
}

function isAffiliateType(t) { return typeof t === 'string' && t.indexOf('affiliate_') === 0; }
function isMyohanType(t) { return typeof t === 'string' && t.indexOf('myohan_') === 0; }

/** 계약 원장(myohan.product_link_contracts/v1) → 화면용 카탈로그 { affiliate[], myohan[] } */
function catalogFromContracts(doc) {
  var products = doc && Array.isArray(doc.products) ? doc.products : [];
  var affiliate = [], myohan = [];
  products.forEach(function (p) {
    if (!p || typeof p !== 'object') return;
    var slug = (p.tracking && p.tracking.slug) || p.productId || '';
    if (!slug) return;
    var channels = p.channels && typeof p.channels === 'object' ? p.channels : {};
    var title = typeof p.title === 'string' ? p.title : '';
    if (isAffiliateType(p.sourceType)) {
      var ch = channels.shop_hub || channels[Object.keys(channels)[0]] || {};
      var url = typeof ch.partnerUrl === 'string' ? ch.partnerUrl.trim() : '';
      affiliate.push({
        kind: 'affiliate',
        slug: slug,
        productId: p.productId || '',
        sourceType: p.sourceType,
        title: title,
        price: typeof ch.priceKrw === 'number' ? ch.priceKrw : null,
        url: url,
        status: ch.status || 'draft',
        live: ch.status === 'live' && affiliateLinkOk(p.sourceType, url),
        disclosureRequired: ch.disclosureRequired !== false,
        disclosure: (p.compliance && typeof p.compliance.disclosure === 'string') ? p.compliance.disclosure : '',
        image: p.image
      });
    } else if (isMyohanType(p.sourceType)) {
      var liveCh = null, firstCh = null;
      Object.keys(channels).forEach(function (k) {
        var c = channels[k];
        if (!c) return;
        if (!firstCh) firstCh = c;
        if (!liveCh && c.status === 'live' && isSafeOutbound(c.url)) liveCh = c;
      });
      var useCh = liveCh || firstCh || {};
      var live = !!liveCh;
      myohan.push({
        kind: 'myohan',
        slug: slug,
        productId: p.productId || '',
        sourceType: p.sourceType,
        title: title,
        price: live && typeof useCh.priceKrw === 'number' ? useCh.priceKrw : null,
        url: live ? String(useCh.url).trim() : '',
        status: useCh.status || 'draft',
        live: live,
        displayLabel: typeof p.displayLabel === 'string' && p.displayLabel ? p.displayLabel : SOON_LABEL,
        image: p.image
      });
    }
  });
  return { source: 'contracts', updatedAt: doc && doc.updatedAt ? doc.updatedAt : '', affiliate: affiliate, myohan: myohan };
}

/** 옛 shop-links.json → 카탈로그 (계약 파일을 못 읽었을 때의 fallback). 제휴 live 카드만 만든다. */
function catalogFromLinks(data) {
  var items = data && Array.isArray(data.items) ? data.items : [];
  var affiliate = items.filter(function (it) { return linkState(it) === 'live'; }).map(function (it) {
    return {
      kind: 'affiliate', slug: it.id, productId: '', sourceType: 'affiliate_coupang',
      title: typeof it.title === 'string' ? it.title : '', price: typeof it.price === 'number' ? it.price : null,
      url: String(it.url).trim(), status: 'live', live: true,
      disclosureRequired: true, disclosure: data && data.disclosure ? data.disclosure : '', image: it.image
    };
  });
  return {
    source: 'links', updatedAt: data && data.updatedAt ? data.updatedAt : '',
    fallbackDisclosure: data && data.disclosure ? data.disclosure : '',
    affiliate: affiliate, myohan: []
  };
}

/** 쿠팡 제휴 카드 — 실제 유효한 제휴 링크가 있을 때만 그린다. [광고/제휴] 배지 + sponsored rel. */
function buildAffiliateCard(item, doc) {
  if (!item || !item.live) return null;
  var sourceType = item.sourceType || 'affiliate_coupang';
  var url = typeof item.url === 'string' ? item.url.trim() : '';
  if (!affiliateLinkOk(sourceType, url)) return null;

  var card = el(doc, 'article', 'card card-affiliate');
  if (item.slug) { card.setAttribute('data-slug', item.slug); card.setAttribute('id', 'card-' + item.slug); }
  var thumb = buildThumb(item, doc);
  if (item.disclosureRequired !== false) {
    var badge = el(doc, 'span', 'badge', AD_BADGE);
    badge.setAttribute('aria-label', '광고 제휴 링크');
    thumb.appendChild(badge);
  }
  card.appendChild(thumb);

  var body = el(doc, 'div', 'card-body');
  var titleText = String(item.title || '');
  var title = el(doc, 'h3', 'title', titleText);
  if (titleText) title.setAttribute('title', titleText);
  body.appendChild(title);

  var price = formatPrice(item.price);
  if (price) body.appendChild(el(doc, 'p', 'price', price));

  var a = el(doc, 'a', 'cta', '보러가기 →');
  a.setAttribute('href', url);
  a.setAttribute('target', '_blank');
  a.setAttribute('rel', 'sponsored noopener noreferrer');
  a.setAttribute('aria-label', (titleText ? titleText + ' ' : '') + '보러가기');
  body.appendChild(a);

  card.appendChild(body);
  return card;
}

/** 묘한살림 직판 카드 — 신고 전(status !== live)에는 구매 링크 없이 '곧 오픈 (1월 중순)' 라벨만 단다. */
function buildMyohanCard(item, doc) {
  if (!item) return null;
  var live = !!item.live && isSafeOutbound(item.url);
  var card = el(doc, 'article', live ? 'card card-myohan' : 'card card-myohan card-soon');
  if (item.slug) { card.setAttribute('data-slug', item.slug); card.setAttribute('id', 'card-' + item.slug); }
  card.appendChild(buildThumb(item, doc));

  var body = el(doc, 'div', 'card-body');
  var titleText = String(item.title || '');
  var title = el(doc, 'h3', 'title', titleText);
  if (titleText) title.setAttribute('title', titleText);
  body.appendChild(title);

  if (live) {
    var price = formatPrice(item.price);
    if (price) body.appendChild(el(doc, 'p', 'price', price));
    var a = el(doc, 'a', 'cta', '보러가기 →');
    a.setAttribute('href', String(item.url).trim());
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
    a.setAttribute('aria-label', (titleText ? titleText + ' ' : '') + '보러가기');
    body.appendChild(a);
  } else {
    var soon = el(doc, 'span', 'soon', item.displayLabel || SOON_LABEL);
    soon.setAttribute('role', 'status');
    body.appendChild(soon);
  }

  card.appendChild(body);
  return card;
}

/** 카드 하나 — 종류(kind)에 따라 제휴/묘한살림 카드로 나눈다 */
function buildCard(item, doc) {
  if (item && item.kind === 'myohan') return buildMyohanCard(item, doc);
  return buildAffiliateCard(item, doc);
}

function clear(node) {
  if (!node) return;
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** 카탈로그를 두 묶음(쿠팡 제휴 · 묘한살림 직판)으로 그린다. 그린 카드 수를 돌려준다. */
function renderCatalog(cat, doc, roots) {
  var affRoot = roots && roots.affiliate ? roots.affiliate : null;
  var myRoot = roots && roots.myohan ? roots.myohan : null;
  clear(affRoot);
  clear(myRoot);
  var shownAff = 0, shownMy = 0;
  var aff = (cat && cat.affiliate) || [];
  var my = (cat && cat.myohan) || [];
  aff.forEach(function (it) {
    var card = buildAffiliateCard(it, doc);
    if (card && affRoot) { affRoot.appendChild(card); shownAff++; }
  });
  my.forEach(function (it) {
    var card = buildMyohanCard(it, doc);
    if (card && myRoot) { myRoot.appendChild(card); shownMy++; }
  });
  var byId = function (id) { return doc && typeof doc.getElementById === 'function' ? doc.getElementById(id) : null; };
  var secAff = byId('sec-affiliate'), secMy = byId('sec-myohan');
  if (secAff) secAff.hidden = shownAff === 0;
  if (secMy) secMy.hidden = shownMy === 0;
  var catalogBox = byId('catalog');
  var empty = byId('empty');
  var total = shownAff + shownMy;
  if (catalogBox) catalogBox.hidden = total === 0;
  if (empty) empty.hidden = total > 0;
  // 대가성 고지 배너(.disc)는 쿠팡 제휴 카드가 실제로 1장 이상 그려졌을 때만 보여 준다.
  var disc = byId('disc') || (doc && typeof doc.querySelector === 'function' ? doc.querySelector('.disc') : null);
  if (disc) disc.hidden = shownAff === 0;
  return { affiliate: shownAff, myohan: shownMy, total: total };
}

/** '#ep11-lkouy-ym06' → 'ep11-lkouy-ym06' */
function slugFromHash(hash) {
  var h = typeof hash === 'string' ? hash : '';
  h = h.replace(/^#/, '');
  try { h = decodeURIComponent(h); } catch (e) { /* 잘못된 인코딩은 그대로 */ }
  return h.trim();
}

/** 해시 딥링크 — 해당 카드로 스크롤하고 강조(.is-target). 카드를 못 찾으면 null. */
function applyDeepLink(doc, hash) {
  var slug = slugFromHash(hash);
  if (!slug || !doc || typeof doc.getElementById !== 'function') return null;
  if (typeof doc.querySelectorAll === 'function') {
    var marked = doc.querySelectorAll('.is-target') || [];
    for (var i = 0; i < marked.length; i++) {
      if (marked[i].classList && typeof marked[i].classList.remove === 'function') marked[i].classList.remove('is-target');
    }
  }
  var card = doc.getElementById('card-' + slug);
  if (!card) return null;
  if (typeof card.scrollIntoView === 'function') {
    try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { card.scrollIntoView(); }
  }
  if (card.classList && typeof card.classList.add === 'function') card.classList.add('is-target');
  return card;
}

function start() {
  var doc = document;
  var catalogBox = doc.getElementById('catalog');
  var loading = doc.getElementById('loading');
  var error = doc.getElementById('error');
  var empty = doc.getElementById('empty');
  var cardsAff = doc.getElementById('cards-affiliate');
  var cardsMy = doc.getElementById('cards-myohan');
  if (!catalogBox || !cardsAff || !cardsMy) return;

  function fail() {
    if (loading) loading.hidden = true;
    if (empty) empty.hidden = true;
    if (catalogBox) catalogBox.hidden = true;
    var disc = doc.getElementById('disc');
    if (disc) disc.hidden = true;
    if (error) {
      error.textContent = '상품 정보를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.';
      error.hidden = false;
    }
  }
  function fetchJson(name) {
    return fetch(name, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }
  if (typeof fetch !== 'function') { fail(); return; }

  fetchJson('product-contracts.json')
    .then(function (contracts) { return catalogFromContracts(contracts); })
    .catch(function () {
      // 계약 원장을 못 읽으면 옛 shop-links.json 으로 내려간다(제휴 live 카드만)
      return fetchJson('shop-links.json').then(function (links) { return catalogFromLinks(links); });
    })
    .then(function (cat) {
      renderCatalog(cat, doc, { affiliate: cardsAff, myohan: cardsMy });
      if (loading) loading.hidden = true;
      if (cat.source === 'links' && cat.fallbackDisclosure) {
        var disc = doc.getElementById('disc') || (doc.querySelector ? doc.querySelector('.disc') : null);
        if (disc) disc.textContent = cat.fallbackDisclosure;
      }
      applyDeepLink(doc, typeof location !== 'undefined' ? location.hash : '');
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('hashchange', function () {
          applyDeepLink(doc, typeof location !== 'undefined' ? location.hash : '');
        });
      }
    })
    .catch(fail);
}

if (typeof module === 'object' && module.exports) {
  module.exports = {
    AD_BADGE: AD_BADGE,
    SOON_LABEL: SOON_LABEL,
    isCoupangLink: isCoupangLink,
    isNaverMeLink: isNaverMeLink,
    isSafeOutbound: isSafeOutbound,
    affiliateLinkOk: affiliateLinkOk,
    isSafeImage: isSafeImage,
    linkState: linkState,
    visibleItems: visibleItems,
    formatNumber: formatNumber,
    formatPrice: formatPrice,
    buildPlaceholder: buildPlaceholder,
    buildThumb: buildThumb,
    catalogFromContracts: catalogFromContracts,
    catalogFromLinks: catalogFromLinks,
    buildAffiliateCard: buildAffiliateCard,
    buildMyohanCard: buildMyohanCard,
    buildCard: buildCard,
    renderCatalog: renderCatalog,
    slugFromHash: slugFromHash,
    applyDeepLink: applyDeepLink,
  };
}
if (typeof document !== 'undefined') start();
