// The frame around every screen: sidebar / header, portfolio picker, navigation, banners and theme.

import { state } from '../state.js';
import { $, esc, setHtml, setText } from '../dom.js';
import { money, timeLabel } from '../format.js';
import { hasToken, errorText } from '../google.js';
import { isFixedIncome, owners, sheetIdsOf, showingAll, pickedIds, pickedSheets, pickLabel, isOwnersPick } from '../selection.js';
import { stockSheet, fixedIncomeFor } from '../model.js';

/** A notice box with an optional button. `message` may contain HTML, so escape sheet text first. */
export function notice(message, button = '') {
  return `<div class="note"><p>${message}</p>${button}</div>`;
}

/** Banners above every screen: getting started, sign-in, and sheet errors. */
export function renderBanners(sheets) {
  const out = [];
  if (!state.sheets.length) {
    if (state.view !== 'settings') out.push(notice('Connect your portfolio sheet to get started.', '<a class="btn pri" href="#settings">Connect a sheet</a>'));
  } else if (!hasToken()) {
    const at = lastSynced(sheets);
    out.push(notice(
      state.linkMessage ? `${esc(state.linkMessage)} Sign in with Google to load them.`
        : at ? `Showing numbers from your last sync (${esc(timeLabel(at))}). Sign in with Google to refresh.` : 'Sign in with Google to load your portfolio.',
      '<button class="btn pri" data-act="signin">Sign in with Google</button>',
    ));
  }
  if (state.linkMessage && (hasToken() || !state.sheets.length)) {
    out.push(notice(esc(state.linkMessage), '<button class="btn" data-act="dismissLink">OK</button>'));
  }
  if (state.authMessage) out.push(notice(esc(state.authMessage)));
  for (const sheet of sheets) {
    const err = (state.data[sheet.id] || {}).err;
    if (!err || (err.code === 'auth' && !hasToken())) continue;
    const button = err.code === 'auth'
      ? '<button class="btn pri" data-act="signin">Sign in again</button>'
      : '<button class="btn" data-act="sync">Try again</button>';
    out.push(notice(`<b>${esc(sheet.name)}:</b> ${esc(errorText(err))}`, button));
  }
  setHtml('banner', out.join(''));
}

const lastSynced = (sheets) => Math.max(0, ...sheets.map((s) => (state.data[s.id] || {}).at || 0));

/** A dot coloured with one sheet's colour, or split between several. */
function dotColor(sheets) {
  if (sheets.length === 1) return sheets[0].color;
  if (!sheets.length) return '#888';
  const slices = sheets.map((s, i) => `${s.color} ${(i / sheets.length) * 100}% ${((i + 1) / sheets.length) * 100}%`);
  return `conic-gradient(${slices.join(',')})`;
}

/** The second line under each sheet in the picker. */
function sheetSummary(sheet) {
  const d = state.data[sheet.id] || {};
  const notLoaded = d.loading ? 'Loading…' : 'Not loaded yet';
  if (isFixedIncome(sheet)) {
    const fixed = fixedIncomeFor([sheet]);
    return fixed ? `${fixed.active.length} fixed income held · ${money(fixed.totals.outstanding)}` : notLoaded;
  }
  const parsed = stockSheet(sheet);
  return parsed ? `${parsed.portfolio.held.length} stocks · ${money(parsed.portfolio.totals.marketValue)}` : notLoaded;
}

/** The portfolio picker menu: All, by person, or tick any combination of sheets. */
function pickerMenu() {
  const several = state.sheets.length > 1;
  const picked = pickedIds();
  const items = [];

  if (several) {
    items.push(`
      <button data-pick-all="1" aria-pressed="${showingAll()}">
        <span class="dot" style="background:${dotColor(state.sheets)}"></span>
        <span style="flex:1"><b>All portfolios</b><small>Everything combined</small></span>
      </button>`);
    const people = owners().filter((o) => sheetIdsOf(o).length > 1);
    if (people.length) {
      items.push(`<div class="mppl"><span>By person</span>${people
        .map((o) => `<button data-owner="${esc(o)}" aria-pressed="${isOwnersPick(o)}">${esc(o)}</button>`)
        .join('')}</div>`);
    }
    items.push('<div class="mhd">Or tick any combination</div>');
  }

  for (const sheet of state.sheets) {
    const on = picked.includes(sheet.id);
    const id = esc(sheet.id);
    const label = `
        <span class="dot" style="background:${esc(sheet.color)}"></span>
        <span style="flex:1"><b>${esc(sheet.name)}</b><small>${esc(sheetSummary(sheet))}</small></span>`;
    items.push(several
      ? `<div class="mrow">
          <button data-toggle="${id}" role="checkbox" aria-checked="${on}"><span class="ck2" aria-hidden="true">${on ? '✓' : ''}</span>${label}</button>
          <button class="monly" data-only="${id}" aria-label="Show only ${esc(sheet.name)}">Only</button>
        </div>`
      : `<div class="mrow"><button data-only="${id}">${label}</button></div>`);
  }

  items.push(`
    <a href="#settings"><span style="width:20px;text-align:center;font-weight:700">+</span>
      <span><b>Connect another sheet</b><small>Stocks or fixed income</small></span></a>`);
  if (several) items.push('<button class="mdone" data-act="closeMenu">Done</button>');
  items.push('<div class="mtheme"><span>Theme</span><div class="seg themeSeg" role="group" aria-label="Theme"></div></div>');
  return items.join('');
}

/** Everything outside the current screen. */
export function renderShell() {
  const label = state.sheets.length ? pickLabel() : 'No sheet yet';
  for (const where of ['D', 'M']) {
    setText('pickName' + where, label);
    $('pickDot' + where).style.background = dotColor(pickedSheets());
  }
  setHtml('menu', pickerMenu());
  $('menu').classList.toggle('open', state.menuOpen);
  $('mshade').classList.toggle('open', state.menuOpen);

  // Navigation: highlight the current screen; Fixed income only once such a sheet is connected.
  const hasFixedIncome = state.sheets.some(isFixedIncome);
  for (const nav of ['navD', 'navM']) {
    for (const link of $(nav).querySelectorAll('a')) {
      if (link.dataset.v === state.view) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
      if (link.dataset.v === 'fixed') link.hidden = !hasFixedIncome;
    }
  }
  for (const view of document.querySelectorAll('.view')) view.classList.toggle('on', view.id === 'v-' + state.view);

  // Sync status in the sidebar
  const at = lastSynced(pickedSheets());
  setText('syncInfoD', state.syncing ? 'Syncing…' : at ? 'Synced ' + timeLabel(at) : 'Not synced yet');
  setText('syncLbl', hasToken() ? 'Sync now' : 'Sign in with Google');
  $('syncD').title = state.syncing ? 'Syncing…' : $('syncLbl').textContent + (at ? ' · last synced ' + timeLabel(at) : '');

  // Collapsible sidebar
  document.querySelector('.app').classList.toggle('mini', !!state.sidebarCollapsed);
  const collapse = $('collapse');
  collapse.title = state.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar';
  collapse.setAttribute('aria-label', collapse.title);
  collapse.setAttribute('aria-expanded', String(!state.sidebarCollapsed));

  applyTheme();
}

/* ---------- theme: light, dark, or follow the system ---------- */

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
darkQuery.addEventListener?.('change', applyTheme);

const THEME_ICONS = {
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dark: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
};

export function applyTheme() {
  const theme = state.theme;
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else root.removeAttribute('data-theme');
  const dark = theme === 'dark' || (theme === 'auto' && darkQuery.matches);
  document.querySelector('meta[name=theme-color]').content = dark ? '#0F1115' : '#F4F3EF';

  // The one-button theme switch in the collapsed sidebar
  const cycle = $('themeCycle');
  if (cycle) {
    cycle.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${THEME_ICONS[theme]}</svg>`;
    cycle.title = `Theme: ${theme[0].toUpperCase() + theme.slice(1)} (click to change)`;
    cycle.setAttribute('aria-label', cycle.title);
  }
  // Light / Dark / Auto buttons (sidebar, picker menu and Settings)
  for (const group of document.querySelectorAll('.themeSeg')) {
    group.innerHTML = [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']]
      .map(([key, label]) => `<button type="button" data-theme="${key}" aria-pressed="${theme === key}">${label}</button>`)
      .join('');
  }
}
