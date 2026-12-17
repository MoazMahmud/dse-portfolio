// Fixed income: what's still held, closed holdings and recent payments.

import { state } from '../state.js';
import { esc, setHtml, setText, show, $ } from '../dom.js';
import { money, signedMoney, percent, unsignedPercent, rate, upDown, dayLabel, monthLabel, timeUntil, joinDots } from '../format.js';
import { isFixedIncome, pickLabel } from '../selection.js';
import { fixedIncomeSheet } from '../model.js';
import { notice } from './shell.js';

/** Colours for a transaction's tag: [background, text] CSS variable names. */
const TAG_COLORS = { buy: ['buyBg', 'buyInk'], coupon: ['upbg', 'up'], back: ['sellBg', 'sellInk'] };

export function renderFixedIncome(fixed) {
  show('fiBody', !!fixed, 'flex');
  setHtml('fiEmpty', fixed ? '' : emptyMessage());
  if (!fixed) {
    setText('h-fi', 'Fixed income');
    setText('fiKicker', 'Sukuk and sanchayapatra');
    return;
  }

  const t = fixed.totals;
  const severalPeople = fixed.holders.length > 1;
  const today = fixed.today;

  setText('h-fi', t.xirr == null ? 'Fixed income' : `Fixed income is returning ${t.xirr.toFixed(2)}% a year`);
  setText('fiKicker', joinDots(
    fixed.active.length + ' held',
    fixed.closed.length && fixed.closed.length + ' closed',
    severalPeople ? fixed.holders.join(' & ') : fixed.holders[0],
  ));

  // Headline cards
  setText('fOut', money(t.outstanding));
  setText('fOutSub', Object.entries(t.byType).sort((a, b) => b[1] - a[1]).map(([type, amount]) => `${type} ${money(amount)}`).join(' · ') || 'Nothing held right now');
  setText('fCpn', money(t.totalReturn));
  setText('fCpnSub', `After ${money(t.tax)} tax · ${t.incomePct == null ? '—' : t.incomePct.toFixed(1) + '% of invested'}`);
  setText('fX', t.xirr == null ? '—' : percent(t.xirr));
  setText('fInv', money(t.invested));
  setText('fInvSub', t.returned ? `${money(t.returned)} principal paid back` : 'No principal paid back yet');

  // Table of holdings still held
  $('fTable').classList.remove('one');
  setHtml('fHead', '<span>Holding</span><span class="fhd">Institution</span><span class="hx">Type</span><span class="r">Rate</span><span class="r">Matures</span><span class="r">Still held</span><span class="r">Coupons</span><span class="r">XIRR</span>');
  setHtml('fRows', fixed.active.length
    ? fixed.active.map((h) => holdingRow(h, severalPeople, today)).join('')
    : '<div class="empty">Nothing held right now.</div>');
  const sums = fixed.active.reduce((s, h) => ({ out: s.out + h.outstanding, coupons: s.coupons + h.coupons }), { out: 0, coupons: 0 });
  setHtml('fTot', `<span>Total held</span><span class="hd fhd"></span><span class="hd hx"></span><span class="hd"></span><span class="hd"></span>
    <span class="r hd">${money(sums.out)}</span><span class="r hd up">${money(sums.coupons)}</span><span class="hd"></span><span class="r hm">${money(sums.out)}</span>`);

  // Closed holdings
  show('fClosedCard', fixed.closed.length > 0);
  setHtml('fClosed', fixed.closed.map((h) => `
    <div class="tx num" style="grid-template-columns:minmax(0,1fr) auto">
      <span><span class="fn">${esc(h.name)}</span>
        <small class="mute" style="display:block;font-size:12px">${joinDots(
          severalPeople && esc(h.holder), esc(h.id), h.institution && esc(h.institution),
          `${money(h.invested)} in, ${money(h.returned)} back`, h.closedOn && 'closed ' + dayLabel(h.closedOn),
        )}</small></span>
      <b class="${upDown(h.totalReturn)}" style="text-align:right">${signedMoney(h.totalReturn)}
        <small style="display:block;font-size:12px;font-weight:600">${h.xirr == null ? '' : 'XIRR ' + unsignedPercent(h.xirr)}</small></b>
    </div>`).join(''));

  // Recent payments in and out
  const recent = fixed.transactions.slice(0, 10);
  setHtml('fTx', recent.length ? recent.map((tx) => {
    const [bg, ink] = TAG_COLORS[tx.kind];
    const dot = severalPeople ? `<span class="dot" style="background:${esc(tx.color)};margin-right:6px"></span>` : '';
    return `<div class="tx num">
      <span class="tag" style="background:var(--${bg});color:var(--${ink})">${esc((tx.type || tx.kind).toUpperCase())}</span>
      <span><span class="fn">${dot}${esc(tx.name)}</span>
        <small class="mute" style="display:block;font-size:12px">${joinDots(dayLabel(tx.day), tx.tax && 'tax ' + money(tx.tax), tx.note && esc(tx.note))}</small></span>
      <b style="text-align:right" class="${tx.kind === 'coupon' ? 'up' : ''}">${tx.kind === 'buy' ? '−' : '+'}${money(tx.net)}</b>
    </div>`;
  }).join('') : '<div class="empty">No transactions yet.</div>');
}

/** One row of the holdings table. Columns marked hd show on wide screens, hm on phones. */
function holdingRow(h, severalPeople, today) {
  const until = timeUntil(h.maturity, today);
  const owner = severalPeople ? `<span class="dot" style="background:${esc(h.color)};margin-right:5px"></span>${esc(h.holder)} · ` : '';
  const coupons = h.coupons > 0.005
    ? `<span class="r hd up">${money(h.coupons)}<small>${h.incomePct.toFixed(1)}% so far</small></span>`
    : '<span class="r hd mute">—<small>none yet</small></span>';
  return `<div class="hr num">
    <span><span class="fn">${esc(h.name)}</span>
      <small>${owner}${esc(h.id)}${h.reference ? ' · ' + esc(h.reference) : ''}</small>
      <small class="hm">${h.institution ? esc(h.institution) + ' · ' : ''}${esc(h.type)} · ${rate(h.rate)} · matures ${monthLabel(h.maturity)}${until ? ` (${until})` : ''}</small></span>
    <span class="hd fhd">${esc(h.institution || '—')}</span>
    <span class="hd hx">${esc(h.type)}</span>
    <span class="r hd">${rate(h.rate)}</span>
    <span class="r hd">${monthLabel(h.maturity)}<small>${esc(until)}</small></span>
    <span class="r hd" style="font-weight:600">${money(h.outstanding)}</span>
    ${coupons}
    <span class="r hd">${h.xirr == null ? '—' : percent(h.xirr)}</span>
    <span class="r hm" style="font-weight:600">${money(h.outstanding)}<small class="up" style="font-weight:600">${h.xirr == null ? '' : 'XIRR ' + unsignedPercent(h.xirr)}</small></span>
  </div>`;
}

/** Why there's nothing to show, and what to do about it. */
function emptyMessage() {
  const fixedSheets = state.sheets.filter(isFixedIncome);
  if (!fixedSheets.length) {
    return notice('Connect a fixed-income sheet (Holdings and Transactions tabs) to see your sukuk and sanchayapatra here.', '<a class="btn pri" href="#settings">Connect a sheet</a>');
  }
  if (fixedSheets.some((s) => (state.data[s.id] || {}).loading)) return notice('Loading your fixed-income sheet…');
  if (!fixedSheets.some(fixedIncomeSheet)) return notice('Your fixed-income sheet hasn’t loaded yet. Sign in or sync to load it.');
  return notice(`There’s no fixed-income sheet in <b>${esc(pickLabel())}</b>. Choose one from the portfolio menu, or pick a person or All.`,
    '<button class="btn" data-act="openMenu">Choose portfolios</button>');
}
