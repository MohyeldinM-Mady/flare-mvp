"""Weighted scenario matching and gap plots adapted from Baher's prototype."""

import matplotlib
import numpy as np

matplotlib.use("Agg")
from matplotlib import pyplot as plt

FEATURES = {
    "gravity_g": ("log", 3.0, 1e-6, 1.0, "Gravity (g)"),
    "o2_pct": ("lin", 2.0, 15.0, 50.0, "Oxygen (%)"),
    "pressure_kpa": ("lin", 1.5, 20.0, 200.0, "Pressure (kPa)"),
    "flow_cm_s": ("lin", 1.5, 0.0, 100.0, "Flow (cm/s)"),
}
GAP_THRESHOLD = 0.30
WEIGHTS = np.array([feature[1] for feature in FEATURES.values()])
WEIGHT_NORM = np.linalg.norm(WEIGHTS)


def normalize(field, values):
    scale, _, low, high, _ = FEATURES[field]
    values = np.asarray(values, dtype=float)
    if scale == "log":
        values = np.log10(np.clip(values, 1e-12, None))
        low, high = np.log10([low, high])
    return (values - low) / (high - low)


def distances(catalog, query):
    differences = np.column_stack([
        np.abs(normalize(field, catalog[field]) - normalize(field, query[field]))
        for field in FEATURES
    ])
    known = np.isfinite(differences)
    weighted = np.where(known, differences, 0) * WEIGHTS
    known_norm = np.sqrt(known @ (WEIGHTS ** 2))
    distance = np.divide(np.linalg.norm(weighted, axis=1), known_norm,
                         out=np.full(len(catalog), np.nan), where=known_norm > 0)
    return differences, known, distance, known_norm / WEIGHT_NORM


def rank(catalog, query, material_bonus=0.15):
    differences, known, distance, coverage = distances(catalog, query)
    result = catalog.copy()
    material = result["material"].astype("string").str.strip().str.casefold()
    same_material = material.eq(query["material"].strip().casefold()).to_numpy(dtype=bool, na_value=False)
    result["distance"] = distance
    result["known_conditions"] = known.sum(axis=1)
    result["same_material"] = same_material
    result["similarity"] = (
        np.nan_to_num((1 - distance).clip(0, 1)) * coverage * (1 - material_bonus)
        + same_material * material_bonus
    )
    for column, values in zip(FEATURES, differences.T):
        result[f"d_{column}"] = values
    return result.sort_values(["similarity", "known_conditions", "id"], ascending=[False, False, True])


def gap_report(ranked, threshold=GAP_THRESHOLD):
    candidates = ranked[ranked["distance"].notna()]
    if candidates.empty:
        return {"status": "insufficient data", "nearest": None, "reasons": [
            "No catalog record has a comparable numeric condition."
        ]}

    nearest = candidates.iloc[0]
    complete = candidates["known_conditions"].eq(len(FEATURES))
    supported = complete & candidates["same_material"] & candidates["distance"].lt(threshold * 0.5)
    nearby = candidates["distance"].lt(threshold)
    if supported.any():
        status = "supported"
    elif nearby.any():
        status = "partially supported"
    elif complete.any():
        status = "gap"
    else:
        status = "insufficient data"

    reasons = []
    if not ranked["same_material"].any():
        reasons.append("No catalog record uses the selected material.")
    if nearest["known_conditions"] < len(FEATURES):
        reasons.append("Some conditions are missing from the top comparable record.")
    worst = max(FEATURES, key=lambda field: (nearest[f"d_{field}"]
                                            if np.isfinite(nearest[f"d_{field}"]) else -1))
    if nearest[f"d_{worst}"] > threshold:
        reasons.append(f"Largest reported difference for {nearest['id']} is {FEATURES[worst][4]}.")
    return {"status": status, "nearest": nearest, "reasons": reasons}


def coverage_plot(catalog, query, x, y, threshold=GAP_THRESHOLD, dimensions=tuple(FEATURES)):
    records = catalog.dropna(subset=list(dimensions))
    if records.empty:
        return None
    axes = [np.geomspace(low, high, 70) if scale == "log" else np.linspace(low, high, 70)
            for scale, _, low, high, _ in (FEATURES[x], FEATURES[y])]
    gx, gy = np.meshgrid(*axes)
    distance = np.full_like(gx, np.inf)
    scenario = {**query, x: gx, y: gy}
    weights = {field: FEATURES[field][1] for field in dimensions}
    norm = np.linalg.norm(list(weights.values()))
    for record in records.itertuples(index=False):
        squares = [(weight * (normalize(field, getattr(record, field))
                              - normalize(field, scenario[field]))) ** 2
                   for field, weight in weights.items()]
        distance = np.minimum(distance, np.sqrt(sum(squares)) / norm)

    figure, ax = plt.subplots(figsize=(6.5, 4.8), layout="constrained")
    levels = np.linspace(0, max(distance.max(), threshold * 1.5), 12)
    shaded = ax.contourf(gx, gy, distance, levels=levels, cmap="RdYlGn_r")
    if distance.min() < threshold < distance.max():
        ax.contour(gx, gy, distance, levels=[threshold], colors="black", linestyles="--")
    ax.scatter(records[x], records[y], facecolor="white", edgecolor="black", label="Catalog records")
    ax.scatter(query[x], query[y], marker="*", c="blue", s=160, label="Scenario")
    for field, set_scale in ((x, ax.set_xscale), (y, ax.set_yscale)):
        if FEATURES[field][0] == "log":
            set_scale("log")
    ax.set(xlabel=FEATURES[x][4], ylabel=FEATURES[y][4])
    ax.legend(loc="upper right")
    figure.colorbar(shaded, label="Distance to closest complete record")
    return figure
