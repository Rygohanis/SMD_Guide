// SMD Guide UI: search, URL state, 2D SVG views, title block, wiring to the 3D viewer (scene.js).
import { loadData, buildIndex, parseQuery, searchSheets, select, stats, ipc7351, IPC_LEVELS, landZ, MFR_ORDER, kindOf, leadedOptions, shuntRangesAt } from './core.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f2 = (v) => (v == null ? '–' : v.toFixed(2));
/* IPC pads can sit on a 0.025 grid: show the third decimal only when it is not zero */
const fIpc = (v) => (v == null ? '–' : Math.round(v * 1000) % 10 ? v.toFixed(3) : v.toFixed(2));
const DEFAULT = { ds: 'res-thickfilm', size: '0805' };
const DEFAULT_LAYERS = ['body', 'tol', 'land'];
const LAYER_KEYS = ['body', 'tol', 'land', 'mfr', 'dims2'];
const VIEW_NAMES = ['iso', 'top', 'bottom', 'front', 'side'];
const THEME_KEY = 'smdguide.theme';

/* maker id (as in the data) → CSS var key, short label, marker shape (shape + color, so color is never the only cue) */
const MFR = {
  KOA: { key: 'koa', short: 'KOA', shape: 'circle' },
  Vishay: { key: 'vishay', short: 'Vishay', shape: 'square' },
  Yageo: { key: 'yageo', short: 'Yageo', shape: 'triangle' },
  'KYOCERA AVX': { key: 'avx', short: 'AVX', shape: 'diamond' },
  ASJ: { key: 'asj', short: 'ASJ', shape: 'hexagon' },
  Walsin: { key: 'walsin', short: 'Walsin', shape: 'tri-down' },
  PDC: { key: 'pdc', short: 'PDC', shape: 'plus' },
  Murata: { key: 'murata', short: 'Murata', shape: 'star' },
  Samsung: { key: 'samsung', short: 'Samsung', shape: 'pentagon' },
  Knowles: { key: 'knowles', short: 'Knowles', shape: 'tri-right' },
  TDK: { key: 'tdk', short: 'TDK', shape: 'tri-left' },
  KEMET: { key: 'kemet', short: 'KEMET', shape: 'bowtie' },
  Isabellenhuette: { key: 'isa', short: 'Isabellenhütte', name: 'Isabellenhütte', shape: 'cross' },
};
const DRAW_CODE = { 'res-thickfilm': 'RES', 'shunt-lowohm': 'SHUNT', mlcc: 'MLCC', 'mlcc-metal-frame': 'MLCC-LF' };
const LEAD_NAME = { L: 'L-type', J: 'J-type', tab: 'Tab' };
/* thickness not tied to a size: H indicative drawn in 3D (mm) */
const H_INDICATIVE = (chips) => 3 + (chips - 1) * 2.5;
const REPO_URL = 'https://github.com/Rygohanis/SMD_Guide';
const isLeaded = (sheet) => sheet?.meta?.shape === 'mlcc-leaded';
const isShunt = (sheet) => sheet?.meta?.shape === 'shunt';
const fmtR = (r) => `${r} mΩ`;
/* display name: the data id, unless the id is an ASCII stand-in (Isabellenhuette) */
const mName = (m) => MFR[m]?.name ?? m;
const col = (m) => `var(--mfr-${MFR[m]?.key ?? 'koa'})`;

let data, sheets, viewer = null, crosscheck = null;   // crosscheck: data/crosscheck.json, optional (output of scripts/crosscheck.mjs)
/* part number engine (js/pn.js), loaded lazily; the page works without it */
let pnMod = null, patterns = null, patternsP = null, patternsErr = null, pnWanted = false;
const state = { sheet: null, voltage: null, r: null, leadType: null, chips: null, mfrs: null, layers: new Set(DEFAULT_LAYERS), level: 'B', theme: 'light', view: 'iso', t: null, pn: null, pnIn: null, fromMfr: null };
let appliedView = 'iso';   // what the 3D viewer currently shows (null after a manual orbit)

/* ------------------------------------------------------------ marks */
function mark(shape, x, y, r, color, hollow = false) {
  const fill = hollow ? 'var(--sheet)' : color;
  const st = ` style="fill:${fill};stroke:${color};stroke-width:1.4"`;
  switch (shape) {
    case 'circle': return `<circle cx="${x}" cy="${y}" r="${r}"${st}/>`;
    case 'square': return `<rect x="${x - r * .85}" y="${y - r * .85}" width="${r * 1.7}" height="${r * 1.7}"${st}/>`;
    case 'triangle': return `<polygon points="${x},${y - r * 1.1} ${x + r},${y + r * .75} ${x - r},${y + r * .75}"${st}/>`;
    case 'diamond': return `<polygon points="${x},${y - r * 1.15} ${x + r * 1.15},${y} ${x},${y + r * 1.15} ${x - r * 1.15},${y}"${st}/>`;
    case 'tri-down': return `<polygon points="${x},${y + r * 1.1} ${x + r},${y - r * .75} ${x - r},${y - r * .75}"${st}/>`;
    case 'star': { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .5 : r * 1.2; p.push(`${(x + rr * Math.cos(a)).toFixed(2)},${(y + rr * Math.sin(a)).toFixed(2)}`); } return `<polygon points="${p.join(' ')}"${st}/>`; }
    case 'pentagon': { const p = []; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; p.push(`${(x + r * 1.1 * Math.cos(a)).toFixed(2)},${(y + r * 1.1 * Math.sin(a)).toFixed(2)}`); } return `<polygon points="${p.join(' ')}"${st}/>`; }
    case 'tri-right': return `<polygon points="${x + r * 1.1},${y} ${x - r * .75},${y - r} ${x - r * .75},${y + r}"${st}/>`;
    case 'tri-left': return `<polygon points="${x - r * 1.1},${y} ${x + r * .75},${y - r} ${x + r * .75},${y + r}"${st}/>`;
    case 'bowtie': return `<polygon points="${x - r},${y - r} ${x + r},${y + r} ${x + r},${y - r} ${x - r},${y + r}"${st}/>`;
    case 'plus': return `<path d="M${x - r * 1.1} ${y}H${x + r * 1.1}M${x} ${y - r * 1.1}V${y + r * 1.1}" style="stroke:${color};stroke-width:2.4;fill:none"/>`;
    case 'cross': { const q = r * 0.95; return `<path d="M${x - q} ${y - q}L${x + q} ${y + q}M${x + q} ${y - q}L${x - q} ${y + q}" style="stroke:${color};stroke-width:2.6;fill:none"/>`; }
    case 'hexagon': { const q = r * 1.15, w = q * .866; return `<polygon points="${x},${y - q} ${x + w},${y - q / 2} ${x + w},${y + q / 2} ${x},${y + q} ${x - w},${y + q / 2} ${x - w},${y - q / 2}"${st}/>`; }
    default: return `<circle cx="${x}" cy="${y}" r="${r}"${st}/>`;
  }
}
const markSvg = (m, size = 14, r = 4.5) => `<svg width="${size}" height="${size}" aria-hidden="true">${mark(MFR[m]?.shape, size / 2, size / 2, r, col(m))}</svg>`;

/* ------------------------------------------------------------ URL state */
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const [ds, size] = path.split('/');
  const out = { ds, size, v: null, r: null, m: null, layers: null, view: null, lead: null, chips: null, t: null, pn: null };
  for (const part of qs.split('&')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i), v = part.slice(i + 1);
    if (k === 'v') out.v = v; else if (k === 'r') out.r = v; else if (k === 'm') out.m = v; else if (k === 'layers') out.layers = v; else if (k === 'view') out.view = v; else if (k === 'lead') out.lead = dec(v); else if (k === 'chips') out.chips = v; else if (k === 't') out.t = dec(v); else if (k === 'pn') out.pn = dec(v);
  }
  return out;
}
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

function defaultVoltage(sheet) {
  if (!sheet.voltages?.length || isLeaded(sheet)) return null;   // leaded: only some makers map voltage, default to all
  return sheet.voltages.reduce((b, v) => (Math.abs(v - 50) < Math.abs(b - 50) ? v : b));
}
/* URL/chip voltage → number, null ("all") or the default; MLCC sheets always get a voltage unless "all" is explicit */
function resolveVoltage(sheet, v) {
  if (!sheet.voltages?.length) return null;
  if (v === 'all') return null;
  const n = v == null ? NaN : Number(v);
  return sheet.voltages.includes(n) ? n : defaultVoltage(sheet);
}

/* shunt resistance (mΩ): requested if offered, else the value the most makers of this size cover (ties → lower) */
function defaultR(sheet) {
  const rs = sheet.resistances ?? [];
  if (!rs.length) return null;
  const n = (r) => select(data, sheet.datasetId, sheet.size, { resistance: r }).filter((x) => !x.unavailable).length;
  return rs.reduce((b, r) => (n(r) > n(b) ? r : b));
}
function resolveR(sheet, v) {
  const rs = sheet.resistances ?? [];
  if (!rs.length) return null;
  const n = v == null ? NaN : Number(v);
  return rs.find((r) => Math.abs(r - n) < 1e-9) ?? defaultR(sheet);
}

/* lead style: requested if the sheet has it, else J, else the first available */
function resolveLead(sheet, v) {
  const lt = sheet.leadTypes ?? [];
  if (!lt.length) return null;
  return lt.includes(v) ? v : lt.includes('J') ? 'J' : lt[0];
}
function resolveChips(sheet, v) {
  const cs = sheet.chips ?? [];
  if (!cs.length) return null;
  const n = v == null ? NaN : Number(v);
  return cs.includes(n) ? n : cs.includes(1) ? 1 : cs[0];
}

function applyHash() {
  const h = parseHash();
  let sheet = sheets.find((s) => !s.planned && s.id === `${h.ds}/${h.size}`);
  if (!sheet && sheets.some((s) => !s.planned && s.datasetId === h.ds)) sheet = sheets.find((s) => !s.planned && s.datasetId === h.ds);
  if (!sheet) sheet = sheets.find((s) => s.id === `${DEFAULT.ds}/${DEFAULT.size}`) ?? sheets.find((s) => !s.planned);
  state.sheet = sheet;
  state.voltage = resolveVoltage(sheet, h.v);
  state.r = resolveR(sheet, h.r);
  state.leadType = resolveLead(sheet, h.lead);
  state.chips = resolveChips(sheet, h.chips);
  const ms = h.m ? h.m.split(',').map(dec).filter((m) => sheet.mfrs.includes(m)) : [];
  state.mfrs = ms.length && ms.length < sheet.mfrs.length ? ms : null;
  state.layers = h.layers != null ? new Set(h.layers.split(',').filter((l) => LAYER_KEYS.includes(l))) : new Set(DEFAULT_LAYERS);
  state.view = VIEW_NAMES.includes(h.view) ? h.view : 'iso';
  state.t = h.t || null; state.pnIn = h.pn || null; state.pn = null; state.fromMfr = null;
  if (state.pnIn) pnWanted = true;
  render();
}

function buildHash(sheet, { voltage, r, mfrs, layers, view, leadType, chips, t, pn }) {
  const q = [];
  if (r != null && sheet.resistances?.length) q.push(`r=${r}`);
  if (leadType) q.push(`lead=${encodeURIComponent(leadType)}`);
  if (chips) q.push(`chips=${chips}`);
  if (voltage != null) q.push(`v=${voltage}`);
  else if (sheet.voltages?.length) q.push('v=all');
  if (mfrs?.length) q.push(`m=${mfrs.map(encodeURIComponent).join(',')}`);
  if (t) q.push(`t=${encodeURIComponent(t)}`);
  const same = layers.size === DEFAULT_LAYERS.length && DEFAULT_LAYERS.every((l) => layers.has(l));
  if (!same) q.push(`layers=${LAYER_KEYS.filter((l) => layers.has(l)).join(',')}`);
  if (view && view !== 'iso') q.push(`view=${view}`);
  if (pn) q.push(`pn=${encodeURIComponent(pn)}`);
  return `#/${sheet.datasetId}/${sheet.size}${q.length ? '?' + q.join('&') : ''}`;
}
function syncHash() {
  const h = buildHash(state.sheet, { ...state, pn: state.pn ?? state.pnIn });
  if (location.hash !== h) history.replaceState(null, '', h);
}
function openSheet(sheet, parsed) {
  const voltage = resolveVoltage(sheet, parsed?.voltage);
  const ms = (parsed?.mfrs ?? []).filter((m) => sheet.mfrs.includes(m));
  const mfrs = ms.length && ms.length < sheet.mfrs.length ? ms : null;
  const leadType = resolveLead(sheet, parsed?.leadType ?? parsed?.lead), chips = resolveChips(sheet, parsed?.chipCount ?? parsed?.chips);
  const r = resolveR(sheet, parsed?.resistance ?? parsed?.r);
  const h = buildHash(sheet, { voltage, r, mfrs, layers: state.layers, view: state.view, leadType, chips });
  if (location.hash !== h) history.pushState(null, '', h);
  applyHash();
}

/* ------------------------------------------------------------ derived data */
function context() {
  const sheet = state.sheet;
  const leaded = isLeaded(sheet);
  const recs = select(data, sheet.datasetId, sheet.size, { voltage: state.voltage, resistance: state.r, leadType: leaded ? state.leadType : null, chips: leaded ? state.chips : null })
    // a maker that maps thickness to voltage has no class at this voltage: no data (H would otherwise read as "unknown")
    .map((r) => (r.voltageMapped && state.voltage != null && !r.options.length ? { ...r, unavailable: true } : r));
  const usable = recs.filter((r) => !r.unavailable);
  let act = usable.filter((r) => state.mfrs == null || state.mfrs.includes(r.mfr));
  let reset = false;
  if (!act.length && usable.length) { state.mfrs = null; act = usable; reset = true; }
  return { sheet, recs, usable, act, reset, st: stats(act), env: act.length ? stats(act) : null };
}
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

function mfrColors() {
  const cs = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries(MFR).map(([id, m]) => [id, cs.getPropertyValue(`--mfr-${m.key}`).trim() || '#888']));
}

function viewerModel(c) {
  if (isLeaded(c.sheet)) return leadedModel(c);
  if (!c.act.length || !c.st.L || !c.st.W || !c.st.H) return null;
  const colors = mfrColors();
  const termNom = avg(c.act.map((r) => r.term?.nom).filter((v) => v != null));
  const topNom = avg(c.act.map((r) => (r.termTop ?? r.term)?.nom).filter((v) => v != null));
  const env = (d) => ({ min: c.st[d].minOfMins, max: c.st[d].maxOfMaxes });
  const partial = (d) => !!(c.st[d].someMaxOnly && c.st[d].minOfMins != null);
  const pads = c.act.filter((r) => r.land).map((r) => ({ mfr: r.mfr, color: colors[r.mfr], padX: r.land.padX, padY: r.land.padY, gap: r.land.gap }));
  const ipc = ipcFor(c);
  return {
    shape: c.sheet.meta.shape,
    typical: { L: c.st.L.avgNom, W: c.st.W.avgNom, H: c.st.H.avgNom, term: termNom ?? 0, termTop: isShunt(c.sheet) ? 0 : topNom ?? termNom ?? 0 },
    envelope: { L: env('L'), W: env('W'), H: env('H'), partialMin: { L: partial('L'), W: partial('W'), H: partial('H') } },
    outlines: c.act.map((r) => ({ mfr: r.mfr, color: colors[r.mfr], L: r.L.nom, W: r.W.nom, H: r.H.nom })),
    pads: { mfr: pads, ipc: ipc ? { padX: ipc.padX, padY: ipc.padY, gap: ipc.gap } : null },
    labels: true,
  };
}

/* metal lead frame MLCC: same contract plus lead style, stack, E, standoff, lead thickness.
   When no selected record has an H (PDC thickness codes are not tied to size) the body is drawn at an indicative height. */
function leadedModel(c) {
  if (!c.act.length || !c.st.L || !c.st.W) return null;
  const colors = mfrColors();
  const nomOf = (k) => { const v = c.act.map((r) => r[k]?.nom).filter((x) => x != null); return v.length ? avg(v) : undefined; };
  const ind = !c.st.H;
  const H = ind ? H_INDICATIVE(state.chips ?? 1) : c.st.H.avgNom;
  const envH = ind ? { min: null, max: H } : { min: c.st.H.minOfMins, max: c.st.H.maxOfMaxes };
  const env = (d) => ({ min: c.st[d].minOfMins, max: c.st[d].maxOfMaxes });
  const partial = (d) => !!(c.st[d].someMaxOnly && c.st[d].minOfMins != null);
  const pads = c.act.filter((r) => r.land).map((r) => ({ mfr: r.mfr, color: colors[r.mfr], padX: r.land.padX, padY: r.land.padY, gap: r.land.gap }));
  return {
    shape: c.sheet.meta.shape,
    typical: {
      L: c.st.L.avgNom, W: c.st.W.avgNom, H, term: nomOf('term') ?? 0, termTop: 0,
      leadType: state.leadType, chips: state.chips ?? 1, E: nomOf('term'), standoff: nomOf('standoff'), leadThickness: nomOf('leadThickness'),
      Hindicative: ind,
    },
    envelope: { L: env('L'), W: env('W'), H: envH, partialMin: { L: partial('L'), W: partial('W'), H: ind || partial('H') } },
    outlines: c.act.map((r) => ({ mfr: r.mfr, color: colors[r.mfr], L: r.L.nom, W: r.W.nom, H: r.H?.nom ?? H })),
    pads: { mfr: pads, ipc: null },
    labels: true,
  };
}

/* IPC pads from a synthetic record spanning the selected makers' envelope */
function ipcFor(c) {
  if (isLeaded(c.sheet)) return null;   // the IPC-7351B chip formula does not apply to leaded parts
  if (!c.act.length || !c.st.L || !c.st.W) return null;
  const terms = c.act.map((r) => r.term).filter(Boolean);
  if (!terms.length || terms.some((t) => t.min == null)) return null;
  const synth = {
    L: { min: c.st.L.minOfMins, max: c.st.L.maxOfMaxes },
    W: { min: c.st.W.minOfMins, max: c.st.W.maxOfMaxes },
    term: { min: Math.min(...terms.map((t) => t.min)), max: Math.max(...terms.map((t) => t.max)) },
  };
  return ipc7351(synth, { level: state.level });
}

/* ------------------------------------------------------------ render */
function render() {
  const c = context();
  document.title = `${c.sheet.size} ${datasetName(c.sheet.meta)}: SMD Guide`;
  renderDatasetSwitch();
  renderDial(c);
  renderPn(c);
  renderTitleBlock(c);
  renderViewer(c);
  renderSched(c);
  renderThresholds(c);
  renderLand(c);
  renderZones(c);
  renderTable(c);
  syncKeys();
  syncHash();
}
const datasetName = (meta) => `${meta.technology} ${meta.category.toLowerCase()}`;

/* ---- dataset switch (under the search field) */
/* top level = live datasets without a parent; datasets with `parent` are variants shown in a second switch */
const topOf = (meta) => meta.parent ?? meta.id;
function renderDatasetSwitch() {
  const live = data.catalog.datasets.filter((d) => data.datasets[d.id]);
  const top = topOf(state.sheet.meta);
  $('#dsw').innerHTML = live.filter((d) => !d.parent).map((d) => `<button type="button" data-ds="${d.id}" aria-pressed="${d.id === top}">${esc(datasetName(d))}</button>`).join('');
  const variants = live.filter((d) => d.id === top || d.parent === top);
  $('#vsw-row').hidden = variants.length < 2;
  $('#vsw').innerHTML = variants.length < 2 ? '' : variants.map((d) => `<button type="button" data-ds="${d.id}" aria-pressed="${d.id === state.sheet.datasetId}">${esc(d.variantLabel ?? d.technology)}</button>`).join('');
}
/* sheet of a dataset nearest in body length to `size` (same size when it exists) */
function nearestSheet(datasetId, size) {
  const list = sheets.filter((s) => !s.planned && s.datasetId === datasetId);
  const exact = list.find((s) => s.size === size);
  if (exact || !list.length) return exact ?? list[0];
  const len = (sz) => data.eia.sizes.find((e) => e.imperial === sz)?.L ?? 0, want = len(size);
  return list.reduce((b, s) => (Math.abs(len(s.size) - want) < Math.abs(len(b.size) - want) ? s : b));
}

/* ---- tuning dial: zoomable length scale (1x to 6x), the visible window is [lo, lo + span] mm */
const DIAL = { X0: 40, K: 130, W: 1000, MAXZ: 6 };
const dialLo0 = -DIAL.X0 / DIAL.K, dialSpan0 = DIAL.W / DIAL.K;
const dz = { z: 1, lo: dialLo0, ctx: null, size: null };
const dialEl = $('#dial');
const dialUnit = () => Math.max(760, dialEl.clientWidth || 760) / 1000;          // CSS px per drawing unit
const dialW = () => (dz.z > 1 ? Math.min(DIAL.W, (dialEl.clientWidth || 760) / dialUnit()) : DIAL.W);
const dialSpan = () => dialW() / (DIAL.K * dz.z);
function dialClamp() {
  dz.z = Math.min(DIAL.MAXZ, Math.max(1, dz.z));
  dz.lo = dz.z === 1 ? dialLo0 : Math.min(dialLo0 + dialSpan0 - dialSpan(), Math.max(dialLo0, dz.lo));
}
/* zoom to z2, keeping the mm value under client x (or the window centre) fixed */
function dialZoom(z2, clientX = null) {
  const svg = dialEl.querySelector('svg'), u = dialUnit();
  const fx = clientX == null ? null : clientX - (svg?.getBoundingClientRect().left ?? 0);
  const mm = fx == null ? dz.lo + dialSpan() / 2 : dz.lo + fx / (u * DIAL.K * dz.z);
  dz.z = z2;
  dialClamp();
  const dr = dialEl.getBoundingClientRect();
  const off = clientX == null ? dialSpan() / 2 : (clientX - dr.left) / (u * DIAL.K * dz.z);
  dz.lo = mm - off;
  dialClamp();
  drawDial(false);
}
function dialPan(dmm) { dz.lo += dmm; dialClamp(); drawDial(false); }
function dialCenterOn(mm) { dz.lo = mm - dialSpan() / 2; dialClamp(); }

function renderDial(c) {
  const cur = data.eia.sizes.find((s) => s.imperial === c.sheet.size);
  const changed = dz.size !== c.sheet.size;
  dz.ctx = c;
  if (dz.z > 1 && changed && cur) dialCenterOn(cur.L);                           // keep the needle in view
  dz.size = c.sheet.size;
  drawDial(changed && dz.z === 1);
  $('#dial-read').textContent = cur ? `Tuned to ${cur.imperial} / ${cur.metric}M, L ${cur.L.toFixed(2)} mm` : '';
}

function drawDial(animate) {
  const c = dz.ctx;
  if (!c) return;
  dialClamp();
  const sizes = data.eia.sizes.slice().sort((a, b) => a.L - b.L || a.imperial.localeCompare(b.imperial));
  const live = new Set(sheets.filter((s) => !s.planned && s.datasetId === c.sheet.datasetId).map((s) => s.size));
  const { X0, K } = DIAL, W = dialW(), z = dz.z, base = 80, pxMm = K * z;
  const X = (mm) => (mm - dz.lo) * pxMm;
  const cur = sizes.find((s) => s.imperial === c.sheet.size);
  const focusSize = document.activeElement?.closest?.('#dial .st[data-size]')?.dataset.size;
  const hadFocus = dialEl.contains(document.activeElement) && document.activeElement !== dialEl;
  let s = `<svg viewBox="0 0 ${W} 132" role="group" aria-label="EIA sizes on a length scale in millimetres"><defs>
    <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".08"/></linearGradient></defs>`;
  s += `<text class="cap-t" x="${X0}" y="14">EIA  ·  BODY LENGTH  ·  MM${z > 1 ? `  ·  ${z.toFixed(1)}×` : ''}</text>`;
  s += `<line x1="${Math.max(-2, X(0) - 8)}" x2="${Math.min(W + 2, X(7) + 8)}" y1="${base}" y2="${base}" class="tick m"/>`;
  const unit = z >= 5 ? 5 : 10;                                                   // tick pitch in hundredths of a mm
  const t0 = Math.max(0, Math.floor(dz.lo * 100 / unit)), t1 = Math.min(700 / unit, Math.ceil((dz.lo + dialSpan()) * 100 / unit));
  const labelEvery = z >= 3 ? 50 : 100;                                           // 0.5 mm labels once zoomed 3x or more
  for (let i = t0; i <= t1; i++) {
    const t = i * unit, x = X(t / 100);
    if (x < -2 || x > W + 2) continue;
    const major = t % 100 === 0, half = t % 50 === 0, tenth = t % 10 === 0;
    const h = major ? 14 : half ? (z >= 3 ? 11 : 9) : tenth ? (z >= 3 ? 7 : 5) : 3.5;
    s += `<line x1="${x}" x2="${x}" y1="${base}" y2="${base + h}" class="tick${major ? ' m' : ''}"/>`;
    if (t % labelEvery === 0) s += `<text class="num-t" x="${x}" y="${base + 28}" text-anchor="middle">${t / 100}</text>`;
  }
  if (cur) {
    const nx = X(cur.L);
    if (nx >= -6 && nx <= W + 6) s += `<g id="needle" style="transform:translateX(${nx}px)" pointer-events="none"><line class="needle-l" x1="0" x2="0" y1="20" y2="118"/><path class="needle-c" d="M-5 20 L5 20 L0 30 Z"/><path class="needle-c" d="M-5 118 L5 118 L0 108 Z"/></g>`;
  }
  // sizes with the same length (1206/1210/1218, 1808/1812/1825) share one tick: fan their labels out side by side
  const groups = [];
  for (const e of sizes) { const g = groups.at(-1); if (g && Math.abs(g[0].L - e.L) < 0.05) g.push(e); else groups.push([e]); }
  const place = new Map(groups.flatMap((g, gi) => g.map((e, k) => [e, { row: gi % 2, dx: (k - (g.length - 1) / 2) * 54 }])));
  sizes.forEach((e) => {
    const x0 = X(e.L), { row, dx } = place.get(e), x = x0 + dx;
    if (x0 < -30 || x0 > W + 30) return;
    const ly = row ? 56 : 30, on = live.has(e.imperial), sel = e.imperial === c.sheet.size;
    const sub = on ? `${e.metric}M` : e.phase === 2 ? 'Phase II' : 'no data';
    const lbl = on ? `Size ${e.imperial}, ${e.metric} metric, length ${e.L} mm` : `Size ${e.imperial}, ${sub}`;
    const attrs = on ? ` tabindex="0" role="button" aria-pressed="${sel}" data-size="${e.imperial}"` : ' role="img"';
    s += `<g class="st${on ? '' : ' off'}"${attrs} aria-label="${lbl}"><title>${lbl}</title>
      <line class="lead" x1="${x}" x2="${x0}" y1="${ly + 12}" y2="${base}"/>
      <rect class="bg" x="${x - 26}" y="${ly - 14}" width="52" height="26" rx="2"/>
      <text class="nm" x="${x}" y="${ly}" text-anchor="middle">${e.imperial}</text>
      <text class="mm" x="${x}" y="${ly + 9}" text-anchor="middle">${sub}</text></g>`;
  });
  s += `<rect class="glass" x="0" y="0" width="${W}" height="132" pointer-events="none"/></svg>`;
  const old = $('#needle');
  const prevX = old ? old.style.transform : null;
  dialEl.classList.toggle('zoomed', z > 1);
  dialEl.innerHTML = s;
  const nn = $('#needle');
  if (animate && nn && prevX && prevX !== nn.style.transform) {
    const target = nn.style.transform;
    nn.style.transform = prevX;
    requestAnimationFrame(() => requestAnimationFrame(() => { nn.style.transform = target; }));
  }
  if (hadFocus) (focusSize && dialEl.querySelector(`.st[data-size="${focusSize}"]`) || dialEl).focus({ preventScroll: true });
  if (z === 1) {
    const selEl = dialEl.querySelector('[aria-pressed="true"]');
    if (selEl && dialEl.scrollWidth > dialEl.clientWidth) {
      const r = selEl.getBoundingClientRect(), dr = dialEl.getBoundingClientRect();
      dialEl.scrollLeft += r.left - dr.left - dr.width / 2 + r.width / 2;
    }
  } else dialEl.scrollLeft = 0;
  $('#dz-read').textContent = `${z === 1 ? '1' : z.toFixed(1)}×`;
  $('#dz-out').disabled = z <= 1; $('#dz-fit').disabled = z <= 1; $('#dz-in').disabled = z >= DIAL.MAXZ;
}

/* ---- title block */
function renderTitleBlock(c) {
  const { sheet, recs } = c, meta = sheet.meta, ds = data.datasets[sheet.datasetId];
  const leaded = isLeaded(sheet);
  const hasParamV = !!meta.params?.some((p) => p.id === 'voltage');
  const hasV = hasParamV && (!leaded || sheet.voltages.length > 0);   // leaded: only when a maker maps thickness to voltage
  const stackTag = leaded ? `-${state.leadType === 'tab' ? 'T' : state.leadType}${state.chips}` : '';
  const shunt = isShunt(sheet);
  const rTag = shunt && state.r != null ? `-${state.r}MOHM` : '';
  $('#drawno').textContent = `SMD-${DRAW_CODE[meta.id] ?? meta.id.toUpperCase()}-${sheet.size}${stackTag}${rTag}${hasV ? (state.voltage != null ? `-${state.voltage}V` : '-ALL') : ''}`;
  $('#prod').textContent = datasetName(meta);
  $('#prod-sub').textContent = `Size ${sheet.size} / ${sheet.metric}M · ${sheet.mfrs.length} makers`;
  $('#gen').textContent = ds.generated;
  $('#gen2').textContent = ds.generated;

  const lc = $('#lead-cell');
  lc.hidden = !leaded;
  if (leaded) {
    const opt = leadedOptions(data, sheet.datasetId, sheet.size);
    const has = (lt, n) => ds.parts.some((p) => p.size === sheet.size && p.leadType === lt && (p.chips ?? 1) === n);
    $('#lead-seg').innerHTML = opt.leadTypes.map((l) => `<button type="button" data-lead="${esc(l)}" aria-pressed="${l === state.leadType}">${LEAD_NAME[l] ?? esc(l)}</button>`).join('');
    $('#chips-seg').innerHTML = opt.chips.map((n) => `<button type="button" data-chips="${n}" aria-pressed="${n === state.chips}"${has(state.leadType, n) ? '' : ' disabled title="Not available for this lead style"'}>${n}</button>`).join('');
  }
  $('#res-cell').hidden = !shunt;
  if (shunt) {
    $('#res').innerHTML = sheet.resistances.map((r) => `<option value="${r}"${r === state.r ? ' selected' : ''}>${fmtR(r)}</option>`).join('');
    const on = recs.filter((r) => !r.unavailable), off = recs.filter((r) => r.unavailable);
    $('#res-note').innerHTML = on.length
      ? `At <strong>${fmtR(state.r)}</strong> each maker uses the terminal length <i>b</i> and the pads of the value range below. Change the value and the land pattern changes with it.${c.reset ? ' <em>Maker filter was reset: none of the selected makers offers this value.</em>' : ''}${off.length ? ` Not offered at this value: ${off.map((r) => esc(recLabel(r, recs))).join(', ')}.` : ''}`
      : `No maker in this data offers a ${sheet.size} shunt of ${fmtR(state.r)}.`;
    $('#rgrp').innerHTML = on.map((r) => `<div class="th-row"><span class="w" style="color:${col(r.mfr)}">${esc(recLabel(r, recs))}</span><span class="c" title="${esc(r.options[0]?.notes ?? '')}">${esc(r.rangeLabel ?? '')} <i>b ${f2(r.term?.nom)}</i>${r.land ? ` <i>pad ${f2(r.land.padX)}×${f2(r.land.padY)}, gap ${f2(r.land.gap)}</i>` : ''}</span></div>`).join('');
  }
  const vc = $('#volt-cell');
  vc.hidden = !hasV && !leaded;
  $('#volt-ctl').hidden = !hasV;
  if (leaded && !hasV) {
    $('#volt-note').textContent = 'Thickness not mapped to voltage by these makers';
    $('#thick').innerHTML = '';
  }
  if (hasV) {
    const sel = $('#volt');
    sel.innerHTML = `<option value="all"${state.voltage == null ? ' selected' : ''}>All (envelope of every thickness class)</option>` + sheet.voltages.map((v) => `<option value="${v}"${v === state.voltage ? ' selected' : ''}>${v} V</option>`).join('');
    const hs = c.st.H;
    $('#volt-note').innerHTML = state.voltage == null
      ? `All voltages: the envelope spans every thickness class${hs ? `, H up to <strong>${hs.maxOfMaxes.toFixed(2)}</strong> mm` : ''}. Pick a voltage for a realistic height.`
      : hs
      ? `At <strong>${state.voltage} V</strong>, ${sheet.size} height is <strong>${hs.minOfMins != null ? hs.minOfMins.toFixed(2) + '–' : '≤ '}${hs.maxOfMaxes.toFixed(2)}</strong> mm across the selected makers.${c.reset ? ' <em>Maker filter was reset: none of the selected makers has data at this voltage.</em>' : ''}`
      : `No maker in this data publishes ${sheet.size} parts rated ${state.voltage} V.`;
    $('#thick').innerHTML = recs.filter((r) => r.options.length && !r.Hunknown).map((r) => `<div class="th-row"><span class="w" style="color:${col(r.mfr)}">${esc(recLabel(r, recs))}</span>${r.options.map((o) => { const hi = isFromT(r, o); return `<span class="c${hi ? ' pn-hi' : ''}" title="${esc(o.notes)}${hi ? ' (from part number)' : ''}">${esc(o.code)} <i>${o.T.maxOnly ? '≤' : ''}${o.T.nom.toFixed(2)}</i></span>`; }).join('')}${r.options.some((o) => isFromT(r, o)) ? '<span class="pn-tag">from part number</span>' : ''}</div>`).join('')
      || '';
  }

  const actSet = new Set(c.act.map((r) => r.mfr));
  const onlyOne = actSet.size === 1;
  /* one row per record; a maker with several series in this sheet gets "Maker SERIES" rows that share one toggle */
  $('#plist').innerHTML = MFR_ORDER.flatMap((m) => {
    const rs = recs.filter((r) => r.mfr === m);
    if (!rs.length) return [`<li class="nodata" data-m="${esc(m)}"><label>${markSvgBig(m)}<span><span class="nm">${esc(mName(m))}</span><span class="sr">no data</span></span><span></span></label></li>`];
    const on = actSet.has(m);
    return rs.map((r) => {
      if (r.unavailable) return `<li class="nodata" data-m="${esc(m)}"><label>${markSvgBig(m)}<span><span class="nm">${esc(recLabel(r, recs))}</span><span class="sr">${isShunt(sheet) ? `not offered at ${fmtR(state.r)}` : `no data at ${state.voltage} V`}</span></span><span></span></label></li>`;
      return `<li class="${on ? '' : 'off'}" data-m="${esc(m)}"><label>${markSvgBig(m)}<span><span class="nm">${esc(recLabel(r, recs))}</span><span class="sr">${esc(r.series)}</span>${state.fromMfr === m ? '<span class="pn-tag">from part number</span>' : ''}</span>
      <input type="checkbox" data-mfr="${esc(m)}"${on ? ' checked' : ''}${on && onlyOne ? ' disabled' : ''} aria-label="Show ${esc(recLabel(r, recs))}"></label></li>`;
    });
  }).join('');
  $('[data-theme-set="light"]').setAttribute('aria-pressed', String(state.theme === 'light'));
  $('[data-theme-set="dark"]').setAttribute('aria-pressed', String(state.theme === 'dark'));
}
/* thickness chip that matches the class given by a part number (t= in the URL, or a decoded pn=) */
const isFromT = (r, o) => state.t != null && String(o.code) === state.t && (state.fromMfr ? r.mfr === state.fromMfr : !state.mfrs || state.mfrs.includes(r.mfr));
/* "Murata KRM" when the maker has several records in the sheet, else just the maker */
const seriesTag = (r) => String(r.series).split(/[\s(]/)[0];
const mfrCount = (r, rows) => rows.filter((x) => x.mfr === r.mfr).length;
const recLabel = (r, rows) => `${MFR[r.mfr]?.short ?? r.mfr}${mfrCount(r, rows) > 1 ? ' ' + seriesTag(r) : ''}`;
const markSvgBig = (m) => `<svg width="26" height="26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="none" style="stroke:var(--ink2)"/>${mark(MFR[m]?.shape, 13, 13, 5, col(m))}</svg>`;

/* ---- View A */
function renderViewer(c) {
  const name = `${c.sheet.size} ${datasetName(c.sheet.meta)}`;
  $('#vp').setAttribute('aria-label', `3D view of an ${name}. Drag to rotate.`);
  if (!viewer) return;
  const model = viewerModel(c);
  $('#vp .vp-msg[data-empty]')?.remove();
  try {
    viewer.update(model);
    if (!model) $('#vp').insertAdjacentHTML('beforeend', `<div class="vp-msg" data-empty><div><b>No part to show</b>No data for this size at the selected ${isShunt(c.sheet) ? 'resistance' : 'voltage'} and makers.</div></div>`);
    else {
      viewer.setLayers(layerObj());
      if (state.view && state.view !== appliedView) { viewer.setView(state.view); appliedView = state.view; }
    }
  } catch (e) { console.error('viewer.update failed', e); }
}
const layerObj = () => Object.fromEntries(LAYER_KEYS.map((l) => [l, state.layers.has(l)]));
function syncKeys() {
  document.querySelectorAll('.key[data-layer]').forEach((k) => k.setAttribute('aria-pressed', String(state.layers.has(k.dataset.layer))));
  document.querySelectorAll('.vbtn[data-view]').forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.view === state.view)));
}
async function initViewer() {
  const host = $('#vp');
  try {
    const mod = await import('./scene.js');
    viewer = mod.createViewer(host, { theme: state.theme, onUserOrbit: () => { state.view = null; appliedView = null; syncKeys(); syncHash(); } });
    appliedView = 'iso';
    renderViewer(context());
    viewer.setLayers(layerObj());
  } catch (e) {
    console.warn('3D view unavailable:', e);
    viewer = null;
    host.insertAdjacentHTML('beforeend', '<div class="vp-msg"><div><b>3D view unavailable</b>Dimensions are listed in the schedule and tables below.</div></div>');
  }
}

/* ---- dimension schedule */
function renderSched(c) {
  const shape = c.sheet.meta.shape;
  const leaded = shape === 'mlcc-leaded';
  const extra = shape === 'chip-resistor' ? [['termTop', 'a'], ['term', 'b']] : shape === 'shunt' ? [['term', 'b']] : shape === 'chip-mlcc' ? [['term', 'BW']]
    : leaded ? [['term', 'E'], ['standoff', 'Standoff'], ['leadThickness', 'Lead t']].filter(([k], i) => i === 0 || c.act.some((r) => r[k])) : [];
  const tst = extra.length ? stats(c.act, ['term', 'termTop', 'standoff', 'leadThickness']) : {};
  const row = (s, name, optional) => {
    if (!s) return optional ? `<tr class="ext"><td class="dim">${name}</td><td colspan="4" style="text-align:left;font-family:var(--sans)">Not published</td></tr>` : `<tr><td class="dim">${name}</td><td colspan="4" style="text-align:left;font-family:var(--sans)">No data for this selection</td></tr>`;
    const lo = s.minOfMins != null ? f2(s.minOfMins) : '–';
    const width = s.minOfMins != null ? f2(s.maxOfMaxes - s.minOfMins) : '–';
    const star = s.someMaxOnly && s.minOfMins != null ? '<span title="Min of makers that publish a minimum" style="color:var(--ink2)">*</span>' : '';
    return `<tr${optional ? ' class="ext"' : ''}><td class="dim">${name}</td><td>${f2(s.avgNom)}</td><td class="lo">${lo}${star}</td><td class="hi">${f2(s.maxOfMaxes)}</td><td>${width}</td></tr>`;
  };
  const hRow = leaded && !c.st.H && c.act.length
    ? '<tr><td class="dim">H</td><td colspan="4" style="text-align:left;font-family:var(--sans)">&mdash; <span style="color:var(--ink2)">see thickness code (not tied to size)</span></td></tr>' : null;
  const rows = [...['L', 'W', 'H'].map((d) => (d === 'H' && hRow ? hRow : row(c.st[d], d, false))), ...extra.map(([k, name]) => row(tst[k], name, true))];
  $('#sched tbody').innerHTML = rows.join('');
  const mo = ['L', 'W', 'H'].some((d) => c.st[d]?.someMaxOnly && c.st[d].minOfMins != null);
  const tn = extra.length ? (shape === 'chip-resistor' ? ' a = top electrode length, b = bottom electrode length.' : shape === 'shunt' ? ` b = bottom terminal length (Vishay T, KOA d, Isabellenhütte A) at ${fmtR(state.r)}.` : leaded ? ' E = lead foot length on the PCB.' : ' BW = termination band width.') : '';
  $('#sched-note').textContent = `A footprint that fits every selected part has to clear the max-of-maxes column. Red values set the tolerance envelope in View A.${tn}${mo ? ' * min of makers that publish a minimum; others give max only' : ''}`;
  // per maker, like the pad table under Detail B: nominal with the maker's tolerance
  const act = new Set(c.act.map((r) => r.mfr));
  const cols = [['L', 'L'], ['W', 'W'], ['H', 'H'], ...extra];
  const cell = (r, k) => (r[k] ? `<td>${tolHtml(r[k])}</td>` : '<td class="np">–</td>');
  const drows = c.usable.map((r) => `<tr class="${act.has(r.mfr) ? '' : 'off'}"><td>${markSvg(r.mfr, 12, 4)} ${esc(recLabel(r, c.usable))}${shape === 'shunt' && r.rangeLabel ? ` <span class="rl">${esc(r.rangeLabel)}</span>` : ''}</td>${cols.map(([k]) => cell(r, k)).join('')}</tr>`);
  $('#dimt').innerHTML = c.usable.length ? `<thead><tr><th scope="col">Maker</th>${cols.map(([, n]) => `<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${drows.join('')}</tbody>` : '';
}

/* ---- shunts: every value range of every maker on this size. Neighbouring ranges with the same b and pad are one
   threshold step (KOA TLR2HW 1 and 1.5 mΩ share d and pad, only the height t differs), so they show as one row. */
function renderThresholds(c) {
  const fx = (n) => (n == null ? '–' : (Math.round(n * 1000) / 1000).toFixed(String(Math.round(n * 1000) / 1000).split('.')[1]?.length > 2 ? 3 : 2));   // datasheet value as printed (KOA 2.725)
  const box = $('#thr');
  box.hidden = c.sheet.meta.shape !== 'shunt';
  if (box.hidden) return;
  const parts = data.datasets[c.sheet.datasetId].parts.filter((p) => p.size === c.sheet.size)
    .sort((a, b) => MFR_ORDER.indexOf(a.mfr) - MFR_ORDER.indexOf(b.mfr) || a.series.localeCompare(b.series));
  const lo = (g) => g.values ? Math.min(...g.values) : g.rMin, hi = (g) => g.values ? Math.max(...g.values) : g.rMax;
  const same = (a, b) => a.b.nom === b.b.nom && a.land && b.land && a.land.padX === b.land.padX && a.land.padY === b.land.padY && a.land.gap === b.land.gap;
  const rows = [];
  for (const p of parts) {
    const at = new Set(state.r == null ? [] : shuntRangesAt(p, state.r));
    const steps = [];
    for (const g of p.ranges) { const last = steps.at(-1); if (last && same(last[0], g)) last.push(g); else steps.push([g]); }
    steps.forEach((gs, i) => {
      const a = lo(gs[0]), z = hi(gs.at(-1));
      const label = a === z ? `${a} mΩ` : `${a}–${z} mΩ`;
      const Hs = [...new Set(gs.map((g) => (g.H ?? p.H).nom))];
      const hTip = Hs.length > 1 ? ` title="${esc(gs.map((g) => `${g.label}: H ${fx((g.H ?? p.H).nom)}`).join(', '))}"` : '';
      const l = gs[0].land;
      const on = gs.some((g) => at.has(g));
      rows.push(`<tr class="${on ? 'on' : ''}${i === 0 ? ' first' : ''}"><td>${i === 0 ? `${markSvg(p.mfr, 12, 4)} ${esc(mName(p.mfr))}<span class="rl">${esc(p.series)}</span>` : ''}</td>`
        + `<td class="rg">${esc(label)}</td><td title="${esc(`b ${fx(gs[0].b.nom)} +${fx(gs[0].b.plus ?? 0)} / −${fx(gs[0].b.minus ?? 0)}`)}">${fx(gs[0].b.nom)}</td><td${hTip}>${Hs.map(fx).join('/')}</td>`
        + `<td>${l ? `${fx(l.padX)}×${fx(l.padY)}` : '–'}</td><td>${l ? fx(l.gap) : '–'}</td></tr>`);
    });
  }
  $('#thrt').innerHTML = `<thead><tr><th scope="col">Maker</th><th scope="col">Value range</th><th scope="col">b</th><th scope="col">H</th><th scope="col">pad X×Y</th><th scope="col">gap</th></tr></thead><tbody>${rows.join('')}</tbody>`;
  $('#thr-note').textContent = `Highlighted: the range used at ${fmtR(state.r)}. Rows join value ranges that share the same b and pad; H can still change inside a row. Hover b for its tolerance.`;
}

/* ---- Detail B: land pattern, top view, fixed 50 px per mm */
function renderLand(c) {
  const K = 50, Wd = 400;
  const ipc = ipcFor(c), leaded = isLeaded(c.sheet);
  document.querySelector('.ipc-bar').hidden = leaded;
  $('#ipc-seg').innerHTML = Object.keys(IPC_LEVELS).map((l) => `<button type="button" data-level="${l}" aria-pressed="${l === state.level}" title="${IPC_LEVELS[l].name}">${l}</button>`).join('');
  const withLand = c.usable.filter((r) => r.land);
  const pads = [...withLand.map((r) => r.land), ...(ipc ? [ipc] : [])];
  const halfY = Math.max(0.8, ...pads.map((p) => p.padY / 2)) * K;
  const cy = halfY + 16, zy = cy + halfY + 26, Hd = zy + 22, cx = Wd / 2;
  let s = `<svg viewBox="0 0 ${Wd} ${Hd}" role="img" aria-label="Land pattern comparison for ${esc(c.sheet.size)}"><defs>
    <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" style="stroke:var(--blue)" stroke-width=".8"/></pattern>
    <marker id="ar" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 2 L10 5 L0 8 z" style="fill:var(--ink)"/></marker></defs>`;
  const pad = (l, sg) => ({ x: sg < 0 ? cx - (l.gap / 2 + l.padX) * K : cx + l.gap / 2 * K, y: cy - l.padY / 2 * K, w: l.padX * K, h: l.padY * K });
  if (ipc) for (const sg of [-1, 1]) { const p = pad(ipc, sg); s += `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="url(#hatch)" style="stroke:var(--blue)" stroke-dasharray="4 3"/>`; }
  for (const r of withLand) for (const sg of [-1, 1]) {
    if (state.mfrs && !state.mfrs.includes(r.mfr)) continue;
    const p = pad(r.land, sg);
    s += `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="none" style="stroke:${col(r.mfr)}" stroke-width="1.4"><title>${esc(r.mfr)}</title></rect>`;
  }
  if (c.st.L && c.st.W) s += `<rect x="${cx - c.st.L.avgNom / 2 * K}" y="${cy - c.st.W.avgNom / 2 * K}" width="${c.st.L.avgNom * K}" height="${c.st.W.avgNom * K}" fill="none" style="stroke:var(--ink)" stroke-dasharray="10 3 2 3"/>`;
  s += `<line x1="${cx - 190}" x2="${cx + 190}" y1="${cy}" y2="${cy}" style="stroke:var(--ink2)" stroke-width=".6" stroke-dasharray="14 3 3 3"/>`;
  s += `<line x1="${cx}" x2="${cx}" y1="${cy - halfY - 8}" y2="${cy + halfY + 8}" style="stroke:var(--ink2)" stroke-width=".6" stroke-dasharray="14 3 3 3"/>`;
  if (ipc) {
    const Z = landZ(ipc), xl = cx - Z / 2 * K, xr = cx + Z / 2 * K;
    s += `<line x1="${xl}" x2="${xl}" y1="${cy + ipc.padY / 2 * K + 3}" y2="${zy + 5}" style="stroke:var(--ink)" stroke-width=".7"/><line x1="${xr}" x2="${xr}" y1="${cy + ipc.padY / 2 * K + 3}" y2="${zy + 5}" style="stroke:var(--ink)" stroke-width=".7"/>`;
    s += `<line x1="${xl}" x2="${xr}" y1="${zy}" y2="${zy}" style="stroke:var(--ink)" stroke-width=".7" marker-start="url(#ar)" marker-end="url(#ar)"/>`;
    s += `<rect x="${cx - 52}" y="${zy - 8}" width="104" height="16" style="fill:var(--sheet)"/><text x="${cx}" y="${zy + 4}" text-anchor="middle" font-family="B612" font-size="11" font-weight="700" style="fill:var(--ink)">Z ${fIpc(Z)} (IPC ${state.level})</text>`;
  } else {
    s += `<text x="${cx}" y="${Hd - 8}" text-anchor="middle" font-size="12" style="fill:var(--ink2)">${leaded ? 'IPC-7351B chip formula n/a for leaded parts.' : 'IPC pads need min and max for L, W and termination. Not computable here.'}</text>`;
  }
  s += '</svg>';
  $('#land-svg').innerHTML = s;
  $('#land-scale').textContent = `${K} : 1`;

  const act = new Set(c.act.map((r) => r.mfr));
  const rows = c.usable.map((r) => r.land
    ? `<tr class="${act.has(r.mfr) ? '' : 'off'}"><td>${markSvg(r.mfr, 12, 4)} ${esc(recLabel(r, c.usable))}</td><td>${f2(r.land.padX)}</td><td>${f2(r.land.padY)}</td><td>${f2(r.land.gap)}</td><td>${f2(landZ(r.land))}</td></tr>`
    : `<tr class="${act.has(r.mfr) ? '' : 'off'}"><td>${markSvg(r.mfr, 12, 4)} ${esc(recLabel(r, c.usable))}</td><td class="np" colspan="4">not published</td></tr>`);
  const ipcRow = ipc
    ? `<tr class="ipc"><td>IPC-7351B ${state.level}</td><td>${fIpc(ipc.padX)}</td><td>${fIpc(ipc.padY)}</td><td>${fIpc(ipc.gap)}</td><td>${fIpc(landZ(ipc))}</td></tr>`
    : `<tr class="ipc"><td>IPC-7351B</td><td class="np" colspan="4">${leaded ? 'IPC-7351B chip formula n/a for leaded parts' : 'not computable'}</td></tr>`;
  $('#landt').innerHTML = `<thead><tr><th scope="col">Maker</th><th scope="col">padX</th><th scope="col">padY</th><th scope="col">gap</th><th scope="col">Z</th></tr></thead><tbody>${rows.join('')}${ipcRow}</tbody>`;
}

/* ---- tolerance zones: dumbbell per maker, min-nom-max, red band = envelope of selected makers */
function niceStep(range) {
  for (const s of [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1]) if (range / s <= 6) return s;
  return 1;
}
function renderZones(c) {
  for (const d of ['L', 'W', 'H']) {
    const rows = c.usable.filter((r) => r[d]);
    const host = $(`#z-${d}`);
    if (!rows.length) { host.innerHTML = '<p class="sched-note">No data for this selection.</p>'; continue; }
    const act = new Set(c.act.map((r) => r.mfr)), env = c.st[d];
    const all = rows.flatMap((r) => [r[d].min ?? r[d].nom, r[d].max]);
    let lo = Math.min(...all), hi = Math.max(...all);
    if (env) { lo = Math.min(lo, env.minOfMins ?? lo); hi = Math.max(hi, env.maxOfMaxes); }
    const padv = Math.max((hi - lo) * 0.14, 0.04); lo -= padv; hi += padv;
    const lab = (r) => recLabel(r, rows);
    const Wd = 300, left = Math.max(56, Math.max(...rows.map((r) => lab(r).length)) * 6.4 + 6), right = 14, top = 24, rowH = 25, n = rows.length;
    const H = top + n * rowH + 30, axisY = top + n * rowH + 8;
    const x = (v) => left + (v - lo) / (hi - lo) * (Wd - left - right);
    let s = `<svg viewBox="0 0 ${Wd} ${H}" role="img" aria-label="${d} range per manufacturer">`;
    if (env) {
      const a = env.minOfMins != null ? x(env.minOfMins) : left, b = x(env.maxOfMaxes);
      s += `<rect x="${a}" y="${top - 6}" width="${b - a}" height="${n * rowH + 6}" style="fill:var(--red-wash)"/>`;
      if (env.minOfMins != null) s += `<line x1="${a}" x2="${a}" y1="${top - 6}" y2="${top + n * rowH}" style="stroke:var(--red)" stroke-dasharray="4 3"/><text x="${a}" y="${top - 10}" text-anchor="${(b - a) < 40 ? 'end' : 'middle'}" font-size="9.5" font-weight="700" style="fill:var(--red)">${env.minOfMins.toFixed(2)}${env.someMaxOnly ? '*' : ''}</text>`;
      s += `<line x1="${b}" x2="${b}" y1="${top - 6}" y2="${top + n * rowH}" style="stroke:var(--red)" stroke-dasharray="4 3"/><text x="${b}" y="${top - 10}" text-anchor="${(b - a) < 40 ? 'start' : 'middle'}" font-size="9.5" font-weight="700" style="fill:var(--red)">${env.someMaxOnly && env.minOfMins == null ? '≤' : ''}${env.maxOfMaxes.toFixed(2)}</text>`;
      s += `<line x1="${x(env.avgNom)}" x2="${x(env.avgNom)}" y1="${top - 6}" y2="${top + n * rowH}" style="stroke:var(--ink2)" stroke-dasharray="10 3 2 3"><title>Average nominal ${env.avgNom.toFixed(2)}</title></line>`;
    }
    rows.forEach((r, i) => {
      const v = r[d], y = top + i * rowH + rowH / 2, color = col(r.mfr), on = act.has(r.mfr);
      const tip = `${lab(r)}: ${v.min != null ? v.min.toFixed(2) + ' / ' : '≤ '}${v.nom.toFixed(2)} / ${v.max.toFixed(2)} mm`;
      s += `<g opacity="${on ? 1 : .28}"><title>${esc(tip)}</title>`;
      s += `<text x="0" y="${y + 4}" font-family="Barlow Semi Condensed" font-size="12" style="fill:var(--ink2)">${esc(lab(r))}</text>`;
      if (v.maxOnly) {
        s += `<line x1="${x(v.max)}" x2="${x(v.max)}" y1="${y - 6}" y2="${y + 6}" style="stroke:${color}" stroke-width="1.6"/>`;
        s += `<text x="${x(v.max) - 8}" y="${y + 4}" text-anchor="end" font-size="11" font-weight="700" style="fill:${color}">≤</text>`;
        s += mark(MFR[r.mfr]?.shape, x(v.max), y, 4, color, true);
      } else {
        s += `<line x1="${x(v.min)}" x2="${x(v.max)}" y1="${y}" y2="${y}" style="stroke:${color}" stroke-width="2.4" stroke-linecap="butt"/>`;
        s += `<line x1="${x(v.min)}" x2="${x(v.min)}" y1="${y - 6}" y2="${y + 6}" style="stroke:${color}" stroke-width="1.6"/><line x1="${x(v.max)}" x2="${x(v.max)}" y1="${y - 6}" y2="${y + 6}" style="stroke:${color}" stroke-width="1.6"/>`;
        s += mark(MFR[r.mfr]?.shape, x(v.nom), y, 4.2, color);
      }
      s += '</g>';
    });
    const step = niceStep(hi - lo), t0 = Math.ceil(lo / step - 1e-9) * step;
    s += `<line x1="${left}" x2="${Wd - right}" y1="${axisY}" y2="${axisY}" style="stroke:var(--ink)"/>`;
    for (let t = t0; t <= hi + 1e-9; t += step) {
      s += `<line x1="${x(t)}" x2="${x(t)}" y1="${axisY}" y2="${axisY + 4}" style="stroke:var(--ink)"/><text x="${x(t)}" y="${axisY + 16}" text-anchor="middle" font-size="9.5" style="fill:var(--ink2)">${t.toFixed(2)}</text>`;
    }
    host.innerHTML = s + '</svg>';
  }
}

/* ---- datasheet table */
function tolHtml(r) {
  if (!r) return '–';
  if (r.maxOnly) return `≤ ${r.max.toFixed(2)}`;
  const p = r.max - r.nom, m = r.nom - r.min;
  return `${r.nom.toFixed(2)}<span class="tolstack"><span>+${p.toFixed(2)}</span><span>&minus;${m.toFixed(2)}</span></span>`;
}
/* L/W of a multi-class MLCC: a range when the thickness classes override L/W differently */
function dimHtml(r, d) {
  if (r.options?.length > 1 && new Set(r.options.map((o) => (o[d] ? `${o[d].min}|${o[d].max}` : 'base'))).size > 1) {
    const v = r[d];
    return `${v.min != null ? v.min.toFixed(2) + '–' : '≤ '}${v.max.toFixed(2)}`;
  }
  return tolHtml(r[d]);
}
/* H not tied to size (record has thickness codes but no size mapping): text + compact, collapsible code list */
function hUnknownHtml(r) {
  const codes = r.options.map((o) => `<span title="${esc(o.notes)}">${esc(o.code)} ${o.T.maxOnly ? '≤' : ''}${o.T.nom.toFixed(2)}</span>`);
  const list = codes.length > 6
    ? `<details><summary>${codes.length} thickness codes</summary><div class="cs">${codes.join('')}</div></details>`
    : codes.length ? `<div class="cs">${codes.join('')}</div>` : '';
  return `<span class="hunk">H: see thickness code (not tied to size)${list}</span>`;
}
function hHtml(r) {
  if (r.unavailable) return '–';
  if (r.Hunknown) return hUnknownHtml(r);
  if (r.options?.length > 1) return `${r.H.min != null ? r.H.min.toFixed(2) + '–' : '≤ '}${r.H.max.toFixed(2)}`;
  return tolHtml(r.H);
}
const link = (src) => src?.url
  ? `<div style="max-width:240px"><a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.doc)}</a> <span class="docn">${esc([src.rev, src.page != null && 'p.' + src.page].filter(Boolean).join(', '))}</span></div>`
  : '<span class="docn">not published</span>';
/* distributor cross-check (data/crosscheck.json): listing + lifecycle + date only. Dimensions stay out of the public sheet (datasheet = master). */
const CC_NAME = { mouser: 'Mouser', digikey: 'DigiKey' };
const CC_OBSOLETE = /obsolete|discontinued|end of life|last time buy|eol/i;
const CC_NRND = /nrnd|not recommended/i;
function ccHtml(r, sheet) {
  const items = (crosscheck?.items ?? []).filter((i) => i.mfr === r.mfr && i.datasetId === sheet.datasetId && i.size === sheet.size);
  const none = '<span class="cc no">not checked yet</span>';
  if (!items.length) return none;
  const bits = [], flags = [], tip = [];
  let when = '';
  for (const p of ['mouser', 'digikey']) {
    const got = items.filter((i) => i[p] && !i[p].error);
    if (!got.length) continue;
    const exact = got.filter((i) => i[p].found && i[p].exact).length;
    bits.push(exact === got.length ? `${CC_NAME[p]} ✓` : exact === 0 ? `${CC_NAME[p]} not listed` : `${CC_NAME[p]} ${exact}/${got.length}`);
    for (const i of got) { if (i[p].checked > when) when = i[p].checked; tip.push(`${CC_NAME[p]} ${i.pn}: ${i[p].found ? (i[p].exact ? 'listed' : 'similar part only') : 'not listed'}${i[p].lifecycle ? ', ' + i[p].lifecycle : ''}`); }
    if (got.some((i) => CC_OBSOLETE.test(i[p].lifecycle ?? ''))) flags.push('obsolete');
    else if (got.some((i) => CC_NRND.test(i[p].lifecycle ?? ''))) flags.push('NRND');
  }
  if (!bits.length) return none;
  const cls = flags.length ? 'warn' : bits.every((b) => b.endsWith('✓')) ? 'ok' : 'no';
  return `<span class="cc ${cls}" title="${esc(tip.join('\n'))}">${esc([...new Set([...bits, ...flags])].join(' · '))}${when ? ` <span class="docn">${esc(when)}</span>` : ''}</span>`;
}
const ccActive = () => (crosscheck?.items?.length ?? 0) > 0;   // no keys yet → no data → column and note stay hidden
const termCell = (r) => (r ? tolHtml(r) : '—');
const padCell = (l) => (l ? `${f2(l.padX)}×${f2(l.padY)}, ${f2(l.gap)}` : '—');
function renderTable(c) {
  const act = new Set(c.act.map((r) => r.mfr));
  const shape = c.sheet.meta.shape;
  const leaded = shape === 'mlcc-leaded';
  const cc = ccActive();
  $('.cc-note').hidden = !cc;
  // prefilled GitHub issue form: plain link, values only encoded into the query string (no fetch, no storage)
  $('#report-link').href = `${REPO_URL}/issues/new?template=data-correction.yml&title=${encodeURIComponent(`Correction: ${c.sheet.id}`)}&sheet=${encodeURIComponent(c.sheet.id)}`;
  const hasSo = leaded && c.recs.some((r) => r.standoff), hasLt = leaded && c.recs.some((r) => r.leadThickness);
  const shunt = shape === 'shunt';
  const ext = shape === 'chip-resistor' ? ['a', 'b'] : shunt ? ['b'] : shape === 'chip-mlcc' ? ['BW'] : leaded ? ['E', ...(hasSo ? ['Standoff'] : []), ...(hasLt ? ['Lead t'] : [])] : [];
  const extTd = (r) => (shape === 'chip-resistor' ? `<td class="n">${termCell(r.termTop)}</td><td class="n">${termCell(r.term)}</td>` : shunt ? `<td class="n">${termCell(r.term)}</td>` : shape === 'chip-mlcc' ? `<td class="n">${termCell(r.term)}</td>`
    : leaded ? `<td class="n">${termCell(r.term)}</td>${hasSo ? `<td class="n">${termCell(r.standoff)}</td>` : ''}${hasLt ? `<td class="n">${termCell(r.leadThickness)}</td>` : ''}` : '');
  const extTitle = { a: 'Top electrode length', b: 'Bottom electrode length', BW: 'Termination band width', E: 'Lead foot length on the PCB', Standoff: 'Gap between PCB and ceramic body', 'Lead t': 'Metal frame sheet thickness' };
  $('#pdt thead').innerHTML = `<tr><th scope="col">Manufacturer</th><th scope="col">Series</th><th scope="col">Code</th>${leaded ? '<th scope="col" title="Lead style and stacked chips">Lead</th>' : ''}${shunt ? `<th scope="col" title="The maker's value range that holds ${fmtR(state.r)}: b, H and the pads in this row belong to it">Value range</th>` : ''}<th scope="col" class="n">L</th><th scope="col" class="n">W</th><th scope="col" class="n">H</th>${ext.map((e) => `<th scope="col" class="n" title="${extTitle[e]}">${e}</th>`).join('')}<th scope="col" class="n" title="Maker recommended pad X × Y, gap between pads">Pad X×Y, gap</th><th scope="col">Datasheet</th><th scope="col">Land source</th><th scope="col">Status</th>${cc ? '<th scope="col" title="Do Mouser and DigiKey list our example part numbers for this maker? Weekly check, flags only.">Distributor check</th>' : ''}<th scope="col">Notes</th></tr>`;
  $('#pdt tbody').innerHTML = c.recs.map((r) => {
    const extras = r.extra ? Object.entries(r.extra).map(([k, v]) => `${k}: ${v.plus != null && v.minus != null ? `${v.nom} +${v.plus}/-${v.minus}` : v.nom} mm`) : [];
    const noteText = [r.notes, ...extras, ...r.options.filter((o) => o.notes).map((o) => `${o.code}: ${o.notes}`)].filter(Boolean).join('\n');
    return `<tr class="${act.has(r.mfr) ? '' : 'off'}"><td><span class="who">${markSvg(r.mfr)}${esc(mName(r.mfr))}</span></td>
      <td class="num" style="font-size:13px">${esc(r.series)}</td><td class="num" style="font-size:13px">${esc(r.mfrSizeCode ?? '')}</td>${leaded ? `<td>${esc(LEAD_NAME[r.leadType] ?? r.leadType)}, ${r.chips} chip${r.chips > 1 ? 's' : ''}</td>` : ''}${shunt ? `<td class="num" style="font-size:13px">${r.unavailable ? `not offered at ${fmtR(state.r)}` : esc(r.rangeLabel ?? '')}</td>` : ''}
      <td class="n">${dimHtml(r, 'L')}</td><td class="n">${dimHtml(r, 'W')}</td><td class="n">${hHtml(r)}</td>${extTd(r)}<td class="n">${padCell(r.land)}</td>
      <td class="lk">${link(r.source)}</td><td class="lk">${link(r.landSource)}</td>
      <td>${r.verified ? '<span class="ver">&#10003; Verified</span>' : '<span class="ver no">Unverified</span>'}</td>
      ${cc ? `<td class="cc-c">${ccHtml(r, c.sheet)}</td>` : ''}
      <td class="note-c">${noteText ? `<details><summary>Show</summary><p>${esc(noteText).replace(/\n/g, '<br>')}</p></details>` : ''}</td></tr>`;
  }).join('');
}

/* ------------------------------------------------------------ part number panel */
function ensurePatterns() {
  patternsP ??= import('./pn.js').then(async (m) => { const ps = await m.loadPatterns('./data/'); pnMod = m; patterns = ps; })
    .catch((e) => { patternsErr = e; patterns = null; console.warn('Part number engine unavailable:', e); });
  return patternsP;
}
const pnRefresh = () => { if (state.sheet) { const c = context(); renderPn(c); renderTitleBlock(c); } };

/* engineering notation → number in Ω or pF: 100n, 0.1u, 1µ, 4k7, 10k, 1R5, 100p, 2.2u, 47, 0R. null when unreadable */
function parseEng(text, cap) {
  let s = String(text ?? '').replace(/\s+/g, '').replace(/µ/g, 'u').replace(/(ohms?|Ω)$/i, '');
  if (cap) s = s.replace(/F$/i, '');
  if (!s) return null;
  const mult = (ch) => {
    if (!ch) return 1;
    if (cap) return { p: 1, n: 1e3, u: 1e6, r: 1 }[ch.toLowerCase()] ?? null;
    if (ch === 'M') return 1e6;
    if (ch === 'm') return 1e-3;
    return { r: 1, k: 1e3 }[ch.toLowerCase()] ?? null;
  };
  let m = /^(\d+(?:\.\d+)?|\.\d+)([A-Za-z]?)$/.exec(s), v, k;
  if (m) { v = parseFloat(m[1]); k = mult(m[2]); }
  else if ((m = /^(\d*)([A-Za-z])(\d*)$/.exec(s)) && (m[1] || m[3])) { v = parseFloat(`${m[1] || '0'}.${m[3] || '0'}`); k = mult(m[2]); }
  else return null;
  return k == null ? null : Number((v * k).toPrecision(12));
}

const pnS = { patId: null, codes: {}, valueText: '', dirty: false, key: null, note: '' };
const patById = (id) => patterns?.find((p) => p.id === id);
const segName = (seg) => seg.label || seg.id;
/* EIA size of a size option ("21" → 0805, from its value / label) */
const optSize = (o) => {
  if (/^\d{4}$/.test(String(o.value ?? ''))) return String(o.value);
  const m = /\b(\d{4})\b/.exec(`${o.value ?? ''} ${o.label ?? ''}`);
  return m && !/mm/i.test(m[0]) ? m[1] : null;
};
const optVolts = (o) => { const m = /^\s*([\d.]+)\s*(k?)\s*V?\b/i.exec(String(o.value ?? '')); return m ? parseFloat(m[1]) * (m[2] ? 1000 : 1) : null; };
const optChips = (o) => { const m = /(\d)\s*chips?/i.exec(o.label ?? '') ?? (/single/i.test(o.label ?? '') ? [0, '1'] : null); return m ? parseInt(m[1], 10) : null; };
const exCache = new Map();
function exampleOf(p) {
  if (!exCache.has(p.id)) {
    let ex = null;
    try { ex = p.example.pn ? pnMod.decode(p.example.pn, [p])[0] ?? null : null; } catch { /* no example */ }
    exCache.set(p.id, ex);
  }
  return exCache.get(p.id);
}
const exCode = (p, id) => exampleOf(p)?.segments.find((s) => s.id === id)?.code;
const isCap = (p) => /f$/i.test(p.segments.find((s) => s.id === p.mainValueId)?.unit ?? '');

/* codes the sheet fixes: size (locked), voltage, lead style / chips */
function sheetCodes(p, c) {
  const out = {}, seg = (id) => p.segments.find((s) => s.id === id && s.type === 'enum');
  const sz = seg('size');
  if (sz) {   // several type codes per size (KOA TLR 3AP / 3APS): keep the user's pick, lock only when there is one
    const ok = sz.options.filter((o) => optSize(o) === c.sheet.size);
    out.size = ok.length > 1 && ok.some((o) => o.code === pnS.codes?.size) ? pnS.codes.size : ok[0]?.code ?? '';
  }
  const v = seg('voltage');
  if (v && state.voltage != null) { const o = v.options.find((x) => optVolts(x) === state.voltage); if (o) out.voltage = o.code; }
  if (isLeaded(c.sheet) && state.chips != null) {
    const ch = seg('chips');
    if (ch) { const o = ch.options.find((x) => parseInt(x.code, 10) === state.chips); if (o) out.chips = o.code; }
    for (const id of ['struct', 'tcode']) { const o = seg(id)?.options.find((x) => optChips(x) === state.chips); if (o) out[id] = o.code; }
    const ctl = seg('control');
    if (p.mfr === 'PDC' && ctl && state.leadType) { const o = ctl.options.find((x) => x.code === state.leadType); if (o) out.control = o.code; }
  }
  return out;
}
/* start values: the pattern's own example where it is an option, else the first option */
function baseCodes(p) {
  const out = {};
  for (const seg of p.segments) {
    if (seg.type === 'enum') {
      const ex = exCode(p, seg.id);
      out[seg.id] = ex != null && (seg.options.some((o) => o.code === ex) || (ex === '' && seg.optional)) ? ex : (seg.optional ? '' : seg.options[0]?.code ?? '');
    } else if (seg.type === 'value' && seg.id !== p.mainValueId) out[seg.id] = exCode(p, seg.id) ?? '';
  }
  return out;
}

function renderPn(c) {
  const host = $('#pn-body');
  if (!host) return;
  if (!patterns) {
    host.innerHTML = patternsErr ? '<p class="pn-msg">The part number patterns could not be loaded, so this panel is unavailable. The rest of the sheet is not affected.</p>' : '<p class="pn-msg">Loading part number patterns…</p>';
    if (pnWanted && !patternsErr) ensurePatterns().then(pnRefresh);
    state.pn = null;
    return;
  }
  const sheet = c.sheet;
  const pats = patterns.filter((p) => p.datasetId === sheet.datasetId && sheet.mfrs.includes(p.mfr));
  if (!pats.length) { host.innerHTML = '<p class="pn-msg">No part number pattern for the makers on this sheet yet.</p>'; state.pn = null; return; }
  const key = `${sheet.id}|${state.voltage}|${state.r}|${state.leadType}|${state.chips}`;
  let pat = pats.find((p) => p.id === pnS.patId);
  if (!pat) {
    const act = new Set(c.act.map((r) => r.mfr));
    pat = pats.find((p) => act.has(p.mfr)) ?? pats[0];
    Object.assign(pnS, { patId: pat.id, codes: { ...baseCodes(pat), ...sheetCodes(pat, c) }, valueText: isShunt(sheet) && state.r != null ? `${state.r}m` : '', dirty: false, key, note: '' });
  } else if (pnS.key !== key) { Object.assign(pnS.codes, sheetCodes(pat, c)); pnS.key = key; if (isShunt(sheet) && state.r != null && !pnS.dirty) pnS.valueText = `${state.r}m`; }
  if (state.pnIn) {                                              // decode a pn= from the URL
    const want = state.pnIn;
    state.pnIn = null;
    let cs = [];
    try { cs = pnMod.decode(want, pats, data); } catch (e) { console.warn('decode failed', e); }
    const hit = cs.find((x) => x.info?.size === sheet.size) ?? cs[0];
    if (hit) {
      pat = pats.find((p) => p.id === hit.patternId);
      const main = pat.mainValueId, ms = pat.segments.find((s) => s.id === main);
      pnS.codes = {};
      for (const sg of hit.segments) pnS.codes[sg.id] = sg.code;
      pnS.valueText = ms ? (ms.encoding === 'custom' ? pnS.codes[main] ?? '' : hit.value?.text ?? '') : '';
      Object.assign(pnS, { patId: pat.id, dirty: true, key, note: '' });
      state.fromMfr = hit.mfr;
      if (state.t == null && hit.info?.thickness && sheet.datasetId === 'mlcc') state.t = hit.info.thickness.code;
    } else pnS.note = `"${want}" does not match a part number pattern of the makers on this sheet.`;
  }
  const p = pat, der = sheetCodes(p, c);
  const optHtml = (seg) => {
    const cur = pnS.codes[seg.id] ?? '';
    const known = seg.options.some((o) => o.code === cur);
    const blank = !known || (seg.optional && !seg.options.some((o) => o.code === ''));
    return (blank ? `<option value=""${known ? '' : ' selected'}>${seg.optional ? '— none —' : '— choose —'}</option>` : '')
      + seg.options.map((o) => `<option value="${esc(o.code)}"${o.code === cur ? ' selected' : ''}>${esc(o.code === '' ? '(none)' : o.code)} · ${esc(o.label ?? o.value ?? '')}</option>`).join('');
  };
  const fields = p.segments.map((seg) => {
    const id = `pn-s-${seg.id}`;
    if (seg.type === 'literal') return seg.code ? `<div class="pn-f"><span class="lb">${esc(seg.label || 'Fixed text')}</span><span class="pn-fixed num">${esc(seg.code)}</span></div>` : '';
    if (seg.type === 'enum') {
      const sizeOpts = seg.id === 'size' ? seg.options.filter((o) => optSize(o) === sheet.size) : [];
      const locked = seg.id === 'size' && der.size && sizeOpts.length === 1;
      const from = der[seg.id] && pnS.codes[seg.id] === der[seg.id];
      const shown = sizeOpts.length > 1 ? { ...seg, options: sizeOpts } : seg;
      return `<div class="pn-f"><label for="${id}">${esc(segName(seg))}${seg.optional ? ' (optional)' : ''}</label><select id="${id}" data-seg="${esc(seg.id)}"${locked ? ' disabled' : ''}>${optHtml(shown)}</select>${locked ? `<small class="pn-from">locked to ${esc(sheet.size)}, code ${esc(der.size)}</small>` : sizeOpts.length > 1 ? `<small class="pn-from">${sizeOpts.length} types in ${esc(sheet.size)}</small>` : from ? '<small class="pn-from">from this sheet</small>' : ''}</div>`;
    }
    const ex = exCode(p, seg.id);
    if (seg.id === p.mainValueId) {
      const cap = isCap(p), custom = seg.encoding === 'custom';
      const hint = custom ? `Code string${seg.length ? `, ${seg.length} characters` : ''}${ex ? `, for example ${ex} (as in ${p.example.pn})` : ''}${cap ? '. A value such as 100n also works.' : '.'}`
        : cap ? 'Engineering notation, pF unless a suffix is given: 100n, 0.1u, 1µ, 4n7, 1R5, 100p' : isShunt(sheet) ? 'Engineering notation, in ohms: 2m = 2 mΩ, 0.5m, 10m' : 'Engineering notation, in ohms: 10k, 4k7, 1R5, 100, 0R';
      return `<div class="pn-f pn-val"><label for="pn-v">${esc(segName(seg))}</label><input id="pn-v" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(pnS.valueText)}" placeholder="${custom ? esc(ex ?? 'code') : cap ? 'e.g. 100n' : isShunt(sheet) ? 'e.g. 2m' : 'e.g. 4k7'}" aria-describedby="pn-v-hint pn-enc"><span class="pn-enc num" id="pn-enc" aria-live="polite"></span><small id="pn-v-hint" class="pn-from">${esc(hint)}</small></div>`;
    }
    return `<div class="pn-f"><label for="${id}">${esc(segName(seg))}</label><input id="${id}" data-seg="${esc(seg.id)}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(pnS.codes[seg.id] ?? '')}"${seg.length ? ` maxlength="${seg.length}"` : ''}><small class="pn-from">Free code${seg.length ? `, ${seg.length} characters` : ''}${ex ? `, for example ${esc(ex)}` : ''}</small></div>`;
  }).join('');
  host.innerHTML = `${pnS.note ? `<p class="pn-msg pn-note" role="status">⚠ ${esc(pnS.note)}</p>` : ''}
    <div class="pn-ctl">
      <div class="pn-f pn-pat"><label for="pn-pat">Maker / series</label><span class="pn-sel">${markSvg(p.mfr, 18, 5.5)}<select id="pn-pat">${pats.map((x) => `<option value="${esc(x.id)}"${x.id === p.id ? ' selected' : ''}>${esc(MFR[x.mfr]?.short ?? x.mfr)} ${esc(x.series)}</option>`).join('')}</select></span></div>
      <div class="pn-segs">${fields}</div>
    </div>
    <div class="pn-out">
      <div class="pn-pnrow"><output id="pn-code" class="pn-code num" aria-label="Part number"></output><button type="button" id="pn-copy" class="pn-copy">Copy</button></div>
      <div id="pn-blocks" class="pn-blocks" role="list" aria-label="Segment breakdown"></div>
      <div id="pn-status" role="status"></div>
      <p id="pn-t" class="pn-t"></p>
      <p id="pn-trust" class="pn-trust"></p>
    </div>`;
  updatePnOut();
}

function updatePnOut() {
  const p = patById(pnS.patId);
  if (!p || !$('#pn-code')) return;
  const main = p.segments.find((s) => s.id === p.mainValueId);
  const cap = isCap(p), values = {};
  let badValue = null;
  for (const seg of p.segments) {
    if (seg.type === 'enum') values[seg.id] = pnS.codes[seg.id] ?? '';
    else if (seg.type === 'value' && seg !== main) values[seg.id] = String(pnS.codes[seg.id] ?? '').toUpperCase();
  }
  const raw = pnS.valueText.trim();
  if (main && raw) {
    if (main.encoding === 'custom') {
      const n = cap && /[pnuµ.]/i.test(raw) ? parseEng(raw, true) : null;
      values[main.id] = n ?? raw.toUpperCase().replace(/\s+/g, '');
    } else {
      const n = parseEng(raw, cap);
      if (n == null) badValue = `Could not read "${raw}" as a ${cap ? 'capacitance' : 'resistance'}. Try ${cap ? '100n, 4n7, 1R5, 100p' : '10k, 4k7, 1R5, 47'}.`;
      else values[main.id] = n;
    }
  }
  const res = pnMod.encode(p, values);
  const names = Object.fromEntries(p.segments.map((s) => [s.id, segName(s)]));
  let errors = res.errors.map((e) => e.replace(/^missing required segment: (\S+)/, (_, id) => `Missing: ${names[id] ?? id}`));
  if (badValue) errors = [badValue, ...errors.filter((e) => e !== `Missing: ${names[main.id]}`)];
  const codes = res.codes ?? {};
  const blocks = p.segments.map((seg) => {
    let code = seg.type === 'literal' ? seg.code ?? '' : seg === main ? codes[seg.id] ?? '' : (res.pn != null ? codes[seg.id] : pnS.codes[seg.id]) ?? '';
    const o = seg.type === 'enum' ? seg.options.find((x) => x.code === code) : null;
    if (seg === main && !code) code = '…';
    return code === '' ? null : { code, name: segName(seg), kind: seg === main ? 'value' : seg.type, title: o?.label ?? seg.label ?? '' };
  }).filter(Boolean);
  const text = res.pn ?? blocks.map((b) => b.code).join('');
  const out = $('#pn-code');
  out.textContent = text || '—';
  out.classList.toggle('bad', !res.pn);
  $('#pn-copy').disabled = !res.pn;
  $('#pn-blocks').innerHTML = blocks.map((b) => `<div class="pn-b ${b.kind}" role="listitem" style="--bc:${col(p.mfr)}" title="${esc(b.title)}"><b>${esc(b.code)}</b><span>${esc(b.name)}</span></div>`).join('');
  $('#pn-enc').textContent = main && codes[main.id] && !badValue ? `→ ${codes[main.id]}${typeof values[main.id] === 'number' ? ' · ' + pnMod.formatValue(values[main.id], main.unit) : ''}` : '';
  const warns = res.warnings;
  let st;
  if (errors.length) st = `<div class="pn-st err"><span aria-hidden="true">✗</span> ${errors.length > 1 ? `${errors.length} problems` : 'Not a valid part number yet'}</div><ul class="pn-list err">${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`;
  else st = '<div class="pn-st ok"><span aria-hidden="true">✓</span> Valid part number</div>';
  if (!errors.length && warns.length) st += `<details class="pn-warn"><summary><span aria-hidden="true">⚠</span> ${warns.length} datasheet note${warns.length > 1 ? 's' : ''} this tool does not check</summary><ul class="pn-list">${warns.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>`;
  $('#pn-status').innerHTML = st;
  let tl = '';
  if (res.pn) {
    let info = null;
    try { info = pnMod.decode(res.pn, [p], data)[0]?.info ?? null; } catch { /* ignore */ }
    const hasT = p.segments.some((s) => s.id === 'thickness' || s.id === 'tcode');
    if (info?.thickness) tl = `T for this part = <strong class="num">${esc(fmtT(info.thickness))}</strong> mm (class ${esc(info.thickness.code)})`;
    else if (hasT) tl = `<span aria-hidden="true">⚠</span> T for this part: not found in the data for this size and voltage${info?.warnings?.length ? ` (${esc(info.warnings[0])})` : ''}`;
    else if (p.notInPartNumber?.includes('thickness')) tl = 'Thickness is not part of this maker’s part number. See the thickness classes for this voltage in the title block.';
  }
  $('#pn-t').innerHTML = tl;
  $('#pn-t').hidden = !tl;
  const s = p.source, when = [s?.rev, s?.page != null && `p.${s.page}`].filter(Boolean).join(', ');
  $('#pn-trust').innerHTML = `<span class="pn-badge ${p.verified ? 'ok' : 'no'}">${p.verified ? '✓ Pattern from the datasheet' : 'Unverified pattern'}</span> ${s?.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.doc)}</a>` : esc(s?.doc ?? '')} <span class="docn">${esc(when)}</span>`
    + (p.example.verbatim === false ? ' <span class="pn-badge warn">⚠ constructed pattern; confirm with the distributor</span>' : '');
  state.pn = pnS.dirty && res.pn ? res.pn : null;
  syncHash();
}

function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  return new Promise((ok, fail) => {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-100px;opacity:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy') ? ok() : fail(new Error('copy refused')); } catch (e) { fail(e); } finally { ta.remove(); }
  });
}
const pnBody = $('#pn-body');
{
  const onPn = (e) => {
    const t = e.target;
    if (t.id === 'pn-pat') {
      const p = patById(t.value), c = context();
      if (!p) return;
      Object.assign(pnS, { patId: p.id, codes: { ...baseCodes(p), ...sheetCodes(p, c) }, dirty: true, note: '' });
      renderPn(c);
      $('#pn-pat')?.focus();
    } else if (t.id === 'pn-v') { pnS.valueText = t.value; pnS.dirty = true; updatePnOut(); }
    else if (t.dataset?.seg) { pnS.codes[t.dataset.seg] = t.value; pnS.dirty = true; updatePnOut(); }
  };
  pnBody.addEventListener('input', onPn);
  pnBody.addEventListener('change', onPn);
  pnBody.addEventListener('click', (e) => {
    const b = e.target.closest('#pn-copy');
    if (!b || b.disabled) return;
    copyText($('#pn-code').textContent).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Copy failed'; })
      .finally(() => setTimeout(() => { b.textContent = 'Copy'; }, 1600));
  });
  if ('IntersectionObserver' in window) {                                  // load the patterns shortly before the panel scrolls into view
    new IntersectionObserver((es, ob) => { if (es.some((x) => x.isIntersecting)) { ob.disconnect(); pnWanted = true; ensurePatterns().then(pnRefresh); } }, { rootMargin: '600px' }).observe(pnBody);
  } else pnWanted = true;
}

/* ------------------------------------------------------------ search */
const q = $('#q'), dd = $('#dd');
let hits = [], active = -1, parsed = null;

function chipsHtml(p) {
  const T = { size: 'size', voltage: 'rated', resistance: 'value', mfr: 'maker', dataset: 'type', leadType: 'lead', chipCount: 'stack' };
  const bits = p.chips.map((ch) => `<span class="chip"><small>${T[ch.type]}</small>${ch.type === 'mfr' ? markSvg(ch.value, 12, 4) : ''}${esc(ch.label)}</span>`);
  bits.push(...p.text.map((t) => `<span class="chip text"><small>text</small>${esc(t)}</span>`));
  return bits.join('') || '<span class="none">Try a size (0805 or 2012M), a maker, a type, or a voltage.</span>';
}
function updateSearch() {
  parsed = parseQuery(q.value, data);
  $('#chips').innerHTML = chipsHtml(parsed);
  hits = [...pnHits(q.value), ...searchSheets(sheets, parsed)];
  active = hits.findIndex((h) => !h.planned);
  renderDD();
}
/* ---- part number decode in the search box */
const looksLikePn = (t) => /^[A-Za-z0-9][A-Za-z0-9-]{7,}$/.test(t.trim()) && /[A-Za-z]/.test(t) && /\d/.test(t);
const tolText = (seg) => {
  const m = /^(?:\+-|\+\/-|±)?\s*([\d.]+)\s*%$/.exec(String(seg?.value ?? ''));
  return m ? `±${m[1]} %` : (seg?.label ?? '');
};
const fmtT = (t) => {
  if (!t) return '';
  const T = t.T;
  if (T.plus != null && T.minus == null) return `≤ ${(T.nom + T.plus).toFixed(2)}`;
  if (T.plus != null && T.plus === T.minus) return `${T.nom.toFixed(2)} ±${T.plus.toFixed(2)}`;
  return `${T.nom.toFixed(2)} +${(T.plus ?? 0).toFixed(2)}/−${(T.minus ?? 0).toFixed(2)}`;
};
/* "0805 · X7R · 25 V · 1 µF · ±10 %" */
function pnSummary(cand, info) {
  const seg = (...ids) => ids.map((id) => cand.segments.find((s) => s.id === id)).find((x) => x && x.code);
  const diel = seg('dielectric', 'diel', 'temp', 'tc');
  const parts = [info.size, diel && (diel.value && !/^\d/.test(diel.value) ? diel.value : diel.code),
    info.leadType && `${LEAD_NAME[info.leadType] ?? info.leadType}${info.chips ? ` ×${info.chips}` : ''}`,
    info.voltage != null && `${info.voltage} V`, cand.value?.text, seg('tol') && tolText(seg('tol'))];
  return parts.filter(Boolean).join(' · ');
}
function pnHits(text) {
  if (!patterns || !looksLikePn(text)) return [];
  let cs;
  try { cs = pnMod.decode(text, patterns, data); } catch (e) { console.warn('decode failed', e); return []; }
  if (!cs.length || cs[0].score < 4) return [];
  const norm = text.toUpperCase().replace(/\s+/g, '');
  const out = [], seen = new Set();
  for (const cand of cs.filter((c) => c.score === cs[0].score)) {
    const info = cand.info ?? pnMod.describe(cand, data);
    const key = `${cand.patternId}|${info.hash}|${cand.value?.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ pn: true, cand, info, norm, hash: `${info.hash}&pn=${encodeURIComponent(norm)}` });
  }
  const amb = out.length > 1;
  return out.slice(0, 5).map((h) => ({ ...h, amb }));
}
function pnRowHtml(h, i) {
  const { cand, info } = h;
  const warn = [...cand.warnings, ...info.warnings];
  const t = info.thickness ? `<span class="pn-l3 num">T = ${fmtT(info.thickness)} (class ${esc(info.thickness.code)})</span>` : '';
  return `<div class="dd-row dd-pn" role="option" id="opt-${i}" data-i="${i}" aria-selected="${i === active}"><span class="pn-mk">${markSvg(cand.mfr, 18, 5.5)}</span>
    <span class="pn-main"><span class="pn-l1"><b>${esc(MFR[cand.mfr]?.short ?? cand.mfr)} ${esc(cand.series)}</b>${h.amb ? '<span class="tag">ambiguous</span>' : ''}</span><span class="pn-l2 num">${esc(pnSummary(cand, info))}</span>${t}</span>
    ${warn.length ? `<span class="pn-w" title="${esc(warn.join('; '))}" aria-hidden="true">⚠</span><span class="sr">Warning: ${esc(warn.join('; '))}</span>` : '<span></span>'}</div>`;
}
function renderDD() {
  if (!hits.length) { dd.innerHTML = '<div class="dd-empty">No sheet matches. Try fewer words.</div>'; setOpen(true); return; }
  let html = '', last = null;
  hits.forEach((h, i) => {
    if (h.pn) {
      if (last !== 'pn') { last = 'pn'; html += `<div class="dd-h" role="presentation"><span>Part number</span>${h.amb ? '<span>ambiguous</span>' : ''}</div>`; }
      html += pnRowHtml(h, i);
      return;
    }
    if (h.datasetId !== last) {
      last = h.datasetId;
      html += `<div class="dd-h" role="presentation"><span>${esc(datasetName(h.meta))}</span>${h.planned ? '<span>Phase II</span>' : ''}</div>`;
    }
    if (h.planned) {
      html += `<div class="dd-row" role="option" id="opt-${i}" aria-disabled="true" aria-selected="false"><b>&nbsp;</b><span class="m">Not yet in the guide</span><span class="tag">Phase II</span></div>`;
      return;
    }
    const vtxt = parsed?.voltage != null && h.voltages?.includes(parsed.voltage) ? ` · ${parsed.voltage} V` : parsed?.resistance != null && h.resistances?.includes(parsed.resistance) ? ` · ${fmtR(parsed.resistance)}` : '';
    html += `<div class="dd-row" role="option" id="opt-${i}" data-i="${i}" aria-selected="${i === active}"><b>${h.size}</b><span class="m">${h.metric}M${vtxt}</span><span class="dots" title="${esc(h.mfrs.join(', '))}">${h.mfrs.map((m) => markSvg(m, 12, 4)).join('')}</span></div>`;
  });
  dd.innerHTML = html;
  setOpen(true);
  q.setAttribute('aria-activedescendant', active >= 0 ? `opt-${active}` : '');
}
function setOpen(o) {
  dd.hidden = !o;
  q.setAttribute('aria-expanded', String(o));
  if (!o) q.removeAttribute('aria-activedescendant');
}
function moveActive(dir) {
  const sel = hits.map((h, i) => (h.planned ? -1 : i)).filter((i) => i >= 0);
  if (!sel.length) return;
  const cur = sel.indexOf(active);
  active = sel[(cur + dir + sel.length) % sel.length];
  dd.querySelectorAll('.dd-row').forEach((el, i) => el.setAttribute('aria-selected', String(i === active)));
  q.setAttribute('aria-activedescendant', `opt-${active}`);
  dd.querySelector(`#opt-${active}`)?.scrollIntoView({ block: 'nearest' });
}
function commit(i) {
  const h = hits[i];
  if (!h || h.planned) return;
  if (h.pn) { location.hash = h.hash; setOpen(false); q.blur(); return; }
  openSheet(h, parsed);
  setOpen(false);
  q.blur();
}
q.addEventListener('input', updateSearch);
q.addEventListener('focus', () => {
  if (dd.hidden) updateSearch();
  if (!patterns) ensurePatterns().then(() => { if (patterns && document.activeElement === q && looksLikePn(q.value)) updateSearch(); });
});
q.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); if (dd.hidden) updateSearch(); else moveActive(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); if (dd.hidden) updateSearch(); else moveActive(-1); }
  else if (e.key === 'Enter') { e.preventDefault(); if (!dd.hidden) commit(active); }
  else if (e.key === 'Escape') { if (!dd.hidden) { setOpen(false); e.preventDefault(); } else if (q.value) { q.value = ''; $('#chips').innerHTML = ''; } }
});
dd.addEventListener('mousedown', (e) => {
  e.preventDefault();
  const row = e.target.closest('.dd-row[data-i]');
  if (row) commit(Number(row.dataset.i));
});
dd.addEventListener('mousemove', (e) => {
  const row = e.target.closest('.dd-row[data-i]');
  if (row && Number(row.dataset.i) !== active) {
    active = Number(row.dataset.i);
    dd.querySelectorAll('.dd-row').forEach((el, i) => el.setAttribute('aria-selected', String(i === active)));
  }
});
$('#find').addEventListener('focusout', (e) => { if (!$('#find').contains(e.relatedTarget)) setOpen(false); });
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) {
    e.preventDefault(); q.focus(); q.select();
  }
});

/* ------------------------------------------------------------ controls */
function setSize(size) {
  const next = sheets.find((s) => !s.planned && s.datasetId === state.sheet.datasetId && s.size === size);
  if (!next || next === state.sheet) return;
  openSheet(next, { voltage: state.voltage ?? (state.sheet.voltages?.length ? 'all' : null), resistance: state.r, mfrs: state.mfrs, leadType: state.leadType, chips: state.chips });
}
let dialDrag = null, dialSuppress = false;
dialEl.addEventListener('click', (e) => {
  if (dialSuppress) { dialSuppress = false; return; }
  const g = e.target.closest('.st[data-size]'); if (g) setSize(g.dataset.size);
});
dialEl.addEventListener('keydown', (e) => {
  const g = e.target.closest('.st[data-size]');
  if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSize(g.dataset.size); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '+' || e.key === '=') { e.preventDefault(); dialZoom(dz.z * 1.5); }
  else if (e.key === '-' || e.key === '_') { e.preventDefault(); dialZoom(dz.z / 1.5); }
  else if (e.key === '0') { e.preventDefault(); dialZoom(1); }
  else if (dz.z > 1 && e.key === 'ArrowLeft') { e.preventDefault(); dialPan(-dialSpan() * 0.15); }
  else if (dz.z > 1 && e.key === 'ArrowRight') { e.preventDefault(); dialPan(dialSpan() * 0.15); }
});
dialEl.addEventListener('wheel', (e) => {
  if (!(e.ctrlKey || e.metaKey) && dz.z === 1) return;                              // plain wheel scrolls the page unless zoomed in
  e.preventDefault();
  const dy = Math.max(-120, Math.min(120, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY));
  dialZoom(dz.z * Math.exp(-dy * 0.004), e.clientX);
}, { passive: false });
dialEl.addEventListener('pointerdown', (e) => {
  if (dz.z === 1 || e.button !== 0) return;
  dialDrag = { x: e.clientX, lo: dz.lo, id: e.pointerId, moved: false };
});
dialEl.addEventListener('pointermove', (e) => {
  if (!dialDrag || e.pointerId !== dialDrag.id) return;
  const dx = e.clientX - dialDrag.x;
  if (!dialDrag.moved && Math.abs(dx) > 4) { dialDrag.moved = true; try { dialEl.setPointerCapture(e.pointerId); } catch { /* ignore */ } dialEl.classList.add('drag'); }
  if (dialDrag.moved) { dz.lo = dialDrag.lo - dx / (dialUnit() * DIAL.K * dz.z); dialClamp(); drawDial(false); }
});
const dialDragEnd = () => {
  if (dialDrag?.moved) { dialSuppress = true; setTimeout(() => { dialSuppress = false; }, 0); }
  dialDrag = null; dialEl.classList.remove('drag');
};
dialEl.addEventListener('pointerup', dialDragEnd);
dialEl.addEventListener('pointercancel', dialDragEnd);
$('#dz-in').addEventListener('click', () => dialZoom(dz.z * 1.5));
$('#dz-out').addEventListener('click', () => dialZoom(dz.z / 1.5));
$('#dz-fit').addEventListener('click', () => dialZoom(1));
window.addEventListener('resize', () => { if (dz.ctx) drawDial(false); });

const switchDataset = (e) => {
  const b = e.target.closest('[data-ds]');
  if (!b || b.dataset.ds === state.sheet.datasetId) return;
  if (b.closest('#dsw') && topOf(state.sheet.meta) === b.dataset.ds) return;   // already inside this group
  openSheet(nearestSheet(b.dataset.ds, state.sheet.size), null);
};
$('#dsw').addEventListener('click', switchDataset);
$('#vsw').addEventListener('click', switchDataset);

/* lead style / stacked chips: rewrite the hash and re-render; if the new lead style lacks the current stack, pick one it has */
function setLeadParams(lead, chips) {
  const sheet = state.sheet, ds = data.datasets[sheet.datasetId];
  const has = (l, n) => ds.parts.some((p) => p.size === sheet.size && p.leadType === l && (p.chips ?? 1) === n);
  if (!has(lead, chips)) chips = sheet.chips.find((n) => has(lead, n)) ?? chips;
  state.leadType = lead; state.chips = chips;
  history.pushState(null, '', buildHash(sheet, { ...state, t: null, pn: null }));
  applyHash();
}
$('#lead-seg').addEventListener('click', (e) => { const b = e.target.closest('[data-lead]'); if (b) setLeadParams(b.dataset.lead, state.chips); });
$('#chips-seg').addEventListener('click', (e) => { const b = e.target.closest('[data-chips]'); if (b && !b.disabled) setLeadParams(state.leadType, Number(b.dataset.chips)); });

$('#volt').addEventListener('change', (e) => { state.voltage = e.target.value === 'all' ? null : Number(e.target.value); render(); });
$('#res').addEventListener('change', (e) => { state.r = Number(e.target.value); render(); });

$('#plist').addEventListener('change', (e) => {
  const m = e.target.dataset?.mfr;
  if (!m) return;
  const c = context();
  const set = new Set(c.act.map((r) => r.mfr));
  if (e.target.checked) set.add(m); else set.delete(m);
  if (!set.size) { e.target.checked = true; return; }
  const avail = c.usable.map((r) => r.mfr);
  state.mfrs = avail.every((x) => set.has(x)) ? null : avail.filter((x) => set.has(x));
  render();
});

document.querySelectorAll('.key[data-layer]').forEach((k) => k.addEventListener('click', () => {
  const l = k.dataset.layer;
  if (state.layers.has(l)) state.layers.delete(l); else state.layers.add(l);
  syncKeys(); syncHash();
  try { viewer?.setLayers(layerObj()); } catch (err) { console.error(err); }
}));
$('#reset-view').addEventListener('click', () => {
  try { viewer?.resetView(); } catch (err) { console.error(err); }
  state.view = 'iso'; appliedView = 'iso'; syncKeys(); syncHash();
});
document.querySelectorAll('.vbtn[data-view]').forEach((k) => k.addEventListener('click', () => {
  state.view = k.dataset.view;
  try { viewer?.setView(state.view); appliedView = state.view; } catch (err) { console.error(err); }
  syncKeys(); syncHash();
}));

$('#ipc-seg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-level]');
  if (!b) return;
  state.level = b.dataset.level;
  render();
});

function setTheme(t, persist = true) {
  state.theme = t;
  document.documentElement.setAttribute('data-theme', t);
  if (persist) { try { localStorage.setItem(THEME_KEY, t); } catch { /* storage may be blocked */ } }
  try { viewer?.setTheme(t); } catch (err) { console.error(err); }
  if (state.sheet) render();
}
document.querySelectorAll('[data-theme-set]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.themeSet)));
window.addEventListener('hashchange', applyHash);

/* ------------------------------------------------------------ boot */
async function boot() {
  state.theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  try {
    data = await loadData('./data/');
  } catch (e) {
    console.error(e);
    document.body.insertAdjacentHTML('afterbegin', '<p class="nojs">Could not load the datasheet data. Serve this folder over HTTP (for example python -m http.server) and reload.</p>');
    return;
  }
  crosscheck = await fetch('./data/crosscheck.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);   // optional: absent = "not checked yet"
  sheets = buildIndex(data);
  const nMfr = new Set(Object.values(data.datasets).flatMap((d) => d.parts.map((p) => p.mfr))).size;
  $('#lede').textContent = `Chip component outlines from ${nMfr} manufacturers, drawn to the same scale.`;
  const planned = data.catalog.datasets.filter((d) => !data.datasets[d.id]).map((d) => d.technology);
  $('#p2-list').textContent = `Planned datasets: ${planned.join(', ')}.`;
  $('#p2-box').textContent = planned.join(', ') + '.';
  applyHash();
  initViewer();
}
boot();
