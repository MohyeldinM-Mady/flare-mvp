import { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, BookOpen, Droplet, Film, Search } from 'lucide-react';
import { api, download, post } from './data.js';

export function Evidence({ mode }) {
  const [question, setQuestion] = useState('');
  const [source, setSource] = useState('catalog');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [canGenerate, setCanGenerate] = useState(false);
  const [generate, setGenerate] = useState(false);
  useEffect(() => {
    api('/api/analysis/capabilities').then(({ citedAnswers }) => setCanGenerate(citedAnswers)).catch(() => {});
  }, []);
  async function search(event) {
    event.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      if (source === 'catalog') {
        const { citations } = await post('/api/ask', { question: question.trim() });
        setResult({ entries: citations });
      } else {
        const { hits, skipped, answer, generationError } = await post('/api/analysis/literature', {
          question: question.trim(), generate: canGenerate && generate,
        });
        setResult({ entries: hits.map((hit, index) => ({
          ...hit, title: hit.source.split('/').pop(), locator: `PDF page ${hit.page}`,
          number: index + 1,
        })), skipped, answer, generationError });
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <div className="page-heading"><div><h1>Evidence search</h1><p>Find reported observations and open the original sources.</p></div></div>
    <section className="panel tools-panel">
      <header className="section-heading"><span className="icon-tile purple"><BookOpen size={19} /></span><div><h2>Ask FLARE</h2>
        <p>Search {mode === 'demo' ? 'fictional demo observations' : 'curated observations'} or full NASA campaign reports.</p></div></header>
      <form onSubmit={search} className="evidence-form">
        <label>Research question<input required maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)}
          placeholder="How did cotton–fiberglass flames spread in microgravity?" /></label>
        <label>Search source<select value={source} onChange={(e) => setSource(e.target.value)} disabled={busy}>
          <option value="catalog">Experiment catalog</option><option value="reports">NASA PDF reports</option>
        </select></label>
        <button className="button primary" disabled={busy}><Search size={16} /> {busy ? 'Searching…' : 'Find evidence'}</button>
        {source === 'reports' && (canGenerate
          ? <label className="generation-opt"><input type="checkbox" checked={generate} disabled={busy}
              onChange={(event) => setGenerate(event.target.checked)} /> Generate a cited answer with Anthropic
              <small>Sends the question and retrieved PDF excerpts to Anthropic.</small></label>
          : <p className="generation-opt muted">Cited answer generation is disabled. Configure the Python analysis service to enable it.</p>)}
      </form>
    </section>
    {error && <p className="notice error" role="alert">{error}</p>}
    {busy && <p className="notice" role="status">{source === 'reports' ? 'Searching reports. The first query builds the PDF index.' : 'Searching the catalog…'}</p>}
    {result && <section className="panel tools-panel"><header className="section-heading"><div><h2>Source excerpts</h2>
      <p role="status">{result.entries.length} results</p></div></header>
      {result.answer && <article className="citation generated-answer"><h3>AI-generated answer</h3><p>{result.answer}</p></article>}
      {result.generationError && <p className="notice" role="status">{result.generationError}</p>}
      {!result.entries.length && <p>No relevant observations were found.</p>}
      {result.entries.map(({ title, text, url, locator, number }, index) => <article className="citation" key={`${locator}-${index}`}>
        <h3>{number && `[${number}] `}{title}</h3><p>{text}</p>{url ? <a href={url} target="_blank" rel="noreferrer">{locator} <ArrowUpRight size={14} /></a> : <small>{locator}</small>}
      </article>)}
      {result.skipped?.length > 0 && <details className="notice"><summary>{result.skipped.length} report pages could not be indexed</summary>
        <ul>{result.skipped.map((item) => <li key={item}>{item}</li>)}</ul></details>}
    </section>}
  </>;
}

function Plot({ points, label, xLabel, yLabel }) {
  const rows = points.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (!rows.length) return <p>No measurements available.</p>;
  const xs = rows.map(([x]) => x);
  const ys = rows.map(([, y]) => y);
  const [xMin, xMax] = [Math.min(...xs), Math.max(...xs)];
  const [yMin, yMax] = [Math.min(...ys), Math.max(...ys)];
  const width = 640;
  const height = 240;
  const xPos = (x) => 66 + (x - xMin) / (xMax - xMin || 1) * 548;
  const yPos = (y) => 187 - (y - yMin) / (yMax - yMin || 1) * 163;
  const tick = (value) => new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 }).format(value);
  return <figure className="plot">
    <figcaption>{label}</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${yLabel} by ${xLabel}; ${rows.length} measurements`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const y = 187 - i * 163 / 4;
        const x = 66 + i * 548 / 4;
        return <g key={i}><line x1="66" x2="614" y1={y} y2={y} />
          <text x="56" y={y + 4} textAnchor="end">{tick(yMin + i * (yMax - yMin) / 4)}</text>
          <text x={x} y="207" textAnchor="middle">{tick(xMin + i * (xMax - xMin) / 4)}</text>
        </g>;
      })}
      <polyline points={rows.map(([x, y]) => `${xPos(x)},${yPos(y)}`).join(' ')} />
      {rows.length === 1 && <circle cx={xPos(xMin)} cy={yPos(yMin)} r="4" />}
      <text x="340" y="231" textAnchor="middle">{xLabel}</text>
      <text x="66" y="14">{yLabel}</text>
    </svg>
  </figure>;
}

function Droplets() {
  const [datasets, setDatasets] = useState(null);
  const [name, setName] = useState('');
  const [seriesIndex, setSeriesIndex] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api('/api/analysis/droplets', { signal: controller.signal }).then(({ datasets: items }) => {
      setDatasets(items);
      setName(items[0]?.name ?? '');
    }).catch((failure) => { if (failure.name !== 'AbortError') setError(failure.message); });
    return () => controller.abort();
  }, []);
  const dataset = datasets?.find((item) => item.name === name);
  const series = dataset?.series[seriesIndex];
  return <section className="panel tools-panel">
    <header className="section-heading"><span className="icon-tile blue"><Droplet size={19} /></span>
      <div><h2>Droplet combustion</h2><p>Fit the d² law to a NASA PSI-117 time series.</p></div></header>
    {error && <p className="notice error" role="alert">{error}</p>}
    {!datasets && !error && <p role="status">Loading PSI-117 datasets…</p>}
    {datasets?.length === 0 && <p>No dimensional droplet histories were found.</p>}
    {series && <>
      <div className="tool-inputs"><label>Dataset<select value={name} onChange={(e) => { setName(e.target.value); setSeriesIndex(0); }}>
        {datasets.map((item) => <option key={item.name}>{item.name}</option>)}
      </select></label>
      <label>Series<select value={seriesIndex} onChange={(e) => setSeriesIndex(Number(e.target.value))}>
        {dataset.series.map((item, index) => <option key={item.label} value={index}>{item.label}</option>)}
      </select></label></div>
      <div className="analysis-metrics">
        <div><span>Burn rate K</span><strong>{series.fit?.K?.toPrecision(4) ?? '—'}</strong><small>mm² / {series.unit}</small></div>
        <div><span>R²</span><strong>{series.fit?.r2?.toFixed(3) ?? '—'}</strong><small>Linear fit</small></div>
        <div><span>Observations</span><strong>{series.points.length}</strong><small>Valid data points</small></div>
      </div>
      <Plot label="Droplet diameter over time" points={series.points.map((p) => [p.time, p.diameter_sq_mm2])}
        xLabel={`Time (${series.unit})`} yLabel="Diameter² (mm²)" />
      {series.unit !== 's' && <p className="muted">The source table leaves the time unit unspecified.</p>}
      <a className="cover-link" href={dataset.source} target="_blank" rel="noreferrer">View source study <ArrowUpRight size={15} /></a>
    </>}
  </section>;
}

function FlameVideo() {
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState('otsu');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function analyze(event) {
    event.preventDefault();
    if (!file) return;
    const params = new URLSearchParams(new FormData(event.currentTarget));
    params.set('type', file.name.split('.').pop().toLowerCase());
    setError('');
    setResult(null);
    if (file.size > 50 * 1024 * 1024) {
      setError('Choose a video under 50 MB.');
      return;
    }
    setBusy(true);
    try {
      setResult(await api(`/api/analysis/video?${params}`, { method: 'POST', body: file }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  const area = Object.keys(result?.metrics[0] ?? {}).find((key) => key.startsWith('area_'));
  return <section className="panel tools-panel">
    <header className="section-heading"><span className="icon-tile orange"><Film size={19} /></span><div><h2>Flame video</h2>
      <p>Measure visible flame contours across sampled video frames.</p></div></header>
    <form onSubmit={analyze}>
      <fieldset disabled={busy} className="bare-fieldset">
        <label className="upload">Experiment video <input type="file" required accept=".mp4,.avi,.mov,.mkv" onChange={(event) => {
          setFile(event.target.files[0] ?? null);
          setResult(null);
        }} /><small>MP4, AVI, MOV, or MKV · 50 MB maximum</small></label>
        <div className="filter-grid video-settings">
          <label>Threshold method<select name="mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="otsu">Automatic (Otsu)</option><option value="fixed">Fixed</option>
          </select></label>
          {mode === 'fixed' && <label>Fixed threshold<input name="threshold" type="number" min="0" max="255" defaultValue="200" required /></label>}
          <label>Sample every N frames<input name="step" type="number" min="1" max="30" defaultValue="5" required /></label>
          <label>Calibration (mm/px)<input name="scale" type="number" min="0.001" max="100" step="any" placeholder="Optional" /></label>
        </div>
        <button className="button primary" disabled={!file || busy}><Film size={16} /> {busy ? 'Analyzing…' : 'Analyze video'}</button>
      </fieldset>
    </form>
    {busy && <p className="notice" role="status">Analyzing up to 300 sampled frames…</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
    {result && !area && <p className="notice">No flame candidates were detected in the sampled frames.</p>}
    {result && area && <div className="video-result">
      {result.preview && <figure className="video-preview"><img src={result.preview} alt="Sample frame with detected contour outlined in green" />
        <figcaption>First detected contour. Check for reflections or other bright objects.</figcaption></figure>}
      <Plot label="Detected flame area" points={result.metrics.map((row) => [row.frame, row[area]])} xLabel="Frame"
        yLabel={area === 'area_mm2' ? 'Area (mm²)' : 'Area (px²)'} />
      <button className="button secondary" onClick={() => download('flare-flame-metrics.csv', result.csv, 'text/csv')}>
        <ArrowDownToLine size={16} /> Download metrics</button>
    </div>}
  </section>;
}

export function Analysis() {
  const [view, setView] = useState('droplets');
  return <>
    <div className="page-heading"><div><h1>Analysis lab</h1><p>Inspect droplet burn histories and measure flame contours from video.</p></div></div>
    <div className="segmented" aria-label="Analysis type">
      <button aria-pressed={view === 'droplets'} onClick={() => setView('droplets')}><Droplet size={16} /> Droplets</button>
      <button aria-pressed={view === 'video'} onClick={() => setView('video')}><Film size={16} /> Flame video</button>
    </div>
    <div hidden={view !== 'droplets'}><Droplets /></div>
    <div hidden={view !== 'video'}><FlameVideo /></div>
  </>;
}
