import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpHome } from './helpers.js';

const bin = fileURLToPath(new URL('../bin/ww.js', import.meta.url));
const run = (args, env = {}) => {
  const home = tmpHome();
  const r = spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', env: { ...process.env, WW_HOME: home, WW_EMAIL: '', WW_PASSWORD: '', ...env } });
  return { ...r, home };
};

test('help lists the commands and no longer offers --save-password as plaintext', () => {
  const r = run([]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /ww login/);
  assert.match(r.stdout, /system credential store/);
  assert.match(r.stdout, /never written to auth\.json/);
});

test('tools lists every tool with its access class', () => {
  const r = run(['tools']);
  assert.match(r.stdout, /ww_track\s+write/);
  assert.match(r.stdout, /ww_untrack\s+destructive/);
});

test('status without a login works offline and says so', () => {
  const r = run(['status']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Not signed in/);
});

test('commands that need a login fail with a hint, and an invalid region is refused', () => {
  let r = run(['day']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Not signed in/);
  r = run(['day'], { WW_REGION: 'evil.example/x' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Invalid region/);
});

test('login without a terminal and without a password source explains the options', () => {
  const r = spawnSync(process.execPath, [bin, 'login', '--email', 'member@example.test'], { encoding: 'utf8', input: '', env: { ...process.env, WW_HOME: tmpHome(), WW_PASSWORD: '' } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--password-stdin/);
});

test('the read commands for the new areas are in the help and need a login', () => {
  const help = run([]).stdout;
  for (const c of ['recipes', 'foods', 'meals', 'favorites', 'water', 'weight', 'activity']) {
    assert.match(help, new RegExp(`ww ${c}\\b`));
    const r = run([c]);
    assert.equal(r.status, 1, c);
    assert.match(r.stderr, /Not signed in/, c);
  }
});

test('tools lists the new tools with their access class', () => {
  const r = run(['tools']);
  assert.match(r.stdout, /ww_set_water\s+destructive/);
  assert.match(r.stdout, /ww_calculate_activity_points\s+read-only/);
  assert.match(r.stdout, /ww_create_my_recipe\s+write/);
});
