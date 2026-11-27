# SMD_Guide

**Compare SMD component sizes, tolerances and land patterns across manufacturers, in 3D.**

Live site: **https://rygohanis.github.io/SMD_Guide/**

Datasheets say "0805", but every manufacturer's 0805 is slightly different. SMD_Guide puts the published body dimensions (L, W, H with tolerances) and recommended pads from KOA, Vishay, Yageo, KYOCERA AVX, ASJ, Walsin and PDC side by side. It shows:

- the **typical part in 3D**: the average nominal across makers, with dimension callouts
- the **tolerance envelope**: the min of mins and max of maxes, which a footprint has to clear
- **land patterns**: each maker's recommended pads, plus IPC-7351B pads computed from the tolerances
- a **maker overlay**, to see how the outlines differ
- for MLCCs, **size + rated voltage → the possible thickness classes (H)**

Each of the four 3D layers can be switched on and off. Every value links to the datasheet it came from (document, revision, page) and carries a `verified` flag.

## Coverage

| Phase | Content |
|---|---|
| **I (now)** | Thick-film chip resistors and MLCCs (X7R) in 0603 · 0805 · 1206 · 1210 |
| II | 0402 · 1812 · 2010 · 2512 · thin film / anti-sulfur / current sense · 2010 low-ohm shunts (< 7 mΩ, Isabellenhütte / KOA pad designs) · Murata metal-frame MLCCs (PSA L-type / J-type) · SOT-23 and other packages · automated datasheet refresh |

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
data/SCHEMA.md             data format, including tolerance, source and land-pattern conventions
tests/core.test.mjs        node tests for the stats, IPC and search logic
design/                    design sketches and build spec
```

## Run locally

```bash
python -m http.server 8000     # then open http://localhost:8000/
node tests/core.test.mjs       # logic tests
```

## Data caveats

- Values are transcribed from manufacturer datasheets. Always check the current datasheet before you release a design.
- Some datasheets were read from distributor-hosted copies when the manufacturer's site didn't serve the PDF. Those are marked in the record notes.
- For Vishay VJ and KYOCERA AVX MLCCs, thickness is published as a **maximum only**, shown as "≤".
- IPC-7351B pads are **computed** with the published formula (Level A/B/C, F = 0.10 mm, P = 0.05 mm, RMS S tolerance). They are not copied from the IPC standard.

## Contributing data

Add or correct a record following [`data/SCHEMA.md`](data/SCHEMA.md). Include the datasheet URL, revision and page. Pull requests welcome.

## License

Code: [MIT](LICENSE). Data compilation (`data/`): [CC BY 4.0](data/LICENSE). Manufacturer names are used only to identify the source of each value. This project is not affiliated with any manufacturer.
