// Self-check for the Walsin WR (general purpose thick film) part-number pattern.
// Rebuilds the sheet example from segment codes, rebuilds constructed codes for every size,
// and cross-checks the size enum against the dimension records in data/resistors.thickfilm.json.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (...p) => JSON.parse(fs.readFileSync(path.join(root, ...p), 'utf8'));
const j = load('partnumbers', 'walsin-wr.json');
const res = load('resistors.thickfilm.json').parts.filter((p) => p.mfr === 'Walsin' && p.series === j.series);

assert.equal(j.schema, 1); assert.equal(j.datasetId, 'res-thickfilm'); assert.equal(j.mfr, 'Walsin');
assert.ok(j.source.url && j.source.rev);
const ids = j.segments.map((s) => s.id);
assert.equal(new Set(ids).size, ids.length, 'duplicate segment ids');

// 3-digit (eia-3, J / jumper) and 4-character (eia-4, F) value encoders, R = decimal point
function eia(ohms, digits) {
  const nd = digits - 1;                                  // significant digits
  if (ohms === 0) return '0'.repeat(digits);
  if (digits === 4 && ohms < 100) return ohms.toFixed(ohms < 10 ? 2 : 1).replace('.', 'R');  // 3 sig digits, R = decimal point (82R0, 4R70)
  if (digits === 3 && ohms < 10) return String(ohms).replace('.', 'R').padEnd(3, '0');          // 4R7
  let m = ohms, e = 0;
  while (m >= Math.pow(10, nd)) { m /= 10; e++; }
  assert.equal(Math.round(m), m, `${ohms} not representable`);
  return String(m) + e;
}
// the sheet's printed examples
assert.equal(eia(4.7, 3), '4R7'); assert.equal(eia(10, 3), '100'); assert.equal(eia(220, 3), '221'); assert.equal(eia(0, 3), '000');
assert.equal(eia(102, 4), '1020'); assert.equal(eia(37400, 4), '3742'); assert.equal(eia(82, 4), '82R0');

function build(sel) {
  let out = '';
  for (const seg of j.segments) {
    const v = sel[seg.id];
    assert.ok(v !== undefined, `missing ${seg.id}`);
    if (seg.type === 'enum') {
      assert.ok(seg.options.some((o) => o.code === v), `${seg.id}: ${v} not an option`);
      assert.ok(!seg.length || v.length === seg.length, `${seg.id} length`);
    }
    out += v;
  }
  return out;
}
let n = 0;
const expect = (sel, pn) => { assert.equal(build(sel), pn); n++; };

// datasheet example: WR12 | X | 472_ | J | T | L
expect({ size: 'WR12', type: 'X', value: '472', tol: 'J', pack: 'T', term: 'L' }, j.example.replace(/\s+/g, ''));
assert.equal(j.exampleIsVerbatim, false); assert.ok(j.constructedExampleNote);

// size enum vs data: every WR record in the dataset has an option, and the code is the record's mfrSizeCode
const sizeSeg = j.segments.find((s) => s.id === 'size');
assert.ok(res.length >= 4, 'expected Walsin WR dimension records');
for (const r of res) {
  const o = sizeSeg.options.find((x) => x.value === r.size);
  assert.ok(o, `no pattern option for Walsin WR size ${r.size}`);
  assert.equal(o.code, r.mfrSizeCode, `size code ${r.size}`);
  n++;
}
// sheet table: WR10 1210, WR12 1206, WR08 0805, WR06 0603, WR04 0402
assert.deepEqual(Object.fromEntries(sizeSeg.options.map((o) => [o.code, o.value])),
  { WR04: '0402', WR06: '0603', WR08: '0805', WR12: '1206', WR10: '1210' });

// constructed codes for every size / tolerance / type combination the sheet allows
for (const [code] of Object.entries({ WR04: 0, WR06: 0, WR08: 0, WR12: 0, WR10: 0 })) {
  expect({ size: code, type: 'X', value: eia(4700, 3), tol: 'J', pack: 'T', term: 'L' }, `${code}X472JTL`);
  expect({ size: code, type: 'X', value: eia(10000, 4), tol: 'F', pack: 'T', term: 'L' }, `${code}X1002FTL`);
  expect({ size: code, type: 'W', value: eia(4.7, 4), tol: 'F', pack: 'T', term: 'L' }, `${code}W4R70FTL`);
  expect({ size: code, type: 'X', value: eia(0, 3), tol: 'P', pack: 'T', term: 'L' }, `${code}X000PTL`);
}

// constraint sanity
const cons = j.constraints;
const has = (pred) => cons.some(pred);
assert.ok(has((c) => c.if?.tol?.includes?.('J') && c.then?.['value.encoding'] === 'eia-3'));
assert.ok(has((c) => c.if?.tol === 'F' && c.then?.['value.encoding'] === 'eia-4'));
assert.ok(has((c) => c.if?.type === 'W' && c.then?.tol?.[0] === 'F' && c.then.tol.length === 1));
assert.ok(has((c) => c.if?.tol === 'P' && c.then?.value?.[0] === '000'));
assert.ok(has((c) => Array.isArray(c.if?.pack) && c.if.pack.join() === 'H,D,A' && c.then?.size?.[0] === 'WR04'));
const pw = (s) => cons.find((c) => c.if?.size === s && c.then?.power)?.then.power[0];
assert.deepEqual(['WR10', 'WR12', 'WR08', 'WR06', 'WR04'].map(pw), ['1/3W', '1/4W', '1/8W', '1/10W', '1/16W']);
const rng = (t, tol) => cons.find((c) => c.if?.type === t && c.if.tol === tol)?.then['value.ranges'];
assert.deepEqual(rng('X', 'J'), [{ min: 1, max: 1e7 }]);
assert.deepEqual(rng('X', 'F'), [{ min: 10, max: 1e6 }]);
assert.equal(rng('W', 'F').length, 2);
n += 8;
console.log(`pn-selfcheck-walsin-wr: OK (${n} checks)`);
