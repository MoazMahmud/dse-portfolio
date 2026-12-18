// Google sign-in and the Google Sheets API. The access token only lives in this browser,
// and the app only asks for read-only access to spreadsheets.

import { state, render } from './state.js';
import { store } from './dom.js';
import { isFixedIncome } from './selection.js';

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const config = window.PORTFOLIO_CONFIG || {};

// Tabs read from each kind of sheet. A1 ranges are generous so new rows are always included.
export const STOCK_TABS = { pf: ['Portfolio', 'A1:AZ80'], st: ['Statistics', 'A1:B60'], roi: ['ROI_History', 'A1:J6000'], tx: ['Stock_Transaction', 'A1:P6000'] };
export const STOCK_REQUIRED = ['Portfolio', 'Statistics'];
export const STOCK_OPTIONAL = ['ROI_History', 'Stock_Transaction'];
export const FIXED_TABS = { h: ['Holdings', 'A1:Z300'], t: ['Transactions', 'A1:L5000'] };
export const FIXED_REQUIRED = ['Holdings', 'Transactions'];

/* ---------- sign-in ---------- */

let tokenClient = null;
let afterSignIn = null;

/** The OAuth client ID: from config.js, or pasted into Settings. */
export const clientId = () => (config.googleClientId || '').trim() || store.get('portfolio.clientId', '');
export const clientIdFromConfig = () => !!(config.googleClientId || '').trim();
export const hasToken = () => !!(state.token && state.token.exp > Date.now());
const googleReady = () => !!(window.google && google.accounts && google.accounts.oauth2);

/** Set up Google's token client once its script has loaded and a client ID is known. */
export function initGoogle() {
  if (tokenClient || !clientId() || !googleReady()) return;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId(),
    scope: SCOPE,
    callback: onToken,
    error_callback: (e) => {
      state.authMessage = e && e.type === 'popup_closed'
        ? 'Sign-in was closed before it finished.'
        : 'Google sign-in didn’t open. Allow pop-ups for this site and try again.';
      render();
    },
  });
}

/** Forget the token client, e.g. after the client ID changes. */
export function resetGoogle() {
  tokenClient = null;
}

/** Open Google's sign-in. `next` runs after signing in; by default every sheet syncs. */
export function signIn(next) {
  if (!clientId()) {
    location.hash = 'settings';
    return;
  }
  initGoogle();
  if (!tokenClient) {
    state.authMessage = 'Google sign-in is still loading. Try again in a moment.';
    render();
    return;
  }
  afterSignIn = next || null;
  state.authMessage = null;
  tokenClient.requestAccessToken({ prompt: '' });
}

function onToken(response) {
  if (!response || response.error) {
    state.authMessage = 'Google sign-in failed: ' + ((response && (response.error_description || response.error)) || 'unknown error');
    render();
    return;
  }
  if (!google.accounts.oauth2.hasGrantedAllScopes(response, SCOPE)) {
    state.authMessage = 'Allow read access to your Google Sheets so the app can load your portfolio.';
    render();
    return;
  }
  // Treat the token as expired two minutes early.
  state.token = { t: response.access_token, exp: Date.now() + ((+response.expires_in || 3600) - 120) * 1000 };
  store.set('portfolio.token', state.token);
  const next = afterSignIn;
  afterSignIn = null;
  if (next) next();
  else syncAll();
}

/** Sign out and forget the cached numbers. */
export function signOut() {
  if (state.token && googleReady()) {
    try {
      google.accounts.oauth2.revoke(state.token.t, () => {});
    } catch {
      /* already revoked */
    }
  }
  state.token = null;
  store.remove('portfolio.token');
  for (const sheet of state.sheets) store.remove('portfolio.cache.' + sheet.id);
  state.data = {};
  render();
}

/* ---------- Sheets API ---------- */

/** GET from the Sheets API. Errors are thrown as { code: 'auth' | 'net' | 'http' | 'tabs', ... }. */
async function sheetsApi(path) {
  if (!hasToken()) throw { code: 'auth' };
  let response;
  try {
    response = await fetch('https://sheets.googleapis.com/v4/' + path, { headers: { Authorization: 'Bearer ' + state.token.t } });
  } catch {
    throw { code: 'net' };
  }
  if (response.status === 401) {
    state.token = null;
    store.remove('portfolio.token');
    throw { code: 'auth' };
  }
  let body = {};
  try {
    body = await response.json();
  } catch {
    /* no body */
  }
  if (!response.ok) throw { code: 'http', status: response.status, msg: body.error && body.error.message };
  return body;
}

/** A spreadsheet's title and tab names. */
export async function sheetInfo(id) {
  const body = await sheetsApi('spreadsheets/' + encodeURIComponent(id) + '?fields=properties.title,sheets.properties.title');
  return {
    title: (body.properties && body.properties.title) || '',
    tabs: (body.sheets || []).map((s) => s.properties && s.properties.title).filter(Boolean),
  };
}

/** Read several tabs at once. `tabs` is { key: [tabName, range] }; returns { key: rows }. */
async function readTabs(id, tabs, unformatted) {
  const keys = Object.keys(tabs);
  const query = keys.map((k) => 'ranges=' + encodeURIComponent(`'${tabs[k][0]}'!${tabs[k][1]}`)).join('&')
    + (unformatted ? '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER' : '');
  const body = await sheetsApi('spreadsheets/' + encodeURIComponent(id) + '/values:batchGet?' + query);
  const result = {};
  keys.forEach((k, i) => {
    const range = (body.valueRanges || [])[i];
    result[k] = (range && range.values) || [];
  });
  return result;
}

/** Load one sheet's tabs into state.data and the cache. */
export async function loadSheet(sheet) {
  const d = (state.data[sheet.id] ||= {});
  d.loading = true;
  d.err = null;
  render();
  try {
    const { tabs } = await sheetInfo(sheet.id);
    let values;
    if (isFixedIncome(sheet)) {
      // Raw values, so dates and percentages work whatever their display format.
      if (!FIXED_REQUIRED.every((t) => tabs.includes(t))) throw { code: 'tabs', kind: 'fi' };
      values = await readTabs(sheet.id, FIXED_TABS, true);
    } else {
      const present = Object.fromEntries(Object.entries(STOCK_TABS).filter(([, [tab]]) => tabs.includes(tab)));
      if (!present.pf) throw { code: 'tabs' };
      values = { pf: null, st: null, roi: null, tx: null, ...(await readTabs(sheet.id, present, false)) };
    }
    Object.assign(d, values, { at: Date.now(), parsed: null, loading: false, err: null });
    store.set('portfolio.cache.' + sheet.id, { ...values, at: d.at });
  } catch (e) {
    d.loading = false;
    d.err = e;
  }
  render();
}

/** Reload every connected sheet (signing in first if needed). */
export async function syncAll() {
  if (!state.sheets.length) {
    location.hash = 'settings';
    return;
  }
  if (!hasToken()) {
    signIn();
    return;
  }
  if (state.syncing) return;
  state.syncing = true;
  render();
  try {
    await Promise.all(state.sheets.map(loadSheet));
  } finally {
    state.syncing = false;
    render();
  }
}

/** A sentence for an error thrown above. */
export function errorText(e) {
  if (!e) return '';
  switch (e.code) {
    case 'auth':
      return 'Your Google sign-in has expired. Sign in again to refresh.';
    case 'net':
      return 'Couldn’t reach Google. Check your connection and try again.';
    case 'tabs':
      return e.kind === 'fi' ? 'This sheet needs Holdings and Transactions tabs.' : 'This sheet has no Portfolio tab.';
    case 'http':
      if (e.status === 403) return 'Your Google account can’t open this sheet, or the Google Sheets API isn’t turned on for your sign-in client.';
      if (e.status === 404) return 'That sheet wasn’t found. Check the link.';
      return 'Google Sheets returned an error' + (e.msg ? ': ' + e.msg : '.');
  }
  return 'Something went wrong.';
}
