# SMD_Guide

**Compare SMD component sizes, tolerances and land patterns across manufacturers, in 3D.**

Live site: **https://rygohanis.github.io/SMD_Guide/**

Datasheets say "0805", but every manufacturer's 0805 is slightly different. SMD_Guide puts the published body dimensions (L, W, H with tolerances) and recommended pads from 13 manufacturers (KOA, Vishay, Yageo, KYOCERA AVX, ASJ, Walsin, PDC, Murata, Samsung, Knowles, TDK, KEMET, Isabellenhütte) side by side. It shows:

- the **typical part in 3D**: the average nominal across makers, with dimension callouts
- the **tolerance envelope**: the min of mins and max of maxes, which a footprint has to clear
- **land patterns**: each maker's recommended pads, plus IPC-7351B pads computed from the tolerances
- a **maker overlay**, to see how the outlines differ
- for MLCCs, **size + rated voltage → the possible thickness classes (H)**
- **current sense shunts**: size + **resistance value → terminal length and the maker's recommended pads** (Vishay WSLP, KOA TLR, Isabellenhütte FMP; 2010 and 2512)
- **metal lead frame MLCCs** ("MegaCap"): L-type / J-type / tab leads, 1–2 stacked chips
- a **part number engine**: paste an ordering code into the search box to decode it and open its sheet (with the exact thickness where the code fixes it), or build a valid ordering code from parameters on any sheet. It covers 22 series, and every datasheet example round-trips in the tests.

Each of the 3D layers can be switched on and off, and the classic views (iso, top, bottom, front, side) are one click away. Every value links to the datasheet it came from (document, revision, page) and carries a `verified` flag.

## Coverage

| Phase | Content |
|---|---|
| **I (now)** | Thick-film chip resistors 0201 → 2512 (incl. 1218, 2010); chip MLCCs (X7R) 01005 → 2225 (incl. 1808, 1812, 1825, 2220); metal lead frame MLCCs 1206–2225; part number engine for every series on the site |
| placeholder | Mouser / DigiKey listing + lifecycle check (built, waiting for API keys; hidden on the site until it has data) |
| I (shunts) | Metal strip / metal plate shunts 2010 (Vishay WSLP2010, KOA TLR2HW, Isabellenhütte FMP) and 2512 (Vishay WSLP2512, KOA TLR3AP / TLR3APS), 0.5–30 mΩ, pads per value range |
| II | thin film / anti-sulfur · more shunt series (e.g. Isabellenhütte 2512, KOA PSL) · SOT-23 and other packages · automated datasheet refresh |

```mermaid
flowchart LR
  DS[(Manufacturer<br/>datasheets)] -->|research, cited| J[data/*.json]
  J --> C[js/core.js<br/>stats · IPC-7351B · search]
  C --> UI[js/app.js<br/>search · schedule · charts]
  C --> S[js/scene.js<br/>Three.js viewer]
  UI --> P[GitHub Pages]
  S --> P
  R[AI refresh job<br/>Phase II] -.->|PR with diffs| J
```

## Repository layout

```
index.html, css/, js/      static site (no build step, Three.js from CDN)
data/catalog.json          index of datasets, manufacturers, planned Phase II types
data/eia-sizes.json        EIA size reference 0402 → 2512
data/resistors.thickfilm.json, data/mlcc.json   datasheet values
data/resistors.shunt.json  shunts: value ranges → terminal length b, H, pads
data/SCHEMA.md             data format, including tolerance, source and land-pattern conventions
tests/core.test.mjs        node tests for the stats, IPC and search logic
design/                    design sketches and build spec
```

## Run locally

```bash
python -m http.server 8000     # then open http://localhost:8000/
node tests/core.test.mjs       # logic tests
node tests/pn-engine.test.mjs  # part number engine (decode/encode round-trips)
node tests/crosscheck.test.mjs # distributor cross-check (offline, fixtures)
```

## Distributor cross-check

`scripts/crosscheck.mjs` asks Mouser and DigiKey whether our example part numbers exist (lifecycle, datasheet URL, and for DigiKey size/thickness against our L/W/H) and writes `data/crosscheck.json`: flags and dates only, no prices or stock. The sheets show the result per maker, or "not checked yet".

```bash
cp .env.example .env                      # then fill in MOUSER_API_KEY, DIGIKEY_CLIENT_ID, DIGIKEY_CLIENT_SECRET (.env is gitignored)
node scripts/crosscheck.mjs --dry-run     # list the part numbers, no network
node scripts/crosscheck.mjs               # live run; --only mouser|digikey, --pattern <id>, --max N (default 200)
```

Without keys the script prints which are missing and exits 0 without touching the file. A provider that did not run keeps its previous results. Environment variables win over `.env`.
For the weekly GitHub Action (`.github/workflows/crosscheck.yml`), add the three values as repository secrets (Settings, Secrets and variables, Actions) with the same names. It opens a pull request with the updated `data/crosscheck.json`.
**Principle: the manufacturer datasheet is the master.** Distributor listings often contain wrong dimensions or dielectrics. The check never changes `data/*.json`. Distributors are used for a listing and lifecycle check plus discrepancy hints only. The public sheets show listing, lifecycle and date, never distributor dimensions. A DigiKey dimension that `differs` from our datasheet value is only a review hint for the maintainer (listed in the PR body): re-read the datasheet, and if it confirms ours, add an entry `{ pn, provider, field, distributorValue, note, confirmedAgainst, date }` to `distributorErrata` in `data/crosscheck.json`. That list is kept across runs and the case becomes `known-distributor-error`. A different distributor datasheet URL is only a hint to look for a newer revision.
The API response shapes are taken from the public docs and are unconfirmed until the first live run.

## Data caveats

- Values are transcribed from manufacturer datasheets. Always check the current datasheet before you release a design.
- Some datasheets were read from distributor-hosted copies when the manufacturer's site didn't serve the PDF. Those are marked in the record notes.
- For Vishay VJ and KYOCERA AVX MLCCs, thickness is published as a **maximum only**, shown as "≤".
- IPC-7351B pads are **computed** with the published formula (Level A/B/C, F = 0.10 mm, P = 0.05 mm, RMS S tolerance). They are not copied from the IPC standard.

## Contributing data

Add or correct a record following [`data/SCHEMA.md`](data/SCHEMA.md). Include the datasheet URL, revision and page. Pull requests welcome.

## License

Code: [MIT](LICENSE). Data compilation (`data/`): [CC BY 4.0](data/LICENSE). Manufacturer names are used only to identify the source of each value. This project is not affiliated with any manufacturer.
