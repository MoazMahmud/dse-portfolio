// Sheets & settings: connected sheets (edit, open, remove), connecting a new sheet, and the Google account.

import { state } from '../state.js';
import { esc, setHtml, setText } from '../dom.js';
import { money, timeLabel } from '../format.js';
import { clientId, clientIdFromConfig, hasToken, errorText, STOCK_REQUIRED, STOCK_OPTIONAL, FIXED_REQUIRED } from '../google.js';
import { isFixedIncome, ownerOf, sheetIdsOf } from '../selection.js';
import { stockSheet, fixedIncomeFor } from '../model.js';
import { COLORS } from '../sheets.js';
import { notice } from './shell.js';

const OWNER_HELP = '<span class="mute" style="font-weight:400"> · stock and fixed-income sheets with the same owner show together</span>';

export function renderSettings() {
  setText('connTitle', state.sheets.length ? 'Connect another sheet' : 'Connect your portfolio sheet');
  setHtml('pfList', state.sheets.length
    ? state.sheets.map((s) => (state.editingSheet === s.id ? editForm(s) : sheetRow(s))).join('')
    : '<p class="mute" style="margin:8px 0 0">No sheets yet. Paste a sheet’s link to connect it.</p>');
  setHtml('connOut', connectStep());
  setHtml('acctCard', accountCard());
}

/** A connected sheet: what it is, whose it is, what it holds, and its buttons. */
function sheetRow(sheet) {
  const d = state.data[sheet.id] || {};
  let summary = null;
  if (isFixedIncome(sheet)) {
    const fixed = fixedIncomeFor([sheet]);
    if (fixed) summary = `${fixed.active.length} held · ${money(fixed.totals.outstanding)}`;
  } else {
    const parsed = stockSheet(sheet);
    if (parsed) summary = `${parsed.portfolio.held.length} stocks · ${money(parsed.portfolio.totals.marketValue)}`;
  }
  const status = summary
    ? esc(summary) + (d.at ? ' · synced ' + esc(timeLabel(d.at)) : '')
    : d.err ? esc(errorText(d.err)) : d.loading ? 'Loading…' : 'Not loaded yet';
  const owner = ownerOf(sheet);
  return `<div class="pf">
    <span class="dot" style="width:12px;height:12px;background:${esc(sheet.color)}"></span>
    <span style="flex:1 1 160px"><b>${esc(sheet.name)}</b>
      <small class="mute" style="display:block;font-size:12px">${isFixedIncome(sheet) ? 'Fixed income' : 'Stocks'} · owner ${owner ? esc(owner) : 'not set'}</small>
      <small class="mute" style="display:block;font-size:12px">${status}</small></span>
    <button class="btn sm" data-edit="${esc(sheet.id)}">Edit</button>
    <a class="btn sm" href="https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheet.id)}" target="_blank" rel="noopener">Open ↗</a>
    <button class="btn sm" data-remove="${esc(sheet.id)}">Remove</button>
  </div>`;
}

function editForm(sheet) {
  return `<div class="pf edit">
    <label for="ed-name">Name shown in the app</label>
    <input class="field" id="ed-name" value="${esc(sheet.name)}" autocomplete="off" maxlength="60">
    <label for="ed-owner">Owner${OWNER_HELP}</label>
    <input class="field" id="ed-owner" value="${esc(ownerOf(sheet))}" autocomplete="off" maxlength="40">
    <label class="ck"><input type="checkbox" id="ed-combine" ${sheet.combine !== false ? 'checked' : ''}>Include in the combined view</label>
    <span style="display:flex;gap:8px"><button class="btn pri sm" data-act="saveEdit">Save</button><button class="btn sm" data-act="cancelEdit">Cancel</button></span>
  </div>`;
}

/** The "connect a sheet" form after the link is checked: checking, error, review or done. */
function connectStep() {
  const c = state.connecting;
  if (!c) return '';
  if (c.state === 'checking') return '<p class="mute" style="margin:0">Checking the sheet…</p>';
  if (c.state === 'error') return notice(esc(c.msg));
  if (c.state === 'done') {
    // "Open it" shows the new sheet together with its owner's other sheets, if there are any.
    const sheet = state.sheets.find((s) => s.id === c.id) || {};
    const owner = ownerOf(sheet);
    const pick = sheetIdsOf(owner).length > 1 ? 'owner:' + owner : c.id;
    return notice(`<b>${esc(c.name)}</b> is connected.`,
      `<a class="btn pri" href="#${c.kind === 'fi' ? 'fixed' : 'overview'}" data-pick="${esc(pick)}">Open it</a>`);
  }

  // Review: which tabs were found, then the details to save.
  const tabChecks = (title, required, optional) => `<div class="checks">
    ${title ? `<div style="border:0;font-weight:600">${title}</div>` : ''}
    ${[...required, ...optional].map((tab) => {
      const found = c.tabs.includes(tab);
      const isRequired = required.includes(tab);
      const mark = found ? '✓' : isRequired ? '✕' : '–';
      const cls = found ? 'up' : isRequired ? 'down' : 'mute';
      return `<div><span style="width:22px;text-align:center;font-weight:700" class="${cls}">${mark}</span>
        <span style="flex:1"><b>${tab}</b> <span class="mute">${isRequired ? 'required' : 'optional'}</span></span>
        <span class="mute" style="font-size:13px">${found ? 'found' : 'missing'}</span></div>`;
    }).join('')}</div>`;

  let found;
  if (c.kind === 'stock') found = '<p style="margin:0">This is a <b>stock</b> sheet.</p>' + tabChecks('', STOCK_REQUIRED, STOCK_OPTIONAL);
  else if (c.kind === 'fi') found = '<p style="margin:0">This is a <b>fixed-income</b> sheet.</p>' + tabChecks('', FIXED_REQUIRED, []);
  else found = tabChecks('Stock sheet', STOCK_REQUIRED, STOCK_OPTIONAL) + tabChecks('Fixed-income sheet', FIXED_REQUIRED, []);

  if (!c.kind) return found + notice('This sheet doesn’t match either format, so it can’t be connected. Tab names need to match exactly.');
  return found + `
    <label for="pf-name" style="font-size:13px;font-weight:600">Name shown in the app</label>
    <input class="field" id="pf-name" value="${esc(c.name)}" autocomplete="off" maxlength="60">
    <label for="pf-owner" style="font-size:13px;font-weight:600">Owner${OWNER_HELP}</label>
    <input class="field" id="pf-owner" value="${esc(c.owner)}" autocomplete="off" maxlength="40">
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <span style="font-size:13px;font-weight:600;margin-right:4px">Colour</span>
      ${COLORS.map(([name, hex]) => `<button class="sw" type="button" data-color="${hex}" aria-label="${name}" aria-pressed="${c.color === hex}" style="background:${hex}"></button>`).join('')}
    </div>
    <label style="display:flex;align-items:center;gap:10px;font-size:14px;min-height:44px">
      <input type="checkbox" id="pf-combine" ${c.combine ? 'checked' : ''} style="width:20px;height:20px">Include in the combined view</label>
    <button class="btn pri" data-act="connect" style="align-self:flex-start">Connect sheet</button>`;
}

/** Google account: sign in or out, or the one-time OAuth setup steps. */
function accountCard() {
  if (!clientId()) {
    return `<h2>Google account</h2>
      <p style="margin:0">To read your sheets, this site needs a Google OAuth client ID (one-time setup, about 10 minutes):</p>
      <ol class="steps">
        <li>Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud console</a> and create a project.</li>
        <li>Enable the <a href="https://console.cloud.google.com/apis/library/sheets.googleapis.com" target="_blank" rel="noopener">Google Sheets API</a>.</li>
        <li>In Google Auth Platform, set up the consent screen as External, keep it in Testing, and add your Gmail as a test user.</li>
        <li>Create an OAuth client of type <b>Web application</b> with authorised JavaScript origin <code>${esc(location.origin)}</code>.</li>
        <li>Paste the client ID below.</li>
      </ol>
      <form id="cidForm" style="display:flex;gap:10px;flex-wrap:wrap">
        <label for="cid" class="mute" style="width:100%;font-size:13px">OAuth client ID</label>
        <input class="field" id="cid" style="flex:1 1 260px" placeholder="1234-abc.apps.googleusercontent.com" autocomplete="off">
        <button class="btn pri" type="submit">Save</button>
      </form>`;
  }
  const signedIn = hasToken()
    ? `<p style="margin:0">Signed in. Access lasts about an hour, then the app asks you to sign in again.</p>
       <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-act="sync">Sync now</button><button class="btn" data-act="signout">Sign out and clear cached numbers</button></div>`
    : `<p style="margin:0">Not signed in. The app only asks for read-only access to your Google Sheets.</p>
       <button class="btn pri" data-act="signin" style="align-self:flex-start">Sign in with Google</button>`;
  const savedHere = clientIdFromConfig() ? '' : '<p class="mute" style="margin:0;font-size:13px">Using the client ID saved in this browser. <button class="btn sm" data-act="clearcid">Change it</button></p>';
  return `<h2>Google account</h2>${signedIn}${savedHere}`;
}
