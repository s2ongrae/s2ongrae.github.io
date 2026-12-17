/* 김성래 포트폴리오 — 화면 테마 바꾸기와 지금 읽는 자리 표시. 그 밖의 동작은 넣지 않는다. */
(function () {
  'use strict';

  var root = document.documentElement;
  var button = document.getElementById('theme');
  var colorMeta = document.getElementById('themeColor');
  var LABEL = { light: '화면을 어둡게 바꾸기', dark: '화면을 밝게 바꾸기' };
  var COLOR = { light: '#FAF9F6', dark: '#111318' };

  function current() { return root.dataset.theme === 'dark' ? 'dark' : 'light'; }

  function paint() {
    var now = current();
    if (colorMeta) colorMeta.setAttribute('content', COLOR[now]);
    if (button) {
      button.setAttribute('aria-label', LABEL[now]);
      button.setAttribute('title', LABEL[now]);
      button.setAttribute('aria-pressed', now === 'dark' ? 'true' : 'false');
    }
  }

  function remember() {
    try { localStorage.setItem('portfolio-theme', current()); } catch (e) { /* 저장 못 해도 이번 화면은 바뀐다 */ }
  }

  paint();

  if (button) {
    button.addEventListener('click', function () {
      root.dataset.theme = current() === 'dark' ? 'light' : 'dark';
      paint();
      remember();
    });
  }

  // 저장해 둔 선택이 없을 때만 기기 설정을 따라간다.
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var follow = function (e) {
      var saved = null;
      try { saved = localStorage.getItem('portfolio-theme'); } catch (err) { /* 무시 */ }
      if (saved === 'dark' || saved === 'light') return;
      root.dataset.theme = e.matches ? 'dark' : 'light';
      paint();
    };
    if (mq.addEventListener) mq.addEventListener('change', follow);
    else if (mq.addListener) mq.addListener(follow);
  }

  // 지금 읽고 있는 마디를 위쪽 메뉴에 표시한다. (맨 위에서는 아무것도 표시하지 않는다)
  var links = [].slice.call(document.querySelectorAll('#nav a'));
  var sections = links.map(function (a) {
    var id = a.getAttribute('href');
    return id && id.charAt(0) === '#' ? document.querySelector(id) : null;
  }).filter(Boolean);

  var mark = function (id) {
    links.forEach(function (a) {
      if (id && a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  };

  if (sections.length) {
    var line = 0, waiting = false;
    var update = function () {
      waiting = false;
      var now = null;
      sections.forEach(function (s) { if (s.getBoundingClientRect().top <= line) now = s.id; });
      mark(now);
    };
    var queue = function () {
      line = window.innerHeight * 0.4;
      if (waiting) return;
      waiting = true;
      window.requestAnimationFrame(update);
    };
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue, { passive: true });
    queue();
  }
})();
