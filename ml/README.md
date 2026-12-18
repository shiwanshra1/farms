# ml/: data and models (Phase 2, Part M)

Offline Python on the founder's PC (or free Kaggle/Colab). Nothing here ships in the app. Raw downloads go in `ml/data/` and built tables in `ml/out/`; both are git-ignored, and so is `ml/.env`, which holds `DATA_GOV_IN_API_KEY`.

## D9 data probes (18 Dec 2026)

`python -I ml/probes/probe_sources.py [--only name,name]`. The script uses the standard library only. It sends each source one small request at a farmland point in each launch state, saves a sample (≤ 200 KB) to `ml/samples/`, and writes `ml/samples/probe-summary.json`. The data.gov.in key is read from the environment, `ml/.env` or `apps/api/.dev.vars`; it is never printed or saved, and URLs show `api-key=***`.

**Pilot points probed:** Ballia (UP), Karnal (HR), Nagpur (MH), Indore (MP), Kota (RJ).

Status meanings:
- **Usable:** works now, free, no key or only our existing key.
- **Needs founder action:** a sign-up, manual download or decision first.
- **Validation only:** the licence does not allow use in a commercial model.

| Data | Source | Status | Licence (confirm before launch where marked) | Endpoint and limits | Coverage found | Sample |
|---|---|---|---|---|---|---|
| Soil: pH, organic carbon, clay, sand, N, CEC | ISRIC SoilGrids v2.0 | **Usable** | CC BY 4.0 (attribute ISRIC) | REST `rest.isric.org/soilgrids/v2.0/properties/query`. Fair use about 5 calls a minute, so use the COG tiles for state-wide builds | 5/5 pilots. **No values inside cities:** the district centres of Karnal, Nagpur, Indore and Kota returned nulls, so M1 must sample several farmland points per cell | `soilgrids-ballia.json` |
| Climate normals: temperature, rain, humidity, sun | NASA POWER climatology | **Usable** | NASA open data, no restriction; citation requested | `power.larc.nasa.gov/api/temporal/climatology/point`, no key, 0.5° grid. Pause between calls | 5/5 pilots | `power-climatology-ballia.json` |
| Elevation, slope | Copernicus DEM GLO-90 (AWS open data) | **Usable** | Copernicus DEM licence: free worldwide, commercial use allowed with attribution (confirm) | Public S3 COG tiles `copernicus-dem-90m`, 1°×1°, no key | 5/5 pilot tiles | `copernicus-dem-readme.html` |
| Land cover (cropland, built-up, water) | ESA WorldCover 2021 v200 | **Usable** | CC BY 4.0 | Public S3 COG tiles, 3°×3°, about 100–400 MB each, no key | 5/5 pilot tiles | (HEAD checks only, tiles are too big for a sample) |
| Rainfall history (gridded) | CHIRPS v2.0 monthly (v3.0 also published) | **Usable** | Free with citation of CHC/UCSB (confirm the exact licence wording) | `data.chc.ucsb.edu/products/CHIRPS/v2.0/global_monthly/tifs/`. **The old `CHIRPS-2.0/` path is gone** | 551 months, Jan 1981 to Nov 2026 | `chirps-monthly-index.txt` |
| ENSO (ONI) | NOAA CPC | **Usable** | US government, public domain | `cpc.ncep.noaa.gov/data/indices/oni.ascii.txt`, tiny text, fetch monthly | 922 seasons since 1950, latest SON 2026 | `noaa-oni.txt` |
| IOD (DMI) | NOAA PSL (HadISST) | **Usable** | US government, public domain | `psl.noaa.gov/gcos_wgsp/Timeseries/Data/dmi.had.long.data`, tiny text | 1870 to 2026 | `noaa-psl-dmi-iod.txt` |
| District crop area and production | data.gov.in `35be999b-0208-4354-b557-f6ca9a5355de` | **Usable, but old** | Government Open Data Licence – India | Our key, page size 1000, pause 1 s | 246,091 rows; Ballia 1997–2014 only (dataset last updated 2021). **Recent years must come from ICRISAT DLD or DES** | `datagov-crop-production*.json` |
| District daily rainfall | data.gov.in `6c05cd1b-ed59-40c2-bc31-e314f39c6971` | **Usable** | GODL-India | Our key, page size 1000 | 3.45 M rows; Ballia 2018–2025; updated 31 Dec 2025. Older years come from CHIRPS | `datagov-district-rainfall*.json` |
| National yields and trade | FAOSTAT bulk CSV | **Usable** (national only) | FAO statistical data; confirm the current licence (CC BY 4.0 or CC BY-NC-SA 3.0 IGO) before training on it | **The web API now returns 401 without a token**; the bulk zip `bulks-faostat.fao.org/production/…` is open (32 MB, updated 31 Dec 2025) | India level, not district | (HEAD check only) |
| District crop history, ~50 years | ICRISAT District Level Database | **Needs founder action** | Free after registration; terms are shown at sign-up | Register on the ICRISAT DLD site, download the state CSVs and put them in `ml/data/raw/icrisat/` | Not probed (sign-up needed) | – |
| Crop suitability rasters | FAO GAEZ v4 | **Validation only** | CC BY-NC-SA 3.0 IGO (non-commercial) | Download from the GAEZ data portal | Not probed | – |
| Land use, wasteland, drought layers | ISRO Bhuvan | **Needs founder action** | Per-layer terms; downloads need a Bhuvan login | Manual | Not probed | – |
| Soil Health Card summaries | data.gov.in | **Needs founder action** | GODL-India | The resource id is not confirmed yet. Founder: share the dataset link if you have one, otherwise SoilGrids covers soil for now | – | – |
| Export statistics | APEDA, DGCI&S TradeStat | **Needs founder action** | Government web tables, no open API | Manual export to CSV; the founder enters trade notes in content `exports.json` | – | – |
| Monsoon seasonal forecast | IMD | **Needs founder action** | Public press releases | The founder enters the category and text in the console (K1) | – | – |

### What this means for M1 (next step)
- **Soil:** sample SoilGrids at several farmland points per H3 cell (WorldCover cropland pixels) and take the median; never the district centre alone.
- **Crop history:** data.gov.in APY stops at 2014 for the pilots. Use it for 1997–2014 and add ICRISAT DLD once the founder has downloaded it. Without DLD, the yield model (M3) trains on 18 years per district.
- **Rain:** CHIRPS for 1981 onward, plus data.gov.in daily rainfall for 2018–2025 as a check.
- **Ingestion:** pull only the pilot districts' tiles. Every source above needs no paid service and no credit card.
