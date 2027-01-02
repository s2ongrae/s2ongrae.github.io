// 🛒 스마트스토어 화면의 순익 계산이 일반과세 부가세를 빼는지 확인 (2026-12-28, 허브 agent/vat.js 와 같은 식)
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', 'smartstore');
const Core = require(path.join(DIR, 'v3_core.js'));
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('❌ ' + name); } };

// (40,000 − 23,000 − 수수료 1,980) × 10/11 − 반품충당 1,600 = 12,055
const o = Core.linkOrder({ sku: 'T1', qty: 2, amount: 40000 }, [{ sku: 'T1', supplyPrice: 10000, shipFee: 3000 }]);
t('주문 예상 순익은 부가세를 뺀다', o.est.profitKrw === 12055);
const c = { supplyPrice: 4000, deliveryFee: 3000 };
t('후보 판정 — 9,441원부터 기준 15%', Core.candidateVerdict(c, 9441).level === 'GOOD');
t('후보 판정 — 9,205원은 부가세를 빼면 15% 미만', Core.candidateVerdict(c, 9205).level === 'WARN');
// 화면이 실제로 불러오는 스크립트(smartstore/index.html)는 app_v3.js 다 — 구버전 app.js 는 2027-01-02 삭제.
['app_v3.js'].forEach((f) => {
  const s = fs.readFileSync(path.join(DIR, f), 'utf8');
  t(f + ' 계산기 순익식', s.includes('(sale - supply - ship - sale * (feePct / 100)) * 10 / 11'));
  t(f + ' 손익분기식', s.includes('1 - feePct / 100 - 1.1 * (resPct / 100 + 0.15)'));
});

// ── 폰 하단 여백(2027-01-02): 고정 탭바(.bnav)가 설정의 [이 기기에 연결] 버튼 줄을 덮지 않게 ──
const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [, ''])[1];
const mMain = css.match(/body:not\(\.locked\) main\{padding-bottom:calc\(var\(--bnav-h\) \+ (\d+)px \+ env\(safe-area-inset-bottom\)\)\}/);
t('main padding-bottom = --bnav-h + 68px + safe-area 여유(≥56px)', !!mMain && Number(mMain[1]) >= 56, mMain && mMain[1]);
const mScroll = css.match(/html\{scroll-padding-bottom:calc\(60px \+ (\d+)px \+ env\(safe-area-inset-bottom\)\)\}/);
t('html scroll-padding-bottom — 포커스·스크롤 때도 탭바 위로', !!mScroll && Number(mScroll[1]) >= 32, mScroll && mScroll[1]);
t('.bnav 높이 = --bnav-h + safe-area 로 고정', /body:not\(\.locked\) \.bnav\{[^}]*height:calc\(var\(--bnav-h\) \+ env\(safe-area-inset-bottom\)\)/.test(css));
t('.bnav 버튼 높이도 --bnav-h 를 쓴다', /\.bnav button\{[^}]*height:var\(--bnav-h,60px\)/.test(css));
const zOf = (re) => { const m = css.match(re); return m ? Number(m[1]) : null; };
const zB = zOf(/body:not\(\.locked\) \.bnav\{[^}]*z-index:(\d+)/), zSheet = zOf(/\.sheet\{[^}]*z-index:(\d+)/), zToast = zOf(/\.toast\{[^}]*z-index:(\d+)/);
t('.bnav z-index 는 시트·토스트보다 아래(본문 위, 레이어는 안 가림)', zB != null && zSheet != null && zToast != null && zB < zSheet && zB < zToast, `${zB}/${zSheet}/${zToast}`);

// ── 현행 문구(2027-01-02): 옛 2027-01-02 재개·사업자등록 문구를 1/4 신고 · 1/12 재오픈 기준으로 ──
const app = fs.readFileSync(path.join(DIR, 'app_v3.js'), 'utf8');
const prep = fs.readFileSync(path.join(DIR, 'prep_view.js'), 'utf8');
const ui = [html, app, prep].join('\n');
['2027-01-02 사업자등록', '재오픈(2027-01-04)', '2027-01-02 이후 재개', '12월에는 등록', '1월 1일에 하고'].forEach((s) => t('옛 문구 없음: ' + s, !ui.includes(s)));
t('재오픈 예정은 2027-01-12', app.includes('재오픈(2027-01-12 예정)') && app.includes('2027-01-12 재오픈 이후'));
t('등록 게이트는 1/4 통신판매업 신고 후', app.includes('2027-01-04 통신판매업 신고 후') && app.includes('통신판매업 신고(1/4) 전에는 등록을 하지 않고'));
t('준비 화면 안내는 재오픈(1월 12일 예정)', prep.includes('재오픈(1월 12일 예정)'));
t('고친 스크립트 캐시버전 올림', html.includes('app_v3.js?v=2027010201') && html.includes('prep_view.js?v=2027010201'));

console.log(`스마트스토어 화면(부가세·하단 여백·현행 문구): ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
