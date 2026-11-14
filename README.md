# FLARE

**Fire Intelligence for Space Exploration** · Clauders · NASA Space Apps Challenge

FLARE helps researchers explore spacecraft combustion experiments, compare reported conditions, and see where the indexed evidence runs out.

*Understand the Flames. Uncover the Unknown. Protect the Mission.*

## Run locally

Requires Node.js 22.12 or newer. Start the React dashboard and API together:

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). React changes update through Vite live reload; Node watches the backend files. `npm run dev:ui` is an alias for the same combined development server. Run `npm test` for dashboard, API, and catalog checks. If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm`.

For a production build:

```sh
npm run build
npm start
```

The production server serves only the built React dashboard. If the build is missing, it displays instructions to build it.

The default demo uses three explicitly fictional records in `data/demo.json`. For the NASA research catalog, run `FLARE_MODE=research npm start` on macOS/Linux. In PowerShell, set `$env:FLARE_MODE = 'research'` before running `npm start`.

For weighted matching, gap maps, PDF search, PSI-117 droplet fitting, and video analysis in the React workspace, install the Python dependencies and run the analysis service in a separate terminal:

```sh
python -m pip install -r requirements-research.txt
npm run start:analysis
```

Use the same `FLARE_ANALYSIS_PORT` setting for both services if you override the default port 3001. The Experiments page includes weighted matching and a gap map. The atmospheric map uses oxygen, pressure, and airflow because the curated flight records lack measured numeric gravity. Set `ANTHROPIC_API_KEY` and `FLARE_MODEL` on the Python service to enable optional cited answer generation in Evidence Search. Users opt in before sending the question and retrieved PDF excerpts to Anthropic. Video analysis accepts clips up to 50 MB and analyzes up to 300 sampled frames. The Python service listens on loopback for local development.

The overview photograph was taken aboard the ISS by the Expedition 66 crew. [NASA Earth Observatory · ISS066-E-86970](https://science.nasa.gov/earth/earth-observatory/earths-limb-with-a-crescent-moon-150240/)

## Research tools

To run the standalone Streamlit research dashboard, install its Python dependencies and start it on port 8501:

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
| Research / data | 15 curated Saffire and BASS-II records with primary citations | Add runs from other campaigns as source material allows. |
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

### API

- `GET /api/catalog` returns the active catalog and its mode.
- `POST /api/search` accepts `{"scenario":{"gravity":"microgravity","oxygenPct":21}}` and returns comparisons and coverage. Exact text matches and numeric matches within the tolerances in `src/fields.js` each add one match. Ties favor records with fewer unknown conditions, then sort by ID. These tolerances are starter values. Coverage refers to the active catalog only.
- `POST /api/ask` accepts `{"question":"What was observed in the fabric trial?"}` and returns up to three evidence excerpts ordered by keyword overlap. An empty list indicates no retrieved excerpt. The `retrieveEvidence` function in `src/catalog.js` is the starting point for adding an answer-generation provider.

All three endpoints are served from the same origin as the dashboard.
