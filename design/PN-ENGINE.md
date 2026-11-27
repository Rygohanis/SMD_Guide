# WP10: Part number engine

Generate a part number from parameters, or decode a pasted one, and open the matching sheet with the exact H where the part number fixes it.
Inputs are `data/partnumbers/*.json`, following `data/partnumbers/SCHEMA.md`. The files vary slightly. The engine must absorb the differences listed below and must never "fix" data files.

## Module `js/pn.js` (ES module, no DOM; runs in the browser and in Node like core.js)

```js
export async function loadPatterns(base = './data/')   // reads data/partnumbers/index.json, then each file → Pattern[]
export function decode(input, patterns, data?)        // → Candidate[] (best first), [] if nothing matches
export function encode(pattern, values)               // → { pn, errors[], warnings[] }
export function describe(candidate, data)             // → { datasetId, size, voltage, leadType, chips, mfr, thickness:{code,T}|null, valueText, hash }
export function valueToCode(encoding, number)         // ohms or pF → code; null if not encodable
export function codeToValue(encoding, code)           // → number (ohms / pF) or null
```

### Normalization (on load)
- **mfr → catalog id.** Use `data/catalog.json` `manufacturers` (id, name, aliases) case-insensitively, with prefix match. Examples: "KOA Speer" → KOA, "Knowles (Syfer)" → Knowles, "KYOCERA AVX" stays.
- **datasetId aliases:** `mlcc-metalframe` → `mlcc-metal-frame`.
- **Example strings:** strip spaces, dashes stay significant. The KOA example `RK73B 2B T TD 102 J` is written without spaces in real part numbers: `RK73B2BTTD102J`.
- `id` = file basename. Keep `source` and `verified`. Read `exampleIsVerbatim`, if present, into `example.verbatim` (default: unknown).

### decode(input)
- Normalize: uppercase, trim, remove spaces. Keep `-`. Also try a variant with `-` removed.
- For each pattern, run a **backtracking parse** over `segments` in order:
  - `literal`: must match `code` exactly. `optional` may be skipped.
  - `enum`: try option codes **longest first**, honouring `length` when given. `optional` may be skipped.
  - `value`: the token is matched by encoding:
    - `pf-3`: `\d{3}` or `\dR\d` or `R\d\d`
    - `eia-3`: same shape as `pf-3`
    - `eia-4`: `\d{4}` or `\d{2}R\d` / `\dR\d{2}` / `R\d{3}`
    - `r-notation`: `\d+[RKM]\d*`, or `0R`
    - `custom`: exactly `length` chars if given; otherwise any `[0-9A-Z]{2,6}`. Use the pattern's examples and notes to recognise the value if possible: try r-notation, then eia-4. Otherwise keep it raw.
  - Success = the whole string is consumed.
- Candidate = `{ patternId, mfr, series, datasetId, segments:[{id, code, value, label}], value:{code, number, unit, text} | null, score, warnings[] }`. Score = number of enum/literal chars matched, minus a penalty for raw custom tokens.
- Run the constraints (below) on the decoded values and put violations in `warnings`. A decode with violations is still returned, but ranked lower.
- Return all candidates sorted by score. When 2+ series match equally, return them all, so the UI can show "ambiguous".

### encode(pattern, values)
- `values` = `{ segId: code }` plus `value` given as a number (Ω or pF) or a code string.
- Build the string in segment order. Missing required segment → error. Code not in options → error.
- Apply constraints:
  - `{if:{seg:code,…}, then:{…}}`. Known `then` keys: `value.min` / `value.max` (pattern unit; if `unit` is given in the constraint, convert pF/nF/µF and Ω), `value.series` (E6/E12/E24/E48/E96/E192: check the mantissa is in the series), `value.encoding` (switch the encoding for this case), `<segId>: [allowed codes]`, `thickness*` (informational, attach to the result).
  - Unknown keys and `{text}` rules → `warnings` (informational). Never block on them.
- The result must re-decode to the same values (round-trip).

### describe(candidate, data)
Map to the site:
- `datasetId` from the pattern.
- `size` = the size option's `value` normalized to an imperial EIA code (Murata `21` → `0805`, Samsung `21` → `0805`, Walsin `1206`, PDC FE `H` → `2220`). Read the option `label` / `value`, which hold e.g. "0805 / 2012M".
- `voltage` from the voltage segment's option `value` (numeric V).
- `leadType` / `chips` for lead-frame patterns.
- `thickness`: when the part number has a thickness segment (Murata, Samsung, PDC FN, TDK, PDC FE), look up `T` in that maker's record for the size in `mlcc.json` / `mlcc.metalframe.json` (thickness `code` match) → exact H. If there is no match, return null plus a warning.
- `hash` = site route, e.g. `#/mlcc/0805?v=50&m=Murata&t=B`. The UI highlights thickness class `t`.

## Tests `tests/pn-engine.test.mjs`
1. **Every** `example` / `examples` string in every file: `decode` returns its pattern among the candidates. `encode(pattern, decoded values)` gives back exactly the same string (after the normalization above).
2. Known decodes, asserted field by field:
   - `GRM21BR71E105KA99L` → Murata, 0805, X7R, 25 V, 1 µF, ±10 %, thickness B → T from mlcc.json
   - `CL10A106MQ8NNNC` → Samsung, 0603, 10 µF, ±20 %
   - `RC0805FR-0710KL` → Yageo, 0805, 10 kΩ, ±1 %
   - `08055C104KAT2A` → KYOCERA AVX, 0805, 50 V, X7R, 100 nF, ±10 %
   - `CRCW0603562RFKEA` → Vishay, 0603, 562 Ω, ±1 %
   - `FE2HX106K500LFKM` → PDC FE, 2220, 2 chips, X7R, 10 µF, 50 V, K-type lead (L in 13th pos = packaging)
3. `encode` rejects: a value above the constraint max (pick one real constraint), a size code not in the options, a missing required segment.
4. `valueToCode` / `codeToValue` round-trip: pf-3 (`104` ↔ 100000 pF, `1R5` ↔ 1.5 pF), eia-3 (`103` ↔ 10 kΩ, `4R7`), eia-4 (`1002` ↔ 10 kΩ, `49R9`), r-notation (`4K7`, `10K`, `1R`, `0R`).
5. Garbage (`HELLO123`, `0805`) → `[]`, or only low-score candidates with warnings; never a confident wrong decode.

`data/partnumbers/index.json` = `{ "files": [...] }`. Generate it with `node scripts/build-pn-index.mjs`; the test fails if it is stale.

## UI (user decision 2026-11-27: "in search + on each sheet")

### 1. Decode in the existing search box
- When the input looks like a part number (≥ 8 chars, letters and digits, no space-separated tokens), run `decode` alongside the normal search.
- Show the decoded candidates at the top of the dropdown in a "PART NUMBER" group: maker marker + "Murata GRM", then the line `0805 · X7R · 25 V · 1 µF · ±10 %`, then `T = 1.25 ±0.10 (class B)` when describe() found the thickness.
- Ambiguous (2+ equal scores): show all, labelled "ambiguous". Warnings get a small ⚠ with a tooltip.
- Enter or click → navigate to `describe().hash`: sheet + maker filter + voltage + highlighted thickness class (`t=`). In the sheet, mark the decoded maker row and the thickness chip as "from part number".
- No match → nothing extra (normal search still works).

### 2. "Part number" panel on every sheet
Section under the Dimension schedule, or in the title block on wide screens:
- **Maker / series select:** only patterns whose datasetId = current sheet and whose maker is in the sheet. Default = first selected maker.
- **Segment controls in pattern order.**
  - Size: pre-filled from the sheet and locked; show the code that will be used, e.g. `21`.
  - Voltage: pre-filled from the sheet's voltage when that voltage exists in the options.
  - Leaded sheets: lead type and chips pre-filled from the sheet.
  - Enum → select with "code · label".
  - Value → text input accepting engineering notation (`100n`, `0.1u`, `4k7`, `10k`, `1R5`, `100p`, `1µ`), shown as the encoded code next to it.
  - Literal → shown as fixed text.
- **Live output:** the part number in large B612 mono, with a copy button. Under it, the **segment breakdown**: coloured blocks per segment (code over label), like a datasheet ordering-code diagram.
- **Status line:** ✓ valid / ✗ errors (red) / ⚠ warnings (amber, e.g. text constraints). For thickness, show "T for this part = …" from describe().
- **Trust badge per pattern:** "Pattern from <doc> p.<page>" (link). If the example wasn't printed verbatim: "constructed pattern; confirm with the distributor" (until the WP11 cross-check exists).
- Panel state goes in the URL hash: `&pn=<code>` re-decodes on load.
- Must work in both themes and at 390 px.
