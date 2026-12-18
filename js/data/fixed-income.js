// Fixed-income sheets (sukuk, sanchayapatra, FDR, DPS): the Holdings and Transactions tabs.
// These are read unformatted: numbers come raw, dates as serial numbers, percentages as fractions (0.09).
// Everything except the description of each holding is worked out here from Transactions.

import { columns, toNumber, cellToDay } from './sheet-values.js';
import { xirr } from './xirr.js';
import { today as todayDay } from '../format.js';

/** What a Transactions row does with the money. */
function transactionKind(type) {
  const t = String(type || '').toLowerCase();
  if (/buy|purchase|invest|deposit|install/.test(t)) return 'buy'; // money in (a DPS instalment too)
  if (/coupon|profit|interest|income/.test(t)) return 'coupon'; // profit paid out
  if (/matur|encash|redeem|redemption|sell/.test(t)) return 'back'; // principal paid back: closes the holding
  return null;
}

/** A rate cell: 0.09 (unformatted 9%) or "9%" → 9. */
function toRate(value) {
  if (typeof value === 'number') return value < 1 ? value * 100 : value;
  return toNumber(value);
}

/**
 * Read one fixed-income sheet. Each sheet belongs to one person (its owner);
 * an old-style Holder column, if present, overrides that per row.
 */
export function parseFixedIncome(holdingValues, transactionValues, owner) {
  if (!holdingValues || holdingValues.length < 2) return null;
  const col = columns(holdingValues[0]);
  if (!col.has('id')) return null;

  const holdings = [];
  for (const row of holdingValues.slice(1)) {
    const id = col.text(row, 'id');
    const type = col.text(row, 'type');
    if (!id || !type) continue; // blank rows, and the totals row (it has no Type)
    holdings.push({
      id,
      type,
      holder: col.text(row, 'holder') || owner || '',
      name: col.text(row, 'name') || id,
      institution: col.text(row, 'institution') || col.text(row, 'issuer') || col.text(row, 'bank'),
      reference: col.text(row, 'reference no') || col.text(row, 'reference') || col.text(row, 'ref no'),
      purchased: cellToDay(col.get(row, 'purchase date')),
      maturity: cellToDay(col.get(row, 'maturity date')),
      rate: toRate(col.get(row, 'rate %') ?? col.get(row, 'rate')),
    });
  }

  const tx = columns((transactionValues || [])[0]);
  const transactions = (transactionValues || [])
    .slice(1)
    .map((row) => {
      const gross = toNumber(tx.get(row, 'gross'));
      const tax = toNumber(tx.get(row, 'tax')) || 0;
      const type = tx.text(row, 'type');
      return {
        day: cellToDay(tx.get(row, 'date')),
        id: tx.text(row, 'id'),
        type,
        kind: transactionKind(type),
        tax,
        net: gross != null ? gross - tax : toNumber(tx.get(row, 'net')),
        note: tx.text(row, 'notes'),
      };
    })
    .filter((t) => t.day != null && t.id && t.kind && t.net != null);

  return { holdings, transactions };
}

/**
 * Work out every holding's numbers from its transactions, plus totals across all of them.
 * @param parts      parsed sheets: { holdings, transactions, id, color }
 * @param colorOf    holder name → colour (the matching stock sheet's), or null
 */
export function buildFixedIncome(parts, colorOf) {
  const today = todayDay();
  const rows = [];

  for (const part of parts) {
    const byId = new Map();
    for (const h of part.holdings) {
      const row = {
        ...h,
        color: colorOf(h.holder) || part.color,
        invested: 0, coupons: 0, tax: 0, returned: 0,
        transactions: [],
      };
      byId.set(h.id, row);
      rows.push(row);
    }
    for (const t of part.transactions) {
      const row = byId.get(t.id);
      if (!row) continue;
      row.transactions.push(t);
      row.tax += t.tax || 0;
      if (t.kind === 'buy') row.invested += t.net;
      else if (t.kind === 'coupon') row.coupons += t.net;
      else row.returned += t.net;
    }
  }
  if (!rows.length) return null;

  const totals = { outstanding: 0, invested: 0, coupons: 0, tax: 0, returned: 0, totalReturn: 0, xirr: null, byType: {} };
  const allFlows = [];

  for (const row of rows) {
    // Any Maturity or Encash row closes the holding, even when less comes back than went in
    // (an early-encashment penalty). The shortfall, or anything extra paid with the principal,
    // counts towards its return.
    const closedOut = row.transactions.some((t) => t.kind === 'back');
    row.outstanding = closedOut ? 0 : Math.max(0, row.invested - row.returned);
    row.totalReturn = row.coupons + (closedOut ? row.returned - row.invested : 0);
    row.active = !closedOut && (row.outstanding > 0.005 || (!row.transactions.length && (row.maturity == null || row.maturity >= today)));
    row.incomePct = row.invested ? (row.coupons / row.invested) * 100 : null;

    // Cash flows for XIRR: buys are money out, everything else money in.
    // What's still held counts at face value today.
    const flows = row.transactions.map((t) => ({ day: t.day, amount: t.kind === 'buy' ? -t.net : t.net }));
    if (row.outstanding > 0.005) flows.push({ day: today, amount: row.outstanding });
    // A DPS or FDR that hasn't paid anything yet has no return to show until it does.
    row.xirr = row.active && row.coupons < 0.005 ? null : xirr(flows);
    allFlows.push(...flows);

    const paidBack = row.transactions.filter((t) => t.kind === 'back').map((t) => t.day);
    row.closedOn = row.active ? null : paidBack.length ? Math.max(...paidBack) : row.maturity;

    for (const key of ['outstanding', 'invested', 'coupons', 'tax', 'returned', 'totalReturn']) totals[key] += row[key];
    if (row.outstanding > 0.005) totals.byType[row.type] = (totals.byType[row.type] || 0) + row.outstanding;
  }
  totals.xirr = xirr(allFlows);
  totals.incomePct = totals.invested ? (totals.totalReturn / totals.invested) * 100 : null;

  const active = rows.filter((r) => r.active).sort((a, b) => b.outstanding - a.outstanding);
  const closed = rows.filter((r) => !r.active).sort((a, b) => (b.closedOn || 0) - (a.closedOn || 0));
  const transactions = rows
    .flatMap((r) => r.transactions.map((t) => ({ ...t, name: r.name, holder: r.holder, color: r.color })))
    .sort((a, b) => b.day - a.day);

  // flows: every holding's cash flows plus what's still held at face value today, for a combined XIRR.
  return { active, closed, totals, transactions, flows: allFlows, today, holders: [...new Set(rows.map((r) => r.holder))] };
}
