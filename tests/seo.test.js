// 검색 색인 안내(robots.txt · 404.html · sitemap.xml)와 noindex 메타 회귀 테스트
//  · 스펙 Q-20261219-140059-um4t: 검색 제외는 noindex 메타로, robots.txt 는 크롤 요청 안내용.
//  · noindex 페이지를 robots.txt 에서 Disallow 하면 크롤러가 noindex 메타를 못 읽는다 → 넣지 않는다.
//  · GitHub Pages 는 없는 모든 경로에 루트 404.html 을 표시한다(하위 경로에서도 상대경로가 깨지지 않게 절대경로).
//  · 2026-12-22: /content-hub/ 는 noindex(nofollow) 로 돌렸으므로 sitemap 에서 뺀다(다른 저장소 content-hub 의 index.html 메타).
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const headOf = (html) => (html.match(/<head>([\s\S]*?)<\/head>/i) || [, ''])[1];
const metaRobots = (html) => {
  const m = headOf(html).match(/<meta\s+name=["']robots["']\s+content=["']([^"']+)["']/i);
  return m ? m[1].trim().toLowerCase() : '';
};
const isNoindex = (html) => /\bnoindex\b/.test(metaRobots(html));

// noindex 를 붙인 비공개·개인 화면: URL 경로 → 파일
const NOINDEX_PAGES = [
  ['/', 'index.html'],
  ['/room/', 'room/index.html'],
  ['/room/post.html', 'room/post.html'],
  ['/prediag/', 'prediag/index.html'],
  ['/smartstore/', 'smartstore/index.html'],
  ['/board/', 'board/index.html'],
  ['/shell/', 'shell/index.html'],   // 2026-12-27 통합 5탭 셸 프로토타입(내부 화면 링크 모음)
  ['/watch/', 'watch/index.html'],   // 2026-12-27 갤럭시 워치 전용 대시보드(개인 화면)
  ['/skills/', 'skills/index.html'], // 2026-12-28 AI 학습·스킬 공유함(내부 화면)
  ['/shop/', 'shop/index.html'], // 2026-12-29 @daejeon_daily 상품 링크 허브(채널 프로필 전용, 검색 비노출)
];
// 공개 페이지만 sitemap 에 넣는다
const PUBLIC_PAGES = [
  'https://s2ongrae.github.io/portfolio/',
];
// 검색 비노출(noindex)로 돌린 다른 저장소 페이지 — sitemap 에 있으면 안 된다
const NOINDEX_EXTERNAL = ['https://s2ongrae.github.io/content-hub/'];

console.log('A) robots.txt — 크롤 안내, noindex 페이지는 Disallow 금지');
let robots = '';
{
  ok(exists('robots.txt'), '루트 robots.txt 가 있다');
  robots = exists('robots.txt') ? read('robots.txt') : '';
  const lines = robots.split(/\r?\n/).map(l => l.replace(/#.*$/, '').trim()).filter(Boolean);
  ok(lines.some(l => /^user-agent:\s*\*$/i.test(l)), 'User-agent: * 가 있다');
  ok(lines.some(l => /^allow:\s*\/\s*$/i.test(l)), 'Allow: / 가 있다');
  const disallows = lines.filter(l => /^disallow:/i.test(l)).map(l => l.replace(/^disallow:\s*/i, '').trim());
  ok(!disallows.includes('/'), 'Disallow: / 로 전체를 막지 않는다');
  // noindex 메타를 읽으려면 크롤러가 그 페이지를 요청할 수 있어야 한다
  for (const [urlPath] of NOINDEX_PAGES) {
    const blocked = disallows.some(d => d && (urlPath === d || (d !== '/' && urlPath.startsWith(d))));
    ok(!blocked, `noindex 페이지 ${urlPath} 는 robots.txt 가 막지 않는다`);
  }
  ok(disallows.includes('/gaegyebu/'), '비공개 옛 가계부 경로 Disallow: /gaegyebu/ 가 있다');
  ok(lines.some(l => /^sitemap:\s*https:\/\/s2ongrae\.github\.io\/sitemap\.xml$/i.test(l)), 'Sitemap: https://s2ongrae.github.io/sitemap.xml 이 있다');
}

console.log('B) 404.html — 한국어 한 장, noindex, 포털 절대경로 링크');
{
  ok(exists('404.html'), '루트 404.html 이 있다');
  const html = exists('404.html') ? read('404.html') : '';
  ok(/<html\s+lang="ko">/i.test(html), 'lang="ko"');
  ok(isNoindex(html), '<head> 에 robots noindex');
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ');
  ok(text.includes('페이지를 찾을 수 없습니다'), '본문에 "페이지를 찾을 수 없습니다"');
  ok(/<a\b[^>]*href="\/"[^>]*>/i.test(html), '포털(/) 로 가는 절대경로 링크가 있다');
  // 404 는 없는 하위 경로(/a/b/c)에도 표시되므로 상대경로 링크·리소스는 깨진다
  const refs = [...html.matchAll(/(?:href|src)="([^"]*)"/gi)].map(m => m[1]);
  ok(refs.length > 0, '링크·리소스 참조가 있다');
  for (const r of refs) ok(r.startsWith('/') || r.startsWith('https://'), `절대경로 링크만 있다: ${r}`);
  // 개인 재무·고객 화면 링크 노출 금지
  for (const w of ['gaegyebu', 'insurance-manager', 'content-hub', 'smartstore', 'prediag', 'board', 'room']) {
    ok(!html.includes(w), `개인·업무 화면 링크 없음: ${w}`);
  }
}

console.log('C) noindex 메타 — 비공개 화면은 막고, 공개 페이지는 열어 둔다');
{
  for (const [urlPath, file] of NOINDEX_PAGES) {
    ok(exists(file), `${file} 가 있다`);
    if (exists(file)) ok(isNoindex(read(file)), `${file} (${urlPath}) 에 robots noindex`);
  }
  // 포트폴리오는 공개 페이지 — noindex 가 아니고 canonical 이 살아 있다
  const pf = read('portfolio/index.html');
  ok(!isNoindex(pf), 'portfolio/index.html 은 noindex 가 아니다(공개)');
  ok(/rel="canonical"\s+href="https:\/\/s2ongrae\.github\.io\/portfolio\/"/i.test(headOf(pf)), 'portfolio canonical = /portfolio/');
}

console.log('D) sitemap.xml — 공개 페이지만');
{
  ok(exists('sitemap.xml'), '루트 sitemap.xml 이 있다');
  const xml = exists('sitemap.xml') ? read('sitemap.xml') : '';
  ok(/^\s*<\?xml\s+version="1\.0"/i.test(xml), 'XML 선언으로 시작');
  ok(/<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/i.test(xml), 'urlset 표준 네임스페이스');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gi)].map(m => m[1].trim());
  ok(locs.length === PUBLIC_PAGES.length && PUBLIC_PAGES.every(u => locs.includes(u)), `공개 페이지 ${PUBLIC_PAGES.length}개만 담는다 (${locs.join(', ')})`);
  for (const loc of locs) ok(loc.startsWith('https://s2ongrae.github.io/'), `https://s2ongrae.github.io/ 절대 URL: ${loc}`);
  for (const [urlPath] of NOINDEX_PAGES) {
    ok(!locs.includes('https://s2ongrae.github.io' + urlPath), `noindex 페이지는 sitemap 에 없다: ${urlPath}`);
  }
  for (const url of NOINDEX_EXTERNAL) {
    ok(!locs.includes(url), `noindex 로 돌린 페이지는 sitemap 에 없다: ${url}`);
  }
  ok(!locs.some(l => /\/gaegyebu\//.test(l)), '비공개 /gaegyebu/ 는 sitemap 에 없다');
  ok(/Sitemap:\s*https:\/\/s2ongrae\.github\.io\/sitemap\.xml/i.test(robots), 'robots.txt Sitemap 이 이 파일을 가리킨다');
}

console.log(`\n검색 색인·안내 페이지 테스트: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
