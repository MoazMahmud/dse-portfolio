// Stock sheets: the Portfolio, Statistics, ROI_History and Stock_Transaction tabs.
// Values arrive formatted ("৳ 1,234.50", "12.5%"), and columns are found by their header names.

import { columns, toNumber, textToDay } from './sheet-values.js';
import { xirr } from './xirr.js';
import { today } from '../format.js';

/**
 * The Portfolio tab: one row per stock, and a totals row at the bottom
 * (its Stock cell is a count such as "10" and its Role is empty).
 * Returns { held, closed, totals } where held/closed are stock records.
 */
export function parsePortfolio(values) {
  if (!values || values.length < 2) return null;
  const col = columns(values[0]);
  if (!col.has('stock')) return null;

  const stocks = [];
  let totalsRow = null;
  for (const row of values.slice(1)) {
    const ticker = col.text(row, 'stock');
    const role = col.text(row, 'role');
    if (!ticker) continue;
    if (/^\d+$/.test(ticker) && !role) {
      totalsRow = row;
      break;
    }
    stocks.push({
      ticker,
      role: role || 'Other',
      company: col.text(row, 'company'),
      sector: col.text(row, 'sector') || 'Other',
      shares: col.number(row, 'quantity') || 0,
      cost: col.number(row, 'cost') || 0,
      weight: col.number(row, '%market'), // % of market value
      ideal: col.number(row, 'ideal'), // target % of market value
      avgCost: col.number(row, 'avg cost'),
      price: col.number(row, 'price'),
      marketValue: col.number(row, 'market value') || 0,
      unrealized: col.number(row, 'unrealized gain') || 0,
      realized: col.number(row, 'realized gain') || 0,
      dividends: col.number(row, 'dividend') || 0,
      dividendYield: col.number(row, 'dividend %'),
      adjustedCost: col.number(row, 'adjusted cost'), // cost minus dividends and realized gains
      breakEven: col.number(row, 'adjusted rate'), // adjusted cost per share
      totalReturn: col.number(row, 'roi') || 0,
      returnPct: col.number(row, 'roi %'),
      xirr: col.number(row, 'xirr'),
    });
  }

  const held = stocks.filter((s) => s.shares > 0);
  const closed = stocks.filter((s) => s.shares <= 0);
  const sum = (list, key) => list.reduce((total, s) => total + (s[key] || 0), 0);

  const totals = {
    marketValue: sum(held, 'marketValue'),
    cost: sum(held, 'cost'),
    unrealized: sum(stocks, 'unrealized'),
    realized: sum(stocks, 'realized'),
    dividends: sum(stocks, 'dividends'),
    totalReturn: sum(stocks, 'totalReturn'),
    returnPct: null,
    xirr: null,
  };
  // The sheet's own totals row wins when it's there.
  if (totalsRow) {
    const fromSheet = (name) => col.number(totalsRow, name);
    totals.marketValue = fromSheet('market value') ?? totals.marketValue;
    totals.cost = fromSheet('cost') ?? totals.cost;
    totals.unrealized = fromSheet('unrealized gain') ?? totals.unrealized;
    totals.realized = fromSheet('realized gain') ?? totals.realized;
    totals.dividends = fromSheet('dividend') ?? totals.dividends;
    totals.totalReturn = fromSheet('roi') ?? totals.totalReturn;
    totals.returnPct = fromSheet('roi %');
    totals.xirr = fromSheet('xirr');
  }

  // "base" is the amount a return % is measured against (worked back from the sheet's own ROI %).
  totals.base = totals.returnPct ? totals.totalReturn / (totals.returnPct / 100) : totals.cost || 0;
  if (totals.returnPct == null && totals.base) totals.returnPct = (totals.totalReturn / totals.base) * 100;
  for (const s of stocks) {
    s.base = s.returnPct ? s.totalReturn / (s.returnPct / 100) : s.cost;
    if (s.dividendYield == null && s.base) s.dividendYield = (s.dividends / s.base) * 100;
  }
  for (const s of held) {
    if (s.weight == null) s.weight = totals.marketValue ? (s.marketValue / totals.marketValue) * 100 : 0;
  }

  return { held, closed, totals };
}

/** The Statistics tab: label/value rows. */
export function parseStats(values) {
  const byLabel = {};
  for (const row of values || []) {
    if (row && row[0]) byLabel[String(row[0]).trim().toLowerCase()] = row[1];
  }
  const find = (pattern) => {
    for (const label in byLabel) if (pattern.test(label)) return byLabel[label];
  };
  return {
    netDeposit: toNumber(find(/^net deposit/)),
    dividendTax: toNumber(find(/^tax on divid/)),
    fees: toNumber(find(/^fees?$/)),
    cagr: toNumber(find(/cagr/)),
    years: toNumber(find(/^years?$/)),
    since: find(/^investment date/) || null,
  };
}

/** The ROI_History tab: total return % by date, oldest first, for the chart. */
export function parseReturnHistory(values) {
  if (!values || values.length < 2) return [];
  const col = columns(values[0]);
  if (!col.has('date') || !col.has('roi %')) return [];
  return values
    .slice(1)
    .map((row) => ({ day: textToDay(col.get(row, 'date')), pct: col.number(row, 'roi %') }))
    .filter((p) => p.day != null && p.pct != null)
    .sort((a, b) => a.day - b.day);
}

/** The Stock_Transaction tab: buys, sells and cash dividends, newest first. */
export function parseTrades(values) {
  if (!values || values.length < 2) return [];
  const col = columns(values[0]);
  return values
    .slice(1)
    .map((row) => {
      const day = textToDay(col.get(row, 'record date'));
      const cashflowDay = textToDay(col.get(row, 'cashflow date'));
      return {
        day,
        cashDay: cashflowDay ?? day, // when the money moved
        paid: cashflowDay != null, // false for a dividend that's declared but not paid yet
        ticker: col.text(row, 'stock'),
        type: col.text(row, 'type'),
        shares: col.number(row, 'quantity'),
        price: col.number(row, 'price'),
        amount: col.number(row, 'net amount'),
        gain: col.number(row, 'gain'),
      };
    })
    .filter((t) => t.ticker && t.day != null)
    .sort((a, b) => b.day - a.day);
}

export const isSell = (trade) => /sell/i.test(trade.type);
export const isDividend = (trade) => /dividend/i.test(trade.type);

/**
 * Cash flows for XIRR, the same way the sheet's XIRR works them out: a buy is money out, a sale or
 * a cash dividend is money in, each on its Cashflow Date (rows without one are left out), and what
 * is still held counts at market value today. Stock dividends move no money.
 */
export function stockCashFlows(trades, marketValue) {
  const flows = [];
  for (const t of trades) {
    if (!t.paid || !t.amount) continue;
    if (/^buy/i.test(t.type)) flows.push({ day: t.cashDay, amount: -t.amount });
    else if (isSell(t) || /cash dividend/i.test(t.type)) flows.push({ day: t.cashDay, amount: t.amount });
  }
  if (marketValue > 0.005) flows.push({ day: today(), amount: marketValue });
  return flows;
}

/**
 * Combine one or more parsed stock sheets. The same stock held in two sheets becomes one row.
 * Each part is { portfolio, stats, history, trades, name, color }.
 * With no parts this returns an empty portfolio, so a fixed-income-only view still works.
 */
export function mergeStockSheets(parts) {
  const single = parts.length === 1;
  const totals = {
    marketValue: 0, cost: 0, unrealized: 0, realized: 0, dividends: 0, totalReturn: 0, base: 0,
    returnPct: null,
    xirr: null,
  };
  const held = new Map();
  const closed = new Map();

  const addStock = (map, stock, extra) => {
    const s = { ...stock, ...extra };
    const existing = map.get(s.ticker);
    if (!existing) {
      map.set(s.ticker, s);
      return;
    }
    for (const key of ['shares', 'cost', 'marketValue', 'unrealized', 'realized', 'dividends', 'totalReturn', 'base', 'idealAmount']) {
      existing[key] = (existing[key] || 0) + (s[key] || 0);
    }
    existing.adjustedCost = (existing.adjustedCost ?? 0) + (s.adjustedCost ?? 0);
    existing.xirr = null;
    existing.inSeveralSheets = true;
  };

  for (const part of parts) {
    const p = part.portfolio;
    for (const key of ['marketValue', 'cost', 'unrealized', 'realized', 'dividends', 'totalReturn', 'base']) {
      totals[key] += p.totals[key] || 0;
    }
    // Keep each sheet's ideal as an amount, so combined ideals stay right.
    p.held.forEach((s) => addStock(held, s, { idealAmount: ((s.ideal || 0) / 100) * p.totals.marketValue }));
    p.closed.forEach((s) => addStock(closed, s, {}));
  }
  totals.returnPct = totals.base ? (totals.totalReturn / totals.base) * 100 : null;

  // Per-share and percentage figures have to be worked out again for stocks held in several sheets.
  const recompute = (s) => {
    if (s.inSeveralSheets) {
      s.avgCost = s.shares ? s.cost / s.shares : s.avgCost;
      s.breakEven = s.shares && s.adjustedCost ? s.adjustedCost / s.shares : s.breakEven;
      s.returnPct = s.base ? (s.totalReturn / s.base) * 100 : null;
      s.dividendYield = s.base ? (s.dividends / s.base) * 100 : null;
    }
    return s;
  };
  const heldList = [...held.values()].map(recompute);
  const closedList = [...closed.values()].map(recompute);
  if (!single) {
    for (const s of heldList) {
      s.weight = totals.marketValue ? (s.marketValue / totals.marketValue) * 100 : 0;
      s.ideal = totals.marketValue ? (s.idealAmount / totals.marketValue) * 100 : null;
    }
  }

  const stats = {
    netDeposit: 0, dividendTax: 0, fees: 0,
    cagr: single ? parts[0].stats.cagr : null,
    years: Math.max(0, ...parts.map((p) => p.stats.years || 0)) || null,
    since: single ? parts[0].stats.since : null,
  };
  for (const part of parts) {
    for (const key of ['netDeposit', 'dividendTax', 'fees']) stats[key] += part.stats[key] || 0;
  }

  const trades = parts
    .flatMap((part) => part.trades.map((t) => ({ ...t, color: part.color })))
    .sort((a, b) => b.day - a.day);

  // XIRR can't be added up across sheets, so it's worked out again from all their cash flows.
  // A sheet that holds stocks but has no transactions (the tab is optional) leaves it unknown,
  // since its market value would look like money that came from nowhere. With one sheet, the
  // sheet's own figure is shown.
  const missingTrades = parts.some((part) => part.portfolio.totals.marketValue > 0.005
    && !part.trades.some((t) => t.paid && /^buy/i.test(t.type)));
  const flows = missingTrades ? null : stockCashFlows(trades, totals.marketValue);
  totals.xirr = (single ? parts[0].portfolio.totals.xirr : null) ?? (flows && xirr(flows));

  return {
    held: heldList,
    closed: closedList,
    totals,
    stats,
    trades,
    flows, // null when a sheet's transactions are missing
    series: parts.filter((p) => p.history.length).map((p) => ({ name: p.name, color: p.color, points: p.history })),
    hasStocks: heldList.length + closedList.length > 0,
  };
}
