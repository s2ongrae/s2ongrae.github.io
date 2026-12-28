#!/usr/bin/env node
// CHANGELOG.md 에 머지된 PR 한 건을 한 줄로 남긴다.
// 사용:
//   node tools/changelog.js --pr 78 --write      (GitHub API 조회 → CHANGELOG.md 에 기록)
//   node tools/changelog.js --pr 78              (미리보기: 바뀔 줄만 출력)
//   node tools/changelog.js --stdin < pr.json --write   (오프라인: PR JSON 파일로 기록)
// 규칙: 한 줄 = 날짜 · 번호 · 제목 — 요약(본문 첫 줄, 없으면 생략). 같은 번호는 두 번 쓰지 않는다.
const fs = require('fs'), path = require('path');

const ROOT = path.join(__dirname, '..');
const CHANGELOG = path.join(ROOT, 'CHANGELOG.md');
const BEGIN = '<!-- changelog:begin -->';
const REPO = process.env.GITHUB_REPOSITORY || 's2ongrae/s2ongrae.github.io';
const TZ = 'Asia/Seoul';
const SUMMARY_MAX = 120;

function kstDate(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = t => (p.find(x => x.type === t) || {}).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// 제목 앞의 타입(fix(portal): …)은 그대로 두고, 제목이 닿지 않게 한 줄로 눕힌다.
function oneLine(text, max = SUMMARY_MAX) {
  const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

// PR 본문에서 요약 한 줄을 고른다. HTML 주석·체크리스트·헤딩·이미지·서식만 있는 줄은 건너뛴다.
function firstSummaryLine(body) {
  const text = String(body || '')
    .replace(/<!--[\s\S]*?-->/g, '') // 한 줄·여러 줄 HTML 주석 제거
    .replace(/<!--[\s\S]*$/g, '');    // 닫히지 않은 주석은 끝까지 버린다
  const lines = text.split('\n');
  for (const raw of lines) {
    const bullet = raw.trim();
    if (/^[-*>]\s*\[[ xX]\]/.test(bullet)) continue; // 체크리스트 항목은 요약이 아니다
    if (/^#{1,6}\s/.test(bullet)) continue;              // 제목 줄(## 요약)은 요약이 아니다
    if (/^(---|===|\|)/.test(bullet)) continue;          // 구분선·표
    const s = bullet
      .replace(/^[-*>]\s+/, '')
      .replace(/[*_`#]/g, '')
      .replace(/^한\s*줄\s*요약\s*:\s*/, '')          // '한 줄 요약:' 라벨은 떼어낸다
      .trim();
    if (!s) continue;
    if (/^Requested by\s/.test(s)) continue;             // 요청자 표시 줄은 요약이 아니다
    if (s.startsWith('![') || s.startsWith('Resolves') || s.startsWith('Closes')) continue;
    return oneLine(s);
  }
  return '';
}

function prLine(pr) {
  const number = Number(pr && pr.number);
  if (!number || !pr.title) throw new Error('PR 번호·제목이 없습니다');
  const title = oneLine(pr.title, 160);
  const summary = firstSummaryLine(pr.body);
  const head = `- ${kstDate(pr.mergedAt || pr.merged_at || pr.closedAt)} · [#${number}](https://github.com/${REPO}/pull/${number}) ${title}`;
  return summary && summary !== oneLine(title, 160) ? `${head} — ${summary}` : head;
}

function hasEntry(markdown, number) {
  return new RegExp(`^\\s*-\\s.*\\[#${number}\\]\\(`, 'm').test(String(markdown || ''));
}

function insertLine(markdown, line, number) {
  const text = String(markdown || '');
  if (number && hasEntry(text, number)) return text; // 같은 번호는 한 번만
  const at = text.indexOf(BEGIN);
  if (at === -1) throw new Error(`CHANGELOG.md 에 ${BEGIN} 표시가 없습니다`);
  const after = at + BEGIN.length;
  const head = text.slice(0, after);
  const tail = text.slice(after).replace(/^\n+/, '\n');
  return `${head}\n${line}${tail.startsWith('\n') ? '' : '\n'}${tail}`;
}

async function fetchPr(number) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GH_TOKEN 이 없습니다 (--stdin 으로 PR JSON 을 넘겨 주세요)');
  const res = await fetch(`https://api.github.com/repos/${REPO}/pulls/${number}`, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'changelog' },
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status} — PR #${number}`);
  const pr = await res.json();
  return { number: pr.number, title: pr.title, body: pr.body, mergedAt: pr.merged_at || pr.closed_at, merged: pr.merged };
}

function parseArgs(argv) {
  const out = { write: false, pr: 0, stdin: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--write') out.write = true;
    else if (a === '--stdin') out.stdin = true;
    else if (a === '--pr') out.pr = Number(argv[++i]);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let pr;
  if (args.stdin) pr = JSON.parse(fs.readFileSync(0, 'utf8'));
  else if (args.pr) pr = await fetchPr(args.pr);
  else throw new Error('--pr <번호> 또는 --stdin 이 필요합니다');
  if (pr.merged === false) { console.log(`PR #${pr.number} 은 머지되지 않았습니다 — 기록하지 않습니다`); return; }
  const line = prLine(pr);
  const markdown = fs.readFileSync(CHANGELOG, 'utf8');
  const next = insertLine(markdown, line, Number(pr.number));
  if (next === markdown) { console.log(`PR #${pr.number} 은 이미 기록되어 있습니다`); return; }
  if (args.write) { fs.writeFileSync(CHANGELOG, next); console.log(`기록: ${line}`); }
  else console.log(`추가될 줄: ${line}`);
}

module.exports = { kstDate, oneLine, firstSummaryLine, prLine, hasEntry, insertLine };

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
