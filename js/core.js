// SMD_Guide core logic: data loading, tolerance math, cross-manufacturer stats, IPC-7351B pads.
// Style-agnostic: no DOM, no Three.js. Works in the browser and in Node (for tests).

export const MFR_ORDER = ['KOA', 'Vishay', 'Yageo', 'KYOCERA AVX', 'ASJ', 'Walsin', 'PDC', 'Murata', 'Samsung', 'Knowles', 'TDK', 'KEMET', 'Isabellenhuette'];
export const VOLTAGES = [6.3, 10, 16, 25, 50, 100, 200, 250, 500, 630];

const round = (v, d = 3) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

/** Expand a Dim {nom, plus, minus} to {nom, min, max, maxOnly}. minus === null → max-only spec. */
export function range(dim) {
  if (!dim || dim.nom == null) return null;
  const maxOnly = dim.minus == null;
  return {
    nom: dim.nom,
    min: maxOnly ? null : round(dim.nom - dim.minus),
    max: round(dim.nom + (dim.plus ?? 0)),
    maxOnly,
  };
}

/**
 * Load catalog + EIA reference + every phase-1 dataset.
 * Returns { catalog, eia, datasets: { [id]: { meta, parts } } }.
 */
export async function loadData(base = './data/') {
  const get = async (f) => {
    if (typeof window === 'undefined') {
      const { readFile } = await import('node:fs/promises');
      return JSON.parse(await readFile(new URL(base + f, import.meta.url.replace(/js\/core\.js$/, '')), 'utf8'));
    }
    const r = await fetch(base + f);
    if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
    return r.json();
  };
  const [catalog, eia] = await Promise.all([get('catalog.json'), get('eia-sizes.json')]);
  const live = catalog.datasets.filter((d) => d.file);
  const files = await Promise.all(live.map((d) => get(d.file)));
  const datasets = {};
  live.forEach((meta, i) => { datasets[meta.id] = { meta, parts: files[i].parts, generated: files[i].generated }; });
  return { catalog, eia, datasets };
}

const kindOf = (meta) => (meta.shape === 'chip-mlcc' ? 'mlcc' : meta.shape === 'mlcc-leaded' ? 'leaded' : meta.shape === 'shunt' ? 'shunt' : 'resistor');
export { kindOf };

/** Thickness classes of one MLCC record valid at the given rated voltage (null voltage = all). */
export function mlccThicknessAt(part, voltage) {
  return part.thickness.filter((t) => voltage == null || t.voltages.includes(Number(voltage)));
}

/** Resistance ranges of one shunt record that contain `r` (mΩ); null r = all ranges. */
export function shuntRangesAt(part, r) {
  if (r == null) return part.ranges ?? [];
  const n = Number(r), eq = (a, b) => Math.abs(a - b) < 1e-9;
  return (part.ranges ?? []).filter((g) => (g.values ? g.values.some((v) => eq(v, n)) : n >= g.rMin - 1e-9 && n <= g.rMax + 1e-9));
}

/** Resistance values (mΩ) a shunt range offers: its own list, else the catalog values inside [rMin, rMax]. */
export const shuntRangeValues = (g, catalogValues = []) => g.values ?? catalogValues.filter((v) => v >= g.rMin - 1e-9 && v <= g.rMax + 1e-9);

/**
 * Normalize one record to a common shape for the UI/3D:
 * { mfr, series, size, L, W, H (ranges), term (termination length range), land, options[] , ... }
 * For MLCC, H spans all thickness classes valid at `voltage`; `options` lists them individually.
 * L/W overrides inside a thickness class widen the L/W envelope.
 */
export function normalize(part, category, voltage = null) {
  const base = {
    mfr: part.mfr, series: part.series, size: part.size, mfrSizeCode: part.mfrSizeCode,
    land: part.land ?? null, landWave: part.landWave ?? null,
    source: part.source, landSource: part.landSource ?? null,
    verified: !!part.verified, notes: part.notes ?? '', category,
  };
  if (category === 'resistor') {
    return {
      ...base, L: range(part.L), W: range(part.W), H: range(part.H),
      term: range(part.b ?? part.a), termTop: range(part.a), options: [],
    };
  }
  if (category === 'leaded') return normalizeLeaded(part, base, voltage);
  if (category === 'shunt') return normalizeShunt(part, base, voltage);
  // MLCC
  const opts = mlccThicknessAt(part, voltage).map((t) => ({
    code: t.code, T: range(t.T), voltages: t.voltages, notes: t.notes ?? '',
    L: t.L ? range(t.L) : null, W: t.W ? range(t.W) : null,
  }));
  if (!opts.length) return { ...base, L: range(part.L), W: range(part.W), H: null, term: range(part.BW), options: [], unavailable: true };
  const span = (key, fallback) => {
    const rs = opts.map((o) => o[key] ?? fallback).filter(Boolean);
    const mins = rs.map((r) => r.min).filter((v) => v != null);
    return {
      nom: round(rs.reduce((s, r) => s + r.nom, 0) / rs.length),
      min: mins.length === rs.length ? Math.min(...mins) : null,
      max: Math.max(...rs.map((r) => r.max)),
      maxOnly: rs.some((r) => r.maxOnly),
    };
  };
  // "Typical" H = most common class: the one valid at the most voltages (ties → thinner).
  const typical = [...opts].sort((a, b) => b.voltages.length - a.voltages.length || a.T.nom - b.T.nom)[0];
  return {
    ...base,
    L: span('L', range(part.L)), W: span('W', range(part.W)),
    H: span('T'), Htypical: typical, term: range(part.BW), options: opts,
  };
}

/**
 * Metal lead frame MLCC (shape 'mlcc-leaded'). One record = maker × size × leadType × chips.
 * H = fixed T if published, else the span of thickness classes. Voltage filters thickness classes
 * only when the maker publishes a voltage mapping (voltages non-empty); otherwise it is ignored.
 * term = E (lead foot length). Extra: standoff, leadThickness, extra{}.
 */
function normalizeLeaded(part, base, voltage) {
  const all = (part.thickness || []).map((t) => ({ code: t.code, T: range(t.T), voltages: t.voltages || [], chips: t.chips ?? part.chips, notes: t.notes ?? '' }));
  const mapped = all.some((t) => t.voltages.length);
  const opts = voltage != null && mapped ? all.filter((t) => t.voltages.includes(Number(voltage))) : all;
  // A thickness table without size/voltage mapping (e.g. PDC FE Table I, 1.45–13.55 mm) can't give H
  // for a given part → H unknown (null): classes are still listed in `options`, but kept out of stats.
  let H = range(part.T);
  const Hdeterminable = !!H || mapped || opts.length <= 1;
  if (!H && opts.length && Hdeterminable) {
    const mins = opts.map((o) => o.T.min).filter((v) => v != null);
    H = { nom: round(opts.reduce((s, o) => s + o.T.nom, 0) / opts.length), min: mins.length === opts.length ? Math.min(...mins) : null, max: Math.max(...opts.map((o) => o.T.max)), maxOnly: opts.some((o) => o.T.maxOnly) };
  }
  const typical = opts.length ? [...opts].sort((a, b) => b.voltages.length - a.voltages.length || a.T.nom - b.T.nom)[0] : null;
  return {
    ...base, L: range(part.L), W: range(part.W), H, Htypical: typical,
    term: range(part.E), termTop: null, options: opts,
    leadType: part.leadType, chips: part.chips ?? 1,
    standoff: range(part.standoff), leadThickness: range(part.leadThickness), extra: part.extra ?? null,
    voltageMapped: mapped, Hunknown: !H, unavailable: false,
  };
}

/**
 * Current sense / shunt (shape 'shunt'). The terminal length b, sometimes H, and the maker's pads depend on
 * the resistance value: `ranges[]` = { label, values[] | rMin..rMax (mΩ), b, H?, land }.
 * `r` (mΩ) picks the range. No range at r → unavailable. r == null → envelope over all ranges, no maker pad
 * (the pad is only defined for one value range).
 */
function normalizeShunt(part, base, r) {
  const opts = shuntRangesAt(part, r).map((g) => ({
    code: g.label, label: g.label, values: g.values ?? null, rMin: g.rMin ?? null, rMax: g.rMax ?? null,
    T: range(g.H ?? part.H), b: range(g.b), land: g.land ?? part.land ?? null, notes: g.land?.notes ?? '',
  }));
  const L = range(part.L), W = range(part.W);
  if (!opts.length) return { ...base, L, W, H: null, term: null, termTop: null, land: null, options: [], unavailable: true };
  const span = (rs) => {
    const mins = rs.map((x) => x.min).filter((v) => v != null);
    return { nom: round(rs.reduce((s, x) => s + x.nom, 0) / rs.length), min: mins.length === rs.length ? Math.min(...mins) : null, max: Math.max(...rs.map((x) => x.max)), maxOnly: rs.some((x) => x.maxOnly) };
  };
  const one = opts.length === 1;
  return {
    ...base, L, W,
    H: one ? opts[0].T : span(opts.map((o) => o.T)),
    term: one ? opts[0].b : span(opts.map((o) => o.b).filter(Boolean)), termTop: null,
    land: one ? opts[0].land : null,
    options: opts, rangeLabel: one ? opts[0].label : null, unavailable: false,
  };
}

/** EIA sizes that have records in a dataset, shortest body first (unknown sizes last, by name). */
export function datasetSizes(data, datasetId) {
  const len = Object.fromEntries(data.eia.sizes.map((s) => [s.imperial, s.L]));
  return [...new Set((data.datasets[datasetId]?.parts || []).map((p) => p.size))]
    .sort((a, b) => (len[a] ?? 99) - (len[b] ?? 99) || a.localeCompare(b));
}

/** Lead types and chip counts available for a leaded sheet (for the UI selectors). */
export function leadedOptions(data, datasetId, size) {
  const parts = (data.datasets[datasetId]?.parts || []).filter((p) => p.size === size);
  return {
    leadTypes: [...new Set(parts.map((p) => p.leadType))].sort(),
    chips: [...new Set(parts.map((p) => p.chips ?? 1))].sort((a, b) => a - b),
  };
}

/** Records for one dataset + size (+ params: {voltage, leadType, chips}), in MFR_ORDER. */
export function select(data, datasetId, size, params = {}) {
  const ds = data.datasets[datasetId];
  if (!ds) return [];
  const kind = kindOf(ds.meta);
  return ds.parts
    .filter((p) => p.size === size)
    .filter((p) => kind !== 'leaded' || ((params.leadType == null || p.leadType === params.leadType) && (params.chips == null || (p.chips ?? 1) === Number(params.chips))))
    .map((p) => ({ ...normalize(p, kind, kind === 'shunt' ? params.resistance ?? null : params.voltage ?? null), datasetId, shape: ds.meta.shape }))
    .sort((a, b) => MFR_ORDER.indexOf(a.mfr) - MFR_ORDER.indexOf(b.mfr));
}

/* ---------------------------------------------------------------- search */

/**
 * One "sheet" per dataset × size (the unit the UI opens). Planned (phase 2) datasets
 * contribute one greyed placeholder sheet each so search can say "coming in Phase II".
 */
export function buildIndex(data) {
  const sheets = [];
  const metricOf = Object.fromEntries(data.eia.sizes.map((s) => [s.imperial, s.metric]));
  for (const meta of data.catalog.datasets) {
    const ds = data.datasets[meta.id];
    if (!ds) {
      sheets.push({ id: `${meta.id}`, datasetId: meta.id, size: null, metric: null, mfrs: [], phase: meta.phase ?? 2, meta, planned: true });
      continue;
    }
    const eiaIdx = (s) => { const i = data.eia.sizes.findIndex((e) => e.imperial === s); return i < 0 ? 1e9 : i; };
    const sizes = [...new Set(ds.parts.map((p) => p.size))].sort((a, b) => eiaIdx(a) - eiaIdx(b));   // EIA order, not file order
    for (const size of sizes) {
      const parts = ds.parts.filter((p) => p.size === size);
      sheets.push({
        id: `${meta.id}/${size}`, datasetId: meta.id, size, metric: metricOf[size] ?? null,
        mfrs: [...new Set(parts.map((p) => p.mfr))].sort((a, b) => MFR_ORDER.indexOf(a) - MFR_ORDER.indexOf(b)),
        voltages: kindOf(meta) === 'mlcc' || kindOf(meta) === 'leaded' ? [...new Set(parts.flatMap((p) => (p.thickness || []).flatMap((t) => t.voltages || [])))].sort((a, b) => a - b) : [],
        leadTypes: kindOf(meta) === 'leaded' ? [...new Set(parts.map((p) => p.leadType))].sort() : [],
        chips: kindOf(meta) === 'leaded' ? [...new Set(parts.map((p) => p.chips ?? 1))].sort((a, b) => a - b) : [],
        resistances: kindOf(meta) === 'shunt' ? shuntValues(parts, meta) : [],
        phase: meta.phase ?? 1, meta, planned: false,
      });
    }
  }
  return sheets;
}

/** Resistance values (mΩ) any record of a shunt sheet covers: discrete lists + catalog values inside continuous ranges. */
function shuntValues(parts, meta) {
  const cat = meta.params?.find((p) => p.id === 'resistance')?.values ?? [];
  const vs = parts.flatMap((p) => (p.ranges ?? []).flatMap((g) => shuntRangeValues(g, cat)));
  return [...new Set(vs.map((v) => round(v, 6)))].sort((a, b) => a - b);
}

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/**
 * Parse a free-text query into facet chips. Recognizes:
 *  size: imperial "0805" (a bare 4-digit code is imperial when both readings exist), metric "2012" / "2012m" / "0603 metric", or L x W in mm "0.6x0.3"
 *  voltage: "50v", "6.3v"
 *  manufacturer: id, name or alias (case/diacritics-insensitive, prefix ≥3 chars)
 *  dataset: any catalog keyword / technology / category (multi-word keywords too)
 * Unrecognized words stay as free text (matched against series names).
 * → { sizes:[], voltage:null|number, mfrs:[], datasets:[], text:[], chips:[{type,value,label}] }
 */
export function parseQuery(q, data) {
  const out = { sizes: [], voltage: null, resistance: null, mfrs: [], datasets: [], text: [], chips: [], leadType: null, chipCount: null };
  let rest = ' ' + norm(q || '') + ' ';
  // lead style (L/J) and stack count facets; they also imply the metal lead frame dataset
  const lt = rest.match(/\s([lj])[- ]?(?:type|lead)s?(?=\s)/);
  if (lt) { out.leadType = lt[1].toUpperCase(); out.chips.push({ type: 'leadType', value: out.leadType, label: `${out.leadType}-lead` }); }
  const cc = rest.match(/\s([12])[- ]?(?:chips?|stack(?:ed)?)(?=\s)/);
  if (cc) { out.chipCount = Number(cc[1]); out.chips.push({ type: 'chipCount', value: out.chipCount, label: `${cc[1]} chip${cc[1] === '1' ? '' : 's'}` }); rest = rest.replace(cc[0], ' '); }
  const add = (type, value, label) => {
    const key = type === 'size' ? 'sizes' : type === 'mfr' ? 'mfrs' : type === 'dataset' ? 'datasets' : null;
    if (type === 'voltage') out.voltage = value; else if (type === 'resistance') out.resistance = value; else if (!out[key].includes(value)) out[key].push(value); else return;
    out.chips.push({ type, value, label });
  };
  // resistance in milliohm: "2mohm", "2 mΩ", "2 milliohm", "0.5mr" (before the keywords, so "mohm" is not read as a type)
  rest = rest.replace(/(^|\s)(\d+(?:[.,]\d+)?)\s*(?:mω|mohms?|milliohms?|mr)(?=\s)/g, (all, pre, n) => {
    const v = Number(n.replace(',', '.'));
    add('resistance', v, `${v} mΩ`);
    if (!out.datasets.includes('shunt-lowohm') && data.datasets?.['shunt-lowohm']) add('dataset', 'shunt-lowohm', 'Current sense / shunt');
    return pre;
  });
  // multi-word dataset keywords first (longest first) so "thick film" beats "film"
  const kw = data.catalog.datasets.flatMap((d) =>
    [...(d.keywords || []), d.technology, d.category].filter(Boolean).map((k) => ({ k: norm(k), d })));
  kw.sort((a, b) => b.k.length - a.k.length);
  for (const { k, d } of kw) {
    const re = new RegExp(`(^|\\s)${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s)`);
    if (k.length >= 1 && re.test(rest)) { add('dataset', d.id, d.technology); rest = rest.replace(re, ' '); }
  }
  const metricToImp = Object.fromEntries(data.eia.sizes.map((s) => [s.metric, s.imperial]));
  const imperials = new Set(data.eia.sizes.map((s) => s.imperial));
  const mfrs = data.catalog.manufacturers;
  // explicit metric syntax: "0603 metric" / "0603 mm" → "0603m"; "0.6x0.3" (L x W in mm) → that size.
  // A bare 4-digit code is always imperial (metric 0603 = imperial 0201 would otherwise collide with imperial 0603).
  rest = rest.replace(/(^|\s)(\d{4})\s+(?:metric|mm)(?=\s)/g, '$1$2m');
  rest = rest.replace(/(^|\s)(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)(?:\s*mm)?(?=\s)/g, (all, pre, a, b) => {
    const l = Number(a.replace(',', '.')), w = Number(b.replace(',', '.'));
    const e = data.eia.sizes.find((z) => Math.abs(z.L - l) < 0.005 && Math.abs(z.W - w) < 0.005);
    if (!e) return all;
    add('size', e.imperial, `${e.imperial} / ${e.metric}M`);
    return pre;
  });
  for (const w of rest.split(/\s+/).filter(Boolean)) {
    let m;
    if (imperials.has(w)) { add('size', w, w); continue; }
    if ((m = w.match(/^(\d{4})m?$/)) && metricToImp[m[1]]) { add('size', metricToImp[m[1]], `${metricToImp[m[1]]} / ${m[1]}M`); continue; }
    if ((m = w.match(/^(\d+(?:[.,]\d+)?)v$/))) { add('voltage', Number(m[1].replace(',', '.')), `${m[1]} V`); continue; }
    const mf = w.length >= 3 && mfrs.find((x) =>
      [x.id, x.name, ...(x.aliases || [])].some((n) => norm(n) === w || norm(n).split(/\s+/).some((p) => p.startsWith(w))));
    if (mf) { add('mfr', mf.id, mf.name); continue; }
    out.text.push(w);
  }
  return out;
}

/** Filter + rank sheets by a parsed query. Empty query → all live sheets. */
export function searchSheets(sheets, query) {
  const { sizes, mfrs, datasets, voltage, text, resistance = null } = query;
  return sheets.filter((s) => {
    if (datasets.length && !datasets.includes(s.datasetId)) return false;
    if (s.planned) return datasets.length > 0 || text.some((t) => (s.meta.keywords || []).some((k) => norm(k).includes(t)));
    if (sizes.length && !sizes.includes(s.size)) return false;
    if (query.leadType && !(s.leadTypes || []).includes(query.leadType)) return false;
    if (query.chipCount && !(s.chips || []).includes(query.chipCount)) return false;
    if (mfrs.length && !mfrs.some((m) => s.mfrs.includes(m))) return false;
    if (voltage != null && s.voltages.length && !s.voltages.includes(voltage)) return false;
    if (voltage != null && !s.voltages.length && s.meta.params?.length === 0) return false;
    if (resistance != null && !(s.resistances ?? []).some((v) => Math.abs(v - resistance) < 1e-9)) return false;
    if (text.length) {
      const hay = norm([s.size, s.metric, s.meta.technology, s.meta.category, ...s.mfrs].join(' '));
      if (!text.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

/** Cross-mfr stats per dimension: average nominal, min of mins, max of maxes, spread. */
export function stats(records, dims = ['L', 'W', 'H']) {
  const out = {};
  for (const d of dims) {
    const rs = records.map((r) => r[d]).filter(Boolean);
    if (!rs.length) { out[d] = null; continue; }
    const mins = rs.map((r) => r.min).filter((v) => v != null);
    out[d] = {
      n: rs.length,
      avgNom: round(rs.reduce((s, r) => s + r.nom, 0) / rs.length),
      minOfMins: mins.length ? Math.min(...mins) : null,
      maxOfMaxes: Math.max(...rs.map((r) => r.max)),
      nomSpread: round(Math.max(...rs.map((r) => r.nom)) - Math.min(...rs.map((r) => r.nom))),
      someMaxOnly: rs.some((r) => r.maxOnly),
    };
  }
  return out;
}

/**
 * IPC-7351B land pattern for rectangular chip components ≥ 0603.
 * S tolerance uses the IPC RMS method; results rounded to 0.05 mm
 * (Z up, G down, X up) like the IPC calculator. Density levels per IPC-7351B Table 3-5.
 */
export const IPC_LEVELS = {
  A: { name: 'Most (A)', JT: 0.55, JH: 0.0, JS: 0.05, courtyard: 0.5 },
  B: { name: 'Nominal (B)', JT: 0.35, JH: 0.0, JS: 0.0, courtyard: 0.25 },
  C: { name: 'Least (C)', JT: 0.15, JH: 0.0, JS: -0.05, courtyard: 0.1 },
};

export function ipc7351(rec, { level = 'B', F = 0.1, P = 0.05 } = {}) {
  const { L, W, term } = rec;
  if (!L || !W || !term || L.min == null || W.min == null || term.min == null) return null;
  const J = IPC_LEVELS[level];
  // IPC-7351 RMS treatment of S (inner terminal distance): Stol = √(CL² + 2·CT²),
  // Smax is pulled in by half the difference between worst-case and RMS tolerance.
  const CL = L.max - L.min, CW = W.max - W.min, CT = term.max - term.min;
  const SminWC = L.min - 2 * term.max, SmaxWC = L.max - 2 * term.min;
  const CS = Math.sqrt(CL * CL + 2 * CT * CT);
  const Smax = SmaxWC - ((SmaxWC - SminWC) - CS) / 2;
  const rss = (c) => Math.sqrt(c * c + F * F + P * P);
  const up = (v) => Math.ceil(round(v / 0.05, 6)) * 0.05, down = (v) => Math.floor(round(v / 0.05, 6)) * 0.05;
  const Z = up(L.min + 2 * J.JT + rss(CL));
  const G = Math.max(0, down(Smax - 2 * J.JH - rss(CS)));
  const X = up(W.min + 2 * J.JS + rss(CW));
  return { padX: round((Z - G) / 2), padY: round(X), gap: round(G), Z: round(Z), level, F, P };
}

/** Outer extent / center distance helpers for any {padX, padY, gap}. */
export const landZ = (l) => round(l.gap + 2 * l.padX);
export const landC = (l) => round(l.gap + l.padX);
