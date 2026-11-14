"""Export the current scenario, matching results and literature citations."""

from flare_research.matching import FEATURES


def research_report(mode, query, ranked, gap, literature):
    lines = [
        "# FLARE Research Report",
        "",
        f"Catalog mode · {mode}",
        "",
        "## Scenario",
        "",
        f"- Material · {query['material']}",
        *[f"- {config[4]} · {query[field]:g}" for field, config in FEATURES.items()],
        "",
        "## Evidence coverage",
        "",
        f"- Status · {gap['status']}",
    ]
    nearest = gap["nearest"]
    if nearest is not None:
        lines.append(f"- Top comparable match · {nearest['id']} · distance {nearest['distance']:.2f}")
    lines.extend(f"- {reason}" for reason in gap["reasons"])
    lines += ["", "## Top matching records", ""]
    lines.extend(f"- {row.id} · {row.title} · similarity {row.similarity:.2f} · {row.source}"
                 for row in ranked.head(3).itertuples())
    if ranked.empty:
        lines.append("The selected catalog has no experiment records.")
    if gap["status"] == "gap":
        lines += ["", "## Research question", "",
                  "Which published experiments cover the selected combination of conditions?"]
    if literature and literature["hits"]:
        lines += ["", "## Literature search", "", literature["question"], ""]
        lines.extend(f"- {hit['source']}, PDF page {hit['page']}"
                     + (f" · [NASA report]({hit['url']})" if hit["url"] else "")
                     for hit in literature["hits"])
    lines += ["", "## Limitations", "",
              "Similarity weights and gap thresholds are heuristic. "
              "Demo records are fictional. Coverage describes the selected catalog."]
    return "\n".join(lines) + "\n"
