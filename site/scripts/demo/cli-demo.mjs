// Runs the real `ww` CLI and the library example against invented data and records the output.
// Safe by construction: a throwaway HOME and WW_HOME (so ~/.weightwatchers is never read or
// written), a fake unsigned token, and a fetch that only answers from data.mjs and throws on
// anything else. No request leaves the machine.
//   node scripts/demo/cli-demo.mjs            print the sessions
//   node scripts/demo/cli-demo.mjs --write    also write src/data/cli.json (used by the site build)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATE } from './data.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const MOCK = path.join(HERE, 'mock-fetch.mjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-demo-'));
const home = path.join(tmp, 'ww-home');
fs.mkdirSync(home, { recursive: true, mode: 0o700 });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'none' })}.${b64({ sub: 'demo-member-0001', exp: Math.floor(Date.now() / 1000) + 3600 })}.demo`;
fs.writeFileSync(path.join(home, 'auth.json'), JSON.stringify({ region: 'de', email: 'demo@example.test', tokenId: 'demo-session', jwt, memberId: 'demo-member-0001' }), { mode: 0o600 });

const env = { PATH: process.env.PATH, HOME: tmp, WW_HOME: home, WW_REGION: 'de', NO_COLOR: '1', TZ: 'Europe/Berlin' };

function run(args, { state = 'after', file = path.join(REPO, 'bin/ww.js') } = {}) {
  return execFileSync(process.execPath, ['--import', MOCK, file, ...args], { env: { ...env, DEMO_STATE: state }, cwd: tmp, encoding: 'utf8' }).replace(/\s+$/, '');
}

// The library example imports the package by name; point it at this checkout.
const example = fs.readFileSync(path.join(HERE, 'log-lunch.mjs'), 'utf8');
const runnable = path.join(tmp, 'log-lunch.mjs');
fs.writeFileSync(runnable, example.replace("from 'unofficial-weightwatchers-mcp'", `from ${JSON.stringify(path.join(REPO, 'src/lib.js'))}`));

let sessions;
try {
  sessions = {
    dayBefore: { cmd: `ww day ${DATE}`, out: run(['day', DATE], { state: 'before' }) },
    day: { cmd: `ww day ${DATE}`, out: run(['day', DATE]) },
    tracked: { cmd: `ww tracked ${DATE}`, out: run(['tracked', DATE]) },
    recipe: { cmd: 'node log-lunch.mjs', out: run([], { file: runnable, state: 'before' }) },
    example: { code: example.split('\n').filter((l) => !l.startsWith('//')).join('\n').trim() },
  };
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

for (const [k, s] of Object.entries(sessions)) if (s.cmd) console.log(`--- ${k}\n$ ${s.cmd}\n${s.out}\n`);
if (process.argv.includes('--write')) {
  const out = fileURLToPath(new URL('../../src/data/cli.json', import.meta.url));
  fs.writeFileSync(out, JSON.stringify(sessions, null, 2) + '\n');
  console.log('wrote', path.relative(process.cwd(), out));
}
