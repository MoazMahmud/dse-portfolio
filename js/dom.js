// Small DOM and storage helpers shared by every module.

/** Shorthand for document.getElementById. */
export const $ = (id) => document.getElementById(id);

/** Escape text before putting it inside HTML. Use it for anything that came from a sheet. */
export function esc(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (c) => map[c]);
}

/** Set an element's HTML by id. */
export function setHtml(id, html) {
  $(id).innerHTML = html;
}

/** Set an element's text by id. */
export function setText(id, text) {
  $(id).textContent = text;
}

/** Show or hide an element by id. `display` is the value used when shown ('' keeps the CSS default). */
export function show(id, visible, display = '') {
  $(id).style.display = visible ? display : 'none';
}

/** True when the screen is at least this many CSS pixels wide. */
export const isWiderThan = (px) => matchMedia(`(min-width:${px + 1}px)`).matches;

/** JSON values in localStorage. Every key this app uses starts with "portfolio.". */
export const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or blocked: the app still works for this visit */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

// The app was called dse-portfolio and saved its keys as "dse.…". Move them across once, so
// connected sheets, sign-in and settings carry over. A key already saved under the new name wins.
(function moveOldKeys() {
  try {
    const old = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('dse.')) old.push(key);
    }
    for (const key of old) {
      const renamed = 'portfolio.' + key.slice('dse.'.length);
      if (localStorage.getItem(renamed) == null) localStorage.setItem(renamed, localStorage.getItem(key));
      localStorage.removeItem(key);
    }
  } catch {
    /* storage blocked: nothing to move */
  }
})();
