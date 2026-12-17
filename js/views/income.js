// Income: the average yearly income card, income totals, dividends by stock, and income by year.

import { state } from '../state.js';
import { $, esc, setHtml, setText, show } from '../dom.js';
import { money, signedMoney, plainMoney, shortMoney, upDown } from '../format.js';
import { incomeByYear } from '../model.js';

const INCOME_COLORS = { dividends: 'var(--core)', gains: 'var(--grow)', coupons: 'var(--teal)' };

export function renderIncome(stocks, parts, fixed) {
  const t = stocks.totals;
  const stats = stocks.stats;
  const coupons = fixed ? fixed.totals.totalReturn : 0;
  const couponTax = fixed ? fixed.totals.tax : 0;

  setText('inKicker', stats.since ? 'Since ' + stats.since : parts.length > 1 ? parts.length + ' portfolios combined' : '');

  // Totals cards
  setText('iNet', money(t.dividends + t.realized + coupons));
  setText('iNetSub', fixed ? 'dividends + realized gains + coupons' : 'dividends + realized gains');
  setText('iDiv', money(t.dividends));
  setText('iDivSub', 'Tax paid ' + money(stats.dividendTax));
  show('iCpnCard', !!fixed);
  $('iKpis').classList.toggle('k5', !!fixed);
  if (fixed) {
    setText('iCpn', money(coupons));
    setText('iCpnSub', `Fixed income, after ${money(couponTax)} tax`);
  }
  setText('iRg', signedMoney(t.realized));
  $('iRg').className = 'num ' + upDown(t.realized);
  setText('iFee', money((stats.fees || 0) + (stats.dividendTax || 0) + couponTax));
  setText('iFeeSub', `Fees ${money(stats.fees)} · dividend tax ${money(stats.dividendTax)}` + (fixed ? ` · coupon tax ${money(couponTax)}` : ''));

  renderDividendsByStock(stocks);

  // Which kinds of income this view has, as [key, column title]
  const kinds = [
    ...(stocks.hasStocks ? [['dividends', 'Dividends'], ['gains', 'Gains']] : []),
    ...(fixed ? [['coupons', 'Coupons']] : []),
  ];
  const years = incomeByYear(stocks, fixed);
  renderAverageCard(years, kinds);
  renderYearTable(years, kinds);
}

/** Dividends per stock, by amount or by yield on cost. Stocks you've sold are lighter. */
function renderDividendsByStock(stocks) {
  setHtml('divSeg', [['amount', 'Amount'], ['yield', 'Yield']]
    .map(([key, label]) => `<button data-div="${key}" aria-pressed="${state.dividendMode === key}">${label}</button>`)
    .join(''));
  const byYield = state.dividendMode === 'yield';
  const measure = (s) => (byYield ? s.dividendYield || 0 : s.dividends);
  const rows = [...stocks.held.map((s) => ({ ...s, stillHeld: true })), ...stocks.closed.map((s) => ({ ...s, stillHeld: false }))]
    .filter((s) => s.dividends > 0)
    .sort((a, b) => measure(b) - measure(a));
  const largest = Math.max(...rows.map(measure), 1e-9);
  setHtml('divBox', rows.length ? rows.map((s) => `
    <div class="dv num">
      <span class="tk" style="font-size:13px;${s.stillHeld ? '' : 'color:var(--mute)'}">${esc(s.ticker)}</span>
      <div class="bar" style="height:10px"><i style="width:${((measure(s) / largest) * 100).toFixed(1)}%;background:var(--up);${s.stillHeld ? '' : 'opacity:.4'}"></i></div>
      <span style="text-align:right;font-weight:600">${byYield ? (s.dividendYield == null ? '—' : s.dividendYield.toFixed(2) + '%') : money(s.dividends)}</span>
    </div>`).join('') : '<div class="empty">No dividends recorded yet.</div>');
}

/** The card at the top: average yearly income, what it's made of, and one column per year. */
function renderAverageCard(years, kinds) {
  show('iHero', years.length > 0);
  if (!years.length) return;

  const count = years.length;
  const average = (key) => years.reduce((sum, y) => sum + y[key], 0) / count;
  const averageTotal = average('total');
  const oldestFirst = [...years].sort((a, b) => a.year - b.year);
  const thisYear = new Date().getFullYear();

  setText('hAvg', money(averageTotal));
  setText('hAvgSub', `About ${money(averageTotal / 12)} a month · `
    + (count > 1 ? `average of ${count} years, ${oldestFirst[0].year}–${oldestFirst[count - 1].year}` : `from ${oldestFirst[0].year} only`));

  // What the average is made of
  const parts = kinds.map(([key, label]) => ({ key, label, amount: average(key) }));
  const positiveTotal = parts.reduce((sum, p) => sum + Math.max(0, p.amount), 0) || 1;
  setHtml('hBar', parts.map((p) => (p.amount > 0
    ? `<i style="width:${((p.amount / positiveTotal) * 100).toFixed(2)}%;background:${INCOME_COLORS[p.key]}" title="${p.label}"></i>` : '')).join(''));
  setHtml('hLeg', parts.map((p) => `<span><span class="dot" style="background:${INCOME_COLORS[p.key]}"></span>${p.label}<b class="num">${plainMoney(p.amount)}</b></span>`).join(''));

  // One stacked column per year (losses are left out of the bar), with a dashed line at the average
  const barHeight = (y) => kinds.reduce((sum, [key]) => sum + Math.max(0, y[key]), 0);
  const tallest = Math.max(...oldestFirst.map(barHeight), averageTotal, 1);
  const columns = oldestFirst.map((y) => {
    const segments = kinds
      .map(([key]) => (y[key] > 0 ? `<i style="flex:${y[key].toFixed(2)};background:${INCOME_COLORS[key]}"></i>` : ''))
      .reverse() // first kind at the bottom
      .join('');
    return `<div class="hstack" style="height:${((barHeight(y) / tallest) * 100).toFixed(1)}%" title="${y.year}: ${money(y.total)}">${segments}</div>`;
  }).join('');
  const labels = oldestFirst.map((y) => `<span><b class="num">${shortMoney(y.total)}</b>${y.year}${y.year === thisYear ? ' so far' : ''}</span>`).join('');
  setHtml('hYears', `
    <div class="hplot">${columns}<i class="havg" style="bottom:${((averageTotal / tallest) * 100).toFixed(1)}%"><span>avg</span></i></div>
    <div class="hlab">${labels}</div>`);
}

/** Income by year as a table, newest first, with the average per year at the bottom. */
function renderYearTable(years, kinds) {
  $('yrBox').style.setProperty('--yc', kinds.length);
  if (!years.length) {
    setHtml('yrBox', '<div class="empty">No income recorded yet.</div>');
    return;
  }
  const thisYear = new Date().getFullYear();
  const count = years.length;
  const sum = (key) => years.reduce((total, y) => total + y[key], 0);
  const largest = Math.max(...years.map((y) => y.total), 1e-9);
  const cell = (amount, cls = '') => `<span class="r ${cls}">${plainMoney(amount)}</span>`;

  const header = `<div class="yr yh"><span>Year</span>${kinds.map(([, title]) => `<span class="r">${title}</span>`).join('')}<span class="r">Total</span></div>`;
  const rows = years.map((y) => `
    <div class="yr num">
      <span><b>${y.year}</b>${y.year === thisYear ? '<small>so far</small>' : ''}</span>
      ${kinds.map(([key]) => cell(y[key], y[key] < 0 ? 'down' : '')).join('')}
      <span class="r"><b>${plainMoney(y.total)}</b><i class="ybar" style="width:${Math.max(0, (y.total / largest) * 100).toFixed(1)}%"></i></span>
    </div>`).join('');
  const averageRow = `
    <div class="yr num yavg">
      <span><b>Average</b><small>per year, ${count} year${count > 1 ? 's' : ''}</small></span>
      ${kinds.map(([key]) => cell(sum(key) / count)).join('')}
      <span class="r"><b>${money(sum('total') / count)}</b></span>
    </div>`;
  setHtml('yrBox', header + rows + averageRow);
}
