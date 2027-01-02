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

console.log(`스마트스토어 부가세 계산: ${pass}건 통과, ${fail}건 실패`);
process.exit(fail ? 1 : 0);
