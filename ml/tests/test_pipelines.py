"""M1 unit tests (no network): ml/.venv/Scripts/python -m unittest discover -s ml/tests -v"""
import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'pipelines'))
sys.path.insert(0, str(HERE.parent / 'export'))

import checks  # noqa: E402
import outlook  # noqa: E402
import rasters  # noqa: E402
import to_d1  # noqa: E402
from common import in_rings, redact  # noqa: E402
from climate import grid_point  # noqa: E402
from crop_stats import norm  # noqa: E402


class Texture(unittest.TestCase):
    def test_usda_classes(self):
        self.assertEqual(rasters.texture_class(90, 5, 5), 'sand')
        self.assertEqual(rasters.texture_class(40, 40, 20), 'loam')
        self.assertEqual(rasters.texture_class(20, 30, 50), 'clay')
        self.assertEqual(rasters.texture_class(10, 70, 20), 'silt_loam')
        self.assertEqual(rasters.texture_class(28, 44, 28), 'clay_loam')
        self.assertIsNone(rasters.texture_class(float('nan'), 40, 20))


class Geometry(unittest.TestCase):
    def test_even_odd_rings_like_the_worker(self):
        square = [0, 0, 10, 0, 10, 10, 0, 10, 0, 0]
        hole = [4, 4, 6, 4, 6, 6, 4, 6, 4, 4]
        self.assertTrue(in_rings([square], 5, 5))
        self.assertFalse(in_rings([square, hole], 5, 5))
        self.assertTrue(in_rings([square, hole], 2, 2))
        self.assertFalse(in_rings([square], 11, 5))

    def test_power_grid_point(self):
        self.assertEqual(grid_point(25.875, 84.156), (25.75, 84.25))

    def test_by_cell_median_mean_and_mask(self):
        idx = np.array([0, 0, 0, 1, 1])
        v = np.array([1.0, 2.0, 9.0, np.nan, 4.0])
        np.testing.assert_allclose(rasters.by_cell(v, idx, 3), [2.0, 4.0, np.nan])
        np.testing.assert_allclose(rasters.by_cell(v, idx, 3, how='mean'), [4.0, 4.0, np.nan])
        mask = np.array([True, True, False, True, True])
        np.testing.assert_allclose(rasters.by_cell(v, idx, 3, mask=mask), [1.5, 4.0, np.nan])

    def test_sample_nearest_pixel_and_nodata(self):
        from rasterio import Affine
        arr = np.array([[1, 2], [3, -1]])
        tr = Affine(1, 0, 0, 0, -1, 2)  # top-left (0, 2), 1° pixels
        out = rasters._sample(arr, tr, -1, np.array([0.5, 1.5, 0.5, 5]), np.array([1.5, 0.5, 0.5, 1]))
        np.testing.assert_array_equal(out[:3], [1, np.nan, 3])
        self.assertTrue(np.isnan(out[3]))


class Outlook(unittest.TestCase):
    def test_parse_oni_and_dmi(self):
        oni = outlook.parse_oni('SEAS  YR   TOTAL   ANOM\n  DJF 1950   24.72   -1.53\n  NDJ 2025   26.10    0.62\n')
        self.assertEqual(oni, {'1950-01': -1.53, '2025-12': 0.62})
        dmi = outlook.parse_dmi(' 1870 2026\n 1950 ' + ' '.join(['0.10'] * 11) + ' -9999.000\n')
        self.assertEqual(dmi['1950-01'], 0.1)
        self.assertNotIn('1950-12', dmi)

    def test_phase(self):
        self.assertEqual(outlook.phase(0.5), 'el_nino')
        self.assertEqual(outlook.phase(-0.7), 'la_nina')
        self.assertEqual(outlook.phase(0.2), 'neutral')
        self.assertIsNone(outlook.phase(float('nan')))


class Export(unittest.TestCase):
    def test_sql_values_and_chunks(self):
        self.assertEqual(to_d1.sql_value(None), 'NULL')
        self.assertEqual(to_d1.sql_value(float('nan')), 'NULL')
        self.assertEqual(to_d1.sql_value(np.int64(3)), '3')
        self.assertEqual(to_d1.sql_value(2.5), '2.5')
        self.assertEqual(to_d1.sql_value("Rapeseed &Mustard's"), "'Rapeseed &Mustard''s'")
        df = pd.DataFrame({'month': [f'2000-{m:02d}' for m in range(1, 13)] * 40, 'oni': np.arange(480) / 1000})
        df['month'] = [f'{1950 + i // 12}-{i % 12 + 1:02d}' for i in range(480)]
        sts = to_d1.statements('outlook_history', df)
        self.assertEqual(len(sts), 3)  # 200 + 200 + 80 rows
        self.assertTrue(sts[0].startswith('INSERT OR REPLACE INTO outlook_history (month, oni) VALUES'))

    def test_statements_stay_under_d1_size_limit(self):
        df = pd.DataFrame({'cell': [f'87{i:013x}' for i in range(500)], 'climate_json': ['x' * 900] * 500})
        sts = to_d1.statements('cell_features', df)
        self.assertTrue(all(len(s.encode('utf8')) <= to_d1.MAX_STATEMENT_BYTES for s in sts))
        self.assertEqual(sum(s.count("'87") for s in sts), 500)

    def test_files_stay_under_90k_rows(self):
        self.assertLessEqual(to_d1.MAX_ROWS, 90_000)


class Privacy(unittest.TestCase):
    def test_personal_columns_are_refused(self):
        self.assertEqual(checks.personal_columns(['cell', 'district_lgd', 'soil_ph', 'crop_src', 'climate_json']), [])
        self.assertEqual(checks.personal_columns(['farmer_uid', 'plot_id', 'lat', 'lng', 'phone', 'name']),
                         ['farmer_uid', 'plot_id', 'lat', 'lng', 'phone', 'name'])
        with self.assertRaises(SystemExit):
            checks.check('outlook_history', pd.DataFrame({'month': ['2000-01'], 'email': ['x']}))

    def test_output_tables_have_no_personal_columns(self):
        out = HERE.parent / 'out'
        for t in ('cell_features', 'district_crop_stats', 'outlook_history'):
            p = out / f'{t}.parquet'
            if p.exists():
                self.assertEqual(checks.personal_columns(pd.read_parquet(p).columns), [], t)

    def test_key_is_redacted(self):
        self.assertEqual(redact('https://api.data.gov.in/x?api-key=abc123&format=json'), 'https://api.data.gov.in/x?api-key=***&format=json')

    def test_range_and_duplicate_checks(self):
        with self.assertRaises(SystemExit):
            checks.check('outlook_history', pd.DataFrame({'month': ['2000-01', '2000-01'], 'oni': [0.1, 0.2]}))
        with self.assertRaises(SystemExit):
            checks.check('outlook_history', pd.DataFrame({'month': ['2000-01'], 'oni': [9.0]}))


class Names(unittest.TestCase):
    def test_norm(self):
        self.assertEqual(norm('Bara Banki'), 'BARABANKI')
        self.assertEqual(norm('Moong(Green Gram)'), 'MOONGGREENGRAM')


if __name__ == '__main__':
    unittest.main()
