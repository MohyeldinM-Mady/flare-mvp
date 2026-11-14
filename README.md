# FLARE

**Fire Intelligence for Space Exploration** · Clauders · NASA Space Apps Challenge

FLARE is a research workspace for exploring spacecraft combustion experiments, comparing reported conditions, tracing observations to NASA sources, and identifying where the indexed evidence is incomplete.

*Understand the Flames. Uncover the Unknown. Protect the Mission.*

## Current workspace

The main dashboard uses React 19 and Vite 7, with a Node.js API and an optional Python analysis service.

| Page | Available features | Python required? |
| --- | --- | --- |
| Overview | Catalog counts, experiment previews, condition coverage, and source details | No |
| Experiments | Scenario search, ranked results, comparison of two records, and Markdown report export | No |
| Experiments: weighted analysis | Weighted numeric matching, evidence status, and configurable gap maps | Yes |
| Evidence search | Keyword search over observations in the active catalog | No |
| Evidence search: NASA PDF reports | Page-level report retrieval and optional cited answers through Anthropic | Yes |
| Analysis lab | PSI-117 droplet burn histories, d²-law fits, and flame video measurements with CSV export | Yes |

The old static HTML dashboard has been removed. The standalone Streamlit research tools remain available as a separate interface.

## Run locally

Run commands from the repository root. The dashboard requires **Node.js 22.12 or newer**. The optional analysis tools also require Python 3 and pip.

### Start the React dashboard

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). One command starts React and the API on the same port. Vite updates the frontend as you edit it, and Node watches imported backend files. `npm run dev:ui` is an alias for this same development server; a second frontend terminal is unnecessary.

In PowerShell, use `npm.cmd` instead of `npm` if execution policy blocks `npm.ps1`.

### Choose a catalog

The default `demo` mode loads **3 fictional experiments** from [data/demo.json](data/demo.json). To use the **15 curated NASA research records** in [data/catalog.json](data/catalog.json), set `FLARE_MODE` before starting Node.

PowerShell:

```powershell
$env:FLARE_MODE = 'research'
npm run dev
```

macOS/Linux:

```sh
FLARE_MODE=research npm run dev
```

The same setting works with `npm start`. Restart Node after changing the catalog mode or catalog data. The Python scenario endpoint receives the active mode from Node, so its results use the same catalog as the dashboard. NASA PDF searches and PSI-117 datasets are independent of the selected catalog.

### Enable the Python analysis tools

In a second terminal, install the dependencies and start the analysis service:

```sh
python -m pip install -r requirements-research.txt
npm run start:analysis
```

The service listens at `127.0.0.1:3001`. Node forwards the dashboard's `/api/analysis/*` requests to it. Weighted matching, PDF report search, droplets, and video analysis require this service; basic catalog browsing, scenario search, comparison, and report export work without it.

PDF text extraction and the TF-IDF index are built on the first report search and cached in memory. Searches return up to five excerpts with source filenames, PDF page numbers, and NASA report links. No model API key is needed for retrieval.

For optional generated answers, set both variables in the **Python service's terminal** before starting it:

```powershell
$env:ANTHROPIC_API_KEY = 'your-api-key'
$env:FLARE_MODEL = 'your-model-id'
npm run start:analysis
```

In Evidence search, choose **NASA PDF reports** and enable **Generate a cited answer with Anthropic**. This opt-in sends the question and retrieved excerpts to Anthropic. If generation fails, the retrieved excerpts remain available. Catalog observation search is extractive and does not use a model.

### Build and run for production

```sh
npm run build
npm start
```

Vite writes the React build to `dist/`, and Node serves it at [http://localhost:3000](http://localhost:3000). Rebuild after frontend changes. If the build is missing, the root route returns HTTP 503 with build instructions. Start the Python service separately when analysis features are needed.

### Configuration

| Variable | Default | Used by |
| --- | --- | --- |
| `FLARE_MODE` | `demo` | Node catalog selection; initial catalog selection in Streamlit. Accepts `demo` or `research`. |
| `PORT` | `3000` | Node HTTP server |
| `HOST` | `127.0.0.1` | Node bind address |
| `FLARE_ANALYSIS_PORT` | `3001` | Python service and Node analysis proxy; set the same value in both terminals when overriding it. |
| `ANTHROPIC_API_KEY` | Unset | Python's optional cited-answer generation |
| `FLARE_MODEL` | Unset | Model ID for optional cited-answer generation; also requires the API key. |

Set these in the shell or process environment. The Node and Python services do not automatically load a `.env` file.

## Matching and analysis

### Catalog search

Leave scenario fields blank to exclude them from matching. Each exact text match or numeric match within tolerance adds one match. Ties favor records with fewer unknown requested conditions, then sort by ID. Missing values remain unknown rather than counting as mismatches.

The shared definitions in [src/fields.js](src/fields.js) use these numeric tolerances:

| Condition | Tolerance |
| --- | --- |
| Oxygen concentration | ±2 percentage points |
| Pressure | ±5 kPa |
| Airflow | ±5 cm/s |

The Experiments page can compare two records and export `flare-report.md`. The report includes the current search scenario, coverage, selected records or up to three leading records, source observations, and the latest weighted analysis summary when available.

### Weighted matching and gap maps

The Python matcher combines normalized numeric differences, completeness of reported conditions, and a material match bonus. Gravity uses a logarithmic scale; the other numeric features use linear scales.

| Feature | Scenario range | Weight |
| --- | --- | --- |
| Gravity | 10⁻⁶–1 g | 3.0 |
| Oxygen | 15–50% | 2.0 |
| Pressure | 20–200 kPa | 1.5 |
| Airflow | 0–100 cm/s | 1.5 |

The evidence status is `supported`, `partially supported`, `gap`, or `insufficient data`. The heuristic distance threshold is `0.30`; full support requires a complete numeric record with the same material and a distance below half that threshold.

Research records describe microgravity without a measured numeric acceleration, so the Python matcher leaves that dimension unknown. Only fictional demo microgravity records receive the illustrative value of 10⁻⁶ g. The React research view defaults to an **atmospheric** gap map using oxygen, pressure, and airflow. The **all numeric conditions** map additionally requires reported numeric gravity. Map scope changes the plot's required dimensions; weighted rankings still consider all four numeric features where reported.

### Droplets and flame videos

- **Droplets:** The analysis service reads the preprocessed PSI-117 CSVs, keeps experiment and simulation series distinct, and fits a line to diameter squared versus time. It reports burn rate `K = −slope` and R². A fit requires at least five valid observations and two distinct times. Unspecified source time units stay labeled as such.
- **Flame video:** Upload MP4, AVI, MOV, or MKV clips up to 50 MiB (labeled 50 MB in the UI). Choose automatic Otsu or fixed thresholding, a sample interval of 1–30 frames, and optional calibration in mm/px. The React analysis processes up to 300 sampled frames and returns a contour preview, area plot, and downloadable metrics CSV. Metrics include area, perimeter, width, height, circularity, and symmetry. Lengths and areas use pixels unless calibrated.

## Data and provenance

| Source | Current contents | Purpose |
| --- | --- | --- |
| [Demo catalog](data/demo.json) | 3 explicitly fictional records | Demonstration and API checks |
| [Research catalog](data/catalog.json) | 15 curated records from Saffire I–VI and BASS-II | Experiment browsing, matching, and cited observations |
| [NASA campaign reports](data/nasa-campaigns/README.md) | 11 PDFs covering BASS, FLEX, Saffire, ACME, and SAME | Page-level literature search |
| [NASA PSI source files](data/nasa-psi/README.md) | Investigation tables and metadata, including 9 preprocessed PSI-117 CSVs | Curation and droplet analysis |

Having a campaign's PDFs or PSI files in the repository does not mean its experiments have been added to the curated catalog.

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

The NASA PSI-99 table lists 20 cm/s for Saffire II-6, and PSI-100 lists 30 cm/s for both Saffire III burns. The catalog uses the investigators' reported 25 cm/s for those tests. Conflicting oxygen estimates for Saffire II-1 remain in its evidence, while its searchable oxygen field is omitted. The BASS-II SIBAL quenching sequence omits a single searchable airflow value because airflow varied during the run. See the [NASA PSI source notes](data/nasa-psi/README.md), [Saffire I–II results](https://ntrs.nasa.gov/citations/20170008805), and [Saffire I–III results](https://doi.org/10.1016/j.combustflame.2018.10.012).

The overview photograph is credited to the ISS Expedition 66 crew: [NASA Earth Observatory · ISS066-E-86970](https://science.nasa.gov/earth/earth-observatory/earths-limb-with-a-crescent-moon-150240/).

## HTTP API

All dashboard requests use the Node server's origin. The analysis routes below proxy to Python.

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/api/catalog` | Active catalog mode and experiment records |
| POST | `/api/search` | Scenario ranking, per-field comparisons, and catalog coverage; body: `{"scenario":{"gravity":"microgravity","oxygenPct":21}}` |
| POST | `/api/ask` | Up to three catalog excerpts ranked by keyword overlap; body: `{"question":"What was observed in the fabric trial?"}` |
| GET | `/api/analysis/capabilities` | Whether cited-answer generation is configured |
| GET | `/api/analysis/scenario` | Weighted results, evidence status, and a gap-map image |
| GET | `/api/analysis/literature?q=...` | PDF excerpts without generation |
| POST | `/api/analysis/literature` | PDF retrieval with optional generation; body: `{"question":"How did flames spread?","generate":false}` |
| GET | `/api/analysis/droplets` | Dimensional PSI-117 time series, source references, and fits |
| POST | `/api/analysis/video` | Raw video bytes with query parameters `type`, `step`, `mode`, optional `threshold`, and optional `scale` |

The scenario endpoint takes `material`, `gravity_g`, `o2_pct`, `pressure_kpa`, `flow_cm_s`, `map_scope` (`full` or `atmosphere`), and distinct `x`/`y` feature names in the query string. Axis names use the numeric feature keys, such as `o2_pct` and `pressure_kpa`. Node supplies `catalog_mode` from its active catalog.

Questions are limited to 500 characters. Node's catalog JSON endpoints and the PDF-search POST endpoint accept bodies up to 8 KiB. An unavailable Python service produces HTTP 503 with startup instructions. Unknown API routes return HTTP 404.

## Standalone Streamlit tools

After installing `requirements-research.txt`, run:

```sh
python -m streamlit run flare.py --server.address 127.0.0.1 --server.port 8501
```

Open [http://localhost:8501](http://localhost:8501). This interface runs independently of the Node server and offers catalog selection, weighted matches, full numeric gap maps, flame analysis, PDF search, droplets, and a downloadable Markdown report. Its report can include literature source locators.

Streamlit also accepts local clips in `data/videos/` (create the directory when needed) and supports frame previews. Its video processing limit is 2,000 sampled frames. Its full numeric gap map requires a record with all four numeric conditions, so the current research catalog cannot produce that map; use the React atmospheric map for research records without measured gravity.

## Project layout

```text
web/                         React dashboard, styles, and image assets
src/server.js                Node API, Vite integration, production asset serving
src/catalog.js               Catalog validation, scenario search, excerpt retrieval
src/fields.js                Shared catalog field definitions and tolerances
src/analysis-proxy.js        Requests to the loopback Python service
flare_research/api.py        Python analysis HTTP service
flare_research/scenarios.py  Weighted scenario responses and map images
flare_research/matching.py   Weighted distances, evidence status, and coverage plots
flare_research/literature.py PDF indexing, retrieval, optional cited answers
flare_research/droplets.py   PSI-117 series selection and d²-law fits
flare_research/vision.py     Threshold segmentation and contour measurements
flare_research/dashboard.py Standalone Streamlit interface
flare_research/report.py    Streamlit Markdown report generation
flare.py                     Streamlit entry point
data/                        Catalogs, NASA reports, and PSI source material
test/flare.test.js            Dashboard, watcher, catalog, and API checks
```

## Checks and limitations

```sh
npm test
npm run build
```

The Node test suite checks React production serving or missing-build instructions, removal of legacy UI assets, development startup without a restart loop, request validation, ranking, coverage, and evidence retrieval. It does not validate the Python analyses or external answer generation.

Similarity weights, search tolerances, and gap thresholds are heuristics. Coverage describes the selected catalog, not all published combustion research. PDF retrieval uses extractable text and TF-IDF rather than OCR or semantic embeddings. Generated answers require source review. Flame segmentation detects bright contour candidates and can include reflections or other objects; calibration and validation against known measurements are still needed for research use.
