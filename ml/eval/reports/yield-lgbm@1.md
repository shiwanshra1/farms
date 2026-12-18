# yield-lgbm@1: yield model backtest

**Verdict: the trained model beats the baseline** on the test year 2014
(MAE 5.30 vs 5.83 qtl/acre; better in 2 of 2 states; P10–P90 coverage
63.1% vs 56.9%). The gate: lower MAE overall and in most states, and coverage no more
than 2 points below the baseline's.
Going live also needs the founder's approval on the console ML page (K1); until then `active.json` stays as it is.

- Data: 4,287 district × crop × season × years (34 districts, 12 crops, 1997–2014); data version `m1:71eacd41ad22`.
- Split by time: train ≤ 2011 (3,632 rows), validate 2012–2013 (460), test 2014 (195).
- Model: LightGBM quantile regression for P10/P50/P90; ≤ 300 trees, depth ≤ 6; trees kept (early stopping on validation): {'p10': 209, 'p50': 251, 'p90': 257}. 35,107 nodes, 1232 KiB.
- Range calibration: the P10–P90 band is widened by 0.55 qtl/acre at each end, the residual that gives 80% coverage on the validation years (conformalized quantile regression); it is a one-leaf tree in the exported file.
- Baseline: yield-base@1 at district level (5-year median of earlier years when ≥ 3, else the content figure).
- Export check: the JSON model walked with the TS evaluator's rules matches LightGBM within 3.1e-13 on 100 test rows.
- Trained 2026-12-19T00:00:00Z with seed 20261219, one thread (`ml/.venv/Scripts/python -I -X utf8 ml/train/yield_model.py`).

## Test year 2014

| | MAE (qtl/acre) | MAPE | P10–P90 coverage (target 80%) |
|---|---|---|---|
| Trained (yield-lgbm@1) | 5.30 | 36.0% | 63.1% |
| Baseline (yield-base@1) | 5.83 | 36.6% | 56.9% |

## By state (LGD code)

| state | n | model_mae | baseline_mae |
|---|---|---|---|
| 10 | 32 | 9.96 | 10.34 |
| 9 | 163 | 4.38 | 4.95 |

## Worst districts (trained model)

| district | n | model_mae | baseline_mae |
|---|---|---|---|
| 193 | 8 | 13.11 | 11.69 |
| 194 | 8 | 12.37 | 16.73 |
| 218 | 8 | 8.07 | 7.28 |
| 129 | 9 | 6.91 | 6.21 |
| 222 | 8 | 6.31 | 5.66 |

## Limits

- District averages, not farms: a farm's soil, water and care move its yield a lot; the plan engine still applies the farm's own answers through suitability.
- Outlook features use the ENSO/IOD values at sowing time; in use the plan sees the latest values before sowing.
- The test year has data for 2 states only (LGD 9 Uttar Pradesh, 10 Bihar reach 2014; Madhya Pradesh ends 2013, Haryana 2012, Rajasthan 2010), so "most states" means those.
- 4,287 of the district yield rows have a content variant for the district's region and season; the others (crops or seasons the content does not cover there) are left out, as the plan engine could not offer them.
- Years end in 2014 (data.gov.in APY). Newer years (ICRISAT DLD, founder sign-up) will make the test closer to today.
