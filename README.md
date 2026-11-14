# FLARE

**Fire Intelligence for Space Exploration** · Clauders · NASA Space Apps Challenge

FLARE helps researchers explore spacecraft combustion experiments, compare reported conditions, and see where the indexed evidence runs out.

*Understand the Flames. Uncover the Unknown. Protect the Mission.*

## Run locally

Requires Node.js 22.12 or newer and, for the analysis tools, Python 3 with `requirements-research.txt`.

```sh
npm ci
python -m pip install -r requirements-research.txt
npm run build      # builds the React workspace into dist/
npm run dev        # starts the web/API server and the Python analysis service
```

Open [http://localhost:3000](http://localhost:3000). The Node server serves the built React app from `dist/`; without a build it falls back to the minimal dashboard in `public/`. `npm run dev` restarts the Node server when files change and also starts the analysis service on port 3001. If Python is missing or fails, the web server keeps running and the analysis tools report "Analysis service unavailable".

| Command | Starts |
| --- | --- |
| `npm run dev` | Node server (watch mode) and Python analysis service |
| `npm run dev:web` / `npm start` | Node server only (watch mode / plain) |
| `npm run start:analysis` | Python analysis service only |
| `npm run dev:ui` | Vite dev server for frontend work; proxies `/api` to port 3000, so keep the Node server running |
| `npm run build:data` | Writes the shared catalog export (see below) without starting the server |
| `npm test` | Node test suite in `tests/` |

The server defaults to the **research** catalog: the curated records in `data/catalog.json` plus every NASA CSV under `data/nasa-psi/` (see [NASA table import](#nasa-table-import)). For the three fictional demo records in `data/demo.json`, set `FLARE_MODE=demo` (PowerShell: `$env:FLARE_MODE = 'demo'`).

| Variable | Default | Purpose |
| --- | --- | --- |
| `FLARE_MODE` | `research` | `research` or `demo` |
| `PORT`, `HOST` | `3000`, `127.0.0.1` | Node server address |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Extra browser origins allowed to call the API. The server's own origin is always allowed; other origins get `403`. |
| `FLARE_DATA_DIR` | `data/` | Alternative data folder with the same layout |
| `FLARE_ANALYSIS_PORT` | `3001` | Python analysis service port; set it for both services if you change it |
| `PYTHON` | `python` (Windows) / `python3` | Interpreter `npm run dev` uses for the analysis service | The Experiments page includes weighted matching and a gap map. The atmospheric map uses oxygen, pressure, and airflow because the curated flight records lack measured numeric gravity. Set `ANTHROPIC_API_KEY` and `FLARE_MODEL` on the Python service to enable optional cited answer generation in Evidence Search. Users opt in before sending the question and retrieved PDF excerpts to Anthropic. Video analysis accepts clips up to 50 MB and analyzes up to 300 sampled frames. The Python service listens on loopback for local development.

The overview photograph was taken aboard the ISS by the Expedition 66 crew. [NASA Earth Observatory · ISS066-E-86970](https://science.nasa.gov/earth/earth-observatory/earths-limb-with-a-crescent-moon-150240/)

## Research tools

To run the standalone Streamlit research dashboard, install its Python dependencies and start it on port 8501:

```sh
python -m pip install -r requirements-research.txt
python -m streamlit run flare.py --server.address 127.0.0.1 --server.port 8501
```

Open [the research dashboard](http://localhost:8501/). It reads the same records as the Node app (`data/demo.json`, or the research export described under [NASA table import](#nasa-table-import), so run `npm run build:data` first) and adds weighted matching, gap maps, and a downloadable Markdown report. Research gravity labels without an exact value are treated as unknown.

- **Ask FLARE** searches the bundled PDFs under `data/nasa-campaigns` and returns page-level excerpts on the first search. Set both `ANTHROPIC_API_KEY` and `FLARE_MODEL` to enable the optional checkbox for sending a question and its retrieved excerpts to Anthropic for a cited answer.
- **Flame analysis** accepts video uploads and clips placed in `data/videos`. Its threshold-based measurements default to pixels. Supply an image scale to get millimeter-based measurements.
- **Droplet data** uses the preprocessed PSI-117 CSVs already in the repository. It fits the d² law within a selected series and displays the source time unit.

## Team handoff

| Workstream | Starter | Hackathon deliverable |
| --- | --- | --- |
| Research / data | 15 curated Saffire and BASS-II records with primary citations, plus every NASA PSI table imported with dataset DOIs | Add runs from other campaigns as source material allows. Register new PSI datasets in `src/config/datasets.config.js`. |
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

The initial research catalog covers selected Saffire I–VI and BASS-II flight tests. SIBAL is the cotton–fiberglass fabric used in both programs. Where a report gives a start and end oxygen concentration, the searchable value is the starting concentration and the evidence retains the reported range. BASS-II pressures reported as 1 atm are stored as 101.325 kPa. The sources describe the flight tests as microgravity without specifying a measured acceleration for each run.

The NASA PSI-99 table lists 20 cm/s for Saffire II-6, and PSI-100 lists 30 cm/s for both Saffire III burns. The catalog uses the investigators’ reported 25 cm/s for those tests. The conflicting oxygen estimates for Saffire II-1 are kept in its evidence and the searchable oxygen field is omitted. The BASS-II SIBAL quenching sequence also omits a single searchable airflow value because the experiment varied airflow during the run. [NASA PSI tables](data/nasa-psi/README.md), [Saffire I–II results](https://ntrs.nasa.gov/citations/20170008805), [Saffire I–III results](https://doi.org/10.1016/j.combustflame.2018.10.012)

### NASA table import

In research mode, `src/repositories/catalog.repository.js` reads every CSV under `data/nasa-psi/` and picks an adapter by dataset folder, as registered in `src/config/datasets.config.js`:

| Dataset | Campaign | Adapter | Row identity | Conditions imported |
| --- | --- | --- | --- | --- |
| PSI-10, PSI-159 | ACME Flame Design, ACME CFI-G | `acme` | `Test` | O2 from the XO2 mole fraction (× 100), pressure from atm or bar, fuel |
| PSI-26 | BASS | `bass` | `As Run Test #` (with matrix `Test #`) | Fuel material |
| PSI-25 | BASS-II | `bass` | `Test #` | Calibrated initial O2 (% by vol), fuel material |
| PSI-98, PSI-99, PSI-100 | Saffire I–III | `saffire` | `Sample Number` | Air flow (unit from header or cell), percent O2, fuel material |
| PSI-117 | PSI-117 | `psi117` | Figure, series and source row | Study O2, pressure and fuel; one record per measured series |

Import conventions:

- Unreported values stay `null`. Gravity is not in any table, and BASS fan/air "display" settings are not converted to flow speeds.
- An approximate value such as `~ 21.5` is imported and flagged `oxygen-approximate`. A range such as `21.5 - 21.7` is left unset, and the label is kept in `sourceConditions`.
- Fuel is the base material named in the sample description (`PMMA`, `SIBAL`, `Nomex`, …), using the curated catalog's names. Descriptions that name no material or several stay unset, and the full label is kept as `sourceConditions.fuelLabel`.
- A blank Saffire II material repeats the sample above (2-6 is SIBAL per the NASA report) and is flagged `material-inherited-from-previous-row`.
- PSI-117 multi-fuel figures name each series by carbon number. C7, C10 and C12 map to n-heptane, n-decane and n-dodecane, and the result is flagged `fuel-from-series-carbon-number`.
- Each pressure in a pressure sweep becomes its own record, so a sweep never reads as a single fixed-pressure run.
- Axis units come only from a unit stated in the axis label, such as `Time(sec)` → `s`.
- Every imported record cites the dataset DOI from [the NASA source index](data/nasa-psi/README.md), or the figure's publication DOI for PSI-117. The locator gives the file name plus the test or sample ID and CSV row, and `investigationUrl` links the NASA PSI page.
- Non-data rows (table notes, flow-visualization entries, the BASS soot-cleaning entry) are skipped with a reason.

**One catalog for Node and Python.** The Node importer is the only code that reads the curated JSON and the NASA tables. On startup the server writes the result, every record without measurement points, to `data/generated/catalog-research.json` (git-ignored). `npm run build:data` writes it without starting the server. The Python analysis service and the Streamlit dashboard read that file, so weighted matching and gap maps use the same records as the API. If the file is missing, or older than `data/catalog.json`, a NASA CSV or the importer code in `src/`, Python returns `503` with instructions instead of analysing a partial catalog. Demo mode reads `data/demo.json` directly. Weighted results return every comparable record in rank order: any record that shares a numeric condition or the material. `totalMatches` and `notComparable` give the counts. Each match carries per-condition normalized `differences` and `sameMaterial`. The page shows 25 rows at a time, with "Show more" and "Show all", and each row expands to show the record's value against the requested one for every condition.

`GET /api/diagnostics` lists every CSV with its status:

- `indexed`: produced records
- `empty`: parsed, but produced no records
- `failed`: unreadable or malformed
- `unsupported`: no adapter registered for its dataset

Each entry also has row, record and skipped-row counts and its warnings. `GET /api/health` summarizes the counts. The importer marks imported records `verificationStatus: "nasa-table-unverified"` and leaves `data/catalog.json` as the curated, report-checked source. Imported and curated records can describe the same run with different values (see the airflow note above).

### API

All endpoints return JSON. Responses over 8 KB are gzip-compressed when the client sends `Accept-Encoding: gzip`, which browsers do. Errors are `{"error": "..."}` with status `400` (invalid input), `403` (origin not allowed), `404`, `413` (body over 64 KB), `415` (POST without `Content-Type: application/json`) or `503` (analysis service down).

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
| `/api/analysis/*` | See `flare_research/api.py` | Forwarded to the Python service on `FLARE_ANALYSIS_PORT` |

A scenario needs at least one of `gravity`, `oxygenPct`, `pressureKpa`, `airflowCms` or `fuel`. Numbers must be JSON numbers. Units default to %, kPa and cm/s; override them with `oxygenUnit`, `pressureUnit` or `airflowUnit`, or per field as `{"value": 1, "unit": "atm"}`. Each match lists per-condition `comparisons` with status `match`, `outside` or `unknown`, plus a weighted `score` (0–100).

The default tolerances, in `src/config/ranking.config.js`, are ±2 percentage points of oxygen, ±5 kPa and ±5 cm/s. Ties favor records with fewer unknown conditions, then sort by ID. Coverage refers to the indexed catalog only. The dashboard shows the same tolerances from `public/fields.js`, so keep the two files in sync.
