"""Adapt FLARE's shared JSON catalog to the weighted scenario matcher."""

import json
from pathlib import Path

import pandas as pd

DATA = Path(__file__).resolve().parents[1] / "data"
GRAVITY_G = {"normal gravity": 1.0, "earth gravity": 1.0}
CONDITION_FIELDS = {"oxygenPct": "o2_pct", "pressureKpa": "pressure_kpa", "airflowCms": "flow_cm_s"}
COLUMNS = ["id", "title", "campaign", "material", "gravity_g", *CONDITION_FIELDS.values(), "source"]


def load_catalog(mode):
    filename = {"demo": "demo.json", "research": "catalog.json"}[mode]
    records = json.loads((DATA / filename).read_text(encoding="utf-8"))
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
