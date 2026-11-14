import { fields } from './fields.js';

const scenarioForm = document.querySelector('#scenario');
const resultList = document.querySelector('#results');
const comparison = document.querySelector('#comparison');
const selected = new Set();
let matches = [];

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

for (const [key, field] of Object.entries(fields)) {
  const wrapper = node('div', null, 'field');
  const label = node('label', field.label);
  const input = node('input');
  input.id = input.name = key;
  label.htmlFor = key;
  if (field.tolerance !== undefined) {
    input.type = 'number';
    input.step = 'any';
    input.min = field.min;
    if (field.max !== undefined) input.max = field.max;
  } else {
    input.maxLength = 100;
    input.placeholder = key === 'gravity' ? 'e.g. microgravity' : 'e.g. polymer film';
  }
  wrapper.append(label, input);
  document.querySelector('#fields').append(wrapper);
}

async function post(path, payload) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'The request failed.');
  return data;
}

function addSource(parent, entry) {
  const source = node(entry.url ? 'a' : 'span', entry.locator);
  if (entry.url) source.href = entry.url;
  parent.append(source);
}

function renderComparison() {
  const records = [...selected].map((id) => matches.find(({ experiment }) => experiment.id === id).experiment);
  comparison.replaceChildren();
  if (!records.length) {
    comparison.append(node('p', 'Select up to two experiments from the results.', 'hint'));
    return;
  }
  const table = node('table');
  const heading = table.createTHead().insertRow();
  for (const label of ['Condition', ...records.map(({ title }) => title)]) {
    const cell = node('th', label);
    cell.scope = 'col';
    heading.append(cell);
  }
  const body = table.createTBody();
  for (const [key, field] of Object.entries(fields)) {
    const row = body.insertRow();
    const label = node('th', field.label);
    label.scope = 'row';
    row.append(label);
    for (const record of records) row.insertCell().textContent = record.conditions[key] ?? 'Unreported';
  }
  const sources = body.insertRow();
  const label = node('th', 'Evidence');
  label.scope = 'row';
  sources.append(label);
  for (const record of records) {
    const cell = sources.insertCell();
    for (const entry of record.evidence) {
      cell.append(node('p', entry.text));
      addSource(cell, entry);
    }
  }
  comparison.append(table);
}

function updateSelectionControls() {
  for (const checkbox of resultList.querySelectorAll('input[type="checkbox"]')) {
    checkbox.disabled = selected.size === 2 && !checkbox.checked;
  }
}

function renderMatches(data) {
  const { coverage, mode } = data;
  matches = data.matches;
  const ids = new Set(matches.map(({ experiment }) => experiment.id));
  for (const id of selected) if (!ids.has(id)) selected.delete(id);
  document.querySelector('#mode').textContent = mode === 'demo' ? 'Demo · Synthetic data' : 'Research catalog';
  const count = coverage.indexedRecords;
  const recordCount = `${count} indexed ${count === 1 ? 'record' : 'records'}`;
  document.querySelector('#coverage').textContent = count
    ? coverage.fullMatches === null ? recordCount : `${coverage.fullMatches} full scenario matches across ${recordCount}.`
    : 'The research catalog is empty.';
  const gaps = coverage.fieldsWithoutMatches.map((key) => fields[key].label);
  document.querySelector('#gaps').textContent = gaps.length
    ? `No indexed match for ${gaps.join(', ')}.`
    : coverage.fullMatches === 0 ? 'The indexed records do not cover this combination of conditions.' : '';

  resultList.replaceChildren();
  for (const { experiment, comparisons, matched } of matches) {
    const card = node('article', null, 'record');
    card.append(node('h3', experiment.title), node('p', experiment.campaign, 'hint'));
    if (comparisons.length) {
      const details = node('details');
      details.append(node('summary', `${matched} of ${comparisons.length} conditions matched`));
      const list = node('ul');
      for (const { key, target, actual, status, tolerance } of comparisons) {
        const labels = { match: 'Match', outside: 'Outside match criteria', unknown: 'Unreported' };
        const toleranceText = tolerance === undefined ? '' : ` (±${tolerance})`;
        list.append(node('li', `${fields[key].label} · ${labels[status]} · Requested ${target}${toleranceText} · Recorded ${actual ?? '—'}`));
      }
      details.append(list);
      card.append(details);
    }
    const checkLabel = node('label');
    const checkbox = node('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selected.has(experiment.id);
    checkbox.setAttribute('aria-label', `Compare ${experiment.title}`);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selected.add(experiment.id);
      else selected.delete(experiment.id);
      updateSelectionControls();
      renderComparison();
    });
    checkLabel.append(checkbox, 'Compare');
    card.append(checkLabel);
    resultList.append(card);
  }
  updateSelectionControls();
  renderComparison();
}

function readScenario() {
  const form = new FormData(scenarioForm);
  return Object.fromEntries(Object.entries(fields).flatMap(([key, field]) => {
    const value = form.get(key).trim();
    return value ? [[key, field.tolerance === undefined ? value : Number(value)]] : [];
  }));
}

async function runSearch(scenario) {
  const button = scenarioForm.querySelector('button');
  button.disabled = true;
  try {
    renderMatches(await post('/api/search', { scenario }));
  } catch (error) {
    document.querySelector('#coverage').textContent = `Search failed. ${error.message}`;
    if (!matches.length) document.querySelector('#mode').textContent = 'Catalog unavailable';
  } finally {
    button.disabled = false;
  }
}

scenarioForm.addEventListener('submit', (event) => {
  event.preventDefault();
  runSearch(readScenario());
});

const questionForm = document.querySelector('#question');
questionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const status = document.querySelector('#evidence-status');
  const evidence = document.querySelector('#evidence');
  const button = questionForm.querySelector('button');
  button.disabled = true;
  evidence.replaceChildren();
  try {
    const question = new FormData(questionForm).get('question');
    const { citations, catalogMode } = await post('/api/ask', { question });
    status.textContent = citations.length
      ? catalogMode === 'demo' ? 'Excerpts from synthetic demo records.' : 'Excerpts from indexed research records.'
      : 'No relevant excerpts were found in this catalog.';
    for (const entry of citations) {
      const card = node('article', null, 'excerpt');
      card.append(node('h3', entry.title), node('p', entry.text));
      addSource(card, entry);
      evidence.append(card);
    }
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

// The search API needs at least one condition, so start from the catalog summary instead.
async function loadCatalog() {
  try {
    const response = await fetch('/api/catalog');
    const { mode, experiments, error } = await response.json();
    if (!response.ok) throw new Error(error ?? 'The catalog could not be loaded.');
    document.querySelector('#mode').textContent = mode === 'demo' ? 'Demo · Synthetic data' : 'Research catalog';
    document.querySelector('#coverage').textContent = experiments.length
      ? `${experiments.length} indexed records. Enter at least one condition to search.`
      : 'The research catalog is empty.';
  } catch (error) {
    document.querySelector('#mode').textContent = 'Catalog unavailable';
    document.querySelector('#coverage').textContent = error.message;
  }
}

renderComparison();
loadCatalog();
