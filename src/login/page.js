/** HTML for the local login page. No scripts, no external resources. */

import crypto from 'node:crypto';

export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function newStyleNonce() {
  return crypto.randomBytes(16).toString('base64');
}

/** Strict policy: nothing loads from elsewhere, the form may only post back to this origin. */
export function pageCsp(styleNonce) {
  return `default-src 'none'; style-src 'nonce-${styleNonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
}

const STYLE = `
  :root { color-scheme: light dark; --accent: #0f766e; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f5f1; color: #1c1b18;
    font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { width: min(26rem, 92vw); padding: 2rem; background: #fff; border: 1px solid #ddd9cf; border-radius: 4px; }
  h1 { font-size: 1.25rem; margin: 0 0 .5rem; }
  p { margin: .5rem 0; } .muted { color: #5f5b52; font-size: .9rem; }
  label { display: block; margin-top: 1rem; font-weight: 600; font-size: .9rem; }
  input[type=email], input[type=password] { width: 100%; margin-top: .25rem; padding: .55rem .6rem; font: inherit;
    border: 1px solid #b9b4a8; border-radius: 3px; background: #fff; color: inherit; }
  .check { display: flex; gap: .5rem; align-items: flex-start; font-weight: 400; }
  .check input { margin-top: .3rem; }
  button { margin-top: 1.25rem; width: 100%; padding: .65rem; font: inherit; font-weight: 600; color: #fff;
    background: var(--accent); border: 0; border-radius: 3px; cursor: pointer; }
  .error { margin-top: 1rem; padding: .6rem .75rem; background: #fdebe8; border-left: 3px solid #b3261e; font-size: .9rem; }
  code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .85em; }
  @media (prefers-color-scheme: dark) {
    body { background: #181714; color: #ece9e1; } main { background: #211f1b; border-color: #3a372f; }
    input[type=email], input[type=password] { background: #181714; border-color: #5a564b; } .muted { color: #a9a496; }
    .error { background: #3a1e1b; }
  }
`;

function shell({ title, body, styleNonce }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style nonce="${styleNonce}">${STYLE}</style></head>
<body><main>${body}</main></body></html>`;
}

export function loginPage({ secret, region, email = '', error = '', keychainName, styleNonce }) {
  return shell({
    title: 'WeightWatchers sign-in',
    styleNonce,
    body: `
<h1>Sign in to WeightWatchers</h1>
<p class="muted">This page belongs to the <code>unofficial-weightwatchers-mcp</code> process on your computer (region <code>${esc(region)}</code>)
and closes after the sign-in. Your e-mail and password go only to WeightWatchers; the password is not stored unless you tick the box below.</p>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="/login" autocomplete="on">
  <input type="hidden" name="k" value="${esc(secret)}">
  <label for="email">E-mail</label>
  <input id="email" name="email" type="email" required autocomplete="username" value="${esc(email)}">
  <label for="password">Password</label>
  <input id="password" name="password" type="password" required autocomplete="current-password">
  <label class="check"><input type="checkbox" name="savePassword" value="1">
    <span>Store the password in the system credential store (${esc(keychainName)}) so the session renews itself when it expires.</span></label>
  <button type="submit">Sign in</button>
</form>`,
  });
}

export function messagePage({ title, html, styleNonce }) {
  return shell({ title, styleNonce, body: `<h1>${esc(title)}</h1>${html}` });
}
