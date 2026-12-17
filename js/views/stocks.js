// Stocks: the holdings table with role filters and sorting, the detail panel for one stock,
// closed positions, and recent trades.

import { state } from '../state.js';
import { $, esc, setHtml, setText, show, isWiderThan } from '../dom.js';
import { money, signedMoney, percent, upDown, dayLabel } from '../format.js';
import { isSell, isDividend } from '../data/stocks.js';

export const ROLE_COLORS = { Core: 'var(--core)', Growth: 'var(--grow)', Tactical: 'var(--tac)' };
const roleColor = (stock) => ROLE_COLORS[stock.role] || 'var(--mute)';

const SORTS = [['marketValue', 'Value'], ['returnPct', 'Return'], ['drift', 'Off target'], ['ticker', 'A–Z']];
const SORT_KEYS = {
  marketValue: (s) => s.marketValue,
  returnPct: (s) => s.returnPct ?? -1e9,
  drift: (s) => Math.abs((s.weight || 0) - (s.ideal || 0)),
  ticker: (s) => s.ticker,
};

const idealText = (s, decimals = 1) => (s.ideal == null ? '—' : s.ideal.toFixed(decimals) + '%');
const changeVsAvg = (s) => (s.avgCost ? ((s.price - s.avgCost) / s.avgCost) * 100 : null);

export function renderStocks(stocks) {
  // Role filter chips and sort buttons
  const roles = ['All', ...new Set(stocks.held.map((s) => s.role))];
  if (!roles.includes(state.stockFilter)) state.stockFilter = 'All';
  setHtml('roleChips', roles.map((role) => {
    const count = role === 'All' ? stocks.held.length : stocks.held.filter((s) => s.role === role).length;
    return `<button data-filter="${esc(role)}" aria-pressed="${state.stockFilter === role}">${esc(role)} · ${count}</button>`;
  }).join(''));
  setHtml('sortSeg', SORTS.map(([key, label]) => {
    const arrow = state.stockSort === key && key !== 'drift' ? (state.sortDirection < 0 ? ' ↓' : ' ↑') : '';
    return `<button data-sort="${key}" aria-pressed="${state.stockSort === key}">${label}${arrow}</button>`;
  }).join(''));

  const sortKey = SORT_KEYS[state.stockSort];
  const list = stocks.held
    .filter((s) => state.stockFilter === 'All' || s.role === state.stockFilter)
    .sort((a, b) => {
      const x = sortKey(a);
      const y = sortKey(b);
      return (x < y ? -1 : x > y ? 1 : 0) * state.sortDirection;
    });

  setText('hoKicker', stocks.held.length
    ? `${list.length} stocks · ${money(list.reduce((total, s) => total + s.marketValue, 0))} · tap a stock for details`
    : 'No stock sheet in this view');
  const mostOver = stocks.held.filter((s) => s.ideal != null).sort((a, b) => ((b.weight || 0) - b.ideal) - ((a.weight || 0) - a.ideal));
  setText('h-ho', mostOver.length > 1 ? `${mostOver[0].ticker} and ${mostOver[1].ticker} sit furthest above their ideal weight` : 'Stocks');

  // On wide screens the detail panel sits beside the table and always shows a stock.
  const wide = isWiderThan(1280);
  const selected = state.selectedStock || (wide && list[0] ? list[0].ticker : null);

  setHtml('hHead', '<span>Stock</span><span class="hx">Role</span><span class="r">Shares</span><span class="r hx">Avg cost</span><span class="r">Price</span><span class="r">Market value</span><span class="r">Weight</span><span class="r">Total return</span>');
  setHtml('hRows', list.length ? list.map((s) => stockRow(s, selected === s.ticker)).join('') : '<div class="empty">No stocks in this group.</div>');

  const total = list.reduce((t, s) => ({ value: t.value + s.marketValue, weight: t.weight + (s.weight || 0), ret: t.ret + s.totalReturn }), { value: 0, weight: 0, ret: 0 });
  setHtml('hTot', `<span>Total</span><span class="hd hx"></span><span class="hd"></span><span class="hd hx"></span><span class="hd"></span>
    <span class="r hd">${money(total.value)}</span><span class="r hd">${total.weight.toFixed(2)}%</span>
    <span class="r hd ${upDown(total.ret)}">${signedMoney(total.ret)}</span><span class="r hm">${money(total.value)}</span>`);

  show('closedCard', stocks.closed.length > 0);
  setHtml('closed', stocks.closed.map((s) => `
    <div class="tx num" style="grid-template-columns:minmax(0,1fr) auto">
      <span><span class="tk">${esc(s.ticker)}</span>
        <small class="mute" style="display:block;font-size:12px">${esc(s.role)} · gains ${signedMoney(s.realized)} · dividends ${money(s.dividends)}</small></span>
      <b class="${upDown(s.totalReturn)}">${signedMoney(s.totalReturn)} · ${percent(s.returnPct)}</b>
    </div>`).join(''));

  renderDetail(stocks, stocks.held.find((s) => s.ticker === selected), wide);
  renderRecentTrades(stocks);
}

/** One row of the holdings table. Columns marked hd show on wide screens, hm on phones. */
function stockRow(s, selected) {
  const change = changeVsAvg(s);
  const dot = `<span class="dot" style="background:${roleColor(s)}"></span>`;
  return `<button class="hr num" data-sel="${esc(s.ticker)}" aria-pressed="${selected}">
    <span><span class="tk">${esc(s.ticker)}</span><small>${esc(s.sector)}</small>
      <small class="hm">${dot} ${esc(s.role)} · ${(s.weight ?? 0).toFixed(1)}% (ideal ${idealText(s)})</small></span>
    <span class="hd hx">${dot} ${esc(s.role)}</span>
    <span class="r hd">${s.shares.toLocaleString('en-US')}</span>
    <span class="r hd hx">${money(s.avgCost, 2)}</span>
    <span class="r hd">${money(s.price, 2)}<small class="${upDown(change)}">${percent(change)}</small></span>
    <span class="r hd" style="font-weight:600">${money(s.marketValue)}</span>
    <span class="r hd">${(s.weight ?? 0).toFixed(2)}%<small>ideal ${idealText(s)}</small></span>
    <span class="r hd ${upDown(s.totalReturn)}">${signedMoney(s.totalReturn)}<small class="${upDown(s.totalReturn)}">${percent(s.returnPct)}</small></span>
    <span class="r hm" style="font-weight:600">${money(s.marketValue)}<small class="${upDown(s.totalReturn)}" style="font-weight:600">${percent(s.returnPct)} total</small></span>
  </button>`;
}

/** The detail panel: beside the table on wide screens, a sheet from the bottom otherwise. */
function renderDetail(stocks, s, wide) {
  const panel = $('det');
  if (!s) {
    panel.innerHTML = '';
    panel.classList.remove('open');
    $('shade').classList.remove('open');
    return;
  }
  const change = changeVsAvg(s);
  let breakEven = '';
  if (s.breakEven != null) {
    breakEven = s.breakEven <= 0
      ? 'Dividends and sales have already paid back your whole cost here; the shares you hold are effectively free.'
      : `Counting dividends and realized gains, your break-even price is ${money(s.breakEven, 2)}. The price is ${s.price >= s.breakEven ? 'above' : 'below'} it by ${Math.abs(((s.price - s.breakEven) / s.breakEven) * 100).toFixed(1)}%.`;
  }
  const facts = [
    ['Shares', s.shares.toLocaleString('en-US')],
    ['Market value', money(s.marketValue)],
    ['Cost', money(s.cost)],
    ['Weight · ideal', `${(s.weight ?? 0).toFixed(2)}% · ${idealText(s)}`],
    ['Unrealized', signedMoney(s.unrealized), upDown(s.unrealized)],
    ['Realized', s.realized ? signedMoney(s.realized) : '—', upDown(s.realized)],
    ['Dividends', signedMoney(s.dividends), upDown(s.dividends)],
    ['Total return', `${signedMoney(s.totalReturn)} · ${percent(s.returnPct)}`, upDown(s.totalReturn)],
    ['XIRR', s.xirr == null ? '—' : percent(s.xirr), upDown(s.xirr)],
    ['Yield on cost', s.dividendYield == null ? '—' : s.dividendYield.toFixed(2) + '%'],
  ];
  const closeButton = wide ? '' : `<button class="icon" data-act="closeDet" aria-label="Close details">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>`;

  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
      <div><h2 style="font-size:22px">${esc(s.ticker)}</h2>
        <span class="mute" style="font-size:13px">${esc(s.company || s.sector)} · ${esc(s.sector)} · ${esc(s.role)}</span></div>
      ${closeButton}
    </div>
    <div class="num" style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap">
      <b style="font:700 30px/1 var(--hd)">${money(s.price, 2)}</b>
      <span class="${upDown(change)}" style="font-weight:600;font-size:13px">${percent(change)} vs avg ${money(s.avgCost, 2)}</span>
    </div>
    ${breakEven ? `<div style="background:var(--soft);border-radius:12px;padding:12px 14px;font-size:14px">${breakEven}</div>` : ''}
    <div class="grid2 num">${facts.map(([label, value, cls]) => `<div><span>${label}</span><b class="${cls || ''}">${value}</b></div>`).join('')}</div>
    ${stockActivity(stocks, s)}`;

  const open = !wide && !!state.selectedStock;
  panel.classList.toggle('open', open);
  $('shade').classList.toggle('open', open);
}

/** Colours for a trade's tag: [background, text] CSS variable names. */
function tradeTag(trade) {
  if (isDividend(trade)) return ['upbg', 'up', 'DIVIDEND'];
  if (isSell(trade)) return ['sellBg', 'sellInk', esc(trade.type.toUpperCase())];
  return ['buyBg', 'buyInk', esc((trade.type || '').toUpperCase())];
}

const sheetDot = (trade, show) => (show ? `<span class="dot" style="background:${esc(trade.color)};margin-right:6px"></span>` : '');
const fromSeveralSheets = (trades) => new Set(trades.map((t) => t.color)).size > 1;

/** The selected stock's own trades and dividends, newest first (inside the detail panel). */
function stockActivity(stocks, s) {
  const trades = stocks.trades.filter((t) => t.ticker === s.ticker);
  if (!trades.length) return '';
  const several = fromSeveralSheets(stocks.trades);
  const rows = trades.slice(0, 8).map((t) => {
    const [bg, ink, label] = tradeTag(t);
    const dividend = isDividend(t);
    const gain = isSell(t) && t.gain != null
      ? `<small class="${upDown(t.gain)}" style="display:block;font-size:11px;font-weight:600">${signedMoney(t.gain)}</small>` : '';
    return `<div class="tx num" style="font-size:13px;padding:9px 0">
      <span class="tag" style="background:var(--${bg});color:var(--${ink})">${label}</span>
      <span class="mute">${sheetDot(t, several)}${dayLabel(t.day)}${dividend ? '' : ` · ${t.shares ?? ''} @ ${money(t.price, 2)}`}</span>
      <span style="text-align:right"><b class="${dividend ? 'up' : ''}">${dividend ? '+' : ''}${money(t.amount)}</b>${gain}</span>
    </div>`;
  }).join('');
  const older = trades.length > 8 ? `<p class="mute" style="margin:8px 0 0;font-size:12px">${trades.length - 8} older entries in your sheet</p>` : '';
  return `<div><h3 style="font-size:15px;margin:2px 0 2px">Recent activity</h3>${rows}${older}</div>`;
}

/** The latest trades and dividends across all picked stock sheets. */
function renderRecentTrades(stocks) {
  show('tradesCard', stocks.hasStocks);
  const several = fromSeveralSheets(stocks.trades);
  const trades = stocks.trades.slice(0, 12);
  setHtml('txBox', trades.length ? trades.map((t) => {
    const [bg, ink, label] = tradeTag(t);
    const dividend = isDividend(t);
    const gain = t.gain != null && isSell(t)
      ? `<small class="${upDown(t.gain)}" style="display:block;font-size:12px;font-weight:600">${signedMoney(t.gain)} gain</small>` : '';
    return `<div class="tx num">
      <span class="tag" style="background:var(--${bg});color:var(--${ink})">${label}</span>
      <span><span class="tk" style="font-size:14px">${sheetDot(t, several)}${esc(t.ticker)}</span>
        <small class="mute" style="display:block;font-size:12px">${dayLabel(t.day)} · ${t.shares ?? ''}${dividend ? ' shares' : ` @ ${money(t.price, 2)}`}</small></span>
      <span style="text-align:right"><b class="${dividend ? 'up' : ''}">${dividend ? '+' : ''}${money(t.amount)}</b>${gain}</span>
    </div>`;
  }).join('') : '<div class="empty">No Stock_Transaction tab, or no trades yet.</div>');
}
