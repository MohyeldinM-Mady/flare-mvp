"""Weighted scenario evidence and plots for the React workspace."""

from base64 import b64encode
from io import BytesIO
import json
import math

from flare_research.catalog import load_catalog
from flare_research.matching import FEATURES, GAP_THRESHOLD, coverage_plot, gap_report, plt, rank


def analyze_scenario(catalog_mode, params):
    if catalog_mode not in ("demo", "research"):
        raise ValueError("Invalid catalog mode.")
    material = params.get("material", "").strip()
    if not 1 <= len(material) <= 100:
        raise ValueError("Enter a fuel material.")
    dimensions = tuple(FEATURES)
    if params.get("map_scope") == "atmosphere":
        dimensions = tuple(field for field in FEATURES if field != "gravity_g")
    x, y = params.get("x"), params.get("y")
    if x == y or x not in dimensions or y not in dimensions:
        raise ValueError("Choose two different axes within the selected map scope.")

    query = {"material": material}
    for field, (_, _, low, high, label) in FEATURES.items():
        value = float(params.get(field, "nan"))
        if not math.isfinite(value) or not low <= value <= high:
            raise ValueError(f"{label} must be between {low:g} and {high:g}.")
        query[field] = value

    catalog = load_catalog(catalog_mode)
    ranked = rank(catalog, query)
    gap = gap_report(ranked)
    nearest = gap.pop("nearest")
    if nearest is not None:
        gap["nearest"] = {"id": nearest["id"], "title": nearest["title"],
                          "distance": float(nearest["distance"])}

    image = None
    with plt.style.context("dark_background"):
        figure = coverage_plot(catalog, query, x, y, dimensions=dimensions)
        if figure is not None:
            try:
                buffer = BytesIO()
                figure.savefig(buffer, format="png", dpi=130, facecolor="#11151f")
                image = "data:image/png;base64," + b64encode(buffer.getvalue()).decode("ascii")
            finally:
                plt.close(figure)

    return {"mode": catalog_mode, "scenario": query, **weighted_matches(ranked),
            "indexedRecords": len(catalog), "gap": gap, "mapImage": image,
            "mapDimensions": dimensions, "threshold": GAP_THRESHOLD}


def weighted_matches(ranked):
    """Every comparable record in rank order, with per-condition normalized differences.

    A record is comparable when it shares at least one numeric condition with the scenario or
    uses the same material; the rest are counted, not listed. The page reveals rows in steps.
    """
    comparable = ranked[(ranked["known_conditions"] > 0) | ranked["same_material"]]
    columns = ["id", "title", "campaign", "material", "known_conditions", "similarity", "same_material",
               *(f"d_{field}" for field in FEATURES)]
    matches = []
    for row in json.loads(comparable[columns].to_json(orient="records")):
        row["sameMaterial"] = row.pop("same_material")
        row["differences"] = {field: row.pop(f"d_{field}") for field in FEATURES}
        matches.append(row)
    return {"matches": matches, "totalMatches": len(ranked), "notComparable": len(ranked) - len(comparable)}
