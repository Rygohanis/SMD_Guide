// Self-check for thick-film resistor part-number files.
// Rebuilds every verbatim datasheet example from segment codes and asserts equality.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'partnumbers');
const load = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

// --- value encoders -------------------------------------------------------
// Yageo style r-notation: letter R/K/M is decimal point; trailing zeros dropped.
function rNotation(ohms) {
  let unit = 'R', div = 1;
  if (ohms >= 1e6) { unit = 'M'; div = 1e6; } else if (ohms >= 1e3) { unit = 'K'; div = 1e3; }
  const s = (Math.round(ohms / div * 1e6) / 1e6).toString();
  const [i, f = ''] = s.split('.');
  return i + unit + f;
}
function eiaMul(ohms, sig) { // sig significant digits + multiplier digit  (e.g. 3 -> 2 sig digits + 1 mult)
  const nd = sig - 1;
  if (ohms < Math.pow(10, nd - 1)) { // below 10 ohm for 2 digits: R notation
    const [i, f = ''] = ohms.toString().split('.');
    return (i + 'R' + f).padEnd(sig, '0');
  }
  let exp = 0, m = ohms;
  while (m >= Math.pow(10, nd)) { m /= 10; exp++; }
  assert.equal(Math.round(m), m, `value ${ohms} not representable with ${nd} digits`);
  return String(m) + String(exp);
}

// --- generic builder ------------------------------------------------------
function build(j, sel) {
  let out = '';
  for (const seg of j.segments) {
    if (seg.type === 'literal') { out += seg.code; continue; }
    const v = sel[seg.id];
    if (seg.type === 'enum') {
      if (v === undefined && seg.optional) continue;
      const o = seg.options.find((x) => x.code === v);
      assert.ok(o, `${j.series}: code "${v}" not an option of segment ${seg.id}`);
      out += o.code;
    } else if (seg.type === 'value') {
      assert.ok(typeof v === 'string' && v.length > 0, `${j.series}: missing value`);
      out += v;
    }
  }
  return out;
}
function checkConstraintAllows(j, sel, label) {
  // enforce simple "then" lists: pack/tcr/reel/term/size enumerations
  for (const c of j.constraints) {
    if (!c.if || !c.then) continue;
    const match = Object.entries(c.if).every(([k, want]) =>
      Array.isArray(want) ? want.includes(sel[k]) : sel[k] === want);
    if (!match) continue;
    for (const [k, allowed] of Object.entries(c.then)) {
      if (k.includes('.') || k === 'power') continue;
      if (Array.isArray(allowed) && sel[k] !== undefined)
        assert.ok(allowed.includes(sel[k]), `${label}: ${k}=${sel[k]} violates constraint ${JSON.stringify(c)}`);
    }
  }
}
let n = 0;
function expectPn(j, sel, expected, { stripSpaces = false } = {}) {
  const got = build(j, sel);
  const exp = stripSpaces ? expected.replace(/ /g, '') : expected;
  assert.equal(got, exp, `${j.series}: rebuilt ${got} != ${exp}`);
  checkConstraintAllows(j, sel, expected);
  n++;
}

// --- common schema sanity ---------------------------------------------------
for (const f of ['koa-rk73b.json', 'vishay-crcw.json', 'yageo-rc.json', 'asj-cr.json']) {
  const j = load(f);
  assert.equal(j.schema, 1); assert.equal(j.datasetId, 'res-thickfilm');
  assert.ok(j.example && j.source.url && Array.isArray(j.segments) && Array.isArray(j.constraints), f);
  const ids = j.segments.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, `${f}: duplicate segment ids`);
}

// --- KOA RK73B ---------------------------------------------------------------
{
  const j = load('koa-rk73b.json');
  const sel = { size: '2B', term: 'T', pack: 'TD', value: eiaMul(1000, 3), tol: 'J' };
  assert.equal(sel.value, '102');
  // datasheet prints the segments separated by spaces
  expectPn(j, sel, j.example, { stripSpaces: true });
  expectPn(j, sel, j.examples[0]);
  assert.equal(eiaMul(4.7, 3), '4R7');
  assert.equal(eiaMul(10, 3), '100');
  assert.equal(eiaMul(10000, 3), '103');
}

// --- Vishay CRCW e3 ----------------------------------------------------------
{
  const j = load('vishay-crcw.json');
  expectPn(j, { size: '0603', value: '562R', tol: 'F', tcr: 'K', pack: 'EA' }, j.example);
  expectPn(j, { size: '0603', value: '0000', tol: 'Z', tcr: '0', pack: 'EA' }, j.examples[0]);
  assert.match('562R', /^[0-9RKM]{4}$/);
}

// --- Yageo RC_L --------------------------------------------------------------
{
  const j = load('yageo-rc.json');
  const base = { size: '0603', tol: 'F', pack: 'R', reel: '07' };
  const vals = { 'RC0603FR-07105KL': 105e3, 'RC0603FR-0710K2L': 10.2e3, 'RC0603FR-07113RL': 113,
    'RC0603FR-0711KL': 11e3, 'RC0603FR-0712R1L': 12.1, 'RC0603FR-0712RL': 12,
    'RC0603FR-071K07L': 1070, 'RC0603FR-071M21L': 1.21e6, 'RC0603FR-071ML': 1e6,
    'RC0603FR-071RL': 1, 'RC0603FR-0710ML': 10e6 };
  expectPn(j, { size: '0402', tol: 'J', pack: 'R', reel: '07', value: rNotation(100e3) }, j.example);
  for (const ex of j.examples) {
    assert.ok(ex in vals, `no value mapping for ${ex}`);
    expectPn(j, { ...base, value: rNotation(vals[ex]) }, ex);
  }
  assert.equal(rNotation(97.6), '97R6'); assert.equal(rNotation(9760), '9K76'); assert.equal(rNotation(1e6), '1M');
}

// --- ASJ CR ----------------------------------------------------------------
{
  const j = load('asj-cr.json');
  expectPn(j, { size: '10', value: '000', tol: 'Z', pack: 'K' }, j.example);
  // diagram-stated value encodings (not printed as full part numbers)
  assert.equal(eiaMul(2.2, 3), '2R2'); assert.equal(eiaMul(100, 3), '101');
  assert.equal(eia4(10.2), '10R2'); assert.equal(eia4(10000), '1002');
  function eia4(o) { return o < 100 ? (o.toString().replace('.', 'R')) : eiaMul4(o); }
  function eiaMul4(o) { let e = 0, m = o; while (m >= 1000) { m /= 10; e++; } return String(m) + e; }
}
// --- Big sizes (2010 / 2512 / 1218): constructed codes, NOT datasheet examples ---------------
{
  const sizeCodes = (j) => j.segments.find((x) => x.id === 'size').options.map((o) => o.value);
  const koa = load('koa-rk73b.json');
  for (const [code, size] of [['W2H', '2010'], ['2H', '2010'], ['W3A', '2512'], ['3A', '2512'], ['W3A2', '2512']])
    assert.equal(koa.segments.find((x) => x.id === 'size').options.find((o) => o.code === code)?.value, size, `KOA ${code}`);
  expectPn(koa, { size: 'W2H', term: 'T', pack: 'TD', value: eiaMul(1000, 3), tol: 'J' }, 'RK73BW2HTTD102J');
  expectPn(koa, { size: 'W3A2', term: 'T', pack: 'TD', value: eiaMul(10, 3), tol: 'G' }, 'RK73BW3A2TTD100G');
  // W2H/W3A/W3A2 allow only T termination
  assert.ok(koa.constraints.some((c) => c.if?.size?.includes?.('W3A2') && c.then?.term?.[0] === 'T'));

  const vis = load('vishay-crcw.json');
  for (const s of ['1218', '2010', '2512']) assert.ok(sizeCodes(vis).includes(s), `Vishay ${s}`);
  expectPn(vis, { size: '2010', value: '1K00', tol: 'F', tcr: 'K', pack: 'EF' }, 'CRCW20101K00FKEF');
  expectPn(vis, { size: '2512', value: '0000', tol: 'Z', tcr: '0', pack: 'EG' }, 'CRCW25120000Z0EG');
  expectPn(vis, { size: '1218', value: '100R', tol: 'J', tcr: 'N', pack: 'EK' }, 'CRCW1218100RJNEK');
  const pw = (sz) => vis.constraints.find((c) => c.if?.size === sz && c.then?.power)?.then.power[0];
  assert.equal(pw('2010'), '0.75W'); assert.equal(pw('2512'), '1.0W'); assert.equal(pw('1218'), '1.0W');
  const rng = vis.constraints.find((c) => c.if?.size === '1218' && c.if.tol === 'J');
  assert.equal(rng.then['value.max'], 2200000);

  const yag = load('yageo-rc.json');
  for (const s of ['1218', '2010', '2512']) assert.ok(sizeCodes(yag).includes(s), `Yageo ${s}`);
  expectPn(yag, { size: '2010', tol: 'F', pack: 'K', reel: '07', value: rNotation(10e3) }, 'RC2010FK-0710KL');
  expectPn(yag, { size: '2512', tol: 'J', pack: 'K', reel: '7W', value: rNotation(1e6) }, 'RC2512JK-7W1ML');
  assert.ok(yag.constraints.some((c) => Array.isArray(c.if?.size) && c.if.size.includes('2512') && c.then?.pack?.[0] === 'K'));

  // ASJ: the current datasheet (V.21) has no 2010/2512; the pattern must not offer them
  const asj = load('asj-cr.json');
  assert.deepEqual(sizeCodes(asj), ['0402', '0603', '0805', '1206']);
  n += 0;
}
// --- Small sizes (0402 / 0201): constructed codes, NOT datasheet examples ----------------------
{
  const opt = (j, id, code) => j.segments.find((x) => x.id === id).options.find((o) => o.code === code);
  const koa = load('koa-rk73b.json');
  assert.equal(opt(koa, 'size', '1H')?.value, '0201'); assert.equal(opt(koa, 'size', '1E')?.value, '0402');
  expectPn(koa, { size: '1H', term: 'T', pack: 'TCM', value: eiaMul(10000, 3), tol: 'J' }, 'RK73B1HTTCM103J');
  expectPn(koa, { size: '1E', term: 'T', pack: 'TD', value: eiaMul(4.7, 3), tol: 'G' }, 'RK73B1ETTD4R7G');
  assert.ok(koa.constraints.some((c) => c.if?.size?.includes?.('1H') && c.then?.term?.[0] === 'T'), 'KOA 1H only T termination');
  assert.equal(koa.constraints.find((c) => c.if?.size === '1H' && c.then?.power)?.then.power[0], '0.05W');
  const kr = (tol) => koa.constraints.find((c) => c.if?.size === '1H' && c.if.tol === tol).then['value.ranges'];
  assert.deepEqual(kr('G'), [{ min: 10, max: 1e7, tcr: '+/-200' }]);
  assert.equal(kr('J').length, 2);

  const vis = load('vishay-crcw.json');
  expectPn(vis, { size: '0402', value: '1K00', tol: 'F', tcr: 'K', pack: 'ED' }, 'CRCW04021K00FKED');
  expectPn(vis, { size: '0402', value: '0000', tol: 'Z', tcr: '0', pack: 'EE' }, 'CRCW04020000Z0EE');
  assert.deepEqual(vis.segments.find((x) => x.id === 'size').options.map((o) => o.value).filter((v) => v === '0201'), [], 'Vishay D/CRCW e3 has no 0201');

  const yag = load('yageo-rc.json');
  assert.equal(opt(yag, 'size', '0201')?.value, '0201');
  expectPn(yag, { size: '0201', tol: 'J', pack: 'R', reel: '07', value: rNotation(100e3) }, 'RC0201JR-07100KL');
  expectPn(yag, { size: '0201', tol: 'F', pack: 'R', reel: '13', value: rNotation(4.7) }, 'RC0201FR-134R7L');
  const y0 = yag.constraints.find((c) => c.if?.size === '0201' && c.then?.reel);
  assert.deepEqual(y0.then.pack, ['R']); assert.ok(!y0.then.reel.includes('7W') && !y0.then.reel.includes('3W'));
  const ymax = (tol) => yag.constraints.find((c) => c.if?.size === '0201' && c.if.tol === tol).then;
  assert.deepEqual([ymax('J')['value.max'], ymax('F')['value.max'], ymax('D')['value.max'], ymax('B')['value.min']], [1e7, 1e7, 1e6, 10]);

  // ASJ: 0402 = CR10 is in the pattern; 0201 (CR05) is not offered by the current datasheet
  const asj = load('asj-cr.json');
  expectPn(asj, { size: '10', value: eia4s(10000), tol: 'F', pack: 'K' }, 'CR10-1002-FK');
  expectPn(asj, { size: '10', value: eiaMul(2.2, 3), tol: 'J', pack: 'N' }, 'CR10-2R2-JN');
  function eia4s(o) { let e = 0, m = o; while (m >= 1000) { m /= 10; e++; } return String(m) + e; }
}
console.log(`pn-selfcheck-res: OK (${n} part numbers rebuilt)`);
