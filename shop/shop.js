'use strict';

// @daejeon_daily 상품 링크 허브 — shop/shop-links.json 을 읽어 상품 카드를 그린다.
// 규칙: 파트너스 링크가 비어 있으면(full url 없음) 링크를 만들지 않고 '링크 준비 중'으로 보여 준다.
//       링크를 열 때는 쿠팡 주소(link.coupang.com·coupang.com)일 때만 연다.

var COUPANG_LINK = /^https:\/\/(?:link\.coupang\.com|www\.coupang\.com|m\.coupang\.com)\//;

/** 파트너스 링크로 열어도 되는 주소인지 — 쿠팡 주소만 */
function isCoupangLink(url) {
  return typeof url === 'string' && COUPANG_LINK.test(url.trim());
}

/** live = 링크 열림 · planned = 1월 예정 슬롯 · pending = 링크 준비 중 */
function linkState(item) {
  if (!item) return 'pending';
  if (item.status === 'planned') return 'planned';
  if (item.status === 'live' && isCoupangLink(item.url)) return 'live';
  return 'pending';
}

/** 버튼 글자 — 링크가 없으면 절대 '쿠팡에서 보기'가 되지 않는다 */
function linkText(item) {
  var state = linkState(item);
  if (state === 'live') return item && item.linkLabel ? String(item.linkLabel) : '쿠팡에서 보기';
  if (state === 'planned') return '1월 예정 · 링크 준비 중';
  return '링크 준비 중';
}

/** 버튼 아래 한 줄 안내 */
function linkNote(item) {
  var state = linkState(item);
  if (state === 'live') return '쿠팡 파트너스 링크';
  if (state === 'planned') return '1월에 이 자리에서 열립니다';
  return '곧 이 자리에서 열립니다';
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

function formatCount(n) {
  if (typeof n !== 'number' || !isFinite(n) || n <= 0) return '';
  return formatNumber(n);
}

/** '4.5점 · 리뷰 7,800' — 없는 값은 빼고 보여 준다 */
function reviewsText(item) {
  var parts = [];
  if (item && typeof item.rating === 'number' && isFinite(item.rating)) parts.push(item.rating + '점');
  var count = formatCount(item && item.reviews);
  if (count) parts.push('리뷰 ' + count);
  return parts.join(' · ');
}

function el(doc, tag, className, text) {
  var node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null && text !== '') node.textContent = String(text);
  return node;
}

function buildBlock(doc, className, heading, lines) {
  if (!Array.isArray(lines) || !lines.length) return null;
  var box = el(doc, 'div', 'block ' + className);
  box.appendChild(el(doc, 'h4', '', heading));
  var ul = el(doc, 'ul');
  lines.forEach(function (line) { ul.appendChild(el(doc, 'li', '', line)); });
  box.appendChild(ul);
  return box;
}

function buildCard(item, doc) {
  var state = linkState(item);
  var card = el(doc, 'article', 'card');
  card.setAttribute('aria-label', [item.episode, item.title].filter(Boolean).join(' '));

  var chips = el(doc, 'div', 'chips');
  if (item.episode) chips.appendChild(el(doc, 'span', 'chip ep', item.episode));
  if (item.category) chips.appendChild(el(doc, 'span', 'chip', item.category));
  if (state === 'planned') chips.appendChild(el(doc, 'span', 'chip plan', '1월 예정'));
  card.appendChild(chips);

  var head = el(doc, 'h3', 'title');
  var brand = [item.brand, item.model].filter(Boolean).join(' ');
  if (brand) {
    head.appendChild(el(doc, 'span', 'brand', brand));
    // .brand 는 display:block 이라 화면은 줄바꿈 그대로 — 읽기(textContent)에서만 제목과 한 칸 띄운다
    head.appendChild(doc.createTextNode(' '));
  }
  head.appendChild(doc.createTextNode(String(item.title || '')));
  card.appendChild(head);

  if (item.tagline) card.appendChild(el(doc, 'p', 'tagline', item.tagline));

  var price = formatPrice(item.price);
  if (price) {
    var row = el(doc, 'div', 'price-row');
    row.appendChild(el(doc, 'span', 'price', price));
    if (item.priceCheckedOn) row.appendChild(el(doc, 'span', 'checked', item.priceCheckedOn + ' 확인'));
    card.appendChild(row);
    if (item.priceNote) card.appendChild(el(doc, 'p', 'note', item.priceNote));
  }

  var meta = el(doc, 'div', 'meta');
  if (item.shipping) meta.appendChild(el(doc, 'span', '', item.shipping));
  var rev = reviewsText(item);
  if (rev) meta.appendChild(el(doc, 'span', '', rev));
  if (meta.childNodes.length) card.appendChild(meta);
  if (item.reviewsNote) card.appendChild(el(doc, 'p', 'note', item.reviewsNote));

  if (item.why) card.appendChild(el(doc, 'p', 'why', '1월에 소개하는 이유 · ' + item.why));

  var cons = buildBlock(doc, 'cons', '단점 먼저', item.cons);
  if (cons) card.appendChild(cons);
  var points = buildBlock(doc, 'points', '체크포인트', item.points);
  if (points) card.appendChild(points);
  if (item.tip) card.appendChild(el(doc, 'p', 'note', item.tip));

  var ctaRow = el(doc, 'div', 'cta-row');
  if (state === 'live') {
    var a = el(doc, 'a', 'cta', linkText(item));
    a.setAttribute('href', item.url.trim());
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'sponsored noopener noreferrer');
    ctaRow.appendChild(a);
  } else {
    var off = el(doc, 'span', 'cta is-off', linkText(item));
    off.setAttribute('aria-disabled', 'true');
    ctaRow.appendChild(off);
  }
  ctaRow.appendChild(el(doc, 'span', 'cta-note', linkNote(item)));
  card.appendChild(ctaRow);
  return card;
}

/** 데이터를 화면에 그린다. 그린 카드 수를 돌려준다. */
function renderAll(data, doc, root) {
  while (root.firstChild) root.removeChild(root.firstChild);
  var items = Array.isArray(data.items) ? data.items : [];
  var sections = Array.isArray(data.sections) && data.sections.length ? data.sections : [{ id: '', title: '상품' }];
  var shown = 0;
  sections.forEach(function (sec) {
    var list = items.filter(function (it) { return String(it.section || '') === String(sec.id || ''); });
    if (!list.length) return;
    var group = el(doc, 'section', 'group');
    group.setAttribute('aria-label', sec.title);
    group.appendChild(el(doc, 'h2', '', sec.title));
    var cards = el(doc, 'div', 'cards');
    list.forEach(function (it) { cards.appendChild(buildCard(it, doc)); shown++; });
    group.appendChild(cards);
    root.appendChild(group);
  });
  var notice = doc.getElementById('price-notice');
  if (notice && data.priceNotice) notice.textContent = data.priceNotice;
  var disc = doc.querySelector('.disc');
  if (disc && data.disclosure) disc.textContent = data.disclosure;
  return shown;
}

function start() {
  var doc = document;
  var root = doc.getElementById('cards');
  var loading = doc.getElementById('loading');
  var error = doc.getElementById('error');
  if (!root) return;
  function fail() {
    if (loading) loading.hidden = true;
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
    linkState: linkState,
    linkText: linkText,
    linkNote: linkNote,
    formatNumber: formatNumber,
    formatPrice: formatPrice,
    formatCount: formatCount,
    reviewsText: reviewsText,
    buildCard: buildCard,
  };
}
if (typeof document !== 'undefined') start();
