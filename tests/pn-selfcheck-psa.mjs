// Self-check for PSA-group (PDC FN, Walsin General Purpose) MLCC part-number patterns:
// rebuild every example from segment codes, and cross-check thickness constraints against data/mlcc.json.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const base = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (...p) => JSON.parse(readFileSync(join(base, ...p), 'utf8'));
const mlcc = load('mlcc.json').parts;
const findRec = (mfr, size) => mlcc.find(p => p.mfr === mfr && p.size === size);

function pf3(pf) {
  if (pf < 10) return String(pf).replace('.', 'R');
  const e = String(Math.round(pf)).length - 2;
  return String(Math.round(pf / 10 ** e)) + e;
}
function build(def, values) {
  let out = '';
  for (const seg of def.segments) {
    if (seg.type === 'literal') { out += seg.code; continue; }
    if (seg.type === 'enum') {
      const v = values[seg.id];
      assert.ok(v !== undefined, `${def.mfr}: missing value for ${seg.id}`);
      assert.ok(seg.options.some(o => o.code === v), `${def.mfr}: code ${v} not an option of ${seg.id}`);
      assert.ok(!seg.length || v.length === seg.length, `${def.mfr}: ${seg.id} length`);
      out += v;
    } else if (seg.type === 'value') {
      assert.equal(seg.encoding, 'pf-3');
      out += pf3(values[seg.id]);
    }
  }
  return out;
}
let n = 0;
const eq = (def, expected, values) => { assert.equal(build(def, values), expected); assert.ok(def.examples.includes(expected)); n++; };

const eq0 = (def, expected, values) => { assert.equal(build(def, values), expected); n++; };
assert.equal(pf3(1000), '102'); assert.equal(pf3(100000), '104'); assert.equal(pf3(470), '471'); assert.equal(pf3(0.5), '0R5'); assert.equal(pf3(10), '100');

const pdc = load('partnumbers', 'pdc-fn.json');
eq(pdc, 'FN21X471K500PXG', { size: '21', dielectric: 'X', value: 470, tol: 'K', voltage: '500', pack: 'P', thickness: 'X', control: 'G' });

const wal = load('partnumbers', 'walsin-gp.json');
eq(wal, '1206B104K500CT', { size: '1206', dielectric: 'B', value: 100000, tol: 'K', voltage: '500', term: 'C', pack: 'T' });

// thickness constraints must agree with data/mlcc.json and the thickness enum
const volt = { '6R3': 6.3, '100': 10, '160': 16, '250': 25, '500': 50, '101': 100 };
const pdcSizes = Object.fromEntries(pdc.segments.find(s => s.id === 'size').options.map(o => [o.code, o.value]));
const thOpts = new Set(pdc.segments.find(s => s.id === 'thickness').options.map(o => o.code));
for (const c of pdc.constraints.filter(c => c.if)) {
  const rec = findRec('PDC', pdcSizes[c.if.size]);
  assert.ok(rec, `no PDC mlcc record for ${c.if.size}`);
  const exp = rec.thickness.filter(t => t.voltages.includes(volt[c.if.voltage])).map(t => t.code);
  assert.deepEqual(c.then.thickness, exp);
  for (const t of c.then.thickness) assert.ok(thOpts.has(t));
  n++;
}
for (const c of wal.constraints.filter(c => c.if)) {
  const rec = findRec('Walsin', c.if.size);
  assert.ok(rec, `no Walsin mlcc record for ${c.if.size}`);
  const exp = rec.thickness.filter(t => t.voltages.includes(volt[c.if.voltage])).map(t => t.code);
  assert.deepEqual(c.then.thicknessClass, exp);
  n++;
}
// big sizes: every X7R size/voltage combination present in the data must have a constraint, and 2220/1812 must be covered
const need = (mfr, size) => { const r = findRec(mfr, size); assert.ok(r, `${mfr} ${size} record missing`); return r; };
for (const [sz, code] of [['1812', '43'], ['2220', '55']]) {
  const r = need('PDC', sz);
  assert.equal(pdcSizes[code], sz);
  for (const v of new Set(r.thickness.flatMap(t => t.voltages))) {
    const k = Object.keys(volt).find(k => volt[k] === v);
    assert.ok(pdc.constraints.some(c => c.if && c.if.size === code && c.if.voltage === k), `PDC ${sz} ${v} V constraint`);
    n++;
  }
}
{
  const r = need('Walsin', '1812');
  for (const v of new Set(r.thickness.flatMap(t => t.voltages))) {
    const k = Object.keys(volt).find(k => volt[k] === v);
    assert.ok(wal.constraints.some(c => c.if && c.if.size === '1812' && c.if.voltage === k), `Walsin 1812 ${v} V constraint`);
    n++;
  }
  assert.ok(!wal.segments.find(s => s.id === 'size').options.some(o => o.code === '2220'), 'Walsin GP sheet has no 2220');
}
// constructed (not printed) big-size numbers: 1812 100nF 50V C thickness-less builds
eq0(pdc, 'FN43X104K500PFG', { size: '43', dielectric: 'X', value: 100000, tol: 'K', voltage: '500', pack: 'P', thickness: 'F', control: 'G' });
eq0(pdc, 'FN55X104K250LFG', { size: '55', dielectric: 'X', value: 100000, tol: 'K', voltage: '250', pack: 'L', thickness: 'F', control: 'G' });
eq0(wal, '1812B104K500CT', { size: '1812', dielectric: 'B', value: 100000, tol: 'K', voltage: '500', term: 'C', pack: 'T' });
// ---- small sizes 0402 / 0201 (need the 0402/0201 PDC + Walsin X7R records in data/mlcc.json: MERGED STATE ONLY)
{
  const exp = {
    PDC: { '0402': { code: '15', th: { N: [6.3, 10, 16, 25, 50], K: [50] } }, '0201': { code: '03', th: { L: [6.3, 10, 16, 25, 50] } } },
    Walsin: { '0402': { th: { N: [6.3, 10, 16, 25, 50, 100], E: [50] } }, '0201': { th: { L: [6.3, 10, 16, 25, 50] } } },
  };
  const wsz = wal.segments.find(s => s.id === 'size').options.map(o => o.code);
  for (const [mfr, sizes] of Object.entries(exp)) for (const [sz, e] of Object.entries(sizes)) {
    const r = need(mfr, sz);
    assert.equal(r.mfrSizeCode, mfr === 'PDC' ? e.code : sz);
    if (mfr === 'PDC') assert.equal(pdcSizes[e.code], sz); else assert.ok(wsz.includes(sz));
    assert.deepEqual(Object.fromEntries(r.thickness.map(t => [t.code, t.voltages])), e.th, `${mfr} ${sz} thickness/voltage map`);
    assert.ok(r.thickness.every(t => t.dielectric === 'X7R'));
    assert.ok(r.verified === true && r.source.retrieved === '2026-12-01');
    for (const v of new Set(r.thickness.flatMap(t => t.voltages))) {
      const k = Object.keys(volt).find(k => volt[k] === v);
      const code = mfr === 'PDC' ? e.code : sz;
      const ok = (mfr === 'PDC' ? pdc : wal).constraints.some(c => c.if && c.if.size === code && c.if.voltage === k);
      assert.ok(ok, `${mfr} ${sz} ${v} V constraint`);
      n++;
    }
    // constraints must not offer a voltage the data lacks (both directions)
    const have = new Set(r.thickness.flatMap(t => t.voltages));
    const code = mfr === 'PDC' ? e.code : sz;
    for (const c of (mfr === 'PDC' ? pdc : wal).constraints.filter(c => c.if && c.if.size === code)) assert.ok(have.has(volt[c.if.voltage]), `${mfr} ${sz}: constraint for ${c.if.voltage} but no data`);
    n++;
  }
  // 0402 override L/W for the wider-tolerance thickness
  assert.deepEqual(need('PDC', '0402').thickness.find(t => t.code === 'K').L, { nom: 1, plus: 0.2, minus: 0.2 });
  assert.deepEqual(need('Walsin', '0402').thickness.find(t => t.code === 'E').W, { nom: 0.5, plus: 0.2, minus: 0.2 });
  assert.deepEqual(need('PDC', '0402').BW, { nom: 0.25, plus: 0.05, minus: 0.1 });
  // constructed (not printed) small-size numbers
  eq0(pdc, 'FN15X104K160PNG', { size: '15', dielectric: 'X', value: 100000, tol: 'K', voltage: '160', pack: 'P', thickness: 'N', control: 'G' });
  eq0(pdc, 'FN03X102K160LLG', { size: '03', dielectric: 'X', value: 1000, tol: 'K', voltage: '160', pack: 'L', thickness: 'L', control: 'G' });
  eq0(wal, '0402B104K160CT', { size: '0402', dielectric: 'B', value: 100000, tol: 'K', voltage: '160', term: 'C', pack: 'T' });
  eq0(wal, '0201B102K160CT', { size: '0201', dielectric: 'B', value: 1000, tol: 'K', voltage: '160', term: 'C', pack: 'T' });
  // decode: right maker is the unique top candidate
  const { loadPatterns, decode } = await import('../js/pn.js');
  const { loadData } = await import('../js/core.js');
  const pats = await loadPatterns('./data/'), dat = await loadData('./data/');
  for (const [pn, id] of [['FN15X104K160PNG', 'pdc-fn'], ['FN03X102K160LLG', 'pdc-fn'], ['0402B104K160CT', 'walsin-gp'], ['0201B102K160CT', 'walsin-gp']]) {
    const c = decode(pn, pats, dat);
    assert.equal(c[0]?.patternId, id, `${pn} top candidate`);
    assert.ok(!c[1] || c[1].score < c[0].score, `${pn} tie with ${c[1]?.patternId}`);
    n++;
  }
}
console.log(`pn-selfcheck-psa: OK (${n} checks)`);
