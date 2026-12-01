// GisAuth.gs(순수 인증 모듈)를 Node 에서 그대로 읽어 쓰는 도우미.
//  · GAS 는 .gs 파일들을 한 전역 범위에 올리므로, 시험도 같은 방식(vm 컨텍스트)으로 올린다.
//  · HMAC 만 GAS(Utilities.computeHmacSha256Signature) 대신 Node crypto 로 끼워 준다 — 나머지는 같은 코드.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const FILE = path.join(__dirname, '..', '..', 'apps-script', 'GisAuth.gs');

function loadInto(sandbox) {                       // 이미 만든 컨텍스트(포털 가짜 서버)에 올린다
  vm.runInContext(fs.readFileSync(FILE, 'utf8'), sandbox, { filename: 'GisAuth.gs' });
  return sandbox.GisAuth;
}
function load() {                                  // 단위 시험용 빈 컨텍스트
  const sb = { console: console };
  vm.createContext(sb);
  return loadInto(sb);
}
const hmac = (msg, secret) => crypto.createHmac('sha256', secret).update(String(msg), 'utf8').digest('base64url');

module.exports = { load, loadInto, hmac, FILE };
