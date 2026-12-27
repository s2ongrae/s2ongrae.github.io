/* 통합 5탭 셸 — 초경량 공통 네비게이션 (2026-12-27, 프로토타입)
   쓰는 법: 페이지에 <link rel="stylesheet" href="/shell/shell.css"> 와
            <script src="/shell/shell.js" defer></script> 두 줄만 넣는다.
   · 5탭: 포털(/) · 비서실(/room/) · 콘텐츠(/content-hub/) · 스토어(/smartstore/) · 가계부(외부)
   · 가계부는 다른 origin(Cloudflare Workers) — 진입점만 통일하고 데이터·인증은 완전 분리(새 탭, noopener noreferrer).
   · 판매자 어드민(admin.plannerbook.kr)은 5탭에 넣지 않는다 — 셸 페이지의 분리 링크에서만 연다. */
(function () {
  'use strict';
  var TABS = [
    { id: 'portal', label: '포털', icon: '🏠', href: '/' },
    { id: 'room', label: '비서실', icon: '💬', href: '/room/' },
    { id: 'content', label: '콘텐츠', icon: '🎬', href: '/content-hub/' },
    { id: 'store', label: '스토어', icon: '🛍️', href: '/smartstore/' },
    { id: 'gaegyebu', label: '가계부', icon: '📒', href: 'https://gaegyebu.s2ongrae.workers.dev/', ext: true }
  ];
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
      b.textContent = t.icon;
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
