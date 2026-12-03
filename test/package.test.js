/** Package contents: what `npm publish` would ship, and that the bin files are runnable. */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('npm pack contains only src/, bin/, docs/, types/, examples/, README.md, CHANGELOG.md, LICENSE and package.json', () => {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const out = execFileSync(npm, ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  const [{ files }] = JSON.parse(out);
  const paths = files.map((f) => f.path);
  for (const p of paths) {
    assert.ok(/^(src|bin|docs|types|examples)\//.test(p) || ['README.md', 'CHANGELOG.md', 'LICENSE', 'package.json'].includes(p), `unexpected file in package: ${p}`);
  }
  for (const required of ['README.md', 'LICENSE', 'package.json', 'src/index.js', 'src/core/client.js', 'bin/ww.js']) {
    assert.ok(paths.includes(required), `missing from package: ${required}`);
  }
  assert.ok(!paths.some((p) => /auth\.json|\.discovery|\.har$/.test(p)));
});

test('package identity', () => {
  assert.equal(pkg.name, 'unofficial-weightwatchers-mcp');
  assert.equal(pkg.mcpName, 'io.github.derdennis1012/unofficial-weightwatchers-mcp');
  assert.equal(pkg.license, 'MIT');
  assert.ok(pkg.bin.ww);
  const server = JSON.parse(fs.readFileSync(path.join(root, 'server.json'), 'utf8'));
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.version, pkg.version);
  assert.equal(server.packages[0].identifier, pkg.name);
  assert.equal(server.packages[0].version, pkg.version);
});

test('src/core/version.js matches package.json', async () => {
  const { VERSION } = await import('../src/core/version.js');
  assert.equal(VERSION, pkg.version, 'run: node scripts/sync-version.js');
});

test('bin files exist and start with a node shebang', () => {
  for (const file of Object.values(pkg.bin)) {
    const first = fs.readFileSync(path.join(root, file), 'utf8').split('\n', 1)[0];
    assert.equal(first.trim(), '#!/usr/bin/env node', `${file}: shebang`);
  }
});

test('library entry point resolves and exposes the complete client', async () => {
  const lib = await import(pkg.name);
  assert.equal(typeof lib.WeightWatchers, 'function');
  for (const m of ['call', 'daySummary', 'tracked', 'track', 'untrack', 'search', 'calculatePoints', 'frequentAndRecent', 'memberRecipes', 'createMemberRecipe', 'memberFoods', 'memberMeals', 'favoriteFoods', 'updateTracked', 'copyTracked', 'water', 'setWater', 'logExercise', 'weightEntries']) {
    assert.equal(typeof lib.WeightWatchers.prototype[m], 'function', m);
  }
  assert.equal(typeof lib.Auth, 'function');
});
