// Self-check for metal lead frame MLCC part-number patterns (PDC FE, Murata KRM/KR3, TDK CKG, KEMET KPS, Knowles leaded X7R):
// rebuild every datasheet example from segment codes and cross-check against data/mlcc.metalframe.json.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const base = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (...p) => JSON.parse(readFileSync(join(base, ...p), 'utf8'));
const mf = load('mlcc.metalframe.json').parts;

function pf3(pf) {
  if (pf < 10) return String(pf).replace('.', 'R');
  const e = String(Math.round(pf)).length - 2;
  return String(Math.round(pf / 10 ** e)) + e;
}
function build(def, values) {
  let out = '';
  for (const seg of def.segments) {
    if (seg.type === 'literal') { out += seg.code; continue; }
    const v = values[seg.id];
    if (v === undefined) { assert.ok(seg.optional, `${def.mfr} ${def.series}: missing value for ${seg.id}`); continue; }
    if (seg.type === 'enum') {
      assert.ok(seg.options.some(o => o.code === v), `${def.mfr}: code ${v} not an option of ${seg.id}`);
      assert.ok(!seg.length || v.length === seg.length, `${def.mfr}: ${seg.id} length`);
      out += v;
    } else if (seg.type === 'value') {
      const s = seg.encoding === 'pf-3' ? pf3(v) : '0' + pf3(v); // knowles custom = leading 0 + pf-3
      assert.equal(s.length, seg.length, `${def.mfr}: value length`);
      out += s;
    }
  }
  return out;
}
let n = 0;
const eq = (def, expected, values) => { assert.equal(build(def, values), expected); assert.ok(def.examples.includes(expected)); n++; };

assert.equal(pf3(1000), '102'); assert.equal(pf3(470000), '474'); assert.equal(pf3(10e6), '106'); assert.equal(pf3(0.5), '0R5');

const pdc = load('partnumbers', 'pdc-fe.json');
eq(pdc, 'FE2HX106K500LFKM', { chips: '2', size: 'H', dielectric: 'X', value: 10e6, tol: 'K', voltage: '500', pack: 'L', thickness: 'F', control: 'K', special: 'M' });
for (const lt of ['L', 'J']) assert.ok(pdc.segments.find(s => s.id === 'control').options.some(o => o.code === lt));

const krm = load('partnumbers', 'murata-krm.json');
eq(krm, 'KRM31KR71H225KH01K', { size: '31', tcode: 'K', tc: 'R7', voltage: '1H', value: 2.2e6, tol: 'K', pack: 'K' });
eq(krm, 'KRM31FR61E106KH01K', { size: '31', tcode: 'F', tc: 'R6', voltage: '1E', value: 10e6, tol: 'K', pack: 'K' });
eq(krm, 'KRM55WR7YA476MH01L', { size: '55', tcode: 'W', tc: 'R7', voltage: 'YA', value: 47e6, tol: 'M', pack: 'L' });

const kr3 = load('partnumbers', 'murata-kr3.json');
eq(kr3, 'KR355LD72E474KH01K', { size: '55', tcode: 'L', tc: 'D7', voltage: '2E', value: 470000, tol: 'K', pack: 'K' });
eq(kr3, 'KR355QD72E105KH01K', { size: '55', tcode: 'Q', tc: 'D7', voltage: '2E', value: 1e6, tol: 'K', pack: 'K' });
eq(kr3, 'KR355TD72E155MH01K', { size: '55', tcode: 'T', tc: 'D7', voltage: '2E', value: 1.5e6, tol: 'M', pack: 'K' });
eq(kr3, 'KR355WD72E225MH01K', { size: '55', tcode: 'W', tc: 'D7', voltage: '2E', value: 2.2e6, tol: 'M', pack: 'K' });

const tdk = load('partnumbers', 'tdk-ckg.json');
eq(tdk, 'CKG57NC0G2J144K500JH', { size: '57', struct: 'N', dielectric: 'C0G', voltage: '2J', value: 140000, tol: 'K', thickness: '500', pack: 'J' });
eq(tdk, 'CKG32KC0G3A102J335AH', { size: '32', struct: 'K', dielectric: 'C0G', voltage: '3A', value: 1000, tol: 'J', thickness: '335', pack: 'A' });
eq(tdk, 'CKG45KC0G2J333J290JH', { size: '45', struct: 'K', dielectric: 'C0G', voltage: '2J', value: 33000, tol: 'J', thickness: '290', pack: 'J' });
eq(tdk, 'CKG45NC0G2J663J500JH', { size: '45', struct: 'N', dielectric: 'C0G', voltage: '2J', value: 66000, tol: 'J', thickness: '500', pack: 'J' });

const kem = load('partnumbers', 'kemet-kps.json');
eq(kem, 'C1210C475M5R1C', { size: '1210', value: 4.7e6, tol: 'M', voltage: '5', chips: '1', finish: 'C' });
eq(kem, 'C1210C224K5R2C', { size: '1210', value: 220000, tol: 'K', voltage: '5', chips: '2', finish: 'C' });
eq(kem, 'C2220C476M3R2C', { size: '2220', value: 47e6, tol: 'M', voltage: '3', chips: '2', finish: 'C' });

const kno = load('partnumbers', 'knowles-leaded-x7r.json');
eq(kno, '2220B1K00104JXTU', { size: '2220', term: 'B', voltage: '1K0', value: 100000, tol: 'J', dielectric: 'X', pack: 'T', mount: 'U' });

// ---- cross-checks against data/mlcc.metalframe.json ----
// TDK: thickness code in the PN must equal the T of the record for that size + structure.
for (const c of tdk.constraints.filter(c => c.if)) {
  const rec = mf.find(p => p.mfr === 'TDK' && p.mfrSizeCode === `CKG${c.if.size}${c.if.struct}`);
  assert.ok(rec, `no TDK record for CKG${c.if.size}${c.if.struct}`);
  assert.equal(String(Math.round(rec.thickness[0].T.nom * 100)), c.then.thickness[0]);
  n++;
}
// Murata KR3: T code -> T nominal, chips, voltages
const krT = { L: 2.8, Q: 3.7, T: 4.8, W: 6.4 };
for (const c of kr3.constraints.filter(c => c.if)) {
  const th = mf.filter(p => p.series === 'KR3' && p.chips === c.then.chips).flatMap(p => p.thickness).find(t => t.code === c.if.tcode);
  assert.ok(th, `no KR3 thickness ${c.if.tcode}`);
  assert.equal(th.T.nom, krT[c.if.tcode]);
  const v = { '2E': 250, '2W': 450, '2J': 630 };
  assert.deepEqual(th.voltages, c.then.voltage.map(x => v[x]));
  n++;
}
// KEMET: every size in the PN exists for 1 and 2 chips
for (const o of kem.segments.find(s => s.id === 'size').options)
  for (const ch of [1, 2]) { assert.ok(mf.some(p => p.mfr === 'KEMET' && p.size === o.code && p.chips === ch)); n++; }
// PDC: 5 sizes x L/J x 1/2 chips, size letter + chip digit match mfrSizeCode
for (const o of pdc.segments.find(s => s.id === 'size').options)
  for (const lt of ['L', 'J']) for (const ch of [1, 2]) {
    assert.ok(mf.some(p => p.mfr === 'PDC' && p.size === o.value && p.leadType === lt && p.chips === ch && p.mfrSizeCode === `${ch}${o.code}`), `PDC ${o.value} ${lt} ${ch}`); n++;
  }
// Every record has the required fields and a cited source
for (const p of mf) { assert.ok(p.source && p.source.url && p.source.page, `${p.mfr} ${p.size} source`); assert.ok(p.L && p.W, `${p.mfr} ${p.size} L/W`); assert.ok(['L', 'J', 'S', 'tab'].includes(p.leadType)); n++; }

console.log(`pn-selfcheck-metalframe: OK (${n} checks)`);
