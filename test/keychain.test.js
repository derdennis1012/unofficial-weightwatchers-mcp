import test from 'node:test';
import assert from 'node:assert/strict';
import { createKeychain } from '../src/node/keychain.js';
import { EMAIL, PASSWORD } from './helpers.js';

function recorder(results = {}) {
  const calls = [];
  const run = async (cmd, args, opts = {}) => {
    calls.push({ cmd, args, input: opts.input, env: opts.env });
    return results[cmd] ?? { code: 0, stdout: '', stderr: '' };
  };
  return { calls, run };
}

const argvText = (c) => JSON.stringify([c.cmd, c.args]);

test('macOS: password goes hex-encoded through stdin of `security -i`, never into argv', async () => {
  const r = recorder();
  const kc = createKeychain({ platform: 'darwin', run: r.run });
  await kc.set('Member@Example.test', PASSWORD);
  const [c] = r.calls;
  assert.equal(c.cmd, 'security');
  assert.deepEqual(c.args, ['-i']);
  assert.ok(!argvText(c).includes(PASSWORD));
  assert.match(c.input, /^add-generic-password -U -s "unofficial-weightwatchers-mcp" -a "member@example.test" -X [0-9a-f]+\n$/);
  assert.equal(Buffer.from(c.input.match(/-X ([0-9a-f]+)/)[1], 'hex').toString(), `b64:${Buffer.from(PASSWORD).toString('base64')}`);
});

test('macOS: get reads with -w, has reads metadata only, remove deletes', async () => {
  const r = recorder({ security: { code: 0, stdout: `b64:${Buffer.from(PASSWORD).toString('base64')}\n`, stderr: '' } });
  const kc = createKeychain({ platform: 'darwin', run: r.run });
  assert.equal(await kc.get(EMAIL), PASSWORD);
  assert.equal(await kc.has(EMAIL), true);
  assert.equal(await kc.remove(EMAIL), true);
  assert.ok(r.calls[0].args.includes('-w'));
  assert.ok(!r.calls[1].args.includes('-w'), 'has() must not print the password');
  assert.equal(r.calls[2].args[0], 'delete-generic-password');
});

test('Linux: secret-tool with the password on stdin', async () => {
  const r = recorder({ 'secret-tool': { code: 0, stdout: `${PASSWORD}\n`, stderr: '' } });
  const kc = createKeychain({ platform: 'linux', run: r.run });
  await kc.set(EMAIL, PASSWORD);
  assert.equal(r.calls[0].cmd, 'secret-tool');
  assert.deepEqual(r.calls[0].args.slice(0, 1), ['store']);
  assert.equal(r.calls[0].input, PASSWORD);
  assert.ok(!argvText(r.calls[0]).includes(PASSWORD));
  assert.equal(await kc.get(EMAIL), PASSWORD);
  assert.deepEqual(r.calls[1].args, ['lookup', 'service', 'unofficial-weightwatchers-mcp', 'account', EMAIL]);
  await kc.remove(EMAIL);
  assert.equal(r.calls[2].args[0], 'clear');
});

test('Windows: PowerShell without shell, password on stdin, identifiers via environment', async () => {
  const r = recorder({ 'powershell.exe': { code: 0, stdout: PASSWORD, stderr: '' } });
  const kc = createKeychain({ platform: 'win32', run: r.run });
  await kc.set(EMAIL, PASSWORD);
  const [c] = r.calls;
  assert.equal(c.cmd, 'powershell.exe');
  assert.ok(c.args.includes('-NoProfile'));
  assert.equal(c.input, PASSWORD);
  assert.ok(!argvText(c).includes(PASSWORD));
  assert.ok(!argvText(c).includes(EMAIL), 'account is passed through the environment, not interpolated into the script');
  assert.equal(c.env.WW_KC_ACCOUNT, EMAIL);
  assert.equal(await kc.get(EMAIL), PASSWORD);
});

test('missing tool and failing store', async () => {
  let kc = createKeychain({ platform: 'linux', run: async () => ({ code: 127, stdout: '', stderr: '', missing: true }) });
  await assert.rejects(kc.set(EMAIL, PASSWORD), /not available/);
  assert.equal(await kc.get(EMAIL), null);
  kc = createKeychain({ platform: 'darwin', run: async () => ({ code: 44, stdout: '', stderr: '' }) });
  await assert.rejects(kc.set(EMAIL, PASSWORD), (e) => /exit code 44/.test(e.message) && !e.message.includes(PASSWORD));
  assert.equal(await kc.get(EMAIL), null);
  assert.equal(await kc.has(EMAIL), false);
});

test('empty password or e-mail is refused, unsupported platforms say so', async () => {
  const kc = createKeychain({ platform: 'darwin', run: async () => ({ code: 0, stdout: '', stderr: '' }) });
  await assert.rejects(kc.set('', PASSWORD), /required/);
  await assert.rejects(kc.set(EMAIL, ''), /required/);
  const other = createKeychain({ platform: 'freebsd', run: async () => ({ code: 0, stdout: '', stderr: '' }) });
  assert.equal(other.supported, false);
  await assert.rejects(other.set(EMAIL, PASSWORD), /not supported/);
  assert.equal(await other.get(EMAIL), null);
});

test('an e-mail with control characters, quotes or backslashes is refused before anything runs', async () => {
  for (const platform of ['darwin', 'linux', 'win32']) {
    for (const bad of ['a@b.test\ndelete-generic-password -s x', 'a@b\r.test', 'a"@b.test', 'a\\@b.test', 'a\u0000@b.test', 'a @b.test']) {
      const r = recorder();
      const kc = createKeychain({ platform, run: r.run });
      await assert.rejects(kc.set(bad, PASSWORD), /not allowed/);
      assert.equal(r.calls.length, 0);
    }
  }
});
