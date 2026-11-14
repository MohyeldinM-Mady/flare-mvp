import { useState } from 'react';
import { Radar, Search } from 'lucide-react';
import { api } from './data.js';

const fields = [
  ['gravity_g', 'Gravity (g)', 1e-6, 1, 1e-6],
  ['o2_pct', 'Oxygen (%)', 15, 50, 21],
  ['pressure_kpa', 'Pressure (kPa)', 20, 200, 101],
  ['flow_cm_s', 'Airflow (cm/s)', 0, 100, 20],
];

export function WeightedScenario({ catalog, inspect, onResult }) {
  const [scope, setScope] = useState(catalog.mode === 'research' ? 'atmosphere' : 'full');
  const [result, setResult] = useState(null);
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
        <section className="panel weighted-table"><header className="section-heading"><div><h2>Weighted results</h2><p>Ranked by similarity and reported conditions{result.totalMatches > result.matches.length
          ? ` · top ${result.matches.length} of ${result.totalMatches} records` : ''}.</p></div></header>
          <div className="table-scroll"><table><thead><tr><th scope="col">Experiment</th><th scope="col">Similarity</th><th scope="col">Conditions</th></tr></thead>
            <tbody>{result.matches.map((match) => <tr key={match.id}>
              <td><button type="button" className="record-link" onClick={() => inspect(catalog.experiments.find(({ id }) => id === match.id))}>{match.title}</button><small>{match.campaign}</small></td>
              <td className="metric-cell">{match.similarity.toFixed(2)}</td>
              <td className="metric-cell">{match.known_conditions}/4</td>
            </tr>)}</tbody>
          </table></div>
          {!result.matches.length && <p className="empty">No experiment records are available.</p>}
        </section>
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
