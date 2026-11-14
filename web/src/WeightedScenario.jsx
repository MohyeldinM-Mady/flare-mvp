import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, Radar, Search } from 'lucide-react';
import { api, formatValue } from './data.js';

const fields = [
  ['gravity_g', 'Gravity (g)', 1e-6, 1, 1e-6],
  ['o2_pct', 'Oxygen (%)', 15, 50, 21],
  ['pressure_kpa', 'Pressure (kPa)', 20, 200, 101],
  ['flow_cm_s', 'Airflow (cm/s)', 0, 100, 20],
];
// Weighted field → catalog condition key and display unit.
const conditionOf = { gravity_g: ['gravity', ' g'], o2_pct: ['oxygenPct', '%'], pressure_kpa: ['pressureKpa', ' kPa'], flow_cm_s: ['airflowCms', ' cm/s'] };
const PAGE_SIZE = 25;

function MatchDetail({ match, record, scenario }) {
  return <div className="match-detail">
    <ul className="difference-list">
      {fields.map(([key, label]) => {
        const [conditionKey, unit] = conditionOf[key];
        const difference = match.differences[key];
        const recorded = record?.conditions[conditionKey];
        return <li key={key} className={difference == null ? 'unknown' : undefined}>
          <span className="difference-label">{label.replace(/ \(.*\)$/, '')}</span>
          <span className="difference-values">
            {recorded == null ? 'Not reported' : typeof recorded === 'number' ? formatValue(conditionKey, recorded) : recorded}
            <small> vs {scenario[key]}{unit} requested</small>
          </span>
          {difference == null
            ? <span className="difference-note">Excluded from the distance</span>
            : <span className="difference-meter" title={`Normalized difference ${difference.toFixed(3)}`}>
              <meter min={0} max={1} low={0.15} high={0.3} optimum={0} value={Math.min(difference, 1)} aria-label={`${label} normalized difference`} />
              <span className="mono">Δ {difference.toFixed(3)}</span>
            </span>}
        </li>;
      })}
      <li className={match.sameMaterial ? 'same' : 'unknown'}>
        <span className="difference-label">Material</span>
        <span className="difference-values">{match.material ?? 'Not reported'}<small> vs {scenario.material} requested</small></span>
        <span className="difference-note">{match.sameMaterial ? 'Same material · similarity bonus applied' : 'Different or unreported material'}</span>
      </li>
    </ul>
  </div>;
}

/** Comparable records in rank order, revealed in pages of 25, with a per-row breakdown. */
function WeightedTable({ result, records, inspect }) {
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [open, setOpen] = useState(() => new Set());
  const byId = useMemo(() => new Map(records.map((record) => [record.id, record])), [records]);
  const shown = result.matches.slice(0, visible);
  const remaining = result.matches.length - shown.length;
  const toggle = (id) => setOpen((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return <section className="panel weighted-table">
    <header className="section-heading"><div><h2>Weighted results</h2>
      <p>Ranked by similarity · {result.matches.length} comparable of {result.totalMatches} records</p></div></header>
    <div className="table-scroll"><table>
      <thead><tr><th scope="col">#</th><th scope="col">Experiment</th><th scope="col">Similarity</th>
        <th scope="col">Conditions</th><th scope="col"><span className="sr-only">Details</span></th></tr></thead>
      <tbody>{shown.map((match, index) => {
        const isOpen = open.has(match.id);
        const detailId = `match-detail-${index}`;
        return <Fragment key={match.id}>
          <tr className={isOpen ? 'is-open' : undefined}>
            <td className="metric-cell rank-cell">{index + 1}</td>
            <td><button type="button" className="record-link" onClick={() => inspect(byId.get(match.id))}>{match.title}</button><small>{match.campaign}</small></td>
            <td className="metric-cell">{match.similarity.toFixed(2)}</td>
            <td className="metric-cell">{match.known_conditions}/4</td>
            <td><button type="button" className="row-arrow expand-toggle" aria-expanded={isOpen} aria-controls={isOpen ? detailId : undefined}
              aria-label={`${isOpen ? 'Hide' : 'Show'} why ${match.title} ranked here`} onClick={() => toggle(match.id)}>
              <ChevronDown size={16} /></button></td>
          </tr>
          {isOpen && <tr className="detail-row" id={detailId}><td colSpan={5}>
            <MatchDetail match={match} record={byId.get(match.id)} scenario={result.scenario} /></td></tr>}
        </Fragment>;
      })}</tbody>
    </table></div>
    {!result.matches.length && <p className="empty">No record shares a condition or material with this scenario.</p>}
    {result.matches.length > 0 && <footer className="table-footer">
      <p aria-live="polite">Showing {shown.length} of {result.matches.length}
        {result.notComparable > 0 && <small> · {result.notComparable} records share no condition or material and are not listed</small>}</p>
      <div className="table-footer-actions">
        {remaining > 0 && <button type="button" className="button secondary" onClick={() => setVisible((count) => count + PAGE_SIZE)}>
          Show {Math.min(PAGE_SIZE, remaining)} more</button>}
        {remaining > PAGE_SIZE && <button type="button" className="button secondary" onClick={() => setVisible(result.matches.length)}>Show all {result.matches.length}</button>}
        {visible > PAGE_SIZE && <button type="button" className="button secondary" onClick={() => setVisible(PAGE_SIZE)}>Show top {PAGE_SIZE}</button>}
      </div>
    </footer>}
  </section>;
}

export function WeightedScenario({ catalog, inspect, onResult }) {
  const [scope, setScope] = useState(catalog.mode === 'research' ? 'atmosphere' : 'full');
  const [result, setResult] = useState(null);
  const [runId, setRunId] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fuels = [...new Set(catalog.experiments.map(({ conditions }) => conditions.fuel).filter(Boolean))];
  const axes = scope === 'full' ? fields : fields.slice(1);

  async function run(event) {
    event.preventDefault();
    const params = new URLSearchParams(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    setResult(null);
    onResult(null);
    try {
      const analysis = await api(`/api/analysis/scenario?${params}`);
      setResult(analysis);
      setRunId((id) => id + 1);
      onResult(analysis);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel tools-panel weighted-panel" id="weighted-scenario" tabIndex={-1}>
    <header className="section-heading"><span className="icon-tile purple"><Radar size={19} /></span>
      <div><h2>Weighted matching & gap map</h2><p>Compare numeric conditions using FLARE’s weighted distance model.</p></div></header>
    {catalog.mode === 'demo' && <p className="notice">This analysis uses fictional demo experiments.</p>}
    <form onSubmit={run}>
      <fieldset className="bare-fieldset" disabled={busy}>
        <div className="filter-grid">
          <label>Fuel material<input name="material" list="weighted-fuels" defaultValue={fuels[0]} maxLength={100} required /></label>
          <datalist id="weighted-fuels">{fuels.map((fuel) => <option key={fuel} value={fuel} />)}</datalist>
          {fields.map(([key, label, min, max, value]) => <label key={key}>{label}
            <input name={key} type="number" defaultValue={value} min={min} max={max} step="any" required />
          </label>)}
        </div>
        <div className="map-settings">
          <label>Map scope<select name="map_scope" value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="full">All numeric conditions</option><option value="atmosphere">Atmospheric conditions</option>
          </select></label>
          {['x', 'y'].map((axis) => <label key={`${scope}-${axis}`}>{axis.toUpperCase()} axis
            <select name={axis} defaultValue={axis === 'x' ? 'o2_pct' : 'pressure_kpa'}>
              {axes.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select>
          </label>)}
        </div>
        <button className="button primary"><Search size={16} /> {busy ? 'Analyzing…' : 'Analyze scenario'}</button>
      </fieldset>
    </form>
    {error && <p className="notice error" role="alert">{error}</p>}
    {result && <div className="weighted-results">
      <div className="notice" role="status">
        <strong className="gap-status">{result.gap.status}</strong>
        {result.gap.nearest && <p>Top comparable match · {result.gap.nearest.title} · distance {result.gap.nearest.distance.toFixed(3)}</p>}
        {result.gap.reasons.map((reason) => <p key={reason}>{reason}</p>)}
      </div>
      <div className="workspace-grid">
        <WeightedTable key={runId} result={result} records={catalog.experiments} inspect={inspect} />
        <figure className="panel gap-map">
          <figcaption><strong>Numeric gap map</strong><small>{result.mapDimensions.length === 3 ? 'Oxygen, pressure, and airflow only' : 'All four numeric conditions'}</small></figcaption>
          {result.mapImage
            ? <img src={result.mapImage} alt="Contour map showing the weighted distance to the nearest experiment, with the requested scenario marked by a star" />
            : <p>No records report every condition required for this map. The atmospheric scope can use records without a numeric gravity measurement.</p>}
          <small>Dashed line marks the {result.threshold} distance threshold where it intersects the map. Other included conditions stay at the scenario values.</small>
        </figure>
      </div>
    </div>}
  </section>;
}
