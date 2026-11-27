# SMD_Guide: Phase I build spec

**Direction (user decision 2026-11-27):** mainly **A, Drawing Sheet**, with these taken from **B, Inspection Bench**:
1. **Dark mode.** A light/dark theme toggle. Light = A's drafting film. Dark = a dark "night drafting" variant: B's screen colors, keeping A's drawing language with light ink lines on dark. Default follows `prefers-color-scheme`, and the choice is saved in `localStorage`.
2. **Layer switches.** B's lamp-key toggle buttons (`.key[data-layer]` with `.lamp`) for the 4 layers, each on or off.
3. **Old radio-frequency-style ruler.** B's caliper/EIA length scale, restyled as a vintage radio tuning dial: a horizontal scale in mm, every EIA size marked at its body length, a needle on the selected size, Phase II sizes greyed. Clicking a live size selects it.

**Explicitly NOT wanted:** B's rotary knob selector. Size buttons for every size don't scale either. **Search/filter field is the primary navigation.**

Sketches: `design/sketches/direction-a.html` (base) and `direction-b.html` (source of the 3 items above).

## Files
```
index.html          page skeleton (A's sheet / frame / title-block structure)
css/app.css         both themes via CSS custom properties on [data-theme="light"|"dark"]
js/core.js          DONE: data, stats, IPC-7351B, search. Do not change its API; see below
js/scene.js         Three.js viewer (coder: 3D)
js/app.js           UI wiring, search, URL state, 2D SVG views (coder: UI)
data/*.json         DONE: real datasheet data (catalog.json, eia-sizes.json, resistors.thickfilm.json, mlcc.json)
```
No build step. Three.js 0.160 via the importmap from the sketches. Google Fonts as in A (Barlow Semi Condensed + B612).

## core.js API (already implemented, tested by `node tests/core.test.mjs`)
- `loadData()` → `{ catalog, eia, datasets: {id: {meta, parts, generated}} }`
- `buildIndex(data)` → sheets `[{id:'mlcc/0805', datasetId, size, metric, mfrs[], voltages[], phase, meta, planned}]`. Planned (Phase II) datasets → one `planned:true` sheet, size null.
- `parseQuery(text, data)` → `{sizes[], voltage, mfrs[], datasets[], text[], chips:[{type,value,label}]}`. Understands `0805`, `2012`/`2012m`, `50v`, maker names/aliases/prefixes, dataset keywords (`mlcc`, `res`, `thick film`, `sot23`, `shunt`…).
- `searchSheets(sheets, parsedQuery)` → filtered sheets
- `select(data, datasetId, size, {voltage})` → normalized records `[{mfr, series, size, L, W, H, term, termTop, land, landWave, source, landSource, verified, notes, options[], Htypical, unavailable, shape}]`. Ranges are `{nom, min, max, maxOnly}`, and `min` is null when the datasheet gives a max only (show as "≤ max").
- `stats(records)` → `{L|W|H: {n, avgNom, minOfMins, maxOfMaxes, nomSpread, someMaxOnly}}`
- `ipc7351(record, {level:'A'|'B'|'C', F, P})` → `{padX, padY, gap, Z}` or null. `IPC_LEVELS`, `landZ`, `landC`.
- MLCC records: `options[]` = thickness classes valid at the chosen voltage `{code, T, voltages, L?, W?}`. `H` spans them all, and `Htypical` is the most common.

## scene.js interface (contract between the two coders)
```js
export function createViewer(container /* HTMLElement */, { theme = 'light' } = {}) → {
  update(model),          // re-build geometry; keep camera
  setLayers({ body, tol, land, mfr }),   // booleans
  setTheme('light' | 'dark'),
  resetView(),
  dispose(),
}
model = {
  shape: 'chip-resistor' | 'chip-mlcc',      // registry key; unknown shape → plain box + console.warn
  typical:  { L, W, H, term, termTop },       // numbers, mm (avg nominal across selected makers; term = bottom/BW length)
  envelope: { L:{min,max}, W:{min,max}, H:{min,max} },   // min may be null → draw max box only
  outlines: [ { mfr, color, L, W, H } ],      // per selected maker, nominal
  pads: { mfr: [ { mfr, color, padX, padY, gap } ], ipc: { padX, padY, gap } | null },
  labels: true                                // show L/W/H dimension callouts with values
}
```
- Shape builders live in a registry: `registerShape(name, buildFn)`, also exported, so Phase II can add `shunt`, `mlcc-leaded`, `sot`.
- **chip-resistor:** white alumina substrate, black overcoat on top (inset from the ends), three-sided wrap-around tin end caps (top length termTop, bottom length term, end face).
- **chip-mlcc:** tan/brown ceramic body, five-sided nickel/tin terminations of band width term.
- **Look:** A's hidden-line drawing style. Orthographic camera, pale faces, ink edges via EdgesGeometry. Dark theme: light edges on dark. Dimension callouts in drafting style (extension lines + arrows + B612 labels, CSS2DRenderer is fine).
- **Layers:**
  - body = the part.
  - tol = max box translucent with redline edges, min box dashed.
  - land = PCB plane under the part, mfr pads in each mfr color (outline + faint fill), IPC pads dashed.
  - mfr = nominal wireframe outline per maker in its color.
- OrbitControls, damping, slow auto-rotate that stops on interaction. `prefers-reduced-motion` = no auto-rotate. Resize-aware (ResizeObserver). No console errors.

## UI (app.js / index.html / app.css)
Layout follows sketch A. Must cover:
1. **Header:** title + **search field** (prominent, `/` focuses it, placeholder "Search size, maker, type… e.g. 0805 yageo 50v"). As you type, recognized tokens show as chips. A dropdown lists matching sheets, grouped by dataset, each row showing size / metric / maker color dots. Planned ones are greyed "Phase II". Keyboard: ↑↓ Enter Esc. Enter opens the top hit. Voltage and maker chips also apply to the opened sheet (preselect voltage, restrict makers).
2. **RF-dial ruler** (see above): reflects and sets the size within the current dataset.
3. **View A** = 3D viewer + 4 lamp-key layer switches + "reset view".
4. **Detail B** = 2D SVG top-view land pattern at a true scale: each maker's recommended pads (in its color) + IPC-7351B computed pads (dashed) with IPC level A/B/C selector, plus a small table padX/padY/gap/Z per maker. Makers without land data are listed as "not published".
5. **Dimension schedule:** L/W/H rows with avg nominal / min of mins / max of maxes / spread, plus a "≤" marker when someMaxOnly. Red values = envelope.
6. **Tolerance zones chart** (SVG dumbbell): per dimension, per maker, a min–nom–max bar in the maker's color, with the red band over the selected makers' envelope. Load the `dataviz` skill before building it.
7. **Title block (controls):**
   - drawing no. (e.g. `SMD-MLCC-0805-50V`)
   - dataset/product name
   - **rated voltage select** (only when the dataset has a `voltage` param; the options are the sheet's `voltages`)
   - for MLCC, the available thickness classes per maker at that voltage (code + T)
   - **parts list** = maker toggles with color swatches (makers absent for the size shown struck-through: "no data")
   - units mm
   - data generated date
   - theme toggle
8. **Datasheet table:** maker, series, mfr size code, L/W/H nom ± tol, datasheet link (doc + rev + page), landSource link, verified badge / "unverified", notes expandable.
9. **Footer notes:** method (IPC-7351B formula, density level, F = 0.10, P = 0.05, RMS S tolerance), data caveats (e.g. Yageo/ASJ datasheets taken from distributor mirrors, Vishay/AVX MLCC thickness max-only, ASJ 1210 unverified, no AVX thick-film line, KOA makes no MLCC), Phase II teaser list from catalog planned datasets, GitHub link https://github.com/Rygohanis/SMD_Guide.
10. **URL state:** `#/<datasetId>/<size>?v=50&m=Yageo,Vishay&layers=body,tol` so views can be shared. Default = `#/res-thickfilm/0805`.
11. **Maker colors:** defined per theme as CSS vars `--mfr-koa`, `--mfr-vishay`, `--mfr-yageo`, `--mfr-avx`, `--mfr-asj`. Read them with getComputedStyle and pass them to the scene. They must be distinguishable in both themes.
12. **Responsive:** the title block stacks under the views below ~1000 px, and the page doesn't scroll sideways at 390 px.

## Done when
- `python -m http.server` from the repo root → `http://localhost:8000/` works for all 8 sheets (2 datasets × 4 sizes), both themes, all layers, voltage changes on MLCC, search, URL deep link
- No console errors; `node tests/core.test.mjs` still passes
