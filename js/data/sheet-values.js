// Reading cells from Google Sheets values (the rows returned by the Sheets API).

/**
 * A number from a sheet cell. Handles formatted text such as "৳ 1,234.50", "(৳2,234.77)" (negative),
 * "12.5%" (returns 12.5) and "-" (empty). Raw numbers pass straight through.
 */
export function toNumber(value) {
  if (value == null) return null;
  if (typeof value === 'number') return value;
  let text = String(value).replace(/[৳,\s\u00a0]/g, '');
  if (text === '' || text === '-' || text === '—') return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  const n = parseFloat(text.replace('%', ''));
  if (isNaN(n)) return null;
  return negative ? -n : n;
}

/** A date written as text, "2025-04-28" or "2025/04/28", as days since 1 Jan 1970. */
export function textToDay(value) {
  const m = String(value ?? '').match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  return m ? Math.round(Date.UTC(+m[1], m[2] - 1, +m[3]) / 864e5) : null;
}

/** A date cell read unformatted (a serial number, days since 30 Dec 1899) or as text. */
export function cellToDay(value) {
  if (typeof value === 'number') return Math.round(value) - 25569;
  return textToDay(value);
}

/**
 * Look up columns by their header text, so the column order in the sheet doesn't matter.
 * Headers are matched trimmed and lower-cased: columns(header).get(row, 'market value').
 */
export function columns(headerRow) {
  const index = {};
  (headerRow || []).forEach((cell, i) => {
    const key = String(cell ?? '').trim().toLowerCase();
    if (key && !(key in index)) index[key] = i;
  });
  return {
    has: (name) => name in index,
    /** The raw cell, or undefined when the column doesn't exist. */
    get: (row, name) => (name in index ? row[index[name]] : undefined),
    /** The cell as trimmed text. */
    text: (row, name) => String((name in index ? row[index[name]] : '') ?? '').trim(),
    /** The cell as a number (see toNumber). */
    number: (row, name) => toNumber(name in index ? row[index[name]] : undefined),
  };
}
