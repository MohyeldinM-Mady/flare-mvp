# FLARE

**Fire Intelligence for Space Exploration** · Clauders · NASA Space Apps Challenge

FLARE is a research workspace for exploring spacecraft combustion experiments, comparing reported conditions, tracing observations to NASA sources, and identifying where the indexed evidence is incomplete.

*Understand the Flames. Uncover the Unknown. Protect the Mission.*

## Current workspace

The main dashboard uses React 19 and Vite 7, with a Node.js API and an optional Python analysis service.

| Page | Available features | Python required? |
| --- | --- | --- |
| Overview | Catalog counts, experiment previews, condition coverage, and source details | No |
| Experiments | Scenario search with every matching record ranked in a scrollable list, comparison of two records, and Markdown report export | No |
| Experiments: weighted analysis | Weighted numeric matching with per-record breakdowns, evidence status, and configurable gap maps | Yes |
| Evidence search | Keyword search over observations in the active catalog | No |
| Evidence search: NASA PDF reports | Page-level report retrieval and optional cited answers through Anthropic | Yes |
| Analysis lab | PSI-117 droplet burn histories, d²-law fits, and flame video measurements with CSV export | Yes |

The old static HTML dashboard has been removed. The standalone Streamlit research tools remain available as a separate interface.

## Run locally

Run commands from the repository root. The dashboard requires **Node.js 22.12 or newer**. The analysis tools also require Python 3 and pip.

```sh
npm ci
python -m pip install -r requirements-research.txt
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `npm run dev` starts the Node server, which serves the API and the React app through Vite with hot reload on the same port, and the Python analysis service on port 3001. Node restarts when imported backend files change. If Python is missing or fails to start, the web server keeps running and the analysis tools report "Analysis service unavailable".

In PowerShell, use `npm.cmd` instead of `npm` if execution policy blocks `npm.ps1`.

| Command | Starts |
| --- | --- |
| `npm run dev` | Node server with Vite hot reload, plus the Python analysis service |
| `npm run dev:web` | Node server with Vite hot reload only |
| `npm run dev:ui` | Alias for `npm run dev` |
| `npm run start:analysis` | Python analysis service only |
| `npm run build` then `npm start` | Production: Node serves the built React app from `dist/` |
| `npm run build:data` | Writes the shared catalog export for Python without starting the server (see [One catalog for Node and Python](#one-catalog-for-node-and-python)) |
| `npm test` | Node test suite in `tests/` |

### Choose a catalog

The default `research` mode loads the **15 curated NASA research records** in [data/catalog.json](data/catalog.json) plus every NASA PSI experimental table under [data/nasa-psi/](data/nasa-psi/README.md), currently **989 records** in all (see [NASA table import](#nasa-table-import)). For the **3 fictional experiments** in [data/demo.json](data/demo.json), set `FLARE_MODE=demo` before starting Node.

PowerShell:

```powershell
$env:FLARE_MODE = 'demo'
npm run dev
```

macOS/Linux:

```sh
FLARE_MODE=demo npm run dev
```

The same setting works with `npm start`. Restart Node after changing the catalog mode or catalog data. The Python service reads the catalog Node exports at startup, so weighted results use the same records as the dashboard. NASA PDF searches and PSI-117 droplet datasets do not depend on the selected catalog.

### Optional generated answers

PDF text extraction and the TF-IDF index are built on the first report search and cached in memory. Searches return up to five excerpts with source filenames, PDF page numbers, and NASA report links. Retrieval doesn't need a model API key.

For optional generated answers, set both variables before starting the Python service:

```powershell
$env:ANTHROPIC_API_KEY = 'your-api-key'
$env:FLARE_MODEL = 'your-model-id'
npm run dev
```

In Evidence search, choose **NASA PDF reports** and enable **Generate a cited answer with Anthropic**. This opt-in sends the question and retrieved excerpts to Anthropic. If generation fails, the retrieved excerpts remain available. Catalog observation search is extractive and does not use a model.

### Build and run for production

```sh
npm run build
npm start
```

Vite writes the React build to `dist/`, and Node serves it at [http://localhost:3000](http://localhost:3000). Rebuild after frontend changes. If the build is missing, the root route returns HTTP 503 with build instructions. Start the Python service separately with `npm run start:analysis` when you need the analysis features.

### Configuration

| Variable | Default | Used by |
| --- | --- | --- |
| `FLARE_MODE` | `research` | Node catalog selection (`demo` or `research`); initial catalog in Streamlit |
| `PORT`, `HOST` | `3000`, `127.0.0.1` | Node HTTP server |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Extra browser origins allowed to call the API. The server's own origin is always allowed; other origins get `403`. |
| `FLARE_DATA_DIR` | `data/` | Alternative data folder with the same layout (Node and Python) |
| `FLARE_ANALYSIS_PORT` | `3001` | Python service and Node's analysis proxy; set the same value for both when overriding it |
| `PYTHON` | `python` (Windows) / `python3` | Interpreter `npm run dev` uses for the analysis service |
| `ANTHROPIC_API_KEY` | Unset | Python's optional cited-answer generation |
| `FLARE_MODEL` | Unset | Model ID for optional cited-answer generation; also requires the API key |

Set these in the shell or process environment. The Node and Python services do not automatically load a `.env` file.

## Matching and analysis

### Catalog search

Leave scenario fields blank to exclude them from matching. Each requested condition is compared with the record:

- `match`: an exact text match, or a numeric value within tolerance
- `outside`: reported, but outside tolerance
- `unknown`: not reported (missing values are never counted as mismatches)

Records are ranked by a weighted match `score` from 0 to 100. Ties favor records with fewer unknown conditions, then sort by ID. The results list shows **every record that matches at least one condition**, in rank order, in a scrollable window with a pinned header and a *Back to top* button. The records that match none of the conditions are counted, and *Show them too* appends them below a divider.

| Condition | Tolerance |
| --- | --- |
| Oxygen concentration | ±2 percentage points |
| Pressure | ±5 kPa |
| Airflow | ±5 cm/s |

The API applies the tolerances in [src/config/ranking.config.js](src/config/ranking.config.js). The dashboard shows the same values from [src/fields.js](src/fields.js), so keep the two files in sync. The Experiments page can compare two records and export `flare-report.md`. The report includes the current search scenario, coverage, the selected records or up to three leading records, source observations, and the latest weighted analysis summary when available.

### Weighted matching and gap maps

The Python matcher combines normalized numeric differences, completeness of reported conditions, and a material match bonus. Gravity uses a logarithmic scale; the other numeric features use linear scales.

| Feature | Scenario range | Weight |
| --- | --- | --- |
| Gravity | 10⁻⁶–1 g | 3.0 |
| Oxygen | 15–50% | 2.0 |
| Pressure | 20–200 kPa | 1.5 |
| Airflow | 0–100 cm/s | 1.5 |

The evidence status is `supported`, `partially supported`, `gap`, or `insufficient data`. The heuristic distance threshold is `0.30`. Full support requires a complete numeric record with the same material and a distance below half that threshold.

Weighted results list every comparable record, meaning any record that shares a numeric condition or the material, in rank order. The table shows 25 rows at a time with *Show more* and *Show all*. Each row expands to compare the record's value with the requested one for every condition, with a normalized-difference meter and whether the material bonus applied.

Research records describe microgravity without a measured numeric acceleration, so the Python matcher leaves that dimension unknown. Only the fictional demo microgravity records receive the illustrative value of 10⁻⁶ g. The React research view defaults to an **atmospheric** gap map using oxygen, pressure, and airflow. The **all numeric conditions** map also requires reported numeric gravity. Map scope changes only the plot's required dimensions; weighted rankings still consider all four numeric features where reported.

### Droplets and flame videos

- **Droplets:** The analysis service reads the preprocessed PSI-117 CSVs, keeps experiment and simulation series distinct, and fits a line to diameter squared versus time. It reports burn rate `K = −slope` and R². A fit requires at least five valid observations and two distinct times. Unspecified source time units stay labeled as such.
- **Flame video:** Upload MP4, AVI, MOV, or MKV clips up to 50 MiB (labeled 50 MB in the UI). Choose automatic Otsu or fixed thresholding, a sample interval of 1–30 frames, and optional calibration in mm/px. The React analysis processes up to 300 sampled frames and returns a contour preview, area plot, and downloadable metrics CSV. Metrics include area, perimeter, width, height, circularity, and symmetry. Lengths and areas use pixels unless calibrated.

## Data and provenance

| Source | Current contents | Purpose |
| --- | --- | --- |
| [Demo catalog](data/demo.json) | 3 explicitly fictional records | Demonstration and API checks |
| [Research catalog](data/catalog.json) | 15 curated records from Saffire I–VI and BASS-II | Report-checked experiment records with primary citations |
| [NASA PSI tables](data/nasa-psi/README.md) | ACME, BASS, BASS-II, Saffire I–III and 9 preprocessed PSI-117 CSVs | Imported into the research catalog (974 records) and used for droplet analysis |
| [NASA campaign reports](data/nasa-campaigns/README.md) | 11 PDFs covering BASS, FLEX, Saffire, ACME, and SAME | Page-level literature search |

### Record schema

Each record in `data/catalog.json` needs a unique `id`, a `title`, a `campaign`, a `conditions` object, and a nonempty `evidence` array. Each evidence entry needs `text`, a source `locator` (page, table, figure, or timestamp), and an HTTPS `url` in research mode. Keep observations traceable to their cited location. Omit unknown conditions or use `null`.

| Condition key | Units or format |
| --- | --- |
| `gravity` | Text such as `microgravity` or `normal gravity` |
| `oxygenPct` | Oxygen percentage |
| `pressureKpa` | kPa |
| `airflowCms` | cm/s |
| `fuel` | Consistent material name |

SIBAL is the cotton–fiberglass fabric used in both Saffire and BASS-II. Where a report gives a start and end oxygen concentration, the searchable value is the starting concentration and the evidence retains the range. BASS-II pressures reported as 1 atm are stored as 101.325 kPa.

The NASA PSI-99 table lists 20 cm/s for Saffire II-6, and PSI-100 lists 30 cm/s for both Saffire III burns. The curated catalog uses the investigators' reported 25 cm/s for those tests. Conflicting oxygen estimates for Saffire II-1 remain in its evidence, while its searchable oxygen field is omitted. The BASS-II SIBAL quenching sequence omits a single searchable airflow value because airflow varied during the run. See the [NASA PSI source notes](data/nasa-psi/README.md), [Saffire I–II results](https://ntrs.nasa.gov/citations/20170008805), and [Saffire I–III results](https://doi.org/10.1016/j.combustflame.2018.10.012).

### NASA table import

In research mode, [src/repositories/catalog.repository.js](src/repositories/catalog.repository.js) reads every CSV under `data/nasa-psi/` and picks an adapter by dataset folder, as registered in [src/config/datasets.config.js](src/config/datasets.config.js):

| Dataset | Campaign | Adapter | Row identity | Conditions imported |
| --- | --- | --- | --- | --- |
| PSI-10, PSI-159 | ACME Flame Design, ACME CFI-G | `acme` | `Test` | O2 from the XO2 mole fraction (× 100), pressure from atm or bar, fuel |
| PSI-26 | BASS | `bass` | `As Run Test #` (with matrix `Test #`) | Fuel material |
| PSI-25 | BASS-II | `bass` | `Test #` | Calibrated initial O2 (% by vol), fuel material |
| PSI-98, PSI-99, PSI-100 | Saffire I–III | `saffire` | `Sample Number` | Air flow (unit from header or cell), percent O2, fuel material |
| PSI-117 | PSI-117 | `psi117` | Figure, series and source row | Study O2, pressure and fuel; one record per measured series |

Import conventions:

- Unreported values stay `null`. No table reports gravity, and BASS fan/air "display" settings are not converted to flow speeds.
- An approximate value such as `~ 21.5` is imported and flagged `oxygen-approximate`. A range such as `21.5 - 21.7` is left unset, and the label is kept in `sourceConditions`.
- Fuel is the base material named in the sample description (`PMMA`, `SIBAL`, `Nomex`, …), using the curated catalog's names. Descriptions that name no material or several stay unset, and the full label is kept as `sourceConditions.fuelLabel`.
- A blank Saffire II material repeats the sample above (2-6 is SIBAL per the NASA report) and is flagged `material-inherited-from-previous-row`.
- PSI-117 multi-fuel figures name each series by carbon number. C7, C10 and C12 map to n-heptane, n-decane and n-dodecane, and the result is flagged `fuel-from-series-carbon-number`.
- Each pressure in a pressure sweep becomes its own record, so a sweep never reads as a single fixed-pressure run.
- Axis units come only from a unit stated in the axis label, such as `Time(sec)` → `s`.
- Every imported record cites the dataset DOI from [the NASA source index](data/nasa-psi/README.md), or the figure's publication DOI for PSI-117. The locator gives the file name plus the test or sample ID and CSV row, and `investigationUrl` links the NASA PSI page.
- Non-data rows (table notes, flow-visualization entries, the BASS soot-cleaning entry) are skipped with a reason.

`GET /api/diagnostics` lists every CSV with its status:

- `indexed`: produced records
- `empty`: parsed, but produced no records
- `failed`: unreadable or malformed
- `unsupported`: no adapter registered for its dataset

Each entry also has row, record and skipped-row counts and its warnings. `GET /api/health` summarizes the counts. The importer marks imported records `verificationStatus: "nasa-table-unverified"` and leaves `data/catalog.json` as the curated, report-checked source. Imported and curated records can describe the same run with different values (see the airflow note above).

### One catalog for Node and Python

The Node importer is the only code that reads the curated JSON and the NASA tables. On startup the server writes the result, every record without measurement points, to `data/generated/catalog-research.json` (git-ignored). `npm run build:data` writes it without starting the server.

The Python analysis service and the Streamlit dashboard read that file, so weighted matching and gap maps use the same records as the API. If the file is missing, or older than `data/catalog.json`, a NASA CSV or the importer code in `src/`, Python returns `503` with instructions instead of analysing a partial catalog. Demo mode reads `data/demo.json` directly.

## HTTP API

All dashboard requests use the Node server's origin. All endpoints return JSON. Responses over 8 KB are gzip-compressed when the client sends `Accept-Encoding: gzip`, which browsers do. Errors are `{"error": "..."}` with these statuses:

- `400`: invalid input
- `403`: origin not allowed
- `404`: unknown route
- `413`: body over 64 KB
- `415`: POST without `Content-Type: application/json`
- `503`: analysis service down, or React build missing

| Endpoint | Request | Response |
| --- | --- | --- |
| `GET /api/health` | — | `{ok, mode, records, curatedRecords, csvFiles: {discovered, parsed, indexed, empty, failed, unsupported}, skippedRows, ingestionWarnings}` |
| `GET /api/diagnostics` | — | Ingestion summary (`csv`), per-file `files[]` and `warnings[]` |
| `GET /api/catalog` | — | `{mode, experiments[]}`: every record without measurement points, with `measurementCount` |
| `GET /api/experiments` | `?campaign=` (name or dataset ID such as `PSI-117`), `dataType=`, `search=`, `page=`, `pageSize=` (≤ 100) | `{mode, total, page, pageSize, experiments[]}` |
| `GET /api/experiments/:id` | — | One record without measurement points |
| `GET /api/experiments/:id/measurements` | `?series=`, `measurement=`, `limit=` (≤ 5000), `offset=` | `{experimentId, total, offset, limit, points[], evidence[], qualityFlags[]}`. Points carry `axis`, `value`, `axisLabel`, `axisUnit`, `pressureKpa`, `series` and source row and column. |
| `GET /api/metadata/filters` | — | `{campaigns, dataTypes, fuels, measurementLabels}` |
| `POST /api/search` | `{"scenario": {"gravity": "microgravity", "oxygenPct": 21}, "options": {"dataTypes": ["experiment"], "includeUnmatched": false, "limit": 100}}`. All options are optional. | `{mode, scenario, requestedRecords, totalResults, matchedResults, unmatchedResults, includesUnmatched, matches[], coverage}`. `matches` lists every record that matches at least one condition, ranked. `includeUnmatched: true` appends the rest. `limit` (≤ 10,000) only trims the list. |
| `POST /api/coverage` | Same `scenario`/`options` | `{mode, scenario, coverage}` |
| `POST /api/compare` | `{"ids": ["id-1", "id-2"]}` (2–4 distinct IDs) | `{mode, experiments[]}` |
| `POST /api/ask` | `{"question": "What was observed in the fabric trial?"}` (≤ 500 characters) | `{catalogMode, mode: "extractive", answer, citations[], note}`. Up to five citations. `answer` is `null` when citations were found, or an "Insufficient relevant evidence" message when none were. |

A scenario needs at least one of `gravity`, `oxygenPct`, `pressureKpa`, `airflowCms` or `fuel`. Numbers must be JSON numbers. Units default to %, kPa and cm/s. Override them with `oxygenUnit`, `pressureUnit` or `airflowUnit`, or per field as `{"value": 1, "unit": "atm"}`. Each match lists per-condition `comparisons` with status `match`, `outside` or `unknown`, plus a weighted `score` (0–100).

The analysis routes proxy to the Python service:

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/api/analysis/capabilities` | Whether cited-answer generation is configured |
| GET | `/api/analysis/scenario` | All comparable records with per-condition differences, evidence status, and a gap-map image |
| GET | `/api/analysis/literature?q=...` | PDF excerpts without generation |
| POST | `/api/analysis/literature` | PDF retrieval with optional generation; body: `{"question":"How did flames spread?","generate":false}` (≤ 8 KiB) |
| GET | `/api/analysis/droplets` | Dimensional PSI-117 time series, source references, and fits |
| POST | `/api/analysis/video` | Raw video bytes with query parameters `type`, `step`, `mode`, optional `threshold`, and optional `scale` |

The scenario endpoint takes these query parameters:

- `material`, `gravity_g`, `o2_pct`, `pressure_kpa` and `flow_cm_s`
- `map_scope`: `full` or `atmosphere`
- `x` and `y`: two distinct numeric feature keys, such as `o2_pct` and `pressure_kpa`

Node adds `catalog_mode` from its active catalog. If the Python service is down, the proxy returns HTTP 503 with startup instructions.

## Standalone Streamlit tools

After installing `requirements-research.txt`, run `npm run build:data` once (or start the Node server), then:

```sh
python -m streamlit run flare.py --server.address 127.0.0.1 --server.port 8501
```

Open [http://localhost:8501](http://localhost:8501). This interface runs independently of the Node server. It offers:

- catalog selection and weighted matches
- full numeric gap maps
- flame analysis
- PDF search
- droplet fits
- a downloadable Markdown report, which can include literature source locators

Streamlit also accepts local clips in `data/videos/` (create the directory when needed) and supports frame previews. Its video processing limit is 2,000 sampled frames. Its full numeric gap map requires a record with all four numeric conditions, so the research catalog can't produce that map. Use the React atmospheric map for research records without measured gravity.

The overview photograph is credited to the ISS Expedition 66 crew: [NASA Earth Observatory · ISS066-E-86970](https://science.nasa.gov/earth/earth-observatory/earths-limb-with-a-crescent-moon-150240/).

## Project layout

```text
web/                            React dashboard, styles, and image assets
src/server.js                   Node entry point: catalog export, startup log, --dev flag
src/app.js                      HTTP routes, origin checks, Vite (dev) and dist/ (production) serving
src/repositories/               Catalog loading, NASA CSV ingestion, and the export for Python
src/adapters/                   Per-dataset CSV adapters (ACME, BASS, Saffire, PSI-117)
src/services/                   Search ranking, coverage, comparison, and evidence retrieval
src/config/                     Ranking tolerances and the NASA dataset registry
src/fields.js                   Dashboard field definitions and tolerances
src/analysis-proxy.js           Requests to the loopback Python service
scripts/dev.js                  npm run dev: Node (with Vite) plus the Python service
scripts/build-catalog.js        npm run build:data
flare_research/api.py           Python analysis HTTP service
flare_research/catalog.py       Reads the shared catalog export
flare_research/scenarios.py     Weighted scenario responses and map images
flare_research/matching.py      Weighted distances, evidence status, and coverage plots
flare_research/literature.py    PDF indexing, retrieval, optional cited answers
flare_research/droplets.py      PSI-117 series selection and d²-law fits
flare_research/vision.py        Threshold segmentation and contour measurements
flare_research/dashboard.py     Standalone Streamlit interface
flare_research/report.py        Streamlit Markdown report generation
flare.py                        Streamlit entry point
data/                           Catalogs, NASA reports, and PSI source material
tests/                          Node test suite
```

## Checks and limitations

```sh
npm test
npm run build
```

The Node test suite covers:

- serving the React production build, or build instructions when it's missing
- removal of the legacy UI assets
- development startup without a restart loop
- NASA CSV ingestion and diagnostics
- the catalog export for Python
- request validation, ranking, coverage, and evidence retrieval

It does not validate the Python analyses or external answer generation.

Similarity weights, search tolerances, and gap thresholds are heuristics. Coverage describes the indexed catalog, not all published combustion research. Imported NASA table records are not report-checked. PDF retrieval uses extractable text and TF-IDF rather than OCR or semantic embeddings, and generated answers require source review. Flame segmentation detects bright contour candidates and can include reflections or other objects, so calibration and validation against known measurements are still needed for research use.
