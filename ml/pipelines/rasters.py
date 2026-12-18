"""Soil (SoilGrids WCS), elevation and slope (Copernicus DEM 90 m) and land cover (ESA WorldCover) at sample points.

Everything is read in EPSG:4326 and cached under ml/data/raw/, so a rerun downloads nothing new.
"""
from __future__ import annotations

import hashlib
import math
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import from_bounds

from common import RAW, fetch, log

PAD = 0.06  # degrees around a district box, so ring cells are covered

# SoilGrids mapped units -> our units (https://www.isric.org/explore/soilgrids/faq-soilgrids).
SOIL = {
    'phh2o': ('soil_ph', 10.0),        # pH x10
    'soc': ('soil_soc_gkg', 10.0),     # dg/kg -> g/kg
    'nitrogen': ('soil_n_gkg', 100.0), # cg/kg -> g/kg
    'clay': ('soil_clay_pct', 10.0),   # g/kg -> %
    'sand': ('soil_sand_pct', 10.0),
    'silt': ('soil_silt_pct', 10.0),
    'cec': ('soil_cec', 10.0),         # mmol(c)/kg -> cmol(c)/kg
}
DEPTHS = (('0-5cm', 5.0), ('5-15cm', 10.0))  # 0-15 cm, weighted by thickness

WC_CLASSES = {'cropland_pct': (40,), 'built_pct': (50,), 'tree_pct': (10,), 'water_pct': (80, 90, 95)}


def _sample(arr: np.ndarray, transform, nodata, lng: np.ndarray, lat: np.ndarray) -> np.ndarray:
    """Nearest-pixel values at points; NaN outside the array or on nodata."""
    # North-up rasters only (no rotation terms), which is what every source here serves.
    col = np.floor((lng - transform.c) / transform.a).astype(np.int64)
    row = np.floor((lat - transform.f) / transform.e).astype(np.int64)
    ok = (row >= 0) & (row < arr.shape[0]) & (col >= 0) & (col < arr.shape[1])
    out = np.full(lng.shape, np.nan)
    v = arr[row[ok], col[ok]].astype(float)
    if nodata is not None:
        v[v == nodata] = np.nan
    out[ok] = v
    return out


def _boxes(lng: np.ndarray, lat: np.ndarray, groups: np.ndarray) -> dict[int, tuple[float, float, float, float]]:
    return {int(g): (float(lng[groups == g].min()) - PAD, float(lat[groups == g].min()) - PAD,
                     float(lng[groups == g].max()) + PAD, float(lat[groups == g].max()) + PAD) for g in np.unique(groups)}


MAX_CLUSTER_DEG = 2.5  # one SoilGrids request covers at most ~2.5° x 2.5° (about 1000 x 1000 px at 250 m)


def clusters(lng: np.ndarray, lat: np.ndarray, groups: np.ndarray) -> np.ndarray:
    """Merge neighbouring district boxes into boxes of at most MAX_CLUSTER_DEG a side, so the ring cells in
    ~60 neighbouring districts do not each cost 14 requests. Returns a cluster id per point."""
    boxes = sorted(_boxes(lng, lat, groups).items(), key=lambda kv: (kv[1][0], kv[1][1]))
    merged: list[list] = []  # [w, s, e, n, [groups]]
    for g, (w, s, e, n) in boxes:
        for c in merged:
            W, S, E, N = min(c[0], w), min(c[1], s), max(c[2], e), max(c[3], n)
            if E - W <= MAX_CLUSTER_DEG and N - S <= MAX_CLUSTER_DEG:
                c[:4] = [W, S, E, N]
                c[4].append(g)
                break
        else:
            merged.append([w, s, e, n, [g]])
    of = {g: i for i, c in enumerate(merged) for g in c[4]}
    return np.array([of[int(g)] for g in groups])


def soil(lng: np.ndarray, lat: np.ndarray, groups: np.ndarray) -> dict[str, np.ndarray]:
    """SoilGrids 0-15 cm at each point, one WCS GeoTIFF per (cluster box, property, depth)."""
    out = {col: np.zeros(lng.shape) for col, _ in SOIL.values()}
    weight = {col: np.zeros(lng.shape) for col, _ in SOIL.values()}
    groups = clusters(lng, lat, groups)
    boxes = _boxes(lng, lat, groups)
    log(f'  soil: {len(boxes)} boxes x {len(SOIL) * len(DEPTHS)} layers')
    for prop, (col, scale) in SOIL.items():
        for depth, thick in DEPTHS:
            for g, (w, s, e, n) in boxes.items():
                key = f'{w:.3f}_{s:.3f}_{e:.3f}_{n:.3f}'
                url = ('https://maps.isric.org/mapserv?map=/map/' + prop + '.map&SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage'
                       f'&COVERAGEID={prop}_{depth}_mean&FORMAT=image/tiff'
                       f'&SUBSET=long({w:.4f},{e:.4f})&SUBSET=lat({s:.4f},{n:.4f})'
                       '&SUBSETTINGCRS=http://www.opengis.net/def/crs/EPSG/0/4326&OUTPUTCRS=http://www.opengis.net/def/crs/EPSG/0/4326')
                f = fetch(url, RAW / 'soilgrids' / prop / f'{depth}_{key}.tif', pause=1.0)
                m = groups == g
                with rasterio.open(f) as ds:
                    v = _sample(ds.read(1), ds.transform, ds.nodata, lng[m], lat[m])
                v[v <= 0] = np.nan  # 0 is SoilGrids' fill value for masked (urban, water) pixels
                ok = ~np.isnan(v)
                idx = np.flatnonzero(m)[ok]
                out[col][idx] += v[ok] / scale * thick
                weight[col][idx] += thick
        log(f'  soil {prop}: done')
    return {c: np.where(weight[c] > 0, out[c] / np.where(weight[c] > 0, weight[c], 1), np.nan) for c in out}


def dem(lng: np.ndarray, lat: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Elevation (m) and slope (degrees) from Copernicus DEM GLO-90 1°x1° tiles on AWS open data."""
    elev = np.full(lng.shape, np.nan)
    slope = np.full(lng.shape, np.nan)
    tiles = np.floor(lat).astype(int) * 1000 + np.floor(lng).astype(int)
    for t in np.unique(tiles):
        la, lo = int(t // 1000), int(t % 1000)
        name = f'Copernicus_DSM_COG_30_N{la:02d}_00_E{lo:03d}_00_DEM'
        f = fetch(f'https://copernicus-dem-90m.s3.amazonaws.com/{name}/{name}.tif', RAW / 'cop-dem-90' / f'{name}.tif')
        with rasterio.open(f) as ds:
            a = ds.read(1).astype(float)
            if ds.nodata is not None:
                a[a == ds.nodata] = np.nan
            dy = abs(ds.transform.e) * 111_320.0
            dx = ds.transform.a * 111_320.0 * math.cos(math.radians(la + 0.5))
            gy, gx = np.gradient(a, dy, dx)
            sl = np.degrees(np.arctan(np.hypot(gx, gy)))
            m = tiles == t
            elev[m] = _sample(a, ds.transform, None, lng[m], lat[m])
            slope[m] = _sample(sl, ds.transform, None, lng[m], lat[m])
    log(f'  dem: {len(np.unique(tiles))} tiles')
    return elev, slope


def worldcover(lng: np.ndarray, lat: np.ndarray, groups: np.ndarray) -> np.ndarray:
    """ESA WorldCover 2021 class at each point. Reads only each district's window of the 3°x3° COG
    (at 40 m, from the file's overviews) over HTTP and caches it as .npz."""
    cls = np.full(lng.shape, np.nan)
    tile_lat = (np.floor(lat / 3) * 3).astype(int)
    tile_lng = (np.floor(lng / 3) * 3).astype(int)
    key = groups * 1_000_000 + tile_lat * 1000 + tile_lng
    env = rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='4', GDAL_HTTP_RETRY_DELAY='5')
    with env:
        for k in np.unique(key):
            m = key == k
            tla, tlo = int(tile_lat[m][0]), int(tile_lng[m][0])
            name = f'ESA_WorldCover_10m_2021_v200_N{tla:02d}E{tlo:03d}_Map.tif'
            w, s, e, n = float(lng[m].min()) - 0.01, float(lat[m].min()) - 0.01, float(lng[m].max()) + 0.01, float(lat[m].max()) + 0.01
            h = hashlib.sha1(f'{name}{w:.4f}{s:.4f}{e:.4f}{n:.4f}'.encode()).hexdigest()[:12]
            cache = RAW / 'worldcover' / f'{name[:-4]}_{h}.npz'
            if cache.exists():
                z = np.load(cache)
                arr, tr = z['arr'], rasterio.Affine(*z['tr'])
            else:
                cache.parent.mkdir(parents=True, exist_ok=True)
                with rasterio.open(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/{name}') as ds:
                    win = from_bounds(w, s, e, n, ds.transform).round_offsets().round_lengths()
                    shape = (max(1, int(win.height // 4)), max(1, int(win.width // 4)))
                    arr = ds.read(1, window=win, out_shape=shape)
                    full = ds.window_transform(win)
                    tr = full * rasterio.Affine.scale(win.width / shape[1], win.height / shape[0])
                np.savez_compressed(cache, arr=arr, tr=np.array(tr)[:6])
            cls[m] = _sample(arr, tr, 0, lng[m], lat[m])
    log(f'  worldcover: {len(np.unique(key))} windows')
    return cls


def texture_class(sand: float, silt: float, clay: float) -> str | None:
    """USDA soil texture triangle (percentages)."""
    if any(math.isnan(x) for x in (sand, silt, clay)):
        return None
    t = sand + silt + clay
    sand, silt, clay = sand * 100 / t, silt * 100 / t, clay * 100 / t
    if silt + 1.5 * clay < 15:
        return 'sand'
    if silt + 1.5 * clay >= 15 and silt + 2 * clay < 30:
        return 'loamy_sand'
    if (7 <= clay < 20 and sand > 52 and silt + 2 * clay >= 30) or (clay < 7 and silt < 50 and silt + 2 * clay >= 30):
        return 'sandy_loam'
    if 7 <= clay < 27 and 28 <= silt < 50 and sand <= 52:
        return 'loam'
    if (silt >= 50 and 12 <= clay < 27) or (50 <= silt < 80 and clay < 12):
        return 'silt_loam'
    if silt >= 80 and clay < 12:
        return 'silt'
    if 20 <= clay < 35 and silt < 28 and sand > 45:
        return 'sandy_clay_loam'
    if 27 <= clay < 40 and 20 < sand <= 45:
        return 'clay_loam'
    if 27 <= clay < 40 and sand <= 20:
        return 'silty_clay_loam'
    if clay >= 35 and sand > 45:
        return 'sandy_clay'
    if clay >= 40 and silt >= 40:
        return 'silty_clay'
    if clay >= 40 and sand <= 45 and silt < 40:
        return 'clay'
    return None


def by_cell(values: np.ndarray, cell_idx: np.ndarray, n: int, *, mask: np.ndarray | None = None, how: str = 'median') -> np.ndarray:
    """Aggregate point values per cell (NaN-aware); `mask` keeps only some points (e.g. farmland)."""
    out = np.full(n, np.nan)
    keep = ~np.isnan(values) if mask is None else (~np.isnan(values) & mask)
    order = np.argsort(cell_idx[keep], kind='stable')
    ci, v = cell_idx[keep][order], values[keep][order]
    if not len(ci):
        return out
    starts = np.flatnonzero(np.r_[True, ci[1:] != ci[:-1]])
    ends = np.r_[starts[1:], len(ci)]
    for a, b in zip(starts, ends):
        out[ci[a]] = np.median(v[a:b]) if how == 'median' else np.mean(v[a:b])
    return out


def cache_dir() -> Path:
    return RAW
