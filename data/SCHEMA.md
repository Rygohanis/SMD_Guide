# SMD_Guide data schema (v1)

All dimensions in **mm**. Every record cites its source so a future AI refresh job can re-check it.

## Tolerance object `Dim`
```json
{ "nom": 1.60, "plus": 0.10, "minus": 0.10 }
```
- `min = nom - minus`, `max = nom + plus`.
- If the datasheet gives min/max only, set `nom` to the midpoint and put the asymmetry into plus/minus.
- If the datasheet gives a single-sided value (e.g. "max 0.55"), set `nom` to that value, `plus: 0`, `minus: null`, and explain it in `notes`.

## Source object `Source`
```json
{ "url": "https://...pdf", "doc": "RK73B datasheet", "rev": "2024-03 / Rev.F", "page": 2, "retrieved": "2026-11-27" }
```

## Land pattern `Land` (manufacturer-recommended pads)
Normalize every manufacturer's drawing to this form (X = along component length L):
```json
{ "padX": 1.0, "padY": 0.9, "gap": 0.6, "notes": "reflow" }
```
- `padX` = pad length in L direction, `padY` = pad width (perpendicular), `gap` = inner edge-to-edge distance between pads.
- Derived: outer extent `Z = gap + 2*padX`, center-to-center `C = gap + padX`.
- If the mfr only gives reflow AND wave, store reflow in `land`, wave in `landWave`.

## Resistor record (`data/resistors.thickfilm.json` → `parts[]`)
```json
{
  "mfr": "KOA", "series": "RK73B", "size": "0603", "mfrSizeCode": "1J",
  "L": Dim, "W": Dim, "H": Dim,
  "a": Dim,           // top-side termination length (electrode on top face), optional
  "b": Dim,           // bottom-side termination length, optional
  "land": Land,       // optional, null if not given in the datasheet
  "source": Source, "landSource": Source,
  "verified": true,   // true only if the value was read from the cited PDF/page
  "notes": ""
}
```

## MLCC record (`data/mlcc.json` → `parts[]`)
```json
{
  "mfr": "Yageo", "series": "CC (X7R/NP0 general purpose)", "size": "0805", "mfrSizeCode": "0805",
  "L": Dim, "W": Dim,
  "BW": Dim,          // termination band width
  "thickness": [
    { "code": "C", "T": Dim, "voltages": [6.3, 10, 16, 25, 50], "dielectric": "X7R", "notes": "" }
  ],
  "land": Land, "landSource": Source,
  "source": Source, "verified": true, "notes": ""
}
```
- `thickness[].voltages` = the rated voltages (V) where that thickness code shows up in the mfr's X7R capacitance table for this size. This drives the "size + voltage → H" input in the UI. If you can't find the mapping, leave `voltages: []` and set a note.
- If L/W tolerances change with the thickness code (common for thick 0805/1206), put the override inside the thickness entry as `"L": Dim, "W": Dim`.

## Shunt record (`data/resistors.shunt.json` → `parts[]`, dataset `shunt-lowohm`, shape `shunt`)
Metal strip / metal plate current sense resistors. Like MLCC height depends on voltage, the **terminal length and the recommended pads depend on the resistance value**.
```json
{
  "mfr": "Vishay", "series": "WSLP2010", "size": "2010", "mfrSizeCode": "WSLP2010",
  "L": Dim, "W": Dim, "H": Dim,          // H = default height; a range may override it
  "ranges": [
    { "label": "1–6.9 mΩ", "rMin": 1, "rMax": 6.9,   // continuous range (mΩ, inclusive) …
      "b": Dim, "land": Land },
    { "label": "2–6 mΩ", "values": [2, 2.5, 3, 4, 5, 6],   // … or the maker's discrete value list (mΩ)
      "b": Dim, "H": Dim, "land": Land }
  ],
  "land": null, "source": Source, "landSource": Source, "verified": true, "notes": ""
}
```
- `b` = bottom terminal length as the maker draws it (Vishay T, KOA d, Isabellenhütte A). Shunts have no top electrode.
- The sheet's value list = every discrete value plus the catalog `params.resistance.values` inside continuous ranges.
- A record with no range at the selected value is shown as "not offered at X mΩ".

## File wrapper
```json
{ "schema": 1, "category": "resistor-thickfilm" | "resistor-shunt" | "mlcc", "generated": "2026-11-27", "parts": [ ... ] }
```

## MLCC metal lead frame record (`data/mlcc.metalframe.json` → `parts[]`)
Also called "metal frame", "metal terminal", "MegaCap" (TDK CKG), "Mega cap Stacked" (PDC FE), KEMET KPS, Murata KRM/KR3.
```json
{
  "mfr": "PDC", "series": "FE", "size": "1210", "mfrSizeCode": "1A",
  "leadType": "L",          // "L" = feet bend outward, "J" = leads fold under the body, "S" straight, other codes as printed
  "chips": 1,               // number of stacked ceramic chips (1, 2, ...)
  "L": Dim,                 // overall length INCLUDING leads, as the datasheet defines it (state the definition in notes)
  "W": Dim,                 // overall width
  "T": Dim,                 // overall height incl. frame/standoff (or the thickness classes below)
  "E": Dim,                 // lead foot / terminal land length
  "leadThickness": Dim,     // metal frame sheet thickness, if given
  "standoff": Dim,          // gap PCB → ceramic body, if given
  "thickness": [ { "code": "", "T": Dim, "voltages": [], "chips": 1, "notes": "" } ],   // when T depends on voltage/cap/stack
  "land": Land, "landSource": Source,
  "source": Source, "verified": true, "notes": ""
}
```
- `size` = the EIA case code the maker uses for the part (e.g. 1210, 1812, 2220, 2225). If the maker uses only metric codes, convert and note the original.
- If the drawing has dimensions not listed here, add them under `extra: { "<label as printed>": Dim }` and describe them in `notes`.
