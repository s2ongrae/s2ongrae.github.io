/* 통합 5탭 셸 — 초경량 Service Worker (2026-12-27, 프로토타입 · 버전은 배포 때 올린다)
   · 하는 일: 아래 SHELL_ASSETS(정적 셸 파일)만 네트워크 우선(no-store)으로 받아 캐시에 두고, 오프라인일 때 캐시로 대신 연다.
   · 절대 건드리지 않는다: Apps Script API, 가계부(gaegyebu.s2ongrae.workers.dev) 데이터·인증, /room/·/content-hub/·/smartstore/·
     /prediag/·/board/·/status/ 등 셸이 아닌 모든 경로, 다른 origin, POST 등 GET 이 아닌 요청.
     (허용 목록에 없는 요청은 respondWith 를 하지 않으므로 브라우저 기본 네트워크 그대로다 — 지연 0.)
   · /room/ 은 자기 SW(scope /room/, 캐시 room-*)가 맡는다 — 이 SW 는 /room/ 요청을 손대지 않고 room-* 캐시도 지우지 않는다. */
const SHELL_VER = 'pwa-shell-v1';
const SHELL_ASSETS = [
  '/shell/', '/shell/index.html', '/shell/shell.css', '/shell/shell.js',
  '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'
];
const SHELL_SET = new Set(SHELL_ASSETS);
const OFFLINE = '/shell/index.html';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL_VER).then((c) => Promise.all(
    SHELL_ASSETS.map((u) => c.add(u).catch(() => {}))
  )).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k.indexOf('pwa-shell-') === 0 && k !== SHELL_VER).map((k) => caches.delete(k))
  )));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;                                   // 쓰기(POST)는 통과
  if (req.headers.has('authorization')) return;                       // 인증 요청은 절대 캐시하지 않음
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                    // 가계부·Apps Script·글꼴 CDN 등 바깥은 손대지 않음
  if (!SHELL_SET.has(url.pathname)) return;                           // 정적 셸 허용 목록만 (/room/ 등은 여기 없음)
  e.respondWith((async () => {
    const cache = await caches.open(SHELL_VER);
    try {
      // GitHub Pages 는 10분 캐시한다 — 화면이 예전 것에 붙잡히지 않게 항상 네트워크에서 새로 받는다
      const res = await fetch(req, { cache: 'no-store' });
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    } catch (_) {
      const hit = (await cache.match(req)) || (req.mode === 'navigate' ? await cache.match(OFFLINE) : null);
      if (hit) return hit;
      throw _;
    }
  })());
});
