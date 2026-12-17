// Allocation: stocks vs fixed income, stocks by role against the Ideal column, drift per stock, sectors.

import { esc, setHtml, setText, show } from '../dom.js';
import { money, signedMoney } from '../format.js';
import { overall } from '../model.js';
import { ROLE_COLORS } from './stocks.js';

const ASSET_COLORS = ['var(--core)', 'var(--tac)', 'var(--grow)', 'var(--teal)', 'var(--plum)'];

export function renderAllocation(stocks, fixed) {
  const all = overall(stocks, fixed);
  setText('alKicker', fixed ? 'What you hold, by value' : 'Actual weight vs the Ideal column');
  setText('roleH', fixed ? 'Stocks by role' : 'By role');
  show('assetCard', !!fixed, 'flex');
  show('alStock', all.hasStocks);

  if (fixed) renderAssetClasses(stocks, fixed, all);
  if (!all.hasStocks) return;
  renderRoles(stocks);
  renderDrift(stocks);
  renderSectors(stocks);
}

/** Stocks, sukuk, sanchayapatra… as one stacked bar and a list. */
function renderAssetClasses(stocks, fixed, all) {
  const parts = [
    ...(all.hasStocks ? [['Stocks', stocks.totals.marketValue]] : []),
    ...Object.entries(fixed.totals.byType).sort((a, b) => b[1] - a[1]),
  ].filter(([, value]) => value > 0);
  const total = all.value || 1;
  const color = (i) => ASSET_COLORS[i % ASSET_COLORS.length];
  setHtml('assetBar', parts.map(([name, value], i) => `<i style="width:${((value / total) * 100).toFixed(2)}%;background:${color(i)}" title="${esc(name)}"></i>`).join(''));
  setHtml('assetRows', parts.map(([name, value], i) => `
    <div class="arow num"><span><span class="dot" style="background:${color(i)}"></span> ${esc(name)}</span><span>${money(value)}</span><b>${((value / total) * 100).toFixed(1)}%</b></div>`).join('')
    + `<div class="arow num" style="font-weight:700;border-top:1px solid var(--line);padding-top:10px"><span>Total value</span><span>${money(all.value)}</span><b>100%</b></div>`);
}

/** Donut of weight by role, and each role against its ideal. */
function renderRoles(stocks) {
  const value = stocks.totals.marketValue || 1;
  const roles = {};
  for (const s of stocks.held) {
    const r = (roles[s.role] ||= { weight: 0, ideal: 0 });
    r.weight += (s.marketValue / value) * 100;
    r.ideal += s.ideal || 0;
  }
  const entries = Object.entries(roles).sort((a, b) => b[1].weight - a[1].weight);
  const roleColor = (role) => ROLE_COLORS[role] || 'var(--mute)';

  // Donut: one circle per role, each drawn as a dash of the right length.
  const circumference = 2 * Math.PI * 70;
  let offset = 0;
  const arcs = entries.map(([role, r]) => {
    const length = (r.weight / 100) * circumference;
    const arc = `<circle cx="100" cy="100" r="70" fill="none" style="stroke:${roleColor(role)}" stroke-width="28" stroke-dasharray="${Math.max(0, length - 3).toFixed(2)} ${circumference.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"/>`;
    offset += length;
    return arc;
  }).join('');

  const legend = entries.map(([role, r]) => {
    const diff = r.weight - r.ideal;
    const color = roleColor(role);
    return `<div style="display:flex;flex-direction:column;gap:5px">
      <div style="display:flex;justify-content:space-between;gap:8px;font-size:14px">
        <span style="display:flex;align-items:center;gap:8px;font-weight:600"><span class="dot" style="background:${color}"></span>${esc(role)}</span>
        <span><b>${r.weight.toFixed(1)}%</b> <span class="mute">/ ideal ${r.ideal.toFixed(0)}%</span></span>
      </div>
      <div class="bar"><i style="width:${r.weight.toFixed(1)}%;background:${color}"></i><i style="left:${Math.min(99.5, r.ideal).toFixed(1)}%;width:2px;top:-3px;bottom:-3px;background:var(--ink)"></i></div>
      <span class="mute" style="font-size:12px">${diff >= 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)} pts ${diff >= 0 ? 'above' : 'below'} ideal · ${signedMoney((diff / 100) * value)}</span>
    </div>`;
  }).join('');

  setHtml('roleBox', `
    <svg width="170" height="170" viewBox="0 0 200 200" role="img" aria-label="Donut chart of weight by role" style="color:var(--ink)">
      <g transform="rotate(-90 100 100)">${arcs}</g>
      <text x="100" y="98" text-anchor="middle" font-family="Space Grotesk, Inter, sans-serif" font-weight="700" font-size="20" fill="currentColor">${esc(money(stocks.totals.marketValue))}</text>
      <text x="100" y="120" text-anchor="middle" font-size="12" fill="currentColor" fill-opacity=".6">${stocks.held.length} stocks</text>
    </svg>
    <div class="lg num">${legend}</div>`);
}

/** How far each stock is above or below its ideal weight. */
function renderDrift(stocks) {
  const drifts = stocks.held
    .filter((s) => s.ideal != null)
    .map((s) => ({ ticker: s.ticker, diff: (s.weight || 0) - s.ideal }))
    .sort((a, b) => b.diff - a.diff);
  const scale = Math.max(4, ...drifts.map((d) => Math.abs(d.diff)));
  setHtml('driftBox', drifts.length ? drifts.map((d) => {
    const half = (Math.abs(d.diff) / scale) * 50; // the bar grows out from the middle
    return `<div class="drift num">
      <span class="tk" style="font-size:13px">${esc(d.ticker)}</span>
      <div class="dbar"><i style="left:${(d.diff >= 0 ? 50 : 50 - half).toFixed(1)}%;width:${half.toFixed(1)}%;background:${d.diff >= 0 ? 'var(--core)' : 'var(--tac)'}"></i></div>
      <span style="text-align:right;font-weight:600">${d.diff >= 0 ? '+' : '−'}${Math.abs(d.diff).toFixed(2)}</span>
    </div>`;
  }).join('') : '<div class="empty">No Ideal column in this sheet.</div>');
}

/** Weight by sector, with the stocks in each. */
function renderSectors(stocks) {
  const value = stocks.totals.marketValue || 1;
  const sectors = {};
  for (const s of stocks.held) {
    const sector = (sectors[s.sector] ||= { weight: 0, tickers: [] });
    sector.weight += (s.marketValue / value) * 100;
    sector.tickers.push(s.ticker);
  }
  const entries = Object.entries(sectors).sort((a, b) => b[1].weight - a[1].weight);
  const largest = entries.length ? entries[0][1].weight : 1;
  setHtml('secBox', entries.map(([name, sector]) => `
    <div style="display:flex;flex-direction:column;gap:4px">
      <div class="num" style="display:flex;justify-content:space-between;gap:8px;font-size:13px">
        <span>${esc(name)} <span class="mute">· ${esc(sector.tickers.join(', '))}</span></span><b>${sector.weight.toFixed(1)}%</b>
      </div>
      <div class="bar" style="height:6px"><i style="width:${((sector.weight / largest) * 100).toFixed(1)}%;background:var(--core)"></i></div>
    </div>`).join(''));
}
