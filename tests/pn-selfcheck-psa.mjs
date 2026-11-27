// Self-check for PSA-group (PDC FN, Walsin General Purpose) MLCC part-number patterns:
// rebuild every example from segment codes, and cross-check thickness constraints against data/mlcc.json.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const base = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (...p) => JSON.parse(readFileSync(join(base, ...p), 'utf8'));
const mlcc = load('mlcc.json').parts;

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
  const rec = mlcc.find(p => p.mfr === 'PDC' && p.size === pdcSizes[c.if.size]);
  assert.ok(rec, `no PDC mlcc record for ${c.if.size}`);
  const exp = rec.thickness.filter(t => t.voltages.includes(volt[c.if.voltage])).map(t => t.code);
  assert.deepEqual(c.then.thickness, exp);
  for (const t of c.then.thickness) assert.ok(thOpts.has(t));
  n++;
}
for (const c of wal.constraints.filter(c => c.if)) {
  const rec = mlcc.find(p => p.mfr === 'Walsin' && p.size === c.if.size);
  assert.ok(rec, `no Walsin mlcc record for ${c.if.size}`);
  const exp = rec.thickness.filter(t => t.voltages.includes(volt[c.if.voltage])).map(t => t.code);
  assert.deepEqual(c.then.thicknessClass, exp);
  n++;
}
console.log(`pn-selfcheck-psa: OK (${n} checks)`);
