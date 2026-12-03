#!/usr/bin/env node
// Writes the version of package.json into src/core/version.js (run by `npm version`).
import fs from 'node:fs';

const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const file = new URL('../src/core/version.js', import.meta.url);
const src = fs.readFileSync(file, 'utf8');
const next = src.replace(/export const VERSION = '[^']*';/, `export const VERSION = '${version}';`);
if (next !== src) fs.writeFileSync(file, next);
console.log(`version.js: ${version}`);
