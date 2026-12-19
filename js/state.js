// The app's state, in one object. Anything worth keeping between visits is saved to localStorage.
//
// Saved keys:
//   portfolio.sheets        connected sheets: [{ id, name, color, combine, kind?, owner?, added }]
//   portfolio.pick          what the portfolio picker shows: "all" or a list of sheet ids
//   portfolio.cache.<id>    the last values loaded from a sheet, so numbers show before signing in
//   portfolio.token         Google access token and when it expires
//   portfolio.theme / .mini / .range   theme, collapsed sidebar, chart range

import { store } from './dom.js';

export const state = {
  sheets: store.get('portfolio.sheets', []),
  pick: store.get('portfolio.pick', null),

  // Loaded sheet values and their parsed form, by sheet id:
  // { pf, st, roi, tx } for stock sheets, { h, t } for fixed income, plus { at, loading, err, parsed }.
  data: {},

  // What's on screen
  view: 'overview',
  menuOpen: false, // portfolio picker
  selectedStock: null, // ticker shown in the stock detail panel
  editingSheet: null, // sheet id being edited in Settings
  connecting: null, // the "connect a sheet" form's progress
  stockFilter: 'All',
  stockSort: 'marketValue',
  sortDirection: -1,
  dividendMode: 'amount', // or 'yield'
  chartRange: store.get('portfolio.range', '1Y'),

  // Settings
  theme: store.get('portfolio.theme', 'auto'),
  sidebarCollapsed: store.get('portfolio.mini', false),

  // Sharing the setup
  linkMessage: null, // what a ?setup= link added, shown until dismissed or signed in
  shareNote: null,
  shareShown: false, // show the link itself when copying didn't work

  // Google sign-in
  token: store.get('portfolio.token', null),
  authMessage: null,
  syncing: false,
};

// Show cached numbers straight away.
for (const sheet of state.sheets) {
  const cached = store.get('portfolio.cache.' + sheet.id, null);
  if (cached) state.data[sheet.id] = { ...cached };
}

export function saveSheets() {
  store.set('portfolio.sheets', state.sheets);
}

/** Forget parsed results so they're rebuilt (after a sheet's name, owner or colour changes). */
export function clearParsed() {
  for (const d of Object.values(state.data)) d.parsed = null;
}

// Modules ask for a redraw through here, so they don't need to import the views.
let renderer = () => {};
export function setRenderer(fn) {
  renderer = fn;
}
export function render() {
  renderer();
}
