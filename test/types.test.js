/** The hand-written types: they compile, they cover every method of the class, and the example consumers type-check. */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WeightWatchers } from '../src/lib.js';
import * as lib from '../src/lib.js';
import * as web from '../src/lib.web.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('tsc accepts types/ and examples/*.ts (consumer type check)', () => {
  const tsc = path.join(root, 'node_modules/typescript/bin/tsc');
  const r = spawnSync(process.execPath, [tsc, '-p', 'tsconfig.json'], { encoding: 'utf8', cwd: root });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('every public method of WeightWatchers is declared in types/web.d.ts, and nothing else is', () => {
  const dts = read('types/web.d.ts');
  const body = dts.slice(dts.indexOf('export class WeightWatchers {'));
  const declared = new Set([...body.matchAll(/^ {2}(?:static )?(?:readonly )?(\w+)[(:<]/gm)].map((m) => m[1]));
  declared.delete('constructor');
  const actual = new Set();
  for (let p = WeightWatchers.prototype; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    for (const name of Object.getOwnPropertyNames(p)) if (name !== 'constructor') actual.add(name);
  }
  for (const s of ['login', 'resume']) actual.add(s); // static
  assert.deepEqual([...actual].filter((n) => !declared.has(n)), [], 'methods missing in the types');
  assert.deepEqual([...declared].filter((n) => !actual.has(n) && n !== 'auth'), [], 'declared but not implemented');
});

test('declared exports exist at runtime in the Node entry and the web entry', () => {
  const names = (file) => [...read(file).matchAll(/^export (?:declare )?(?:class|function|const) (\w+)/gm)].map((m) => m[1]);
  const web$ = names('types/web.d.ts');
  const node$ = names('types/index.d.ts');
  assert.deepEqual(web$.filter((n) => !(n in web)), []);
  assert.deepEqual([...web$, ...node$].filter((n) => !(n in lib)), []);
});

test('package.json points at the types and the entry points', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.types, './types/index.d.ts');
  assert.equal(pkg.exports['.'].types, './types/index.d.ts');
  assert.equal(pkg.exports['.'].browser.default, './src/lib.web.js');
  assert.equal(pkg.exports['./web'].types, './types/web.d.ts');
  for (const f of [pkg.exports['.'].types, pkg.exports['.'].default, pkg.exports['./web'].default, pkg.exports['./web'].types]) assert.ok(fs.existsSync(path.join(root, f)), f);
  assert.ok(pkg.files.includes('types') && pkg.files.includes('examples'));
});
