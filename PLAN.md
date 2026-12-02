# SMD_Guide: plan

Public reference site that compares SMD component body sizes, tolerances and land patterns across manufacturers.
Repo: https://github.com/Rygohanis/SMD_Guide → GitHub Pages: https://rygohanis.github.io/SMD_Guide/

## Decisions (interview 2026-11-27)
| Topic | Decision |
|---|---|
| Stack | Static HTML + ES modules + Three.js (CDN), JSON data, no build step |
| 3D layers (each toggleable) | Body + terminations · Tolerance envelope (min/max) · PCB land pattern (mfr vs IPC-7351B) · Mfr overlay compare |
| Visual style | Design agent proposes 3 directions → user picks |
| Manufacturers | KOA, Vishay, Yageo, KYOCERA AVX, ASJ |
| Resistors | Thick film first; thin film, anti-sulfur and current sense later |
| MLCC height | User inputs **size + rated voltage** → possible thickness classes (H) |
| Sourcing | Per-record datasheet citation + `verified` flag; schema built for a later AI refresh job |
| Phase I sizes | 0603, 0805, 1206, 1210 (EIA reference strip shows 0402 → 2512) |
| Storage | **JSON first** (`data/*.json` is the source of truth: git-diffable, AI refresh changes reviewable as PRs). SQLite is a Phase II option: (a) a working/history DB for the AI refresh job that exports to JSON, (b) a `smd_guide.sqlite` download built from the JSON by a GitHub Action |

## Work packages

```mermaid
flowchart LR
  subgraph P1["Phase I: today"]
    WP0[WP0 Repo + schema ✅] --> WP2[WP2 Resistor data<br/>agent]
    WP0 --> WP3[WP3 MLCC data<br/>+ V→H map · agent]
    WP0 --> WP1[WP1 EIA reference ✅]
    WPD[WP4 Design directions<br/>agent] --> PICK{User picks<br/>direction}
    PICK --> WP5[WP5 3D engine<br/>body · envelope · pads · overlay]
    PICK --> WP6[WP6 UI shell<br/>selectors · table · range chart]
    WP2 --> WP7[WP7 Stats<br/>avg nom · min/max]
    WP3 --> WP7
    WP5 --> WP8[WP8 Review + publish<br/>GitHub Pages]
    WP6 --> WP8
    WP7 --> WP8
  end
  subgraph P2["Phase II"]
    Q1[01005 → 2512 chip sizes ✅]
    Q2[Shunts 2010/2512 ✅<br/>R value → pads]
    Q3[Murata metal-frame caps<br/>L-type / J-type leads]
    Q4[Thin film · anti-sulfur · current sense]
    Q5[AI datasheet refresh job]
    Q6[SQLite: refresh history DB<br/>+ .sqlite download]
  end
  WP8 --> P2
```

| WP | What | Owner | Done when |
|---|---|---|---|
| WP0 | git repo, remote, `data/SCHEMA.md` | main | ✅ |
| WP1 | `data/eia-sizes.json` reference 0402–2512 | main | ✅ |
| WP2 | `data/resistors.thickfilm.json`: 5 mfrs × 4 sizes, L/W/H/a/b/land + citations | research agent | JSON valid, every cell verified/unverified/missing |
| WP3 | `data/mlcc.json`: L/W/BW, thickness codes, voltage→thickness map, land | research agent | same |
| WP4 | 3 UI directions in `design/sketches/` | design agent | user picks one |
| WP5 | `js/scene.js`: Three.js resistor + MLCC models, dimension callouts, min/max envelope, pads (mfr + IPC-7351B computed), mfr outline overlay, layer toggles | coder | all 4 layers toggle, 4 sizes render |
| WP6 | `index.html` + `css/` + `js/ui.js`: category, size, voltage, mfr toggles, data table, dumbbell range chart, sources | coder | works on desktop + mobile |
| WP7 | `js/stats.js`: avg nominal, min-of-mins, max-of-maxes per L/W/H | coder | numbers match data by hand check |
| WP8 | reviewer pass, README, LICENSE, `.nojekyll`, push, enable Pages | main | public URL loads |
| WP8b | UI round 2: light default + dark option (saved in localStorage), ruler/tuner zoom + pan, 3D preset views (Top/Bottom/Front/Side/Iso), extra datasheet dims (a/b electrodes, BW, pads) in table + 3D callout | coder | user OK on preview |
| WP9 | Part-number patterns: `data/partnumbers/*.json` (schema in `data/partnumbers/SCHEMA.md`) + `docs/PART-NUMBERS.md`, self-check rebuilds datasheet examples | research agents | self-checks pass |
| WP11 | **Distributor cross-check** (Mouser Search API + DigiKey Product Info v4): `scripts/crosscheck.mjs` runs locally (`.env`) or as a scheduled GitHub Action (repo secrets). Checks engine-generated PNs exist, lifecycle, latest datasheet URL, DigiKey size/thickness vs our L/W/H → `data/crosscheck.json` (flags + dates only, no republished distributor data). Keys NEVER in the public site. Needs: user creates keys | coder | every sheet has a cross-check status. **Built + tested offline (fixtures); live run waits for the keys; API response shapes unconfirmed** |
| WP10 | **Part number engine**: pick parameters → valid ordering code (with constraint checks); paste a part number → decoded parameters → opens the matching sheet (size + voltage → thickness class) | coder | round-trips all datasheet examples |

## IPC-7351B land pattern (computed, Level B "nominal")
Rectangular chip ≥ 0603: toe J_T = 0.35, heel J_H = 0.00, side J_S = 0.00 mm. Fabrication F and placement P tolerances are stated on the page.
Z = L_min + 2J_T + √(C_L² + F² + P²), G = S_max − 2J_H − √(C_S² + F² + P²), X = W_min + 2J_S + √(C_W² + F² + P²).

## Status (2026-11-27)
WP0–WP9 done and live at https://rygohanis.github.io/SMD_Guide/. Since then:
- Makers: + Walsin, PDC (PSA group), and catalog/colors/markers for Murata, Samsung, Knowles, TDK, KEMET.
- **MLCC metal lead frame** ("MegaCap") option under MLCC: PDC FE, Murata KRM/KR3, TDK CKG, KEMET KPS, Knowles Syfer leaded; L-type / J-type / tab, 1–2 stacked chips, E lead foot. The 3D shape is `mlcc-leaded`.
- Chip MLCC: + Murata GRM, Samsung CL, Knowles Syfer X7R (0603–1210). Murata data is from the C02E catalog (Dec 2016) + per-part sheets: refresh to a current Murata source. Murata 1210 unverified. Samsung/Knowles publish no land pattern.
- **WP10 part number engine DONE**: `js/pn.js` (decode/encode/describe), search decode + per-sheet builder panel, 282 tests. Known: the KEMET KPS datasheet contradicts itself (chart label C1210C224K5R2C vs the 2-chip = M-only ordering rule; the engine follows the rule).
- **WP11 distributor cross-check built, tested offline**: `scripts/crosscheck.mjs` (Mouser + DigiKey, `.env` or repo secrets), `tests/crosscheck.test.mjs` with synthetic fixtures, weekly `.github/workflows/crosscheck.yml`, and a "Distributor check" column in each sheet's table ("not checked yet" until `data/crosscheck.json` exists). The Mouser/DigiKey response field names come from public docs and are NOT confirmed: re-check them on the first live run (raw responses go to `.cache/crosscheck/`).
- WP11 principle: **datasheet = master**. Distributors give an existence/lifecycle check and discrepancy hints only; they never change `data/*.json`. Dimension results are `agrees | differs | n/a | known-distributor-error`, kept in `data/crosscheck.json` and the Action PR body (maintainer checklist), not on the public sheet. Confirmed distributor mistakes go in the hand-maintained `distributorErrata` list (preserved by the merge). A different distributor datasheet URL is a hint to check for a newer revision, never a replacement for our citation.
- **Bigger sizes (2026-12-01)**: resistors 1218 (Vishay, Yageo), 2010 + 2512 (KOA, Vishay, Yageo, ASJ unverified); chip MLCC 1812 (Vishay, Yageo, AVX KGM, PDC, Walsin, Murata unverified, Knowles), 2220 (Vishay, Yageo, AVX, PDC, Murata, Knowles), plus 1808 (Vishay, Knowles), 1825 + 2225 (Vishay, AVX, PDC, Knowles). Sheets, ruler and search are data-driven (sizes sorted by EIA order); `PHASE1_SIZES` removed.
  - Not offered in the cited series: Walsin WR resistors stop at 1210 (a separate WR18X/WR20X/WR25X power sheet exists: add only if wanted). Walsin GP MLCC stops at 1812. Samsung CL Standard has no X7R lineup at 1812/2220 (only dimension/thickness-code rows), so nothing added.
- **Small sizes (2026-12-01)**: resistors 0402 (KOA, Vishay, Yageo, ASJ, Walsin), 0201 (KOA, Yageo); chip MLCC 0402 (all 8 makers), 0201 (Yageo, AVX, PDC, Walsin, Murata, Samsung), 01005 (AVX KGM, Samsung). EIA reference + 01005/0201; metric codes 0402/0603 collide with imperial, so a bare code is imperial and `0402m`/`0603m`/`0.4x0.2` is metric.
- **PN engine complete for every series on the site**: + `walsin-wr.json` (WR04–WR10), + `kyocera-avx-kgm.json` (all 11 KGM sizes; resolves the KGM-dimensions vs classic-X7R-PN mismatch; the classic scheme stays as a second AVX pattern). Murata GRM/Samsung CL/Knowles/KOA/Yageo RC extended to the small sizes. 332 engine tests + one self-check per pattern family.
- **Community input (bot-safe)**: GitHub issue forms only (suggest manufacturer, data correction with required datasheet URL + page, improvement); blank issues off; no backend, no form service, no Action reads issue text. Per-sheet "Report a correction" link prefills the sheet id. CONTRIBUTING.md (moderation levers) + SECURITY.md. The labels `suggestion:manufacturer`, `data:correction`, `improvement` must exist in the repo.
- Mouser/DigiKey stay a placeholder: the column is hidden until `data/crosscheck.json` has items.
- **Shunts (2026-12-02)**: new dataset `shunt-lowohm` (`data/resistors.shunt.json`, shape `shunt`, variant of the resistor switch). Each record has `ranges[]` keyed by resistance (mΩ): terminal length b, H override and the maker pad per range. The sheet has a resistance selector (`r=` in the URL) like the MLCC voltage. 2010: Vishay WSLP2010, KOA TLR2HW, Isabellenhütte FMP. 2512: Vishay WSLP2512, KOA TLR3AP + TLR3APS. PN patterns `vishay-wslp`, `koa-tlr`, `isabellenhuette-fmp` with the new `rl-notation` value encoding; a decoded PN opens the sheet at its value. Isabellenhütte FMP 2022 drawing table is a low-res image: tolerances read from it and confirmed against the 2019 issue text. Not yet: an Isabellenhütte 2512 series, KOA TLR 1206 sheets (2BW/2BP are in the PN pattern only), WSLP 0603-1206.

Next (when wanted): create the Mouser and DigiKey keys, do the first live run (it confirms the constructed example part numbers), commit the real `data/crosscheck.json`.

### Metal lead frame data limits
- PDC FE thickness (Table I, 1.45–13.55 mm) isn't mapped to size/stack/voltage, so H is unknown and excluded from stats.
- L definition: only Knowles states "L including leads". Others were read from drawings. 3D assumptions: J feet inside L; L-type feet extend beyond L by E; tab foot length is indicative.
- KEMET L-lead stacks (KPS-MCC/MCL) are not covered. Murata KRM44/KRM55 1-chip specs weren't downloadable. Samsung has no metal-frame line.

## Known data items to resolve
- KYOCERA AVX KGM PN: the datasheet prints the How-To-Order template only as separate fields; KGM05AR71E101KH / KGM05CR71H104KH / KGM15AR71A124KT appear only in a distributor-appended list (kept as constructed examples). "J*" tolerance asterisk is unexplained. Capacitance limits per size are not encoded.
- Resistor 01005 exists in the KOA (1F) and Yageo (RC0100) datasheets: not added yet. Murata GRM 01005 X7R not found.
- Murata 0402/0201 voltage lists = ratings for which a current Reference Sheet was found (200/250 V 0402 sheets returned 403); not a guaranteed complete lineup.
- Samsung 0201 dimension table also prints T 0.30±0.05/±0.09 and 0.50±0.05 rows with no thickness code: not mapped. Samsung Dec 2025 catalog has no dimension table or lineup (web links only); Jan 2024 stays the source.
- PDC FN pattern lists size code 02 (01005) from the Mar-2020 catalog, but sheet -15 has no 02.
- Walsin WR 0402 reel codes A/D/H (15k/20k/50k) contradict the sheet's own 0402 quantities (10k/20k/70k): quantities not encoded.
- Several PN examples are constructed from templates, not printed (Vishay VJ, Yageo CC, AVX `08055C104KAT2A`, KOA no-space form). WP11 distributor check must confirm them.
- ASJ CR 2010 (CR50) / 2512 (CR63): from an old undated datasheet whose rows say "Consult Factory"; dropped from the current one. verified:false, no land.
- KOA 2010 land: Appendix B prints the row "W2H/2H" with A 3.3/3.5 and B 6.1/6.3. We took the first value as W2H (by label order). Confirm with KOA.
- Murata: catalogs are discontinued. Current source = per-part Reference Sheets on pim.murata.com (`.../<PN>-<rev>-EN_PDF_CERAMICCAPACITORSMD`, land Table 2 on sheet p.30). Use it to refresh the 0603–1210 records (C02E 2016). GRM 1812/2220 X7R are only the 250 V–1 kV line in the catalog, which lists "only a portion of the lineup". GRM43 1812 is verified:false (C02E values, no current GRM43 sheet read). No thickness constraint for sizes 43/55 in the PN pattern, so real parts aren't rejected.
- PDC FN: the existing records cite sheet FN-000-001-21 (2023/04/07), but the cited szlcsc URL now serves FN-000-001-15 (2019/11/12). The 1206/1210 values match -15. The new 1812–2225 records cite -15. Find a -21 copy or re-cite.
- Yageo UPY-GPHC: 1812 JB width tolerance is ±0.2 in Table 1 (p.3) but ±0.3 in Table 7 (p.9). We use Table 1.
- ASJ CR: 3- vs 4-digit value code for E24 at ±1 % is unclear. ASJ 1210 resistor dims are unverified (dropped from the current datasheet).

## Open questions for Phase II
- "PSA L-type / J-type" = **Passive System Alliance (PSA)**, the **Walsin Technology group** alliance (confirmed by the user 2026-11-27). Member PDC (Prosperity Dielectrics) is "Specialty and Material BG in PSA Group".
  - Source: PDC MLCC catalog (Mar 2020), https://www.pdc.com.tw/storage/architecture/product~~19/product~~106/mlcc_catalog.pdf. **FE series "Mega cap Stacked Capacitors"**, catalog p.28 (PDF p.30); capacitance ranges on p.29 (PDF p.31).
  - PN: `FE 2H X 106 K 500 L F K M` = family FE · chip count (1/2) + size code (A 1210, C 1812, G 1825, H 2220, I 2225) · dielectric N C0G / X X7R · cap pf-3 · tol J/K/M · voltage 3-digit (500 = 50 V … 102 = 1000 V) · packaging B/T/L · thickness ref (Table I) · lead **L = L-type, J = J-type, K = K-type, B = B-type, S = straight** · M = automotive.
  - Dims: L/W per size (1210: 3.50±0.40 × 2.50±0.40 … 2225: 6.00±0.50 × 6.30±0.50). Lead foot **E = 1.70±0.15** for all sizes. T comes from the thickness reference table (Table I, still to locate).
  - The 3D shape `mlcc-leaded` needs these params: L, W, T, E, lead type (L/J), chip count (1/2 stacked).
  - The catalog is from 2020, so check for a newer PDC/Walsin revision. PDC and Walsin (MT series) are also candidates as extra **standard chip MLCC makers** for 0402–1210.
- Shunt data: started with Isabellenhütte FMP (2010) and KOA TLR. Open: Isabellenhütte 2512 (FMS?) and other series (SMx/PMx/BVx), KOA PSL, 1206 shunts.
