// Tests for scripts/crosscheck.mjs (offline, fixtures only). Run: node tests/crosscheck.test.mjs
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadPatterns } from '../js/pn.js';
import { loadData } from '../js/core.js';
import { run, buildPnList, parseDigikeyDims, digikeyDimsFromParams, compareDims, applyErrata, buildReport, datasheetDiffers, normalizePn, mergeResults, parseEnv, fixtureLookup, stableJson } from '../scripts/crosscheck.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FX = join(root, 'tests/fixtures/crosscheck');
let pass = 0, fail = 0;
const failures = [];
function check(key, ok, detail = '') { if (ok) pass++; else { fail++; failures.push(`${key}${detail ? ' :: ' + detail : ''}`); } return ok; }
const eq = (key, a, b) => check(key, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

const patterns = await loadPatterns('./data/');
const data = await loadData('./data/');
const tmp = mkdtempSync(join(tmpdir(), 'crosscheck-'));
const quiet = () => {};

// ---------------------------------------------------------------- normalizePn / env
eq('normalizePn', normalizePn(' rc0603fr-07 10k2l '), 'RC0603FR-0710K2L');
eq('normalizePn null', normalizePn(null), '');
eq('parseEnv', parseEnv('# c\nA=1\nB = "x y"\nC=z # tail\n\nbad line\nexport D=4'), { A: '1', B: 'x y', C: 'z', D: '4' });

// ---------------------------------------------------------------- buildPnList
const list = buildPnList(patterns, data);
const expected = new Set(patterns.flatMap((p) => p.examples));
eq('every pattern example is listed once', list.length, expected.size);
eq('list has no duplicates', new Set(list.map((i) => i.pn)).size, list.length);
const undecoded = list.filter((i) => !i.decoded);
for (const i of undecoded) check(`example decodes to a sheet: ${i.pn} (${i.patternId})`, false);
if (!undecoded.length) check('all examples decode to a sheet', true);
const grm = list.find((i) => i.pn === 'GRM21BR71E105KA99L');
eq('GRM decoded', [grm?.mfr, grm?.datasetId, grm?.size, grm?.voltage, grm?.thicknessCode, grm?.verbatim], ['Murata', 'mlcc', '0805', 25, 'B', false]);
eq('verbatim missing -> null', list.find((i) => i.patternId === 'asj-cr')?.verbatim, null);
eq('--pattern filter', buildPnList(patterns, data, { pattern: 'murata-grm' }).length, (({ example, examples = [] }) => new Set([example, ...examples]).size)(JSON.parse(readFileSync(join(root, 'data/partnumbers/murata-grm.json'), 'utf8'))));

// ---------------------------------------------------------------- parseDigikeyDims
eq('dims mm in parens', parseDigikeyDims('0.079" L x 0.049" W (2.00mm x 1.25mm)', '0.053" (1.35mm)'), { L: 2, W: 1.25, H: 1.35 });
eq('dims mm without parens', parseDigikeyDims('2.00mm x 1.25mm', null), { L: 2, W: 1.25, H: null });
eq('dims inch only', parseDigikeyDims('0.079" L x 0.049" W', '0.053"'), { L: 2.007, W: 1.245, H: 1.346 });
eq('dims missing', parseDigikeyDims(undefined, ''), { L: null, W: null, H: null });
eq('dims garbage', parseDigikeyDims('see datasheet', 'n/a'), { L: null, W: null, H: null });
eq('params extraction', digikeyDimsFromParams([{ ParameterText: 'Height - Seated (Max)', ValueText: '0.024" (0.60mm)' }, { ParameterText: 'Size / Dimension', ValueText: '0.063" L x 0.031" W (1.60mm x 0.80mm)' }]), { L: 1.6, W: 0.8, H: 0.6 });
eq('params undefined', digikeyDimsFromParams(undefined), { L: null, W: null, H: null });

// ---------------------------------------------------------------- compareDims
const ours = { L: [{ min: 1.9, max: 2.1 }], W: [{ min: 1.1, max: 1.4 }], H: 1.4 };
eq('compare ok', compareDims({ L: 2, W: 1.25, H: 1.35 }, ours), { dims: { L: 'agrees', W: 'agrees', H: 'agrees' }, mm: {} });
eq('compare edge +0.02 ok', compareDims({ L: 2.12, W: 1.08, H: 1.42 }, ours).dims, { L: 'agrees', W: 'agrees', H: 'agrees' });
eq('compare beyond 0.02 mismatch', compareDims({ L: 2.13, W: 1.39, H: 1.43 }, ours), { dims: { L: 'differs', W: 'agrees', H: 'differs' }, mm: { L: 2.13, H: 1.43 } });
eq('compare n/a (no distributor value)', compareDims({ L: null, W: null, H: null }, ours), { dims: { L: 'n/a', W: 'n/a', H: 'n/a' }, mm: {} });
eq('compare n/a (no data of ours)', compareDims({ L: 2, W: 1, H: 1 }, { L: [], W: [], H: null }).dims, { L: 'n/a', W: 'n/a', H: 'n/a' });
eq('compare max-only range', compareDims({ L: 0.5, W: 3, H: null }, { L: [{ min: null, max: 0.55 }], W: [{ min: null, max: 1 }], H: null }).dims, { L: 'agrees', W: 'differs', H: 'n/a' });
eq('compare any of several records', compareDims({ L: 3.2, W: 1, H: null }, { L: [{ min: 1.5, max: 1.7 }, { min: 3.1, max: 3.3 }], W: [{ min: 0.9, max: 1.1 }], H: null }).dims.L, 'agrees');

// ---------------------------------------------------------------- mergeResults
{
  const prev = { schema: 1, generated: '2026-01-01', providers: { mouser: { ran: true, note: '' }, digikey: { ran: true, note: '' } },
    items: [{ pn: 'A', mfr: 'X', mouser: { checked: '2026-01-01', found: true }, digikey: { checked: '2026-01-01', found: false } }, { pn: 'B', mfr: 'X', digikey: { checked: '2026-01-01', found: true } }] };
  const res = new Map([['A', { meta: { patternId: 'p', mfr: 'X', datasetId: 'mlcc', size: '0805', verbatim: true }, mouser: { checked: '2026-02-02', found: false } }]]);
  const m = mergeResults(prev, res, { mouser: { ran: true, note: '' } }, '2026-02-02');
  eq('merge: new provider result replaces', m.items[0].mouser, { checked: '2026-02-02', found: false });
  eq('merge: other provider kept', m.items[0].digikey, { checked: '2026-01-01', found: false });
  eq('merge: untouched item kept', m.items[1].digikey.found, true);
  eq('merge: provider flags', [m.providers.mouser.ran, m.providers.digikey.ran], [true, true]);
  eq('merge: no prev', mergeResults(null, res, { mouser: { ran: true } }, 'd').providers.digikey, { ran: false, note: '' });
}

// ---------------------------------------------------------------- errata + hints
{
  const errata = [{ pn: 'GRM188R71C104KA01D', provider: 'digikey', field: 'L', distributorValue: 2, note: 'listing wrong', confirmedAgainst: 'GRM datasheet rev X p.3', date: '2026-12-01' }];
  const mk = (v) => ({ dims: { L: 'differs', W: 'agrees', H: 'n/a' }, distributorMm: { L: v } });
  eq('errata match -> known-distributor-error', applyErrata(mk(2), 'grm188r71c104ka01d', 'digikey', errata).dims.L, 'known-distributor-error');
  eq('errata value within 0.02 mm', applyErrata(mk(2.02), 'GRM188R71C104KA01D', 'digikey', errata).dims.L, 'known-distributor-error');
  eq('errata other value -> still differs', applyErrata(mk(2.2), 'GRM188R71C104KA01D', 'digikey', errata).dims.L, 'differs');
  eq('errata other provider -> still differs', applyErrata(mk(2), 'GRM188R71C104KA01D', 'mouser', errata).dims.L, 'differs');
  eq('errata other pn -> still differs', applyErrata(mk(2), 'X', 'digikey', errata).dims.L, 'differs');
  eq('merge preserves distributorErrata', mergeResults({ schema: 1, providers: {}, distributorErrata: errata, items: [] }, new Map(), {}, 'd').distributorErrata, errata);
  eq('merge without prev -> empty errata', mergeResults(null, new Map(), {}, 'd').distributorErrata, []);
  check('datasheet URL same (scheme/query ignored)', !datasheetDiffers('http://www.a.com/x.pdf?v=1', ['https://a.com/x.pdf']));
  check('datasheet URL differs -> hint', datasheetDiffers('https://b.com/y.pdf', ['https://a.com/x.pdf']));
  check('datasheet URL missing -> no hint', !datasheetDiffers(null, ['https://a.com/x.pdf']) && !datasheetDiffers('https://b.com/y.pdf', []));
}

// ---------------------------------------------------------------- fixture run
const out = join(tmp, 'cc.json');
const prBody = join(tmp, 'pr-body.md');
const r1 = await run({ argv: ['--fixtures', FX, '--out', out, '--pr-body', prBody], env: {}, log: quiet, date: '2026-12-01' });
check('fixture run wrote', r1.wrote && existsSync(out));
const cc = JSON.parse(readFileSync(out, 'utf8'));
eq('schema/generated', [cc.schema, cc.generated], [1, '2026-12-01']);
eq('providers', [cc.providers.mouser.ran, cc.providers.digikey.ran], [true, true]);
eq('item count == PN list', cc.items.length, list.length);
check('file is stable-sorted JSON', readFileSync(out, 'utf8') === stableJson(cc));
const it = (pn) => cc.items.find((i) => i.pn === pn);
{
  const a = it('GRM21BR71E105KA99L');
  eq('mouser found+exact', [a.mouser.found, a.mouser.exact, a.mouser.mfrMatch, a.mouser.lifecycle], [true, true, true, 'New Product']);
  eq('mouser datasheet url kept', a.mouser.datasheetUrl, 'https://example.invalid/murata/grm21br71e105ka99.pdf');
  eq('digikey dims ok', a.digikey.dims, { H: 'agrees', L: 'agrees', W: 'agrees' });
  check('digikey no distributorMm when ok', a.digikey.distributorMm === undefined);
  eq('item meta', [a.patternId, a.mfr, a.datasetId, a.size, a.verbatim], ['murata-grm', 'Murata', 'mlcc', '0805', false]);
  const b = it('GRM188R71C104KA01D');
  eq('mouser not found', [b.mouser.found, b.mouser.exact], [false, false]);
  eq('digikey L mismatch', b.digikey.dims.L, 'differs');
  eq('digikey mismatch keeps mm', b.digikey.distributorMm, { L: 2 });
  eq('digikey W ok / H ok', [b.digikey.dims.W, b.digikey.dims.H], ['agrees', 'agrees']);
  const c = it('CRCW0603562RFKEA');
  eq('obsolete lifecycle kept', c.mouser.lifecycle, 'End of Life');
  eq('digikey 404 -> not found', [c.digikey.found, c.digikey.dims], [false, undefined]);
  const d = it('RC0603FR-0710K2L');
  eq('found but not exact, other maker', [d.mouser.found, d.mouser.exact, d.mouser.mfrMatch, d.mouser.lifecycle, d.mouser.datasheetUrl], [true, false, false, null, null]);
  eq('our datasheet value + citation stored for a differs', [typeof b.digikey.datasheetOurs.L, typeof b.digikey.datasheetCitation], ['string', 'string']);
  check('datasheet URL hint set (distributor URL != our citation)', a.digikey.datasheetUrlDiffers === true);
  const md = readFileSync(prBody, 'utf8');
  check('PR body lists the differs as a checklist', /- \[ \] `GRM188R71C104KA01D` \(digikey\) L:/.test(md) && /datasheet is the master/.test(md) && /add to distributorErrata/.test(md));
  check('no price/stock/description fields stored', !/price|stock|description|image/i.test(readFileSync(out, 'utf8')));
}

// errata survive a re-run and turn the matching 'differs' into 'known-distributor-error'
{
  const out7 = join(tmp, 'cc7.json');
  await run({ argv: ['--fixtures', FX, '--out', out7], env: {}, log: quiet, date: '2026-11-01' });
  const j = JSON.parse(readFileSync(out7, 'utf8'));
  j.distributorErrata = [{ pn: 'GRM188R71C104KA01D', provider: 'digikey', field: 'L', distributorValue: 2, note: 'synthetic', confirmedAgainst: 'test', date: '2026-11-01' }];
  writeFileSync(out7, JSON.stringify(j));
  await run({ argv: ['--fixtures', FX, '--out', out7], env: {}, log: quiet, date: '2026-12-01' });
  const k = JSON.parse(readFileSync(out7, 'utf8'));
  eq('errata kept across run', k.distributorErrata.length, 1);
  eq('matching differs reported as known-distributor-error', k.items.find((i) => i.pn === 'GRM188R71C104KA01D').digikey.dims.L, 'known-distributor-error');
  check('PR body omits known-distributor-error', !/GRM188R71C104KA01D` \(digikey\) L:/.test(buildReport(k)));
}

// a Mouser-only run after a DigiKey-only run keeps the DigiKey results
{
  const out2 = join(tmp, 'cc2.json');
  await run({ argv: ['--fixtures', FX, '--out', out2, '--only', 'digikey'], env: {}, log: quiet, date: '2026-11-01' });
  const first = JSON.parse(readFileSync(out2, 'utf8'));
  check('digikey-only run: no mouser entries', first.items.every((i) => !i.mouser));
  eq('digikey-only run: mouser provider not run', first.providers.mouser.ran, false);
  await run({ argv: ['--fixtures', FX, '--out', out2, '--only', 'mouser'], env: {}, log: quiet, date: '2026-12-01' });
  const second = JSON.parse(readFileSync(out2, 'utf8'));
  const a = second.items.find((i) => i.pn === 'GRM188R71C104KA01D');
  eq('mouser-only run keeps digikey result + date', [a.digikey.dims.L, a.digikey.checked, a.mouser.checked], ['differs', '2026-11-01', '2026-12-01']);
  eq('providers after merge', [second.providers.mouser.ran, second.providers.digikey.ran], [true, true]);
}

// --max cap and --pattern
{
  const out3 = join(tmp, 'cc3.json');
  const lg = [];
  await run({ argv: ['--fixtures', FX, '--out', out3, '--max', '3', '--only', 'mouser'], env: {}, log: (s) => lg.push(s), date: '2026-12-01' });
  eq('--max stops at N', JSON.parse(readFileSync(out3, 'utf8')).items.length, 3);
  check('--max noted', lg.some((s) => /--max 3/.test(s)));
  const out4 = join(tmp, 'cc4.json');
  await run({ argv: ['--fixtures', FX, '--out', out4, '--pattern', 'murata-grm'], env: {}, log: quiet, date: '2026-12-01' });
  const grm = JSON.parse(readFileSync(join(root, 'data/partnumbers/murata-grm.json'), 'utf8'));
  eq('--pattern limits items', JSON.parse(readFileSync(out4, 'utf8')).items.length, new Set([grm.example, ...(grm.examples ?? [])]).size);
}

// injected fake fetch layer: an error is recorded per PN, a fatal error stops the provider
{
  const out5 = join(tmp, 'cc5.json');
  let calls = 0;
  const fake = async (prov, pn) => { calls++; if (pn === 'GRM21BR71E105KA99L') throw new Error('boom'); if (calls > 2) throw Object.assign(new Error('rate limit'), { fatal: true }); return { status: 404, json: null }; };
  await run({ argv: ['--out', out5, '--only', 'mouser', '--pattern', 'murata-grm'], env: {}, lookup: fake, log: quiet, date: '2026-12-01' });
  const j = JSON.parse(readFileSync(out5, 'utf8'));
  eq('network error stored', j.items.find((i) => i.pn === 'GRM21BR71E105KA99L')?.mouser?.error, 'boom');
  eq('fatal error stops provider, note kept', [j.items.length, j.providers.mouser.note], [2, 'rate limit']);
}

// no keys, no fixtures: exits 0, writes nothing
{
  const out6 = join(tmp, 'never.json');
  const lg = [];
  const r = await run({ argv: ['--out', out6], env: {}, envFile: join(tmp, 'no.env'), log: (s) => lg.push(s) });
  check('no keys: exit 0, nothing written', r.code === 0 && !r.wrote && !existsSync(out6));
  check('no keys: says which are missing', lg.some((s) => /MOUSER_API_KEY/.test(s)) && lg.some((s) => /DIGIKEY_CLIENT_SECRET/.test(s)));
}

// dry run
{
  const lg = [];
  const r = await run({ argv: ['--dry-run'], env: {}, log: (s) => lg.push(s) });
  check('dry-run lists every PN', r.code === 0 && lg.length === list.length + 1);
}

eq('fixtureLookup missing file = 404', await fixtureLookup(FX)('mouser', 'NOPE-1'), { status: 404, json: null });

rmSync(tmp, { recursive: true, force: true });
console.log(`\ncrosscheck: ${pass} passed, ${fail} failed`);
if (failures.length) { console.log('\nFAILURES:'); for (const f of failures) console.log('  ' + f); process.exit(1); }
