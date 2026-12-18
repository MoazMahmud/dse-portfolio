// Turning numbers and dates into text for the screen.
// Dates are whole days since 1 Jan 1970 (UTC), which is how every module stores them.

const DAY_MS = 864e5;

/**
 * A number with its digits grouped the Bangladeshi way: the last three, then pairs
 * (lakh, crore), e.g. 1234567 → "12,34,567", 10291000 → "1,02,91,000".
 * Done by hand rather than with toLocaleString, so it looks the same in every browser.
 */
export function grouped(n, decimals = 0) {
  const [whole, fraction] = Math.abs(n).toFixed(decimals).split('.');
  const lastThree = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',');
  return (n < 0 ? '−' : '') + (rest ? rest + ',' : '') + lastThree + (fraction ? '.' + fraction : '');
}

/** ৳ amount without a sign, e.g. money(1234567.5) → "৳12,34,568", money(1234.5, 2) → "৳1,234.50". */
export function money(n, decimals = 0) {
  if (n == null) return '—';
  return '৳' + grouped(Math.abs(n), decimals);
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

/** Short ৳ amount for chart labels, in thousand, lakh and crore: "৳7.4k", "৳1.8L", "৳1.2Cr". */
export function shortMoney(n) {
  const a = Math.abs(n);
  const short = (value, unit) => value.toFixed(value >= 100 ? 0 : 1).replace(/\.0$/, '') + unit;
  let text;
  // The thresholds sit just under 1 crore and 1 lakh, so "100k" shows as "1L" and "100L" as "1Cr".
  if (a >= 99.95e5) text = short(a / 1e7, 'Cr');
  else if (a >= 99.95e3) text = short(a / 1e5, 'L');
  else if (a >= 1e3) text = short(a / 1e3, 'k');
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
