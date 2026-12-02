
## Thick-film chip resistors

Source files: `data/partnumbers/{koa-rk73b,vishay-crcw,yageo-rc,asj-cr}.json`. Self-check: `node tests/pn-selfcheck-res.mjs`.

### KOA Speer RK73B (0402-2512)

Source: https://www.koaspeer.com/pdfs/RK73B.pdf (ordering information, catalog p.21; ratings p.22). RK73H is not on this page. The datasheet prints segments space-separated; the orderable string is the concatenation.

| # | Segment | Codes |
|---|---|---|
| 1 | Type | `RK73B` |
| 2 | Size | `1E` 0402, `1J` 0603, `2A` 0805, `2B` 1206, `2E` 1210, `2H`/`W2H` 2010, `3A`/`W3A`/`W3A2` 2512 |
| 3 | Characteristics | omitted = standard, `A` = heat shock resistance (only `T` termination) |
| 4 | Termination | `T` Sn (standard), `G` Au (1E/1J/2A only), `L` Sn/Pb (not W2H, W3A, W3A2) |
| 5 | Packaging | `TX` `TBL` `TCM` `TPL` `TP` `TD` `TE` (pitch/material, see datasheet) |
| 6 | Nominal resistance | 2 significant digits + multiplier, `R` = decimal point (<10 ohm) |
| 7 | Tolerance | `G` +/-2 %, `J` +/-5 % (E-24 only) |

Examples:
- `RK73B 2B T TD 102 J` = RK73B, 1206, Sn termination, 4 mm punch paper, 10 x 10^2 = 1 kohm, +/-5 % (`RK73B2BTTD102J`).
- Resistance 4.7 ohm is `4R7`; 10 kohm is `103`.
- Range example: 1206 (2B) +/-5 % covers 1 ohm to 5.6 Mohm at +/-200 ppm/K and 6.2 Mohm to 22 Mohm at +/-400 ppm/K.

### Vishay CRCW e3 (0402-2512)

Source: https://www.vishay.com/docs/20035/dcrcwe3.pdf (doc 20035, 14-Apr-2026, page 3).

| # | Segment | Codes |
|---|---|---|
| 1 | Type | `CRCW` |
| 2 | Size | `0402` `0603` `0805` `1206` `1210` `1218` `2010` `2512` |
| 3 | Resistance (4 chars) | `R` decimal, `K` thousand, `M` million; `0000` = jumper |
| 4 | Tolerance | `F` +/-1 %, `J` +/-5 %, `Z` jumper |
| 5 | TCR | `K` +/-100 ppm/K, `N` +/-200 ppm/K, `0` jumper |
| 6 | Packaging | `EA` `EC` `ED` `EE` `EF` `EG` `EH` `EI` `EK` (E.. = Pb-free; e3 pure tin implied) |

Examples:
- `CRCW0603562RFKEA` = 0603, 562 ohm, +/-1 %, +/-100 ppm/K, 5000 pcs 7 in 4 mm pitch paper.
- `CRCW06030000Z0EA` = 0603 zero-ohm jumper (max 2.0 A, <= 20 mohm).
- +/-5 % is available only at +/-200 ppm/K (E24); +/-1 % at +/-100 ppm/K covers E24 and E96.

### Yageo RC_L (0402-2512)

Source: https://www.rcscomponents.kiev.ua/datasheets/Yageo_03_18_2021_PYu_RC_Group_51.pdf (V.11, "Ordering information - global part number").

| # | Segment | Codes |
|---|---|---|
| 1 | Series | `RC` |
| 2 | Size | `0402` `0603` `0805` `1206` `1210` `1218` `2010` `2512` |
| 3 | Tolerance | `B` 0.1 %, `D` 0.5 %, `F` 1 %, `J` 5 % (also for jumpers) |
| 4 | Packaging type | `R` paper reel, `K` embossed reel |
| 5 | TCR | blank (based on spec) |
| 6 | Separator | `-` |
| 7 | Reel and power | `07` 7 in, `10` 10 in, `13` 13 in, `7W` 7 in 2 x power, `3W` 13 in 2 x power |
| 8 | Resistance | 2-4 chars, `R`/`K`/`M` = decimal point: `97R6`, `9K76`, `1M` |
| 9 | Default | `L` |

Value encoding is the same for 5 % and 1 %; only the series differs (5 %: E24, 1 % and tighter: E24/E96, hence up to 3 significant digits).

Examples:
- `RC0402JR-07100KL` = 0402, +/-5 %, paper reel, 7 in, 100 kohm.
- `RC0603FR-071K07L` = 0603, +/-1 %, paper, 7 in, 1.07 kohm.
- `RC0603FR-0712R1L` = 0603, +/-1 %, paper, 7 in, 12.1 ohm.

### ASJ CR (0402-1206)

Source: https://store.comet.bg/download-file.php?id=27251 (DS-ENG-001 V.21, section 2). Series covers 0402 to 1206 only.

| # | Segment | Codes |
|---|---|---|
| 1 | Type | `CR` |
| 2 | Size | `10` 0402, `16` 0603, `21` 0805, `32` 1206 |
| 3 | Separator | `-` |
| 4 | Nominal resistance | 3-digit E24 (`2R2`, `101`); 4-digit E96 (`10R2`, `1002`); jumper `000` |
| 5 | Separator | `-` |
| 6 | Tolerance | `B` 0.1 %, `D` 0.5 %, `F` 1 %, `G` 2 %, `J` 5 %, `Z` zero ohm |
| 7 | Packaging | `L` 5k, `K` 10k, `Y` 20k, `N` 50k (CR10 only) |

Examples:
- `CR10-000-ZK` = 0402 zero-ohm jumper, 10,000 pcs (the only printed full part number).
- `CR16-1002-FL` (decoded form, not printed in the datasheet) would be 0603, 10 kohm, +/-1 %, 5,000 pcs.
- `CR21-2R2-JK` (decoded form, not printed) would be 0805, 2.2 ohm, +/-5 %, 10,000 pcs.

## Current sense shunts

Source files: `data/partnumbers/{vishay-wslp,koa-tlr,isabellenhuette-fmp}.json`, value encoding `rl-notation` (R = decimal point in ohm, L = decimal point in milliohm). Tests: `node tests/pn-engine.test.mjs` (section 4b). The decoded value opens the sheet at that resistance (`r=` in the URL), because the terminal length and the pads depend on it.

### Vishay WSLP (0603-2512)

Source: https://www.vishay.com/docs/30122/wslp.pdf (doc 30122, 23-Nov-2026, p.1). Example `WSLP1206R0100FEA`.

| # | Segment | Codes |
|---|---|---|
| 1 | Global model | `WSLP` + `0603` `0805` `1206` `2010` `2512` |
| 2 | Resistance (5 chars) | `L` = mΩ point, `R` = Ω point; L for values < 0.01 Ω: `4L000` = 4 mΩ, `R0100` = 10 mΩ |
| 3 | Tolerance | `D` ±0.5 %, `F` ±1 %, `G` ±2 % (1206 only, note 1) |
| 4 | Packaging | `EA` Pb-free reel; `EB` 1000 pcs; `TA` / `TB` tin/lead (note 2) |

Ranges (p.1): 2010 ±1 % 0.001–0.03 Ω, ±0.5 % 0.004–0.03 Ω; 2512 ±1 % 0.0005–0.01 Ω, ±0.5 % 0.003–0.01 Ω.

### KOA Speer TLR (2BW, 2BP, 2HW, 3AP, 3APS)

Source: https://www.koaspeer.com/pdfs/TLR-2BW-2BP-2HW-3AP-3APS.pdf (10/29/26, p.1; ratings p.2). Example `TLR2BWDTD10L0F75`.

| # | Segment | Codes |
|---|---|---|
| 1 | Type | `TLR` |
| 2 | Power rating | `2BW` 1 W 1206, `2BP` 1.5/2/3 W 1206, `2HW` 2 W 2010, `3AP` 3/5 W 2512, `3APS` 3 W 2512 |
| 3 | Termination | `D` SnAgCu |
| 4 | Packaging | `TD` 4 mm punched paper, `TE` 4 mm embossed plastic |
| 5 | Nominal resistance (4 chars) | < 100 mΩ in mΩ with `L` as decimal point: `2L00` = 2 mΩ, `10L0`, `L500` |
| 6 | Tolerance | `F` ±1 % |
| 7 | T.C.R. | `50` ±50 ppm/°C, `75` ±75 ppm/°C |

Value lists per type and T.C.R. are encoded as constraints. `TLR3APSDTE2L00F50` = 2512, 2 mΩ: note that TLR3AP 2 mΩ and TLR3APS 2 mΩ need different pads.

### Isabellenhütte FMP (2010)

Source: https://www.isabellenhuette.com/hubfs/Files/Data-sheets/FMP.pdf (Issue 21-September-2022, p.1). Example `FMP-M-R003-1.0`.

| # | Segment | Codes |
|---|---|---|
| 1 | Type | `FMP` |
| 2 | Material | `M` MANGANIN® (R002, R003); `V` as printed for R004-R006 |
| 3 | Resistance | Ω with `R` as decimal point: `R002` = 2 mΩ |
| 4 | Tolerance | `1.0` ±1 % (±5 % is offered, but its code is not printed) |

## MLCC - Vishay VJ Commercial (C0G / X7R)

Source: Vishay Doc 45199, rev 08-May-2026, ordering information on page 3. Machine-readable: `data/partnumbers/vishay-vj.json`.
The datasheet prints the template `VJ0805 Y 102 K X A A T ###` field by field, not a full string; the examples below are that template concatenated.

| # | Segment | Codes |
|---|---|---|
| 1 | Prefix + case | `VJ` + `0402 0603 0805 1206 1210 1808 1812 1825 2220 2225 3640` |
| 2 | Dielectric | `A` = C0G (NP0), `Y` = X7R |
| 3 | Capacitance (pF, `pf-3`) | 2 significant digits + multiplier, `R` = decimal point (`1R8` = 1.8 pF, `102` = 1000 pF) |
| 4 | Tolerance | `B` 0.10 pF, `C` 0.25 pF, `D` 0.5 pF (all < 10 pF); `F` 1 %, `G` 2 %, `J` 5 %, `K` 10 % (C0G, >= 10 pF); X7R: `J` `K` `M` (20 %) |
| 5 | Termination | `X` Ni barrier + matte tin; `F` AgPd; `E` AgPd for conductive epoxy; `B` polymer + matte tin (0603-2225, plastic tape only) |
| 6 | Voltage | `J` 16 V, `X` 25 V, `A` 50 V, `B` 100 V, `C` 200 V, `P` 250 V, `E` 500 V, `L` 630 V, `G` 1000 V |
| 7 | Marking | `A` unmarked, `M` marked (0805 and 1206 with termination X or B only) |
| 8 | Packaging | `C` 7" paper, `T` 7" plastic, `P` 13" paper, `R` 13" plastic, `O` 7" flamed paper, `I` 13" flamed paper (`O`/`I` for F/E terminations, 0402-0805) |
| 9 | Process code | optional, up to three characters, non-standard/special requirements |

Voltage per size and capacitance min/max per size, voltage and dielectric are in the JSON (from the selection charts). Thickness is not in the number; the datasheet gives only a max thickness per case (0402 0.60 mm up to 2.18 mm for 1808 and larger) and paper/plastic tape per cell.

Decoded examples:
- `VJ0805Y102KXAAT`: 0805, X7R, 1000 pF, +-10 %, Ni barrier/tin, 50 V, unmarked, 7" plastic tape.
- `VJ0603A1R8BXAAC`: 0603, C0G, 1.8 pF, +-0.10 pF, Ni barrier/tin, 50 V, unmarked, 7" paper tape.
- `VJ1206Y104KXJAR`: 1206, X7R, 100 nF, +-10 %, Ni barrier/tin, 16 V, unmarked, 13" plastic tape.

## MLCC - Yageo CC (X7R and NP0)

Sources: Yageo X7R datasheet (Nov. 6, 2026 V.29) and NP0 datasheet (Nov. 25, 2025 V.22), ordering information on page 2. Machine-readable: `data/partnumbers/yageo-cc.json`.
Templates: `CC XXXX X X X7R X BB XXX` and `CC XXXX X X NPO X BN XXX`. No complete string is printed; examples are the template with the printed capacitance examples.

| # | Segment | Codes |
|---|---|---|
| 1 | Series | `CC` |
| 2 | Size | `0201 0402 0603 0805 1206 1210 1812 2220` (NP0 sheet: up to 1812) |
| 3 | Tolerance | X7R: `J` 5 % (limited), `K` 10 %, `M` 20 %; NP0: `B` 0.1 pF, `C` 0.25 pF, `D` 0.5 pF, `F` 1 %, `G` 2 %, `J` 5 %, `K` 10 % |
| 4 | Packing | `R` paper 7", `K` blister 7", `P` paper 13", `F` blister 13", `C` bulk (NP0) |
| 5 | TC material | `X7R` or `NPO` (letter O) |
| 6 | Voltage | `5` 6.3 V, `6` 10 V, `7` 16 V, `8` 25 V, `9` 50 V, `0` 100 V, `A` 200 V, `Y` 250 V (NP0: 16 V and up) |
| 7 | Process + termination | `BB` (X7R), `BN` (NP0); fixed, no per-letter legend in the datasheet |
| 8 | Capacitance (pF, `pf-3`) | 2 significant digits + zeros, `R` = decimal point (`103` = 10 nF, `121` = 120 pF) |

Thickness is not in the number, but the capacitance tables give a thickness class per cell (X7R: dimension code such as `DA` = 0603 0.8 +-0.1 mm; NP0: thickness in mm). Per size/voltage classes are in the JSON.

Decoded examples:
- `CC0603KRX7R9BB103`: 0603, +-10 %, 7" paper reel, X7R, 50 V, 10 nF.
- `CC0603KRNPO9BN121`: 0603, +-10 %, 7" paper reel, NP0, 50 V, 120 pF.
- `CC0402JRX7R7BB104`: 0402, +-5 % (limited availability), 7" paper reel, X7R, 16 V, 100 nF.

## MLCC - KYOCERA AVX standard X7R / C0G (`08055C104KAT2A` style)

Sources: AVX catalog v16.7 (How to Order, p.2; printed example `08055A101JAT2A`) and X7R datasheet TDS-SMDMLCC-0028 Rev 6. Machine-readable: `data/partnumbers/kyocera-avx-x7r.json`. This is not the newer KGM series (`KGM03AR71E101MN`), which uses a different scheme.

| # | Segment | Codes |
|---|---|---|
| 1 | Size | `0101` (01005) `0201 0402 0603 0805 1206 1210 1812 1825 2220 2225` |
| 2 | Voltage | `4` 4 V, `6` 6.3 V, `Z` 10 V, `Y` 16 V, `3` 25 V, `D` 35 V, `5` 50 V, `1` 100 V, `2` 200 V, `7` 500 V; special (contact factory): `V` 250 V, `F` 63 V, `E` 150 V, `9` 300 V, `X` 350 V, `8` 400 V |
| 3 | Dielectric | `A` = C0G (NP0), `C` = X7R |
| 4 | Capacitance (pF, `pf-3`) | 2 significant digits + zeros; `R` replaces the decimal point below 10 pF (`9R1`) |
| 5 | Tolerance | `B` 0.1 pF, `C` 0.25 pF, `D` 0.5 pF (< 10 pF); `F` 1 %, `G` 2 % (>= 10 pF); `J` 5 %, `K` 10 %, `M` 20 %; `Z` +80/-20 %, `P` +100/-0 % |
| 6 | Failure rate | `A` n/a (commercial), `4` automotive |
| 7 | Termination | `T` Ni + Sn, `Z` FLEXITERM, `X` FLEXITERM 5 % lead, `7` gold, `U` conductive epoxy, `1` Pd/Ag |
| 8 | Packaging | `2` 7" reel, `4` 13" reel |
| 9 | Special | `A` standard; `K`/`H`/`J`/`1` reel-quantity codes (30K/18K/15K/12K) tied to thickness limits |

Thickness is not a separate segment; the charts give a thickness letter per cell (`A` 0.33 mm ... `Z` 2.79 mm, `7` 3.30 mm max), stored per size/voltage in the JSON. C0G ranges were read for sizes 0101-1206 only, from the 2016 catalog.

Decoded examples:
- `08055A101JAT2A` (printed in the catalog): 0805, 50 V, C0G, 100 pF, +-5 %, commercial, Ni/Sn, 7" reel, standard.
- `08055C104KAT2A`: 0805, 50 V, X7R, 100 nF, +-10 %, commercial, Ni/Sn, 7" reel, standard (not printed in the datasheets; follows the same fields).
- `06033C474MAT2A`: 0603, 25 V, X7R, 470 nF, +-20 %, commercial, Ni/Sn, 7" reel, standard.

## MLCC - PDC FN general purpose (`FN21X471K500PXG` style)

Source: PDC FN approval sheet FN-000-001-21, 2023/04/07 (HOW TO ORDER + Tables 1-9, sheet p.1). Machine-readable: `data/partnumbers/pdc-fn.json`. The sheet prints the template as separate cells (`FN | 21 | X | 471 | K | 500 | P | X | G`); the joined example is constructed from those cells. The Mar-2020 catalog (FN, p.48) prints the same template.

| # | Segment | Codes |
|---|---|---|
| 1 | Family | `FN` |
| 2 | Size | `02` 01R5, `03` 0201, `15` 0402, `18` 0603, `21` 0805, `31` 1206, `32` 1210, `42` 1808, `43` 1812, `46` 1825, `52` 2211, `55` 2220, `56` 2225 |
| 3 | Dielectric | `N` C0G, `X` X7R, `B` X5R, `S` X6S, `A` X7S |
| 4 | Capacitance (pF, `pf-3`) | `102` = 1000 pF, `104` = 100 nF, `100` = 10 pF, `0R5` = 0.5 pF |
| 5 | Tolerance | `A` 0.05 pF, `B` 0.1 pF, `C` 0.25 pF, `D` 0.5 pF, `F` 1 %, `G` 2 %, `H` 3 %, `J` 5 %, `K` 10 %, `M` 20 %, `Z` -20/+80 %, plus `I L N P Q X` (see JSON) |
| 6 | Rated voltage | `4R0` 4 V, `6R3` 6.3 V, `100` 10 V, `160` 16 V, `250` 25 V, `500` 50 V |
| 7 | Packaging | `B` bulk, `T` tray, `E` 7" embossed, `P` 7" paper, `K` 10" embossed, `D` 10" paper, `L` 13" embossed, `G` 13" paper |
| 8 | Thickness | Table 8 letter, e.g. `X` 0.80+-0.10, `C` 1.25+-0.10, `M` 0.95+-0.10, `S` 0.80+-0.07 |
| 9 | Control code | `G` RoHS compliant |

Unlike most makers, thickness IS in the number. The X7R capacitance table gives the allowed letters per size/voltage; they are stored in `constraints` (0603-1210) and in `data/mlcc.json`.

Decoded example: `FN21X471K500PXG` = 0805, X7R, 470 pF, +-10 %, 50 V, 7" paper reel, thickness letter X (0.80 mm), RoHS.

## MLCC - Walsin General Purpose (`1206B104K500CT` style)

Source: Walsin General Purpose Series approval sheet ASC_General Purpose_001AM_AS, Sep. 2021 (section 4 HOW TO ORDER, p.2). Machine-readable: `data/partnumbers/walsin-gp.json`. No series prefix. The joined example is constructed from the printed cells (`1206 | B | 104 | K | 500 | C | T`). The automotive MT series uses a different scheme.

| # | Segment | Codes |
|---|---|---|
| 1 | Size | `0201 0402 0603 0805 1206 1210 1812` |
| 2 | Dielectric | `N` NP0 (C0G), `B` X7R, `F` Y5V, `X` X5R, `S` X6S, `A` X7S |
| 3 | Capacitance (pF, `pf-3`) | `104` = 100 nF, `0R5` = 0.5 pF, `1R0` = 1.0 pF |
| 4 | Tolerance | `A` 0.05 pF, `B` 0.1 pF, `C` 0.25 pF, `D` 0.5 pF, `F` 1 %, `G` 2 %, `J` 5 %, `K` 10 %, `M` 20 %, `Z` -20/+80 % |
| 5 | Rated voltage | `4R0` 4 V, `6R3` 6.3 V, `100` 10 V, `160` 16 V, `250` 25 V, `500` 50 V, `101` 100 V |
| 6 | Termination | `C` Cu/Ni/Sn |
| 7 | Packaging | `T` 7" reel, `G` 13" reel |

Thickness is not in the number; the X7R capacitance table gives thickness symbols per size/voltage (stored in the JSON and `data/mlcc.json`). The 1206/1210 X7R table has a 35 V column, but the How-to-order table lists no 35 V code.

Decoded example: `1206B104K500CT` = 1206, X7R, 100 nF, +-10 %, 50 V, Cu/Ni/Sn, 7" reel.

Self-check for both: `node tests/pn-selfcheck-psa.mjs`. No part-number files exist for Walsin WR resistors (the WR approval sheets contain no ordering-code section).


## MLCC metal lead frame - PDC FE Mega cap Stacked (`FE2HX106K500LFKM` style)

Source: PDC MLCC catalog Mar 2020, p.28 (PDF page 30). Machine-readable: `data/partnumbers/pdc-fe.json`. The joined example is constructed from the printed cells (`FE | 2H | X | 106 | K | 500 | L | F | K | M`).

| # | Segment | Codes |
|---|---|---|
| 1 | Family | `FE` |
| 2 | Chips + size | first digit = chips in stack (`1`, `2`), second = size: `A` 1210, `C` 1812, `G` 1825, `H` 2220, `I` 2225 |
| 3 | Dielectric | `N` C0G, `X` X7R |
| 4 | Capacitance (pF, `pf-3`) | `106` = 10 uF |
| 5 | Tolerance | `J` 5 %, `K` 10 %, `M` 20 % |
| 6 | Voltage | `500` 50 V, `101` 100 V, `201` 200 V, `251` 250 V, `501` 500 V, `631` 630 V, `102` 1000 V |
| 7 | Packaging | `B` bulk, `T` tray, `L` 13" reel |
| 8 | Thickness (Table I) | `A`-`T` 3.00-13.20 mm (+-0.35), `U`/`V`/`W` 1.70/2.10/2.50 mm (+-0.25) |
| 9 | Control code = lead type | `L` L-type (outward foot), `J` J-type (foot under body), `K`, `B`, `S` straight |
| 10 | Special (optional) | `M` automotive |

The catalog does not tie the thickness letter to a size or voltage.

## MLCC metal lead frame - Murata KRM and KR3 (`KRM31KR71H225KH01K`, `KR355LD72E474KH01K`)

Sources: KRM31 reference specification Jun.20,2025 (pp.1-3) and KR355 reference specification Jul.24,2025 (pp.1-3); KRM55 only from a 2019 single-part datasheet. Machine-readable: `data/partnumbers/murata-krm.json`, `murata-kr3.json`.

Pattern: series (`KRM` / `KR3`) + chip size (`31` = 3.2x1.6 chip, `55` = 5.7x5.0 chip) + T code (KRM31: `F` 1.9, `K` 2.7 mm; KR3 55: `L` 2.8, `Q` 3.7, `T` 4.8, `W` 6.4 mm) + temperature char. (`C8` X6S, `R6` X5R, `R7` X7R, `D7` X7T) + voltage (`1E` 25, `YA` 35, `1H` 50, `2A` 100 V; `2E` 250, `2W` 450, `2J` 630 V) + capacitance (`pf-3`) + tolerance (`K`, `M`) + `H01` + package (`K` 330 mm reel, `L` 180 mm reel). The part number has no lead-type segment (Murata metal terminals fold inward); KR3 T codes `L`/`Q` are 1-chip, `T`/`W` are 2-chip.

## MLCC metal lead frame - TDK CKG MEGACAP (`CKG57NC0G2J144K500JH` style)

Source: TDK CKG commercial-grade MEGACAP catalog 20221207, p.4. Machine-readable: `data/partnumbers/tdk-ckg.json`. Pattern: `CKG` + size (`32`, `45`, `57`) + structure (`K` single, `N` stacked) + temperature char. (`C0G X5R X7R X7S X7T`) + voltage (`1C 1E 1V 1H 2A 2E 2W 2J 3A` = 16 ... 1000 V) + capacitance (`pf-3`) + tolerance (`J K M`) + thickness (`290`, `335`, `500`) + packaging (`A`, `J`) + `H`. Thickness is fixed by size and structure. No lead-type segment.

## MLCC metal lead frame - KEMET KPS (`C1210C475M5R1C` style)

Source: KEMET KPS X7R commercial datasheet C1020 (8/11/2016), p.2. Machine-readable: `data/partnumbers/kemet-kps.json`. Pattern: `C` + size (`1210 1812 2220`) + `C` + capacitance (`pf-3`) + tolerance (`K`, `M`; 2-chip only `M`) + voltage (`8` 10, `4` 16, `3` 25, `5` 50, `1` 100, `A` 250 V) + `R` + `1`/`2` (single/double chip) + finish `C`. A C-Spec suffix follows and was not decoded. J lead only.

## MLCC metal lead frame - Knowles Syfer X7R leaded (`2220B1K00104JXTU` style)

Source: Knowles X7R MLCC datasheet Issue 1 (07/05/2025), p.4. Machine-readable: `data/partnumbers/knowles-leaded-x7r.json`. Pattern: size (`1812 2220 2225`) + `B` + voltage (`016`...`630`, `1K0`...`6K0`) + 4-digit capacitance (`0` + `pf-3`, E12) + tolerance + `X` + packaging (`T`, `R`, `B`) + `U` (leaded assembly) + optional suffix (`W031`). The joined example is constructed from printed cells.

Self-check for all of the above, plus cross-checks against `data/mlcc.metalframe.json`: `node tests/pn-selfcheck-metalframe.mjs`.

## MLCC - Murata GRM (`GRM21BR71H104KA01L` style)

Sources: Murata Chip Monolithic Ceramic Capacitors catalog C02E (Dec.7,2016, printed pp.5-7) and per-part Reference Sheets (Feb-Mar 2016, section 2). Machine-readable: `data/partnumbers/murata-grm.json`. The joined examples are constructed from the printed cells (title has a packaging placeholder).

| # | Segment | Codes |
|---|---|---|
| 1 | Series | `GRM` general purpose |
| 2 | L/W | `18` 0603, `21` 0805, `31` 1206, `32` 1210 |
| 3 | Thickness T | `8` 0.8, `9` 0.85, `A` 1.0, `B` 1.25, `C` 1.6, `D` 2.0, `E` 2.5, `M` 1.15, `Q` 1.5, `S` 2.8 mm (nominal) |
| 4 | Temperature | `R7` X7R, `5C` C0G (others in JSON notes) |
| 5 | Rated voltage | `0J` 6.3, `1A` 10, `1C` 16, `1E` 25, `YA` 35, `1H` 50, `1J` 63, `1K` 80, `2A` 100, `2D` 200, `2E` 250, `2H` 500, `2J` 630, `3A` 1 kV |
| 6 | Capacitance (pF, `pf-3`) | `104` = 100 nF |
| 7 | Tolerance | `K` 10 %, `M` 20 %, `J` 5 %, ... |
| 8 | Individual spec code | 3 characters, e.g. `A01` |
| 9 | Packaging | `L` 180 mm embossed, `D` 180 mm paper, `K` 330 mm embossed, `J` 330 mm paper, `B` bulk |

Thickness IS in the number, so part number -> nominal T is direct. The tolerance of T (and of L/W) still depends on the part: GRM21B is T 1.25+-0.10 on the 50 V sheets read and +-0.15 on the 25 V sheets read; look it up in `data/mlcc.json` by size + code + voltage. The catalog lists only part of the lineup, so the size-to-thickness constraints are the codes seen on X7R part numbers, not a complete rule.

Decoded example: `GRM21BR71H104KA01L` = 0805, T 1.25 mm, X7R, 50 V, 100 nF, +-10 %, 180 mm embossed reel.

## MLCC - Samsung Electro-Mechanics CL (`CL21B104KBCNNNC` style)

Source: Samsung Electro-Mechanics MLCC catalog, January 2024 (Part Numbering, printed pp.06-08; distributor mirror). Machine-readable: `data/partnumbers/samsung-cl.json`. `CL10A106MQ8NNNC` is printed verbatim in the catalog; `CL21B104KBCNNNC` is a catalog list entry with the packaging code added.

| # | Segment | Codes |
|---|---|---|
| 1-2 | Series, size | `CL` + `10` 0603, `21` 0805, `31` 1206, `32` 1210 |
| 3 | Dielectric | `C` C0G, `A` X5R, `X` X6S, `B` X7R, `K` X7R(S), `Y` X7S, `F` Y5V, ... |
| 4 | Capacitance (pF, `pf-3`) | `104` = 100 nF |
| 5 | Tolerance | `J` 5 %, `K` 10 %, `M` 20 %, `Z` -20/+80 %, ... |
| 6 | Voltage | `Q` 6.3, `P` 10, `O` 16, `A` 25, `L` 35, `B` 50, `C` 100, `D` 200, `E` 250, `G` 500, `H` 630, `I` 1 kV |
| 7 | Thickness | size dependent: 0603 `8` 0.80; 0805 `A` 0.65, `C` 0.85, `M` 1.15, `F` 1.25 (+-0.10), `Q` 1.25 (+-0.15), `Y` 1.25 (+-0.20); 1206 `C` 0.85, `E` 1.10, `M` 1.15, `F` 1.25, `H` 1.6; 1210 `F` 1.25, `H` 1.6, `U` 1.8, `I` 2.0, `J` 2.5, `V` 2.5 (+-0.30) |
| 8-10 | Electrode/termination, product code, control | `N`, `N`, `N` for standard parts |
| 11 | Packaging | `C`/`8`/`H` 7" paper, `D`/`L`/`3` 13" paper, `E`/`G` 7" embossed, `F` 13" embossed |

Thickness IS in the number; the code is a letter whose meaning depends on the size (the JSON holds the full table with tolerances). Decoded example: `CL21B104KBCNNNC` = 0805, X7R, 100 nF, +-10 %, 50 V, T 0.85+-0.10 mm.

## MLCC - Knowles Syfer Standard X7R (`1210Y1000103JXT` style)

Source: Knowles Syfer Standard X7R MLCC datasheet, Issue 1 (07/05/2025), p.2. Machine-readable: `data/partnumbers/knowles-syfer-x7r.json`. The example is constructed from the printed template row.

Layout: size (`0603` ...), termination (`Y` FlexiCap Sn, `J` silver/Ni/Sn, `F` AgPd, `H`/`A`/`6`/`7` tin-lead), voltage (`016` 16 V, `050` 50 V, `100` 100 V, `1K0` 1 kV ...), capacitance (4 digits: `0`, two significant digits, number of zeros; `0103` = 10 nF), tolerance (`J` 5 %, `K` 10 %, `M` 20 %), dielectric (`X` X7R), packaging (`T` 7", `R` 13", `B` bulk). Thickness is NOT in the number: the datasheet gives one maximum per size (0603 0.9, 0805 1.3, 1206 1.9, 1210 2.8 mm).

Decoded example: `1210Y1000103JXT` = 1210, FlexiCap, 100 V, 10 nF, +-5 %, X7R, 7" reel.

Self-check for these three: `node tests/pn-selfcheck-msk.mjs` (also checks the Murata/Samsung thickness codes against `data/mlcc.json`).
