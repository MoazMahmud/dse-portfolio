// XIRR: the yearly rate at which a set of dated cash flows nets to zero.
// Same 365-day basis as Google Sheets' XIRR, so the numbers match the sheet.

/**
 * @param {{day:number, amount:number}[]} flows  money out is negative, money in is positive
 * @returns {number|null} the rate in percent, or null when it can't be worked out
 */
export function xirr(flows) {
  const hasIn = flows.some((f) => f.amount > 0);
  const hasOut = flows.some((f) => f.amount < 0);
  if (flows.length < 2 || !hasIn || !hasOut) return null;

  const firstDay = Math.min(...flows.map((f) => f.day));
  const netValue = (rate) =>
    flows.reduce((total, f) => total + f.amount / Math.pow(1 + rate, (f.day - firstDay) / 365), 0);

  // Find a range [low, high] where the net value changes sign, then halve it until it's tiny.
  let low = -0.99;
  let high = 1;
  let atLow = netValue(low);
  let atHigh = netValue(high);
  while (atLow * atHigh > 0 && high < 1e4) {
    high *= 4;
    atHigh = netValue(high);
  }
  if (!(atLow * atHigh <= 0)) return null;

  for (let i = 0; i < 300 && high - low > 1e-12; i++) {
    const mid = (low + high) / 2;
    const atMid = netValue(mid);
    if (atMid === 0) return mid * 100;
    if (atLow * atMid < 0) {
      high = mid;
    } else {
      low = mid;
      atLow = atMid;
    }
  }
  return ((low + high) / 2) * 100;
}
