'use strict';

// @daejeon_daily 상품 링크 허브 — shop/shop-links.json 을 읽어 상품 카드를 그린다.
// 규칙: 실제 파트너스 링크(쿠팡 주소)가 있는 live 상품만 화면에 보여 준다.
//       링크가 없거나(pending_link) 1월 예정(planned)인 상품은 화면에서 숨긴다(데이터는 그대로 둔다).
//       보여 줄 상품이 0개면 '곧 만나볼 수 있어요' 빈 화면만 보여 준다.
//       링크를 열 때는 쿠팡 주소(link.coupang.com·coupang.com)일 때만 연다.

var COUPANG_LINK = /^https:\/\/(?:link\.coupang\.com|www\.coupang\.com|m\.coupang\.com)\//;
var IMAGE_SRC = /^(?:https:\/\/|\/(?!\/)|\.\/)/;

/** 파트너스 링크로 열어도 되는 주소인지 — 쿠팡 주소만 */
function isCoupangLink(url) {
  return typeof url === 'string' && COUPANG_LINK.test(url.trim());
}

/** 썸네일로 써도 되는 주소인지 — https 또는 같은 사이트 상대 경로만 */
function isSafeImage(src) {
  return typeof src === 'string' && IMAGE_SRC.test(src.trim());
}

/** live = 링크 열림 · planned = 1월 예정 슬롯 · pending = 링크 준비 중 */
function linkState(item) {
  if (!item) return 'pending';
  if (item.status === 'planned') return 'planned';
  if (item.status === 'live' && isCoupangLink(item.url)) return 'live';
  return 'pending';
}

/** 화면에 보여 줄 상품 — 실제 유효한 쿠팡 링크가 있는 상품만. 미발급·1월 예정은 숨긴다. */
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

/** live 상품 카드 한 장. live 가 아니면 그리지 않는다(null). */
function buildCard(item, doc) {
  if (linkState(item) !== 'live') return null;
  var card = el(doc, 'article', 'card');
  card.appendChild(buildThumb(item, doc));

  var body = el(doc, 'div', 'card-body');
  var titleText = String(item.title || '');
  var title = el(doc, 'h3', 'title', titleText);
  if (titleText) title.setAttribute('title', titleText);
  body.appendChild(title);

  var price = formatPrice(item.price);
  if (price) body.appendChild(el(doc, 'p', 'price', price));

  var a = el(doc, 'a', 'cta', '보러가기 →');
  a.setAttribute('href', String(item.url).trim());
  a.setAttribute('target', '_blank');
  a.setAttribute('rel', 'sponsored noopener noreferrer');
  a.setAttribute('aria-label', (titleText ? titleText + ' ' : '') + '보러가기');
  body.appendChild(a);

  card.appendChild(body);
  return card;
}

/** 데이터를 화면에 그린다. 그린 카드 수를 돌려준다. 0개면 빈 화면을 보여 준다. */
function renderAll(data, doc, root) {
  while (root.firstChild) root.removeChild(root.firstChild);
  var live = visibleItems(data);
  var empty = doc.getElementById ? doc.getElementById('empty') : null;
  var shown = 0;
  if (!live.length) {
    root.hidden = true;
    if (empty) empty.hidden = false;
  } else {
    if (empty) empty.hidden = true;
    root.hidden = false;
    live.forEach(function (it) {
      var card = buildCard(it, doc);
      if (card) { root.appendChild(card); shown++; }
    });
  }
  var notice = doc.getElementById ? doc.getElementById('price-notice') : null;
  if (notice && data && data.priceNotice) notice.textContent = data.priceNotice;
  var disc = doc.querySelector ? doc.querySelector('.disc') : null;
  if (disc && data && data.disclosure) disc.textContent = data.disclosure;
  return shown;
}

function start() {
  var doc = document;
  var root = doc.getElementById('cards');
  var loading = doc.getElementById('loading');
  var error = doc.getElementById('error');
  var empty = doc.getElementById('empty');
  if (!root) return;
  function fail() {
    if (loading) loading.hidden = true;
    if (empty) empty.hidden = true;
    if (error) {
      error.textContent = '상품 정보를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.';
      error.hidden = false;
    }
  }
  if (typeof fetch !== 'function') { fail(); return; }
  fetch('shop-links.json', { cache: 'no-cache' })
    .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
    .then(function (data) { renderAll(data, doc, root); if (loading) loading.hidden = true; })
    .catch(fail);
}

if (typeof module === 'object' && module.exports) {
  module.exports = {
    isCoupangLink: isCoupangLink,
    isSafeImage: isSafeImage,
    linkState: linkState,
    visibleItems: visibleItems,
    formatNumber: formatNumber,
    formatPrice: formatPrice,
    buildPlaceholder: buildPlaceholder,
    buildThumb: buildThumb,
    buildCard: buildCard,
    renderAll: renderAll,
  };
}
if (typeof document !== 'undefined') start();
