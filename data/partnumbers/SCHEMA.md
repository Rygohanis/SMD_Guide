# Part-number pattern schema (v1)

One JSON file per manufacturer series: `data/partnumbers/<mfr>-<series>.json` (lowercase, e.g. `yageo-rc.json`, `kyocera-avx-x7r.json`).
Goal: a **part number engine** that (a) **generates** a valid ordering code from parameters and (b) **decodes** a pasted part number into its parameters. A wrong code is worse than none. Only encode what the datasheet's "ordering information / part number system" section actually states.

```jsonc
{
  "schema": 1,
  "mfr": "Yageo", "series": "RC", "datasetId": "res-thickfilm",   // or "mlcc"
  "example": "RC0805FR-0710KL",                                     // copied verbatim from the datasheet
  "examples": ["RC0603JR-07100KL"],                                 // more verbatim examples, if given

  // Ordered segments. Concatenating each segment's code (plus literals) gives the part number.
  "segments": [
    { "id": "prefix",  "type": "literal", "code": "RC" },
    { "id": "size",    "type": "enum", "label": "Size", "length": 4,
      "options": [ { "code": "0805", "value": "0805", "label": "0805 / 2012M" } ] },
    { "id": "tol",     "type": "enum", "label": "Tolerance",
      "options": [ { "code": "F", "value": "1%", "label": "±1 %" }, { "code": "J", "value": "5%", "label": "±5 %" } ] },
    { "id": "sep",     "type": "literal", "code": "-" },
    { "id": "value",   "type": "value", "label": "Resistance", "unit": "ohm",
      "encoding": "r-notation",      // see encodings below
      "length": null,                // fixed length if any (e.g. 3 for EIA 3-digit), else null
      "notes": "" },
    { "id": "jumper",  "type": "enum", "optional": true, "options": [ ... ] }
  ],

  // Validity rules the engine must enforce. Use simple, explicit forms.
  "constraints": [
    { "if": { "size": "0402" }, "then": { "power": ["1/16W"] } },
    { "if": { "tol": "F" }, "then": { "value.series": ["E24", "E96"] } },
    { "if": { "size": "0805", "tol": "F" }, "then": { "value.min": 1, "value.max": 10000000 } },
    { "text": "Free-text rule that can't be expressed as above (kept for humans + future AI)" }
  ],

  // Fields that don't appear in the part number but matter (e.g. MLCC thickness is NOT in Yageo PN).
  "notInPartNumber": ["thickness"],

  "source": { "url": "", "doc": "", "rev": "", "page": 0, "retrieved": "2026-11-27" },
  "verified": true,         // true only if read from the cited ordering-information page
  "notes": ""
}
```

## Value encodings (`segments[].encoding`)
| encoding | meaning | examples |
|---|---|---|
| `r-notation` | Digits with R/K/M as the decimal point | `10K` = 10 kΩ, `4K7` = 4.7 kΩ, `1R` = 1 Ω, `0R` = jumper |
| `eia-3` | 2 significant digits + multiplier, R = decimal point | `103` = 10 kΩ, `4R7` = 4.7 Ω |
| `eia-4` | 3 significant digits + multiplier, R = decimal point | `1002` = 10.0 kΩ, `49R9` |
| `pf-3` | Capacitance in pF: 2 significant digits + number of zeros, R = decimal point | `104` = 100 nF, `1R5` = 1.5 pF |
| `rl-notation` | Low-ohm shunts: R = decimal point in Ω, L = decimal point in mΩ, leading 0 dropped. `milliBelow` (Ω) on the segment: values below it use L (Vishay 0.01, KOA 0.1); without it R only. `length` pads with trailing zeros | `2L000` = 2 mΩ, `R0100` = 10 mΩ, `L500` = 0.5 mΩ, `R002` = 2 mΩ |
| `custom` | Anything else. Describe it exactly in `notes` and add `examples` | |

If an encoding depends on another segment (e.g. 3-digit for ±5 %, 4-digit for ±1 %), express that with a `constraints` entry: `{ "if": {"tol": "J"}, "then": {"value.encoding": "eia-3"} }`.
