// Which sheets are shown. Every sheet (stocks or fixed income) has an owner, a person's name.
// The portfolio picker can show "All", one person's sheets, one sheet, or any combination.

import { state } from './state.js';
import { store } from './dom.js';

export const isFixedIncome = (sheet) => !!sheet && sheet.kind === 'fi';
export const isStock = (sheet) => !!sheet && !isFixedIncome(sheet);

/**
 * The person a sheet belongs to. Set in Settings; otherwise a stock sheet uses the first word of
 * its name ("Moaz Bangladesh Stocks" → "Moaz"), and a fixed-income sheet uses any word of its
 * name that is already a stock sheet's owner.
 */
export function ownerOf(sheet) {
  const set = String(sheet.owner || '').trim();
  if (set) return set;
  const words = String(sheet.name || '').trim().split(/\s+/);
  if (isStock(sheet)) return words[0] || '';
  const stockOwners = state.sheets.filter(isStock).map((s) => ownerOf(s).toLowerCase());
  return words.find((w) => stockOwners.includes(w.toLowerCase())) || '';
}

const sameName = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** Everyone who owns a sheet, each name once. */
export function owners() {
  const byKey = new Map();
  for (const sheet of state.sheets) {
    const name = ownerOf(sheet);
    if (name && !byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
  }
  return [...byKey.values()];
}

/** Ids of one person's sheets. */
export const sheetIdsOf = (owner) => state.sheets.filter((s) => sameName(ownerOf(s), owner)).map((s) => s.id);

/** The colour of a person's stock sheet, used to colour their fixed income in combined views. */
export function ownerColor(owner) {
  const sheet = state.sheets.find((s) => isStock(s) && sameName(ownerOf(s), owner));
  return sheet ? sheet.color : null;
}

const combinedIds = () => state.sheets.filter((s) => s.combine !== false).map((s) => s.id);
const sameIds = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

/** True when the picker is on "All portfolios". */
export const showingAll = () => state.sheets.length > 1 && !Array.isArray(state.pick);

/** Ids of the sheets being shown. "All" leaves out sheets marked not to be combined. */
export function pickedIds() {
  if (!Array.isArray(state.pick)) return state.sheets.length > 1 ? combinedIds() : state.sheets.map((s) => s.id);
  const known = state.pick.filter((id) => state.sheets.some((s) => s.id === id));
  return known.length ? known : state.sheets.slice(0, 1).map((s) => s.id);
}

export function pickedSheets() {
  const ids = pickedIds();
  return state.sheets.filter((s) => ids.includes(s.id));
}

/** Change what's shown: "all" or a list of sheet ids. Ticking every sheet counts as "all". */
export function setPick(pick) {
  if (Array.isArray(pick)) {
    pick = [...new Set(pick)].filter((id) => state.sheets.some((s) => s.id === id));
    if (!pick.length) return;
    if (state.sheets.length > 1 && sameIds(combinedIds(), pick)) pick = 'all';
  }
  state.pick = pick;
  store.set('portfolio.pick', pick);
  state.selectedStock = null;
}

/** Tick or untick one sheet. The last ticked sheet can't be unticked. */
export function togglePicked(id) {
  const current = pickedIds();
  const isOn = current.includes(id);
  if (isOn && current.length === 1) return;
  setPick(isOn ? current.filter((x) => x !== id) : [...current, id]);
}

/** Pick from a link's data-pick value: "all", "owner:Moaz" or a sheet id. */
export function pickFromLink(value) {
  if (value === 'all') setPick('all');
  else if (String(value).startsWith('owner:')) setPick(sheetIdsOf(String(value).slice(6)));
  else setPick([value]);
}

/** Whether the picked sheets are exactly one person's sheets. */
export const isOwnersPick = (owner) => !showingAll() && sameIds(sheetIdsOf(owner), pickedIds());

/** Name for what's shown: "All portfolios", a sheet's name, a person's name, or "3 portfolios". */
export function pickLabel() {
  if (showingAll()) return 'All portfolios';
  const sheets = pickedSheets();
  if (sheets.length === 1) return sheets[0].name;
  const ids = sheets.map((s) => s.id);
  return owners().find((o) => sameIds(sheetIdsOf(o), ids)) || sheets.length + ' portfolios';
}

// Earlier versions remembered one sheet (shown with its owner's fixed income) or "all".
if (state.pick == null) {
  const old = store.get('portfolio.cur', null);
  const sheet = state.sheets.find((s) => s.id === old);
  state.pick = !sheet
    ? 'all'
    : state.sheets
        .filter((s) => s.id === old || (isStock(sheet) && isFixedIncome(s) && sameName(ownerOf(s), ownerOf(sheet))))
        .map((s) => s.id);
}
