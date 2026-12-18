// Investment Portfolio — DSE stocks plus fixed income (sukuk, sanchayapatra, FDR, DPS),
// read from your own Google Sheets in the browser with Google sign-in.
// Nothing is sent anywhere else: the sheet list, theme and last-synced numbers stay in this browser.
//
// This file starts the app: it draws the current screen, handles navigation and clicks,
// and loads the sheets. See README.md for how the files fit together.

import { state, setRenderer } from './state.js';
import { $, esc, setText, store } from './dom.js';
import { initGoogle, resetGoogle, signIn, signOut, syncAll, hasToken } from './google.js';
import { setPick, togglePicked, pickFromLink, sheetIdsOf } from './selection.js';
import { currentModel } from './model.js';
import { checkSheet, connectSheet, rememberConnectForm, saveSheetEdit, removeSheet } from './sheets.js';
import { renderShell, renderBanners, applyTheme } from './views/shell.js';
import { renderOverview, drawReturnChart } from './views/overview.js';
import { renderStocks } from './views/stocks.js';
import { renderFixedIncome } from './views/fixed-income.js';
import { renderAllocation } from './views/allocation.js';
import { renderIncome } from './views/income.js';
import { renderSettings } from './views/settings.js';

const SCREENS = ['overview', 'holdings', 'fixed', 'allocation', 'income', 'settings'];

/** Draw everything for the current screen. Called after any change. */
function render() {
  renderShell();
  const { sheets, parts, stocks, fixed } = currentModel();
  renderBanners(sheets);

  if (state.view === 'settings') {
    renderSettings();
    return;
  }

  // Nothing loaded yet: Overview explains why, and other screens fall back to it.
  $('ovBody').style.display = stocks ? '' : 'none';
  if (!stocks) {
    const loading = sheets.some((s) => (state.data[s.id] || {}).loading);
    setText('h-ov', !state.sheets.length ? 'Your investments, from your own sheets' : loading ? 'Loading your sheets…' : 'Sign in to see your portfolio');
    setText('ovKicker', 'Investment portfolio');
    if (state.view !== 'overview') location.hash = 'overview';
    return;
  }

  if (state.view === 'overview') renderOverview(stocks, parts, fixed);
  if (state.view === 'holdings') renderStocks(stocks);
  if (state.view === 'fixed') renderFixedIncome(fixed);
  if (state.view === 'allocation') renderAllocation(stocks, fixed);
  if (state.view === 'income') renderIncome(stocks, parts, fixed);
}
setRenderer(render);

/** The screen comes from the address: #overview, #holdings, #fixed, #allocation, #income, #settings. */
function route() {
  const hash = location.hash.slice(1);
  state.view = SCREENS.includes(hash) ? hash : 'overview';
  state.menuOpen = false;
  state.selectedStock = null;
  state.editingSheet = null;
  render();
  window.scrollTo(0, 0);
}

function openPicker(button) {
  state.menuOpen = !state.menuOpen;
  const menu = $('menu');
  if (button.id === 'pickD') {
    // On wide screens the menu drops down under the sidebar button.
    const box = button.getBoundingClientRect();
    menu.style.top = box.bottom + 8 + 'px';
    menu.style.left = box.left + 'px';
  } else {
    menu.style.left = menu.style.top = ''; // on phones it's a sheet from the bottom
  }
  renderShell();
}

function closePicker() {
  state.menuOpen = false;
  renderShell();
}

function setTheme(theme) {
  state.theme = theme;
  store.set('portfolio.theme', theme);
  applyTheme();
}

/* ---------- clicks ----------
   Buttons say what they do with data-* attributes, e.g. data-sort="returnPct" or data-act="sync". */

const actions = {
  // Portfolio picker
  closeMenu: closePicker,
  openMenu: () => openPicker(matchMedia('(max-width:899px)').matches ? $('pickM') : $('pickD')),
  // Google
  sync: syncAll,
  signin: () => signIn(),
  signout: signOut,
  clearcid: () => {
    store.remove('portfolio.clientId');
    resetGoogle();
    render();
  },
  // Stock detail panel
  closeDet: () => {
    state.selectedStock = null;
    render();
  },
  // Settings
  connect: () => state.connecting && connectSheet(),
  saveEdit: saveSheetEdit,
  cancelEdit: () => {
    state.editingSheet = null;
    render();
  },
};

document.addEventListener('click', (event) => {
  const el = event.target.closest('button,a');
  if (!el) return;
  const data = el.dataset;

  // Sidebar and header buttons
  if (el.id === 'pickD' || el.id === 'pickM') return openPicker(el);
  if (el.id === 'collapse') {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    store.set('portfolio.mini', state.sidebarCollapsed);
    state.menuOpen = false;
    return renderShell();
  }
  if (el.id === 'themeCycle') return setTheme({ light: 'dark', dark: 'auto', auto: 'light' }[state.theme] || 'auto');
  if (el.id === 'syncD' || el.id === 'syncM') return syncAll();

  // In-app links (#screen), which may also change what's picked
  const href = el.tagName === 'A' ? el.getAttribute('href') || '' : '';
  if (href.startsWith('#')) {
    event.preventDefault();
    if (data.pick) pickFromLink(data.pick);
    state.menuOpen = false;
    state.selectedStock = null;
    if (location.hash.slice(1) !== href.slice(1)) location.hash = href.slice(1);
    else route();
    return;
  }

  // Portfolio picker: All, a person, one sheet, or tick sheets on and off (the menu stays open)
  const pickAndClose = (pick) => {
    setPick(pick);
    state.menuOpen = false;
    render();
  };
  if (data.pickAll) return pickAndClose('all');
  if (data.owner) return pickAndClose(sheetIdsOf(data.owner));
  if (data.only) return pickAndClose([data.only]);
  if (data.toggle) {
    togglePicked(data.toggle);
    return render();
  }

  if (data.theme) return setTheme(data.theme);
  if (data.act && actions[data.act]) return actions[data.act]();

  // Screen controls
  if (data.range) {
    state.chartRange = data.range;
    store.set('portfolio.range', data.range);
    return render();
  }
  if (data.filter) {
    state.stockFilter = data.filter;
    return render();
  }
  if (data.sort) {
    if (state.stockSort === data.sort) state.sortDirection = -state.sortDirection;
    else {
      state.stockSort = data.sort;
      state.sortDirection = data.sort === 'ticker' ? 1 : -1;
    }
    return render();
  }
  if (data.sel) {
    state.selectedStock = data.sel;
    return render();
  }
  if (data.div) {
    state.dividendMode = data.div;
    return render();
  }

  // Settings: edit or remove a connected sheet, pick a colour for a new one
  if (data.edit) {
    state.editingSheet = data.edit;
    render();
    $('ed-name')?.focus();
    return;
  }
  if (data.remove) {
    const sheet = state.sheets.find((s) => s.id === data.remove);
    el.outerHTML = `<span style="display:flex;gap:6px">
      <button class="btn sm" data-confirm="${esc(data.remove)}">Remove ${esc(sheet ? sheet.name : '')}?</button>
      <button class="btn sm" data-cancel="1">Keep</button></span>`;
    return;
  }
  if (data.confirm) return removeSheet(data.confirm);
  if (data.cancel) return render();
  if (data.color && state.connecting) {
    rememberConnectForm();
    state.connecting.color = data.color;
    return render();
  }
});

/* ---------- forms ---------- */

document.addEventListener('submit', (event) => {
  if (event.target.id === 'connForm') {
    event.preventDefault();
    checkSheet($('sheet-link').value);
  }
  if (event.target.id === 'cidForm') {
    event.preventDefault();
    const value = $('cid').value.trim();
    if (/\.apps\.googleusercontent\.com$/.test(value)) {
      store.set('portfolio.clientId', value);
      resetGoogle();
      initGoogle();
    } else {
      state.authMessage = 'That doesn’t look like an OAuth client ID. It ends in .apps.googleusercontent.com.';
    }
    render();
  }
});

// Keep what's typed in the connect form, so redrawing it doesn't lose anything.
document.addEventListener('input', (event) => {
  if (['pf-name', 'pf-owner', 'pf-combine'].includes(event.target.id)) rememberConnectForm();
});

/* ---------- closing overlays, resizing ---------- */

$('mshade').addEventListener('click', closePicker);
$('shade').addEventListener('click', () => {
  state.selectedStock = null;
  render();
});
addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && (state.menuOpen || state.selectedStock)) {
    state.menuOpen = false;
    state.selectedStock = null;
    render();
  }
});
addEventListener('hashchange', route);

// Redraw the chart to fit when its box changes size.
new ResizeObserver(() => {
  if (state.view !== 'overview') return;
  const { stocks } = currentModel();
  if (stocks) drawReturnChart(stocks.series);
}).observe($('chart'));

/* ---------- start ---------- */

// Google's sign-in script loads separately and calls this when it's ready.
window.gisLoaded = () => {
  initGoogle();
  render();
};

route();
initGoogle();
if (hasToken() && state.sheets.length) syncAll();
