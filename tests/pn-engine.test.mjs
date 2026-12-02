// Tests for js/pn.js (part number engine). Run: node tests/pn-engine.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadPatterns, decode, encode, describe, valueToCode, codeToValue } from '../js/pn.js';
import { buildIndex } from '../scripts/build-pn-index.mjs';
import { loadData } from '../js/core.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0, skip = 0;
const failures = [], skipped = [], notes = [];

// Real defects in pattern files. An assertion whose key is listed here is skipped and reported, not failed.
const KNOWN = new Map([
  // Checked 2026-11-27 against the KEMET KPS datasheet (8/11/2016): footnote 1 (ordering table) says double-chip stacks are
  // M (±20 %) only, but the same datasheet's impedance chart labels "C1210C224K5R2C (2 Chip Stack)". That is a datasheet
  // inconsistency; the engine follows the ordering rule, so encode correctly rejects this chart label.
  ['encode round-trip kemet-kps C1210C224K5R2C', 'KEMET datasheet inconsistency: chart label C1210C224K5R2C (2-chip, K) contradicts its own ordering footnote (2-chip = M only). Engine follows the ordering rule.'],
]);

function check(key, ok, detail = '') {
  if (ok) { pass++; return true; }
  if (KNOWN.has(key)) { skip++; skipped.push(key); return false; }
  fail++; failures.push(`${key}${detail ? ' :: ' + detail : ''}`);
  return false;
}
const eq = (key, a, b) => check(key, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const near = (a, b) => a != null && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

// ---------------------------------------------------------------- 0. index freshness + load
const idxOnDisk = readFileSync(join(root, 'data/partnumbers/index.json'), 'utf8');
check('index.json is up to date (run node scripts/build-pn-index.mjs)', idxOnDisk === (await buildIndex()));
const patterns = await loadPatterns('./data/');
const data = await loadData('./data/');
const byId = Object.fromEntries(patterns.map((p) => [p.id, p]));
eq('pattern count == index files', patterns.length, JSON.parse(idxOnDisk).files.length);
const catIds = new Set(data.catalog.manufacturers.map((m) => m.id));
for (const p of patterns) {
  check(`mfr maps to a catalog id: ${p.id}`, catIds.has(p.mfr), p.mfrRaw);
  check(`datasetId is in the catalog: ${p.id}`, data.catalog.datasets.some((d) => d.id === p.datasetId), p.datasetId);
}
eq('mfr normalization KOA', byId['koa-rk73b'].mfr, 'KOA');
eq('mfr normalization Knowles', byId['knowles-syfer-x7r'].mfr, 'Knowles');
eq('mfr normalization KYOCERA AVX', byId['kyocera-avx-x7r'].mfr, 'KYOCERA AVX');
eq('datasetId alias metalframe', byId['kemet-kps'].datasetId, 'mlcc-metal-frame');
eq('KOA example normalized', byId['koa-rk73b'].example.pn, 'RK73B2BTTD102J');

// ---------------------------------------------------------------- 1. every example: decode + round-trip
const ambiguous = [];
for (const p of patterns) {
  const all = [...p.examples, ...p.extraExamples];
  check(`has at least one example: ${p.id}`, all.length > 0);
  for (const ex of all) {
    const cands = decode(ex, patterns, data);
    const mine = cands.filter((c) => c.patternId === p.id);
    if (!check(`decode ${p.id} ${ex}`, mine.length > 0, `candidates: ${cands.map((c) => c.patternId).join(',') || 'none'}`)) continue;
    const best = mine[0];
    const others = cands.filter((c) => c.patternId !== p.id && c.score >= best.score).map((c) => c.patternId);
    if (others.length) ambiguous.push(`${ex} (${p.id}) also decodes, with equal/higher score, as: ${others.join(', ')}`);
    if (best.warnings.length) notes.push(`${p.id} ${ex}: decode warnings: ${best.warnings.join(' | ')}`);
    const values = {};
    for (const s of best.segments) if (s.code !== '' && p.segments.find((x) => x.id === s.id).type !== 'literal') values[s.id] = s.code;
    const enc = encode(p, values);
    check(`encode round-trip ${p.id} ${ex}`, enc.pn === ex, `pn=${enc.pn} errors=${enc.errors.join('; ')}`);
    // numeric re-encode of the value, where the encoding is a standard one
    const seg = p.segments.find((x) => x.id === p.mainValueId);
    if (best.value && seg && seg.encoding !== 'custom' && !p.constraints.some((c) => c.then && 'value.encoding' in c.then)) {
      const back = valueToCode(seg.encoding, best.value.number);
      if (back !== null && back !== best.value.code) notes.push(`${p.id} ${ex}: value ${best.value.code} -> ${best.value.number} -> ${back} (non-canonical code, still valid)`);
      if (back === null) notes.push(`${p.id} ${ex}: value ${best.value.code} = ${best.value.number} not re-encodable as ${seg.encoding}`);
    }
  }
}

// ---------------------------------------------------------------- 2. known decodes, field by field
const top = (pn) => decode(pn, patterns, data);
const seg = (c, id) => c.segments.find((s) => s.id === id);
const pct = (c, id = 'tol') => { const m = /(\d+(?:\.\d+)?)\s*%/.exec(String(seg(c, id)?.value ?? '')); return m ? parseFloat(m[1]) : null; };

{ // Murata GRM
  const pn = 'GRM21BR71E105KA99L', c = top(pn)[0], d = describe(c, data);
  eq(`${pn} unique top`, top(pn).filter((x) => x.score === c.score).length, 1);
  eq(`${pn} mfr`, c.mfr, 'Murata'); eq(`${pn} size`, d.size, '0805');
  eq(`${pn} dielectric`, seg(c, 'temp').value, 'X7R'); eq(`${pn} voltage`, d.voltage, 25);
  check(`${pn} value 1 uF`, near(c.value.number, 1e6) && d.valueText === '1 µF', d.valueText);
  eq(`${pn} tol`, pct(c), 10); eq(`${pn} thickness code`, d.thickness?.code, 'B');
  const rec = data.datasets.mlcc.parts.find((p) => p.mfr === 'Murata' && p.size === '0805');
  const t = rec.thickness.find((x) => x.code === 'B' && x.voltages.includes(25));
  eq(`${pn} thickness T from mlcc.json`, d.thickness?.T, t.T);
  eq(`${pn} hash`, d.hash, '#/mlcc/0805?v=25&m=Murata&t=B');
}
{ // Samsung
  const pn = 'CL10A106MQ8NNNC', c = top(pn)[0], d = describe(c, data);
  eq(`${pn} mfr`, c.mfr, 'Samsung'); eq(`${pn} size`, d.size, '0603');
  check(`${pn} value 10 uF`, near(c.value.number, 1e7) && d.valueText === '10 µF', d.valueText);
  eq(`${pn} tol`, pct(c), 20); eq(`${pn} voltage`, d.voltage, 6.3);
  // CL10A is X5R; mlcc.json lists thickness classes for X7R only, so no exact H must be claimed
  check(`${pn} thickness not claimed for X5R`, d.thickness === null && d.warnings.length > 0, JSON.stringify(d.thickness));
  const x7 = describe(top('CL10B104KB8NNNC')[0], data);
  eq('CL10B104KB8NNNC (X7R) thickness T', x7.thickness?.T?.nom, 0.8);
}
{ // Yageo RC
  const pn = 'RC0805FR-0710KL', c = top(pn)[0], d = describe(c, data);
  eq(`${pn} mfr`, c.mfr, 'Yageo'); eq(`${pn} size`, d.size, '0805'); eq(`${pn} dataset`, d.datasetId, 'res-thickfilm');
  check(`${pn} value 10 kohm`, near(c.value.number, 1e4) && d.valueText === '10 kΩ', d.valueText); eq(`${pn} tol`, pct(c), 1);
}
{ // KYOCERA AVX
  const pn = '08055C104KAT2A', c = top(pn)[0], d = describe(c, data);
  eq(`${pn} mfr`, c.mfr, 'KYOCERA AVX'); eq(`${pn} size`, d.size, '0805'); eq(`${pn} voltage`, d.voltage, 50);
  eq(`${pn} dielectric`, seg(c, 'dielectric').value, 'X7R'); check(`${pn} value 100 nF`, near(c.value.number, 1e5) && d.valueText === '100 nF', d.valueText);
  eq(`${pn} tol`, pct(c), 10);
}
{ // Vishay CRCW
  const pn = 'CRCW0603562RFKEA', c = top(pn)[0], d = describe(c, data);
  eq(`${pn} mfr`, c.mfr, 'Vishay'); eq(`${pn} size`, d.size, '0603');
  check(`${pn} value 562 ohm`, near(c.value.number, 562) && d.valueText === '562 Ω', d.valueText); eq(`${pn} tol`, pct(c), 1);
}
{ // PDC FE
  const pn = 'FE2HX106K500LFKM', c = top(pn)[0], d = describe(c, data);
  eq(`${pn} mfr`, c.mfr, 'PDC'); eq(`${pn} size`, d.size, '2220'); eq(`${pn} chips`, d.chips, 2);
  eq(`${pn} dielectric`, seg(c, 'dielectric').value, 'X7R');
  check(`${pn} value 10 uF`, near(c.value.number, 1e7), d.valueText); eq(`${pn} voltage`, d.voltage, 50);
  // Catalog p.28 printed example "FE 2H X 106 K 500 L F K M": L = packaging (tape & 13" reel), F = thickness ref,
  // K = control code = K-type lead, M = automotive. So this example is a K-type lead (the spec's "L-type" was wrong).
  eq('pdc-fe lead type', d.leadType, 'K');
  const l = describe(top('FE2HX106K500LFLM')[0], data);           // same part with control code L (L-type lead)
  eq('FE2HX106K500LFLM lead/thickness', [l.leadType, l.thickness?.code, l.thickness?.T?.nom, l.hash], ['L', 'F', 6, '#/mlcc-metal-frame/2220?lead=L&chips=2&v=50&m=PDC']);
}
{ // a few more field checks on other families
  let c = top('C1210C475M5R1C')[0]; let d = describe(c, data);
  eq('KEMET C1210C475M5R1C', [c.mfr, d.size, d.voltage, d.chips, c.value.number], ['KEMET', '1210', 50, 1, 4.7e6]);
  c = top('CKG57NC0G2J144K500JH')[0]; d = describe(c, data);
  eq('TDK CKG57NC0G2J144K500JH', [c.mfr, d.size, d.chips, d.thickness?.T?.nom], ['TDK', '2220', 2, 5]);
  c = top('RK73B2BTTD102J')[0];
  eq('KOA RK73B2BTTD102J', [c.mfr, describe(c, data).size, c.value.number, pct(c)], ['KOA', '1206', 1000, 5]);
  c = top('CR10-000-ZK')[0];
  eq('ASJ CR10-000-ZK', [c.mfr, describe(c, data).size, c.value.number], ['ASJ', '0402', 0]);
  c = top('CRCW06030000Z0EA')[0];
  eq('Vishay jumper', [c.mfr, c.value.number], ['Vishay', 0]);
}

// ---------------------------------------------------------------- 3. encode rejects
{
  const rc = byId['yageo-rc'];
  const ok = encode(rc, { size: '0805', tol: 'F', pack: 'R', reel: '07', value: 10000 });
  eq('encode ok: yageo 10k', [ok.pn, ok.errors], ['RC0805FR-0710KL', []]);
  const over = encode(rc, { size: '0402', tol: 'B', pack: 'R', reel: '07', value: 2e6 });   // 0402 B: max 1 Mohm
  check('encode rejects value above constraint max', over.errors.some((e) => /above the maximum/.test(e)) && over.pn === null, over.errors.join('; '));
  const under = encode(rc, { size: '0402', tol: 'B', pack: 'R', reel: '07', value: 5 });    // 0402 B: min 10 ohm
  check('encode rejects value below constraint min', under.errors.some((e) => /below the minimum/.test(e)), under.errors.join('; '));
  const off = encode(rc, { size: '0402', tol: 'J', pack: 'R', reel: '07', value: 10100 });  // 10.1k not E24
  check('encode rejects value outside the E series', off.errors.some((e) => /not in E24/.test(e)), off.errors.join('; '));
  const badSize = encode(rc, { size: '0999', tol: 'F', pack: 'R', reel: '07', value: 10000 });
  check('encode rejects size not in options', badSize.errors.some((e) => /size/.test(e)), badSize.errors.join('; '));
  const missing = encode(rc, { size: '0805', tol: 'F', pack: 'R', value: 10000 });
  check('encode rejects missing required segment', missing.errors.some((e) => /missing required segment: reel/.test(e)), missing.errors.join('; '));
  const missV = encode(rc, { size: '0805', tol: 'F', pack: 'R', reel: '07' });
  check('encode rejects missing value', missV.errors.some((e) => /missing required segment: value/.test(e)), missV.errors.join('; '));
  const frame = encode(rc, { size: '1218', tol: 'F', pack: 'R', reel: '07', value: 1000 });  // 1218 needs pack K
  check('encode rejects pack not allowed for size', frame.errors.some((e) => /pack=R/.test(e)), frame.errors.join('; '));
  const kx = byId['kyocera-avx-x7r'];
  const cap = encode(kx, { size: '0805', voltage: '5', dielectric: 'C', value: 1e8, tol: 'K', fr: 'A', term: 'T', pack: '2', special: 'A' });
  check('encode rejects capacitance above max (unit-converted)', cap.errors.some((e) => /above the maximum/.test(e)), cap.errors.join('; '));
  const cap2 = encode(kx, { size: '0805', voltage: '5', dielectric: 'C', value: 1e5, tol: 'K', fr: 'A', term: 'T', pack: '2', special: 'A' });
  eq('encode ok: kyocera 100 nF', [cap2.pn, cap2.errors], ['08055C104KAT2A', []]);
  const asj = encode(byId['asj-cr'], { size: '10', value: '1002', tol: 'J', pack: 'L' });
  check('encode: ASJ 4-digit value with tol J is rejected', asj.errors.length > 0, asj.errors.join('; '));
  const asj2 = encode(byId['asj-cr'], { size: '10', value: 10000, tol: 'F', pack: 'L' });
  eq('encode ok: ASJ eia-4 for F', [asj2.pn, asj2.errors], ['CR10-1002-FL', []]);
}

// ---------------------------------------------------------------- 4. value codes
{
  const pairs = [
    ['pf-3', '104', 1e5], ['pf-3', '1R5', 1.5], ['pf-3', '100', 10], ['pf-3', '475', 4.7e6], ['pf-3', '0R5', 0.5], ['pf-3', 'R47', 0.47],
    ['eia-3', '103', 1e4], ['eia-3', '4R7', 4.7], ['eia-3', '000', 0], ['eia-3', '102', 1000],
    ['eia-4', '1002', 1e4], ['eia-4', '49R9', 49.9], ['eia-4', '4R99', 4.99], ['eia-4', '1000', 100], ['eia-4', '0000', 0],
    ['r-notation', '4K7', 4700], ['r-notation', '10K', 1e4], ['r-notation', '1R', 1], ['r-notation', '0R', 0], ['r-notation', '97R6', 97.6],
    ['r-notation', '1M21', 1.21e6], ['r-notation', '1K07', 1070],
  ];
  for (const [e, code, n] of pairs) {
    check(`codeToValue ${e} ${code}`, near(codeToValue(e, code), n) || (n === 0 && codeToValue(e, code) === 0), String(codeToValue(e, code)));
    check(`valueToCode ${e} ${n}`, valueToCode(e, n) === code, String(valueToCode(e, n)));
  }
  for (const [e, n] of [['pf-3', 12.5], ['pf-3', 123], ['eia-3', 1234], ['eia-4', 12345], ['r-notation', 1234], ['custom', 5], ['pf-3', -1], ['pf-3', NaN]])
    check(`valueToCode ${e} ${n} -> null`, valueToCode(e, n) === null, String(valueToCode(e, n)));
  for (const [e, c] of [['pf-3', '10A'], ['pf-3', '12'], ['eia-3', '1234'], ['eia-4', '104'], ['r-notation', '10'], ['r-notation', 'K'], ['pf-3', '109']])
    check(`codeToValue ${e} ${c} -> null`, codeToValue(e, c) === null, String(codeToValue(e, c)));
}

// ---------------------------------------------------------------- 4b. shunts (rl-notation: R = Ω point, L = mΩ point)
for (const [code, v] of [['2L000', 0.002], ['R0100', 0.01], ['4L000', 0.004], ['L500', 0.0005], ['10L0', 0.01], ['R002', 0.002], ['L680', 0.00068]]) {
  check(`rl-notation ${code}`, near(codeToValue('rl-notation', code), v), String(codeToValue('rl-notation', code)));
}
for (const [pn, pat, size, r] of [
  ['WSLP20102L000FEA', 'vishay-wslp', '2010', 2], ['wslp20102L000fea', 'vishay-wslp', '2010', 2], ['WSLP1206R0100FEA', 'vishay-wslp', '1206', 10],
  ['FMP-M-R002-1.0', 'isabellenhuette-fmp', '2010', 2], ['Fmp-m-r002-1.0', 'isabellenhuette-fmp', '2010', 2], ['FMP-M-R003-1.0', 'isabellenhuette-fmp', '2010', 3],
  ['TLR3APSDTE2L00F50', 'koa-tlr', '2512', 2], ['Tlr3apsdte2l00f50', 'koa-tlr', '2512', 2], ['TLR2BWDTD10L0F75', 'koa-tlr', '1206', 10], ['TLR3APDTEL680F75', 'koa-tlr', '2512', 0.68],
]) {
  const c = decode(pn, patterns, data)[0];
  eq(`shunt ${pn} pattern`, c?.patternId, pat);
  eq(`shunt ${pn} size`, c?.info?.size, size);
  check(`shunt ${pn} resistance ${r} mΩ`, near(c?.info?.resistance, r), String(c?.info?.resistance));
  eq(`shunt ${pn} no warnings`, c?.warnings, []);
  check(`shunt ${pn} hash r=`, !!c?.info?.hash.includes(`r=${r}&`), c?.info?.hash);
}
eq('encode WSLP 2010 2 mΩ', encode(byId['vishay-wslp'], { size: '2010', value: 0.002, tol: 'F', pack: 'EA' }).pn, 'WSLP20102L000FEA');
eq('encode WSLP 10 mΩ uses R', encode(byId['vishay-wslp'], { size: '2010', value: 0.01, tol: 'F', pack: 'EA' }).pn, 'WSLP2010R0100FEA');
eq('encode WSLP 2512 0.5 mΩ', encode(byId['vishay-wslp'], { size: '2512', value: 0.0005, tol: 'F', pack: 'EA' }).pn, 'WSLP2512L5000FEA');
check('WSLP 2010 0.5 mΩ is out of range', encode(byId['vishay-wslp'], { size: '2010', value: 0.0005, tol: 'F', pack: 'EA' }).pn === null);
check('WSLP rejects 10L00 (Vishay writes R0100)', encode(byId['vishay-wslp'], { size: '2010', value: '10L00', tol: 'F', pack: 'EA' }).pn === null);
eq('encode TLR3APS 2 mΩ', encode(byId['koa-tlr'], { size: '3APS', term: 'D', pack: 'TE', value: 0.002, tol: 'F', tcr: '50' }).pn, 'TLR3APSDTE2L00F50');
check('TLR3APS 5 mΩ rejected', encode(byId['koa-tlr'], { size: '3APS', term: 'D', pack: 'TE', value: 0.005, tol: 'F', tcr: '50' }).pn === null);
eq('encode FMP 2 mΩ', encode(byId['isabellenhuette-fmp'], { material: 'M', value: 0.002, tol: '1.0' }).pn, 'FMP-M-R002-1.0');
check('FMP-M R005 rejected (V material)', encode(byId['isabellenhuette-fmp'], { material: 'M', value: 0.005, tol: '1.0' }).pn === null);

// ---------------------------------------------------------------- 5. garbage
for (const g of ['HELLO123', '0805', '', 'GRM', '12345678901234567890', 'RC0805FR-07', 'GRM21BR71E105KA99', 'CRCW0603562R']) {
  const c = decode(g, patterns, data);
  check(`garbage "${g}" gives no confident decode`, c.length === 0 || c.every((x) => x.warnings.length > 0), c.map((x) => `${x.patternId}:${x.score}`).join(','));
}
{ // lowercase / spaces / missing dash are tolerated, but flagged
  eq('lowercase+spaces', decode('rc0805fr-07 10kl', patterns)[0]?.patternId, 'yageo-rc');
  const nd = decode('RC0805FR0710KL', patterns);
  check('missing dash decodes with a warning', nd.length > 0 && nd[0].warnings.some((w) => /separator/.test(w)), JSON.stringify(nd.map((x) => x.warnings)));
}

// ---------------------------------------------------------------- report
if (ambiguous.length) { console.log('\nAMBIGUOUS decodes (other series also match):'); for (const a of ambiguous) console.log('  ' + a); }
if (process.env.PN_NOTES && notes.length) { console.log('\nNotes:'); for (const n of notes) console.log('  ' + n); }
console.log(`\npn-engine: ${pass} passed, ${fail} failed, ${skip} skipped (known data issues)`);
if (KNOWN.size) {
  console.log('\nKNOWN DATA ISSUES:');
  for (const [k, v] of KNOWN) console.log(`  [${skipped.includes(k) ? 'skipped' : 'NOT TRIGGERED'}] ${k}: ${v}`);
} else console.log('\nKNOWN DATA ISSUES: (none)');
if (failures.length) { console.log('\nFAILURES:'); for (const f of failures) console.log('  ' + f); process.exit(1); }
