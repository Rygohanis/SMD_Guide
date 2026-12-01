// Self-check for MLCC part-number patterns: rebuild each example from segment codes, assert equality.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'partnumbers');
const load = f => JSON.parse(readFileSync(join(dir, f), 'utf8'));

// pf-3 encode: 2 significant digits + zeros; R decimal point below 10 pF.
function pf3(pf) {
  if (pf < 10) return String(pf).replace('.', 'R');
  const e = String(Math.round(pf)).length - 2;
  return String(Math.round(pf / 10 ** e)) + e;
}
function pf3decode(s) {
  if (s.includes('R')) return parseFloat(s.replace('R', '.'));
  return parseInt(s.slice(0, 2), 10) * 10 ** parseInt(s[2], 10);
}

function build(def, values) {
  let out = '';
  for (const seg of def.segments) {
    if (seg.type === 'literal') { if (!seg.optional) out += seg.code; continue; }
    if (seg.type === 'enum') {
      const v = values[seg.id];
      assert.ok(v !== undefined, `${def.mfr}: missing value for ${seg.id}`);
      assert.ok(seg.options.some(o => o.code === v), `${def.mfr}: code ${v} not an option of ${seg.id}`);
      out += v;
    } else if (seg.type === 'value') {
      assert.equal(seg.encoding, 'pf-3');
      out += pf3(values[seg.id]);
    }
  }
  return out;
}
function constraintFor(def, ctx) {
  return def.constraints.find(c => c.if && Object.entries(ctx).every(([k, v]) => c.if[k] === v) && Object.keys(c.if).length === Object.keys(ctx).length && c.then && 'value.min' in c.then);
}
function checkRange(def, ctx, pf) {
  const c = constraintFor(def, ctx);
  assert.ok(c, `${def.mfr}: no range constraint for ${JSON.stringify(ctx)}`);
  assert.ok(pf >= c.then['value.min'] && pf <= c.then['value.max'], `${def.mfr}: ${pf} pF outside ${c.then['value.min']}..${c.then['value.max']} for ${JSON.stringify(ctx)}`);
}

let n = 0;
const eq = (def, expected, values, rangeCtx) => {
  assert.equal(build(def, values), expected);
  if (rangeCtx) checkRange(def, rangeCtx, values.value);
  n++;
};

// encoding unit tests (examples printed in the datasheets)
assert.equal(pf3(1.8), '1R8'); assert.equal(pf3(1000), '102'); assert.equal(pf3(10000), '103');
assert.equal(pf3(120), '121'); assert.equal(pf3(10), '100'); assert.equal(pf3(220000), '224'); assert.equal(pf3(9.1), '9R1');
assert.equal(pf3decode('1R8'), 1.8); assert.equal(pf3decode('224'), 220000);

// ---- Vishay VJ ----
const vj = load('vishay-vj.json');
assert.equal(vj.example, 'VJ0805Y102KXAAT');
eq(vj, 'VJ0805Y102KXAAT', { size: '0805', dielectric: 'Y', value: 1000, tol: 'K', term: 'X', voltage: 'A', marking: 'A', pack: 'T' }, { dielectric: 'Y', size: '0805', voltage: 'A' });
eq(vj, 'VJ0603A1R8BXAAC', { size: '0603', dielectric: 'A', value: 1.8, tol: 'B', term: 'X', voltage: 'A', marking: 'A', pack: 'C' }, { dielectric: 'A', size: '0603', voltage: 'A' });

// big sizes (constructed from the ordering fields; not listed as examples). Chart: Vishay pp.10-11.
eq(vj, 'VJ1812Y104KXAAT', { size: '1812', dielectric: 'Y', value: 100000, tol: 'K', term: 'X', voltage: 'A', marking: 'A', pack: 'T' }, { dielectric: 'Y', size: '1812', voltage: 'A' });
eq(vj, 'VJ1812Y105KXXAT', { size: '1812', dielectric: 'Y', value: 1000000, tol: 'K', term: 'X', voltage: 'X', marking: 'A', pack: 'T' }, { dielectric: 'Y', size: '1812', voltage: 'X' });
eq(vj, 'VJ2220Y105KXAAT', { size: '2220', dielectric: 'Y', value: 1000000, tol: 'K', term: 'X', voltage: 'A', marking: 'A', pack: 'T' }, { dielectric: 'Y', size: '2220', voltage: 'A' });
eq(vj, 'VJ2220Y104KXEAT', { size: '2220', dielectric: 'Y', value: 100000, tol: 'K', term: 'X', voltage: 'E', marking: 'A', pack: 'T' }, { dielectric: 'Y', size: '2220', voltage: 'E' });

// ---- Yageo CC ----
const yg = load('yageo-cc.json');
assert.equal(yg.example, 'CC0603KRX7R9BB103');
eq(yg, 'CC0603KRX7R9BB103', { size: '0603', tol: 'K', pack: 'R', tc: 'X7R', voltage: '9', procterm: 'BB', value: 10000 }, { tc: 'X7R', size: '0603', voltage: '9' });
eq(yg, 'CC1812KKX7R9BB105', { size: '1812', tol: 'K', pack: 'K', tc: 'X7R', voltage: '9', procterm: 'BB', value: 1000000 }, { tc: 'X7R', size: '1812', voltage: '9' });
eq(yg, 'CC1812KKX7R0BB105', { size: '1812', tol: 'K', pack: 'K', tc: 'X7R', voltage: '0', procterm: 'BB', value: 1000000 }, { tc: 'X7R', size: '1812', voltage: '0' });
eq(yg, 'CC1812KKX7RYBB474', { size: '1812', tol: 'K', pack: 'K', tc: 'X7R', voltage: 'Y', procterm: 'BB', value: 470000 }, { tc: 'X7R', size: '1812', voltage: 'Y' });
eq(yg, 'CC2220KKX7R9BB105', { size: '2220', tol: 'K', pack: 'K', tc: 'X7R', voltage: '9', procterm: 'BB', value: 1000000 }, { tc: 'X7R', size: '2220', voltage: '9' });
eq(yg, 'CC2220KKX7R9BB474', { size: '2220', tol: 'K', pack: 'K', tc: 'X7R', voltage: '9', procterm: 'BB', value: 470000 }, { tc: 'X7R', size: '2220', voltage: '9' });
eq(yg, 'CC0603KRNPO9BN121', { size: '0603', tol: 'K', pack: 'R', tc: 'NPO', voltage: '9', procterm: 'BN', value: 120 }, { tc: 'NPO', size: '0603', voltage: '9' });


// small sizes (constructed from the ordering fields; not listed as examples). Vishay chart p.8, Yageo Table 2 p.4.
eq(vj, 'VJ0402Y102KXAAT', { size: '0402', dielectric: 'Y', value: 1000, tol: 'K', term: 'X', voltage: 'A', marking: 'A', pack: 'T' }, { dielectric: 'Y', size: '0402', voltage: 'A' });
eq(vj, 'VJ0402Y471KXJAT', { size: '0402', dielectric: 'Y', value: 470, tol: 'K', term: 'X', voltage: 'J', marking: 'A', pack: 'T' }, { dielectric: 'Y', size: '0402', voltage: 'J' });
eq(vj, 'VJ0402Y472KXBAT', { size: '0402', dielectric: 'Y', value: 4700, tol: 'K', term: 'X', voltage: 'B', marking: 'A', pack: 'T' }, { dielectric: 'Y', size: '0402', voltage: 'B' });
eq(yg, 'CC0201KRX7R9BB102', { size: '0201', tol: 'K', pack: 'R', tc: 'X7R', voltage: '9', procterm: 'BB', value: 1000 }, { tc: 'X7R', size: '0201', voltage: '9' });
eq(yg, 'CC0201KRX7R7BB104', { size: '0201', tol: 'K', pack: 'R', tc: 'X7R', voltage: '7', procterm: 'BB', value: 100000 }, { tc: 'X7R', size: '0201', voltage: '7' });
eq(yg, 'CC0402KRX7R0BB103', { size: '0402', tol: 'K', pack: 'R', tc: 'X7R', voltage: '0', procterm: 'BB', value: 10000 }, { tc: 'X7R', size: '0402', voltage: '0' });
eq(yg, 'CC0402KRX7R5BB225', { size: '0402', tol: 'K', pack: 'R', tc: 'X7R', voltage: '5', procterm: 'BB', value: 2200000 }, { tc: 'X7R', size: '0402', voltage: '5' });

// the small-size data records must agree with the pattern constraints (voltage codes offered / thickness classes)
{
  const mlcc = JSON.parse(readFileSync(join(dir, '..', 'mlcc.json'), 'utf8')).parts;
  const vjV = { 16: 'J', 25: 'X', 50: 'A', 100: 'B' };
  const ygV = { 6.3: '5', 10: '6', 16: '7', 25: '8', 50: '9', 100: '0' };
  for (const r of mlcc.filter(r => r.mfr === 'Vishay' && r.size === '0402')) {
    for (const t of r.thickness) for (const v of t.voltages) {
      assert.ok(constraintFor(vj, { dielectric: 'Y', size: '0402', voltage: vjV[v] }), `VJ0402 ${v} V has no pattern constraint`); n++;
    }
  }
  for (const r of mlcc.filter(r => r.mfr === 'Yageo' && ['0201', '0402'].includes(r.size))) {
    for (const t of r.thickness) for (const v of t.voltages) {
      const c = constraintFor(yg, { tc: 'X7R', size: r.size, voltage: ygV[v] });
      assert.ok(c, `Yageo ${r.size} ${v} V has no pattern constraint`);
      assert.ok(c.then.thicknessClass.includes(t.code), `Yageo ${r.size} ${v} V: class ${t.code} not in pattern`); n++;
    }
  }
}

// ---- KYOCERA AVX ----
const ax = load('kyocera-avx-x7r.json');
assert.equal(ax.example, '08055A101JAT2A');
eq(ax, '08055A101JAT2A', { size: '0805', voltage: '5', dielectric: 'A', value: 100, tol: 'J', fr: 'A', term: 'T', pack: '2', special: 'A' }, { dielectric: 'A', size: '0805', voltage: '5' });
for (const e of ax.constructedExamples) {
  if (e === '08055C104KAT2A') eq(ax, e, { size: '0805', voltage: '5', dielectric: 'C', value: 100000, tol: 'K', fr: 'A', term: 'T', pack: '2', special: 'A' }, { dielectric: 'C', size: '0805', voltage: '5' });
  if (e === '08055C103MAT2A') eq(ax, e, { size: '0805', voltage: '5', dielectric: 'C', value: 10000, tol: 'M', fr: 'A', term: 'T', pack: '2', special: 'A' }, { dielectric: 'C', size: '0805', voltage: '5' });
}

// every listed example must be among the cases above
for (const [d, ex] of [[vj, vj.examples], [yg, yg.examples], [ax, ax.examples.concat(ax.constructedExamples)]]) {
  for (const e of ex) assert.ok(['VJ0805Y102KXAAT','CC0603KRNPO9BN121','CC0603KRX7R9BB103','08055A101JAT2A','08055C104KAT2A','08055C103MAT2A'].includes(e), `untested example ${e}`);
}
console.log(`pn-selfcheck-mlcc: OK (${n} part numbers rebuilt)`);
