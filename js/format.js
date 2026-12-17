// Turning numbers and dates into text for the screen.
// Dates are whole days since 1 Jan 1970 (UTC), which is how every module stores them.

const DAY_MS = 864e5;

/** ৳ amount without a sign, e.g. money(1234.5) → "৳1,235", money(1234.5, 2) → "৳1,234.50". */
export function money(n, decimals = 0) {
  if (n == null) return '—';
  return '৳' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** ৳ amount that always shows its sign, e.g. "+৳1,200" or "−৳300". */
export function signedMoney(n) {
  if (n == null) return '—';
  return (n < 0 ? '−' : '+') + money(n);
}

/** ৳ amount with a minus sign only when negative. */
export function plainMoney(n) {
  return (n < 0 ? '−' : '') + money(n);
}

/** Short ৳ amount for chart labels: "৳7.4k", "৳181k", "৳1.2M". */
export function shortMoney(n) {
  const a = Math.abs(n);
  let text;
  if (a >= 1e6) text = (a / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
  else if (a >= 1e3) text = (a / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'k';
  else text = String(Math.round(a));
  return (n < 0 ? '−' : '') + '৳' + text;
}

/** Percentage with a sign, e.g. "+4.27%", "−1.10%", "0.00%". */
export function percent(n, decimals = 2) {
  if (n == null) return '—';
  const sign = n < 0 ? '−' : n > 0 ? '+' : '';
  return sign + Math.abs(n).toFixed(decimals) + '%';
}

/** Percentage without a plus sign, e.g. "9.46%". */
export function unsignedPercent(n, decimals = 2) {
  return percent(n, decimals).replace('+', '');
}

/** A rate such as an interest rate: "11.00%". */
export function rate(n) {
  return n == null ? '—' : Number(n).toFixed(2) + '%';
}

/** CSS class for a gain ("up") or loss ("down"). */
export function upDown(n) {
  if (n == null) return '';
  return n < 0 ? 'down' : 'up';
}

/** "15 Dec 26" */
export function dayLabel(day) {
  return new Date(day * DAY_MS).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' });
}

/** "Jan 2028" */
export function monthLabel(day) {
  if (day == null) return '—';
  return new Date(day * DAY_MS).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Calendar year of a day number. */
export const yearOf = (day) => new Date(day * DAY_MS).getUTCFullYear();

/** How long until a date: "in 1y 2m", "this month", "matured". */
export function timeUntil(day, today) {
  if (day == null) return '';
  if (day < today) return 'matured';
  const months = Math.round((day - today) / 30.44);
  if (months < 1) return 'this month';
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return 'in ' + [years ? years + 'y' : '', rest ? rest + 'm' : ''].filter(Boolean).join(' ');
}

/** "18 Dec, 1:15" for a timestamp in milliseconds. */
export function timeLabel(ms) {
  return new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Today's date in the browser's time zone, as a day number. */
export function today() {
  return Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / DAY_MS);
}

/** Join the non-empty parts with " · ". */
export const joinDots = (...parts) => parts.filter(Boolean).join(' · ');
