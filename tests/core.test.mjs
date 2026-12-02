// node tests/core.test.mjs  → prints stats tables for hand-checking and asserts basics.
import assert from 'node:assert/strict';
import { loadData, select, stats, ipc7351, datasetSizes, buildIndex, parseQuery, searchSheets } from '../js/core.js';

const data = await loadData();
let fails = 0;
const check = (name, fn) => { try { fn(); } catch (e) { fails++; console.error('FAIL', name, e.message); } };

for (const cat of ['res-thickfilm', 'mlcc']) {
  for (const size of datasetSizes(data, cat)) {
    for (const v of cat === 'mlcc' ? [null, 16, 50] : [null]) {
      const recs = select(data, cat, size, { voltage: v });
      const s = stats(recs);
      console.log(`\n${cat} ${size}${v ? ' @' + v + 'V' : ''}  (${recs.length} mfrs)`);
      for (const r of recs) {
        const ipc = ipc7351(r);
        console.log(`  ${r.mfr.padEnd(12)} L ${fmt(r.L)}  W ${fmt(r.W)}  H ${fmt(r.H)}  ipcB ${ipc ? `${ipc.padX}x${ipc.padY} g${ipc.gap}` : '-'}`);
      }
      for (const d of ['L', 'W', 'H']) if (s[d]) console.log(`  ${d}: avg ${s[d].avgNom}  min ${s[d].minOfMins}  max ${s[d].maxOfMaxes}`);
      check(`${cat} ${size} has data`, () => assert.ok(recs.length > 0));
      for (const d of ['L', 'W', 'H']) if (s[d]) check(`${cat} ${size} ${d} min<=avg<=max`, () => {
        if (s[d].minOfMins != null) assert.ok(s[d].minOfMins <= s[d].avgNom);
        assert.ok(s[d].avgNom <= s[d].maxOfMaxes);
      });
    }
  }
}
// Hand-checked anchor: KOA 0603 L 1.6±0.2 → min 1.4 / max 1.8
check('KOA 0603 L range', () => {
  const k = select(data, 'res-thickfilm', '0603').find((r) => r.mfr === 'KOA');
  assert.equal(k.L.min, 1.4); assert.equal(k.L.max, 1.8);
});
// ---- search
const sheets = buildIndex(data);
const q = (t) => parseQuery(t, data);
const hits = (t) => searchSheets(sheets, q(t)).map((s) => s.id);
console.log('\nindex:', sheets.length, 'sheets');
for (const t of ['0805', 'yageo mlcc', '2012', 'thick film 1206', 'avx 50v', 'kyocera 0603', 'koa mlcc', 'sot23', 'shunt', 'isabellenhütte', 'vishay 1210 res', '']) console.log(`  "${t}" →`, JSON.stringify(q(t).chips.map((c) => c.type + ':' + c.value)), hits(t).join(' '));
check('0805 → 2 sheets', () => assert.deepEqual(hits('0805').sort(), ['mlcc/0805', 'res-thickfilm/0805']));
// 0201 collision: metric 0603 (= imperial 0201) vs imperial 0603. Uses an in-memory EIA table so it holds even if data changes.
{
  const d2 = { ...data, eia: { ...data.eia, sizes: [{ imperial: '0201', metric: '0603', L: 0.6, W: 0.3 }, ...data.eia.sizes.filter((z) => z.imperial !== '0201')] } };
  const q2 = (t) => parseQuery(t, d2).sizes;
  check('bare 0603 = imperial 0603', () => assert.deepEqual(q2('0603'), ['0603']));
  check('0201 = imperial 0201', () => assert.deepEqual(q2('0201'), ['0201']));
  check('0603m = imperial 0201', () => assert.deepEqual(q2('0603m'), ['0201']));
  check('0603 metric = imperial 0201', () => assert.deepEqual(q2('0603 metric'), ['0201']));
  check('0603 mm = imperial 0201', () => assert.deepEqual(q2('0603 mm'), ['0201']));
  check('0.6x0.3 = imperial 0201', () => assert.deepEqual(q2('0.6x0.3'), ['0201']));
  check('1.6 x 0.8 mm = imperial 0603', () => assert.deepEqual(q2('1.6 x 0.8 mm'), ['0603']));
  check('1608 = imperial 0603', () => assert.deepEqual(q2('1608'), ['0603']));
  check('0603 yageo mlcc keeps facets', () => { const r = parseQuery('0603 yageo mlcc', d2); assert.deepEqual(r.sizes, ['0603']); assert.deepEqual(r.mfrs, ['Yageo']); });
}
check('metric 2012 → 0805', () => assert.deepEqual(q('2012').sizes, ['0805']));
check('yageo mlcc', () => assert.equal(hits('yageo mlcc').length, new Set(data.datasets.mlcc.parts.filter((p) => p.mfr === 'Yageo').map((p) => p.size)).size));
check('thick film 1206', () => assert.deepEqual(hits('thick film 1206'), ['res-thickfilm/1206']));
check('koa mlcc → none', () => assert.equal(hits('koa mlcc').length, 0));
check('sot23 → planned', () => assert.deepEqual(hits('sot23'), ['sot-23']));
check('isabellenhütte → mfr', () => assert.deepEqual(q('isabellenhütte').mfrs, ['Isabellenhuette']));
check('avx 50v → mlcc only', () => assert.ok(hits('avx 50v').every((h) => h.startsWith('mlcc/'))));
check('empty → one live sheet per dataset × size', () => assert.equal(hits('').length, Object.keys(data.datasets).reduce((n, id) => n + datasetSizes(data, id).length, 0)));
check('j-lead 2220 → leaded sheet', () => assert.deepEqual(hits('j-lead 2220'), ['mlcc-metal-frame/2220']));
check('PDC FE H unknown (Table I unmapped)', () => {
  const p = select(data, 'mlcc-metal-frame', '1210', { leadType: 'J', chips: 1 }).find((r) => r.mfr === 'PDC');
  assert.equal(p.H, null); assert.ok(p.options.length > 1);
});
check('KEMET 1210 J1 H = 3.35±0.10', () => {
  const k = select(data, 'mlcc-metal-frame', '1210', { leadType: 'J', chips: 1 }).find((r) => r.mfr === 'KEMET');
  assert.equal(k.H.min, 3.25); assert.equal(k.H.max, 3.45); assert.equal(k.term.nom, 0.8);
});
// ---- shunts: the value picks terminal length b and the maker's pad (datasheet values, hand-checked)
const shunt = (size, r, mfr, series) => select(data, 'shunt-lowohm', size, { resistance: r }).find((x) => x.mfr === mfr && (!series || x.series === series));
check('Vishay WSLP2010 2 mΩ: T 1.47, pad 2.36×3.05 gap 1.40', () => {
  const v = shunt('2010', 2, 'Vishay');
  assert.equal(v.term.nom, 1.47); assert.deepEqual([v.land.padX, v.land.padY, v.land.gap], [2.36, 3.05, 1.4]);
});
check('Vishay WSLP2010 7 mΩ: T 0.508, pad 1.40 gap 3.30', () => {
  const v = shunt('2010', 7, 'Vishay');
  assert.equal(v.term.nom, 0.508); assert.deepEqual([v.land.padX, v.land.gap], [1.4, 3.3]);
});
check('Isabellenhütte FMP 2 mΩ: A 0.7, pad 1.25×2.44 gap 3.28; not offered at 7 mΩ', () => {
  const i = shunt('2010', 2, 'Isabellenhuette');
  assert.equal(i.term.nom, 0.7); assert.deepEqual([i.land.padX, i.land.padY, i.land.gap], [1.25, 2.44, 3.28]);
  assert.equal(shunt('2010', 7, 'Isabellenhuette').unavailable, true);
});
check('KOA TLR2HW: t and d follow the value', () => {
  assert.equal(shunt('2010', 0.5, 'KOA').H.nom, 0.7); assert.equal(shunt('2010', 1, 'KOA').H.nom, 0.65); assert.equal(shunt('2010', 2, 'KOA').H.nom, 0.6);
  assert.equal(shunt('2010', 2, 'KOA').term.nom, 1.5); assert.equal(shunt('2010', 8, 'KOA').term.nom, 0.5);
  assert.equal(shunt('2010', 2.5, 'KOA').land.gap, 1.3);
});
check('KOA 2512 2 mΩ: TLR3AP and TLR3APS need different pads', () => {
  const a = shunt('2512', 2, 'KOA', 'TLR3AP'), s = shunt('2512', 2, 'KOA', 'TLR3APS');
  assert.deepEqual([a.term.nom, a.land.padX, a.land.gap], [2.5, 3.25, 1.05]);
  assert.deepEqual([s.term.nom, s.land.padX, s.land.gap], [1.2, 2.05, 3.45]);
  for (const r of [a, s]) assert.equal(Math.round((r.land.gap + 2 * r.land.padX) * 100) / 100, 7.55);   // Appendix B: B = A + 2D
});
check('every shunt pad is wider than the body and plausible', () => {
  for (const p of data.datasets['shunt-lowohm'].parts) for (const g of p.ranges) {
    const Z = g.land.gap + 2 * g.land.padX;
    assert.ok(Z > p.L.nom && Z < p.L.nom + 2.5, `${p.series} ${g.label}: Z ${Z}`);
  }
});
check('2010 shunt sheet offers 2 mΩ from all 3 makers', () => {
  const sh = sheets.find((s) => s.id === 'shunt-lowohm/2010');
  assert.ok(sh.resistances.includes(2));
  assert.equal(select(data, 'shunt-lowohm', '2010', { resistance: 2 }).filter((r) => !r.unavailable).length, 3);
});
check('search "2 mohm 2010" → shunt 2010', () => assert.deepEqual(hits('2 mohm 2010'), ['shunt-lowohm/2010']));
check('search "shunt" → both shunt sheets', () => assert.deepEqual(hits('shunt'), ['shunt-lowohm/2010', 'shunt-lowohm/2512']));
check('search "40 mohm" → no sheet', () => assert.deepEqual(hits('40 mohm'), []));
console.log(fails ? `\n${fails} FAILED` : '\nall checks passed');
process.exit(fails ? 1 : 0);
function fmt(r) { return r ? `${r.min ?? '≤'}–${r.nom}–${r.max}` : '—'; }
