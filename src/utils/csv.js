/** Basic RFC-4180 CSV reader (quoted fields, escaped quotes, CRLF, embedded newlines). */
export function parseCsv(content) {
  if (typeof content !== 'string') throw new TypeError('CSV must be text.');
  const text = content.replace(/^\uFEFF/, '');
  const rows = [];
  let current = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else if (quoted) quoted = false;
      else if (field === '') quoted = true;
      else throw new Error(`Unexpected quote near character ${i}.`);
    } else if (!quoted && char === ',') {
      current.push(field); field = '';
    } else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      current.push(field); field = '';
      if (current.some((value) => value.trim() !== '')) rows.push(current);
      current = [];
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('Unterminated quoted CSV field.');
  if (current.length || field) {
    current.push(field);
    if (current.some((value) => value.trim() !== '')) rows.push(current);
  }
  if (!rows.length) return [];
  const header = rows.shift().map((h) => h.trim());
  if (new Set(header).size !== header.length) throw new Error('Duplicate CSV headers.');
  return rows.map((cells, index) => {
    if (cells.length !== header.length) {
      throw new Error(`CSV row ${index + 2} has ${cells.length} cells; expected ${header.length}.`);
    }
    return Object.fromEntries(header.map((name, col) => [name, cells[col].trim()]));
  });
}

export function finiteNumber(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function singleNumeric(value) {
  // Don't mistake a range like "0.5 - 5.0" or "~4.5" for an exact value.
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return null;
  return finiteNumber(trimmed);
}
