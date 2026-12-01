// Distributor cross-check (WP11): do the part numbers our engine knows exist at Mouser / DigiKey, and what lifecycle do they show?
// PRINCIPLE: the manufacturer datasheet is the master. Distributor listings often contain errors (dimensions, dielectric).
// This script never changes data/*.json and never treats a distributor value as truth. A dimension result of 'differs'
// only means "the distributor listing disagrees with our datasheet value": a hint for the maintainer to re-read the
// datasheet. If the datasheet confirms ours, add the case to `distributorErrata` in data/crosscheck.json (hand-maintained,
// kept by the merge); it is then reported as 'known-distributor-error' and not flagged again. A distributor datasheet URL
// that differs from our source URL is only a hint to look for a newer revision, never a replacement for our citation.
// Writes data/crosscheck.json (flags, dates, lifecycle, datasheet URL only).
// Usage: node scripts/crosscheck.mjs [--dry-run] [--only mouser|digikey] [--pattern <id>] [--max N] [--fixtures <dir>] [--out <file>] [--pr-body <md file>]
// Keys: MOUSER_API_KEY, DIGIKEY_CLIENT_ID, DIGIKEY_CLIENT_SECRET from the environment or a local .env (see .env.example).
//
// NOTE: the response shapes below come from the public API docs and have NOT been confirmed against a live call yet.
// Re-check the field names (Mouser SearchResults.Parts[], DigiKey Product.* / Parameters[]) on the first live run and
// compare with the raw responses saved in .cache/crosscheck/.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { loadPatterns, decode, normalizeMfr } from '../js/pn.js';
import { loadData, range } from '../js/core.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOL = 0.02;                         // mm, distributor rounding
const MOUSER_GAP = 2100, DIGIKEY_GAP = 600;   // ms between calls (Mouser limit is 30/min)

/* ------------------------------------------------------------------ small helpers */

export const normalizePn = (s) => String(s ?? '').toUpperCase().replace(/\s+/g, '');
const safePn = (pn) => String(pn).replace(/[^A-Za-z0-9]/g, '_');
const r3 = (v) => Math.round(v * 1000) / 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);

/** KEY=VALUE lines, # comments, optional quotes. */
export function parseEnv(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');
    out[m[1]] = v;
  }
  return out;
}
async function loadEnv(env, file) {
  let fromFile = {};
  if (existsSync(file)) fromFile = parseEnv(await readFile(file, 'utf8'));
  const merged = { ...fromFile };
  for (const [k, v] of Object.entries(env)) if (v !== undefined && v !== '') merged[k] = v;   // process.env wins
  return merged;
}

/** Stable JSON: object keys sorted, 2-space indent, trailing newline. */
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}
export const stableJson = (v) => JSON.stringify(sortKeys(v), null, 2) + '\n';

/* ------------------------------------------------------------------ PN list */

/** Every example PN of every pattern with its decoded sheet. `undecoded` examples are listed with datasetId null. */
export function buildPnList(patterns, data, { pattern } = {}) {
  const out = [], seen = new Set();
  for (const p of patterns) {
    if (pattern && p.id !== pattern) continue;
    for (const pn of p.examples) {
      if (seen.has(pn)) continue;
      seen.add(pn);
      const cands = decode(pn, patterns, data);
      const c = cands.find((x) => x.patternId === p.id) ?? cands[0];
      const info = c?.info;
      out.push({
        pn, patternId: p.id, mfr: p.mfr, datasetId: info?.datasetId ?? null, size: info?.size ?? null,
        voltage: info?.voltage ?? null, thicknessCode: info?.thickness?.code ?? null,
        verbatim: pn === p.example.pn ? p.example.verbatim : null,
        decoded: !!(c && info?.size),
      });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ DigiKey dimensions */

const NUM = '(\\d+(?:\\.\\d+)?)';
/** "0.079\" L x 0.049\" W (2.00mm x 1.25mm)" -> {L, W} mm; prefers the mm numbers, falls back to inches. Missing -> nulls. */
export function parseDigikeyDims(sizeText, heightText) {
  const out = { L: null, W: null, H: null };
  const s = String(sizeText ?? '');
  let m = new RegExp(`${NUM}\\s*mm\\s*[xX×]\\s*${NUM}\\s*mm`).exec(s);
  if (m) { out.L = r3(+m[1]); out.W = r3(+m[2]); }
  else if ((m = new RegExp(`${NUM}\\s*(?:"|in\\b)[^x×]*[xX×]\\s*${NUM}\\s*(?:"|in\\b)`).exec(s))) { out.L = r3(m[1] * 25.4); out.W = r3(m[2] * 25.4); }
  const h = String(heightText ?? '');
  if ((m = new RegExp(`${NUM}\\s*mm`).exec(h))) out.H = r3(+m[1]);
  else if ((m = new RegExp(`${NUM}\\s*(?:"|in\\b)`).exec(h))) out.H = r3(m[1] * 25.4);
  return out;
}

/** Pull the size / thickness strings out of DigiKey's Parameters[] and parse them. */
export function digikeyDimsFromParams(params) {
  const val = (re) => (params ?? []).find((p) => re.test(String(p?.ParameterText ?? '')))?.ValueText;
  return parseDigikeyDims(val(/^size\s*\/\s*dimension/i), val(/^(thickness \(max\)|height - seated \(max\))/i));
}

const within = (v, r) => r.min != null ? v >= r.min - TOL && v <= r.max + TOL : v <= r.max + TOL;
/**
 * dk: {L, W, H} mm from the distributor (null = missing). ours: {L: [{min,max}], W: [{min,max}], H: number|null (our largest T max)}.
 * Returns { dims: {L,W,H: 'agrees'|'differs'|'n/a'}, mm: {…distributor value, 'differs' only} }.
 * 'differs' = the distributor listing disagrees with our datasheet value (review hint, not a correction).
 */
export function compareDims(dk, ours) {
  const dims = {}, mm = {};
  for (const k of ['L', 'W']) {
    const rs = (ours?.[k] ?? []).filter(Boolean);
    if (dk?.[k] == null || !rs.length) dims[k] = 'n/a';
    else if (rs.some((r) => within(dk[k], r))) dims[k] = 'agrees';
    else { dims[k] = 'differs'; mm[k] = dk[k]; }
  }
  if (dk?.H == null || ours?.H == null) dims.H = 'n/a';
  else if (dk.H <= ours.H + TOL) dims.H = 'agrees';
  else { dims.H = 'differs'; mm.H = dk.H; }
  return { dims, mm };
}

const firstWord = (s) => String(s ?? '').trim().split(/[\s(/]/)[0].toUpperCase();
/** Our datasheet L/W ranges and largest H for one list entry (maker + dataset + size, series fitting the pattern, thickness class if decoded). */
export function ourDims(data, item, pattern) {
  const parts = (data.datasets[item.datasetId]?.parts ?? [])
    .filter((r) => r.size === item.size && normalizeMfr(r.mfr, data.catalog) === item.mfr);
  const sFit = parts.filter((r) => pattern && firstWord(r.series) === firstWord(pattern.series));
  const recs = sFit.length ? sFit : parts;
  const L = [], W = [], Hs = [], urls = [];
  const src = recs.map((r) => r.source).find((x) => x?.doc);
  for (const r of recs) {
    if (r.source?.url) urls.push(r.source.url);
    L.push(range(r.L)); W.push(range(r.W));
    const classes = r.thickness ?? [];
    const pick = item.thicknessCode ? classes.filter((t) => String(t.code) === String(item.thicknessCode)) : classes;
    for (const t of pick) { if (t.L) L.push(range(t.L)); if (t.W) W.push(range(t.W)); const h = range(t.T); if (h) Hs.push(h.max); }
    if (!classes.length) { const h = range(r.H ?? r.T); if (h) Hs.push(h.max); }
  }
  return {
    L: L.filter(Boolean), W: W.filter(Boolean), H: Hs.length ? Math.max(...Hs) : null,
    src: src ? [src.doc, src.rev, src.page != null && `p.${src.page}`].filter(Boolean).join(', ') : null, urls,
  };
}

/* ------------------------------------------------------------------ response parsing (shapes unconfirmed, parse defensively) */

function mfrMatches(name, item, catalog) {
  if (!name) return false;
  if (normalizeMfr(name, catalog) === item.mfr) return true;
  const n = String(name).toLowerCase();
  const m = (catalog?.manufacturers ?? []).find((x) => x.id === item.mfr);
  return [item.mfr, m?.name, ...(m?.aliases ?? [])].filter(Boolean).some((a) => { const t = String(a).toLowerCase(); return t.length >= 3 && (n.includes(t) || t.includes(n)); });
}
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function parseMouser(res, item, catalog, date) {
  const base = { checked: date, found: false, exact: false, mfrMatch: false, lifecycle: null, datasheetUrl: null };
  if (res?.status === 404 || !res?.json) return base;
  const j = res.json;
  const parts = j.SearchResults?.Parts ?? [];
  const errs = (j.Errors ?? []).map((e) => e?.Message ?? e?.Code).filter(Boolean);
  if (!parts.length) return errs.length ? { ...base, error: String(errs[0]).slice(0, 200) } : base;
  const want = normalizePn(item.pn);
  const hit = parts.find((p) => normalizePn(p?.ManufacturerPartNumber) === want);
  const p = hit ?? parts[0];
  return {
    ...base, found: true, exact: !!hit, mfrMatch: mfrMatches(p?.Manufacturer, item, catalog),
    lifecycle: str(p?.LifecycleStatus), datasheetUrl: str(p?.DataSheetUrl),
  };
}

export function parseDigikey(res, item, catalog, date, ours) {
  const base = { checked: date, found: false, exact: false, mfrMatch: false, lifecycle: null, datasheetUrl: null };
  if (res?.status === 404 || !res?.json) return base;
  const p = res.json.Product ?? null;
  if (!p) return base;
  const exact = normalizePn(p.ManufacturerProductNumber) === normalizePn(item.pn);
  const out = {
    ...base, found: true, exact, mfrMatch: mfrMatches(p.Manufacturer?.Name, item, catalog),
    lifecycle: str(p.ProductStatus?.Status), datasheetUrl: str(p.DatasheetUrl),
  };
  const cmp = compareDims(digikeyDimsFromParams(p.Parameters), ours);
  out.dims = cmp.dims;
  if (Object.keys(cmp.mm).length) out.distributorMm = cmp.mm;
  return out;
}

/* ------------------------------------------------------------------ errata + hints */

/**
 * distributorErrata entries (hand-maintained): { pn, provider, field, distributorValue, note, confirmedAgainst, date }.
 * A 'differs' dim whose distributor value matches an entry (pn + provider + field, value within 0.02 mm) becomes 'known-distributor-error'.
 */
export function applyErrata(entry, pn, provider, errata) {
  if (!entry?.dims || !entry.distributorMm) return entry;
  for (const k of Object.keys(entry.distributorMm)) {
    const hit = (errata ?? []).find((e) => normalizePn(e.pn) === normalizePn(pn) && e.provider === provider && e.field === k && Math.abs(Number(e.distributorValue) - entry.distributorMm[k]) <= TOL + 1e-9);
    if (hit && entry.dims[k] === 'differs') entry.dims[k] = 'known-distributor-error';
  }
  return entry;
}

const fmtRange = (rs) => rs.map((r) => (r.min != null ? `${r.min}-${r.max}` : `<= ${r.max}`)).join(' or ');
/** For 'differs' dims: our datasheet value as text, so the maintainer sees both sides. */
export function oursText(entry, ours) {
  if (!entry?.distributorMm) return null;
  const o = {};
  for (const k of Object.keys(entry.distributorMm)) o[k] = k === 'H' ? `<= ${ours.H}` : fmtRange(ours[k]);
  return o;
}
const urlKey = (u) => String(u ?? '').trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
/** Hint only: the distributor links a different datasheet than our citation (maybe a newer revision). */
export const datasheetDiffers = (url, ourUrls) => !!url && !!ourUrls?.length && !ourUrls.some((u) => urlKey(u) === urlKey(url));

/** Markdown review list of every 'differs' / URL hint, for the Action PR body. */
export function buildReport(file) {
  const L = ['Automated Mouser / DigiKey check. **The manufacturer datasheet is the master**: distributor listings often contain errors, and nothing here changes `data/*.json`.', ''];
  const dif = [], urls = [];
  for (const i of file.items) for (const p of ['mouser', 'digikey']) {
    const e = i[p];
    if (!e) continue;
    for (const k of Object.keys(e.distributorMm ?? {})) if (e.dims?.[k] === 'differs') dif.push(`- [ ] \`${i.pn}\` (${p}) ${k}: our datasheet ${e.datasheetOurs?.[k] ?? '?'} mm (${e.datasheetCitation ?? 'no citation'}), distributor ${e.distributorMm[k]} mm. Re-read datasheet → if the datasheet confirms ours, add to distributorErrata`);
    if (e.datasheetUrlDiffers) urls.push(`- [ ] \`${i.pn}\` (${p}): ${e.datasheetUrl}`);
  }
  L.push('### Distributor listing differs from our datasheet value', 'Re-read the datasheet. If it confirms ours, add the case to `distributorErrata` in `data/crosscheck.json` (pn, provider, field, distributorValue, note, confirmedAgainst, date). If ours is wrong, fix the data file.', '', ...(dif.length ? dif : ['(none)']), '');
  L.push('### Distributor links a different datasheet URL', 'Hint only: check for a newer datasheet revision. Do not replace our citation without reading it.', '', ...(urls.length ? urls : ['(none)']), '');
  return L.join('\n');
}

/* ------------------------------------------------------------------ merge */

const META = ['patternId', 'mfr', 'datasetId', 'size', 'verbatim'];
/**
 * prev: previous file object (or null). results: Map pn -> { meta, mouser?, digikey? } (only providers actually checked).
 * ran: { mouser: {ran, note}, digikey: {...} } for providers that ran now; others keep their previous entry.
 */
export function mergeResults(prev, results, ran, date) {
  const items = new Map((prev?.items ?? []).map((i) => [i.pn, i]));
  for (const [pn, r] of results) {
    const old = items.get(pn) ?? {};
    const next = { pn };
    for (const k of META) next[k] = r.meta?.[k] ?? old[k] ?? null;
    for (const prov of ['mouser', 'digikey']) {
      const v = r[prov] ?? old[prov];
      if (v) next[prov] = v;
    }
    items.set(pn, next);
  }
  const providers = {};
  for (const prov of ['mouser', 'digikey']) providers[prov] = ran[prov]?.ran ? { ran: true, note: ran[prov].note ?? '' } : (prev?.providers?.[prov] ?? { ran: false, note: '' });
  return { schema: 1, generated: date, providers, distributorErrata: prev?.distributorErrata ?? [], items: [...items.values()].sort((a, b) => a.pn.localeCompare(b.pn)) };
}

/* ------------------------------------------------------------------ fetch layer: lookup(provider, pn) -> { status, json } */

export function fixtureLookup(dir) {
  return async (provider, pn) => {
    const f = join(dir, provider, safePn(pn) + '.json');
    if (!existsSync(f)) return { status: 404, json: null };
    return { status: 200, json: JSON.parse(await readFile(f, 'utf8')) };
  };
}

async function cacheRaw(provider, pn, json) {
  try {
    const d = join(root, '.cache', 'crosscheck', provider);
    await mkdir(d, { recursive: true });
    await writeFile(join(d, safePn(pn) + '.json'), JSON.stringify(json, null, 2));
  } catch { /* cache is best effort */ }
}
const fatal = (msg) => Object.assign(new Error(msg), { fatal: true });

export function liveLookup(env, fetchFn = fetch) {
  let token = null;
  const digikeyToken = async () => {
    if (token) return token;
    const r = await fetchFn('https://api.digikey.com/v1/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.DIGIKEY_CLIENT_ID, client_secret: env.DIGIKEY_CLIENT_SECRET, grant_type: 'client_credentials' }),
    });
    if (!r.ok) throw fatal(`DigiKey token request failed: HTTP ${r.status}`);
    token = (await r.json())?.access_token;
    if (!token) throw fatal('DigiKey token response had no access_token');
    return token;
  };
  return async (provider, pn) => {
    let r;
    if (provider === 'mouser') {
      r = await fetchFn(`https://api.mouser.com/api/v1/search/partnumber?apiKey=${encodeURIComponent(env.MOUSER_API_KEY)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ SearchByPartRequest: { mouserPartNumber: pn, partSearchOptions: 'Exact' } }),
      });
    } else {
      r = await fetchFn(`https://api.digikey.com/products/v4/search/${encodeURIComponent(pn)}/productdetails`, {
        headers: {
          Authorization: `Bearer ${await digikeyToken()}`, 'X-DIGIKEY-Client-Id': env.DIGIKEY_CLIENT_ID,
          'X-DIGIKEY-Locale-Site': 'US', 'X-DIGIKEY-Locale-Language': 'en', 'X-DIGIKEY-Locale-Currency': 'USD', Accept: 'application/json',
        },
      });
    }
    if (r.status === 404) return { status: 404, json: null };
    if (r.status === 429) throw fatal(`${provider} rate limit (HTTP 429), stopped`);
    if (r.status === 401 || r.status === 403) throw fatal(`${provider} rejected the credentials (HTTP ${r.status})`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const json = await r.json();
    await cacheRaw(provider, pn, json);
    return { status: 200, json };
  };
}

/* ------------------------------------------------------------------ CLI */

export function parseArgs(argv) {
  const o = { dryRun: false, only: null, pattern: null, max: 200, fixtures: null, out: null, prBody: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => argv[++i];
    if (a === '--dry-run') o.dryRun = true;
    else if (a === '--only') o.only = next();
    else if (a === '--pattern') o.pattern = next();
    else if (a === '--max') o.max = parseInt(next(), 10);
    else if (a === '--fixtures') o.fixtures = next();
    else if (a === '--out') o.out = next();
    else if (a === '--pr-body') o.prBody = next();
    else throw new Error(`unknown argument: ${a}`);
  }
  if (o.only && !['mouser', 'digikey'].includes(o.only)) throw new Error('--only must be mouser or digikey');
  if (!Number.isFinite(o.max) || o.max < 0) throw new Error('--max must be a number');
  return o;
}

/**
 * Run the check. opts: { argv, env, lookup (injectable fetch layer), log, date, sleepFn, envFile }.
 * Returns { code, wrote, file }.
 */
export async function run({ argv = [], env = process.env, lookup = null, log = console.log, date = today(), sleepFn = sleep, envFile = join(root, '.env') } = {}) {
  const o = parseArgs(argv);
  const patterns = await loadPatterns('./data/'), data = await loadData('./data/');
  const list = buildPnList(patterns, data, { pattern: o.pattern });
  if (o.pattern && !list.length) { log(`no pattern with id ${o.pattern}`); return { code: 1, wrote: false }; }
  if (o.dryRun) {
    for (const i of list) log(`${i.pn}\t${i.patternId}\t${i.datasetId ? `${i.datasetId}/${i.size}` : 'NOT DECODED'}`);
    log(`${list.length} part numbers`);
    return { code: 0, wrote: false };
  }

  const e = await loadEnv(env, envFile);
  const fixtures = o.fixtures ? resolve(o.fixtures) : null;
  const want = ['mouser', 'digikey'].filter((p) => !o.only || o.only === p);
  const have = { mouser: !!e.MOUSER_API_KEY, digikey: !!(e.DIGIKEY_CLIENT_ID && e.DIGIKEY_CLIENT_SECRET) };
  const missing = { mouser: ['MOUSER_API_KEY'], digikey: ['DIGIKEY_CLIENT_ID', 'DIGIKEY_CLIENT_SECRET'] };
  const active = fixtures || lookup ? want : want.filter((p) => have[p]);
  for (const p of want) if (!active.includes(p)) log(`${p}: skipped, missing ${missing[p].filter((k) => !e[k]).join(', ')}`);
  if (!active.length) { log('nothing to do: no keys and no --fixtures. data/crosscheck.json was not touched.'); return { code: 0, wrote: false }; }

  const look = lookup ?? (fixtures ? fixtureLookup(fixtures) : liveLookup(e));
  const live = !fixtures && !lookup;
  const file = resolve(o.out ?? join(root, 'data', 'crosscheck.json'));
  let prev = null;
  if (existsSync(file)) { try { prev = JSON.parse(await readFile(file, 'utf8')); } catch { prev = null; } }
  const prevByPn = new Map((prev?.items ?? []).map((i) => [i.pn, i]));
  const patById = Object.fromEntries(patterns.map((p) => [p.id, p]));
  const results = new Map(), ran = {};
  const gap = { mouser: MOUSER_GAP, digikey: DIGIKEY_GAP };

  for (const prov of active) {
    // never-checked first, then oldest check date, so a capped run rotates through the list
    const order = list.map((i, n) => [i, n, prevByPn.get(i.pn)?.[prov]?.checked ?? ''])
      .sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : a[1] - b[1])).map((x) => x[0]);
    let n = 0, note = '';
    for (const item of order) {
      if (n >= o.max) { note = `stopped at --max ${o.max}`; break; }
      if (n > 0 && live) await sleepFn(gap[prov]);
      n++;
      let entry;
      try {
        const res = await look(prov, item.pn);
        const ours = item.datasetId ? ourDims(data, item, patById[item.patternId]) : null;
        entry = prov === 'mouser' ? parseMouser(res, item, data.catalog, date) : parseDigikey(res, item, data.catalog, date, ours);
        if (entry.distributorMm) {
          entry.datasheetOurs = oursText(entry, ours);
          entry.datasheetCitation = ours.src;
          applyErrata(entry, item.pn, prov, prev?.distributorErrata);
        }
        if (datasheetDiffers(entry.datasheetUrl, ours?.urls)) entry.datasheetUrlDiffers = true;
      } catch (err) {
        if (err.fatal) { note = err.message; break; }
        entry = { checked: date, found: false, exact: false, mfrMatch: false, lifecycle: null, datasheetUrl: null, error: String(err.message ?? err).slice(0, 200) };
      }
      const r = results.get(item.pn) ?? { meta: item };
      r[prov] = entry;
      results.set(item.pn, r);
    }
    ran[prov] = { ran: n > 0, note };
    log(`${prov}: checked ${n} of ${list.length}${note ? ` (${note})` : ''}`);
  }
  if (!results.size) { log('no results, data/crosscheck.json was not touched.'); return { code: 0, wrote: false }; }
  const out = mergeResults(prev, results, ran, date);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, stableJson(out));
  if (o.prBody) await writeFile(resolve(o.prBody), buildReport(out));
  log(`wrote ${file}`);
  return { code: 0, wrote: true, file };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try { process.exit((await run({ argv: process.argv.slice(2) })).code); }
  catch (e) { console.error(e.message); process.exit(1); }
}
