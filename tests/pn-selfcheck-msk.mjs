// Self-check for Murata GRM, Samsung CL and Knowles Syfer X7R part-number patterns:
// rebuild each example from segment codes and assert equality; check thickness decoding against data/mlcc.json.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const pn = (f) => load('data/partnumbers/' + f);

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
    assert.ok(v !== undefined, `${def.mfr}: missing value for ${seg.id}`);
    if (seg.type === 'enum') {
      assert.ok(seg.options.some((o) => o.code === v), `${def.mfr}: code ${v} not an option of ${seg.id}`);
      out += v;
    } else if (seg.type === 'value' && seg.encoding === 'pf-3') out += pf3(v);
    else if (seg.type === 'value' && seg.encoding === 'custom' && def.mfr === 'Knowles') out += '0' + pf3(v);
    else if (seg.type === 'value') { assert.equal(v.length, seg.length); out += v; }
  }
  return out;
}
let n = 0;
const eq = (def, expected, values) => { assert.equal(build(def, values), expected); assert.ok(def.examples.includes(expected) || def.example === expected, `${expected} not listed as example`); n++; };

// ---- Murata ----
const mu = pn('murata-grm.json');
assert.equal(mu.example, 'GRM21BR71E105KA99L');
eq(mu, 'GRM21BR71H104KA01L', { size: '21', thickness: 'B', temp: 'R7', voltage: '1H', value: 100000, tol: 'K', spec: 'A01', pack: 'L' });
eq(mu, 'GRM21BR71E105KA99L', { size: '21', thickness: 'B', temp: 'R7', voltage: '1E', value: 1000000, tol: 'K', spec: 'A99', pack: 'L' });
eq(mu, 'GRM188R71C104KA01D', { size: '18', thickness: '8', temp: 'R7', voltage: '1C', value: 100000, tol: 'K', spec: 'A01', pack: 'D' });
eq(mu, 'GRM31CR72A225KA73L', { size: '31', thickness: 'C', temp: 'R7', voltage: '2A', value: 2200000, tol: 'K', spec: 'A73', pack: 'L' });
eq(mu, 'GRM55DR72E105KW01L', { size: '55', thickness: 'D', temp: 'R7', voltage: '2E', value: 1000000, tol: 'K', spec: 'W01', pack: 'L' });
eq(mu, 'GRM55DR73A104KW01L', { size: '55', thickness: 'D', temp: 'R7', voltage: '3A', value: 100000, tol: 'K', spec: 'W01', pack: 'L' });
// 1812 is constructed (no GRM43 sheet read): build only, not listed as an example
assert.equal(build(mu, { size: '43', thickness: 'D', temp: 'R7', voltage: '2E', value: 220000, tol: 'K', spec: 'W01', pack: 'L' }), 'GRM43DR72E224KW01L'); n++;
eq(mu, 'GRM31MR71H105KA88L', { size: '31', thickness: 'M', temp: 'R7', voltage: '1H', value: 1000000, tol: 'K', spec: 'A88', pack: 'L' });

// thickness code -> T must agree with data/mlcc.json (nominal, or max for max-only entries)
const mlcc = load('data/mlcc.json').parts;
const sizeMap = { Murata: { '18': '0603', '21': '0805', '31': '1206', '32': '1210', '43': '1812', '55': '2220' }, Samsung: { '10': '0603', '21': '0805', '31': '1206', '32': '1210' } };
const T = (d) => d.nom;
for (const [def, key] of [[mu, 'thicknessCodeToT'], [pn('samsung-cl.json'), 'thicknessByCode']]) {
  const rows = mlcc.filter((p) => p.mfr === def.mfr);
  // 4 base sizes (0603-1210) + Murata 1812/2220 once merged; Samsung CL has no 1812/2220 X7R lineup in its catalog
  assert.ok(rows.length >= 4 && rows.length <= Object.keys(sizeMap[def.mfr]).length, `${def.mfr}: unexpected record count ${rows.length} in mlcc.json`);
  for (const p of rows) {
    const sc = Object.entries(sizeMap[def.mfr]).find(([, s]) => s === p.size)[0];
    assert.equal(p.mfrSizeCode, sc);
    for (const t of p.thickness) {
      if (def.mfr === 'Murata') {
        const nominal = def.derived[key][t.code];
        assert.ok(nominal !== undefined, `Murata code ${t.code} unknown`);
        assert.ok(T(t.T) >= nominal && T(t.T) <= nominal + 0.25, `Murata ${p.size} ${t.code}: T ${T(t.T)} vs nominal ${nominal}`);
        const c = def.constraints.find((x) => x.if && x.if.size === sc && x.if.temp === 'R7');
        if (c) assert.ok(c.then.thickness.includes(t.code), `Murata ${p.size}: ${t.code} not in constraint`);   // 43/55 have none (partial lineup)
      } else {
        const entry = def.derived[key][sc][t.code];
        assert.ok(entry, `Samsung ${p.size}: code ${t.code} not in thickness table`);
        assert.equal(parseFloat(entry), T(t.T), `Samsung ${p.size} ${t.code}`);
        const c = def.constraints.find((x) => x.if && x.if.size === sc && x.if.diel === 'B');
        assert.ok(c.then.thickness.includes(t.code), `Samsung ${p.size}: ${t.code} not in constraint`);
      }
      n++;
    }
  }
}

// Murata 1812/2220: no thickness constraint. The catalog lists "only a portion of the lineup", so a constraint
// read from it would reject real parts. The ordering-information section does not restrict T per size.
for (const sc of ['43', '55']) { assert.ok(!mu.constraints.some((x) => x.if && x.if.size === sc), `no constraint for ${sc}`); n++; }

// ---- Samsung ----
const sa = pn('samsung-cl.json');
assert.equal(sa.example, 'CL10A106MQ8NNNC');
eq(sa, 'CL10A106MQ8NNNC', { size: '10', diel: 'A', value: 10000000, tol: 'M', voltage: 'Q', thickness: '8', electrode: 'N', product: 'N', control: 'N', pack: 'C' });
eq(sa, 'CL21B104KBCNNNC', { size: '21', diel: 'B', value: 100000, tol: 'K', voltage: 'B', thickness: 'C', electrode: 'N', product: 'N', control: 'N', pack: 'C' });

// ---- Knowles ----
const kn = pn('knowles-syfer-x7r.json');
eq(kn, '1210Y1000103JXT', { size: '1210', term: 'Y', voltage: '100', value: 10000, tol: 'J', diel: 'X', pack: 'T' });
// 1812 / 2220 are size options of the same ordering information (constructed, build only)
assert.equal(build(kn, { size: '1812', term: 'Y', voltage: '630', value: 100000, tol: 'K', diel: 'X', pack: 'R' }), '1812Y6300104KXR'); n++;
assert.equal(build(kn, { size: '2220', term: 'J', voltage: '1K0', value: 22000, tol: 'M', diel: 'X', pack: 'T' }), '2220J1K00223MXT'); n++;
assert.equal('0' + pf3(100), '0101'); // datasheet: 0101 = 100 pF
n++;

console.log(`pn-selfcheck-msk: ${n} checks passed`);
