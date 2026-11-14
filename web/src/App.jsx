import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine, ArrowRight, ArrowUp, ArrowUpRight, BookOpen, ChartNoAxesCombined, ChevronDown,
  CircleHelp, Database, FlaskConical, Flame, LayoutGrid, Orbit, Radar, Search,
  SlidersHorizontal, X,
} from 'lucide-react';
import horizon from './assets/orbital-horizon.jpg';
import { api, defaultScenario, displayFuel, download, fieldKeys, fields, formatValue, post } from './data.js';
import { Analysis, Evidence } from './ResearchTools.jsx';
import { WeightedScenario } from './WeightedScenario.jsx';

const navigation = [
  ['overview', 'Overview', LayoutGrid],
  ['experiments', 'Experiments', FlaskConical],
  ['evidence', 'Evidence search', BookOpen],
  ['analysis', 'Analysis lab', ChartNoAxesCombined],
];
const titles = Object.fromEntries(navigation.map(([id, label]) => [id, label]));
const photoSource = 'https://science.nasa.gov/earth/earth-observatory/earths-limb-with-a-crescent-moon-150240/';
const getPage = () => Object.hasOwn(titles, location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const fuelLabel = displayFuel;

function Sidebar({ page, mode }) {
  return <aside className="sidebar">
    <a className="brand" href="#overview" aria-label="FLARE home">
      <span className="brand-icon"><Flame size={23} fill="currentColor" /></span>
      <span><strong>FLARE</strong><small>SPACE FIRE RESEARCH</small></span>
    </a>
    <nav aria-label="Workspace" className="navigation">
      <div className="nav-label">WORKSPACE</div>
      {navigation.map(([id, label, Icon]) => <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}>
        <Icon size={18} /><span>{label}</span>{page === id && <i aria-hidden="true" />}
      </a>)}
    </nav>
    <div className="sidebar-bottom">
      <a href="https://ntrs.nasa.gov/" target="_blank" rel="noreferrer"><CircleHelp size={16} /> NASA source archive <ArrowUpRight size={13} /></a>
      <div className="catalog-status"><span className="status-dot" /><span>
        <strong>{mode === 'research' ? 'Research catalog' : mode === 'demo' ? 'Demo catalog' : 'Catalog'}</strong>
        <small>{mode === 'research' ? 'Curated records + NASA PSI tables' : mode === 'demo' ? 'Fictional sample data' : 'Connecting to FLARE'}</small>
      </span></div>
    </div>
  </aside>;
}

function Hero() {
  return <section className="hero" aria-labelledby="hero-title">
    <img src={horizon} alt="" className="hero-image" />
    <div className="hero-content">
      <div className="eyebrow"><Orbit size={15} /> MICROGRAVITY RESEARCH</div>
      <h1 id="hero-title">Fire beyond<br /><em>Earth.</em></h1>
      <p>Explore spacecraft combustion experiments, compare conditions, and trace findings back to NASA sources.</p>
      <a className="button primary" href="#experiments">Explore experiments <ArrowRight size={16} /></a>
    </div>
    <a className="photo-credit" href={photoSource} target="_blank" rel="noreferrer">ISS PHOTOGRAPHY · NASA <ArrowUpRight size={11} /></a>
  </section>;
}

function Stats({ records }) {
  const campaigns = new Set(records.map((record) => record.campaign));
  const fuels = new Set(records.map((record) => record.conditions.fuel).filter(Boolean));
  const entries = [
    [Database, records.length, 'Experiments', 'Indexed trial records', 'orange'],
    [Orbit, campaigns.size, 'Campaigns', 'Flight investigations', 'purple'],
    [FlaskConical, fuels.size, 'Fuel materials', 'Distinct catalog materials', 'blue'],
  ];
  return <div className="stat-grid">
    {entries.map(([Icon, count, label, note, color]) => <section className="stat panel" key={label}>
      <span className={`icon-tile ${color}`}><Icon size={19} /></span>
      <div><div className="stat-value">{count}</div><h2>{label}</h2><p>{note}</p></div>
    </section>)}
  </div>;
}

function Coverage({ records, result }) {
  const metrics = [
    ['oxygenPct', 'Oxygen concentration'],
    ['pressureKpa', 'Ambient pressure'],
    ['airflowCms', 'Airflow speed'],
    ['gravity', 'Gravity condition'],
  ];
  return <section className="panel coverage">
    <header className="section-heading"><span className="icon-tile purple"><Radar size={19} /></span>
      <div><h2>Condition coverage</h2><p>Reported across the catalog</p></div>
    </header>
    <div className="bars">{metrics.map(([key, label]) => {
      const known = records.filter(({ conditions }) => conditions[key] != null).length;
      return <div className="bar-item" key={key}>
        <div><span>{label}</span><span className="mono">{known}<span className="muted">/{records.length}</span></span></div>
        <progress aria-label={label} value={known} max={records.length || 1} />
      </div>;
    })}</div>
    {result ? <div className="coverage-note">
      <strong>{result.coverage.fullMatches ?? '—'} full scenario matches</strong>
      <p>{result.coverage.fieldsWithoutMatches.length
        ? `No reported match for ${result.coverage.fieldsWithoutMatches.map((key) => fields[key].label.toLowerCase()).join(', ')}.`
        : 'Coverage is based on the conditions included in your search.'}</p>
    </div> : <a href="#experiments" className="cover-link">Check a scenario <ArrowRight size={15} /></a>}
  </section>;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function ExperimentTable({ rows, search, showUnmatched, busy, selected, toggle, overview, inspect }) {
  // The results table is a scrollable window (sticky header) rather than one ~1000-row page.
  const scroller = useRef(null);
  const [scrolled, setScrolled] = useState(false);
  const ranked = Boolean(search);
  const order = ranked
    ? `Ranked by match to your scenario · ${plural(search.matchedResults, 'record')} match at least one condition` +
      (search.includesUnmatched && search.unmatchedResults ? `, then ${search.unmatchedResults} with no match` : '')
    : `${rows.length} records in catalog order · run a search to rank them`;
  const firstUnmatched = search?.includesUnmatched ? rows.findIndex(({ matched }) => matched === 0) : -1;
  const columns = 8 + (ranked ? 1 : 0);
  function backToTop() {
    scroller.current.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    scroller.current.focus({ preventScroll: true });
  }
  return <section className={`panel experiments${overview ? '' : ' results-window'}`}>
    <header className="section-heading table-header"><div><h2>{overview ? 'Experiment catalog' : 'Experiment results'}</h2>
      <p>{overview ? 'Browse indexed combustion trials.' : <>{order}<span className="heading-hint"> · Select up to two to compare.</span></>}</p></div>
      {overview && <a href="#experiments" className="button secondary">View catalog <ArrowRight size={15} /></a>}
    </header>
    <div className="table-scroll" ref={overview ? undefined : scroller}
      {...(overview ? {} : { tabIndex: 0, role: 'region', 'aria-label': `Experiment results, ${ranked ? 'ranked' : 'catalog order'}, scrollable`,
        onScroll: (event) => setScrolled(event.currentTarget.scrollTop > 320) })}><table>
      <thead><tr>{ranked && <th scope="col" className="rank-cell">#</th>}{!overview && <th scope="col" className="check-cell">Compare</th>}<th scope="col" className="title-cell">Experiment</th>
        <th scope="col">Fuel</th><th scope="col">O₂</th><th scope="col">Pressure</th>
        {!overview && <><th scope="col">Airflow</th><th scope="col">Matches</th></>}<th scope="col"><span className="sr-only">Details</span></th></tr></thead>
      <tbody>{rows.map(({ experiment: record, matched, comparisons }, index) => <Fragment key={record.id}>
        {index === firstUnmatched && <tr className="divider-row"><td colSpan={columns}>
          {plural(search.unmatchedResults, 'record')} below match none of your conditions (outside tolerance or not reported)</td></tr>}
        <tr className={ranked && matched === 0 ? 'unmatched-row' : undefined}>
        {ranked && <td className="metric-cell rank-cell">{index + 1}</td>}
        {!overview && <td className="check-cell"><label className="check-hit"><input aria-label={`Compare ${record.title}`} type="checkbox" checked={selected.includes(record.id)}
          disabled={!selected.includes(record.id) && selected.length >= 2} onChange={() => toggle(record.id)} /></label></td>}
        <td className="title-cell"><button className="record-link" onClick={() => inspect(record)}>{record.title}</button><small>{record.campaign}</small></td>
        <td>{record.conditions.fuel
          ? <span className="badge">{fuelLabel(record.conditions.fuel)}</span>
          : <span className="badge unknown-badge">Unknown</span>}</td>
        {['oxygenPct', 'pressureKpa', ...(!overview ? ['airflowCms'] : [])].map((key) => <td className="metric-cell" key={key}>
          {formatValue(key, record.conditions[key])}</td>)}
        {!overview && <td className="metric-cell">{comparisons?.length ? `${matched}/${comparisons.length}` : '—'}</td>}
        <td><button className="row-arrow" aria-label={`Open ${record.title}`} onClick={() => inspect(record)}><ArrowUpRight size={16} /></button></td>
      </tr></Fragment>)}</tbody>
    </table>
    {ranked && !search.includesUnmatched && search.unmatchedResults > 0 && <div className="list-end">
      <p>{rows.length ? 'End of matching records. ' : 'No record matches any of your conditions. '}
        {plural(search.unmatchedResults, 'record')} match none of your conditions.</p>
      <button type="button" className="button secondary" disabled={busy} onClick={showUnmatched}>
        {busy ? 'Loading…' : 'Show them too'}</button>
    </div>}
    </div>
    {!rows.length && !ranked && <p className="empty">No experiments are available in this catalog.</p>}
    {!overview && scrolled && <button type="button" className="button secondary back-to-top" onClick={backToTop}>
      <ArrowUp size={15} /> Back to top</button>}
  </section>;
}

function Details({ record, close }) {
  useEffect(() => {
    const dialog = document.querySelector('#experiment-detail');
    dialog.showModal();
  }, []);
  return <dialog id="experiment-detail" onClose={close} className="detail">
    <div className="detail-header"><span className="eyebrow">{record.campaign}</span>
      <form method="dialog"><button className="row-arrow" aria-label="Close experiment details"><X size={22} /></button></form></div>
    <h2>{record.title}</h2>
    <dl>{fieldKeys.map((key) => <div key={key}><dt>{fields[key].label}</dt><dd>{formatValue(key, record.conditions[key])}</dd></div>)}</dl>
    <h3>Source observations</h3>
    {record.evidence.map(({ text, url, locator }) => <article className="citation" key={locator}><p>{text}</p>
      {url ? <a href={url} target="_blank" rel="noreferrer">{locator} <ArrowUpRight size={13} /></a> : <small>{locator}</small>}</article>)}
  </dialog>;
}

function ScenarioForm({ scenario, setScenario, run, busy, records }) {
  const set = (key, value) => setScenario((previous) => ({ ...previous, [key]: value }));
  const fuels = [...new Set(records.map(({ conditions }) => conditions.fuel).filter(Boolean))].sort();
  return <section className="panel scenario">
    <header className="section-heading"><span className="icon-tile orange"><SlidersHorizontal size={18} /></span><div><h2>Scenario filters</h2><p>Blank fields are excluded from matching.</p></div></header>
    <form onSubmit={run}>
      <div className="filter-grid">
        <label>Gravity<select value={scenario.gravity ?? ''} onChange={(e) => set('gravity', e.target.value)}>
          <option value="">Any gravity</option><option value="microgravity">Microgravity</option><option value="normal gravity">Normal gravity</option>
        </select></label>
        <label>Fuel material<select value={scenario.fuel ?? ''} onChange={(e) => set('fuel', e.target.value)}>
          <option value="">Any material</option>{fuels.map((fuel) => <option value={fuel} key={fuel}>{fuelLabel(fuel)}</option>)}
        </select></label>
        {['oxygenPct', 'pressureKpa', 'airflowCms'].map((key) => <label key={key}>{fields[key].label}
          <input type="number" min={fields[key].min} max={fields[key].max} step="any"
            value={scenario[key] ?? ''} placeholder="Any" onChange={(e) => set(key, e.target.value)} />
        </label>)}
      </div>
      <div className="form-actions"><button className="button primary" disabled={busy}><Search size={16} /> {busy ? 'Searching…' : 'Run search'}</button>
        <button type="button" className="button secondary" onClick={() => setScenario({})}>Clear filters</button></div>
    </form>
  </section>;
}

function Comparison({ records }) {
  return <section className="panel compare">
    <header className="section-heading"><div><h2>Experiment comparison</h2><p>Reported conditions side by side</p></div></header>
    <div className="table-scroll"><table><thead><tr><th scope="col">Condition</th>{records.map((record) => <th scope="col" key={record.id}>{record.title}</th>)}</tr></thead>
      <tbody>{fieldKeys.map((key) => <tr key={key}><th scope="row">{fields[key].label}</th>
        {records.map((record) => <td key={record.id}>{formatValue(key, record.conditions[key])}</td>)}</tr>)}</tbody>
    </table></div>
  </section>;
}

export function App() {
  const [page, setPage] = useState(getPage);
  const [catalog, setCatalog] = useState(null);
  const [scenario, setScenario] = useState(defaultScenario);
  const [result, setResult] = useState(null);
  const [searchRun, setSearchRun] = useState(0);
  const [weighted, setWeighted] = useState(null);
  const [selected, setSelected] = useState([]);
  const [record, setRecord] = useState(null);
  const [busy, setBusy] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    function changePage() {
      setPage(getPage());
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', changePage);
    api('/api/catalog').then(setCatalog).catch((error) => setCatalogError(error.message));
    return () => window.removeEventListener('hashchange', changePage);
  }, []);

  const records = catalog?.experiments ?? [];
  const rows = records.map((experiment) => ({ experiment }));
  async function search(event) {
    event?.preventDefault();
    // "Show non-matching too" re-runs the last submitted scenario; a new search starts from the form.
    const includeUnmatched = !event;
    setBusy(true);
    setSearchError('');
    try {
      const query = includeUnmatched ? result.scenario : Object.fromEntries(Object.entries(scenario).filter(([, value]) => value !== '').map(
        ([key, value]) => [key, fields[key].tolerance == null ? value : Number(value)],
      ));
      setResult(await post('/api/search', { scenario: query, options: { includeUnmatched } }));
      if (!includeUnmatched) setSearchRun((run) => run + 1); // keep the scroll position when extending the list
    } catch (error) {
      setSearchError(error.message);
    } finally {
      setBusy(false);
    }
  }

  function exportReport() {
    const lines = ['# FLARE research report', '', `Catalog: ${catalog.mode}`, '', '## Scenario'];
    Object.entries(result?.scenario ?? {}).forEach(([key, value]) => lines.push(`- ${fields[key].label}: ${formatValue(key, value)}`));
    if (result?.coverage.fullMatches != null) lines.push(`- Full matches: ${result.coverage.fullMatches}`);
    lines.push('', '## Experiments');
    const included = selected.length ? records.filter(({ id }) => selected.includes(id)) : (result?.matches ?? rows).slice(0, 3).map(({ experiment }) => experiment);
    included.forEach((item) => {
      lines.push('', `### ${item.title}`, ...item.evidence.map(({ text, locator, url }) =>
        `- ${text} — ${url ? `[${locator}](${url})` : locator}`));
    });
    if (weighted) {
      const { material, gravity_g, o2_pct, pressure_kpa, flow_cm_s } = weighted.scenario;
      lines.push('', '## Weighted scenario analysis', '',
        `- ${material} · ${gravity_g} g · ${o2_pct}% O₂ · ${pressure_kpa} kPa · ${flow_cm_s} cm/s`,
        `- Evidence status: ${weighted.gap.status}`);
      if (weighted.gap.nearest) lines.push(`- Top comparable result: ${weighted.gap.nearest.title}`);
      lines.push(...weighted.gap.reasons.map((reason) => `- ${reason}`));
    }
    download('flare-report.md', lines.join('\n'), 'text/markdown');
  }

  return <div className="app-shell">
    <a className="skip" href="#workspace-content" onClick={(event) => {
      event.preventDefault();
      document.getElementById('workspace-content').focus();
    }}>Skip to content</a>
    <Sidebar page={page} mode={catalog?.mode} />
    <div className="content-area">
      <header className="topbar">
        <div className="breadcrumb"><span>Research workspace</span><ChevronDown className="crumb-chevron" size={13} /><strong>{titles[page]}</strong></div>
        <div className="top-actions"><span className="top-mode"><span className="status-dot" />{catalog?.mode === 'research' ? 'NASA research data' : catalog?.mode === 'demo' ? 'Demo data' : 'Catalog'}</span>
          <a className="top-search" aria-label="Search evidence" href="#evidence"><Search size={18} /></a></div>
      </header>
      <main className="workspace" id="workspace-content" tabIndex={-1}>
        {catalogError && <p className="notice error" role="alert">{catalogError}</p>}
        {page === 'overview' && <>
          <Hero />
          {catalog && <><Stats records={records} /><div className="workspace-grid">
            <ExperimentTable overview rows={rows.slice(0, 6)} inspect={setRecord} /><Coverage records={records} />
          </div></>}
          {!catalog && !catalogError && <p className="notice" role="status">Loading experiment catalog…</p>}
        </>}
        {page === 'experiments' && <>
          <div className="page-heading"><div><h1>Experiments</h1><p>Find spacecraft combustion trials by their reported conditions.</p></div>
            <div className="experiment-actions">
              <button className="button secondary" disabled={!catalog} onClick={() => {
                document.getElementById('weighted-scenario').focus();
              }}><Radar size={16} /> Weighted analysis</button>
              <button className="button secondary" disabled={!catalog} onClick={exportReport}><ArrowDownToLine size={16} /> Export report</button>
            </div></div>
          <ScenarioForm scenario={scenario} setScenario={setScenario} busy={busy} records={records} run={search} />
          {searchError && <p className="notice error" role="alert">{searchError}</p>}
          <div className="workspace-grid"><ExperimentTable key={searchRun} rows={result?.matches ?? rows} search={result} showUnmatched={() => search()} busy={busy} selected={selected}
            toggle={(id) => setSelected((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id])}
            inspect={setRecord} /><Coverage records={records} result={result} /></div>
          {selected.length === 2 && <Comparison records={records.filter(({ id }) => selected.includes(id))} />}
          {catalog && <WeightedScenario catalog={catalog} inspect={setRecord} onResult={setWeighted} />}
        </>}
        {page === 'evidence' && <Evidence mode={catalog?.mode} />}
        {page === 'analysis' && <Analysis />}
        <footer className="footer"><span><Flame size={14} /> FLARE</span><span>Fire Intelligence for Space Exploration</span></footer>
      </main>
    </div>
    {record && <Details record={record} close={() => setRecord(null)} />}
  </div>;
}
