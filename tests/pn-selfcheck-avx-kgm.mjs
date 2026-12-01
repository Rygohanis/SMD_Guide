// Self-check for the KYOCERA AVX KGM part-number pattern (data/partnumbers/kyocera-avx-kgm.json).
// - rebuilds every example from its segment codes
// - checks size/thickness/voltage/packaging constraints against the KGM records in data/mlcc.json
// - checks that every example decodes with KGM as the unique top candidate (KGM codes resemble Murata GRM)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
import { loadPatterns, decode } from '../js/pn.js';
import { loadData } from '../js/core.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const def = JSON.parse(readFileSync(join(root, 'data', 'partnumbers', 'kyocera-avx-kgm.json'), 'utf8'));
const idx = JSON.parse(readFileSync(join(root, 'data', 'partnumbers', 'index.json'), 'utf8'));
assert.ok(idx.files.includes('kyocera-avx-kgm.json'), 'kyocera-avx-kgm.json missing from index.json (run node scripts/build-pn-index.mjs)');
assert.ok(idx.files.includes('kyocera-avx-x7r.json'), 'classic AVX pattern must stay');

const pf3 = (pf) => { if (pf < 10) return String(pf).replace('.', 'R'); const e = String(Math.round(pf)).length - 2; return String(Math.round(pf / 10 ** e)) + e; };
const pf3decode = (s) => parseInt(s.slice(0, 2), 10) * 10 ** parseInt(s[2], 10);

function build(values) {
  let out = '';
  for (const seg of def.segments) {
    if (seg.type === 'literal') { out += seg.code; continue; }
    if (seg.type === 'enum') {
      const v = values[seg.id];
      assert.ok(seg.options.some((o) => o.code === v), `code ${v} is not an option of ${seg.id}`);
      out += v;
    } else out += pf3(values[seg.id]);
  }
  return out;
}
// split a part number back into segment codes using the fixed segment lengths
function split(pn) {
  const vals = {}; let i = 0;
  for (const seg of def.segments) {
    const len = seg.type === 'literal' ? seg.code.length : seg.length;
    const tok = pn.slice(i, i + len); i += len;
    if (seg.type === 'literal') assert.equal(tok, seg.code, `literal ${seg.id}`);
    else vals[seg.id] = tok;
  }
  assert.equal(i, pn.length, `${pn}: trailing characters`);
  return vals;
}

// ---- records (data + optional staging) ----
const mlcc = JSON.parse(readFileSync(join(root, 'data', 'mlcc.json'), 'utf8')).parts;
let recs = mlcc.filter((p) => p.mfr === 'KYOCERA AVX' && p.series.startsWith('KGM'));

const sizeSeg = def.segments.find((s) => s.id === 'size');
const voltSeg = def.segments.find((s) => s.id === 'voltage');
const vcode = Object.fromEntries(voltSeg.options.map((o) => [parseFloat(o.value), o.code]));
const cons = (ctx) => def.constraints.find((c) => c.if && Object.keys(c.if).length === Object.keys(ctx).length && Object.entries(ctx).every(([k, v]) => c.if[k] === v));
let n = 0;

// every KGM record: mfrSizeCode = KGM + size code, thickness letters + voltages + packaging agree with the pattern
for (const r of recs) {
  const so = sizeSeg.options.find((o) => o.value === r.size);
  assert.ok(so, `size ${r.size} is not an option of the pattern`);
  assert.equal(r.mfrSizeCode, 'KGM' + so.code, `mfrSizeCode ${r.mfrSizeCode}`);
  const sc = cons({ size: so.code });
  assert.deepEqual([...sc.then.thickness].sort(), r.thickness.map((t) => t.code).sort(), `KGM${so.code}: thickness letters`);
  for (const t of r.thickness) {
    const c = cons({ size: so.code, thickness: t.code });
    assert.ok(c, `KGM${so.code} ${t.code}: no constraint`);
    assert.deepEqual([...c.then.voltage].sort(), t.voltages.map((v) => vcode[v]).sort(), `KGM${so.code} ${t.code}: voltages`);
    for (const p of c.then.pack) assert.ok(def.segments.find((s) => s.id === 'pack').options.some((o) => o.code === p), `pack ${p}`);
    assert.equal(def.derived.maxThicknessMmBySizeCodeAndLetter[so.code][t.code], t.T.nom, `KGM${so.code} ${t.code}: max T`);
    n++;
  }
}
// the pattern covers exactly the sizes in the data
assert.deepEqual(sizeSeg.options.map((o) => o.value).sort(), [...new Set(recs.map((r) => r.size))].sort(), 'sizes: pattern vs data');
// the size code table of the datasheet
assert.deepEqual(Object.fromEntries(sizeSeg.options.map((o) => [o.code, o.value])),
  { '02': '01005', '03': '0201', '05': '0402', '15': '0603', '21': '0805', '31': '1206', '32': '1210', '43': '1812', '44': '1825', '55': '2220', '56': '2225' });

// ---- examples: rebuild, check constraints, decode ----
const all = [def.example, ...def.examples, ...def.constructedExamples];
const patterns = await loadPatterns('./data/');
const dataset = await loadData('./data/');
for (const pn of new Set(all)) {
  const v = split(pn);
  v.value = pf3decode(v.value);
  assert.equal(build(v), pn, 'rebuild');
  const t = cons({ size: v.size, thickness: v.thickness });
  assert.ok(t, `${pn}: no size+thickness constraint`);
  assert.ok(cons({ size: v.size }).then.thickness.includes(v.thickness), `${pn}: thickness letter not offered for the size`);
  assert.ok(t.then.voltage.includes(v.voltage), `${pn}: voltage ${v.voltage} not offered for this thickness letter`);
  assert.ok(t.then.pack.includes(v.pack), `${pn}: packaging ${v.pack} not allowed for this thickness letter`);
  const cands = decode(pn, patterns, dataset);
  const best = cands[0];
  assert.equal(best?.patternId, 'kyocera-avx-kgm', `${pn}: top decode is ${best?.patternId}`);
  assert.equal(cands.filter((c) => c.score === best.score).length, 1, `${pn}: tie in decode ranking: ${cands.map((c) => c.patternId + ':' + c.score).join(',')}`);
  assert.ok(!cands.some((c) => c.patternId === 'murata-grm'), `${pn}: also decodes as Murata GRM`);
  assert.equal(best.violations?.length ?? 0, 0, `${pn}: violations ${JSON.stringify(best.violations)}`);
  n++;
}
// every size is represented by at least one example
for (const o of sizeSeg.options) assert.ok(all.some((pn) => pn.slice(3, 5) === o.code), `no example for size ${o.code}`);
// the template as printed
assert.equal(def.example, 'KGM03AR71E101MN');
assert.equal(def.exampleIsVerbatim, false);
// pf-3 unit
assert.equal(pf3(100), '101'); assert.equal(pf3(1000000), '105'); assert.equal(pf3(10000), '103'); assert.equal(pf3(47), '470');
console.log(`pn-selfcheck-avx-kgm: OK (${n} checks, ${all.length} examples, ${recs.length} KGM records)`);
