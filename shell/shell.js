/* 통합 5탭 셸 — 초경량 공통 네비게이션 (2026-12-27) · 아이콘은 16px 인라인 SVG(색 stroke) */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var TABS = [
    { id: 'portal', label: '포털', icon: 'M3 11l9-8 9 8M6 10v10h12V10M10 20v-5h4v5', href: '/' },
    { id: 'room', label: '비서실', icon: 'M4 5h16v11H9l-5 4V5z', href: '/room/' },
    { id: 'content', label: '콘텐츠', icon: 'M3 5h18v14H3zM10 9l5 3-5 3z', href: '/content-hub/' },
    { id: 'store', label: '스토어', icon: 'M5 8h14l-1 12H6L5 8zM9 8a3 3 0 0 1 6 0', href: '/smartstore/' },
    { id: 'gaegyebu', label: '가계부', icon: 'M5 4h14v16H5zM9 4v16', href: 'https://gaegyebu.s2ongrae.workers.dev/', ext: true }
  ];
  function icon(d) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    s.appendChild(p);
    return s;
  }
  function currentId(path) {
    if (path.indexOf('/room/') === 0) return 'room';
    if (path.indexOf('/content-hub/') === 0) return 'content';
    if (path.indexOf('/smartstore/') === 0) return 'store';
    if (path.indexOf('/shell/') === 0) return '';
    return 'portal';
  }
  function render() {
    if (document.querySelector('.pnav')) return;
    var nav = document.createElement('nav');
    nav.className = 'pnav';
    nav.setAttribute('aria-label', '통합 메뉴');
    var cur = currentId(location.pathname);
    TABS.forEach(function (t) {
      var a = document.createElement('a');
      a.href = t.href;
      a.setAttribute('data-tab', t.id);
      if (t.ext) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'ext';
        a.title = t.label + ' — 외부 앱(데이터·인증 분리)';
      }
      if (t.id === cur) a.setAttribute('aria-current', 'page');
      var b = document.createElement('b');
      b.setAttribute('aria-hidden', 'true');
      b.appendChild(icon(t.icon));
      a.appendChild(b);
      a.appendChild(document.createTextNode(t.label));
      nav.appendChild(a);
    });
    document.body.appendChild(nav);
    document.body.classList.add('has-pnav');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
