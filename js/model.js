// Turns the loaded sheet values into the numbers the screens show, for whatever is picked.

import { state } from './state.js';
import { isStock, isFixedIncome, ownerOf, ownerColor, pickedSheets } from './selection.js';
import { parsePortfolio, parseStats, parseReturnHistory, parseTrades, mergeStockSheets, isSell, isDividend } from './data/stocks.js';
import { parseFixedIncome, buildFixedIncome } from './data/fixed-income.js';
import { xirr } from './data/xirr.js';
import { yearOf } from './format.js';

/** A stock sheet's parsed tabs (kept until the sheet reloads), or null if not loaded. */
export function stockSheet(sheet) {
  const d = state.data[sheet.id];
  if (!d || !d.pf || !isStock(sheet)) return null;
  if (!d.parsed) {
    const portfolio = parsePortfolio(d.pf);
    d.parsed = portfolio && {
      portfolio,
      stats: parseStats(d.st),
      history: parseReturnHistory(d.roi),
      trades: parseTrades(d.tx),
      name: sheet.name,
      color: sheet.color,
    };
  }
  return d.parsed;
}

/** A fixed-income sheet's parsed tabs, or null if not loaded. */
export function fixedIncomeSheet(sheet) {
  const d = state.data[sheet.id];
  if (!d || !d.h || !isFixedIncome(sheet)) return null;
  if (!d.parsed) {
    const parsed = parseFixedIncome(d.h, d.t, ownerOf(sheet));
    d.parsed = parsed && { ...parsed, id: sheet.id, name: sheet.name, color: sheet.color };
  }
  return d.parsed;
}

/** Fixed-income numbers for some sheets (others are ignored), or null if none have holdings. */
export function fixedIncomeFor(sheets) {
  const parts = sheets.filter(isFixedIncome).map(fixedIncomeSheet).filter(Boolean);
  return parts.length ? buildFixedIncome(parts, ownerColor) : null;
}

/**
 * Everything the screens need for the picked sheets:
 *   stocks  merged stock sheets (empty when only fixed income is picked)
 *   fixed   fixed income, or null when none is picked
 *   parts   the parsed stock sheets, one per sheet
 * stocks is null when nothing has loaded yet.
 */
export function currentModel() {
  const sheets = pickedSheets();
  const parts = sheets.map(stockSheet).filter(Boolean);
  const fixed = fixedIncomeFor(sheets);
  const stocks = parts.length || fixed ? mergeStockSheets(parts) : null;
  return { sheets, parts, stocks, fixed };
}

/**
 * Totals across stocks and fixed income. Stocks count at market value; fixed income counts only
 * what's still held, at face value. The return % is measured against what was invested in both.
 * xirr is worked out from every picked portfolio's cash flows together (stocks and fixed income,
 * same-day flows included), with what's still held counted as money in today.
 */
export function overall(stocks, fixed) {
  const fixedValue = fixed ? fixed.totals.outstanding : 0;
  const value = stocks.totals.marketValue + fixedValue;
  const totalReturn = stocks.totals.totalReturn + (fixed ? fixed.totals.totalReturn : 0);
  const base = (stocks.totals.base || 0) + (fixed ? fixed.totals.invested : 0);
  return {
    value,
    fixedValue,
    totalReturn,
    base,
    returnPct: base ? (totalReturn / base) * 100 : null,
    xirr: stocks.flows ? xirr([...stocks.flows, ...(fixed ? fixed.flows : [])]) : null,
    hasStocks: stocks.hasStocks,
  };
}

/**
 * Income by calendar year, newest first: dividends by the day they were paid, realized gains by the
 * day of the sale, coupons by the day they were paid. Profit paid together with the principal at
 * maturity (or an encashment penalty) counts in the year the holding closed.
 */
export function incomeByYear(stocks, fixed) {
  const years = {};
  const yearRow = (year) => (years[year] ||= { year, dividends: 0, gains: 0, coupons: 0 });

  for (const t of stocks.trades) {
    if (isDividend(t)) yearRow(yearOf(t.cashDay)).dividends += t.amount || 0;
    else if (isSell(t)) yearRow(yearOf(t.cashDay)).gains += t.gain || 0;
  }
  if (fixed) {
    for (const t of fixed.transactions) {
      if (t.kind === 'coupon') yearRow(yearOf(t.day)).coupons += t.net;
    }
    for (const h of fixed.closed) {
      const extra = h.totalReturn - h.coupons;
      if (Math.abs(extra) > 0.005 && h.closedOn != null) yearRow(yearOf(h.closedOn)).coupons += extra;
    }
  }
  return Object.values(years)
    .map((r) => ({ ...r, total: r.dividends + r.gains + r.coupons }))
    .sort((a, b) => b.year - a.year);
}
