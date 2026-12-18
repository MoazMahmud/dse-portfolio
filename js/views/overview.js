// Overview: total value, total return, XIRR, income, the return chart and where the return comes from.

import { state } from '../state.js';
import { $, esc, setHtml, setText, show } from '../dom.js';
import { money, signedMoney, percent, unsignedPercent, upDown, dayLabel, joinDots } from '../format.js';
import { pickedSheets, pickLabel } from '../selection.js';
import { overall } from '../model.js';

export function renderOverview(stocks, parts, fixed) {
  const t = stocks.totals;
  const stats = stocks.stats;
  const severalStockSheets = parts.length > 1;
  const all = overall(stocks, fixed);
  const coupons = fixed ? fixed.totals.totalReturn : 0;

  // Headline: "Up 7.96% overall, mostly from fixed-income coupons"
  const sources = [['dividends', t.dividends], ['realized gains', t.realized], ['paper gains', t.unrealized], ['fixed-income coupons', coupons]]
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1]);
  setText('h-ov',
    (all.returnPct >= 0 ? 'Up ' : 'Down ') + Math.abs(all.returnPct || 0).toFixed(2) + '% overall'
    + (sources.length && all.totalReturn > 0 ? ', mostly from ' + sources[0][0] : ''));
  setText('ovKicker', joinDots(
    pickedSheets().length > 1 ? pickLabel() : 'Investment portfolio',
    all.hasStocks && stocks.held.length + ' stocks',
    fixed && fixed.active.length + ' fixed income',
    stats.since && 'since ' + stats.since,
  ));

  // Four headline cards
  setText('kMvL', fixed ? 'Total value' : 'Market value');
  setText('kMv', money(all.value, fixed ? 0 : 2));
  setText('kMvSub', fixed
    ? (all.hasStocks ? `Stocks ${money(t.marketValue)} · fixed income ${money(fixed.totals.outstanding)}` : 'Fixed income still held')
    : 'Cost basis ' + money(t.cost));

  setText('kRoi', signedMoney(all.totalReturn));
  $('kRoi').className = 'num ' + upDown(all.totalReturn);
  setText('kRoiSub', `${percent(all.returnPct)} on ${money(all.base)} invested`);

  // With stocks and fixed income both picked, XIRR comes from all their cash flows together.
  const both = all.hasStocks && fixed;
  const mainXirr = both ? all.xirr : all.hasStocks ? t.xirr : fixed && fixed.totals.xirr;
  setText('kX', mainXirr == null ? '—' : percent(mainXirr));
  setText('kXSub', both
    ? joinDots('All cash flows', 'stocks ' + (t.xirr == null ? '—' : percent(t.xirr)), 'fixed income ' + (fixed.totals.xirr == null ? '—' : percent(fixed.totals.xirr)))
    : all.hasStocks
      ? joinDots(severalStockSheets ? 'Stocks, all sheets' : 'Stocks', !severalStockSheets && stats.cagr != null && 'CAGR ' + unsignedPercent(stats.cagr))
      : 'Fixed income');

  setText('kInc', money(t.dividends + t.realized + coupons));
  setText('kIncSub', joinDots(
    all.hasStocks && 'Dividends ' + money(t.dividends),
    all.hasStocks && 'gains ' + money(t.realized),
    fixed && 'coupons ' + money(coupons),
  ));

  renderBreakdown(stocks, fixed, all, coupons);

  // Stock return chart
  setText('chTitle', fixed ? 'Stock return %' : 'Total return %');
  show('chCard', all.hasStocks, 'flex');
  setHtml('ranges', ['1M', '3M', '6M', '1Y', 'All']
    .map((r) => `<button data-range="${r}" aria-pressed="${state.chartRange === r}">${r}</button>`)
    .join(''));
  if (all.hasStocks) drawReturnChart(stocks.series);
}

/** "Where the return comes from": one bar per source, then the total. */
function renderBreakdown(stocks, fixed, all, coupons) {
  const t = stocks.totals;
  const rows = [
    ...(all.hasStocks ? [['Dividends, net of tax', t.dividends], ['Realized gains', t.realized], ['Unrealized, on paper', t.unrealized]] : []),
    ...(fixed ? [['Coupons, net of tax', coupons]] : []),
  ];
  const largest = Math.max(...rows.map(([, v]) => Math.abs(v)), 1);
  setHtml('brk', rows.map(([label, value]) => `
    <div class="brk">
      <div><span>${label}</span><b class="num ${upDown(value)}">${signedMoney(value)}</b></div>
      <div class="bar"><i style="width:${((Math.abs(value) / largest) * 100).toFixed(1)}%;background:${value < 0 ? 'var(--down)' : 'var(--up)'}"></i></div>
    </div>`).join('') + `
    <div style="display:flex;justify-content:space-between;border-top:1px solid var(--line);padding-top:12px;font-weight:700">
      <span>Total return</span><span class="num">${signedMoney(all.totalReturn)}</span>
    </div>`);
  setHtml('brkFoot',
    (all.hasStocks ? `<span>Dividend tax ${money(stocks.stats.dividendTax)}</span><span>Fees ${money(stocks.stats.fees)}</span>` : '')
    + (fixed ? `<span>Tax on coupons ${money(fixed.totals.tax)}</span>` : ''));
}

const RANGE_DAYS = { '1M': 30, '3M': 91, '6M': 182, '1Y': 365, All: 1e6 };

/** The total return % line chart (one line per stock sheet), drawn as SVG to fit its box. */
export function drawReturnChart(series) {
  const svg = $('chart');
  const width = svg.clientWidth || 600;
  const height = svg.clientHeight || 240;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  if (!series.length) {
    svg.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="currentColor" opacity=".6" font-size="13">Return history isn’t available for this sheet</text>`;
    setHtml('chAxis', '');
    setText('chDelta', '');
    setHtml('chLegend', '');
    return;
  }

  // Keep only the chosen range
  const lastDay = Math.max(...series.map((s) => s.points[s.points.length - 1].day));
  const fromDay = lastDay - RANGE_DAYS[state.chartRange];
  const lines = series.map((s) => ({ ...s, points: s.points.filter((p) => p.day >= fromDay) })).filter((s) => s.points.length);
  if (!lines.length) {
    svg.innerHTML = '';
    return;
  }

  // Scales: y axis in neat steps, always including 0
  const firstDay = Math.min(...lines.map((s) => s.points[0].day));
  const values = lines.flatMap((s) => s.points.map((p) => p.pct));
  let low = Math.min(0, ...values);
  let high = Math.max(0, ...values);
  const step = [0.5, 1, 2, 5, 10, 20].find((s) => (high - low) / s <= 5) || 50;
  low = Math.floor(low / step) * step;
  high = Math.ceil(high / step) * step || step;
  const pad = { left: 44, right: 10, top: 10, bottom: 10 };
  const x = (day) => pad.left + ((day - firstDay) / (lastDay - firstDay || 1)) * (width - pad.left - pad.right);
  const y = (pct) => pad.top + ((high - pct) / (high - low || 1)) * (height - pad.top - pad.bottom);

  let svgBody = '';
  for (let v = low; v <= high + 1e-9; v += step) {
    const isZero = Math.abs(v) < 1e-9;
    const yy = y(v).toFixed(1);
    svgBody += `<line x1="${pad.left}" x2="${width - pad.right}" y1="${yy}" y2="${yy}" stroke="currentColor" stroke-opacity="${isZero ? 0.45 : 0.1}"/>`
      + `<text x="${pad.left - 8}" y="${yy}" dy="4" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".6">${isZero ? '0' : (v > 0 ? '+' : '−') + Math.abs(v)}%</text>`;
  }
  for (const line of lines) {
    const path = line.points.map((p, i) => (i ? 'L' : 'M') + x(p.day).toFixed(1) + ' ' + y(p.pct).toFixed(1)).join(' ');
    const color = lines.length > 1 ? esc(line.color) : 'var(--core)';
    if (lines.length === 1) {
      // Shade the area between the line and 0
      const first = line.points[0];
      const last = line.points[line.points.length - 1];
      svgBody += `<path d="${path} L${x(last.day).toFixed(1)} ${y(0).toFixed(1)} L${x(first.day).toFixed(1)} ${y(0).toFixed(1)} Z" style="fill:${color}" fill-opacity=".09"/>`;
    }
    svgBody += `<path d="${path}" fill="none" style="stroke:${color}" stroke-width="2" stroke-linejoin="round"/>`;
  }
  svg.innerHTML = svgBody;

  setHtml('chAxis', `<span style="padding-left:${pad.left}px">${dayLabel(firstDay)}</span><span>${dayLabel(Math.round((firstDay + lastDay) / 2))}</span><span>${dayLabel(lastDay)}</span>`);

  if (lines.length === 1) {
    const points = lines[0].points;
    const change = points[points.length - 1].pct - points[0].pct;
    setText('chDelta', `${change >= 0 ? '+' : '−'}${Math.abs(change).toFixed(2)} pts over ${state.chartRange === 'All' ? 'all time' : state.chartRange} · now ${percent(points[points.length - 1].pct)}`);
    $('chDelta').className = 'num ' + upDown(change);
    setHtml('chLegend', '');
  } else {
    setText('chDelta', 'One line per portfolio');
    $('chDelta').className = 'num mute';
    setHtml('chLegend', lines.map((s) => `
      <span style="display:flex;align-items:center;gap:6px">
        <span class="dot" style="background:${esc(s.color)}"></span>${esc(s.name)} · ${percent(s.points[s.points.length - 1].pct)}
      </span>`).join(''));
  }
}
