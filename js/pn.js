// SMD_Guide part number engine: decode a pasted part number / generate one from parameters.
// No DOM. Works in the browser and in Node (same loader style as core.js).
// Inputs are data/partnumbers/*.json (see data/partnumbers/SCHEMA.md). The engine never "fixes" data files:
// where the data is ambiguous it returns several candidates (or none) instead of guessing.

/* ------------------------------------------------------------------ loading */

const num12 = (x) => Number(Number(x).toPrecision(12));

/** Resolve a manufacturer string to a catalog id (exact, then longest name/alias prefix). Unknown -> unchanged. */
export function normalizeMfr(raw, catalog) {
  const s = String(raw ?? '').trim().toLowerCase();
  const list = catalog?.manufacturers ?? [];
  for (const m of list) if ([m.id, m.name, ...(m.aliases ?? [])].some((n) => String(n).toLowerCase() === s)) return m.id;
  let best = null, bestLen = 0;
  for (const m of list) {
    for (const n of [m.id, m.name, ...(m.aliases ?? [])]) {
      const t = String(n).toLowerCase();
      if (t.length >= 3 && s.startsWith(t) && t.length > bestLen) { best = m.id; bestLen = t.length; }
    }
  }
  return best ?? String(raw ?? '');
}

const DATASET_ALIASES = { 'mlcc-metalframe': 'mlcc-metal-frame' };
const normExample = (s) => String(s).replace(/\s+/g, '').toUpperCase();

/** Normalize one raw pattern file (never mutates the input). */
export function normalizePattern(raw, id, catalog) {
  const p = JSON.parse(JSON.stringify(raw));
  const examples = [];
  for (const e of [p.example, ...(p.examples ?? [])]) if (e && !examples.includes(normExample(e))) examples.push(normExample(e));
  const segments = p.segments.map((s) => {
    const seg = { ...s };
    if (seg.type === 'enum') {
      const len = seg.length;
      // Display tidy-up only (codes untouched): ASCII "+-" in datasheet-transcribed labels → "±".
      const pm = (t) => (typeof t === 'string' ? t.replace(/\+\s?-\s?(?=\d)/g, '±') : t);
      seg.options = (seg.options ?? []).filter((o) => len == null || String(o.code).length === len)
        .map((o) => ({ ...o, label: pm(o.label), value: typeof o.value === 'string' && /^\+\s?-/.test(o.value) ? pm(o.value) : o.value }));
      seg.sorted = [...seg.options].sort((a, b) => String(b.code).length - String(a.code).length);
    }
    return seg;
  });
  const mainValue = segments.find((s) => s.type === 'value' && s.unit) ?? segments.find((s) => s.type === 'value' && s.id === 'value') ?? null;
  return {
    id,
    mfr: normalizeMfr(p.mfr, catalog),
    mfrRaw: p.mfr,
    series: p.series,
    datasetId: DATASET_ALIASES[p.datasetId] ?? p.datasetId,
    example: { pn: p.example ? normExample(p.example) : null, verbatim: p.exampleIsVerbatim ?? null },
    examples,
    extraExamples: (p.constructedExamples ?? []).map(normExample),
    segments,
    mainValueId: mainValue?.id ?? null,
    constraints: p.constraints ?? [],
    notInPartNumber: p.notInPartNumber ?? [],
    source: p.source ?? null,
    verified: p.verified ?? null,
    notes: p.notes ?? '',
  };
}

export async function loadPatterns(base = './data/') {
  const get = async (f) => {
    if (typeof window === 'undefined') {
      const { readFile } = await import('node:fs/promises');
      return JSON.parse(await readFile(new URL(base + f, import.meta.url.replace(/js\/pn\.js$/, '')), 'utf8'));
    }
    const r = await fetch(base + f);
    if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
    return r.json();
  };
  const [catalog, index] = await Promise.all([get('catalog.json'), get('partnumbers/index.json')]);
  const files = await Promise.all(index.files.map((f) => get('partnumbers/' + f)));
  return files.map((raw, i) => normalizePattern(raw, index.files[i].replace(/\.json$/, ''), catalog));
}

/* ------------------------------------------------------------------ values */

const RE = {
  p3: /^(\d{3}|\dR\d|R\d\d)$/,
  e4: /^(\d{4}|\d{2}R\d|\dR\d{2}|R\d{3})$/,
  rn: /^(\d+[RKM]\d*)$/,
  rl: /^(\d*[RL]\d*)$/,
};

/** Code -> number (ohms / pF), or null when the code is not valid for the encoding. */
export function codeToValue(encoding, code) {
  const c = String(code ?? '').toUpperCase();
  if (encoding === 'pf-3' || encoding === 'eia-3') {
    if (!RE.p3.test(c)) return null;
    if (c.includes('R')) return num12(parseFloat(c.replace('R', '.')));
    if (c[2] === '8' || c[2] === '9') return null;            // x0.01 / x0.1 multiplier conventions: not used here, refuse
    return parseInt(c.slice(0, 2), 10) * 10 ** parseInt(c[2], 10);
  }
  if (encoding === 'eia-4') {
    if (!RE.e4.test(c)) return null;
    if (c.includes('R')) return num12(parseFloat(c.replace('R', '.')));
    if (c[3] === '8' || c[3] === '9') return null;
    return parseInt(c.slice(0, 3), 10) * 10 ** parseInt(c[3], 10);
  }
  if (encoding === 'r-notation') {
    const m = /^(\d+)([RKM])(\d*)$/.exec(c);
    if (!m) return null;
    return num12(parseFloat(`${m[1]}.${m[3] || '0'}`) * { R: 1, K: 1e3, M: 1e6 }[m[2]]);
  }
  if (encoding === 'rl-notation') {
    const m = /^(\d*)([RL])(\d*)$/.exec(c);
    if (!m || !(m[1] + m[3])) return null;
    return num12(parseFloat(`${m[1] || '0'}.${m[3] || '0'}`) * (m[2] === 'L' ? 1e-3 : 1));
  }
  return null;
}

/**
 * rl-notation (low-ohm shunts): R = decimal point in ohms, L = decimal point in milliohms, a leading zero is
 * dropped (R002 = 0.002 Ω, L500 = 0.5 mΩ, 2L000 = 2 mΩ). seg.milliBelow (Ω): values below it are written
 * with L (Vishay 0.01, KOA 0.1); without it R is always used (Isabellenhütte). seg.length pads with trailing zeros.
 */
export function rlCode(number, seg = {}) {
  const n = Number(number);
  if (!(n > 0)) return null;
  const milli = seg.milliBelow != null && n < seg.milliBelow * (1 - 1e-9);
  const [a, b = ''] = String(num12(milli ? n * 1e3 : n)).split('.');
  let code = (a === '0' ? '' : a) + (milli ? 'L' : 'R') + b;
  if (seg.length) { if (code.length > seg.length) return null; code = code.padEnd(seg.length, '0'); }
  return code;
}

// significant digits + exponent of the first digit, e.g. 4700 -> {d:'47', e:3}
function sig(n) {
  const [m, ex] = num12(n).toExponential().split('e');
  return { d: m.replace('.', ''), e: parseInt(ex, 10) };
}

/** Number (ohms / pF) -> code, or null if the number cannot be written exactly in this encoding. */
export function valueToCode(encoding, number) {
  const n = Number(number);
  if (!Number.isFinite(n) || n < 0) return null;
  if (encoding === 'r-notation') {
    if (n === 0) return '0R';
    const { d } = sig(n);
    if (d.length > 3 || n < 1 || n >= 1e9) return null;
    const [v, ch] = n < 1e3 ? [n, 'R'] : n < 1e6 ? [n / 1e3, 'K'] : [n / 1e6, 'M'];
    const [a, b = ''] = String(num12(v)).split('.');
    return a + ch + b;
  }
  if (encoding === 'pf-3' || encoding === 'eia-3') {
    if (n === 0) return encoding === 'eia-3' ? '000' : null;
    const { d, e } = sig(n);
    if (d.length > 2) return null;
    if (e === -1) return d.length === 1 ? (encoding === 'pf-3' ? '0R' + d : 'R' + d + '0') : 'R' + d;
    if (e < -1) return null;
    if (e === 0) return n < 10 ? d[0] + 'R' + (d[1] ?? '0') : null;
    const k = e - 1;
    return k > 7 ? null : d.padEnd(2, '0') + k;
  }
  if (encoding === 'eia-4') {
    if (n === 0) return '0000';
    const { d, e } = sig(n);
    if (d.length > 3) return null;
    const p = d.padEnd(3, '0');
    if (e === -1) return 'R' + p;
    if (e < -1) return null;
    if (e === 0) return p[0] + 'R' + p.slice(1);
    if (e === 1) return p.slice(0, 2) + 'R' + p[2];
    const k = e - 2;
    return k > 7 ? null : p + k;
  }
  return null;
}

const E_LISTS = {
  E3: [1.0, 2.2, 4.7],
  E6: [1.0, 1.5, 2.2, 3.3, 4.7, 6.8],
  E12: [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2],
  E24: [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1],
};
const E_FORMULA = { E48: 48, E96: 96, E192: 192 };
/** true / false, or null when the series name is unknown. */
function inSeries(series, n) {
  if (!(n > 0)) return true;
  const { d } = sig(n);
  if (d.length > 3) return false;
  const m = Math.round(parseInt(d.padEnd(3, '0'), 10));                 // 100..999 mantissa x100
  if (E_LISTS[series]) return E_LISTS[series].some((v) => Math.round(v * 100) === m);
  if (E_FORMULA[series]) {
    const N = E_FORMULA[series];
    for (let i = 0; i < N; i++) if (Math.round(10 ** (i / N) * 100) === m) return true;
    return false;
  }
  return null;
}

const UNIT_BASE = { pf: 1, nf: 1e3, µf: 1e6, uf: 1e6, f: 1e12, ohm: 1, Ω: 1, mohm: 1e-3, mΩ: 1e-3, kohm: 1e3, kΩ: 1e3, Mohm: 1e6, MΩ: 1e6 };
const unitBase = (u) => UNIT_BASE[u] ?? UNIT_BASE[String(u).toLowerCase()] ?? null;

export function formatValue(number, unit) {
  if (number == null) return '';
  const cap = /f$/i.test(unit ?? '');
  const f = (v, u) => `${num12(v)} ${u}`;
  if (cap) return number < 1e3 ? f(number, 'pF') : number < 1e6 ? f(number / 1e3, 'nF') : number < 1e9 ? f(number / 1e6, 'µF') : f(number / 1e9, 'mF');
  if (number > 0 && number < 0.1) return f(number * 1e3, 'mΩ');
  return number < 1e3 ? f(number, 'Ω') : number < 1e6 ? f(number / 1e3, 'kΩ') : f(number / 1e6, 'MΩ');
}

/* ------------------------------------------------------------------ constraints */

const asList = (x) => (Array.isArray(x) ? x : [x]);

function ifMatches(c, ctx) {
  if (!c.if) return false;
  return Object.entries(c.if).every(([k, want]) => k in ctx && asList(want).map(String).includes(String(ctx[k])));
}

/** Effective encoding of the main value segment for this combination of codes. */
function effectiveEncoding(p, seg, ctx) {
  let enc = seg.encoding;
  for (const c of p.constraints) if (c.then && 'value.encoding' in c.then && ifMatches(c, ctx)) enc = c.then['value.encoding'];
  return enc;
}

function segNum(seg, code) {                                // numeric V of an enum option, "1 kV" aware
  const o = seg?.options?.find((x) => x.code === code);
  const m = /^\s*([\d.]+)\s*(k?)\s*V?\b/i.exec(String(o?.value ?? ''));
  return m ? parseFloat(m[1]) * (m[2] ? 1000 : 1) : null;
}

/**
 * Evaluate the pattern's constraints for decoded/entered codes.
 * Returns { violations[], infos[], hints[] }. violations = known rules that are broken.
 */
function runConstraints(p, ctx, value) {
  const violations = [], infos = [], hints = [];
  const main = p.segments.find((s) => s.id === p.mainValueId);
  const pu = main ? unitBase(main.unit) : null;
  const segIds = new Set(p.segments.map((s) => s.id));
  for (const c of p.constraints) {
    if (!c.then) { if (c.text) infos.push(c.text); continue; }
    if (!ifMatches(c, ctx)) continue;
    const t = c.then;
    const cu = t.unit != null ? unitBase(t.unit) : pu;
    const k = pu != null && cu != null ? cu / pu : 1;
    for (const [key, want] of Object.entries(t)) {
      if (key === 'unit' || key === 'value.encoding') continue;
      if (key === 'value.min' || key === 'value.max') {
        if (value == null) continue;
        const lim = want * k;
        if (key === 'value.min' && value < lim * (1 - 1e-9)) violations.push(`value ${formatValue(value, main.unit)} is below the minimum ${formatValue(lim, main.unit)} for ${JSON.stringify(c.if)}`);
        if (key === 'value.max' && value > lim * (1 + 1e-9)) violations.push(`value ${formatValue(value, main.unit)} is above the maximum ${formatValue(lim, main.unit)} for ${JSON.stringify(c.if)}`);
      } else if (key === 'value.series') {
        if (value == null || value === 0) continue;
        const res = asList(want).map((s) => inSeries(s, value));
        if (res.every((r) => r === null)) infos.push(`unknown value series ${JSON.stringify(want)}`);
        else if (!res.some((r) => r === true)) violations.push(`value ${formatValue(value, main.unit)} is not in ${asList(want).join('/')} for ${JSON.stringify(c.if)}`);
      } else if (key === 'value.ranges') {
        if (value == null) continue;
        const ok = want.some((r) => value >= r.min * k * (1 - 1e-9) && (r.maxInclusive === false ? value < r.max * k : value <= r.max * k * (1 + 1e-9)));
        if (!ok) violations.push(`value ${formatValue(value, main.unit)} is outside the listed ranges for ${JSON.stringify(c.if)}`);
      } else if (key === 'voltage.max') {
        const v = segNum(p.segments.find((s) => s.id === 'voltage'), ctx.voltage);
        if (v != null && v > want) violations.push(`voltage ${v} V is above the maximum ${want} V for ${JSON.stringify(c.if)}`);
      } else if (segIds.has(key)) {
        if (ctx[key] === '' || ctx[key] == null) continue;                  // optional segment left out
        if (!asList(want).map(String).includes(String(ctx[key]))) violations.push(`${key}=${ctx[key]} is not allowed for ${JSON.stringify(c.if)} (allowed: ${asList(want).join(', ')})`);
      } else if (key.startsWith('thickness')) {
        hints.push({ key, values: want, if: c.if });
      } else if (key === 'power') {
        hints.push({ key, values: want, if: c.if });
      } else {
        infos.push(`unhandled constraint key "${key}" for ${JSON.stringify(c.if)}`);
      }
    }
  }
  return { violations, infos, hints };
}

/* ------------------------------------------------------------------ value interpretation */

/** Interpret one value token of segment `seg` (given the effective encoding). Returns number | null (raw). */
function interpret(seg, enc, code) {
  if (enc && enc !== 'custom') return codeToValue(enc, code);
  const notes = seg.notes ?? '';
  const c = code.toUpperCase();
  if (seg.unit && /f$/i.test(seg.unit)) {                                   // Knowles-style: "0" + pf-3
    if (seg.length === 4 && /first digit (is )?0/i.test(notes) && c[0] === '0') return codeToValue('pf-3', c.slice(1));
    return null;
  }
  if (seg.unit) {
    if (/^\d+$/.test(c) && /^0+$/.test(c)) return 0;                      // jumper
    const r = codeToValue('r-notation', c);
    if (r != null) return r;
    if (/^\d+$/.test(c) && /significant/i.test(notes)) {
      if (c.length === 3) return codeToValue('eia-3', c);
      if (c.length === 4) return codeToValue('eia-4', c);
    }
  }
  return null;
}

function valueTokens(seg, s, pos) {
  const enc = seg.encoding;
  const out = [];
  const take = (len, re) => { const t = s.substr(pos, len); if (t.length === len && re.test(t)) out.push(t); };
  if (enc === 'pf-3' || enc === 'eia-3') take(3, RE.p3);
  else if (enc === 'eia-4') take(4, RE.e4);
  else if (enc === 'r-notation') { for (let L = 8; L >= 2; L--) take(L, RE.rn); if (s.substr(pos, 2) === '0R' && !out.includes('0R')) out.push('0R'); }
  else if (enc === 'rl-notation') { if (seg.length) take(seg.length, RE.rl); else for (let L = 6; L >= 2; L--) take(L, RE.rl); }
  else {
    const re = /^[0-9A-Z]+$/;
    if (seg.length) take(seg.length, re);
    else for (let L = 6; L >= 2; L--) take(L, re);
  }
  return out;
}

/* ------------------------------------------------------------------ decode */

function parseAll(p, s, softDash) {
  const out = [], seen = new Set();
  const segs = p.segments;
  const rec = (i, pos, acc) => {
    if (out.length >= 64) return;
    if (i === segs.length) {
      if (pos !== s.length) return;
      const key = acc.map((a) => a.seg.id + '=' + a.code).join('|');
      if (!seen.has(key)) { seen.add(key); out.push({ acc, softDash: acc.some((a) => a.dashSkipped) }); }
      return;
    }
    const seg = segs[i];
    if (seg.type === 'literal') {
      const code = seg.code ?? '';
      if (s.startsWith(code, pos)) rec(i + 1, pos + code.length, [...acc, { seg, code }]);
      if (code && (seg.optional || (softDash && code === '-'))) rec(i + 1, pos, [...acc, { seg, code: '', skipped: true, dashSkipped: !seg.optional }]);
      return;
    }
    if (seg.type === 'enum') {
      for (const o of seg.sorted) if (s.startsWith(String(o.code), pos)) rec(i + 1, pos + String(o.code).length, [...acc, { seg, code: String(o.code), opt: o }]);
      if (seg.optional) rec(i + 1, pos, [...acc, { seg, code: '', skipped: true }]);
      return;
    }
    if (seg.type === 'value') {
      for (const t of valueTokens(seg, s, pos)) rec(i + 1, pos + t.length, [...acc, { seg, code: t }]);
      if (seg.optional) rec(i + 1, pos, [...acc, { seg, code: '', skipped: true }]);
    }
  };
  rec(0, 0, []);
  return out;
}

function buildCandidate(p, parsed, data) {
  const ctx = {};
  for (const a of parsed.acc) ctx[a.seg.id] = a.code;
  const warnings = [];
  let score = 0, number = null, valueSeg = null, mainRaw = false;
  const segments = parsed.acc.map((a) => {
    const { seg, code } = a;
    let value = null, label = seg.label ?? '';
    if (seg.type === 'enum') {
      if (a.opt) { value = a.opt.value ?? null; label = a.opt.label ?? label; }
      score += code.length;
    } else if (seg.type === 'literal') {
      score += code.length;
    } else if (seg.type === 'value' && !a.skipped) {
      if (seg.id === p.mainValueId) {
        const enc = effectiveEncoding(p, seg, ctx);
        const v = interpret(seg, enc, code);
        valueSeg = seg;
        if (v == null) { mainRaw = true; warnings.push(`value code ${code} could not be interpreted (${enc})`); score -= 3; }
        else { number = v; if (enc && enc !== 'custom' && seg.encoding !== enc) warnings.push(`value uses ${enc} here`); }
        value = v;
      } else { value = code; score -= 0.5; }                                // free custom token (e.g. Murata spec code)
    }
    return { id: seg.id, code, value, label };
  });
  if (parsed.softDash) { warnings.push('"-" separator missing in the pasted text'); score -= 1; }
  // encoding shape expected by the constraints (e.g. ASJ: 3-digit for G/J, 4-digit for B/D/F)
  if (valueSeg && !mainRaw && valueSeg.encoding === 'custom') {
    const enc = effectiveEncoding(p, valueSeg, ctx);
    if (enc !== 'custom' && codeToValue(enc, ctx[valueSeg.id]) == null) warnings.push(`value code does not fit ${enc}`);
  }
  const cons = runConstraints(p, ctx, number);
  warnings.push(...cons.violations);
  score -= 2 * cons.violations.length;
  const value = valueSeg && !mainRaw
    ? { code: ctx[valueSeg.id], number, unit: valueSeg.unit, text: formatValue(number, valueSeg.unit) }
    : null;
  const cand = { patternId: p.id, mfr: p.mfr, series: p.series, datasetId: p.datasetId, segments, value, score, warnings };
  if (data) cand.info = describe(cand, data);
  return cand;
}

/** Decode a pasted part number. Returns Candidate[] best first; [] when nothing matches. Ties = ambiguous. */
export function decode(input, patterns, data) {
  const s0 = String(input ?? '').toUpperCase().replace(/\s+/g, '');
  if (!s0) return [];
  // strict as typed, then a dash-less variant in which a "-" separator literal may be missing (flagged with a warning)
  const variants = [{ s: s0, soft: false }, { s: s0.replace(/-/g, ''), soft: true }];
  const out = [], seen = new Set();
  for (const p of patterns) {
    for (const v of variants) {
      for (const parsed of parseAll(p, v.s, v.soft)) {
        const cand = buildCandidate(p, parsed, data);
        const key = p.id + '|' + cand.segments.map((x) => x.id + '=' + x.code).join('|');
        if (!seen.has(key)) { seen.add(key); out.push(cand); }
      }
    }
  }
  return out.map((c, i) => [c, i]).sort((a, b) => b[0].score - a[0].score || a[1] - b[1]).map((x) => x[0]);
}

/* ------------------------------------------------------------------ encode */

export function encode(p, values = {}) {
  const errors = [], warnings = [];
  const ctx = {};
  const codeOf = (seg) => (seg.id === p.mainValueId && 'value' in values && !(seg.id in values) ? values.value : values[seg.id]);
  // pass 1: codes of enum segments (needed to resolve the value encoding)
  for (const seg of p.segments) {
    if (seg.type === 'enum') {
      const v = values[seg.id];
      if (v === undefined || v === null || v === '') {
        if (seg.options.some((o) => o.code === '') ) ctx[seg.id] = '';
        else if (seg.optional) ctx[seg.id] = '';
        else errors.push(`missing required segment: ${seg.id}`);
      } else if (!seg.options.some((o) => o.code === String(v))) errors.push(`${seg.id}: code "${v}" is not an option`);
      else ctx[seg.id] = String(v);
    } else if (seg.type === 'literal') ctx[seg.id] = seg.code ?? '';
  }
  let pn = '', number = null;
  for (const seg of p.segments) {
    if (seg.type === 'literal') { if (!seg.optional) pn += seg.code ?? ''; continue; }
    if (seg.type === 'enum') { pn += ctx[seg.id] ?? ''; continue; }
    const v = codeOf(seg);
    const optional = !!seg.optional;
    if (v === undefined || v === null || v === '') {
      if (!optional) errors.push(`missing required segment: ${seg.id}`);
      ctx[seg.id] = '';
      continue;
    }
    const isMain = seg.id === p.mainValueId;
    const enc = isMain ? effectiveEncoding(p, seg, ctx) : seg.encoding;
    let code = null;
    if (typeof v === 'number') {
      if (!isMain) { errors.push(`${seg.id}: free code segment, pass the code as a string`); continue; }
      if (enc === 'custom') {
        if (seg.unit && /f$/i.test(seg.unit) && seg.length === 4 && /first digit (is )?0/i.test(seg.notes ?? '')) {
          const c3 = valueToCode('pf-3', v);
          code = c3 ? '0' + c3 : null;
        }
        if (code == null) { errors.push(`${seg.id}: custom encoding, pass the code string (cannot derive it from ${v})`); continue; }
      } else {
        code = enc === 'rl-notation' ? rlCode(v, seg) : valueToCode(enc, v);
        if (code == null) { errors.push(`${seg.id}: ${v} cannot be written exactly in ${enc}${seg.length ? ` (${seg.length} characters)` : ''}`); continue; }
      }
    } else {
      code = String(v).toUpperCase();
      if (seg.length && code.length !== seg.length) { errors.push(`${seg.id}: code "${code}" must be ${seg.length} characters`); continue; }
      if (isMain && enc !== 'custom' && codeToValue(enc, code) == null) { errors.push(`${seg.id}: "${code}" is not a valid ${enc} code`); continue; }
      if (isMain && enc === 'rl-notation' && rlCode(codeToValue(enc, code), seg) !== code) { errors.push(`${seg.id}: "${code}" is not how this maker writes ${formatValue(codeToValue(enc, code), seg.unit)} (expected ${rlCode(codeToValue(enc, code), seg) ?? 'no valid code'})`); continue; }
      if (!isMain && !/^[0-9A-Z]+$/.test(code)) { errors.push(`${seg.id}: invalid characters in "${code}"`); continue; }
      if (isMain && enc === 'custom' && !/^[0-9A-Z]+$/.test(code)) { errors.push(`${seg.id}: invalid characters in "${code}"`); continue; }
    }
    ctx[seg.id] = code;
    if (isMain) number = typeof v === 'number' ? v : interpret(seg, enc, code);
    pn += code;
  }
  const cons = runConstraints(p, ctx, number);
  errors.push(...cons.violations);
  warnings.push(...cons.infos.map((t) => `rule not enforced: ${t}`));
  const res = { pn: errors.length ? null : pn, errors, warnings, codes: ctx, hints: cons.hints };
  if (!errors.length) {
    const back = decode(pn, [p]);
    const same = back.some((c) => c.segments.every((x) => x.code === (ctx[x.id] ?? x.code)));
    if (!same) warnings.push('round-trip check: the generated number does not decode back to the same segments');
  }
  return res;
}

/* ------------------------------------------------------------------ describe */

const segOf = (c, id) => c.segments.find((s) => s.id === id);

function eiaSize(value, label) {
  if (/^\d{4}$/.test(String(value ?? ''))) return String(value);
  const m = /\b(\d{4})\b/.exec(String(value ?? '') + ' ' + String(label ?? ''));
  return m && !/mm/i.test(m[0]) ? m[1] : null;
}

const firstWord = (s) => String(s ?? '').trim().split(/[\s(/]/)[0].toUpperCase();

export function describe(cand, data) {
  const warnings = [];
  const sz = segOf(cand, 'size');
  let size = sz ? eiaSize(sz.value, sz.label) : null;
  const vseg = segOf(cand, 'voltage');
  let voltage = null;
  if (vseg?.value != null) {
    const m = /^\s*([\d.]+)\s*(k?)\s*V?/i.exec(String(vseg.value));
    if (m) voltage = parseFloat(m[1]) * (m[2] ? 1000 : 1);
  }
  const chipsSeg = segOf(cand, 'chips');
  let chips = null;
  if (chipsSeg) chips = parseInt(chipsSeg.code, 10) || null;
  else {
    const lab = (segOf(cand, 'tcode') ?? segOf(cand, 'struct'))?.label ?? '';
    const m = /(\d)\s*chips?/i.exec(lab) ?? (/single/i.test(lab) ? [0, '1'] : null);
    if (m) chips = parseInt(m[1], 10);
  }
  const ctl = segOf(cand, 'control');
  let leadType = cand.datasetId === 'mlcc-metal-frame' && cand.mfr === 'PDC' && ctl ? ctl.code : null;

  let thickness = null;
  const tseg = segOf(cand, 'thickness') ?? segOf(cand, 'tcode');
  const parts = data?.datasets?.[cand.datasetId]?.parts;
  const tdiel = ['temp', 'diel', 'dielectric', 'tc'].map((id) => segOf(cand, id)?.value).find(Boolean);
  if (parts) {
    // records of this maker + series (+ size, + chips/lead for stacked frames)
    const recs = parts.filter((r) => normalizeMfr(r.mfr, data.catalog) === cand.mfr && firstWord(r.series) === firstWord(cand.series));
    if (!size) {                                                            // e.g. TDK: size code is not an EIA code
      const hit = recs.find((r) => r.mfrSizeCode === `${firstWord(cand.series)}${segOf(cand, 'size')?.code ?? ''}${segOf(cand, 'struct')?.code ?? ''}`);
      if (hit) size = hit.size;
    }
    if (!size) {                                                            // e.g. Isabellenhütte FMP: one size per series, no size code
      const ss = [...new Set(recs.map((r) => r.size))];
      if (ss.length === 1) size = ss[0];
    }
    if (!leadType) {
      const lts = [...new Set(recs.filter((r) => r.size === size && (chips == null || r.chips === chips)).map((r) => r.leadType).filter(Boolean))];
      if (lts.length === 1) leadType = lts[0];
    }
    if (tseg && tseg.code) {
      let cands = recs.filter((r) => r.size === size && (chips == null || r.chips == null || r.chips === chips) && (!ctl || cand.mfr !== 'PDC' || r.leadType === leadType));
      if (cand.mfr === 'PDC' && cand.datasetId === 'mlcc-metal-frame' && sz) cands = cands.filter((r) => String(r.mfrSizeCode) === `${chips}${sz.code}`);
      const ents = [];
      for (const r of cands) for (const t of r.thickness ?? []) {
        if (String(t.code) !== tseg.code) continue;
        if (voltage != null && t.voltages?.length && !t.voltages.includes(voltage)) continue;
        if (tdiel && t.dielectric && String(t.dielectric).toUpperCase() !== String(tdiel).toUpperCase()) continue;
        ents.push(t);
      }
      const distinct = [];
      for (const t of ents) if (!distinct.some((u) => JSON.stringify(u.T) === JSON.stringify(t.T))) distinct.push(t);
      if (distinct.length === 1) thickness = { code: tseg.code, T: distinct[0].T };
      else if (distinct.length === 0) warnings.push(`thickness code ${tseg.code} not found in the ${cand.datasetId} data for this size/voltage`);
      else warnings.push(`thickness code ${tseg.code} is ambiguous in the ${cand.datasetId} data (${distinct.length} different records)`);
    }
  } else if (tseg) warnings.push('no site data given, thickness not looked up');

  // shunts: the resistance value picks the terminal length / pad range on the sheet (mΩ)
  const resistance = cand.datasetId === 'shunt-lowohm' && cand.value?.number > 0 ? num12(cand.value.number * 1e3) : null;
  const q = [];
  if (resistance != null) q.push(`r=${resistance}`);
  if (cand.datasetId === 'mlcc-metal-frame') { if (leadType) q.push(`lead=${encodeURIComponent(leadType)}`); if (chips) q.push(`chips=${chips}`); }
  if (voltage != null) q.push(`v=${voltage}`);
  q.push(`m=${encodeURIComponent(cand.mfr)}`);
  if (thickness && cand.datasetId === 'mlcc') q.push(`t=${encodeURIComponent(thickness.code)}`);
  const hash = `#/${cand.datasetId}${size ? '/' + size : ''}?${q.join('&')}`;
  return {
    datasetId: cand.datasetId, size, voltage, resistance, leadType, chips, mfr: cand.mfr,
    thickness, valueText: cand.value?.text ?? '', hash, warnings,
  };
}
