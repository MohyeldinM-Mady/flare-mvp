"""PSI-117 data selection and d²-law fits."""

import numpy as np
import pandas as pd

from flare_research.catalog import DATA

DROPLET_DIR = DATA / "nasa-psi" / "PSI-117" / "preprocessed data"


def droplet_histories(data):
    """Keep experiment and simulation series, figures and measurement columns distinct."""
    measurements = (
        ("time_s", "droplet_diameter_mm", False, "s"),
        ("time_unit_unspecified", "droplet_diameter_squared_mm2", True, "source time unit"),
    )
    series = {}
    for time_col, diameter_col, squared, time_unit in measurements:
        if not {time_col, diameter_col}.issubset(data.columns):
            continue
        rows = data.dropna(subset=[time_col, diameter_col])
        columns = ["reference_figure", "study_fuel", "series_type", "series",
                   "source_axis_column", "source_measurement_column"]
        for key, group in rows.groupby(columns, dropna=False, sort=False):
            figure, fuel, kind, name, axis, measurement = key
            label = f"Figure {figure} · {fuel} · {kind} · {name} · columns {axis}/{measurement}"
            time = pd.to_numeric(group[time_col], errors="coerce")
            diameter = pd.to_numeric(group[diameter_col], errors="coerce")
            diameter_sq = diameter if squared else diameter.where(diameter > 0) ** 2
            points = pd.DataFrame({"time": time, "diameter_sq_mm2": diameter_sq})
            points = points[np.isfinite(points).all(axis=1) & points["diameter_sq_mm2"].gt(0)]
            series[label] = (points.sort_values("time"), time_unit)
    return series


def fit_k(points):
    t = points["time"].to_numpy()
    squared = points["diameter_sq_mm2"].to_numpy()
    if len(t) < 5 or np.unique(t).size < 2:
        return None
    slope, intercept = np.polyfit(t - t.min(), squared, 1)
    total = np.sum((squared - squared.mean()) ** 2)
    error = np.sum((squared - (slope * (t - t.min()) + intercept)) ** 2)
    return {"K": -slope, "r2": 1 - error / total if total > 0 else None}
