# packages/content

Lane: **console (Google Antigravity)**. Content JSON (crops, schemes, risk calendars). Data in C2; validation and publish script by the api track in B3.

Only the console agent edits this folder. See `AGENTS.md` and `coordination/STEPS.md`.

## UX 1.1 content (C10)

| File | What | Who fills it |
|---|---|---|
| `commodities.json` | Agmarknet commodity name → our crop id, unit, storable, months it can be stored, perishable days, `forecast` | storage values are PLACEHOLDER |
| `msp.json` | MSP in ₹/quintal per crop, year (`2025-26`) and season | PLACEHOLDER: check each season's PIB/CACP release |
| `costs.json` | Default cost per acre by crop (and optionally state): `{ "cropId": "wheat", "stateId": "UP", "perAcreRs": { "seed": 0, "fertiliser": 0, "plant_protection": 0, "labour": 0, "irrigation": 0, "machinery": 0, "other": 0 }, "_placeholderNote": "PLACEHOLDER — …" }` | **empty**: the founder enters it (DES/CACP cost studies) |
| `stateDefaultRegion.json` | `byState`: state id → agro region for districts without their own content | derived from `agroRegions.json`, PLACEHOLDER |
| `thresholds11.json` | Yield band, district yield clamp, storage cost, price-rise and sell-now thresholds, crop health points | PLACEHOLDER: same as the code defaults today |
| `districts.json` `lgdCode` | Official LGD district code (Ballia 126, Karnal 67, Nagpur 484) | from the LGD snapshot |

When a value is checked, replace its `_placeholderNote` with `"_verifiedBy": "<name> <date>"`. Then publish: `pnpm --filter @anvaddya/api content:publish` (dry run) and `… --remote` (upload). The console's **Content** page shows what still needs a check.
