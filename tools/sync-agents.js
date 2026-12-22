#!/usr/bin/env node
// agents.json 단일 정본 -> apps-script/Code.gs · index.html · room/app.js · room/index.html 자동 동기화
// 사용:
//   npm run sync-agents          (4개 파일의 AGENTS_SYNC 구간을 agents.json 기준으로 갱신)
//   node tools/sync-agents.js --check   (드리프트 검사만, 불일치 시 exit 1)
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CHECK = process.argv.includes('--check');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'agents.json'), 'utf8'));
const agents = cfg.agents || [];
const tracks = cfg.tracks || [];
const engineChips = cfg.engineChips || [];

// 1) 정본 유효성 검사
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,11}$/;
const ids = new Set();
const marks = new Set();
for (const a of agents) {
  if (!ID_RE.test(a.id)) throw new Error(`잘못된 비서 id: ${a.id} (영소문자·숫자·_·- 12자)`);
  if (ids.has(a.id)) throw new Error(`중복 비서 id: ${a.id}`);
  ids.add(a.id);
  if (!a.duty || a.duty.length > 60) throw new Error(`${a.id}: duty는 1~60자여야 합니다 (현재 ${(a.duty || '').length}자)`);
  const mkSig = `${a.mark.c}|${a.mark.g}|${a.mark.n}`;
  if (marks.has(mkSig)) throw new Error(`중복 마크: ${a.id} (${mkSig})`);
  marks.add(mkSig);
}
// 브리지(2026-12-17) — 열쇠 없이 드라이브로만 일하는 비서의 회의실 말을 대신 받는 비서. 열쇠가 있는(keyDropdown) 다른 비서여야 한다.
for (const a of agents) {
  if (!a.bridge) continue;
  const via = agents.find(x => x.id === a.bridge);
  if (!via || via.id === a.id) throw new Error(`${a.id}: bridge 는 명단에 있는 다른 비서 id 여야 합니다 (${a.bridge})`);
  if (!via.keyDropdown) throw new Error(`${a.id}: bridge(${via.id})는 열쇠가 있는 비서(keyDropdown)여야 합니다`);
  if (a.keyDropdown) throw new Error(`${a.id}: 열쇠가 있는 비서는 bridge 를 두지 않습니다`);
}

const sq = s => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const arr = xs => `[${xs.map(sq).join(', ')}]`;

const builtins = agents.filter(a => a.builtin);
const builtinsNoNb = builtins.filter(a => a.id !== 'notebook');
const secondaries = agents.filter(a => a.secondary);
const byBrief = [...agents].sort((a, b) => a.briefOrder - b.briefOrder);
const byRoom = [...agents].sort((a, b) => a.roomOrder - b.roomOrder);
const relayIds = byBrief.filter(a => a.relay).map(a => a.id);

// 2) 각 파일별 생성 블록
// ── apps-script/Code.gs ──
const gsReserved = `const AG_RESERVED = ${arr(['all', 'portal', 'phone', 'telegram', 'notebook', ...builtinsNoNb.map(a => a.id)])};`;
const gsBuiltins = 'const AG_BUILTINS = [\n' +
  builtins.map(a => `  { id: ${sq(a.id)}, name: ${sq(a.name)}, icon: ${sq(a.icon)}, group: ${sq(a.group)}, duty: ${sq(a.duty)} }`).join(',\n') +
  '\n];';
const gsSources = `const QQ_SOURCES = ${arr(['portal', ...builtinsNoNb.map(a => a.id).slice(0, 7), 'claude', ...builtinsNoNb.map(a => a.id).slice(7)])};`;
const gsTargets = `const QQ_TARGETS = ${arr(['all', 'pi1', 'pi2', 'notebook', ...builtinsNoNb.map(a => a.id).filter(id => id !== 'pi1' && id !== 'pi2')])};`;
const tnEntries = [["전체", "all"], ["피원", "pi1"], ["피투", "pi2"], ["노트북", "notebook"]];
for (const a of builtinsNoNb) {
  if (a.id === 'pi1' || a.id === 'pi2') continue;
  for (const tn of (a.targetNames || [])) tnEntries.push([tn, a.id]);
}
const gsTargetNames = `const QQ_TARGET_NAMES = { ${tnEntries.map(([k, v]) => `${sq(k)}: ${sq(v)}`).join(', ')} };`;
const gsSecondary = 'const QQ_SECONDARY = {\n' +
  secondaries.map(a => `  ${a.id}: ${arr(a.aliases)}`).join(',\n') +
  '\n};';
const gsBriefOrder = `const QQ_BRIEF_ORDER = ${arr(byBrief.map(a => a.id))};`;
const gsRelay = `const QQ_RELAY = ${arr(relayIds)};`;
const bridged = agents.filter(a => a.bridge);
const gsBridge = `const QQ_BRIDGE = {${bridged.length ? ' ' + bridged.map(a => `${a.id}: ${sq(a.bridge)}`).join(', ') + ' ' : ''}};`;

// ── index.html ──
const idxSeed = builtins.map(a => {
  const parts = [
    `id: ${sq(a.id)}`, `name: ${sq(a.name)}`, `icon: ${sq(a.icon)}`, `role: ${sq(a.portalRole)}`,
    `color: ${sq(a.color)}`, `quota: ${a.quota}`, `mention: ${a.mention}`
  ];
  if (a.mentionAs) parts.push(`mentionAs: ${sq(a.mentionAs)}`);
  parts.push(`group: ${sq(a.group)}`, `reset: ${sq(a.reset)}`, `sub: ${sq(a.sub)}`, `duty: ${sq(a.duty)}`);
  if (a.status) parts.push(`status: ${sq(a.status)}`);
  return `  {${parts.join(', ')}},`;
}).join('\n');

const idxSecondary = 'const AGENT_SECONDARY = {\n' +
  secondaries.map(a => `  ${a.id}: {name: ${sq(a.name)}, icon: ${sq(a.icon)}, color: ${sq(a.color)}, duty: ${sq(a.duty)}, aliases: ${arr(a.secondaryAliases || a.aliases)}}`).join(',\n') +
  '\n};';

const idxAliases = 'const AGENT_ALIASES = {\n' +
  byBrief.map(a => `  ${a.id}: ${arr(a.aliases)}`).join(',\n') +
  '\n};';

const idxMarks = byBrief.map(a => `  ${a.id}: {c: ${sq(a.mark.c)}, g: ${sq(a.mark.g)}, n: ${a.mark.n}},`).join('\n');
const idxBriefOrder = `const BRIEF_ORDER = ${arr(byBrief.map(a => a.id))};`;

// ── room/app.js ──
const roomTracks = 'const ROOM_TRACKS = [\n' +
  tracks.map(t => `  {id: ${sq(t.id)}, name: ${sq(t.name)}, icon: ${sq(t.icon)}, desc: ${sq(t.desc)}}`).join(',\n') +
  '\n];';

const roomAgents = roomTracks + '\nconst ROOM_AGENTS = [\n' +
  byRoom.map(a => {
    const parts = [
      `id: ${sq(a.id)}`, `name: ${sq(a.roomName || a.name)}`, `icon: ${sq(a.icon)}`, `color: ${sq(a.color)}`,
      `track: ${sq(a.track || 'ops')}`, `role: ${sq(a.roomRole)}`, `duty: ${sq(a.roomDuty || a.duty)}`, `quota: ${a.quota}`
    ];
    if (a.cycle) parts.push(`cycle: ${sq(a.cycle)}`);
    if (a.strengths && a.strengths.length) parts.push(`strengths: ${arr(a.strengths)}`);
    if (a.autoApproved && a.autoApproved.length) parts.push(`autoApproved: ${arr(a.autoApproved)}`);
    return `  {${parts.join(', ')}}`;
  }).join(',\n') +
  '\n];';

const roomChipsList = ['@전체'];
for (const a of byRoom) {
  roomChipsList.push('@' + (a.roomName || a.name));
  if (a.id === 'notebook') roomChipsList.push(...engineChips);
}
const roomChips = `const ROOM_CHIPS = ${arr(roomChipsList)};`;

const roomAliasesLines = byBrief.filter(a => a.id !== 'notebook').map(a =>
  '  ' + (a.roomAliases || a.aliases).map(al => `${sq(al)}: ${sq(a.id)}`).join(', ') + ','
);
const nb = agents.find(a => a.id === 'notebook');
roomAliasesLines.push(`  '레이': 'portal', '포털': 'portal', 'portal': 'portal', 'me': 'portal',`);
roomAliasesLines.push('  ' + (nb.roomAliases || nb.aliases).map(al => `${sq(al)}: 'notebook'`).join(', '));
const roomAliases = 'const ROOM_ALIASES = {\n' + roomAliasesLines.join('\n') + '\n};';

const roomMarks = byBrief.map(a => `  ${a.id}: {c: ${sq(a.mark.c)}, g: ${sq(a.mark.g)}, n: ${a.mark.n}},`).join('\n');

// ── room/index.html ──
const akAsOptions = [
  `        <option value="*">🔑 공용 비서 열쇠 (모든 비서 1개 통합)</option>`,
  ...byBrief.filter(a => a.keyDropdown).map(a => `        <option value="${a.id}">${a.keyLabel || `${a.name} (${a.id})`}</option>`)
].join('\n');

// 3) 마커 치환기
function replaceMarker(text, name, content, htmlMode) {
  const open = htmlMode ? `<!-- <AGENTS_SYNC:${name}> -->` : `// <AGENTS_SYNC:${name}>`;
  const close = htmlMode ? `<!-- </AGENTS_SYNC:${name}> -->` : `// </AGENTS_SYNC:${name}>`;
  const re = new RegExp(`(${open.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\r?\\n[\\s\\S]*?\\r?\\n([ \\t]*${close.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'm');
  if (!re.test(text)) throw new Error(`마커를 찾지 못했습니다: ${name}`);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const body = content.replace(/\r?\n/g, eol);
  return text.replace(re, `$1${eol}${body}${eol}$2`);
}

const TARGETS = [
  {
    file: 'apps-script/Code.gs',
    blocks: [
      ['ag_reserved', gsReserved],
      ['ag_builtins', gsBuiltins],
      ['qq_sources', gsSources],
      ['qq_targets', gsTargets],
      ['qq_target_names', gsTargetNames],
      ['qq_secondary', gsSecondary],
      ['qq_brief_order', gsBriefOrder],
      ['qq_relay', gsRelay],
      ['qq_bridge', gsBridge]
    ]
  },
  {
    file: 'index.html',
    blocks: [
      ['agent_seed', idxSeed],
      ['agent_secondary', idxSecondary],
      ['agent_aliases', idxAliases],
      ['mark_seed', idxMarks],
      ['brief_order', idxBriefOrder]
    ]
  },
  {
    file: 'room/app.js',
    blocks: [
      ['room_agents', roomAgents],
      ['room_chips', roomChips],
      ['room_aliases', roomAliases],
      ['room_marks', roomMarks]
    ]
  },
  {
    file: 'room/index.html',
    html: true,
    blocks: [
      ['ak_as', akAsOptions]
    ]
  }
];

let drifted = [];
for (const t of TARGETS) {
  const full = path.join(ROOT, t.file);
  const orig = fs.readFileSync(full, 'utf8');
  let next = orig;
  for (const [name, content] of t.blocks) {
    next = replaceMarker(next, name, content, !!t.html);
  }
  if (next !== orig) {
    if (CHECK) drifted.push(t.file);
    else {
      fs.writeFileSync(full, next, 'utf8');
      console.log(`동기화 완료: ${t.file}`);
    }
  }
}

if (CHECK) {
  if (drifted.length) {
    console.error(`❌ agents.json 불일치(${drifted.join(', ')}) — \`npm run sync-agents\` 를 실행해 주세요.`);
    process.exit(1);
  }
  console.log(`agents.json 동기화(${agents.length}명): ✅ 일치`);
} else {
  console.log(`✅ agents.json(${agents.length}명) 기준 동기화 끝`);
}
