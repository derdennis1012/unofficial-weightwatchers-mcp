/**
 * Optional storage of the WW password in the operating system's credential store, without any
 * native npm dependency: the platform tools are started with execFile (no shell, fixed argument
 * lists). The password is passed on stdin wherever the tool allows it, never as a command-line
 * argument, so it does not show up in the process list.
 *
 *   macOS    security (Keychain), driven through `security -i` with the password base64- and hex-encoded
 *   Linux    secret-tool (libsecret; GNOME Keyring, KDE Wallet, ...)
 *   Windows  PowerShell + Windows.Security.Credentials.PasswordVault (Credential Manager)
 *
 * The Windows path needs Windows PowerShell 5.1 and is the least tested of the three.
 */

import { execFile } from 'node:child_process';
import { KEYCHAIN_SERVICE } from '../core/config.js';

/** Runs a program without a shell. Resolves { code, stdout, stderr }; never rejects for exit codes. */
export function runProgram(cmd, args, { input, env, timeoutMs = 15000 } = {}) {
  return new Promise((resolve) => {
    const child = execFile(
      cmd,
      args,
      { encoding: 'utf8', timeout: timeoutMs, env: env ? { ...process.env, ...env } : process.env, windowsHide: true },
      (err, stdout, stderr) => {
        if (err && (err.code === 'ENOENT' || err.code === 'EACCES')) return resolve({ code: 127, stdout: '', stderr: '', missing: true });
        resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: stdout ?? '', stderr: stderr ?? '' });
      }
    );
    child.stdin?.on('error', () => {});
    child.stdin?.end(input ?? '');
  });
}

const PS_PRELUDE =
  "$ErrorActionPreference='Stop';" +
  '[void][Windows.Security.Credentials.PasswordVault,Windows.Security.Credentials,ContentType=WindowsRuntime];' +
  '$v=New-Object Windows.Security.Credentials.PasswordVault;' +
  '$s=$env:WW_KC_SERVICE;$a=$env:WW_KC_ACCOUNT;';
const PS = {
  set:
    PS_PRELUDE +
    "$p=[Console]::In.ReadToEnd();try{$v.Remove($v.Retrieve($s,$a))}catch{};" +
    '$v.Add((New-Object Windows.Security.Credentials.PasswordCredential($s,$a,$p)))',
  get: PS_PRELUDE + '$c=$v.Retrieve($s,$a);$c.RetrievePassword();[Console]::Out.Write($c.Password)',
  delete: PS_PRELUDE + '$v.Remove($v.Retrieve($s,$a))',
};

const hex = (s) => Buffer.from(s, 'utf8').toString('hex');

// `security find-generic-password -w` prints hex instead of text for non-ASCII data, so the macOS
// entry holds a printable "b64:" encoding of the UTF-8 password.
const encodeMac = (pw) => `b64:${Buffer.from(pw, 'utf8').toString('base64')}`;
const decodeMac = (v) => (v.startsWith('b64:') ? Buffer.from(v.slice(4), 'base64').toString('utf8') : v);

/**
 * @param {object} [o]
 * @param {string} [o.platform]  process.platform by default
 * @param {typeof runProgram} [o.run]  injectable for tests
 * @param {string} [o.service]
 */
export function createKeychain({ platform = process.platform, run = runProgram, service = KEYCHAIN_SERVICE } = {}) {
  const account = (email) => String(email ?? '').trim().toLowerCase();
  const name = platform === 'darwin' ? 'macOS Keychain' : platform === 'win32' ? 'Windows Credential Manager' : 'libsecret (secret-tool)';
  const supported = platform === 'darwin' || platform === 'win32' || platform === 'linux';
  const psArgs = (script) => ['-NoProfile', '-NonInteractive', '-Command', script];
  const psEnv = (a) => ({ WW_KC_SERVICE: service, WW_KC_ACCOUNT: a });

  async function set(email, password) {
    const a = account(email);
    if (!a || !password) throw new Error('Keychain: e-mail and password are required.');
    // Control characters (newline!) would inject further commands into `security -i`; quotes and backslashes break its quoting.
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029"\\]/.test(a)) throw new Error('Keychain: the e-mail contains characters that are not allowed (control characters, quotes, backslash).');
    let r;
    if (platform === 'darwin') {
      // `security -i` reads the command from stdin, so the password never appears in argv.
      // Service and account are quoted; the password travels hex-encoded (-X).
      const q = (s) => `"${s.replace(/["\\]/g, '\\$&')}"`;
      r = await run('security', ['-i'], {
        input: `add-generic-password -U -s ${q(service)} -a ${q(a)} -X ${hex(encodeMac(password))}\n`,
      });
    } else if (platform === 'linux') {
      r = await run('secret-tool', ['store', `--label=${service}`, 'service', service, 'account', a], { input: password });
    } else if (platform === 'win32') {
      r = await run('powershell.exe', psArgs(PS.set), { input: password, env: psEnv(a) });
    } else {
      throw new Error(`Keychain is not supported on ${platform}.`);
    }
    if (r.missing) throw new Error(`${name} is not available: required tool not found.`);
    if (r.code !== 0) throw new Error(`${name}: storing the password failed (exit code ${r.code}).`);
    return true;
  }

  /** Returns the password, or null when there is none or the store is unavailable. */
  async function get(email) {
    const a = account(email);
    if (!a) return null;
    let r;
    if (platform === 'darwin') r = await run('security', ['find-generic-password', '-s', service, '-a', a, '-w']);
    else if (platform === 'linux') r = await run('secret-tool', ['lookup', 'service', service, 'account', a]);
    else if (platform === 'win32') r = await run('powershell.exe', psArgs(PS.get), { env: psEnv(a) });
    else return null;
    if (r.code !== 0) return null;
    const value = r.stdout.replace(/\r?\n$/, '');
    if (!value) return null;
    return platform === 'darwin' ? decodeMac(value) : value;
  }

  /** True when an entry exists. On macOS this reads metadata only, never the password. */
  async function has(email) {
    const a = account(email);
    if (!a) return false;
    if (platform === 'darwin') return (await run('security', ['find-generic-password', '-s', service, '-a', a])).code === 0;
    return (await get(email)) !== null;
  }

  async function remove(email) {
    const a = account(email);
    if (!a) return false;
    let r;
    if (platform === 'darwin') r = await run('security', ['delete-generic-password', '-s', service, '-a', a]);
    else if (platform === 'linux') r = await run('secret-tool', ['clear', 'service', service, 'account', a]);
    else if (platform === 'win32') r = await run('powershell.exe', psArgs(PS.delete), { env: psEnv(a) });
    else return false;
    return r.code === 0;
  }

  return { name, supported, set, get, has, remove };
}
