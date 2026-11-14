"""Adapt FLARE's indexed catalog to the weighted scenario matcher.

Research mode reads data/generated/catalog-research.json, which the Node server writes on
startup (or `npm run build:data` writes on demand). It holds the curated records plus every
imported NASA PSI table record, so Python analyses see exactly what the API serves. Demo mode
reads data/demo.json directly; it has no import step.
"""

import json
import os
from pathlib import Path

import pandas as pd

PROJECT = Path(__file__).resolve().parents[1]
DATA = Path(os.getenv("FLARE_DATA_DIR") or PROJECT / "data")
EXPORT_VERSION = 1
GRAVITY_G = {"normal gravity": 1.0, "earth gravity": 1.0, "earth": 1.0}
CONDITION_FIELDS = {"oxygenPct": "o2_pct", "pressureKpa": "pressure_kpa", "airflowCms": "flow_cm_s"}
COLUMNS = ["id", "title", "campaign", "material", "gravity_g", *CONDITION_FIELDS.values(), "source"]


class CatalogUnavailable(RuntimeError):
    """The shared research catalog export is missing, unreadable or older than its sources."""


def export_path(mode):
    return DATA / "generated" / f"catalog-{mode}.json"


def _export_sources():
    """Files whose changes alter the indexed catalog: curated records, NASA CSVs and the importer."""
    yield DATA / "catalog.json"
    yield from (DATA / "nasa-psi").rglob("*.csv")
    for folder in ("adapters", "config", "repositories", "utils"):
        yield from (PROJECT / "src" / folder).glob("*.js")


def read_research_export():
    path = export_path("research")
    hint = "Start the web server (npm run dev) or run npm run build:data."
    try:
        generated = path.stat().st_mtime
    except FileNotFoundError:
        raise CatalogUnavailable(f"The research catalog has not been exported yet. {hint}") from None
    stale = [source for source in _export_sources() if source.exists() and source.stat().st_mtime > generated]
    if stale:
        raise CatalogUnavailable(
            f"The research catalog export is older than {stale[0].relative_to(PROJECT)}. {hint}")
    try:
        export = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise CatalogUnavailable(f"The research catalog export could not be read ({error}). {hint}") from None
    if export.get("version") != EXPORT_VERSION or export.get("mode") != "research":
        raise CatalogUnavailable(f"The research catalog export has an unexpected format. {hint}")
    return export["records"]


def load_catalog(mode):
    if mode == "research":
        records = read_research_export()
    elif mode == "demo":
        records = json.loads((DATA / "demo.json").read_text(encoding="utf-8"))
    else:
        raise ValueError("Invalid catalog mode.")
    rows = []
    for record in records:
        conditions = record["conditions"]
        gravity = conditions.get("gravity")
        gravity_g = GRAVITY_G.get(str(gravity).strip().casefold())
        if isinstance(gravity, (float, int)):
            gravity_g = gravity
        elif mode == "demo" and gravity == "microgravity":
            gravity_g = 1e-6
        source = next(iter(record["evidence"]), {})
        rows.append({
            "id": record["id"],
            "title": record["title"],
            "campaign": record["campaign"],
            "material": conditions.get("fuel"),
            "gravity_g": gravity_g,
            **{field: conditions.get(key) for key, field in CONDITION_FIELDS.items()},
            "source": source.get("url") or source.get("locator", ""),
        })
    return pd.DataFrame(rows, columns=COLUMNS)
