# FLARE

**Fire Intelligence for Space Exploration** · Clauders · NASA Space Apps Challenge

FLARE helps researchers explore spacecraft combustion experiments, compare reported conditions, and see where the indexed evidence runs out.

*Understand the Flames. Uncover the Unknown. Protect the Mission.*

## Run locally

Requires Node.js 22 or newer. The starter has no dependencies to install.

```sh
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Run `npm test` for API and catalog checks.

The default demo uses three explicitly fictional records in `data/demo.json`. For the research catalog, run `FLARE_MODE=research npm run dev` on macOS/Linux. In PowerShell, set `$env:FLARE_MODE = 'research'` before running `npm run dev`. The research catalog starts empty.

## Research tools

To run the Streamlit dashboard linked from the Node dashboard, install its Python dependencies and start it on port 8501:

```sh
python -m pip install -r requirements-research.txt
python -m streamlit run flare.py --server.address 127.0.0.1 --server.port 8501
```

Open [the research dashboard](http://localhost:8501/). It reads the same demo and research catalogs as the Node app and adds weighted matching, gap maps, and a downloadable Markdown report. Research gravity labels without an exact value are treated as unknown.

- **Ask FLARE** searches the bundled PDFs under `data/nasa-campaigns` and returns page-level excerpts on the first search. Set both `ANTHROPIC_API_KEY` and `FLARE_MODEL` to enable the optional checkbox for sending a question and its retrieved excerpts to Anthropic for a cited answer.
- **Flame analysis** accepts video uploads and clips placed in `data/videos`. Its threshold-based measurements default to pixels. Supply an image scale to get millimeter-based measurements.
- **Droplet data** uses the preprocessed PSI-117 CSVs already in the repository. It fits the d² law within a selected series and displays the source time unit.

## Team handoff

| Workstream | Starter | Hackathon deliverable |
| --- | --- | --- |
| Research / data | Validated JSON catalog and synthetic fixtures | Curate roughly 8–15 experiments as source material allows. Start with Saffire and BASS, record primary links and page/table/timestamp locators, and leave unreported values blank. |
| Search | Scenario validation, ranked results and per-field reasons | Review numeric tolerances and normalize source terminology with the research team. |
| Cited Q&A | Keyword retrieval with labeled excerpts and source metadata | Add document ingestion and generation over retrieved evidence. Preserve locators and abstain when evidence is insufficient. |
| Dashboard | Scenario form, ranked results, two-record comparison and evidence panel | Add study-specific measurements, plots and report export as data becomes available. |
| Coverage | Counts of full scenario matches and flags for individual parameters | Validate meaningful coverage criteria, then use the catalog to surface candidate research questions. |
| Computer vision | Optional workstream | If time permits, validate flame metrics on one sourced clip with an annotated reference and document calibration and limits. |

### Record schema

Each entry in `data/catalog.json` needs a unique `id`, a `title`, a `campaign`, a `conditions` object and an `evidence` array. Evidence entries contain `text`, a source `locator` (page, table, figure or timestamp), and an HTTPS `url`. Keep `text` traceable to the cited location. Omit unknown values or use `null`.

| Condition key | Units or format |
| --- | --- |
| `gravity` | Text such as `microgravity` |
| `oxygenPct` | Oxygen percentage |
| `pressureKpa` | kPa |
| `airflowCms` | cm/s |
| `fuel` | Consistent material name |

### API

- `GET /api/catalog` returns the active catalog and its mode.
- `POST /api/search` accepts `{"scenario":{"gravity":"microgravity","oxygenPct":21}}` and returns comparisons and coverage. Exact text matches and numeric matches within the tolerances in `public/fields.js` each add one match. Ties favor records with fewer unknown conditions, then sort by ID. These tolerances are starter values. Coverage refers to the active catalog only.
- `POST /api/ask` accepts `{"question":"What was observed in the fabric trial?"}` and returns up to three evidence excerpts ordered by keyword overlap. An empty list indicates no retrieved excerpt. The `retrieveEvidence` function in `src/catalog.js` is the starting point for adding an answer-generation provider.

All three endpoints are served from the same origin as the dashboard.
