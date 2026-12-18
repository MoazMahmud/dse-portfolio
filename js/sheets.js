// Connecting, editing and removing sheets (the actions behind Sheets & settings).

import { state, render, saveSheets, clearParsed } from './state.js';
import { $, store } from './dom.js';
import { isStock, ownerOf, setPick } from './selection.js';
import { clientId, hasToken, signIn, sheetInfo, loadSheet, errorText, FIXED_REQUIRED, STOCK_REQUIRED } from './google.js';

export const COLORS = [['Blue', '#4A8BC9'], ['Amber', '#E3A24A'], ['Teal', '#2E8C82'], ['Plum', '#8A5AA8']];

/** Which kind of sheet these tabs make: 'stock', 'fi' (fixed income) or null. */
export function sheetKind(tabs) {
  if (STOCK_REQUIRED.every((t) => tabs.includes(t))) return 'stock';
  if (FIXED_REQUIRED.every((t) => tabs.includes(t))) return 'fi';
  return null;
}

/** Step 1: check a pasted link and show what the sheet has. */
export async function checkSheet(link) {
  const match = String(link).match(/\/d\/([A-Za-z0-9_-]{20,})/) || String(link).trim().match(/^([A-Za-z0-9_-]{20,})$/);
  const fail = (msg) => {
    state.connecting = { state: 'error', msg };
    render();
  };
  if (!match) return fail('That doesn’t look like a Google Sheets link. Copy it from the address bar of the open sheet.');
  const id = match[1];
  if (state.sheets.some((s) => s.id === id)) return fail('That sheet is already connected.');
  if (!clientId()) return fail('Set up Google sign-in first (below).');
  if (!hasToken()) {
    signIn(() => checkSheet(link));
    return;
  }

  state.connecting = { state: 'checking' };
  render();
  try {
    const info = await sheetInfo(id);
    const title = info.title || 'My portfolio';
    state.connecting = {
      state: 'review',
      id,
      tabs: info.tabs,
      kind: sheetKind(info.tabs),
      name: title,
      owner: guessOwner(title, info.tabs),
      color: (COLORS.find(([, hex]) => !state.sheets.some((s) => s.color === hex)) || COLORS[0])[1],
      combine: true,
    };
  } catch (e) {
    const noAccess = e.code === 'http' && (e.status === 403 || e.status === 404);
    return fail(noAccess ? 'Couldn’t open that sheet. Check the link, and that it’s shared with the Google account you signed in with.' : errorText(e));
  }
  render();
}

/** A name in the title that's already an owner; for fixed income, else the first stock sheet's owner. */
function guessOwner(title, tabs) {
  const stockOwners = state.sheets.filter(isStock).map(ownerOf);
  const words = title.trim().split(/\s+/);
  const known = words.find((w) => stockOwners.some((o) => o.toLowerCase() === w.toLowerCase()));
  const fixedIncome = FIXED_REQUIRED.every((t) => tabs.includes(t)) && !tabs.includes('Portfolio');
  return known || (fixedIncome && stockOwners[0]) || words[0];
}

/** Step 2: save the sheet with the name, owner, colour and combine setting from the form. */
export function connectSheet() {
  const c = state.connecting;
  if (!c || !c.kind) return;
  const sheet = {
    id: c.id,
    name: ($('pf-name').value || '').trim().slice(0, 60) || 'My portfolio',
    color: c.color,
    combine: $('pf-combine').checked,
    added: Date.now(),
  };
  if (c.kind === 'fi') sheet.kind = 'fi';
  const owner = (($('pf-owner') || {}).value || '').trim().slice(0, 40);
  if (owner) sheet.owner = owner;

  state.sheets = [...state.sheets, sheet];
  saveSheets();
  clearParsed();
  if (state.sheets.length === 1) setPick([sheet.id]);
  state.connecting = { state: 'done', id: sheet.id, name: sheet.name, kind: c.kind };
  $('sheet-link').value = '';
  loadSheet(sheet);
}

/** Keep what's typed in the connect form when it redraws (e.g. after choosing a colour). */
export function rememberConnectForm() {
  const c = state.connecting;
  if (!c) return;
  const name = $('pf-name');
  const owner = $('pf-owner');
  const combine = $('pf-combine');
  if (name) c.name = name.value;
  if (owner) c.owner = owner.value;
  if (combine) c.combine = combine.checked;
}

/** Save the edit form for a connected sheet. */
export function saveSheetEdit() {
  const sheet = state.sheets.find((s) => s.id === state.editingSheet);
  state.editingSheet = null;
  if (sheet) {
    sheet.name = ($('ed-name').value || '').trim().slice(0, 60) || sheet.name;
    const owner = $('ed-owner').value.trim().slice(0, 40);
    if (owner) sheet.owner = owner;
    else delete sheet.owner;
    sheet.combine = $('ed-combine').checked;
    saveSheets();
    clearParsed();
  }
  render();
}

export function removeSheet(id) {
  state.sheets = state.sheets.filter((s) => s.id !== id);
  saveSheets();
  store.remove('portfolio.cache.' + id);
  delete state.data[id];
  if (Array.isArray(state.pick)) {
    const rest = state.pick.filter((x) => x !== id);
    setPick(rest.length ? rest : 'all');
  }
  render();
}
