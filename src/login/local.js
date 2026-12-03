/**
 * Local sign-in page for the ww_login tool and `ww login --browser`: a short-lived server on
 * 127.0.0.1:<random port> serves a form for e-mail and password, signs in against WW and stores
 * the session. Nothing is exposed beyond this computer.
 *
 * - Loopback only. Requests whose Host header is not 127.0.0.1:<port> or localhost:<port> are
 *   refused (DNS rebinding).
 * - The URL carries a random secret (`/?k=...`). Other local processes can reach the port, but
 *   without the secret they get no form and cannot post a login. The form posts the secret back.
 * - A cross-origin Origin header on the POST is refused.
 * - At most MAX_ATTEMPTS failed sign-ins, a timeout, and the server closes after success.
 * - Passwords are only passed to Auth.login; they are not logged, echoed or kept.
 * - The password goes to the credential store only if the checkbox is ticked.
 */

import crypto from 'node:crypto';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { loginPage, messagePage, newStyleNonce, pageCsp } from './page.js';

export const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
const MAX_BODY = 8 * 1024;

/** Opens a URL in the default browser; returns false if no launcher is available. */
export function openInBrowser(url) {
  const [cmd, ...args] =
    process.platform === 'darwin'
      ? ['open', url]
      : process.platform === 'win32'
        ? ['cmd', '/c', 'start', '', url.replace(/&/g, '^&')]
        : ['xdg-open', url];
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = Number(req.headers['content-length'] ?? 0) > MAX_BODY;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) tooLarge = true;
      else if (!tooLarge) chunks.push(c);
    });
    req.on('end', () => (tooLarge ? reject(new Error('too large')) : resolve(Buffer.concat(chunks).toString('utf8'))));
    req.on('error', reject);
  });
}

/**
 * @param {object} o
 * @param {import('../core/auth.js').Auth} o.auth
 * @param {number} [o.timeoutMs]
 * @param {number} [o.port]  0 = random free port
 * @param {number} [o.closeDelayMs]  how long the server stays up after success
 * @returns {Promise<{url: string, port: number, result: Promise<object>, close: () => void}>}
 */
export async function startLocalLogin({ auth, timeoutMs = LOGIN_TIMEOUT_MS, port = 0, closeDelayMs = 3000 } = {}) {
  const region = auth.region();
  const secret = crypto.randomBytes(24).toString('base64url');
  const secretHash = sha(secret);
  const hasSecret = (k) => typeof k === 'string' && crypto.timingSafeEqual(sha(k), secretHash);
  const allowedHosts = new Set();
  let settle;
  const result = new Promise((resolve, reject) => (settle = { resolve, reject }));
  result.catch(() => {});
  let finished = false;
  let attempts = 0;
  let busy = false;

  const send = (res, status, html, nonce) => {
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': pageCsp(nonce),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    });
    res.end(html);
  };
  const message = (res, status, title, text) => {
    const nonce = newStyleNonce();
    send(res, status, messagePage({ title, html: `<p>${text}</p>`, styleNonce: nonce }), nonce);
  };
  const form = (res, status, extra = {}) => {
    const nonce = newStyleNonce();
    send(res, status, loginPage({ secret, region, keychainName: auth.keychain.name, styleNonce: nonce, ...extra }), nonce);
  };

  const server = http.createServer(async (req, res) => {
    try {
      if (!allowedHosts.has(String(req.headers.host ?? ''))) {
        res.writeHead(421, { 'Content-Type': 'text/plain' });
        return res.end('Wrong host');
      }
      const url = new URL(req.url ?? '/', 'http://localhost');

      if (req.method === 'GET' && url.pathname === '/') {
        if (!hasSecret(url.searchParams.get('k'))) {
          return message(res, 403, 'Link incomplete', 'Open the full link that was shown by the sign-in command or tool.');
        }
        if (finished) return message(res, 200, 'Signed in', 'You are signed in. You can close this tab.');
        return form(res, 200);
      }

      if (req.method === 'POST' && url.pathname === '/login') {
        const origin = req.headers.origin;
        if (origin && !allowedHosts.has(origin.replace(/^http:\/\//, ''))) {
          return message(res, 403, 'Refused', 'Cross-origin request refused.');
        }
        if (finished) return message(res, 200, 'Signed in', 'You are signed in. You can close this tab.');
        let params;
        try {
          params = new URLSearchParams(await readBody(req));
        } catch {
          return message(res, 413, 'Refused', 'Request too large.');
        }
        if (!hasSecret(params.get('k'))) return message(res, 403, 'Refused', 'Missing or wrong key.');
        const email = (params.get('email') ?? '').trim();
        const password = params.get('password') ?? '';
        if (!email || !password) return form(res, 400, { email, error: 'Enter e-mail and password.' });
        if (busy) return form(res, 429, { email, error: 'A sign-in is already running.' });
        busy = true;
        try {
          const r = await auth.login(email, password, { region, savePassword: params.get('savePassword') === '1' });
          finished = true;
          settle.resolve({ email, memberId: r.memberId, expiresAt: r.expiresAt, passwordSaved: r.passwordSaved, region });
          message(res, 200, 'Signed in', 'Done. The session is stored on this computer. You can close this tab and go back to your assistant.');
          setTimeout(close, closeDelayMs).unref();
        } catch (err) {
          attempts++;
          if (attempts >= MAX_ATTEMPTS) {
            finished = true;
            settle.reject(new Error('Too many failed sign-in attempts. Start the sign-in again.'));
            message(res, 429, 'Too many attempts', 'Too many failed attempts. Start the sign-in again.');
            setTimeout(close, 500).unref();
          } else {
            form(res, 401, { email, error: err.message });
          }
        } finally {
          busy = false;
        }
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    } catch {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
      }
      res.end('Internal error');
    }
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const actual = server.address().port;
  allowedHosts.add(`127.0.0.1:${actual}`);
  allowedHosts.add(`localhost:${actual}`);

  const timer = setTimeout(() => {
    if (finished) return;
    finished = true;
    settle.reject(new Error(`No sign-in within ${Math.round(timeoutMs / 60000)} minutes. Start it again.`));
    close();
  }, timeoutMs);
  timer.unref();

  function close() {
    clearTimeout(timer);
    server.closeAllConnections?.();
    server.close(() => {});
  }

  return {
    url: `http://127.0.0.1:${actual}/?k=${secret}`,
    port: actual,
    result,
    close: () => {
      if (!finished) {
        finished = true;
        settle.reject(new Error('Sign-in cancelled.'));
      }
      close();
    },
  };
}
