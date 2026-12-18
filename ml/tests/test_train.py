"""M3 tests: the Python feature mirror matches the TS source; the tree export matches LightGBM."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from export.trees_to_json import bin_index, booster_trees, input_hist, walk  # noqa: E402
from train.features import FEATURES, growing_months, med5, row, ts_features  # noqa: E402


class FeatureMirror(unittest.TestCase):
    def test_same_names_and_order_as_ts(self):
        self.assertEqual(FEATURES, ts_features())

    def test_growing_months_like_ts(self):
        # Kharif: 20 Jun + 120 days → Jun..Oct (0-based 5..9); rabi wraps the year end.
        self.assertEqual(growing_months('06-20', 120), [5, 6, 7, 8, 9])
        self.assertEqual(growing_months('11-05', 140), [10, 11, 0, 1, 2])

    def test_row_uses_earlier_years_only(self):
        self.assertEqual(med5([(2010, 2.0), (2011, 3.0), (2009, 1.0)]), (2.0, 3.0, 3))
        r = row(climate=None, soil_ph=None, texture=None, elev=None, slope=None, water_need='high', duration=120,
                sow_md='06-20', season='kharif', content_yield=18, prev=[], outlook=None)
        self.assertEqual(list(r), FEATURES)
        self.assertEqual((r['water_need'], r['season'], r['sow_month'], r['district_years']), (2, 1, 6, 0))
        self.assertIsNone(r['district_yield_med5_t_ha'])


class TreeExport(unittest.TestCase):
    def test_export_matches_lightgbm_with_missing_values(self):
        import lightgbm as lgb
        rng = np.random.default_rng(1)
        X = rng.uniform(0, 10, size=(600, 4))
        y = X[:, 0] * 2 + np.where(X[:, 1] > 5, 3, 0) + rng.normal(0, 0.5, 600)
        X[rng.random((600, 4)) < 0.15] = np.nan  # missing values in training: NaN splits
        X[:, 3] = rng.uniform(1, 2, 600)  # never missing: missing_type None (treated as 0)
        b = lgb.train({'objective': 'quantile', 'alpha': 0.5, 'max_depth': 4, 'num_leaves': 15, 'verbose': -1,
                       'seed': 1, 'deterministic': True, 'num_threads': 1}, lgb.Dataset(X, label=y), 40)
        trees = booster_trees(b)
        T = rng.uniform(0, 10, size=(200, 4))
        T[rng.random((200, 4)) < 0.3] = np.nan
        want = b.predict(T)
        for i, x in enumerate(T):
            got = sum(walk(t, [None if np.isnan(v) else float(v) for v in x]) for t in trees)
            self.assertAlmostEqual(got, want[i], delta=1e-9)
        # Children always after their parent (the TS evaluator's loop check).
        for t in trees:
            for i, n in enumerate(t):
                if 'f' in n:
                    self.assertGreater(n['l'], i)
                    self.assertGreater(n['r'], i)


if __name__ == '__main__':
    unittest.main()


class DriftReference(unittest.TestCase):
    def test_bins_like_the_ts_drift_code(self):
        edges = [500.0, 800.0, 1100.0]
        self.assertEqual([bin_index(edges, v) for v in (100.0, 500.0, 799.9, 800.0, 1100.0, 5000.0, None)], [0, 1, 1, 2, 3, 3, 4])

    def test_input_hist_counts_every_row_and_missing(self):
        h = input_hist({'rain': [float(v) for v in range(100)] + [None] * 5, 'empty': [None, None]})
        self.assertNotIn('empty', h)
        r = h['rain']
        self.assertEqual(len(r['counts']), len(r['edges']) + 2)
        self.assertEqual(sum(r['counts']), 105)
        self.assertEqual(r['counts'][-1], 5)
        self.assertEqual(r['edges'], sorted(set(r['edges'])))

