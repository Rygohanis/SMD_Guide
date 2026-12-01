# Crosscheck fixtures

Synthetic, shape from API docs, not real distributor data.

Hand-written to exercise `scripts/crosscheck.mjs` offline (`--fixtures tests/fixtures/crosscheck`). The part numbers are real
examples from our pattern files, but every field value here (manufacturer strings, lifecycle, URLs, dimensions) is made up.
The response shapes follow the public Mouser Search API v1 and DigiKey Product Information v4 docs and are NOT confirmed
against a live call yet. A part with no file is treated as "not found".

File name: `<provider>/<PN with non-alphanumerics replaced by _>.json`.

| PN | Mouser | DigiKey |
|---|---|---|
| GRM21BR71E105KA99L | found, exact | found, L/W/H ok |
| GRM188R71C104KA01D | no file (not found) | found, L mismatch |
| CRCW0603562RFKEA | found, exact, End of Life | no file |
| RC0603FR-0710K2L | found, other MPN (not exact), other maker | no file |
